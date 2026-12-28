import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { VehicleSurfaceId } from "./vehicleSurface";

type V3 = [number, number, number];
export interface TrackSpot { id: string; name: string; position: V3; yaw: number }
/** Where the driver can start, facing the thing to try. Yaw in degrees, 0 looks at -Z. */
export const TRACK_SPOTS: readonly TrackSpot[] = [
	{ id: "recta", name: "Recta y frenado", position: [0, 0, 20], yaw: 0 },
	{ id: "baches", name: "Baches y piedras", position: [34, 0, 20], yaw: 0 },
	{ id: "rampas", name: "Rampas", position: [58, 0, 20], yaw: 0 },
	{ id: "pendientes", name: "Pendientes", position: [86, 0, 20], yaw: 0 },
	{ id: "slalom", name: "Slalom", position: [-30, 0, 20], yaw: 0 },
	{ id: "superficies", name: "Superficies", position: [-58, 0, 20], yaw: 0 },
];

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
	private box(at: V3, size: V3, color: string, options: { pitch?: number; yaw?: number; solid?: boolean } = {}) {
		const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler((options.pitch ?? 0) * Math.PI / 180, (options.yaw ?? 0) * Math.PI / 180, 0, "YXZ"));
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
		this.box([0, -0.5, -110], [280, 1, 330], GRASS);
		// Every lane is painted on the same flat ground: only what is lifted has an edge.
		const paint = (x: number, z: number, w: number, d: number, color: string, y = 0.005, yaw = 0) => this.box([x, y, z], [w, 0.01, d], color, { solid: false, yaw });
		for (const { position: [x] } of TRACK_SPOTS) paint(x, -90, 13, 240, ROAD);
		for (let z = 10; z > -205; z -= 10) paint(0, z, 0.22, 4, LINE, 0.012);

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

		const cube = new THREE.BoxGeometry(1, 1, 1), paintMaterial = new THREE.MeshLambertMaterial(), mesh = new THREE.InstancedMesh(cube, paintMaterial, this.boxes.length), tint = new THREE.Color();
		this.boxes.forEach(({ matrix, color }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.set(color)); });
		mesh.receiveShadow = true; mesh.castShadow = true; mesh.frustumCulled = false; this.group.add(mesh); this.owned.push(cube, paintMaterial, mesh); this.boxes = [];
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
