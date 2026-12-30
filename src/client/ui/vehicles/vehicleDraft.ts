import { turnVehicle } from "../../vehicles/vehicleTurn";
import * as THREE from "three";
import { clearRole } from "./pieceRoles";
import { GEARED, usualGearbox } from "../../../../server/shared/vehicleGearbox";
import { applyDriving, type DrivingProfile } from "../../../../server/shared/vehicleDriving";
import { CRAFT_KIND, DEFAULT_HANDLING, familyProfiles, fourWheels, isSupportedVehicle, normalizeVehicle, trackRollers, VEHICLE_FAMILIES, VEHICLE_LIMITS, type VehicleCraft, type VehicleRotor, type PartShape, type Vec3, type VehicleDefinition, type VehicleLook, type VehiclePart, type VehicleProfileId, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import { changeGroup, chosenUnits, groupCopies, groupPieces, movePieces, ungroup } from "../../../../server/shared/vehicleGroups";
import type { DriveDocument } from "../../vehicles/TestDrive";

export type SelectionKind = "part" | "node" | "wheel" | "seat" | "camera" | "chassis" | "com" | "rotor" | "propeller" | "door" | "light" | "link" | "joint" | "motion" | "chain";
/** keep: looks the same, with unseen supports when it could not stand. manual: only what it already has. template: wheels of VIPER. */
export type RigPlan = "keep" | "manual" | "template";
export interface VehicleSelection { kind: SelectionKind; ids: string[] }
export interface VehicleDocument extends DriveDocument { /** Library entry this came from: saving again makes its next version. */ prefabId?: string; /** Fields of the definition that this version does not know. They are saved back as they came. */ extra?: Record<string, unknown> }
type GlbLook = Extract<VehicleLook, { kind: "glb" }>;
type PartsLook = Extract<VehicleLook, { kind: "parts" }>;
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
	private customDrive: { handling: any; craft: any; logic: any } | null = null;
	constructor(public document: VehicleDocument, private changed: () => void, private now = () => performance.now(), unsaved = false) { this.savedText = unsaved ? "" : this.text; }
	get definition() { return this.document.definition; }
	get logic() { return this.document.logic; }
	get canUndo() { return this.past.length > 0; }
	get canRedo() { return this.future.length > 0; }
	private get text() { const { prefabId, ...rest } = this.document; void prefabId; return JSON.stringify(rest); }
	get dirty() { return this.text !== this.savedText; }
	get hasCustomDrive() { return !!this.customDrive; }
	markSaved(prefabId?: string) {
		if (prefabId) {
			// Steps back of the same vehicle follow it to the library; those from before a variant keep their own entry.
			const { prefabId: was } = this.document, link = (d: VehicleDocument) => d.prefabId === was ? { ...d, prefabId } : d;
			this.past = this.past.map(link); this.future = this.future.map(link); this.document = { ...this.document, prefabId };
		}
		this.savedText = this.text; this.store(); }

	/** One step back per gesture: changes with the same `key` in a row, as a slider makes, count as one. */
	edit(change: (draft: { definition: VehicleDefinition; logic: Record<string, any> }) => void, key = "") {
		const next = structuredClone({ definition: this.definition, logic: this.logic });
		change(next);
		const before = this.document, definition = normalizeVehicle(next.definition), { maxConsumableUse: tank, consumableUse: fuel } = before.logic;
		// A full tank stays full when it grows; one that was not is only trimmed.
		if (next.logic.maxConsumableUse !== tank && fuel !== undefined) next.logic.consumableUse = fuel === tank ? next.logic.maxConsumableUse : Math.min(fuel, next.logic.maxConsumableUse);
		// What did not change keeps its identity, so that only what did is built again.
		for (const part of ["look", "wheels", "rotors", "cameras", "seats", "handling", "doors"] as const) if (JSON.stringify(definition[part]) === JSON.stringify(before.definition[part])) (definition as any)[part] = before.definition[part];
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
		to.push(this.document); this.document = document; this.lastKey = ""; this.store(); this.changed();
	}
	private store() { try { localStorage.setItem(STORE, JSON.stringify({ ...this.document, unsaved: this.dirty })); } catch { /* Storage can be full or unavailable. */ } }
	/** Whether what `recover` brings has changes that never reached the library or the map. */
	static get unsaved() { try { return JSON.parse(localStorage.getItem(STORE) ?? "null")?.unsaved !== false; } catch { return false; } }
	static recover(): VehicleDocument | null {
		try { const saved = JSON.parse(localStorage.getItem(STORE) ?? "null"); return saved?.definition && isSupportedVehicle(saved.definition) ? { definition: normalizeVehicle(saved.definition), logic: { ...saved.logic }, ...(saved.extra ? { extra: saved.extra } : {}), ...(typeof saved.prefabId === "string" ? { prefabId: saved.prefabId } : {}) } : null; } catch { return null; }
	}

	// ---- driving profiles ----
	setProfile(id: VehicleProfileId) {
		const profile = familyProfiles(this.definition.controller).find((p) => p.id === id);
		if (this.definition.profile === "custom") this.customDrive = structuredClone({ handling: this.definition.handling, craft: this.definition.craft, logic: this.logic });
		if (!profile) { const custom = this.customDrive; this.edit((d) => { d.definition.profile = "custom"; if (custom) { d.definition.handling = structuredClone(custom.handling); if (custom.craft && custom.craft.kind === d.definition.craft?.kind) d.definition.craft = structuredClone(custom.craft); d.logic = structuredClone(custom.logic); } }); return; }
		this.edit((d) => { d.definition.profile = profile.id; Object.assign(d.logic, profile.drive); Object.assign(d.definition.handling, profile.handling); if (d.definition.craft) { if ((d.definition.craft.kind === "hover" || d.definition.craft.kind === "legs") && !(profile.craft && "coast" in profile.craft)) delete d.definition.craft.coast; Object.assign(d.definition.craft, profile.craft); } if (d.definition.tracks) Object.assign(d.definition.tracks, profile.tracks); });
	}
	/** A way of driving kept by its creator. The one it had stays one step back. */
	useDriving(profile: DrivingProfile): boolean { if (profile.controller !== this.definition.controller) return false; this.edit((d) => { applyDriving(d.definition, d.logic, profile); }); return true; }
	/** Touching a value leaves the preset: from then on the driving is the creator's own. */
	tune(change: Parameters<VehicleDraft["edit"]>[0], key: string) { this.edit((d) => { change(d); d.definition.profile = "custom"; }, key); }

	/** What the vehicle would be with another way of moving. Nothing changes until it is applied, and undoing brings the whole rig back. */
	convert(controller: VehicleDefinition["controller"], plan: RigPlan): Pick<VehicleDocument, "definition" | "logic"> {
		const d = structuredClone(this.definition), logic = structuredClone(this.logic), land = VEHICLE_FAMILIES[controller].medium === "land";
		const profiles = familyProfiles(controller), drive = profiles.find((p) => p.id === d.profile) ?? profiles[0], [x, y, z] = d.size;
		d.controller = controller; d.profile = drive.id; Object.assign(logic, drive.drive); d.feel.sound = controller === "wheeled" ? "buggy" : controller === "tracked" ? "heavy" : controller === "hover" ? "magic" : controller;
		if (controller !== "motorbike") {
			if (this.definition.controller === "motorbike") d.handling = { ...DEFAULT_HANDLING, mass: round(Math.min(3000, Math.max(120, x * y * z * 65)), 0), centerOfMass: [0, round(-y * 0.25), 0] };
			Object.assign(d.handling, drive.handling);
			if (this.definition.controller === "motorbike") d.chassis = { center: [0, round(y * 0.08), 0], size: roundVec([x * 0.75, y * 0.6, z * 0.9]) };
			d.seats = d.seats.map((s) => ({ ...s, pose: "sit" })); logic.jumpForce = 0;
		} else { d.seats = d.seats.map((s) => ({ ...s, pose: "ride" })); logic.jumpForce = 8; }
		if (controller === "motorbike" || controller === "boat") d.wheels = d.wheels.filter((w) => !isSupport(w));
		else if (controller === "tracked") { if (plan !== "manual") d.wheels = trackRollers(d.size).map((w) => ({ ...w, id: SUPPORT + w.id, style: plan === "template" ? w.style : "none" as const })); d.tracks = { width: d.wheels[0]?.width ?? 0.4, turn: 45, pivot: 75, color: "#30353a", ...drive.tracks, style: plan === "template" ? "link" : "none" }; }
		else if (controller === "wheeled" || controller === "plane") {
			const own = d.wheels.filter((w) => !isSupport(w));
			d.wheels = plan === "template" ? standWheels(d.size, controller) : plan === "manual" ? own : own.length >= 3 ? own : withSupports(own, d.size);
		}
		if (!land && plan !== "manual") {
			const rotors: VehicleRotor[] = controller === "helicopter" ? [{ id: "principal", axis: "y", position: [0, round(y / 2), 0], radius: round(Math.max(1, z * 0.52)), speed: 6 }] : controller === "plane" ? [{ id: "helice", axis: "z", position: [0, 0, round(-z / 2)], radius: round(Math.max(0.3, y * 0.4)), speed: 10 }] : [];
			for (const rotor of rotors) if (!d.rotors?.some((r) => r.axis === rotor.axis)) d.rotors = [...(d.rotors ?? []).slice(0, VEHICLE_LIMITS.rotors - 1), rotor];
		}
		if (!land) d.craft = { kind: CRAFT_KIND[controller], ...drive.craft } as VehicleCraft; else delete d.craft;
		if (controller !== "tracked") delete d.tracks;
		// Gears come with an engine that turns wheels; what had none on purpose stays without.
		if (!GEARED.includes(controller)) delete logic.gearbox; else if (!GEARED.includes(this.definition.controller)) logic.gearbox = usualGearbox(controller, d.feel.sound);
		return { definition: normalizeVehicle(d), logic };
	}
	/** In words, what changing would do. */
	describe(controller: VehicleDefinition["controller"], plan: RigPlan): string[] {
		const now = this.definition, { definition: next } = this.convert(controller, plan), out: string[] = [], added = next.wheels.filter((w) => !now.wheels.some((x) => x.id === w.id)), hidden = added.filter((w) => w.style === "none").length, seen = added.length - hidden, gone = now.wheels.filter((w) => !next.wheels.some((x) => x.id === w.id)).length;
		if (hidden) out.push(`Agrega ${hidden} apoyos que no se ven.`);
		if (seen) out.push(`Pone ${seen} ruedas nuevas a la vista.`);
		if (gone) out.push(`Quita ${gone} ${gone === 1 ? "rueda" : "ruedas"} de ahora.`);
		if ((next.rotors?.length ?? 0) > (now.rotors?.length ?? 0)) out.push(controller === "plane" ? "Agrega una hélice en la nariz." : "Agrega un rotor sobre el techo.");
		if (now.seats.some((s, i) => next.seats[i]?.pose !== s.pose)) out.push(next.seats[0]?.pose === "sit" ? "Las personas pasan a ir sentadas." : "Las personas pasan a ir montadas.");
		out.push(`El manejo pasa al perfil ${familyProfiles(controller).find((p) => p.id === next.profile)?.name ?? "propio"}.`);
		return out;
	}
	setController(controller: VehicleDefinition["controller"], plan: RigPlan = "keep", variant = false) {
		if (controller === this.definition.controller) return;
		const next = this.convert(controller, plan);
		this.edit((d) => { d.definition = next.definition; d.logic = next.logic; });
		// The one in the library stays as it is: this goes on as a new vehicle until it is saved.
		if (variant && this.document.prefabId) { const { prefabId, ...rest } = this.document; void prefabId; this.document = { ...rest, definition: { ...rest.definition, name: `${rest.definition.name} (variante)`.slice(0, 60) } }; this.store(); this.changed(); }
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
		this.edit((d) => { const look = d.definition.look as PartsLook, { parts } = look, whole = chosenUnits(look, ids).groups, copies = new Map<string, string>(); for (const p of chosen) { const id = freeId(parts, p.shape); made.push(id); copies.set(p.id, id); parts.push({ ...structuredClone(p), id, position: roundVec([p.position[0] + 0.1, p.position[1], p.position[2] + 0.1]) }); } groupCopies(look, whole, copies); });
		return made;
	}
	removeParts(ids: string[]) { this.edit((d) => { clearRole(d.definition, ids); const look = d.definition.look as any; look.parts = look.parts.filter((p: VehiclePart) => !ids.includes(p.id)); }); }
	editParts(ids: string[], change: (part: VehiclePart) => void, key = "") { this.edit((d) => { for (const p of (d.definition.look as any).parts ?? []) if (ids.includes(p.id)) change(p); }, key); }

	private editGroups<T>(change: (look: PartsLook) => T): T | null { let out: T | null = null; if (this.definition.look.kind === "parts") this.edit((d) => { out = change(d.definition.look as PartsLook); }); return out; }
	group(ids: string[], name = "") { return this.editGroups((look) => groupPieces(look, ids, name)); }
	ungroup(id: string) { this.editGroups((look) => ungroup(look, id)); }
	changeGroup(id: string, change: { name?: string; whole?: boolean }) { this.editGroups((look) => changeGroup(look, id, change)); }
	movePieces(ids: string[], into: string | null, next?: { to: string[]; after: boolean }, alone = false) { return !!this.editGroups((look) => movePieces(look, ids, into, next, alone)); }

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
			for (const r of def.rotors ?? []) { r.position = v(r.position); r.radius = round(r.radius * k); }
			for (const b of def.contacts ?? []) { b.center = v(b.center); b.size = v(b.size); }
			if (def.craft?.kind === "hull") { def.craft.propeller = v(def.craft.propeller); def.craft.draft = round(def.craft.draft * k); }
			for (const s of def.seats) { s.position = v(s.position); if (s.exit) s.exit = v(s.exit); if (s.entry) s.entry = v(s.entry); }
			for (const door of def.doors ?? []) door.hinge = v(door.hinge);
			for (const light of def.lights ?? []) light.position = v(light.position);
			for (const link of def.links ?? []) { link.pivot = v(link.pivot); if (link.motion === "slide") { link.from = round(link.from * k); link.to = round(link.to * k); } }
			// What turns grows with the body: its points, how far it slides in a pose and how long its steps are.
			for (const j of def.joints ?? []) { j.pivot = v(j.pivot); if (j.tip) j.tip = v(j.tip); }
			if (def.chain) { for (const s of def.chain.segments) s.at = round(s.at * k); def.chain.sway = round(def.chain.sway * k); }
			for (const m of def.motions ?? []) { if (m.stride) m.stride = round(m.stride * k); if (m.play.kind === "wave") { m.play.height = round(m.play.height * k); m.play.length = round(m.play.length * k); } else if (m.play.kind === "poses") for (const key of m.play.keys) for (const pose of Object.values(key.joints)) if (pose.p) pose.p = v(pose.p); }
			if (def.tracks) def.tracks.width = round(def.tracks.width * k);
			for (const c of def.cameras) c.position = v(c.position);
			if (def.look.kind === "parts") for (const p of def.look.parts) { p.position = v(p.position); p.size = v(p.size); if (p.bevel) p.bevel = round(p.bevel * k); }
			if (def.look.kind === "glb") { def.look.scale = round(def.look.scale * k, 6); def.look.offset = v(def.look.offset); }
		}, "resize");
	}
	/** Turns an imported model a quarter turn and takes its rig along. */
	/** Another front, or standing up what came lying, with everything placed on it. True when the rows of segments had to go. */
	turnModel(quarters = 1, around: "x" | "y" = "y"): boolean { let lost = false; if (this.definition.look.kind === "glb") this.edit((d) => { lost = turnVehicle(d.definition, quarters, around); }); return lost; }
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

/** Wheels of VIPER for what has none: four for the ground, three for a plane. */
function standWheels(size: Vec3, controller: VehicleDefinition["controller"]): VehicleWheel[] {
	const wheels = fourWheels(size);
	if (controller === "wheeled") return wheels;
	const front = wheels.filter((w) => w.position[2] < 0);
	return [{ ...front[0], id: "nariz", position: [0, front[0].position[1], front[0].position[2]], steer: true, drive: false }, ...wheels.filter((w) => w.position[2] > 0).map((w) => ({ ...w, steer: false, drive: false }))];
}

/** `alongX` settles which way the length runs when the shape itself says it; if not, the longer side does. */
export function fitModel(size: THREE.Vector3, center: THREE.Vector3, alongX?: boolean): { rotation: Vec3; scale: number; offset: Vec3; size: Vec3; note?: string } {
	const sideways = alongX ?? size.x > size.z * 1.15, length = Math.max(size.x, size.z), scale = length > 12 || length < 0.8 ? 3 / length : 1;
	const c = center.clone().multiplyScalar(-scale), offset: Vec3 = sideways ? [c.z, c.y, -c.x] : [c.x, c.y, c.z];
	return { rotation: [0, sideways ? 90 : 0, 0], scale: round(scale, 6), offset: roundVec(offset), size: roundVec([sideways ? size.z : size.x, size.y, sideways ? size.x : size.z].map((n) => Math.min(20, Math.max(0.2, n * scale)))),
		...(scale !== 1 ? { note: `El modelo medía ${length < 0.8 ? `${(length * 100).toFixed(1).replace(".", ",")} cm` : `${length.toFixed(0)} m`} de largo. Lo dejé en 3 m; podés cambiarlo en Medidas.` } : {}) };
}
