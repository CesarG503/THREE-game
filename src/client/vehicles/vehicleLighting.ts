import * as THREE from "three";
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
/**
 * Headlights where the front of this vehicle really is: the nose is felt from ahead, so they sit on the body and not in the air. Two of them, or one in
 * the middle for what is narrow. Nothing is said about what they look like: the file keeps its own lamps.
 */
export function headlights(d: Pick<VehicleDefinition, "size" | "controller">, model?: THREE.Object3D): VehicleLight[] {
	const [w, h, l] = d.size, ray = new THREE.Raycaster(), ahead = new THREE.Vector3(0, 0, 1); model?.updateMatrixWorld(true);
	const nose = (x: number, y: number) => { if (!model) return null; ray.set(new THREE.Vector3(x, y, -l / 2 - 1), ahead); const hit = ray.intersectObject(model, true).find((i) => i.object.visible); return hit && hit.point.z < -l * 0.1 ? hit.point.z : null; };
	const narrow = d.controller === "motorbike" || w < 0.9, sides = narrow ? [0] : [0.36, 0.3, 0.22, 0.12], heights = d.controller === "motorbike" ? [0.12, 0.05, 0.2, -0.05] : [-0.08, -0.16, 0.02, -0.24, 0.1, 0.2];
	let best: { x: number; y: number; z: number; score: number } | null = null;
	for (const [i, side] of sides.entries()) for (const [j, height] of heights.entries()) {
		const x = side * w, y = height * h, left = nose(-x, y), right = x ? nose(x, y) : left; if (left === null || right === null || Math.abs(left - right) > 0.12) continue;
		const z = Math.min(left, right), score = (z + l / 2) / l + i * 0.04 + j * 0.02; if (!best || score < best.score) best = { x, y, z, score };
	}
	const at = best ?? { x: narrow ? 0 : 0.3 * w, y: -0.05 * h, z: -l / 2 };
	const look = { signal: "head" as const, yaw: 0, pitch: -7, color: "#fff2d6", intensity: 60, range: 46, angle: 30 };
	return (at.x ? [-1, 1] : [0]).map((s) => ({ id: s < 0 ? "faro-izq" : s ? "faro-der" : "faro", position: [tidy(s * at.x), tidy(at.y), tidy(at.z - 0.04)] as Vec3, ...look }));
}
/** False when it already shines ahead or there is no room. */
export function lightAhead(d: VehicleDefinition, model?: THREE.Object3D): boolean {
	const added = headlights(d, model); if (d.lights?.some((l) => l.signal === "head") || (d.lights?.length ?? 0) + added.length > VEHICLE_LIMITS.lights) return false;
	for (const light of added) { const base = light.id; let n = 2; while (d.lights?.some((l) => l.id === light.id)) light.id = `${base}-${n++}`; (d.lights ??= []).push(light); } return true;
}
