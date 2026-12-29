/**
 * Physics ray for cameras that must stay out of walls (death stage, cinematic emotes): the distance from `origin`
 * along the unit `dir` to the first solid collider, ignoring sensors and the local player's own body, or null.
 */
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";

export type CameraRaycast = (origin: THREE.Vector3, dir: THREE.Vector3, max: number) => number | null;

export function createCameraRaycast(game: any): CameraRaycast | undefined {
	if (!game?.world?.castRay) return undefined;
	return (origin, dir, max) => {
		// Read the world on every cast: a map change replaces it.
		const world = game.world;
		if (!world?.castRay) return null;
		const ownBody = game.character?.rigidBody ?? undefined;
		const hit = world.castRay(new RAPIER.Ray(origin, dir), max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, ownBody);
		return hit ? hit.timeOfImpact : null;
	};
}
