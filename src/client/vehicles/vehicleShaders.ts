import * as THREE from "three";
import { trailMaterial } from "./VehicleSpeedTrails";

export type Program = { isReady(): boolean; getUniforms(): unknown; usedTimes?: number };
export type Insides = { properties: { get(o: object): { currentProgram?: Program; __webglTexture?: unknown; __version?: number } }; compile(a: THREE.Object3D, b: THREE.Camera, c: THREE.Scene): Set<THREE.Material> };

/** A scene of its own with the lights of the map: shaders made with it suit the map, whose materials keep their state. */
export function lightStage(scene: THREE.Scene): THREE.Scene {
	const lights: THREE.Object3D[] = [], stage = new THREE.Scene();
	scene.traverseVisible((object) => { if ((object as THREE.Light).isLight) lights.push(object); });
	stage.fog = scene.fog; stage.environment = scene.environment; stage.background = scene.background;
	stage.traverseVisible = (visit) => { for (const light of lights) visit(light); };
	return stage;
}

interface Work { meshes: THREE.Object3D[]; textures: THREE.Texture[]; body?: THREE.Object3D }
/** A driver that does not answer in this time is not waited for any longer, in milliseconds. */
const PATIENCE = 6000;
/** Milliseconds of each picture for what is already made or small. A garage shares most of its shaders: one per picture, dozens of vehicles took most of a minute to appear. */
const BUDGET = 3;
/** Pixels sent to the card in one picture, unless a single texture is larger. */
const PIXELS = 1024 * 1024;
/** Shaders kept although no vehicle uses them now: thrown away with the last model of their kind, they were made again when it came back. */
const KEEP = 96;
/** Shaders the driver makes at the same time behind a loading screen. */
const RUSH = 6;
/**
 * Shaders and textures of the first ride: the vehicles close by that were not in view yet, the trails, the tyre marks and, in the editor, the
 * rider who was hidden until then. The graphics driver takes hundreds of milliseconds to make each one. Asked for as soon
 * as there is a vehicle near, it makes them in the background and gets a few textures per picture; asked for by the first picture that needs them, the game
 * stops just when somebody gets on. Until all of a vehicle is ready it is not drawn: it appears a moment later, instead of
 * holding everybody's picture. The closest goes first, and the one being ridden is never left out.
 */
export class VehicleShaders {
	private readonly queue: THREE.Object3D[] = [];
	private readonly seen = new WeakSet<object>();
	private readonly own: THREE.Mesh[] = [];
	private readonly textures: THREE.Texture[] = [];
	private making: Program[] = [];
	private since = 0;
	private readonly kept = new Set<Program>();
	/** The vehicle whose shader is being made: it is not shown before that one is ready. */
	private owner: Work | null = null;
	private rider: THREE.Object3D | null = null;
	/** Behind a loading screen nobody sees a picture that takes long: the driver gets several shaders at a time. */
	rush = false;
	private readonly work = new Map<THREE.Object3D, Work>();
	/** `held` is what the scene leaves out of its next picture. */
	constructor(private readonly scene: THREE.Scene, private readonly skid: THREE.Material, private readonly held: Set<THREE.Object3D> = new Set()) {}

	/** Before the picture: a vehicle whose model has just arrived must not be drawn first and prepared later. */
	before(vehicles: readonly THREE.Object3D[], ridden: THREE.Object3D | null = null) {
		for (const vehicle of vehicles) {
			// Models come and go with the distance: each time one arrives, its materials are new.
			const look = (vehicle.userData.logicProperties?.vehicle as { look?: { kind?: string } } | undefined)?.look?.kind, body = (vehicle as { model?: THREE.Object3D | null }).model ?? (look === "glb" ? null : vehicle);
			if (!body || this.seen.has(body)) continue;
			const work: Work = { meshes: [], textures: [], body }; if (!this.add(vehicle, work)) continue; this.seen.add(body);
			if (work.meshes.length || work.textures.length) { this.work.set(vehicle, work); this.held.add(vehicle); }
		}
		for (const [vehicle, { body }] of this.work) {
			// Its model left before its turn: sent to the card now, nobody would ever take it out.
			if (body !== vehicle && (vehicle as { model?: THREE.Object3D | null }).model !== body || !vehicle.parent) { this.work.delete(vehicle); this.held.delete(vehicle); }
			else if (vehicle === ridden) this.held.delete(vehicle);
		}
	}
	/** What is left of the closest one; those that are done are shown. */
	private closest(at: THREE.Vector3): Work | null {
		let best: Work | null = null, near = Infinity;
		for (const [vehicle, work] of this.work) { if (!work.meshes.length && !work.textures.length) { if ((this.rush || work === this.owner) && this.making.length) continue; this.work.delete(vehicle); this.held.delete(vehicle); continue; } const far = vehicle.position.distanceToSquared(at); if (far < near) { near = far; best = work; } }
		return best;
	}

	/** Whether a vehicle this close is still loading or being prepared: worth a moment more of the loading screen. */
	busy(at: THREE.Vector3, vehicles: readonly THREE.Object3D[], reach: number): boolean {
		return vehicles.some((vehicle) => {
			if (vehicle.position.distanceToSquared(at) >= reach * reach || vehicle.userData.vehicleError) return false;
			const look = (vehicle.userData.logicProperties?.vehicle as { look?: { kind?: string } } | undefined)?.look?.kind;
			return this.work.has(vehicle) || (look === "glb" && !(vehicle as { model?: THREE.Object3D | null }).model);
		});
	}
	/** One more user of the shader than there are materials, so it stays. Only the renderer throws one away: when there are too many, one still in use goes back to its care. */
	private keep(program: Program) {
		if (program.usedTimes === undefined || this.kept.has(program)) return;
		if (this.kept.size >= KEEP) { const spare = [...this.kept].find((old) => old.usedTimes! > 1); if (!spare) return; spare.usedTimes!--; this.kept.delete(spare); }
		program.usedTimes++; this.kept.add(program);
	}

	/** Called right after the map is drawn, while the renderer still has the state its shaders depend on. */
	drew(renderer: THREE.WebGLRenderer, camera: THREE.Camera, vehicles: readonly THREE.Object3D[], rider?: THREE.Object3D | null) {
		if (!vehicles.length) return;
		if (!this.own.length) this.effects();
		if (rider && rider !== this.rider) { this.rider = rider; this.add(rider, { meshes: this.queue, textures: this.textures }); }
		this.before(vehicles);
		const { properties } = renderer as unknown as Insides, there = (t: THREE.Texture) => { const own = properties.get(t); return !!own.__webglTexture && own.__version === t.version; };
		const until = performance.now() + BUDGET; let stage: THREE.Scene | null = null, sent = 0;
		do {
			// The card is asked, not a list of what was done: a model that left took its textures and shaders with it.
			for (let list = this.textures.length ? this.textures : this.closest(camera.position)?.textures; list?.length;) {
				const texture = list.pop()!; if (there(texture)) continue;
				renderer.initTexture(texture); const { width = 0, height = 0 } = texture.image as { width?: number; height?: number }; sent += width * height || PIXELS;
				if (sent >= PIXELS || performance.now() >= until) return;
			}
			// One at a time: the driver makes them in a row, and all at once would hold the picture.
			if (!(this.rush && this.making.length < RUSH) && !this.making.every((program) => program.isReady())) { if (performance.now() - this.since < PATIENCE) return; this.making.length = 0; }
			// Ready is not the end: the first use still makes the driver finish it, so that happens here as well.
			const done = this.making.findIndex((program) => program.isReady());
			if (done >= 0) { const [program] = this.making.splice(done, 1) as [Program]; program.getUniforms(); this.keep(program); continue; }
			const own = this.queue.length ? null : this.closest(camera.position), next = (own?.meshes ?? this.queue).pop();
			if (!next) { if (own) continue; return; }
			this.since = performance.now(); this.owner = own; stage ??= lightStage(this.scene);
			const one = new THREE.Object3D(), made = renderer.info?.programs?.length; one.traverse = (visit) => { visit(next); };
			for (const material of (renderer as unknown as Insides).compile(one, camera, stage)) { const { currentProgram } = properties.get(material); if (currentProgram) this.making.push(currentProgram); }
			// A new shader is the driver's work for the pictures to come; one that was there goes on.
			if (made === undefined || renderer.info.programs!.length > made) { if (this.rush && this.making.length < RUSH) continue; return; }
		} while (performance.now() < until);
	}
	/** False while its model is still loading: until then there is only a wireframe box. */
	private add(root: THREE.Object3D, work: Work): boolean {
		let found = false; const mine = new Set<unknown>();
		root.traverse((object) => { const { material, geometry } = object as THREE.Mesh; if (!((object as THREE.Mesh).isMesh || (object as unknown as THREE.Line).isLine) || !material || Array.isArray(material) || (material as THREE.MeshBasicMaterial).wireframe) return; found = true; 
			// One material on two kinds of geometry is two shaders.
			const kind = `${material.uuid} ${Object.keys(geometry.attributes).sort()} ${Object.keys(geometry.morphAttributes)} ${(object as THREE.SkinnedMesh).isSkinnedMesh} ${object.receiveShadow}`;
			if (!mine.has(kind)) { mine.add(kind); work.meshes.push(object);
			for (const value of Object.values(material)) if ((value as THREE.Texture | null)?.isTexture && (value as THREE.Texture).image && !mine.has(value)) { mine.add(value); work.textures.push(value); } } });
		return found;
	}
	private effects() {
		const flat = new THREE.PlaneGeometry(0.01, 0.01), tinted = flat.clone(); tinted.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12), 3));
		this.own.push(new THREE.Mesh(flat, this.skid), new THREE.Mesh(tinted, trailMaterial())); this.queue.push(...this.own);
	}
	/** Only with the game: a shader nobody uses is thrown away, and the next skid would make it again. */
	dispose() { for (const program of this.kept) if (program.usedTimes! > 1) program.usedTimes!--; this.kept.clear(); for (const mesh of this.own) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); } this.own.length = this.queue.length = this.textures.length = 0; for (const vehicle of this.work.keys()) this.held.delete(vehicle); this.work.clear(); }
}
