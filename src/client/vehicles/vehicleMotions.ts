import * as THREE from "three";
import { clipTravel, standingClip } from "./clipTravel";
import type { MotionPose, MotionState, VehicleMotion, VehicleChain } from "../../../server/shared/vehicleContract";
import { resolveStyleParams, styleEase } from "../character/emotes/EmoteStyles";

export interface MotionInput { speed: number; maxSpeed: number; grounded: boolean; airborne?: boolean; rising?: boolean; ridden: boolean; throttle?: number; jumped?: boolean; previous?: MotionState }
export function motionState(s: MotionInput): MotionState {
	if (!s.ridden) return "parked";
	if (s.airborne || !s.grounded) return s.jumped || s.previous === "jump" ? "jump" : s.rising || Math.abs(s.throttle ?? 0) > 0.1 ? "fly" : "glide";
	if (s.previous === "jump" || s.previous === "fly" || s.previous === "glide") return "land";
	const ratio = Math.abs(s.speed) / Math.max(0.01, s.maxSpeed);
	if (ratio >= (s.previous === "run" ? 0.40 : 0.45)) return "run";
	return Math.abs(s.speed) > (s.previous === "walk" ? 0.08 : 0.15) ? "walk" : "idle";
}
const alternatives: Partial<Record<MotionState, MotionState[]>> = { parked: ["idle", "always"], idle: ["always"], walk: ["idle", "always"], run: ["walk", "idle", "always"], jump: ["fly", "always"], fly: ["always"], glide: ["fly", "always"], land: ["idle", "always"] };
export function selectMotion(motions: readonly VehicleMotion[], state: MotionState): VehicleMotion | undefined {
	for (const candidate of [state, ...(alternatives[state] ?? [])]) { const found = motions.find(m => m.when === candidate); if (found) return found; }
}

type TrailPoint = { position: THREE.Vector3; rotation: THREE.Quaternion };
class WaveSurface {
	private original: THREE.BufferGeometry; private originalMaterial: THREE.Material | THREE.Material[]; private base?: Float32Array; private uniforms?: { time: { value: number }; height: { value: number }; length: { value: number } }; private materials: THREE.Material[] = [];
	constructor(private mesh: THREE.Mesh) {
		this.original = mesh.geometry; this.originalMaterial = mesh.material;
		const position = mesh.geometry.getAttribute("position");
		if (position.count <= 4000) { mesh.geometry = mesh.geometry.clone(); this.base = new Float32Array(position.count * 3); for (let i = 0; i < position.count; i++) { this.base[i * 3] = position.getX(i); this.base[i * 3 + 1] = position.getY(i); this.base[i * 3 + 2] = position.getZ(i); } }
		else {
			this.uniforms = { time: { value: 0 }, height: { value: 0 }, length: { value: 1 } }; this.wrap();
		}
	}
	private wrap() {
		this.materials.forEach(m => m.dispose()); this.materials = []; this.originalMaterial = this.mesh.material; const uniforms = this.uniforms!;
		const make = (source: THREE.Material) => { const copy = source.clone(), compile = source.onBeforeCompile, key = source.customProgramCacheKey(); copy.onBeforeCompile = (shader, renderer) => { compile.call(copy, shader, renderer); shader.uniforms.vehicleWaveTime = uniforms.time; shader.uniforms.vehicleWaveHeight = uniforms.height; shader.uniforms.vehicleWaveLength = uniforms.length; shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float vehicleWaveTime; uniform float vehicleWaveHeight; uniform float vehicleWaveLength;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += sin(position.z * vehicleWaveLength - vehicleWaveTime) * vehicleWaveHeight;"); }; copy.customProgramCacheKey = () => `${key}:vehicle-wave`; this.materials.push(copy); return copy; };
		this.mesh.material = Array.isArray(this.mesh.material) ? this.mesh.material.map(make) : make(this.mesh.material);
	}
	update(time: number, height: number, length: number) {
		const k = Math.PI * 2 / Math.max(0.1, length);
		if (this.uniforms) { const current = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material]; if (current.some(m => !this.materials.includes(m))) this.wrap(); this.uniforms.time.value = time; this.uniforms.height.value = height; this.uniforms.length.value = k; return; }
		const p = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute, base = this.base!;
		for (let i = 0; i < p.count; i++) p.setY(i, base[i * 3 + 1] + Math.sin(base[i * 3 + 2] * k - time) * height);
		p.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
	}
	dispose() { if (this.base) { this.mesh.geometry.dispose(); this.mesh.geometry = this.original; } else { const current = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material]; if (current.every(m => this.materials.includes(m))) this.mesh.material = this.originalMaterial; this.materials.forEach(m => m.dispose()); } }
}
const TRAIL_POINTS = 12;
/** The way a long body came, as told by whoever drives it: centimetres from the vehicle, three numbers for each point. */
export const validTrail = (trail: unknown) => trail === undefined || Array.isArray(trail) && trail.length <= TRAIL_POINTS * 3 && trail.length % 3 === 0 && trail.every((n) => Number.isInteger(n) && Math.abs(n) <= 20000);
export class VehicleChainPath {
	private points: TrailPoint[] = []; private along: number[] = []; private distance = 0;
	constructor(private chain: VehicleChain, private root: THREE.Object3D, private segments: Map<string, THREE.Object3D>, private ground?: (point: THREE.Vector3) => number | null, private scaleRoot = root) {}
	private seed(position: THREE.Vector3, rotation: THREE.Quaternion, scale: number) {
		this.points = []; const reach = Math.max(0, ...this.chain.segments.map(s => s.at)) * scale;
		for (let d = 0; d <= reach + 0.1; d += 0.1) { const p = position.clone().add(new THREE.Vector3(0, 0, d).applyQuaternion(rotation)), y = this.ground?.(p); if (y != null) p.y = y; this.points.push({ position: p, rotation: rotation.clone() }); }
	}
	/** The way it came, short enough to be told to somebody who was not here to see it. */
	trail(): number[] {
		const reach = Math.max(0, ...this.chain.segments.map(s => s.at)) * (Math.abs(this.scaleRoot.getWorldScale(new THREE.Vector3()).z) || 1), length = Math.min(this.along.at(-1) ?? 0, reach); if (this.points.length < 2 || this.along.length !== this.points.length || !(length > 0)) return [];
		const out: number[] = [], from = this.points[0].position;
		for (let k = 1, i = 0; k <= TRAIL_POINTS; k++) { const at = length * k / TRAIL_POINTS; while (i < this.along.length - 2 && this.along[i + 1] < at) i++; const span = this.along[i + 1] - this.along[i], p = this.points[i].position.clone().lerp(this.points[i + 1].position, span ? Math.min(1, (at - this.along[i]) / span) : 0).sub(from); for (const v of [p.x, p.y, p.z]) out.push(Math.max(-20000, Math.min(20000, Math.round(v * 100))) || 0); }
		return out;
	}
	/** Takes the way somebody else saw, unless what was seen here already agrees: whoever was watching notices nothing. */
	follow(told: readonly THREE.Vector3[]) {
		if (told.length < 2) return false; this.root.updateWorldMatrix(true, false);
		const position = this.root.getWorldPosition(new THREE.Vector3()), rotation = this.root.getWorldQuaternion(new THREE.Quaternion()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation), near = new THREE.Vector3(), line = new THREE.Line3();
		const off = (p: THREE.Vector3) => { let best = Infinity; for (let i = 1; i < this.points.length; i++) best = Math.min(best, line.set(this.points[i - 1].position, this.points[i].position).closestPointToPoint(p, true, near).distanceTo(p)); return best; };
		if (this.points.length > 1 && told.every((p) => off(p) < 0.12)) return false;
		// The vehicle here may be a little behind where it was when this was told.
		let first = 0; for (let i = 1; i < told.length; i++) if (told[i].distanceTo(position) < told[first].distanceTo(position)) first = i;
		const back = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation), rest = told.slice(first).filter((p, i) => i > 0 || p.clone().sub(position).dot(back) > 0.02); if (rest.length < 2) return false;
		const curve = new THREE.CatmullRomCurve3([position, ...rest]), steps = Math.ceil(curve.getLength() / 0.1), look = new THREE.Matrix4();
		this.points = Array.from({ length: steps + 1 }, (_, i) => { const p = curve.getPointAt(i / steps), t = curve.getTangentAt(i / steps); return { position: p, rotation: i ? new THREE.Quaternion().setFromRotationMatrix(look.lookAt(t, new THREE.Vector3(), up)) : rotation.clone() }; });
		return true;
	}
	update(dt: number, speed = 0) {
		this.root.updateWorldMatrix(true, false);
		const position = this.root.getWorldPosition(new THREE.Vector3()), rotation = this.root.getWorldQuaternion(new THREE.Quaternion()), scale = Math.abs(this.scaleRoot.getWorldScale(new THREE.Vector3()).z) || 1;
		const delta = this.points.length ? position.distanceTo(this.points[0].position) : Infinity;
		if (!this.points.length || delta > Math.max(5 * scale, Math.abs(speed) * dt * 4 + 1)) this.seed(position, rotation, scale);
		else if (delta > 0.001) {
			const movement = position.clone().sub(this.points[0].position), backwards = movement.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(rotation)) > 0;
			if (backwards) { let left = delta; while (this.points.length > 1 && left >= this.points[0].position.distanceTo(this.points[1].position)) { left -= this.points[0].position.distanceTo(this.points[1].position); this.points.shift(); } if (left > 0 && this.points.length > 1) this.points[0].position.lerp(this.points[1].position, left / this.points[0].position.distanceTo(this.points[1].position)); this.points[0] = { position: position.clone(), rotation: rotation.clone() }; }
			else if (this.points.length > 1 && position.distanceTo(this.points[1].position) < 0.1 * scale) this.points[0] = { position: position.clone(), rotation: rotation.clone() };
			else { const steps = Math.max(1, Math.ceil(delta / (0.1 * scale))), old = this.points[0]; for (let i = 1; i <= steps; i++) this.points.unshift({ position: old.position.clone().lerp(position, i / steps), rotation: old.rotation.clone().slerp(rotation, i / steps) }); }
			this.distance += delta;
		}
		const reach = Math.max(0, ...this.chain.segments.map(s => s.at)) * scale; let total = 0;
		for (let i = 1; i < this.points.length; i++) { total += this.points[i].position.distanceTo(this.points[i - 1].position); if (total > reach + 0.2 * scale) { this.points.length = i + 1; break; } }
		while (total < reach + 0.1 * scale) {
			const last = this.points[this.points.length - 1], previous = this.points[this.points.length - 2], step = 0.1 * scale, span = previous?.position.distanceTo(last.position) ?? 0;
			const turn = span > 0.001 ? previous.rotation.clone().invert().multiply(last.rotation) : new THREE.Quaternion(), next = last.rotation.clone().multiply(new THREE.Quaternion().slerp(turn, span > 0.001 ? step / span : 0));
			const p = last.position.clone().add(new THREE.Vector3(0, 0, step).applyQuaternion(last.rotation.clone().slerp(next, 0.5))), y = this.ground?.(p); if (y != null) p.y = y; this.points.push({ position: p, rotation: next }); total += step;
		}
		// How far along the trail each point is: found once, and not again for every segment of a long body.
		const along = this.along; along.length = this.points.length; along[0] = 0;
		for (let i = 1; i < along.length; i++) along[i] = along[i - 1] + this.points[i].position.distanceTo(this.points[i - 1].position);
		for (const segment of this.chain.segments) {
			const node = this.segments.get(segment.id); if (!node?.parent) continue;
			const at = Math.max(0, segment.at) * scale; let i = 0, end = along.length - 1;
			while (i < end) { const middle = (i + end) >> 1; if (along[middle + 1] >= at) end = middle; else i = middle + 1; }
			const remaining = at - along[i];
			const a = this.points[i], b = this.points[Math.min(i + 1, this.points.length - 1)], span = a.position.distanceTo(b.position), t = span ? Math.min(1, remaining / span) : 0;
			const target = a.position.clone().lerp(b.position, t), orientation = a.rotation.clone().slerp(b.rotation, t);
			target.add(new THREE.Vector3(Math.sin(this.distance * this.chain.wave / scale - segment.at) * this.chain.sway * scale, 0, 0).applyQuaternion(orientation));
			node.parent.updateWorldMatrix(true, false); node.position.copy(node.parent.worldToLocal(target)); node.quaternion.copy(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(orientation));
		}
	}
}
export class VehicleMotions {
	private elapsed = 0; private active?: VehicleMotion; private previous?: MotionState;
	private strideRate = 0; private mixer?: THREE.AnimationMixer; private action?: THREE.AnimationAction; private clips: THREE.AnimationClip[] = []; private errors: string[] = [];
	private surfaces = new Map<THREE.Mesh, WaveSurface>();
	private rests = new Map<string, { node: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion }>();
	constructor(private motions: readonly VehicleMotion[], private joints: Map<string, THREE.Object3D>, private model?: THREE.Object3D, clips: readonly THREE.AnimationClip[] = [], private waveRoot?: THREE.Object3D, owned: ReadonlySet<THREE.Object3D> = new Set()) {
		if (model) {
			this.mixer = new THREE.AnimationMixer(model);
			this.clips = clips.map(clip => { const copy = clipTravel(model, clip).clip; copy.tracks = copy.tracks.filter(track => { const parsed = THREE.PropertyBinding.parseTrackName(track.name), target = THREE.PropertyBinding.findNode(model, parsed.nodeName) as THREE.SkinnedMesh | null, node = parsed.objectName === "bones" ? target?.skeleton?.getBoneByName(String(parsed.objectIndex)) : target; return !node || !owned.has(node); }); return copy; });
		}
		// Without anything for when it stops, its walk would freeze mid stride.
		const walks = motions.filter((m) => m.when === "walk" && m.play.kind === "clip"), walk = walks[0]?.play;
		if (walks.length === 1 && walk.kind === "clip" && !motions.some((m) => m.when === "idle" || m.when === "parked" || m.when === "always")) { const clip = this.findClip(walk.clip, walk.index); if (clip) { const still = standingClip(clip); this.clips = [...this.clips, still]; this.motions = [...motions, { id: "quieto", when: "idle", speed: 1, play: { kind: "clip", clip: still.name } }]; } }
		for (const m of motions) if (m.play.kind === "clip" && !this.findClip(m.play.clip, m.play.index)) this.errors.push(`${m.id}: clip ausente`);
		for (const [id, node] of joints) this.rests.set(id, { node, position: node.position.clone(), quaternion: node.quaternion.clone() });
	}
	private findClip(name: string, index = 0) { return this.clips.filter(c => c.name === name)[index]; }
	problems() { return [...this.errors]; }
	private forced: VehicleMotion | null = null; private held: Record<string, MotionPose> | null = null; private landing = 0;
	/** Plays one motion whatever the vehicle does: to look at it while it is made. */
	preview(id: string | null) {
		const next = this.motions.find(m => m.id === id) ?? null;
		if (this.forced && !next) { this.mixer?.stopAllAction(); this.action = undefined; this.active = undefined; this.place({}, {}, 0); for (const surface of this.surfaces.values()) surface.dispose(); this.surfaces.clear(); }
		this.forced = next;
	}
	/** Stays still in one pose, or goes back to moving. */
	hold(pose: Record<string, MotionPose> | null) { if (!pose && this.held) this.place({}, {}, 0); this.held = pose; if (pose) this.place(pose, pose, 0); }
	private lasts(motion: VehicleMotion | undefined) { if (!motion) return 0; const { play } = motion, seconds = play.kind === "poses" ? play.duration : play.kind === "clip" ? this.findClip(play.clip, play.index)?.duration ?? 0 : 0.4; return Math.min(1.2, seconds / motion.speed); }
	private place(a: Record<string, MotionPose>, b: Record<string, MotionPose>, u: number) {
		for (const [id, rest] of this.rests) {
			const pa = a[id], pb = b[id];
			const p = [0, 1, 2].map(i => THREE.MathUtils.lerp(pa?.p?.[i] ?? 0, pb?.p?.[i] ?? 0, u));
			const r = [0, 1, 2].map(i => THREE.MathUtils.degToRad(THREE.MathUtils.lerp(pa?.r?.[i] ?? 0, pb?.r?.[i] ?? 0, u)));
			rest.node.position.copy(rest.position).add(new THREE.Vector3(...p as [number, number, number]));
			rest.node.quaternion.copy(rest.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...r as [number, number, number])));
		}
	}
	dispose() { if (this.mixer && this.model) { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); } this.action = undefined; for (const rest of this.rests.values()) { rest.node.position.copy(rest.position); rest.node.quaternion.copy(rest.quaternion); } for (const surface of this.surfaces.values()) surface.dispose(); this.surfaces.clear(); }
	animate(dt: number, input: MotionInput) {
		if (this.held) { this.place(this.held, this.held, 0); return; }
		let state = motionState({ ...input, previous: this.previous });
		// A landing is seen whole: touching the ground lasts one frame, its motion does not.
		if (state === "land") this.landing = this.lasts(this.motions.find(m => m.when === "land"));
		else if (this.previous === "land" && this.landing > 0 && (state === "idle" || state === "walk" || state === "run")) { this.landing -= Math.max(0, dt); if (this.landing > 0) state = "land"; }
		this.previous = state;
		const motion = this.forced ?? selectMotion(this.motions, state);
		if (motion !== this.active) {
			const old = this.action; this.action = undefined; this.active = motion; this.elapsed = 0;
			if (motion?.play.kind === "clip" && this.mixer) { const clip = this.findClip(motion.play.clip, motion.play.index); if (clip) { this.action = this.mixer.clipAction(clip); this.action.reset().setLoop(motion.once ? THREE.LoopOnce : THREE.LoopRepeat, motion.once ? 1 : Infinity); this.action.clampWhenFinished = !!motion.once; this.action.setEffectiveTimeScale(motion.speed); this.action.setEffectiveWeight(1); this.action.fadeIn(0.25).play(); } }
			if (old && old !== this.action) old.fadeOut(0.25);
		}
		if (this.action && motion?.stride) { const target = this.forced ? 1 : Math.min(3, Math.abs(input.speed) / motion.stride); this.strideRate += (target - this.strideRate) * (1 - Math.exp(-Math.max(0, dt) * 8)); this.action.setEffectiveTimeScale(this.strideRate); }
		else if (this.action && motion?.pace) this.action.setEffectiveTimeScale(motion.speed * Math.max(0.1, Math.abs(input.speed) / Math.max(0.01, input.maxSpeed)));
		this.mixer?.update(Math.max(0, dt));
		for (const rest of this.rests.values()) { rest.node.position.copy(rest.position); rest.node.quaternion.copy(rest.quaternion); }
		const wave = motion?.play.kind === "wave" ? motion.play : undefined;
		if (wave) {
			this.elapsed += Math.max(0, dt) * motion!.speed * (motion!.pace ? Math.max(0.1, Math.abs(input.speed) / Math.max(0.01, input.maxSpeed)) : 1);
			const target = wave.joint ? this.joints.get(wave.joint) : this.waveRoot;
			const selected = new Set<THREE.Mesh>(); target?.traverse((node: any) => { if (!node.isMesh || !node.geometry?.getAttribute("position")) return; for (let p: THREE.Object3D | null = node; p && p !== target; p = p.parent) if (!p.visible || ["door", "rotor", "link", "steering"].includes(p.userData.rig?.[0])) return; selected.add(node); });
			for (const mesh of selected) if (!this.surfaces.has(mesh)) this.surfaces.set(mesh, new WaveSurface(mesh));
			for (const [mesh, surface] of this.surfaces) surface.update(this.elapsed, selected.has(mesh) ? wave.height : 0, wave.length);
		} else if (this.surfaces.size) { for (const surface of this.surfaces.values()) surface.dispose(); this.surfaces.clear(); }
		if (!motion || motion.play.kind !== "poses") return;
		const play = motion.play, duration = Math.max(0.001, play.duration), keys = [...play.keys].sort((a, b) => a.t - b.t);
		if (!keys.length) return;
		this.elapsed += Math.max(0, dt) * motion.speed * (motion.pace ? Math.max(0.1, Math.abs(input.speed) / Math.max(0.01, input.maxSpeed)) : 1);
		let time = motion.once ? Math.min(this.elapsed, duration) : this.elapsed % duration;
		if (play.style === "stopmotion") time = Math.floor(time * resolveStyleParams().fps) / resolveStyleParams().fps;
		let a = keys[0], b = keys[0], end = a.t;
		if (time < a.t && !motion.once) { a = keys[keys.length - 1]; b = keys[0]; time += duration; end = b.t + duration; }
		else { for (let i = 0; i < keys.length; i++) { if (keys[i].t <= time) a = keys[i]; else { b = keys[i]; break; } b = a; } if (a === b && !motion.once && a === keys[keys.length - 1]) { b = keys[0]; end = b.t + duration; } else end = b.t; }
		const u = end > a.t ? styleEase(play.style, (time - a.t) / (end - a.t)) : 0;
		this.place(a.joints, b.joints, u);
	}
}
