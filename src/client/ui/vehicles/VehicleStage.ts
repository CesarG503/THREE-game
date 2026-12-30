import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { onSprings, type MotionPose, type Vec3, type VehicleDefinition, type VehicleDoor, type VehicleSeatPlace } from "../../../../server/shared/vehicleContract";
import { createVehicleModel, findNode, readModelTree, type ModelTreeNode, type VehicleVisual } from "../../vehicles/VehicleModel";
import { partAt } from "../../vehicles/vehicleParts";
import type { VehicleSelection } from "./vehicleDraft";
import { riderPoints, riderWheel, type RiderPoints } from "../../vehicles/riderFit";
import { lifeSetup, livePoints, RiderLife, type LifeSetup, type RideSignals } from "../../vehicles/riderLife";
import { clipping } from "./vehicleExpression";
import { VehicleHandles, handlesFor, type HandleKind, type HandleSpec, type RigTool } from "./VehicleHandles";

export type GizmoMode = "translate" | "rotate" | "scale";
export type RigAid = "chassis" | "wheels" | "seats" | "cameras" | "com" | "rotors" | "water" | "doors" | "lights" | "links" | "joints";
export const AID_COLORS: Record<RigAid, string> = { chassis: "#ff9d3c", wheels: "#35d3ff", seats: "#5fe08a", cameras: "#c58bff", com: "#ffe14d", rotors: "#ff7fa8", water: "#4aa8ff", doors: "#ffd27a", lights: "#fff0a8", links: "#7ee0c0", joints: "#ff8fd0" };
export interface GizmoMove { position: Vec3; quaternion: THREE.Quaternion; scale: Vec3; /** From where the drag began. */ delta: THREE.Matrix4; turned: THREE.Quaternion; start: THREE.Vector3 }
const material = (color: string, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
/** Standing still: what goes both ways is in the middle. */
export const REST = { values: { steering: 0, throttle: 0, heading: 0 } };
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
	private lit = new THREE.MeshBasicMaterial({ color: AID_COLORS.doors, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false });
	private solids = Object.fromEntries(Object.entries(AID_COLORS).map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false })])) as Record<RigAid, THREE.MeshLambertMaterial>;
	private chosen = material("#ffffff", 1);
	private people = Object.fromEntries((["driver", "passenger", "dim"] as const).map((k) => [k, new THREE.MeshLambertMaterial({ color: k === "driver" ? "#5fe08a" : k === "passenger" ? "#7db8ff" : "#93a4b5", flatShading: true, ...(k === "dim" ? { transparent: true, opacity: 0.28, depthWrite: false } : {}) })])) as Record<"driver" | "passenger" | "dim", THREE.MeshLambertMaterial>;
	/** Guides over the body, or only where they are really seen. */
	xray = true;
	/** The piece being posed, and the bodies that go through something. */
	posed: string | null = null;
	private hurt = new THREE.MeshLambertMaterial({ color: "#ff5d5d", flatShading: true });
	private cut: THREE.Plane[] | null = null;
	/** Cuts the vehicle over a height, to work inside. Null is whole. */
	openAbove(height: number | null) { this.cut = height === null ? null : [new THREE.Plane(new THREE.Vector3(0, -1, 0), height)]; this.slice(); }
	get opened() { return !!this.cut; }
	recut() { if (this.cut) this.slice(); }
	private slice() { const planes = this.cut; this.visual?.traverse((node: any) => { if (node.isMesh) for (const m of Array.isArray(node.material) ? node.material : [node.material]) if (m && (m.clippingPlanes ?? null) !== planes) { m.clippingPlanes = planes; m.needsUpdate = true; } }); }
	private shared: THREE.BufferGeometry[] = [];
	private handles: { object: THREE.Object3D; selection: VehicleSelection }[] = [];
	private startMatrix = new THREE.Matrix4();
	private grabbed = false;
	visual: VehicleVisual | null = null;
	tree: ModelTreeNode[] = [];
	/** Small grips on what is chosen: each one changes a single measure. */
	readonly grips: VehicleHandles;
	/** How the body is seen: whole, ghost to work inside, or gone. */
	body: "solid" | "ghost" | "hidden" = "solid";
	private ghost = new THREE.MeshBasicMaterial({ color: "#8fb4d8", transparent: true, opacity: 0.14, depthWrite: false });
	private raycaster = new THREE.Raycaster();

	constructor(camera: THREE.PerspectiveCamera, canvas: HTMLElement, private callbacks: { move(move: GizmoMove): void; done(): void; loaded(error?: string): void; grip(id: string, moved: { delta: Vec3; angle: number }, event: PointerEvent): void; hover(spec: HandleSpec | null): void }) {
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
		this.grips = new VehicleHandles(canvas, () => camera, { move: callbacks.grip, done: callbacks.done, hover: callbacks.hover }); this.scene.add(this.grips.group);
		this.gizmo.addEventListener("mouseDown", () => { this.grabbed = true; this.proxy.updateMatrix(); this.startMatrix.copy(this.proxy.matrix); });
		this.gizmo.addEventListener("objectChange", () => {
			if (!this.grabbed) return;
			this.proxy.updateMatrix();
			const delta = this.proxy.matrix.clone().multiply(this.startMatrix.clone().invert()), start = new THREE.Vector3(), q = new THREE.Quaternion(); this.startMatrix.decompose(start, q, new THREE.Vector3());
			callbacks.move({ position: this.proxy.position.toArray() as Vec3, quaternion: this.proxy.quaternion.clone(), scale: this.proxy.scale.toArray() as Vec3, delta, turned: this.proxy.quaternion.clone().multiply(q.invert()), start });
		});
		this.gizmo.addEventListener("mouseUp", () => { if (!this.grabbed) return; this.grabbed = false; this.proxy.scale.set(1, 1, 1); callbacks.done(); });
	}
	get dragging() { return this.grabbed || !!this.grips.dragging; }
	get overGizmo() { return !!this.gizmo.object && this.gizmo.enabled && this.gizmo.axis !== null; }

	show(definition: VehicleDefinition) {
		const size = { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
		if (!this.visual) {
			this.visual = createVehicleModel(size, definition); this.visual.onLoad = (error) => { this.tree = this.visual?.model ? this.visual.pieces ?? readModelTree(this.visual.model) : []; this.callbacks.loaded(error); };
			this.scene.add(this.visual);
		} else { this.visual.setDefinition(definition); this.visual.resizeMotorbike(size); }
		if (this.cut) this.slice(); if (definition.look.kind !== "glb") this.tree = []; this.visual.setLinks(REST);
		const low = definition.craft?.kind === "hull" ? definition.chassis.center[1] - definition.chassis.size[1] / 2 - 0.02 : definition.look.kind !== "motorbike" && definition.wheels.length ? Math.min(...definition.wheels.map((w) => w.position[1] - w.radius)) : -definition.size[1] / 2;
		this.floor.position.y = low - 0.004; this.grid.position.y = low; const long = THREE.MathUtils.clamp(definition.size[2] * 0.17, 0.35, 0.9); this.front.scale.setScalar(long); this.front.position.set(0, low + 0.004, -definition.size[2] / 2 - 0.15);
	}

	/** Guides of what is being worked on. They are drawn again only when the vehicle or the selection change. */
	guides(definition: VehicleDefinition, aids: ReadonlySet<RigAid>, selection: VehicleSelection | null, tool?: RigTool["id"]) {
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
			if (selection?.kind === "wheel" && tool === "extra") { const { bump, droop } = definition.handling, s = x + Math.sign(x || 1) * wheel.width; this.aids.add(lines([s, y - droop, z, s, y + bump, z, s - 0.06, y + bump, z, s + 0.06, y + bump, z, s - 0.06, y - droop, z, s + 0.06, y - droop, z, s - 0.03, y, z, s + 0.03, y, z], this.faint)); }
			const pick = new THREE.Mesh(this.unit("wheel"), HIDDEN); pick.position.set(x, y, z); pick.scale.set(Math.max(0.08, wheel.width), r * 2, r * 2); this.aids.add(handle(pick, "wheel", wheel.id));
		}
		if (aids.has("com")) { const ball = new THREE.Mesh(this.unit("ball"), this.solids.com); ball.position.set(...definition.handling.centerOfMass); ball.scale.setScalar(picked("com", "com") ? 0.17 : 0.13); Object.assign(ball.material, { depthTest: false, opacity: 0.95 }); ball.renderOrder = 7; this.aids.add(handle(ball, "com", "com")); const [x, y, z] = definition.handling.centerOfMass, low = this.floor.position.y + 0.01; this.aids.add(lines([x, y, z, x, low, z, x - 0.18, low, z, x + 0.18, low, z, x, low, z - 0.18, x, low, z + 0.18], this.plumb)); }
		if (aids.has("seats")) for (const seat of definition.seats) {
			const any = selection?.kind === "seat", on = picked("seat", seat.id); const rider = this.rider(definition, seat, any ? on : true, any && on); this.aids.add(handle(rider, "seat", seat.id));
			// Inside a body one cannot see through, the one being placed still shows.
			if (on) this.haunt(rider);
			if (on && seat.exit) { const [x, y, z] = seat.exit; this.aids.add(lines([x - 0.2, y, z, x + 0.2, y, z, x, y, z - 0.2, x, y, z + 0.2, x, y, z, x, y + 0.5, z, ...seat.position, x, y, z], this.lines.seats)); }
		}
		if (aids.has("rotors")) for (const rotor of definition.rotors ?? []) {
			const points: number[] = [], [x, y, z] = rotor.position, r = rotor.radius, on = picked("rotor", rotor.id), at = (a: number): Vec3 => rotor.axis === "y" ? [x + Math.cos(a) * r, y, z + Math.sin(a) * r] : rotor.axis === "z" ? [x + Math.cos(a) * r, y + Math.sin(a) * r, z] : [x, y + Math.cos(a) * r, z + Math.sin(a) * r];
			for (let i = 0; i < 48; i++) points.push(...at(i / 24 * Math.PI), ...at((i + 1) / 24 * Math.PI)); for (const a of [0.25, 1.25, 0.75, 1.75]) points.push(...at(Math.PI * a));
			this.aids.add(lines(points, on ? this.chosen : this.lines.rotors)); if (on) { const sweep = new THREE.Mesh(this.unit("disc"), this.swept); sweep.position.set(x, y, z); sweep.scale.setScalar(r); if (rotor.axis === "y") sweep.rotation.x = Math.PI / 2; else if (rotor.axis === "x") sweep.rotation.y = Math.PI / 2; this.aids.add(sweep); } const pick = new THREE.Mesh(this.unit("ball"), on ? HIDDEN : this.solids.rotors); pick.position.set(x, y, z); pick.scale.setScalar(0.22); this.aids.add(handle(pick, "rotor", rotor.id));
		}
		if (aids.has("doors")) for (const door of definition.doors ?? []) {
			const [x, y, z] = door.hinge, on = picked("door", door.id), up = door.axis === "x" ? [0.4, 0, 0] : door.axis === "y" ? [0, 0.4, 0] : [0, 0, 0.4], pin = new THREE.Mesh(this.unit("ball"), this.solids.doors); pin.position.set(x, y, z); pin.scale.setScalar(on ? 0.15 : 0.11);
			this.aids.add(lines([x - up[0], y - up[1], z - up[2], x + up[0], y + up[1], z + up[2]], on ? this.chosen : this.lines.doors), handle(pin, "door", door.id));
			if (on) this.aids.add(lines(this.sweep(door), this.chosen));
		}
		if (aids.has("lights")) for (const light of definition.lights ?? []) {
			const on = picked("light", light.id), node = new THREE.Group(), reach = 0.9, r = Math.tan(light.angle * Math.PI / 180) * reach, points = [0, 0, 0, 0, 0, -reach];
			if (on) for (let i = 0; i < 20; i++) for (const a of [i / 10 * Math.PI, (i + 1) / 10 * Math.PI]) points.push(Math.cos(a) * r, Math.sin(a) * r, -reach);
			const pin = new THREE.Mesh(this.unit("ball"), this.solids.lights); pin.scale.setScalar(on ? 0.12 : 0.09); node.add(lines(points, on ? this.chosen : this.lines.lights), pin);
			node.position.set(...light.position); node.rotation.set(light.pitch * Math.PI / 180, light.yaw * Math.PI / 180, 0, "YXZ"); this.aids.add(handle(node, "light", light.id));
		}
		if (aids.has("links")) for (const link of definition.links ?? []) {
			const [x, y, z] = link.pivot, on = picked("link", link.id), k = 0.14, a: Vec3 = [link.axis === "x" ? k : 0, link.axis === "y" ? k : 0, link.axis === "z" ? k : 0], pin = new THREE.Mesh(this.unit("ball"), this.solids.links); pin.position.set(x, y, z); pin.scale.setScalar(on ? 0.05 : 0.035);
			this.aids.add(lines([x - a[0], y - a[1], z - a[2], x + a[0], y + a[1], z + a[2]], on ? this.chosen : this.lines.links), handle(pin, "link", link.id));
		}
		if (aids.has("joints")) for (const joint of definition.joints ?? []) {
			const at = this.jointAt(joint.id)?.position ?? joint.pivot, on = picked("joint", joint.id) || this.posed === joint.id, pin = new THREE.Mesh(this.unit("ball"), this.solids.joints); pin.position.set(...at); pin.scale.setScalar(on ? 0.1 : 0.07); pin.renderOrder = 7;
			this.aids.add(handle(pin, "joint", joint.id)); if (on) { const k = 0.16; this.aids.add(lines([at[0] - k, at[1], at[2], at[0] + k, at[1], at[2], at[0], at[1] - k, at[2], at[0], at[1] + k, at[2], at[0], at[1], at[2] - k, at[0], at[1], at[2] + k], this.chosen)); }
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
			const on = picked("camera", camera.id), alone = selection?.kind !== "camera", reach = on ? 0.45 : 0.26, h = Math.tan(camera.fov * Math.PI / 360) * reach, w = h * 1.6, d = -reach;
			// Several cones at once cross each other: only the chosen camera shows what it takes in.
			if (on || (alone && definition.cameras.length < 2)) node.add(lines([0, 0, 0, -w, h, d, 0, 0, 0, w, h, d, 0, 0, 0, -w, -h, d, 0, 0, 0, w, -h, d, -w, h, d, w, h, d, w, h, d, w, -h, d, w, -h, d, -w, -h, d, -w, -h, d, -w, h, d], on ? this.chosen : this.dimCamera));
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
	private haunt(rider: THREE.Object3D) { for (const part of [...rider.children] as THREE.Mesh[]) { const ghost = new THREE.Mesh(part.geometry, this.through); ghost.position.copy(part.position); ghost.quaternion.copy(part.quaternion); ghost.scale.copy(part.scale); ghost.renderOrder = 5; ghost.raycast = () => {}; rider.add(ghost); } }
	/** The one being shown reacting, and what does not change while it does. */
	private actor: { body: RiderLife; seat?: VehicleSeatPlace; look?: VehicleDefinition["look"]; glb?: THREE.Object3D | null; rest?: RiderPoints; wheel?: Vec3; setup?: LifeSetup | null } | null = null;
	/** The figure of a seat does what a body would with this ride. The vehicle only turns its wheels and moves its legs: it stays on the table. */
	live(d: VehicleDefinition, seat: VehicleSeatPlace, ride: RideSignals, dt: number) {
		const v = this.visual, a = this.actor ??= { body: new RiderLife() }, glb = v?.model ?? null; if (!v) return;
		if (a.seat !== seat || a.look !== d.look || a.glb !== glb) Object.assign(a, { seat, look: d.look, glb, rest: riderPoints(d, seat, glb ?? undefined), wheel: riderWheel(d, glb ?? undefined)?.center, setup: lifeSetup(d, seat, glb ?? undefined) });
		v.animateMotorbike(ride.speed * dt, ride.steer, 0); if (ride.motion) v.animate?.(dt, ride.motion);
		const figure = this.handles.find((h) => h.selection.kind === "seat" && h.selection.ids[0] === seat.id)?.object; if (!figure || !a.setup) return;
		a.body.update(a.setup, ride, dt); figure.clear(); figure.add(...this.rider(d, seat, true, false, livePoints(d, seat, a.rest!, a.body, ride.steer, a.wheel)).children); this.haunt(figure);
	}
	stopLive(d: VehicleDefinition) { if (!this.actor) return; this.actor = null; this.rest(d); this.visual?.holdPose?.({}); this.visual?.holdPose?.(null); }
	/** Someone seated, with the proportions of a VIPER character. Whoever is not being placed is only hinted. */
	private rider(definition: VehicleDefinition, seat: VehicleSeatPlace, on: boolean, chosen: boolean, now?: RiderPoints) {
		const glb = this.visual?.model ?? undefined, p = now ?? riderPoints(definition, seat, glb), k = seat.body?.scale ?? 1, body = new THREE.Group(), skin = on ? this.people[seat.id === "driver" ? "driver" : "passenger"] : this.people.dim;
		const hurt = new Set(chosen ? clipping(definition, seat, glb).map((i) => i.body) : []), of = (name: keyof RiderPoints) => hurt.has(name) ? this.hurt : skin;
		const bone = (from: Vec3, to: Vec3, w: number, m: THREE.Material) => { const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), mesh = new THREE.Mesh(this.unit("box"), m); mesh.position.copy(a).add(b).multiplyScalar(0.5); mesh.scale.set(w * k, a.distanceTo(b) + w * k * 0.5, w * k); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); mesh.castShadow = on; body.add(mesh); };
		const mid = (a: Vec3, b: Vec3) => new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(0.5), hip = mid(p.hipL, p.hipR), chest = mid(p.shoulderL, p.shoulderR), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.head.rotation.map(THREE.MathUtils.degToRad) as Vec3)));
		const side = new THREE.Vector3(...p.shoulderR).sub(new THREE.Vector3(...p.shoulderL)).normalize(), up = chest.clone().sub(hip).normalize(), trunk = new THREE.Mesh(this.unit("box"), skin); trunk.position.copy(hip).add(chest).multiplyScalar(0.5).addScaledVector(up, 0.05 * k); trunk.scale.set(0.45 * k, hip.distanceTo(chest) + 0.12 * k, 0.225 * k); trunk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, side.clone().cross(up))); trunk.castShadow = on; body.add(trunk);
		const head = new THREE.Mesh(this.unit("head"), of("head")); head.position.set(...p.head.center); head.scale.set(...p.head.size); head.quaternion.copy(turn); head.castShadow = on; body.add(head);
		if (on) { const visor = new THREE.Mesh(this.unit("box"), this.solids.chassis); visor.position.set(0, 0.03 * k, p.head.size[2] / 2).applyQuaternion(turn).add(head.position); visor.scale.set(0.3 * k, 0.07 * k, 0.02); visor.quaternion.copy(turn); body.add(visor); }
		for (const s of ["L", "R"] as const) { bone(p[`shoulder${s}`], p[`elbow${s}`], 0.2, of(`elbow${s}`)); bone(p[`elbow${s}`], p[`hand${s}`], 0.19, of(`hand${s}`)); bone(p[`hip${s}`], p[`knee${s}`], 0.21, of(`knee${s}`)); bone(p[`knee${s}`], p[`foot${s}`], 0.2, of(`foot${s}`)); }
		return body;
	}
	private jointNode(id: string) { let found: THREE.Object3D | null = null; this.visual?.traverse((o) => { if (o.userData.rig?.[0] === "joint" && o.userData.rig[1] === id) found = o; }); return found as THREE.Object3D | null; }
	/** Where a joint is now, as posed. */
	jointAt(id: string): { position: Vec3; quaternion: THREE.Quaternion } | null { const node = this.jointNode(id); if (!node) return null; node.updateWorldMatrix(true, false); return { position: node.getWorldPosition(new THREE.Vector3()).toArray() as Vec3, quaternion: node.getWorldQuaternion(new THREE.Quaternion()) }; }
	/** A bone turns where its skeleton says, not where somebody would like. */
	isBone(id: string) { return !!(this.jointNode(id) as THREE.Bone | null)?.isBone; }
	private rests = new Map<string, THREE.Matrix4>();
	/** How every joint stands at rest, to know later where a point of it went. */
	measureJoints(definition: VehicleDefinition) { this.rests.clear(); if (!definition.joints?.length || !this.visual) return; this.motion(null); for (const { id } of definition.joints) { const node = this.jointNode(id); if (node) { node.updateWorldMatrix(true, false); this.rests.set(id, node.matrixWorld.clone().invert()); } } }
	/** Where a point that goes with a joint is now, as posed. */
	carried(id: string, point: Vec3): Vec3 { const node = this.jointNode(id), rest = this.rests.get(id); if (!node || !rest) return point; node.updateWorldMatrix(true, false); return new THREE.Vector3(...point).applyMatrix4(rest).applyMatrix4(node.matrixWorld).toArray() as Vec3; }
	/** The ray under the pointer. */
	rayAt(x: number, y: number, camera: THREE.Camera): THREE.Ray { this.raycaster.setFromCamera(new THREE.Vector2(x, y), camera); return this.raycaster.ray.clone(); }
	/** A step in the vehicle, as the joint sees it. */
	jointStep(id: string, by: THREE.Vector3): Vec3 { const parent = this.jointNode(id)?.parent; return (parent ? by.clone().applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()).invert()) : by).toArray() as Vec3; }
	/** Plays a motion, stays in a pose, or goes back to how everything rests. */
	motion(show: { play: string } | { pose: Record<string, MotionPose> } | null) { const v = this.visual, pose = show && "pose" in show ? show.pose : null; if (!pose) v?.holdPose?.(null); v?.previewMotion?.(show && "play" in show ? show.play : null); if (pose) v?.holdPose?.(pose); }

	/** Faint box around what the pointer is over in the list. */
	hint(definition: VehicleDefinition, kind: "part" | "node" | null, id: string | string[]) {
		this.hinted.clear(); if (!kind) return;
		const add = (center: number[], size: number[], rotation: number[] = [0, 0, 0]) => { const o = new THREE.LineSegments(BOX, this.lines.wheels); o.position.fromArray(center); o.scale.fromArray(size.map((n) => Math.max(0.01, n))); o.rotation.set(...(rotation.map(THREE.MathUtils.degToRad) as Vec3)); o.renderOrder = 8; this.hinted.add(o); };
		if (kind === "part") { if (definition.look.kind === "parts") for (const part of definition.look.parts) if (id.includes(part.id) && (Array.isArray(id) || id === part.id)) add(part.position, part.size, part.rotation); return; }
		const node = this.tree.find((n) => n.ref === id); if (node) { const { min, max } = node.box; add(min.map((v, i) => (v + max[i]) / 2), min.map((v, i) => max[i] - v)); }
	}
	/** Moves everything the rig says that moves. A show, not physics. */
	act(d: VehicleDefinition, t: number, dt: number) {
		const v = this.visual; if (!v) return; const turn = Math.sin(t * 1.3), { bump, droop } = d.handling, craft = d.craft, spin = t * 7;
		if (onSprings(d.controller) || d.controller === "plane") v.poseWheels(d.wheels.map((w, i) => { const wave = Math.sin(t * 3.1 + i * 1.7); return { length: wave * (wave > 0 ? bump : droop) * 0.7, steer: w.steer ? turn * d.handling.steerAngle * Math.PI / 180 : 0, spin: spin * 0.33 / w.radius } as any; }), -turn);
		else if (!craft) v.animateMotorbike(dt * 3, -turn, 0); else v.poseWheels(null, -turn);
		if (d.rotors?.length) v.spinRotors?.(Math.min(1, t / 2.5), dt);
		v.animate?.(dt, { speed: 3, maxSpeed: 10, grounded: true, ridden: true });
		v.setLamps({ on: t % 6 > 1, high: t % 6 > 4, braking: t % 3 > 2.2, turbo: t % 6 > 4, reverse: t % 8 > 6, turn: t % 8 < 2 ? -1 : t % 8 < 4 ? 1 : 0, cabin: t % 6 > 3, engine: true, time: t }); for (const door of d.doors ?? []) v.openDoor(door.id, 0.5 - 0.5 * Math.cos(t * 1.1));
		this.tryLinks(d, Object.fromEntries((d.links ?? []).map((l) => [l.source, 0.5 + 0.5 * Math.sin(t * 1.3)])));
	}
	/** From 0 to 1, whatever each piece measures. */
	tryLinks(d: VehicleDefinition, at: Record<string, number>) { this.visual?.setLinks({ values: Object.fromEntries((d.links ?? []).filter((l) => l.source in at).map((l) => { const lo = l.min ?? 0, hi = l.max ?? 1; return [l.source, lo + (hi - lo) * at[l.source]]; })), ranges: Object.fromEntries((d.links ?? []).filter((l) => l.source in at).map((l) => [l.source, [0, 1] as const])) }); }
	/** The chosen door is seen open, so that its hinge and its angle can be judged. */
	showDoor(d: VehicleDefinition, id: string | null) {
		for (const door of d.doors ?? []) this.visual?.openDoor(door.id, door.id === id ? 1 : 0);
		if (!id || !this.visual) return;
		// Tinted, so that it is clear which piece turns.
		this.visual.updateMatrixWorld(true);
		this.visual.traverse((o) => { if (o.userData.rig?.[0] === "door" && o.userData.rig[1] === id) o.traverse((piece: any) => { if (!piece.isMesh || piece.isInstancedMesh) return; const tint = new THREE.Mesh(piece.geometry, this.lit); tint.matrixAutoUpdate = false; tint.matrix.copy(piece.matrixWorld); tint.renderOrder = 4; tint.raycast = () => {}; this.aids.add(tint); }); });
	}
	/** From closed to open, at the edge of what the door carries. */
	private sweep({ id, hinge, axis, angle }: VehicleDoor): number[] {
		const box = new THREE.Box3(), at = new THREE.Vector3(...hinge), around = new THREE.Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0), pieces: THREE.Object3D[] = []; this.visual?.traverse((o) => { if (o.userData.rig?.[0] === "door" && o.userData.rig[1] === id) pieces.push(o); }); if (pieces[0]) box.setFromObject(pieces[0]);
		const arm = (box.isEmpty() ? new THREE.Vector3(0, 0, 1) : box.getCenter(new THREE.Vector3()).sub(at)).projectOnPlane(around); if (arm.lengthSq() < 1e-4) arm.set(0, 0, 1).projectOnPlane(around); arm.setLength(Math.max(0.5, arm.length() * 2));
		const out: number[] = [], spot = (t: number) => arm.clone().applyAxisAngle(around, angle * t * Math.PI / 180).add(at).toArray();
		for (let i = 0; i < 16; i++) out.push(...spot(i / 16), ...spot((i + 1) / 16)); out.push(...hinge, ...spot(0), ...hinge, ...spot(1)); return out;
	}
	rest(d: VehicleDefinition) { const v = this.visual; if (!v) return; v.poseWheels(null, 0); v.animateMotorbike(0, 0, 0); v.spinRotors?.(0, 0); v.setLamps({ on: false, braking: false, turbo: false }); v.setLinks(REST); for (const door of d.doors ?? []) v.openDoor(door.id, 0); }
	/** Where a grip and an arrow meet, the grip wins. */
	yieldGizmo(on: boolean) { if (this.grabbed) return; this.gizmo.enabled = !on; if (on) this.gizmo.axis = null; }
	/** Grips of the chosen thing; none while looking through a camera or trying it. */
	grip(definition: VehicleDefinition | null, selection: VehicleSelection | null, kinds: readonly HandleKind[], points: HandleSpec[] = []) { this.grips.set(definition ? [...handlesFor(definition, selection, this.visual?.model ?? undefined), ...points].filter((h) => kinds.includes(h.kind)) : []); }
	/** Only for the eye: what is saved keeps every piece. */
	veil(isolated: ReadonlySet<string> | null) {
		this.visual?.traverse((node: any) => {
			if (!node.isMesh) return;
			const seen = this.body !== "hidden" && (!isolated || [...isolated].some((ref) => { const only = this.visual!.model && findNode(this.visual!.model, ref); for (let n: THREE.Object3D | null = node; n; n = n.parent) if (n === only) return true; return false; }));
			if (this.body === "ghost" && seen) { node.userData.whole ??= node.material; node.material = this.ghost; } else if (node.userData.whole) { node.material = node.userData.whole; delete node.userData.whole; }
			node.layers.mask = seen ? 1 : 0;
		});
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
			const row = hit.object.userData.wheelsOf as number[] | undefined; if (row && hit.instanceId !== undefined) return { kind: "wheel", ids: [String(row[hit.instanceId])] };
			const wheel = this.visual.wheelObjects.findIndex((w) => { let n: THREE.Object3D | null = hit.object; while (n && n !== w) n = n.parent; return !!n; });
			if (wheel >= 0) return { kind: "wheel", ids: [String(wheel)] };
		}
		return null;
	}
	depthAt(ray: THREE.Ray): number | null { this.raycaster.set(ray.origin, ray.direction); const hits = this.raycaster.intersectObjects(this.visual ? [this.visual, this.floor] : [this.floor], true); return hits[0]?.distance ?? null; }
	private clear(group: THREE.Group) { group.clear(); if (group === this.aids) { for (const g of this.shared) g.dispose(); this.shared = []; } }
	/** Nothing technical around: the vehicle on its floor. */
	plain(on: boolean) { this.grid.visible = this.front.visible = !on; }
	/** Leaves only the vehicle in view, for its picture. */
	portrait<T>(draw: () => T): T {
		const helper = this.gizmo.getHelper(), hidden = [this.aids, this.outline, helper, this.grid, this.front, this.grips.group], was = hidden.map((o) => o.visible);
		hidden.forEach((o) => { o.visible = false; });
		try { return draw(); } finally { hidden.forEach((o, i) => { o.visible = was[i]; }); }
	}
	clearVehicle() { if (!this.visual) return; if (this.cut) { const was = this.cut; this.cut = null; this.slice(); this.cut = was; } this.visual.onLoad = undefined; this.visual.removeFromParent(); this.visual = null; this.tree = []; }
	dispose() {
		this.grips.dispose(); this.ghost.dispose(); this.gizmo.detach(); this.gizmo.getHelper().removeFromParent(); this.gizmo.dispose(); this.clearVehicle(); this.clear(this.aids); this.clear(this.outline);
		this.sun.shadow.map?.dispose(); this.sun.dispose(); this.front.geometry.dispose(); (this.front.material as THREE.Material).dispose(); this.floor.geometry.dispose(); (this.floor.material as THREE.Material).dispose(); this.grid.dispose();
		for (const g of this.geometries.values()) g.dispose(); for (const m of [...Object.values(this.lines), ...Object.values(this.solids), ...Object.values(this.people), this.dimCamera, this.hurt, this.through, this.lit, this.plumb, this.swept, this.faint, this.ring, this.behind, this.chosen]) m.dispose();
	}
}
const HIDDEN = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
