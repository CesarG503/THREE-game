import * as THREE from "three";
import { VEHICLE_LIMITS, VEHICLE_SIGNALS, type Vec3, type VehicleDefinition, type VehicleLight, type VehicleLink, type VehicleLinkSource, type VehiclePart, type VehicleSignal } from "../../../../server/shared/vehicleContract";
import { linkSources } from "../../vehicles/vehicleLinks";

/** What one piece of a vehicle does, the same for a file and for VIPER's own pieces. "" is only being seen. */
export type PieceRole = "" | "wheel" | "steering" | "door" | `door:${string}` | "rotor" | `rotor:${string}` | `signal:${VehicleSignal}` | `link:${VehicleLinkSource}`;
export interface Piece { id: string; min: Vec3; max: Vec3; mirror?: boolean }
export interface RoleGroup { name: string; items: { value: PieceRole; label: string }[] }
export const SIGNAL_NAMES: Record<VehicleSignal, string> = { head: "Luz delantera", high: "Luz alta", tail: "Luz trasera", brake: "Luz de freno", reverse: "Luz de marcha atrás", left: "Direccional izquierda", right: "Direccional derecha", cabin: "Luz interior", nav: "Luz de navegación", beacon: "Baliza", turbo: "Se enciende con el turbo" };
/** Lamps that throw light on the road, not only shine. */
const BEAMS: Partial<Record<VehicleSignal, Omit<VehicleLight, "id" | "signal" | "position" | "yaw">>> = { head: { pitch: -7, color: "#fff2d6", intensity: 60, range: 46, angle: 30 }, high: { pitch: -2, color: "#fff8e8", intensity: 90, range: 70, angle: 18 } };
const CONTROLS: Partial<Record<VehicleLinkSource, string>> = { throttle: "Pedal del acelerador", brake: "Pedal del freno", handbrake: "Palanca del freno de mano", power: "Palanca de potencia" };
const GAUGES: Partial<Record<VehicleLinkSource, string>> = { speed: "Velocidad", revs: "Revoluciones (estimadas)", fuel: "Combustible", turbo: "Turbo", durability: "Resistencia", altitude: "Altitud", heading: "Rumbo" };

export const SOURCE_NAMES: Record<VehicleLinkSource, string> = { steering: "Dirección", engine: "Motor", lights: "Luces", ...CONTROLS, ...GAUGES } as Record<VehicleLinkSource, string>;
/** Only what this vehicle can really do. */
export function roleGroups(d: VehicleDefinition, logic: Record<string, any>): RoleGroup[] {
	const glb = d.look.kind === "glb", { controller } = d, spins = controller === "helicopter" || controller === "plane", sources = linkSources(d, logic).map((s) => s.id), signals = VEHICLE_SIGNALS.filter((s) => (s !== "turbo" || logic.turbo) && (s !== "nav" || controller !== "wheeled" && controller !== "motorbike" || d.look.kind === "parts" && d.look.parts.some((p) => p.signal === "nav")) && (s !== "brake" || controller !== "helicopter" && controller !== "boat"));
	const move: RoleGroup["items"] = [];
	if (glb && controller !== "boat" && controller !== "helicopter") move.push({ value: "wheel", label: "Rueda" });
	move.push({ value: "steering", label: controller === "motorbike" ? "Manubrio" : spins ? "Palanca de mando" : "Volante" });
	if (glb && spins) move.push({ value: "rotor", label: "Rotor o hélice" }); else if (!glb) for (const r of d.rotors ?? []) move.push({ value: `rotor:${r.id}`, label: r.axis === "y" ? "Gira con el rotor principal" : r.axis === "z" ? "Gira con la hélice" : "Gira con el rotor de cola" });
	move.push({ value: "door", label: "Puerta, tapa o escotilla" }); if (!glb) for (const door of d.doors ?? []) move.push({ value: `door:${door.id}`, label: `Parte de «${door.name || "Puerta"}»` });
	for (const [id, label] of Object.entries(CONTROLS) as [VehicleLinkSource, string][]) if (sources.includes(id)) move.push({ value: `link:${id}`, label });
	return [{ name: "Se mueve", items: move }, { name: "Se enciende", items: signals.map((s) => ({ value: `signal:${s}` as const, label: SIGNAL_NAMES[s] })) }, { name: "Mide", items: (Object.entries(GAUGES) as [VehicleLinkSource, string][]).filter(([id]) => sources.includes(id)).map(([id, label]) => ({ value: `link:${id}` as const, label })) }];
}
export function roleOf(d: VehicleDefinition, id: string): PieceRole {
	const { look } = d; let follows = "", signal: VehicleSignal | undefined;
	if (look.kind === "parts") { const part = look.parts.find((p) => p.id === id); follows = part?.follows ?? ""; signal = part?.signal; }
	else if (look.kind === "glb") {
		signal = look.signals?.[id]; if (d.wheels.some((w) => w.node === id)) return "wheel"; if (d.rotors?.some((r) => r.node === id)) return "rotor"; if (look.steering === id) return "steering"; if (d.doors?.some((x) => x.node === id)) return "door";
		const link = d.links?.find((x) => x.node === id); if (link) return `link:${link.source}`;
	}
	if (signal) return `signal:${signal}`; if (!follows) return ""; if (follows === "steering") return "steering";
	if (d.rotors?.some((r) => r.id === follows)) return `rotor:${follows}`; if (d.doors?.some((x) => x.id === follows)) return `door:${follows}`;
	const link = d.links?.find((x) => x.id === follows); return link ? `link:${link.source}` : "";
}
export function linkOf(d: VehicleDefinition, id: string): VehicleLink | undefined { const { look } = d; if (look.kind === "glb") return d.links?.find((l) => l.node === id); const follows = look.kind === "parts" ? look.parts.find((p) => p.id === id)?.follows : ""; return follows ? d.links?.find((l) => l.id === follows) : undefined; }
const hash = (text: string) => { let h = 5381; for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
/** The light on the road that belongs to a piece. */
export const beamsOf = (d: VehicleDefinition, id: string) => (d.lights ?? []).filter((l) => l.id === `foco-${hash(id)}` || l.id === `foco-${hash(id)}-2`);
const round = (n: number) => Number(n.toFixed(4)), middle = (p: Piece) => p.min.map((v, i) => round((v + p.max[i]) / 2)) as Vec3;
export function partPiece(part: VehiclePart): Piece {
	const box = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...part.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(part.rotation.map(THREE.MathUtils.degToRad) as Vec3))), new THREE.Vector3(...part.size)));
	return { id: part.id, min: box.min.toArray(), max: box.max.toArray(), ...(part.mirror ? { mirror: true } : {}) };
}
const freeId = (list: { id: string }[], prefix: string) => { let n = 1; while (list.some((x) => x.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
const drop = <K extends "doors" | "links" | "lights">(d: VehicleDefinition, key: K, keep: (x: any) => boolean) => { const list = (d[key] as any[] | undefined)?.filter(keep); if (list?.length) (d as any)[key] = list; else delete d[key]; };

/** Back to being only bodywork. What nobody uses any more goes with it. */
export function clearRole(d: VehicleDefinition, ids: readonly string[]) {
	const { look } = d;
	for (const id of ids) {
		const beams = beamsOf(d, id); drop(d, "lights", (l) => !beams.includes(l));
		if (look.kind === "parts") {
			const part = look.parts.find((p) => p.id === id); if (!part) continue; const { follows } = part; delete part.signal; delete part.follows;
			if (follows && !look.parts.some((p) => p.follows === follows)) { drop(d, "doors", (x) => x.id !== follows); drop(d, "links", (x) => x.id !== follows); }
		} else if (look.kind === "glb") {
			if (look.signals) { delete look.signals[id]; if (!Object.keys(look.signals).length) delete look.signals; } if (look.steering === id) delete look.steering;
			drop(d, "doors", (x) => x.node !== id); drop(d, "links", (x) => x.node !== id);
			d.wheels = d.wheels.filter((w) => w.node !== id); if (d.rotors) d.rotors = d.rotors.filter((r) => r.node !== id);
		}
	}
}
/** Gives the pieces their function with values that already work. Wheels and rotors of a file have their own way. Returns what to say when it does not fit. */
export function setRole(d: VehicleDefinition, pieces: readonly Piece[], role: PieceRole): { select?: { kind: "door" | "link"; id: string }; note?: string } {
	clearRole(d, pieces.map((p) => p.id)); if (!role || !pieces.length) return {};
	const { look } = d, first = pieces[0], follow = (id: string) => { if (look.kind === "parts") for (const part of look.parts) if (pieces.some((p) => p.id === part.id)) part.follows = id; };
	if (role === "steering") { if (look.kind === "glb") look.steering = first.id; else follow("steering"); return {}; }
	if (role.startsWith("rotor:") || role.startsWith("door:")) { follow(role.slice(role.indexOf(":") + 1)); return {}; }
	if (role === "door") {
		const list = d.doors ??= [], at = middle(first); if (list.length >= VEHICLE_LIMITS.doors) { if (!list.length) delete d.doors; return { note: `Un vehículo admite hasta ${VEHICLE_LIMITS.doors} puertas.` }; }
		const id = freeId(list, "puerta"), flat = first.max[1] - first.min[1] < Math.min(first.max[0] - first.min[0], first.max[2] - first.min[2]);
		// Lying down it is a lid and lifts; standing, a door that opens to its side.
		list.push({ id, hinge: flat ? [at[0], at[1], round(first.max[2])] : [at[0], at[1], round(first.min[2])], axis: flat ? "x" : "y", angle: flat ? 70 : at[0] < 0 ? -62 : 62, ...(look.kind === "glb" ? { node: first.id } : {}) }); follow(id); return { select: { kind: "door", id } };
	}
	if (role.startsWith("signal:")) {
		const signal = role.slice(7) as VehicleSignal, beam = BEAMS[signal]; let note: string | undefined;
		for (const piece of pieces) {
			if (look.kind === "parts") { const part = look.parts.find((p) => p.id === piece.id); if (part) part.signal = signal; } else if (look.kind === "glb") (look.signals ??= {})[piece.id] = signal;
			if (!beam) continue; const [x, y] = middle(piece), z = round(piece.min[2] - 0.04);
			for (const [i, side] of (piece.mirror && Math.abs(x) > 0.05 ? [x, -x] : [x]).entries()) { const list = d.lights ??= []; if (list.length >= VEHICLE_LIMITS.lights) { note = `Brilla, pero no ilumina el camino: un vehículo admite hasta ${VEHICLE_LIMITS.lights} focos.`; break; } list.push({ id: `foco-${hash(piece.id)}${i ? "-2" : ""}`, signal, position: [side, y, z], yaw: 0, ...beam }); }
		}
		return { note };
	}
	if (role.startsWith("link:")) {
		const source = role.slice(5) as VehicleLinkSource, control = source in CONTROLS, targets = look.kind === "glb" ? pieces : [first]; let made = "";
		for (const piece of targets) {
			const list = d.links ??= []; if (list.length >= VEHICLE_LIMITS.links) return { note: `Un vehículo admite hasta ${VEHICLE_LIMITS.links} piezas vinculadas.` };
			const size = piece.max.map((v, i) => v - piece.min[i]), thin = size.indexOf(Math.min(...size)), long = size.indexOf(Math.max(...size)), pivot = middle(piece), id = freeId(list, "vinculo");
			// A needle turns around its lower end, a pedal around its floor.
			if (long === 1 && size[1] > 2.5 * Math.min(size[0], size[2])) pivot[1] = round(piece.min[1]);
			list.push({ id, name: (CONTROLS[source] ?? GAUGES[source] ?? "").slice(0, 40), ...(look.kind === "glb" ? { node: piece.id } : {}), source, motion: "turn", axis: control ? "x" : (["x", "y", "z"] as const)[thin], pivot, ...(control ? { from: 0, to: -20, min: 0, max: 1 } : { from: 120, to: -120 }) }); made ||= id;
		}
		follow(made); return { select: { kind: "link", id: made } };
	}
	return {};
}
/** The light across, when both sides are worked at once. */
export const lightAcross = (d: VehicleDefinition, light: VehicleLight) => Math.abs(light.position[0]) < 0.05 ? undefined : d.lights?.find((l) => l.id !== light.id && l.signal === light.signal && l.position[0] * light.position[0] < 0 && Math.abs(l.position[2] - light.position[2]) < 0.2);

export type UseMode = "simple" | "full" | "custom";
export const FULL_USE = { engine: "manual", parkingBrake: true, doors: "manual", exitStopped: true } as const;
export function useMode(d: VehicleDefinition): UseMode { const o = d.operation; if (!o || !Object.keys(o).length) return "simple"; const brake = d.controller !== "helicopter" && d.controller !== "boat"; return o.engine && o.exitStopped && (o.parkingBrake || !brake) && (o.doors || !d.doors?.length) ? "full" : "custom"; }
/** What whoever plays will do, in order. */
export function useSteps(d: VehicleDefinition, keys: { engine: string; parking: string; door: string }): string {
	const o = d.operation ?? {}, brake = o.parkingBrake && d.controller !== "helicopter" && d.controller !== "boat", door = o.doors && d.doors?.length, steps = [door && `abrir la puerta (${keys.door})`, "subir (F)", door && `cerrarla (${keys.door})`, o.engine && `encender el motor (${keys.engine})`, brake && `soltar el freno (${keys.parking})`, "conducir", o.exitStopped && "detenerse", brake && `poner el freno (${keys.parking})`, o.engine && `apagar (${keys.engine})`, "bajar (F)"].filter(Boolean) as string[];
	const text = steps.join(", "); return `${text[0].toUpperCase()}${text.slice(1)}.`;
}
