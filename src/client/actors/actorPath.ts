import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { ActorBody } from "./ActorBody";
import type { ActorVec3 } from "../../../server/shared/actorContract";

export interface WalkCheck { ok: boolean; reason: string; path: THREE.Vector3[] }

const STEP = 0.2;
const MAX_STEPS = 3000;

/**
 * Walks an invisible body in a straight line with the same movement code the actor uses, so what the editor
 * marks as walkable is what happens in play. It checks a drawn line; it does not search for another way.
 */
export function checkWalk(world: RAPIER.World, from: ActorVec3, to: ActorVec3, scale: number): WalkCheck {
	const body = new ActorBody(null, world);
	const start = new THREE.Vector3(from.x, from.y, from.z), target = new THREE.Vector3(to.x, to.y, to.z);
	const path = [start.clone()];
	const fail = (reason: string): WalkCheck => ({ ok: false, reason, path });
	try {
		body.setScale(scale);
		body.placeAt(start, 0);
		if (!body.settle()) return fail("empieza donde no hay suelo");
		const steps = Math.min(MAX_STEPS, Math.ceil(start.distanceTo(target) / STEP) * 2 + 4);
		let stuck = 0;
		for (let i = 0; i < steps; i++) {
			const highest = path[path.length - 1]!.y;
			// One second per metre walked is plenty of time for climbing at the body's own rate.
			const result = body.moveTowards(target, STEP / 0.2, 0.2);
			body.rigidBody.setTranslation(body.position, false);
			world.propagateModifiedBodyPositionsToColliders();
			path.push(body.position.clone());
			if (highest - body.position.y > 1) return fail("termina en una caída");
			if (result.arrived) return Math.abs(body.position.y - target.y) > 1.2 ? fail("llega a otra altura") : { ok: true, reason: "", path };
			stuck = result.blocked ? stuck + 1 : 0;
			if (stuck >= 3) return fail("choca con un obstáculo");
		}
		return fail("no se puede completar en línea recta");
	} finally { body.dispose(); }
}

/** Solid ground under a screen ray, or why nobody can stand there. */
export function pickFloor(world: RAPIER.World, ray: THREE.Ray, maxDistance = 400): { point: THREE.Vector3 | null; reason: string } {
	const hit = world.castRayAndGetNormal(new RAPIER.Ray(ray.origin, ray.direction), maxDistance, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, (0x0002 << 16) | 0xfffd);
	if (!hit) return { point: null, reason: "Acá no hay suelo" };
	const point = ray.at(hit.timeOfImpact, new THREE.Vector3());
	return hit.normal.y < Math.cos(Math.PI / 4) ? { point: null, reason: "Acá no puede pararse: hacé clic sobre una superficie plana" } : { point, reason: "" };
}
