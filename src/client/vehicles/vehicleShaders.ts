import * as THREE from "three";
import { trailMaterial } from "./VehicleSpeedTrails";

type Program = { isReady(): boolean; getUniforms(): unknown };
type Insides = { properties: { get(o: object): { currentProgram?: Program } }; compile(a: THREE.Object3D, b: THREE.Camera, c: THREE.Scene): Set<THREE.Material> };

const NEAR = 45;
/** A driver that does not answer in this time is not waited for any longer, in milliseconds. */
const PATIENCE = 6000;
/**
 * Shaders and textures of the first ride: the vehicles close by that were not in view yet, the trails, the tyre marks and, in the editor, the
 * rider who was hidden until then. The graphics driver takes hundreds of milliseconds to make each one. Asked for as soon
 * as there is a vehicle near, it makes them in the background and gets one texture per picture; asked for by the first picture that needs them, the game
 * stops just when somebody gets on.
 */
export class VehicleShaders {
	private readonly queue: THREE.Object3D[] = [];
	private readonly seen = new WeakSet<object>();
	private readonly own: THREE.Mesh[] = [];
	private readonly textures: THREE.Texture[] = [];
	private making: Program[] = [];
	private since = 0;
	private rider: THREE.Object3D | null = null;
	constructor(private readonly scene: THREE.Scene, private readonly skid: THREE.Material) {}

	/** Called right after the map is drawn, while the renderer still has the state its shaders depend on. */
	drew(renderer: THREE.WebGLRenderer, camera: THREE.Camera, vehicles: readonly THREE.Object3D[], rider?: THREE.Object3D | null) {
		if (!vehicles.length) return;
		if (!this.own.length) this.effects();
		if (rider && rider !== this.rider) { this.rider = rider; this.add(rider); }
		for (const vehicle of vehicles) if (!this.seen.has(vehicle) && vehicle.position.distanceToSquared(camera.position) < NEAR * NEAR && this.add(vehicle)) this.seen.add(vehicle);
		const texture = this.textures.pop(); if (texture) { renderer.initTexture(texture); return; }
		// One at a time: the driver makes them in a row, and all at once would hold the picture.
		if (!this.making.every((program) => program.isReady())) { if (performance.now() - this.since < PATIENCE) return; this.making.length = 0; }
		// Ready is not the end: the first use still makes the driver finish it, so that happens here as well.
		if (this.making.length) { this.making.pop()!.getUniforms(); return; }
		if (!this.queue.length) return;
		const { properties } = renderer as unknown as Insides; let next = this.queue.pop();
		while (next && properties.get((next as THREE.Mesh).material as THREE.Material).currentProgram) next = this.queue.pop();
		if (!next) return; this.since = performance.now();
		const lights: THREE.Object3D[] = [], stage = new THREE.Scene(), one = new THREE.Object3D(), mesh = next;
		this.scene.traverseVisible((object) => { if ((object as THREE.Light).isLight) lights.push(object); });
		// A scene of its own with the lights of the map: the materials of the map keep their state.
		stage.fog = this.scene.fog; stage.environment = this.scene.environment; stage.background = this.scene.background;
		stage.traverseVisible = (visit) => { for (const light of lights) visit(light); };
		one.traverse = (visit) => { visit(mesh); };
		for (const material of (renderer as unknown as Insides).compile(one, camera, stage)) { const { currentProgram } = properties.get(material); if (currentProgram) this.making.push(currentProgram); }
	}
	/** False while its model is still loading: until then there is only a wireframe box. */
	private add(root: THREE.Object3D): boolean {
		let found = false;
		root.traverse((object) => { const { material, isMesh } = object as THREE.Mesh; if (!isMesh || !material || Array.isArray(material) || (material as THREE.MeshBasicMaterial).wireframe) return; found = true; if (!this.seen.has(material)) { this.seen.add(material); this.queue.push(object);
			for (const value of Object.values(material)) if ((value as THREE.Texture | null)?.isTexture && (value as THREE.Texture).image && !this.seen.has(value)) { this.seen.add(value); this.textures.push(value); } } });
		return found;
	}
	private effects() {
		const flat = new THREE.PlaneGeometry(0.01, 0.01), tinted = flat.clone(); tinted.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12), 3));
		this.own.push(new THREE.Mesh(flat, this.skid), new THREE.Mesh(tinted, trailMaterial())); this.queue.push(...this.own);
	}
	/** Only with the game: a shader nobody uses is thrown away, and the next skid would make it again. */
	dispose() { for (const mesh of this.own) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); } this.own.length = this.queue.length = this.textures.length = 0; }
}
