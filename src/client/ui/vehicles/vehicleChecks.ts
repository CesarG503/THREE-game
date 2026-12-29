import { onSprings, VEHICLE_FAMILIES, vehicleBlockers, type VehicleDefinition, type VehicleSeatId } from "../../../../server/shared/vehicleContract";
import { modelWarnings, type ModelTreeNode } from "../../vehicles/VehicleModel";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import type { VehicleSelection } from "./vehicleDraft";

export const SEAT_NAMES: Record<VehicleSeatId, string> = { driver: "Conductor", passenger: "Pasajero", passenger2: "Pasajero 2", passenger3: "Pasajero 3" };
/** error: it cannot be driven. warning: it drives badly or something will not be seen. */
export interface VehicleIssue { level: "error" | "warning"; text: string; /** What to pick to solve it. */ go?: { kind: VehicleSelection["kind"]; id: string } }
const cm = (n: number) => `${Math.round(Math.max(0, n) * 100)} cm`;

/** Everything worth saying before driving, always from how the vehicle is now. */
export function vehicleIssues(d: VehicleDefinition, tree: readonly ModelTreeNode[] = []): VehicleIssue[] {
	const { controller, wheels, chassis, handling, seats, rotors, craft } = d, out: VehicleIssue[] = vehicleBlockers(d).map((text) => ({ level: "error", text }));
	const warn = (text: string, kind?: VehicleSelection["kind"], id = "") => out.push({ level: "warning", text, ...(kind ? { go: { kind, id } } : {}) });
	const bottom = chassis.center[1] - chassis.size[1] / 2, floor = vehicleFloor(d), { medium } = VEHICLE_FAMILIES[controller];
	if (d.look.kind === "glb" && controller !== "creature" && controller !== "helicopter" && d.size[1] > 1.5 * Math.max(d.size[0], d.size[2])) warn("El modelo parece estar parado de punta. En Orientación, tocá Parar para acostarlo.");
	if (controller === "wheeled" && wheels.length > 2) {
		if (bottom - floor < handling.bump * 0.5) warn(`El chasis queda a ${cm(bottom - floor)} del suelo: rozará antes de que trabaje la suspensión.`, "chassis", "chassis");
		if (!wheels.some((w) => w.steer)) warn("Ninguna rueda gira con la dirección.", "wheel", wheels[0].id);
	}
	if ((controller === "wheeled" || controller === "plane") && wheels.length > 2) {
		const zs = wheels.map((w) => w.position[2]), z = handling.centerOfMass[2];
		if (z < Math.min(...zs) || z > Math.max(...zs)) warn(`El centro de masa está fuera de las ruedas: se irá de ${z < Math.min(...zs) ? "trompa" : "cola"}.`, "com", "com");
	}
	if (onSprings(controller) && wheels.length > 2) {
		const xs = wheels.map((w) => w.position[0]), wide = Math.max(...xs) - Math.min(...xs), high = handling.centerOfMass[1] - floor;
		if (wide > 0.6 && high > wide * 0.9) warn("El centro de masa está muy alto: va a volcar en las curvas.", "com", "com");
	}
	if (controller === "motorbike" && d.look.kind !== "motorbike" && wheels.length < 2) warn("Faltan ruedas: se conduce igual, pero no se verán girar.");
	const driver = seats.find((s) => s.id === "driver"), main = rotors?.find((r) => r.axis === "y");
	if (controller === "helicopter" && main && driver && main.position[1] < driver.position[1] + 1) warn("El rotor pasa a la altura de las cabezas: subilo.", "rotor", main.id);
	if (controller === "plane") { const nose = rotors?.find((r) => r.axis === "z"); if (nose && nose.position[1] - nose.radius < floor) warn("La hélice toca el suelo: achicala o alargá las patas.", "rotor", nose.id); }
	if (craft?.kind === "hull") {
		if (craft.propeller[1] > floor) warn("La hélice queda fuera del agua: bajala para que empuje.", "propeller", "propeller");
		if (craft.draft > chassis.size[1] * 0.85) warn("Flota casi hundida: bajá el calado o subí los bordes del casco.", "chassis", "chassis");
	}
	const rings = new Set(d.chain?.segments.map((s) => s.id));
	// A place on a ring of a long body goes with the ring, not with the head.
	for (const seat of seats) if (!rings.has(seat.anchor ?? "") && seat.position.some((v, i) => Math.abs(v) > d.size[i] / 2 + (i === 1 ? 0.6 : 0.35))) warn(`${SEAT_NAMES[seat.id]}: el asiento está fuera del vehículo.`, "seat", seat.id);
	if (medium !== "land" && seats.some((s) => s.pose === "ride")) warn("Alguien va montado: en una cabina conviene ir sentado.", "seat", seats.find((s) => s.pose === "ride")!.id);
	if (tree.length) {
		for (const w of wheels) if (w.node && !tree.some((n) => n.ref === w.node)) warn("Una rueda apunta a una pieza que ya no está en el modelo.", "wheel", w.id);
		for (const r of rotors ?? []) if (r.node && !tree.some((n) => n.ref === r.node)) warn("Un rotor apunta a una pieza que ya no está en el modelo.", "rotor", r.id);
	}
	return out;
}

const read = new WeakMap<object, string[]>();
/** What to know about an imported file. Its size is judged as it stands now, not as it arrived. */
export function modelNotes(tree: readonly ModelTreeNode[], d: VehicleDefinition): string[] {
	if (d.look.kind !== "glb" || !tree.length) return [];
	let fixed = read.get(tree); if (!fixed) read.set(tree, fixed = modelWarnings(tree as ModelTreeNode[]));
	const out = [...fixed], long = Math.max(...d.size), few = d.wheels.every((w) => !w.node && w.style === "none");
	if (long < 1) out.unshift(`Mide ${cm(long)} de largo: una persona mide 1,8 m. Agrandalo en Medidas.`); else if (long > 14) out.unshift(`Mide ${Math.round(long)} m de largo. Si no es lo que buscabas, achicalo en Medidas.`);
	if (few && (d.controller === "wheeled" || d.controller === "motorbike")) out.push("No hay ruedas que giren. Elegí la pieza que es una rueda, tapá las originales con ruedas de VIPER o dejalas quietas.");
	return out;
}
