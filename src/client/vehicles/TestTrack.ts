import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { VEHICLE_FAMILIES, type VehicleController } from "../../../server/shared/vehicleContract";
import type { VehicleSurfaceId } from "./vehicleSurface";

type V3 = [number, number, number];
/** The lake: its surface and its shores (x and z, from and to). */
const WATER_TOP = -0.5, LAKE = { x: [160, 400], z: [-300, 60] } as const, FAR = 1400;
export interface TrackSpot { id: string; name: string; position: V3; yaw: number; medium?: "air" | "water"; /** Only for these. */ only?: VehicleController; /** Metres per second it already has: it starts in the air. */ speed?: number }
/** Where the driver can start, facing the thing to try. Yaw in degrees, 0 looks at -Z. */
export const TRACK_SPOTS: readonly TrackSpot[] = [
	{ id: "recta", name: "Recta y frenado", position: [0, 0, 20], yaw: 0 },
	{ id: "baches", name: "Baches y piedras", position: [34, 0, 20], yaw: 0 },
	{ id: "rampas", name: "Rampas", position: [58, 0, 20], yaw: 0 },
	{ id: "pendientes", name: "Pendientes", position: [86, 0, 20], yaw: 0 },
	{ id: "slalom", name: "Slalom", position: [-30, 0, 20], yaw: 0 },
	{ id: "superficies", name: "Superficies", position: [-58, 0, 20], yaw: 0 },
	{ id: "choques", name: "Choques", position: [112, 0, 20], yaw: 0 },
	{ id: "helipuerto", name: "Helipuerto", position: [-172, 0.12, 10], yaw: 0, medium: "air", only: "helicopter" },
	{ id: "azotea", name: "Azotea", position: [-172, 14.12, -70], yaw: 0, medium: "air", only: "helicopter" },
	{ id: "pista-vuelo", name: "Pista de despegue", position: [-120, 0, 30], yaw: 0, medium: "air" },
	{ id: "aproximacion", name: "Aterrizar", position: [-120, 26, 270], yaw: 0, medium: "air", only: "plane", speed: 24 },
	{ id: "en-vuelo", name: "Aros en el aire", position: [-120, 40, 60], yaw: 0, medium: "air", only: "plane", speed: 32 },
	{ id: "muelle", name: "Muelle", position: [184, WATER_TOP, 0], yaw: 0, medium: "water" },
	{ id: "boyas", name: "Boyas", position: [250, WATER_TOP, 0], yaw: 0, medium: "water" },
	{ id: "canal", name: "Canal de rocas", position: [330, WATER_TOP, 0], yaw: 0, medium: "water" },
];
/** Where each family can start. Every one of them shares the same world. */
export function spotsFor(controller: VehicleController): readonly TrackSpot[] { const { medium } = VEHICLE_FAMILIES[controller]; return TRACK_SPOTS.filter((s) => (controller === "hover" || (s.medium ?? "land") === medium) && (!s.only || s.only === controller)); }

/** A place to try vehicles in. Everything solid is a box, drawn in one call; the surfaces are declared, not guessed. */
export class TestTrack {
	readonly group = new THREE.Group();
	private bodies: RAPIER.RigidBody[] = [];
	private boxes: { matrix: THREE.Matrix4; color: string }[] = [];
	private cones: { body: RAPIER.RigidBody; at: THREE.Vector3 }[] = [];
	private coneMesh: THREE.InstancedMesh | null = null;
	private matrix = new THREE.Matrix4();
	private turn = new THREE.Quaternion();
	private spot = new THREE.Vector3();
	private owned: { dispose(): void }[] = [];

	constructor(private scene: THREE.Scene, private world: RAPIER.World) {
		this.build();
		scene.add(this.group);
	}

	/** Solid box standing on `at`'s height when `sit`. Angle in degrees around X, rising towards -Z when positive. */
	private box(at: V3, size: V3, color: string, options: { pitch?: number; yaw?: number; roll?: number; solid?: boolean } = {}) {
		const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler((options.pitch ?? 0) * Math.PI / 180, (options.yaw ?? 0) * Math.PI / 180, -(options.roll ?? 0) * Math.PI / 180, "YXZ"));
		this.boxes.push({ matrix: new THREE.Matrix4().compose(new THREE.Vector3(...at), rotation, new THREE.Vector3(...size)), color });
		if (options.solid === false) return null;
		const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...at).setRotation(rotation));
		this.world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setFriction(1), body);
		this.bodies.push(body);
		return body;
	}
	/** Ramp from the ground at `z` up to `height`, going towards -Z. */
	private ramp(x: number, z: number, width: number, height: number, degrees: number, color: string) {
		const angle = degrees * Math.PI / 180, length = height / Math.sin(angle), thick = 0.3;
		this.box([x, height / 2 - Math.cos(angle) * thick / 2, z - Math.cos(angle) * length / 2 - Math.sin(angle) * thick / 2], [width, thick, length], color, { pitch: degrees });
		return z - Math.cos(angle) * length;
	}
	private sign(text: string, at: V3, color = "#e8f6ff") {
		const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 96;
		const c = canvas.getContext("2d")!; c.fillStyle = "#0e1622"; c.fillRect(0, 0, 512, 96); c.fillStyle = color; c.font = "700 52px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, 256, 50, 480);
		const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
		const geometry = new THREE.PlaneGeometry(5.2, 0.98), material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
		const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...at); this.group.add(mesh); this.owned.push(texture, geometry, material);
		for (const side of [-2.3, 2.3]) this.box([at[0] + side, at[1] / 2, at[2] - 0.06], [0.12, at[1], 0.12], "#51606f", { solid: false });
	}
	/** Ground that behaves differently. It carries its surface like any map object does. */
	private pad(surface: VehicleSurfaceId, at: V3, size: V3, color: string) {
		const rigidBody = this.box(at, size, color), marker = new THREE.Object3D();
		marker.userData = { rigidBody, logicProperties: { vehicleSurface: surface } };
		this.scene.add(marker); this.owned.push({ dispose: () => marker.removeFromParent() });
	}

	private build() {
		const ROAD = "#3d4754", LINE = "#dfe7ee", GRASS = "#67855a", ORANGE = "#f08a3c", TEAL = "#2f8f97", SAND = "#d9bd84", STONE = "#8b939c";
		// One piece of ground on each side of the lake, far enough to fly over.
		const slab = (x0: number, x1: number, z0: number, z1: number, top = 0, color = GRASS) => this.box([(x0 + x1) / 2, top - 0.5, (z0 + z1) / 2], [x1 - x0, 1, z1 - z0], color);
		slab(-FAR, LAKE.x[0], -FAR, FAR); slab(LAKE.x[1], FAR, -FAR, FAR); slab(LAKE.x[0], LAKE.x[1], -FAR, LAKE.z[0]); slab(LAKE.x[0], LAKE.x[1], LAKE.z[1], FAR);
		// Every lane is painted on the same flat ground: only what is lifted has an edge.
		const paint = (x: number, z: number, w: number, d: number, color: string, y = 0.005, yaw = 0) => this.box([x, y, z], [w, 0.01, d], color, { solid: false, yaw });
		for (const { position: [x] } of spotsFor("wheeled")) paint(x, -90, 13, 240, ROAD);
		for (let z = 10; z > -205; z -= 10) paint(0, z, 0.22, 4, LINE, 0.012);
		// Edges, and patches in the grass: without something passing by, no speed is felt.
		for (const { position: [x] } of spotsFor("wheeled")) for (const side of [-6.1, 6.1]) paint(x + side, -90, 0.18, 240, LINE, 0.011);
		const some = (i: number, n: number) => { const s = Math.sin(i * 57.3 + n * 211.9) * 43758.5; return s - Math.floor(s); };
		const lanes = [...spotsFor("wheeled").map(({ position }) => position[0]), -120];
		for (let i = 0; i < 700; i++) {
			const x = -300 + some(i, 1) * 440, z = 60 - some(i, 2) * 460, size = 1.5 + some(i, 3) * 6, near = z < 45 && z > -245;
			if (near && (lanes.some((lane) => Math.abs(x - lane) < 8 + size * 0.75) || (x > -46 && x < 16 && (z > 5 || z < -190)) || (x < -155 && x > -190))) continue;
			paint(x, z, size, size * (0.5 + some(i, 4) * 0.5), i % 3 ? "#5c7a50" : "#76935f", 0.004 + (i % 4) * 0.001, some(i, 5) * 90);
		}

		// Straight: a mark every 20 m, then the place to brake.
		for (let i = 1; i <= 9; i++) for (const side of [-6.9, 6.9]) this.box([side, 0.4, 20 - i * 20], [0.25, 0.8, 0.25], i % 5 ? LINE : ORANGE, { solid: false });
		paint(0, -170, 13, 0.8, ORANGE, 0.014); for (let i = 0; i < 4; i++) paint(0, -178 - i * 6, 13, 0.35, LINE, 0.014);
		this.sign("FRENÁ", [0, 5.4, -170], "#ffb37a"); for (const x of [-6.9, 6.9]) this.box([x, 2.7, -170], [0.3, 5.4, 0.3], ORANGE);

		// Wide loop: joins the straight with the slalom lane at both ends.
		for (const [z, from] of [[-205, 0], [20, Math.PI]] as const) for (let i = 0; i <= 18; i++) {
			const a = from + i / 18 * Math.PI, r = 15; paint(-15 + Math.cos(a) * r, z - Math.sin(a) * r, 13, 3.6, i % 2 ? ROAD : "#434e5c", 0.004, a * 180 / Math.PI);
		}

		// Bumps: alternate sides first, so that each wheel is seen working alone; then rows, then stones.
		this.sign("BACHES", [34, 4.6, 4]);
		for (let i = 0; i < 10; i++) this.box([34 + (i % 2 ? 1.1 : -1.1), 0.02, -4 - i * 3.2], [1.9, 0.3, 0.7], i % 2 ? ORANGE : LINE, { pitch: 0 });
		for (let i = 0; i < 9; i++) this.box([34, 0.0, -46 - i * 1.9], [9, 0.24, 0.6], TEAL);
		for (let i = 0; i < 26; i++) { const r = (n: number) => { const s = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return s - Math.floor(s); }; this.box([34 + (r(1) - 0.5) * 9, -0.02, -72 - r(2) * 34], [0.5 + r(3) * 0.9, 0.22 + r(4) * 0.36, 0.5 + r(5) * 0.9], STONE, { yaw: r(6) * 90 }); }
		for (let i = 0; i < 5; i++) { const end = this.ramp(34, -120 - i * 9, 9, 0.55, 14, SAND); this.box([34, 0.275, end - 0.5], [9, 0.55, 1], SAND); }

		// Jumps, each one longer.
		this.sign("RAMPAS", [58, 4.6, 4]);
		for (const [z, height, degrees] of [[-10, 0.9, 12], [-55, 1.6, 16], [-110, 2.4, 20]] as const) {
			this.ramp(58, z, 7, height, degrees, ORANGE);
			for (const side of [-3.7, 3.7]) this.box([58 + side, 0.35, z - 3], [0.2, 0.7, 6], LINE, { solid: false });
		}

		// Hills: up, a flat top and down again.
		this.sign("PENDIENTES", [86, 4.6, 4]);
		for (const [z, height, degrees] of [[-8, 3, 12], [-70, 5, 22]] as const) {
			const top = this.ramp(86, z, 10, height, degrees, SAND), deck = 12;
			this.box([86, height - 0.15, top - deck / 2], [10, 0.3, deck], SAND);
			const run = z - top; this.box([86, height / 2 - Math.cos(degrees * Math.PI / 180) * 0.15, top - deck - run / 2 + Math.sin(degrees * Math.PI / 180) * 0.15], [10, 0.3, height / Math.sin(degrees * Math.PI / 180)], SAND, { pitch: -degrees });
		}

		// Cones that fall when touched.
		this.sign("SLALOM", [-30, 4.6, 4]);
		for (let i = 0; i < 12; i++) this.cones.push(this.cone(-30 + (i % 2 ? 0.9 : -0.9), -8 - i * 11));
		const geometry = new THREE.ConeGeometry(0.28, 0.75, 8), material = new THREE.MeshLambertMaterial({ color: "#ff7b2e", flatShading: true });
		this.coneMesh = new THREE.InstancedMesh(geometry, material, this.cones.length); this.coneMesh.castShadow = true; this.coneMesh.frustumCulled = false; this.group.add(this.coneMesh); this.owned.push(geometry, material, this.coneMesh);

		// Same speed, same turn, five kinds of ground.
		this.sign("SUPERFICIES", [-58, 4.6, 4]);
		([["dirt", "Tierra", "#8a6846"], ["grass", "Hierba", "#5f8f4a"], ["sand", "Arena", "#d9bd84"], ["ice", "Hielo", "#cfeaf6"]] as const).forEach(([id, name, color], i) => { const z = -22 - i * 42; this.pad(id, [-58, -0.47, z], [24, 1, 36], color); this.sign(name, [-73, 2.4, z + 16]); });

		// A parked car to push, and past it a wall that does not give.
		this.sign("CHOQUES", [112, 4.6, 4]); this.box([112, 1.1, -62], [11, 2.2, 1.6], STONE); for (let i = 0; i < 4; i++) this.box([107.8 + i * 2.8, 1.1, -61.15], [1.4, 1.5, 0.1], i % 2 ? ORANGE : LINE, { solid: false });

		this.airfield(paint, ROAD, LINE, ORANGE, TEAL);
		this.lake(ORANGE, LINE, STONE, SAND);

		const cube = new THREE.BoxGeometry(1, 1, 1), paintMaterial = new THREE.MeshLambertMaterial(), mesh = new THREE.InstancedMesh(cube, paintMaterial, this.boxes.length), tint = new THREE.Color();
		this.boxes.forEach(({ matrix, color }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.set(color)); });
		mesh.receiveShadow = true; mesh.castShadow = true; mesh.frustumCulled = false; this.group.add(mesh); this.owned.push(cube, paintMaterial, mesh); this.boxes = [];
	}
	/** Runway, helipads, rings to fly through and things of a known height to read how high one is. */
	private airfield(paint: (x: number, z: number, w: number, d: number, color: string, y?: number) => unknown, road: string, line: string, orange: string, teal: string) {
		const lane = -120;
		paint(lane, -100, 16, 280, road); for (let z = 20; z > -235; z -= 14) paint(lane, z, 0.4, 7, line, 0.012);
		for (const z of [34, -234]) for (let i = 0; i < 6; i++) paint(lane - 6 + i * 2.4, z, 1.1, 6, line, 0.012);
		for (let z = 40; z >= -240; z -= 20) for (const side of [-8.6, 8.6]) this.box([lane + side, 0.15, z], [0.3, 0.3, 0.3], "#ffe9a8", { solid: false });
		this.sign("DESPEGUE", [lane + 14, 4.6, 6]);
		const pad = (x: number, y: number, z: number) => {
			this.box([x, y + 0.06, z], [14, 0.12, 14], road); const mark = (dx: number, dz: number, w: number, d: number, color = line) => this.box([x + dx, y + 0.13, z + dz], [w, 0.02, d], color, { solid: false });
			for (const s of [-1, 1]) { mark(s * 6.4, 0, 0.4, 13.2, orange); mark(0, s * 6.4, 13.2, 0.4, orange); mark(s * 1.4, 0, 0.7, 4.4); } mark(0, 0, 2.2, 0.7);
		};
		pad(-172, 0, 10); this.box([-172, 7, -70], [16, 14, 16], "#7f8c99"); pad(-172, 14, -70);
		for (let floor = 0; floor < 4; floor++) this.box([-172, 2.6 + floor * 3.2, -70], [16.2, 1.2, 16.2], "#4c6478", { solid: false });
		// Towers with a stripe every ten metres.
		for (const [x, z, height] of [[-215, -140, 20], [-150, -190, 40], [-215, -260, 60]] as const) { this.box([x, height / 2, z], [5, height, 5], "#c9d2d9"); for (let y = 10; y <= height; y += 10) this.box([x, y - 0.6, z], [5.2, 1.2, 5.2], y % 20 ? teal : orange, { solid: false }); }
		const rings = [[-172, 12, -150], [-182, 18, -215], [-150, 24, -285], [-120, 24, -330], [-90, 30, -290], [-60, 22, -330]] as const, geometry = new THREE.TorusGeometry(6, 0.35, 6, 28), material = new THREE.MeshLambertMaterial({ color: "#ffb52e", emissive: "#5a3300" }), mesh = new THREE.InstancedMesh(geometry, material, rings.length);
		rings.forEach(([x, y, z], i) => { const next = rings[i + 1] ?? [x, y, z - 40], turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(next[0] - x, next[2] - z), 0)); mesh.setMatrixAt(i, this.matrix.compose(this.spot.set(x, y, z), turn, ONE)); });
		mesh.frustumCulled = false; this.group.add(mesh); this.owned.push(geometry, material, mesh);
		// Trees: something of a known size passing by says how fast one goes.
		const r = (i: number, n: number) => { const s = Math.sin(i * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); };
		for (let i = 0; i < 70; i++) {
			const side = i % 2, x = side ? -240 - r(i, 1) * 170 : -98 + r(i, 1) * 24, z = 40 - r(i, 2) * 420; if (!side && z < -10 && x > -90) continue;
			const tall = 3.5 + r(i, 3) * 3; this.box([x, tall * 0.2, z], [0.45, tall * 0.4, 0.45], "#6b4d33"); this.box([x, tall * 0.65, z], [2 + r(i, 4), tall * 0.55, 2 + r(i, 5)], i % 3 ? "#4b7a45" : "#5d8c4c", { solid: false, yaw: r(i, 6) * 90 });
		}
	}
	/** Real water, declared as any map declares it, with a dock, buoys, rocks and a ramp out. */
	private lake(orange: string, line: string, stone: string, sand: string) {
		const [x0, x1] = LAKE.x, [z0, z1] = LAKE.z, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, depth = 6;
		this.box([cx, WATER_TOP - depth - 0.5, cz], [w, 1, d], "#3c6a78");
		for (const [x, z, bw, bd] of [[x0, cz, 1.6, d], [x1, cz, 1.6, d], [cx, z0, w, 1.6], [cx, z1, w, 1.6]] as const) this.box([x, -depth / 2 - 0.02, z], [bw, depth, bd], sand);
		const water = new THREE.Object3D(); water.position.set(cx, WATER_TOP - depth / 2, cz); water.userData = { originalScale: { x: w, y: depth, z: d }, logicProperties: { vehicleSurface: "water" } }; this.scene.add(water); this.owned.push({ dispose: () => water.removeFromParent() });
		const geometry = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material = new THREE.MeshLambertMaterial({ color: "#2f86a8", transparent: true, opacity: 0.86 }), sheet = new THREE.Mesh(geometry, material); sheet.position.set(cx, WATER_TOP, cz); sheet.receiveShadow = true; this.group.add(sheet); this.owned.push(geometry, material);
		// Still water says nothing about speed: light streaks do.
		const r = (i: number, n: number) => { const s = Math.sin(i * 73.1 + n * 151.7) * 43758.5; return s - Math.floor(s); };
		for (let i = 0; i < 260; i++) this.box([x0 + 4 + r(i, 1) * (w - 8), WATER_TOP + 0.012, z0 + 4 + r(i, 2) * (d - 8)], [1 + r(i, 3) * 2.6, 0.01, 0.12], "#8fc4d6", { solid: false, yaw: r(i, 4) * 24 });
		// Dock, with posts to go around.
		this.box([176, -0.15, 12], [32, 0.3, 4], "#9a7650"); this.box([190, -0.15, -4], [3.4, 0.3, 30], "#9a7650"); for (let i = 0; i < 6; i++) for (const s of [-1.5, 1.5]) this.box([190 + s, -1, 9 - i * 5], [0.3, 3, 0.3], "#6b4d33");
		// A ramp down into the water, on the shore.
		this.box([170, -1.75, 40], [22, 0.4, 10], sand, { roll: 9 });
		const buoy = (x: number, z: number, color: string) => { this.box([x, WATER_TOP + 0.35, z], [0.9, 1.5, 0.9], color); this.box([x, WATER_TOP + 1.3, z], [0.35, 0.5, 0.35], line, { solid: false }); };
		for (let i = 0; i < 10; i++) buoy(250 + (i % 2 ? 7 : -7), -24 - i * 22, i % 2 ? orange : "#e64b3c");
		for (let i = 0; i < 22; i++) { const side = i % 2 ? 1 : -1, z = -20 - i * 9; this.box([330 + Math.sin(i * 0.5) * 9 + side * 11, WATER_TOP - 0.4, z], [4 + r(i, 7) * 3, 3 + r(i, 8) * 2.4, 5 + r(i, 9) * 3], stone, { yaw: r(i, 5) * 80 }); }
		this.sign("MUELLE", [176, 3.6, 14]); this.sign("BOYAS", [250, 4.2, -14]); this.sign("ROCAS", [330, 4.2, -10]);
		for (let i = 0; i < 40; i++) { const west = i % 2, x = west ? x0 - 4 - r(i, 1) * 7 : x1 + 5 + r(i, 1) * 40, z = z0 + r(i, 2) * d, tall = 3.5 + r(i, 3) * 3; this.box([x, tall * 0.2, z], [0.45, tall * 0.4, 0.45], "#6b4d33"); this.box([x, tall * 0.65, z], [2 + r(i, 4), tall * 0.55, 2 + r(i, 5)], i % 3 ? "#4b7a45" : "#5d8c4c", { solid: false, yaw: r(i, 6) * 90 }); }
	}
	private cone(x: number, z: number) {
		const at = new THREE.Vector3(x, 0.38, z), body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setAngularDamping(1.5).setLinearDamping(0.4));
		this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.375, 0.24).setMass(4).setFriction(0.8), body); this.bodies.push(body);
		return { body, at };
	}
	update() {
		if (!this.coneMesh) return;
		this.cones.forEach(({ body }, i) => { const t = body.translation(), r = body.rotation(); this.coneMesh!.setMatrixAt(i, this.matrix.compose(this.spot.set(t.x, t.y, t.z), this.turn.set(r.x, r.y, r.z, r.w), ONE)); });
		this.coneMesh.instanceMatrix.needsUpdate = true;
	}
	reset() { for (const { body, at } of this.cones) { body.setTranslation(at, true); body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); body.setLinvel(ZERO, true); body.setAngvel(ZERO, true); } }
	dispose() { this.group.removeFromParent(); for (const thing of this.owned) thing.dispose(); for (const body of this.bodies) this.world.removeRigidBody(body); this.bodies = []; this.cones = []; this.coneMesh = null; }
}
const ONE = new THREE.Vector3(1, 1, 1), ZERO = { x: 0, y: 0, z: 0 };
