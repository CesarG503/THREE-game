import * as THREE from "three";
import type { VehicleLife } from "../../../server/shared/vehicleContract";
import { vehicleComfort } from "./vehicleComfort";

const smooth = THREE.MathUtils.smoothstep, TURN = Math.PI * 2;
/** The same sums as `move`, for every point of the model. `lifeA`: phase, reach, lift, bob. `lifeB`: sway, lean, pitch, nod. */
const SHADER = `
uniform mat4 lifeIn; uniform mat4 lifeOut; uniform vec4 lifeA; uniform vec4 lifeB; uniform vec3 lifeMin; uniform vec3 lifeSize;
vec3 lifeMove(vec3 p) {
	vec3 q = (lifeIn * vec4(p, 1.0)).xyz, mid = lifeMin + lifeSize * 0.5; float u = (q.y - lifeMin.y) / lifeSize.y, leg = 1.0 - smoothstep(0.1, 0.5, u), body = 1.0 - leg;
	float side = smoothstep(-0.12, 0.12, (q.x - mid.x) / lifeSize.x), back = smoothstep(-0.15, 0.15, (q.z - mid.z) / lifeSize.z), head = smoothstep(0.22, 0.5, (mid.z - q.z) / lifeSize.z) * smoothstep(0.1, 0.5, u);
	vec4 at = lifeA.x + vec4(1.5707963, 4.712389, 0.0, 3.1415927), s = sin(at), c = max(cos(at), 0.0);
	q += vec3(body * (lifeB.x + u * lifeSize.y * lifeB.y), leg * lifeA.z * mix(mix(c.x, c.y, side), mix(c.z, c.w, side), back) + body * lifeA.w + head * lifeB.w, body * u * lifeSize.y * lifeB.z - leg * lifeA.y * mix(mix(s.x, s.y, side), mix(s.z, s.w, side), back));
	return (lifeOut * vec4(q, 1.0)).xyz;
}
`;
type Skin = { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; worn: THREE.Material | THREE.Material[]; made: THREE.Material[]; depth?: THREE.Material; own: Record<string, { value: THREE.Matrix4 }> };

/** Breath, steps and weight for a creature whose file moves nothing by itself. Only what is seen: the physics never hears of it. */
export class BodyLife {
	// Zero in all four: a new Vector4 brings w = 1, which stretched the body a metre up until its first step.
	private a = new THREE.Vector4(0, 0, 0, 0); private b = new THREE.Vector4(0, 0, 0, 0); private min = new THREE.Vector3(); private size = new THREE.Vector3(); private skins: Skin[] = [];
	private shared = { lifeA: { value: this.a }, lifeB: { value: this.b }, lifeMin: { value: this.min }, lifeSize: { value: this.size } };
	private phase = 0; private breath = 0; private go = 0; private lean = 0; private pitch = 0; private speed = 0; private drop = 0; private fall = 0; private grounded = true; private heading: number | null = null;
	/** `space` is the vehicle at its design size, without its scale. */
	constructor(private life: VehicleLife, private root: THREE.Object3D, private space: THREE.Object3D, model: THREE.Object3D) {
		space.updateWorldMatrix(true, true); const inverse = space.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3(), meshes: THREE.Mesh[] = [];
		model.traverseVisible((node) => { const mesh = node as THREE.Mesh, at = mesh.isMesh ? mesh.geometry.getAttribute("position") : null; if (!at || (mesh as any).isInstancedMesh) return; meshes.push(mesh); const matrix = inverse.clone().multiply(mesh.matrixWorld), step = Math.max(1, Math.floor(at.count / 3000)); for (let i = 0; i < at.count; i += step) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(matrix)); });
		if (box.isEmpty()) return;
		this.min.copy(box.min); box.getSize(this.size).max(new THREE.Vector3(0.01, 0.01, 0.01));
		for (const mesh of meshes) { const into = inverse.clone().multiply(mesh.matrixWorld), skin: Skin = { mesh, original: mesh.material, worn: mesh.material, made: [], own: { lifeIn: { value: into }, lifeOut: { value: into.clone().invert() } } }; this.skins.push(skin); this.wear(skin); if (mesh.castShadow) mesh.customDepthMaterial = skin.depth = this.hook(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), skin); }
	}
	private hook<T extends THREE.Material>(material: T, skin: Skin, from?: THREE.Material): T {
		const compile = from?.onBeforeCompile, key = from?.customProgramCacheKey() ?? "";
		material.onBeforeCompile = (shader, renderer) => { compile?.call(material, shader, renderer); Object.assign(shader.uniforms, this.shared, skin.own); shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${SHADER}`).replace("#include <skinning_vertex>", "#include <skinning_vertex>\ntransformed = lifeMove(transformed);"); };
		material.customProgramCacheKey = () => `${key}:vehicle-life`; return material;
	}
	private wear(skin: Skin) { skin.made.forEach((m) => m.dispose()); const make = (m: THREE.Material) => this.hook(m.clone(), skin, m); skin.original = skin.mesh.material; skin.worn = skin.mesh.material = Array.isArray(skin.original) ? skin.original.map(make) : make(skin.original); skin.made = [skin.worn].flat(); }

	animate(dt: number, input: { speed: number; grounded: boolean; ridden: boolean }) {
		if (!this.skins.length || !(dt > 0)) return;
		const { life, size, root } = this, h = size.y, leg = h * 0.5, amount = life.amount * (vehicleComfort().shake === 0 ? 0.25 : 1), speed = input.grounded ? input.speed : 0, soft = (rate: number) => 1 - Math.exp(-rate * dt), e = root.matrixWorld.elements, heading = Math.atan2(e[8], e[10]);
		const turned = this.heading === null ? 0 : Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading)) / dt; this.heading = heading;
		const scale = Math.max(0.05, this.space.scale.y), pace = Math.min(1, Math.abs(speed) / (leg * scale * 3)); this.go += ((Math.abs(speed) > 0.15 ? 0.35 + 0.65 * pace : 0) - this.go) * soft(6);
		// A long leg takes long, slow steps; past what it could do it reaches no further, as in a run seen from afar.
		const reach = leg * 0.42 * this.go * (0.4 + 0.6 * amount), stride = Math.max(0.05, reach * 4 * scale), most = 2.1 / Math.sqrt(Math.max(0.1, leg * scale)) * life.pace;
		this.phase = (this.phase + Math.sign(speed) * Math.min(Math.abs(speed) / stride * life.pace, most) * TURN * dt) % TURN; this.breath = (this.breath + dt * 1.5 * life.pace / Math.sqrt(Math.max(0.3, h * scale))) % TURN;
		const push = THREE.MathUtils.clamp((speed - this.speed) / dt / 12, -1, 1); this.speed = speed;
		this.lean += (THREE.MathUtils.clamp(-turned * Math.abs(speed) * 0.02, -0.14, 0.14) * amount - this.lean) * soft(5); this.pitch += (push * 0.09 * amount - this.pitch) * soft(5);
		// It gives under its own weight when it lands.
		if (input.grounded && !this.grounded) this.fall = -h * 0.45 * amount; this.grounded = input.grounded; this.fall += (-this.drop * 130 - this.fall * 15) * dt; this.drop = THREE.MathUtils.clamp(this.drop + this.fall * dt, -h * 0.05, h * 0.03);
		this.a.set(this.phase, reach, leg * 0.2 * this.go * amount, h * amount * (0.012 * Math.sin(this.breath) * (1 - this.go) + 0.016 * Math.cos(this.phase * 2) * this.go) + this.drop);
		this.b.set(size.x * 0.045 * amount * this.go * Math.sin(this.phase), this.lean, this.pitch, h * amount * (0.03 * Math.sin(this.phase * 2 + 0.8) * this.go + 0.012 * Math.sin(this.breath * 0.5) * (1 - this.go)));
		for (const skin of this.skins) if (skin.mesh.material !== skin.worn) this.wear(skin);
	}
	/** Where a point of the model is now, in the vehicle at its design size. */
	move(p: THREE.Vector3): THREE.Vector3 {
		const { min, size, a, b } = this; if (!this.skins.length) return p; const x = (p.x - min.x) / size.x - 0.5, u = (p.y - min.y) / size.y, z = (p.z - min.z) / size.z - 0.5, leg = 1 - smooth(u, 0.1, 0.5), body = 1 - leg, side = smooth(x, -0.12, 0.12), back = smooth(z, -0.15, 0.15), head = smooth(-z, 0.22, 0.5) * body;
		const mix = (f: (at: number) => number) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(f(a.x + TURN / 4), f(a.x + TURN * 3 / 4), side), THREE.MathUtils.lerp(f(a.x), f(a.x + TURN / 2), side), back);
		p.x += body * (b.x + u * size.y * b.y); p.y += leg * a.z * mix((t) => Math.max(0, Math.cos(t))) + body * a.w + head * b.w; p.z += body * u * size.y * b.z - leg * a.y * mix(Math.sin); return p;
	}
	dispose() { for (const skin of this.skins) { if (skin.mesh.material === skin.worn) skin.mesh.material = skin.original; if (skin.depth && skin.mesh.customDepthMaterial === skin.depth) delete (skin.mesh as any).customDepthMaterial; skin.made.forEach((m) => m.dispose()); skin.depth?.dispose(); } this.skins = []; }
}
