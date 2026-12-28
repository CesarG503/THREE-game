import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { VEHICLE_FAMILIES, type VehicleDefinition } from "../../../server/shared/vehicleContract";
import { readDefinition } from "./vehicleDefinition";

type Placed = { type: string; pos: { x: number; y: number; z: number }; originalScale?: { x: number; y: number; z: number }; logicProperties?: any };
export const isVehicle = (o: { type?: string } | undefined) => o?.type === "motorbike";
const familyOf = (o: Placed) => readDefinition(o.logicProperties);
const afloat = (o: Placed) => familyOf(o)?.controller === "boat";

/** How far the bottom of a boat's box has to be under the water for it to float where it is put. */
export function boatSink(d: VehicleDefinition): number {
	return d.craft?.kind === "hull" ? d.craft.draft + (d.chassis.center[1] - d.chassis.size[1] / 2 + d.size[1] / 2) : 0;
}
/** What holds a vehicle at a point: the water for a boat, the highest solid thing below for the rest. */
export function supportBelow(game: any, o: Placed, x: number, y: number, z: number, ignore?: any): number | null {
	if (afloat(o)) { const water = game.vehicleSystem?.water?.heightAt(x, y, z); if (water !== null && water !== undefined) return water; }
	const from = y + (o.originalScale?.y ?? 1) / 2 + 0.5;
	const hit = game.world?.castRay(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 60, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, ignore);
	return hit ? from - (hit.timeOfImpact ?? hit.toi) : null;
}
/** What a creator should know before leaving a vehicle there. `at` is the middle of its box. */
export function placeWarnings(game: any, o: Placed, at: THREE.Vector3, yaw: number): string[] {
	const d = familyOf(o), out: string[] = []; if (!d) return out;
	const water = game.vehicleSystem?.water?.heightAt(at.x, at.y, at.z) ?? null, { medium, noun } = VEHICLE_FAMILIES[d.controller];
	const clear = (direction: THREE.Vector3, metres: number) => !game.world?.castRay(new RAPIER.Ray(at.clone().addScaledVector(direction, Math.max(...d.size) / 2 + 0.3), direction), metres, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, game.character?.rigidBody);
	if (medium === "water") { if (water === null) out.push("Acá no hay agua: la lancha no va a poder navegar"); }
	else if (water !== null && at.y - d.size[1] / 2 < water - 0.4) out.push(`Esto está bajo el agua: ${noun} va a quedar en el fondo`);
	if (d.controller === "helicopter" && !clear(new THREE.Vector3(0, 1, 0), 10)) out.push("Tiene un techo encima: no va a poder despegar");
	if (d.controller === "plane" && !clear(new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), 50)) out.push("Necesita unos 50 m libres por delante para despegar");
	return out;
}
