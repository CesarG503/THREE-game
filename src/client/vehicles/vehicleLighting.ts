import { VEHICLE_LIMITS, type Vec3, type VehicleDefinition, type VehicleLight } from "../../../server/shared/vehicleContract";

/** Ready looks for the light inside. */
export const CABIN_MOODS = [
	{ id: "calida", name: "Cálida", color: "#ffd59a", intensity: 3 }, { id: "blanca", name: "Blanca", color: "#eef4ff", intensity: 3 }, { id: "noche", name: "Azul de noche", color: "#6f9dff", intensity: 3.5 },
	{ id: "roja", name: "Roja de vuelo", color: "#ff5a48", intensity: 3 }, { id: "violeta", name: "Violeta", color: "#b68cff", intensity: 3.5 }, { id: "verde", name: "Verde", color: "#6fe0a8", intensity: 3 },
] as const;
export type CabinMood = (typeof CABIN_MOODS)[number]["id"];
const tidy = (n: number) => Number(n.toFixed(3)) || 0;
/** Above and behind whoever drives, towards what they look at: it reaches the dash, the hands and the seats at once, whatever the shape of the vehicle. */
export function cabinLight(d: Pick<VehicleDefinition, "seats">, mood: CabinMood = "calida"): VehicleLight {
	const { color, intensity } = CABIN_MOODS.find((m) => m.id === mood)!, driver = d.seats.find((s) => s.id === "driver") ?? d.seats[0], scale = driver?.body?.scale ?? 1, [x, y, z] = driver?.position ?? [0, 0, 0];
	const beside = d.seats.find((s) => s !== driver && Math.abs(s.position[2] - z) < 0.3), at: Vec3 = [tidy(beside ? (x + beside.position[0]) / 2 : x), tidy(y + 1.02 * scale), tidy(z + 0.22 * scale)];
	return { id: "interior", signal: "cabin", position: at, yaw: 0, pitch: -42, color, intensity, range: 4, angle: 76 };
}
export const isCabin = (light: VehicleLight) => light.signal === "cabin";
/** Lights it inside, or changes the colour of all that already shines there: the light, the ceiling lamp and the strips. False when there is no room for another light. */
export function lightCabin(d: VehicleDefinition, mood: CabinMood = "calida"): boolean {
	const now = d.lights?.filter(isCabin) ?? [], look = CABIN_MOODS.find((m) => m.id === mood)!;
	if (!now.length) { if ((d.lights?.length ?? 0) >= VEHICLE_LIMITS.lights) return false; const light = cabinLight(d, mood); let n = 2; while (d.lights?.some((l) => l.id === light.id)) light.id = `interior-${n++}`; (d.lights ??= []).push(light); }
	for (const light of now) light.color = look.color;
	if (d.look.kind === "parts") for (const part of d.look.parts) if (part.signal === "cabin") part.color = look.color;
	return true;
}
