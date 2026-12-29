import * as THREE from "three";

/** The amount of lights is written into every material's shader. It moves in steps, so few changes need new shaders. */
const STEP = 4;
/** Fewer lights are cheaper, but turning around for a moment is no reason to change. */
const SHRINK_AFTER = 3000;
const GIVE_UP = 15000;

type Program = { isReady(): boolean };
interface Wanted { light: THREE.PointLight; at: THREE.Vector3; distance: number }

/**
 * Lamps of the map, drawn by a small set of reusable lights. A lamp only reaches `distance` metres, so one whose reach is
 * out of view changes no pixel and is left out. When more are needed, the shaders are prepared in the background and the
 * lamps light up once ready: before, every home added or left behind froze the game for seconds.
 * Lamps with shadows or endless reach, and the other kinds of light, are drawn by the engine as always.
 */
export class LampPool {
	private group = new THREE.Group();
	private lights: THREE.PointLight[] = [];
	private size = 0;
	private off: THREE.PointLight[] = [];
	private ready = new Set<number>();
	private pending: { size: number; programs: Program[]; waiting: THREE.Object3D[]; since: number } | null = null;
	private lowerSince = 0;
	private prepareNext = 0;
	private drawn = false;
	private sphere = new THREE.Sphere();

	constructor(private scene: THREE.Scene) { this.group.name = "map-lamps"; this.group.matrixAutoUpdate = false; }

	/** Lights the lamps in view for one drawing of the map. `finish` puts everything back. */
	prepare(objects: THREE.Object3D[], frustum: THREE.Frustum, eye: THREE.Vector3, now: number): void {
		const wanted: Wanted[] = [];
		let total = 0;
		for (const object of objects) {
			const light = object.userData.physicalLight as THREE.PointLight | undefined;
			if (!light?.isPointLight || !light.visible || light.castShadow || !(light.distance > 0)) continue;
			total++;
			light.visible = false;
			this.off.push(light);
			if (!(light.intensity > 0)) continue;
			light.updateWorldMatrix(true, false);
			const at = new THREE.Vector3().setFromMatrixPosition(light.matrixWorld);
			this.sphere.set(at, light.distance);
			if (frustum.intersectsSphere(this.sphere)) wanted.push({ light, at, distance: at.distanceToSquared(eye) });
		}
		if (!total && !this.size && !this.pending) return;
		this.resize(Math.ceil(wanted.length / STEP) * STEP, Math.ceil(total / STEP) * STEP, now);
		this.group.visible = true;
		if (wanted.length > this.size) wanted.sort((a, b) => a.distance - b.distance);
		if (this.size && this.group.parent !== this.scene) this.scene.add(this.group);
		for (let i = 0; i < this.size; i++) {
			const lamp = this.lamp(i), from = wanted[i];
			lamp.visible = true;
			lamp.intensity = from ? from.light.intensity : 0;
			if (!from) continue;
			lamp.color.copy(from.light.color);
			lamp.distance = from.light.distance;
			lamp.decay = from.light.decay;
			lamp.position.copy(from.at);
		}
		for (let i = this.size; i < this.lights.length; i++) this.lights[i]!.visible = false;
	}

	finish(): void {
		// Whoever draws the scene on their own (thumbnails, covers) sees the real lamps.
		this.group.visible = false;
		for (const light of this.off) light.visible = true;
		this.off.length = 0;
	}

	private lamp(i: number): THREE.PointLight {
		const known = this.lights[i];
		if (known) return known;
		const lamp = new THREE.PointLight(0xffffff, 0, 1);
		this.lights.push(lamp);
		this.group.add(lamp);
		return lamp;
	}

	/** After loading a map every shader is made anyway: start with room for all its lamps and nothing is left for later. */
	mapLoaded(): void { this.drawn = false; }

	private resize(needed: number, most: number, now: number) {
		if (this.pending && ((!this.pending.waiting.length && this.pending.programs.every((program) => program.isReady())) || now - this.pending.since > GIVE_UP)) {
			this.ready.add(this.pending.size);
			this.pending = null;
		}
		if (!this.drawn) { this.size = most; this.ready = new Set([most]); this.pending = null; this.prepareNext = 0; this.lowerSince = now; return; }
		if (needed >= this.size) this.lowerSince = now;
		if (needed > this.size) {
			// Some of the lamps now are better than none until the last shader is ready.
			for (const size of this.ready) if (size > this.size && size <= needed) this.size = size;
		} else if (needed < this.size && now - this.lowerSince > SHRINK_AFTER) {
			// Only to an amount that is ready: saving a light is not worth a pause.
			this.size = Math.min(this.size, ...[...this.ready].filter((size) => size >= needed));
			this.lowerSince = now;
		}
		this.prepareNext = needed > this.size && !this.pending && !this.ready.has(needed) ? needed : 0;
	}

	/** Called while the renderer still has the state of the picture just drawn: shaders depend on it. */
	drew(renderer: THREE.WebGLRenderer, camera: THREE.Camera, now: number): void {
		this.drawn = true;
		const properties = (renderer as unknown as { properties: { get(o: object): { currentProgram?: Program } } }).properties;
		if (this.prepareNext && !this.pending) {
			this.pending = { size: this.prepareNext, programs: [], waiting: this.samples(properties), since: now };
			this.prepareNext = 0;
		}
		// One shader at a time: the graphics driver makes them in a row, and all at once would hold the picture for seconds.
		if (!this.pending?.waiting.length || !this.pending.programs.every((program) => program.isReady())) return;
		this.compile(renderer, properties, camera, this.pending.size, this.pending.waiting.pop()!);
	}

	/** One mesh for each shader in use is enough: the rest share it. */
	private samples(properties: { get(o: object): { currentProgram?: Program } }): THREE.Object3D[] {
		const samples = new Map<Program, THREE.Object3D>();
		this.scene.traverseVisible((object) => {
			const material = (object as THREE.Mesh).material as THREE.Material | undefined;
			if (!material || Array.isArray(material) || !(material as THREE.MeshStandardMaterial & { lights?: boolean }).lights && !/Standard|Physical|Lambert|Phong|Toon/.test(material.type)) return;
			const program = properties.get(material).currentProgram;
			if (program && !samples.has(program)) samples.set(program, object);
		});
		return [...samples.values()];
	}

	private compile(renderer: THREE.WebGLRenderer, properties: { get(o: object): { currentProgram?: Program } }, camera: THREE.Camera, size: number, mesh: THREE.Object3D) {
		const lights: THREE.Object3D[] = [];
		this.scene.traverseVisible((object) => { if ((object as THREE.Light).isLight && object.parent !== this.group) lights.push(object); });
		for (let i = 0; i < size; i++) lights.push(this.lamp(i));
		const shown = this.lights.map((lamp) => lamp.visible);
		for (let i = 0; i < size; i++) this.lights[i]!.visible = true;
		// Looks like the map with other lights; a scene of its own, so the map's materials keep theirs.
		const stage = new THREE.Scene(), meshes = new THREE.Object3D();
		stage.fog = this.scene.fog; stage.environment = this.scene.environment; stage.background = this.scene.background;
		stage.traverseVisible = (visit) => { for (const light of lights) visit(light); };
		meshes.traverse = (visit) => { visit(mesh); };
		for (const material of (renderer as unknown as { compile(a: THREE.Object3D, b: THREE.Camera, c: THREE.Scene): Set<THREE.Material> }).compile(meshes, camera, stage)) {
			const program = properties.get(material).currentProgram;
			if (program) this.pending!.programs.push(program);
		}
		this.lights.forEach((lamp, i) => { lamp.visible = shown[i] ?? false; });
	}

	dispose(): void {
		this.group.removeFromParent();
		for (const lamp of this.lights) lamp.dispose();
		this.lights.length = 0;
	}
}
