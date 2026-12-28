import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { Vec3, VehicleDefinition, VehicleSeatPlace } from "../../../../server/shared/vehicleContract";
import { createVehicleModel, findNode, readModelTree, type ModelTreeNode, type VehicleVisual } from "../../vehicles/VehicleModel";
import { partAt } from "../../vehicles/vehicleParts";
import type { VehicleSelection } from "./vehicleDraft";

export type GizmoMode = "translate" | "rotate" | "scale";
export type RigAid = "chassis" | "wheels" | "seats" | "cameras" | "com" | "rotors" | "water";
export const AID_COLORS: Record<RigAid, string> = { chassis: "#ff9d3c", wheels: "#35d3ff", seats: "#5fe08a", cameras: "#c58bff", com: "#ffe14d", rotors: "#ff7fa8", water: "#4aa8ff" };
export interface GizmoMove { position: Vec3; quaternion: THREE.Quaternion; scale: Vec3; /** From where the drag began. */ delta: THREE.Matrix4; turned: THREE.Quaternion; start: THREE.Vector3 }
const material = (color: string, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
const BOX = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));

/** The table where the vehicle stands: light, floor, guides and handles. The vehicle's own space is the world's. */
export class VehicleStage {
	readonly scene = new THREE.Scene();
	readonly gizmo: TransformControls;
	private proxy = new THREE.Object3D();
	private floor: THREE.Mesh;
	private grid: THREE.GridHelper;
	private front: THREE.Mesh;
	private aids = new THREE.Group();
	private outline = new THREE.Group();
	private hinted = new THREE.Group();
	private sun: THREE.DirectionalLight;
	private lines = Object.fromEntries(Object.entries(AID_COLORS).map(([k, c]) => [k, material(c, 0.95)])) as Record<RigAid, THREE.LineBasicMaterial>;
	private faint = material(AID_COLORS.wheels, 0.5);
	private ring = new THREE.LineBasicMaterial({ color: AID_COLORS.wheels });
	private behind = material(AID_COLORS.wheels, 0.16);
	private dimCamera = material(AID_COLORS.cameras, 0.9);
	private plumb = material(AID_COLORS.com, 0.7);
	private swept = new THREE.MeshBasicMaterial({ color: AID_COLORS.rotors, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
	private through = new THREE.MeshBasicMaterial({ color: AID_COLORS.seats, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false });
	private solids = Object.fromEntries(Object.entries(AID_COLORS).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false })])) as Record<RigAid, THREE.MeshLambertMaterial>;
	private chosen = material("#ffffff", 1);
	private people = Object.fromEntries((["driver", "passenger", "dim"] as const).map((k) => [k, new THREE.MeshLambertMaterial({ color: k === "driver" ? "#5fe08a" : k === "passenger" ? "#7db8ff" : "#93a4b5", flatShading: true, ...(k === "dim" ? { transparent: true, opacity: 0.28, depthWrite: false } : {}) })])) as Record<"driver" | "passenger" | "dim", THREE.MeshLambertMaterial>;
	/** Guides over the body, or only where they are really seen. */
	xray = true;
	private shared: THREE.BufferGeometry[] = [];
	private handles: { object: THREE.Object3D; selection: VehicleSelection }[] = [];
	private startMatrix = new THREE.Matrix4();
	private grabbed = false;
	visual: VehicleVisual | null = null;
	tree: ModelTreeNode[] = [];
	private raycaster = new THREE.Raycaster();

	constructor(camera: THREE.PerspectiveCamera, canvas: HTMLElement, private callbacks: { move(move: GizmoMove): void; done(): void; loaded(error?: string): void }) {
		this.scene.background = new THREE.Color("#18222f"); this.scene.fog = new THREE.Fog("#18222f", 22, 60);
		this.sun = new THREE.DirectionalLight("#fff3df", 2.6); this.sun.position.set(-4, 9, -6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
		Object.assign(this.sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 25 }); this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.02;
		const fill = new THREE.DirectionalLight("#9fc4ff", 0.9); fill.position.set(6, 4, 7);
		this.floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#26333f", roughness: 0.95 })); this.floor.receiveShadow = true;
		this.grid = new THREE.GridHelper(20, 40, "#5d7891", "#374857"); (this.grid.material as THREE.Material).transparent = true; (this.grid.material as THREE.Material).opacity = 0.55;
		const arrow = new THREE.Shape([[-0.07, 0], [0.07, 0], [0.07, 0.42], [0.2, 0.42], [0, 0.75], [-0.2, 0.42], [-0.07, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)));
		this.front = new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#4b8dff" }));
		this.scene.add(this.front, new THREE.HemisphereLight("#dcebff", "#4a4238", 1.5), this.sun, fill, this.floor, this.grid, this.aids, this.outline, this.hinted, this.proxy);
		this.gizmo = new TransformControls(camera, canvas); this.gizmo.setSize(0.8); this.scene.add(this.gizmo.getHelper());
		// Every TransformControls shares one raycaster and the map's gizmo moves it to its own layer: these handles have to live there too.
		const layer = this.gizmo.getRaycaster().layers.mask;
		camera.layers.mask |= layer; this.gizmo.getHelper().traverse((o) => { o.layers.mask = layer; });
		this.gizmo.addEventListener("mouseDown", () => { this.grabbed = true; this.proxy.updateMatrix(); this.startMatrix.copy(this.proxy.matrix); });
		this.gizmo.addEventListener("objectChange", () => {
			if (!this.grabbed) return;
			this.proxy.updateMatrix();
			const delta = this.proxy.matrix.clone().multiply(this.startMatrix.clone().invert()), start = new THREE.Vector3(), q = new THREE.Quaternion(); this.startMatrix.decompose(start, q, new THREE.Vector3());
			callbacks.move({ position: this.proxy.position.toArray() as Vec3, quaternion: this.proxy.quaternion.clone(), scale: this.proxy.scale.toArray() as Vec3, delta, turned: this.proxy.quaternion.clone().multiply(q.invert()), start });
		});
		this.gizmo.addEventListener("mouseUp", () => { if (!this.grabbed) return; this.grabbed = false; this.proxy.scale.set(1, 1, 1); callbacks.done(); });
	}
	get dragging() { return this.grabbed; }
	get overGizmo() { return !!this.gizmo.object && this.gizmo.enabled && this.gizmo.axis !== null; }

	show(definition: VehicleDefinition) {
		const size = { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
		if (!this.visual) {
			this.visual = createVehicleModel(size, definition); this.visual.onLoad = (error) => { this.tree = this.visual?.model ? readModelTree(this.visual.model) : []; this.callbacks.loaded(error); };
			this.scene.add(this.visual);
		} else { this.visual.setDefinition(definition); this.visual.resizeMotorbike(size); }
		if (definition.look.kind !== "glb") this.tree = [];
		const low = definition.craft?.kind === "hull" ? definition.chassis.center[1] - definition.chassis.size[1] / 2 - 0.02 : definition.look.kind !== "motorbike" && definition.wheels.length ? Math.min(...definition.wheels.map((w) => w.position[1] - w.radius)) : -definition.size[1] / 2;
		this.floor.position.y = low - 0.004; this.grid.position.y = low; this.front.position.set(0, low + 0.004, -definition.size[2] / 2 - 0.3);
	}

	/** Guides of what is being worked on. They are drawn again only when the vehicle or the selection change. */
	guides(definition: VehicleDefinition, aids: ReadonlySet<RigAid>, selection: VehicleSelection | null) {
		this.clear(this.aids); this.clear(this.outline); this.handles = [];
		const picked = (kind: string, id: string) => selection?.kind === kind && selection.ids.includes(id);
		const box = (center: Vec3, size: Vec3, line: THREE.Material, rotation?: Vec3) => { const o = new THREE.LineSegments(BOX, line); o.position.set(...center); o.scale.set(...size); if (rotation) o.rotation.set(...(rotation.map(THREE.MathUtils.degToRad) as Vec3)); o.renderOrder = 5; return o; };
		const lines = (points: number[], line: THREE.Material) => { const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)); this.shared.push(g); const o = new THREE.LineSegments(g, line); o.renderOrder = 6; return o; };
		const handle = (object: THREE.Object3D, kind: VehicleSelection["kind"], id: string) => { this.handles.push({ object, selection: { kind, ids: [id] } }); return object; };
		if (aids.has("chassis")) this.aids.add(box(definition.chassis.center, definition.chassis.size, picked("chassis", "chassis") ? this.chosen : this.lines.chassis));
		if (aids.has("wheels")) for (const wheel of definition.wheels) {
			const points: number[] = [], [x, y, z] = wheel.position, r = wheel.radius * 1.05, face = x + Math.sign(x || 1) * wheel.width * 0.52;
			for (let i = 0; i < 32; i++) for (const a of [i / 16 * Math.PI, (i + 1) / 16 * Math.PI]) points.push(face, y + Math.cos(a) * r, z + Math.sin(a) * r);
			points.push(x - wheel.width * 0.8, y, z, x + wheel.width * 0.8, y, z);
			// Seen through the body at full strength, the far wheels look like they float inside it.
			if (picked("wheel", wheel.id)) this.aids.add(lines(points, this.chosen)); else { if (this.xray) this.aids.add(lines(points, this.behind)); else this.shared.push(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3))); this.aids.add(new THREE.LineSegments(this.shared.at(-1), this.ring)); }
			if (definition.controller === "wheeled" || definition.controller === "plane") { const { bump, droop } = definition.handling, s = x + Math.sign(x || 1) * wheel.width; this.aids.add(lines([s, y - droop, z, s, y + bump, z, s - 0.06, y + bump, z, s + 0.06, y + bump, z, s - 0.06, y - droop, z, s + 0.06, y - droop, z, s - 0.03, y, z, s + 0.03, y, z], this.faint)); }
			const pick = new THREE.Mesh(this.unit("wheel"), HIDDEN); pick.position.set(x, y, z); pick.scale.set(Math.max(0.08, wheel.width), r * 2, r * 2); this.aids.add(handle(pick, "wheel", wheel.id));
		}
		if (aids.has("com")) { const ball = new THREE.Mesh(this.unit("ball"), this.solids.com); ball.position.set(...definition.handling.centerOfMass); ball.scale.setScalar(picked("com", "com") ? 0.17 : 0.13); Object.assign(ball.material, { depthTest: false, opacity: 0.95 }); ball.renderOrder = 7; this.aids.add(handle(ball, "com", "com")); const [x, y, z] = definition.handling.centerOfMass, low = this.floor.position.y + 0.01; this.aids.add(lines([x, y, z, x, low, z, x - 0.18, low, z, x + 0.18, low, z, x, low, z - 0.18, x, low, z + 0.18], this.plumb)); }
		if (aids.has("seats")) for (const seat of definition.seats) {
			const any = selection?.kind === "seat", on = picked("seat", seat.id); const rider = this.rider(seat, any ? on : true); this.aids.add(handle(rider, "seat", seat.id));
			// Inside a body one cannot see through, the one being placed still shows.
			if (on) for (const part of [...rider.children] as THREE.Mesh[]) { const ghost = new THREE.Mesh(part.geometry, this.through); ghost.position.copy(part.position); ghost.quaternion.copy(part.quaternion); ghost.scale.copy(part.scale); ghost.renderOrder = 5; ghost.raycast = () => {}; rider.add(ghost); }
			if (on && seat.exit) { const [x, y, z] = seat.exit; this.aids.add(lines([x - 0.2, y, z, x + 0.2, y, z, x, y, z - 0.2, x, y, z + 0.2, x, y, z, x, y + 0.5, z, ...seat.position, x, y, z], this.lines.seats)); }
		}
		if (aids.has("rotors")) for (const rotor of definition.rotors ?? []) {
			const points: number[] = [], [x, y, z] = rotor.position, r = rotor.radius, on = picked("rotor", rotor.id), at = (a: number): Vec3 => rotor.axis === "y" ? [x + Math.cos(a) * r, y, z + Math.sin(a) * r] : rotor.axis === "z" ? [x + Math.cos(a) * r, y + Math.sin(a) * r, z] : [x, y + Math.cos(a) * r, z + Math.sin(a) * r];
			for (let i = 0; i < 48; i++) points.push(...at(i / 24 * Math.PI), ...at((i + 1) / 24 * Math.PI)); for (const a of [0.25, 1.25, 0.75, 1.75]) points.push(...at(Math.PI * a));
			this.aids.add(lines(points, on ? this.chosen : this.lines.rotors)); const sweep = new THREE.Mesh(this.unit("disc"), this.swept); sweep.position.set(x, y, z); sweep.scale.setScalar(r); if (rotor.axis === "y") sweep.rotation.x = Math.PI / 2; else if (rotor.axis === "x") sweep.rotation.y = Math.PI / 2; this.aids.add(sweep); const pick = new THREE.Mesh(this.unit("ball"), on ? HIDDEN : this.solids.rotors); pick.position.set(x, y, z); pick.scale.setScalar(0.22); this.aids.add(handle(pick, "rotor", rotor.id));
		}
		if (aids.has("water") && definition.craft?.kind === "hull") {
			// The waterline, and the six points that push up.
			const { center: c, size: s } = definition.chassis, level = c[1] - s[1] / 2 + definition.craft.draft, x = s[0] * 0.62, z = s[2] * 0.6, low = c[1] - s[1] / 2;
			this.aids.add(box([c[0], level, c[2]], [x * 2, 0.001, z * 2], this.lines.water)); const points: number[] = [];
			for (const px of [-1, 1]) for (const pz of [-1, 0, 1]) { const a = c[0] + px * s[0] * 0.4, b = c[2] + pz * s[2] * 0.42; points.push(a, low, b, a, level, b, a - 0.06, level, b, a + 0.06, level, b); }
			this.aids.add(lines(points, this.lines.water)); const p = definition.craft.propeller, ball = new THREE.Mesh(this.unit("ball"), this.solids.rotors); ball.position.set(...p); ball.scale.setScalar(picked("propeller", "propeller") ? 0.24 : 0.17); this.aids.add(handle(ball, "propeller", "propeller"));
		}
		if (aids.has("cameras")) for (const camera of definition.cameras) {
			const mount = camera.kind === "mount", at: Vec3 = mount ? camera.position : [camera.position[0], camera.position[1] + Math.abs(camera.position[2]) * Math.sin(-camera.pitch * Math.PI / 180) * 0.6, Math.abs(camera.position[2])], node = new THREE.Group();
			const on = picked("camera", camera.id), reach = on ? 0.45 : 0.26, h = Math.tan(camera.fov * Math.PI / 360) * reach, w = h * 1.6, d = -reach;
			node.add(lines([0, 0, 0, -w, h, d, 0, 0, 0, w, h, d, 0, 0, 0, -w, -h, d, 0, 0, 0, w, -h, d, -w, h, d, w, h, d, w, h, d, w, -h, d, w, -h, d, -w, -h, d, -w, -h, d, -w, h, d], on ? this.chosen : this.dimCamera));
			const body = new THREE.Mesh(this.unit("box"), this.solids.cameras); body.scale.set(0.12, 0.1, 0.15); body.position.z = 0.06; node.add(body);
			node.position.set(...at); node.rotation.set(camera.pitch * Math.PI / 180, camera.yaw * Math.PI / 180, 0, "YXZ"); this.aids.add(handle(node, "camera", camera.id));
		}
		if (selection?.kind === "part" && definition.look.kind === "parts") for (const part of definition.look.parts) if (selection.ids.includes(part.id)) {
			this.outline.add(box(part.position, part.size, this.chosen, part.rotation));
			if (part.mirror) this.outline.add(box([-part.position[0], part.position[1], part.position[2]], part.size, this.lines.wheels, [part.rotation[0], -part.rotation[1], -part.rotation[2]]));
		}
		if (selection?.kind === "node") for (const node of this.tree) if (selection.ids.includes(node.ref)) { const { min, max } = node.box; this.outline.add(box(min.map((v, i) => (v + max[i]) / 2) as Vec3, min.map((v, i) => Math.max(0.01, max[i] - v)) as Vec3, this.chosen)); }
	}
	private geometries = new Map<string, THREE.BufferGeometry>();
	private unit(name: "wheel" | "ball" | "box" | "limb" | "head" | "disc") {
		let g = this.geometries.get(name);
		if (!g) this.geometries.set(name, g = name === "wheel" ? new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateZ(Math.PI / 2) : name === "ball" ? new THREE.IcosahedronGeometry(0.5, 1) : name === "disc" ? new THREE.CircleGeometry(1, 40) : name === "head" ? new THREE.BoxGeometry(1, 1, 1, 2, 2, 2) : new THREE.BoxGeometry(1, 1, 1));
		return g;
	}
	/** Someone seated, with the proportions of a VIPER character. Whoever is not being placed is only hinted. */
	private rider(seat: VehicleSeatPlace, on: boolean) {
		const body = new THREE.Group(), skin = on ? this.people[seat.id === "driver" ? "driver" : "passenger"] : this.people.dim, ride = seat.pose === "ride";
		const limb = (from: Vec3, to: Vec3, w: number, d = w) => {
			const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), m = new THREE.Mesh(this.unit("box"), skin); m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(w, a.distanceTo(b), d);
			m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); m.castShadow = on; body.add(m); return m;
		};
		const neck: Vec3 = ride ? [0, 0.56, -0.2] : [0, 0.6, 0.1], head = new THREE.Mesh(this.unit("head"), skin); head.position.set(0, neck[1] + 0.2, neck[2] - (ride ? 0.04 : 0.02)); head.scale.setScalar(0.36); head.castShadow = on; body.add(head);
		const visor = new THREE.Mesh(this.unit("box"), this.solids.chassis); visor.position.set(0, head.position.y + 0.02, head.position.z - 0.185); visor.scale.set(0.24, 0.05, 0.02); if (on) body.add(visor);
		limb([0, 0, 0.02], neck, 0.4, 0.21);
		for (const s of [-1, 1]) {
			const knee: Vec3 = ride ? [s * 0.2, -0.14, -0.38] : [s * 0.12, 0.05, -0.44], foot: Vec3 = ride ? [s * 0.2, -0.48, -0.16] : [s * 0.12, -0.38, -0.56], hand: Vec3 = ride ? [s * 0.27, 0.24, -0.62] : [s * 0.17, 0.3, -0.42];
			limb([s * 0.11, 0, 0], knee, 0.17); limb(knee, foot, 0.15); limb([s * 0.27, neck[1] - 0.06, neck[2]], hand, 0.12);
		}
		body.position.set(...seat.position); body.rotation.y = (seat.yaw ?? 0) * Math.PI / 180;
		return body;
	}

	/** Faint box around what the pointer is over in the list. */
	hint(definition: VehicleDefinition, kind: "part" | "node" | null, id: string) {
		this.hinted.clear(); if (!kind) return;
		const add = (center: number[], size: number[], rotation: number[] = [0, 0, 0]) => { const o = new THREE.LineSegments(BOX, this.lines.wheels); o.position.fromArray(center); o.scale.fromArray(size.map((n) => Math.max(0.01, n))); o.rotation.set(...(rotation.map(THREE.MathUtils.degToRad) as Vec3)); o.renderOrder = 8; this.hinted.add(o); };
		if (kind === "part") { const part = definition.look.kind === "parts" ? definition.look.parts.find((p) => p.id === id) : null; if (part) add(part.position, part.size, part.rotation); return; }
		const node = this.tree.find((n) => n.ref === id); if (node) { const { min, max } = node.box; add(min.map((v, i) => (v + max[i]) / 2), min.map((v, i) => max[i] - v)); }
	}
	attach(at: { position: Vec3; rotation?: Vec3; quaternion?: THREE.Quaternion } | null, mode: GizmoMode, space: "local" | "world", snap: boolean) {
		if (this.grabbed) return;
		if (!at) { this.gizmo.detach(); return; }
		this.proxy.position.set(...at.position); this.proxy.scale.set(1, 1, 1);
		if (at.quaternion) this.proxy.quaternion.copy(at.quaternion); else this.proxy.rotation.set(...((at.rotation ?? [0, 0, 0]).map(THREE.MathUtils.degToRad) as Vec3));
		this.gizmo.setMode(mode); this.gizmo.setSpace(mode === "scale" ? "local" : space);
		this.gizmo.setTranslationSnap(snap ? 0.05 : null); this.gizmo.setRotationSnap(snap ? Math.PI / 12 : null); this.gizmo.setScaleSnap(null);
		if (this.gizmo.object !== this.proxy) this.gizmo.attach(this.proxy);
	}

	pick(x: number, y: number, camera: THREE.Camera, look: VehicleDefinition["look"]["kind"]): VehicleSelection | null {
		this.raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
		for (const hit of this.raycaster.intersectObjects(this.handles.map((h) => h.object), true)) for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) { const handle = this.handles.find((h) => h.object === node); if (handle) return handle.selection; }
		if (!this.visual) return null;
		for (const hit of this.raycaster.intersectObject(this.visual, true)) {
			if (look === "parts") { const id = partAt(hit.object, hit.faceIndex); if (id) return { kind: "part", ids: [id] }; }
			if (look === "glb" && this.visual.model) for (const node of this.tree) if (node.isMesh && findNode(this.visual.model, node.ref) === hit.object) return { kind: "node", ids: [node.ref] };
			const wheel = this.visual.wheelObjects.findIndex((w) => { let n: THREE.Object3D | null = hit.object; while (n && n !== w) n = n.parent; return !!n; });
			if (wheel >= 0) return { kind: "wheel", ids: [String(wheel)] };
		}
		return null;
	}
	depthAt(ray: THREE.Ray): number | null { this.raycaster.set(ray.origin, ray.direction); const hits = this.raycaster.intersectObjects(this.visual ? [this.visual, this.floor] : [this.floor], true); return hits[0]?.distance ?? null; }
	private clear(group: THREE.Group) { group.clear(); if (group === this.aids) { for (const g of this.shared) g.dispose(); this.shared = []; } }
	/** Leaves only the vehicle in view, for its picture. */
	portrait<T>(draw: () => T): T {
		const helper = this.gizmo.getHelper(), hidden = [this.aids, this.outline, helper, this.grid], was = hidden.map((o) => o.visible);
		hidden.forEach((o) => { o.visible = false; });
		try { return draw(); } finally { hidden.forEach((o, i) => { o.visible = was[i]; }); }
	}
	clearVehicle() { if (!this.visual) return; this.visual.onLoad = undefined; this.visual.removeFromParent(); this.visual = null; this.tree = []; }
	dispose() {
		this.gizmo.detach(); this.gizmo.getHelper().removeFromParent(); this.gizmo.dispose(); this.clearVehicle(); this.clear(this.aids); this.clear(this.outline);
		this.sun.shadow.map?.dispose(); this.sun.dispose(); this.front.geometry.dispose(); (this.front.material as THREE.Material).dispose(); this.floor.geometry.dispose(); (this.floor.material as THREE.Material).dispose(); this.grid.dispose();
		for (const g of this.geometries.values()) g.dispose(); for (const m of [...Object.values(this.lines), ...Object.values(this.solids), ...Object.values(this.people), this.dimCamera, this.through, this.plumb, this.swept, this.faint, this.ring, this.behind, this.chosen]) m.dispose();
	}
}
const HIDDEN = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
