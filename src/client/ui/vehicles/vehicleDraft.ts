import * as THREE from "three";
import { DEFAULT_HANDLING, fourWheels, normalizeVehicle, VEHICLE_LIMITS, VEHICLE_PROFILES, type PartShape, type Vec3, type VehicleDefinition, type VehicleLook, type VehiclePart, type VehicleProfileId, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import type { DriveDocument } from "../../vehicles/TestDrive";

export type SelectionKind = "part" | "node" | "wheel" | "seat" | "camera" | "chassis" | "com";
export interface VehicleSelection { kind: SelectionKind; ids: string[] }
export interface VehicleDocument extends DriveDocument { /** Library entry this came from: saving again makes its next version. */ prefabId?: string }
type GlbLook = Extract<VehicleLook, { kind: "glb" }>;
const STORE = "viper.vehicleStudio.draft", STEPS = 80, MERGE_MS = 900;
const round = (n: number, digits = 4) => Number(n.toFixed(digits));
export const roundVec = (v: readonly number[], digits = 4) => v.map((n) => round(n, digits)) as Vec3;

/** The vehicle being made and every step back. Nothing here draws or touches the map. */
export class VehicleDraft {
	private past: VehicleDocument[] = [];
	private future: VehicleDocument[] = [];
	private lastKey = "";
	private lastAt = 0;
	private savedText = "";
	private customDrive: { handling: any; logic: any } | null = null;
	constructor(public document: VehicleDocument, private changed: () => void, private now = () => performance.now()) { this.savedText = this.text; }
	get definition() { return this.document.definition; }
	get logic() { return this.document.logic; }
	get canUndo() { return this.past.length > 0; }
	get canRedo() { return this.future.length > 0; }
	private get text() { const { prefabId, ...rest } = this.document; void prefabId; return JSON.stringify(rest); }
	get dirty() { return this.text !== this.savedText; }
	get hasCustomDrive() { return !!this.customDrive; }
	markSaved(prefabId?: string) { if (prefabId) this.document = { ...this.document, prefabId }; this.savedText = this.text; this.store(); }

	/** One step back per gesture: changes with the same `key` in a row, as a slider makes, count as one. */
	edit(change: (draft: { definition: VehicleDefinition; logic: Record<string, any> }) => void, key = "") {
		const next = structuredClone({ definition: this.definition, logic: this.logic });
		change(next);
		const before = this.document, definition = normalizeVehicle(next.definition);
		// What did not change keeps its identity, so that only what did is built again.
		for (const part of ["look", "wheels", "cameras", "seats", "handling"] as const) if (JSON.stringify(definition[part]) === JSON.stringify(before.definition[part])) (definition as any)[part] = before.definition[part];
		const document = { ...before, definition, logic: next.logic };
		if (JSON.stringify(document) === JSON.stringify(before)) return;
		const now = this.now();
		if (!key || key !== this.lastKey || now - this.lastAt > MERGE_MS) { this.past.push(before); if (this.past.length > STEPS) this.past.shift(); }
		this.lastKey = key; this.lastAt = now; this.future = []; this.document = document;
		this.store(); this.changed();
	}
	endGesture() { this.lastKey = ""; }
	undo() { this.travel(this.past, this.future); }
	redo() { this.travel(this.future, this.past); }
	private travel(from: VehicleDocument[], to: VehicleDocument[]) {
		const document = from.pop();
		if (!document) return;
		to.push(this.document); this.document = { ...document, prefabId: this.document.prefabId }; this.lastKey = ""; this.store(); this.changed();
	}
	private store() { try { localStorage.setItem(STORE, JSON.stringify(this.document)); } catch { /* Storage can be full or unavailable. */ } }
	static recover(): VehicleDocument | null {
		try { const saved = JSON.parse(localStorage.getItem(STORE) ?? "null"); return saved?.definition ? { definition: normalizeVehicle(saved.definition), logic: { ...saved.logic }, ...(typeof saved.prefabId === "string" ? { prefabId: saved.prefabId } : {}) } : null; } catch { return null; }
	}

	// ---- driving profiles ----
	setProfile(id: VehicleProfileId) {
		const profile = VEHICLE_PROFILES.find((p) => p.id === id), { controller } = this.definition;
		if (this.definition.profile === "custom") this.customDrive = structuredClone({ handling: this.definition.handling, logic: this.logic });
		if (!profile) { const custom = this.customDrive; this.edit((d) => { d.definition.profile = "custom"; if (custom) { d.definition.handling = structuredClone(custom.handling); d.logic = structuredClone(custom.logic); } }); return; }
		this.edit((d) => { d.definition.profile = profile.id; Object.assign(d.logic, profile.drive[controller]); if (controller === "wheeled") Object.assign(d.definition.handling, profile.handling); });
	}
	/** Touching a value leaves the preset: from then on the driving is the creator's own. */
	tune(change: Parameters<VehicleDraft["edit"]>[0], key: string) { this.edit((d) => { change(d); d.definition.profile = "custom"; }, key); }

	setController(controller: VehicleDefinition["controller"]) {
		if (controller === this.definition.controller) return;
		const drive = (VEHICLE_PROFILES.find((p) => p.id === this.definition.profile) ?? VEHICLE_PROFILES[0]);
		this.edit((d) => {
			d.definition.controller = controller; d.definition.profile = drive.id; Object.assign(d.logic, drive.drive[controller]);
			if (controller === "wheeled") {
				const [x, y, z] = d.definition.size;
				d.definition.handling = { ...DEFAULT_HANDLING, ...drive.handling, mass: round(Math.max(120, x * y * z * 65), 0), centerOfMass: [0, round(-y * 0.25), 0] };
				d.definition.chassis = { center: [0, round(y * 0.08), 0], size: roundVec([x * 0.75, y * 0.6, z * 0.9]) };
				if (d.definition.wheels.length < 3) d.definition.wheels = withSupports(d.definition.wheels, d.definition.size);
				d.definition.seats = d.definition.seats.map((s) => ({ ...s, pose: "sit" })); d.logic.jumpForce = 0; d.definition.feel.sound = "buggy";
			} else { d.definition.wheels = d.definition.wheels.filter((w) => !isSupport(w)); d.definition.seats = d.definition.seats.map((s) => ({ ...s, pose: "ride" })); d.logic.jumpForce = 8; d.definition.feel.sound = "motorbike"; }
		});
	}

	// ---- pieces ----
	get parts(): VehiclePart[] { return this.definition.look.kind === "parts" ? this.definition.look.parts : []; }
	addPart(shape: PartShape, at: Vec3 = [0, 0, 0]): string | null {
		if (this.definition.look.kind !== "parts" || this.parts.length >= VEHICLE_LIMITS.parts) return null;
		const id = freeId(this.parts, shape), size: Record<PartShape, Vec3> = { box: [0.4, 0.3, 0.6], cylinder: [0.3, 0.3, 0.3], wedge: [0.5, 0.3, 0.5], sphere: [0.35, 0.35, 0.35], tube: [0.6, 0.06, 0.06], panel: [0.6, 0.03, 0.6], profile: [0.5, 0.4, 0.8], lathe: [0.3, 0.3, 0.3] };
		this.edit((d) => (d.definition.look as any).parts.push({ id, shape, position: roundVec(at), rotation: [0, 0, 0], size: size[shape], color: "#43d9d0", finish: "paint", ...(shape === "profile" ? { points: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.05], [0.1, 0.5], [-0.3, 0.5]], bevel: 0.02 } : shape === "lathe" ? { points: [[0.15, -0.5], [0.5, -0.4], [0.4, 0.3], [0.2, 0.5]] } : {}) }));
		return id;
	}
	duplicateParts(ids: string[]): string[] {
		const chosen = this.parts.filter((p) => ids.includes(p.id));
		if (!chosen.length || this.parts.length + chosen.length > VEHICLE_LIMITS.parts) return [];
		const made: string[] = [];
		this.edit((d) => { const parts = (d.definition.look as any).parts as VehiclePart[]; for (const p of chosen) { const id = freeId(parts, p.shape); made.push(id); parts.push({ ...structuredClone(p), id, position: roundVec([p.position[0] + 0.1, p.position[1], p.position[2] + 0.1]) }); } });
		return made;
	}
	removeParts(ids: string[]) { this.edit((d) => { const look = d.definition.look as any; look.parts = look.parts.filter((p: VehiclePart) => !ids.includes(p.id)); }); }
	editParts(ids: string[], change: (part: VehiclePart) => void, key = "") { this.edit((d) => { for (const p of (d.definition.look as any).parts ?? []) if (ids.includes(p.id)) change(p); }, key); }

	// ---- rig ----
	/** Changes a wheel and, with symmetry, the one across. */
	editWheel(id: string, change: (wheel: VehicleWheel) => void, symmetric: boolean, key = "") {
		this.edit((d) => {
			const wheel = d.definition.wheels.find((w) => w.id === id);
			if (!wheel) return;
			const other = symmetric ? across(d.definition.wheels, wheel) : undefined;
			change(wheel);
			if (other) Object.assign(other, { ...structuredClone(wheel), id: other.id, node: other.node, position: [-wheel.position[0], wheel.position[1], wheel.position[2]] });
		}, key);
	}
	addWheel(): string | null {
		const { wheels, size } = this.definition;
		if (wheels.length >= VEHICLE_LIMITS.wheels) return null;
		const id = freeId(wheels, "rueda"), radius = wheels[0]?.radius ?? round(size[1] * 0.25);
		this.edit((d) => d.definition.wheels.push({ id, position: [0, round(-size[1] / 2 + radius), 0], radius, width: wheels[0]?.width ?? round(radius * 0.5), steer: false, drive: false, handbrake: false, style: wheels[0]?.style ?? "road", color: "#c9d1d9" }));
		return id;
	}
	/** Everything grows or shrinks together. */
	resize(length: number) {
		const k = Math.min(20, Math.max(0.5, length)) / this.definition.size[2], v = (a: Vec3) => roundVec(a.map((n) => n * k));
		this.edit((d) => {
			const def = d.definition; def.size = v(def.size); def.chassis = { center: v(def.chassis.center), size: v(def.chassis.size) }; def.handling.centerOfMass = v(def.handling.centerOfMass);
			for (const w of def.wheels) { w.position = v(w.position); w.radius = round(w.radius * k); w.width = round(w.width * k); }
			for (const s of def.seats) s.position = v(s.position);
			for (const c of def.cameras) c.position = v(c.position);
			if (def.look.kind === "parts") for (const p of def.look.parts) { p.position = v(p.position); p.size = v(p.size); if (p.bevel) p.bevel = round(p.bevel * k); }
			if (def.look.kind === "glb") { def.look.scale = round(def.look.scale * k, 6); def.look.offset = v(def.look.offset); }
		}, "resize");
	}
	/** Turns an imported model a quarter turn and takes its rig along. */
	turnModel() {
		if (this.definition.look.kind !== "glb") return;
		const q = (a: Vec3): Vec3 => roundVec([a[2], a[1], -a[0]]), swap = (a: Vec3): Vec3 => [a[2], a[1], a[0]];
		this.edit((d) => {
			const def = d.definition, look = def.look as GlbLook, euler = new THREE.Euler(...(look.rotation.map(THREE.MathUtils.degToRad) as Vec3));
			const turned = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).multiply(new THREE.Quaternion().setFromEuler(euler)));
			look.rotation = roundVec([turned.x, turned.y, turned.z].map(THREE.MathUtils.radToDeg), 2); look.offset = q(look.offset);
			def.size = swap(def.size); def.chassis = { center: q(def.chassis.center), size: swap(def.chassis.size) }; def.handling.centerOfMass = q(def.handling.centerOfMass);
			for (const w of def.wheels) w.position = q(w.position);
			const middle = def.wheels.reduce((s, w) => s + w.position[2], 0) / (def.wheels.length || 1);
			for (const w of def.wheels) { w.steer = w.position[2] < middle - 0.01; w.drive = w.handbrake = !w.steer; }
		});
	}
}
export function across(wheels: VehicleWheel[], wheel: VehicleWheel) { return Math.abs(wheel.position[0]) < 0.05 ? undefined : wheels.find((w) => w !== wheel && w.position[0] * wheel.position[0] < 0 && Math.abs(w.position[2] - wheel.position[2]) < 0.1); }
function freeId(list: { id: string }[], prefix: string) { let n = 1; while (list.some((item) => item.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; }

/** Places a file that has just been read: on the ground, centred, along its longest side and at a believable length. */
const SUPPORT = "apoyo-";
/** Unseen wheel that keeps a two-wheeler standing on its suspension. */
export const isSupport = (wheel: { id: string }) => wheel.id.startsWith(SUPPORT);
/** Changing the physics must not change the look: the wheels already there stay, and what is missing to stand is added unseen. */
export function withSupports(wheels: VehicleWheel[], size: Vec3): VehicleWheel[] {
	if (!wheels.length) return fourWheels(size).map((w) => ({ ...w, id: SUPPORT + w.id, style: "none" }));
	const x = Math.max(0.3, size[0] * 0.45), sides = wheels.filter((w) => Math.abs(w.position[0]) < x * 0.5);
	return [...wheels, ...sides.flatMap(({ node: _node, arm: _arm, ...w }, i) => [-x, x].map((at): VehicleWheel => ({ ...w, id: `${SUPPORT}${i + 1}-${at < 0 ? "izq" : "der"}`, position: [round(at), w.position[1], w.position[2]], style: "none" })))];
}

export function fitModel(size: THREE.Vector3, center: THREE.Vector3): { rotation: Vec3; scale: number; offset: Vec3; size: Vec3; note?: string } {
	const sideways = size.x > size.z * 1.15, length = Math.max(size.x, size.z), scale = length > 12 || length < 0.8 ? 3 / length : 1;
	const c = center.clone().multiplyScalar(-scale), offset: Vec3 = sideways ? [c.z, c.y, -c.x] : [c.x, c.y, c.z];
	return { rotation: [0, sideways ? 90 : 0, 0], scale: round(scale, 6), offset: roundVec(offset), size: roundVec([sideways ? size.z : size.x, size.y, sideways ? size.x : size.z].map((n) => Math.min(20, Math.max(0.2, n * scale)))),
		...(scale === 1 && length < 1.6 ? { note: `El modelo mide ${length.toFixed(2).replace(".", ",")} m de largo: es chico para un personaje de VIPER. Subí Largo en Medidas si lo va a manejar alguien.` } : {}),
		...(scale !== 1 ? { note: `El modelo medía ${length < 0.8 ? `${(length * 100).toFixed(1)} cm` : `${length.toFixed(0)} m`} de largo. Lo dejé en 3 m; podés cambiarlo en Medidas.` } : {}) };
}
