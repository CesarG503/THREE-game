import * as THREE from "three";
import { restPose } from "./RelativeMotion";

/** `logicProperties.door` of a leaf: it is solid only while closed, and opens with its own id as the signal. */
export interface DoorSettings { /** Characters open it when their way goes through. Otherwise it is a wall to them. */ characters: boolean }

/** Collision group of the leaves characters may open: their body and their routes go through, the player does not. */
const LEAF = 0x0004;
export const LEAF_GROUPS = (LEAF << 16) | 0xffff;
/** What a character's body and its routes bump into. */
export const ACTOR_GROUPS = (0x0002 << 16) | (0xfffd & ~LEAF);
const EVERYTHING = 0xffffffff;
/** How far ahead a character reaches for the handle: about what the leaf takes to open at a walk. */
const REACH = 2;

export const doorOf = (object: any): DoorSettings | null => object?.userData.logicProperties?.door ?? null;

/** Applies to its colliders what a leaf is right now. */
export function syncDoorBody(body: any, properties: any): void {
	const door: DoorSettings | undefined = properties?.door;
	if (!door || !body) return;
	const open = Math.abs(properties.motionOffset?.turn ?? 0) > 1;
	for (let i = 0; i < body.numColliders(); i++) {
		const collider = body.collider(i), groups = door.characters ? LEAF_GROUPS : EVERYTHING;
		if (collider.isSensor() !== open) collider.setSensor(open);
		if (collider.collisionGroups() >>> 0 !== groups >>> 0) collider.setCollisionGroups(groups);
	}
}

/** Both ends of the opening on the floor plane, from the hinge, wherever the leaf is now. */
export function doorway(object: any): { hinge: THREE.Vector3; end: THREE.Vector3 } {
	const { position, quaternion } = restPose(object), { x = 0, z = 0 } = object.userData.logicProperties.hinge ?? {};
	const arm = new THREE.Vector3(x, 0, z).applyQuaternion(quaternion);
	return { hinge: position.clone().add(arm), end: position.clone().sub(arm) };
}

/** Whether somebody with their feet at `feet` stands where the leaf closes. */
export function inDoorway(object: any, feet: { x: number; y: number; z: number }, radius = 0.55): boolean {
	const { hinge, end } = doorway(object), dx = end.x - hinge.x, dz = end.z - hinge.z;
	if (Math.abs(feet.y + 1 - hinge.y) > 1.5) return false;
	const t = Math.max(0, Math.min(1, ((feet.x - hinge.x) * dx + (feet.z - hinge.z) * dz) / (dx * dx + dz * dz || 1)));
	return Math.hypot(feet.x - hinge.x - dx * t, feet.z - hinge.z - dz * t) < radius;
}

/** Whether the next metres of a walk from `feet` towards `target` go through the opening. */
export function walksThrough(object: any, feet: { x: number; y: number; z: number }, target: { x: number; z: number }): boolean {
	const far = object.position.x - feet.x, deep = object.position.z - feet.z;
	if (far * far + deep * deep > (REACH + 1.5) ** 2) return false;
	const { hinge, end } = doorway(object);
	if (Math.abs(feet.y + 1 - hinge.y) > 1.5) return false;
	const length = Math.hypot(target.x - feet.x, target.z - feet.z), part = Math.min(1, REACH / (length || 1));
	const wx = (target.x - feet.x) * part, wz = (target.z - feet.z) * part, dx = end.x - hinge.x, dz = end.z - hinge.z, cross = wx * dz - wz * dx;
	if (Math.abs(cross) < 1e-6) return false;
	const ox = hinge.x - feet.x, oz = hinge.z - feet.z, along = (ox * dz - oz * dx) / cross, across = (ox * wz - oz * wx) / cross;
	return along >= 0 && along <= 1 && across >= 0 && across <= 1;
}
