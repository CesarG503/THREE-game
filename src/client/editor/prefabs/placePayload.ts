import * as THREE from "three";
import { mapActorRoutes, normalizeActor } from "../../../../server/shared/actorContract";
import { moveMovementRoutes } from "../../utils/MovementRoutes";
import type { DuplicateCommandPayload } from "../history/EditorCommandHistory";

export function placePayload(payload: DuplicateCommandPayload, matrix: THREE.Matrix4): DuplicateCommandPayload {
	const copy = structuredClone(payload);
	const turn = new THREE.Quaternion().setFromRotationMatrix(matrix);
	const point = (p: { x: number; y: number; z: number }) => {
		const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(matrix);
		return { ...p, x: v.x, y: v.y, z: v.z };
	};
	for (const object of copy.objectsData) {
		object.pos = point(object.pos);
		const rotation = new THREE.Euler(object.rot.x, object.rot.y, object.rot.z, "XYZ");
		rotation.setFromQuaternion(new THREE.Quaternion().setFromEuler(rotation).premultiply(turn), "XYZ");
		object.rot = { ...object.rot, x: rotation.x, y: rotation.y, z: rotation.z };
		if (object.logicProperties) {
			object.logicProperties = moveMovementRoutes(object.logicProperties, matrix);
			if (object.logicProperties.actor) object.logicProperties.actor = mapActorRoutes(normalizeActor(object.logicProperties.actor), point);
		}
	}
	for (const node of copy.hierarchyNodes) {
		if (!node.pivot) continue;
		node.pivot.pos = point(node.pivot.pos);
		const r = node.pivot.rot;
		const q = new THREE.Quaternion(r.x, r.y, r.z, r.w ?? 1).premultiply(turn);
		node.pivot.rot = { ...r, x: q.x, y: q.y, z: q.z, w: q.w };
	}
	return copy;
}

export function payloadBounds(objects: DuplicateCommandPayload["objectsData"]): THREE.Box3 {
	const bounds = new THREE.Box3();
	for (const object of objects) {
		const s = object.originalScale;
		const half = new THREE.Vector3(Math.abs(s?.x ?? 1), Math.abs(s?.y ?? 1), Math.abs(s?.z ?? 1)).multiplyScalar(0.5);
		// A ramp runs along its x, and what it is given as x is its width.
		if (object.type === "ramp") half.set(half.z, half.y, half.x);
		const box = new THREE.Box3(half.clone().negate(), half);
		const transform = new THREE.Matrix4().compose(
			new THREE.Vector3(object.pos.x, object.pos.y, object.pos.z),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(object.rot.x, object.rot.y, object.rot.z, "XYZ")),
			new THREE.Vector3(1, 1, 1),
		);
		bounds.union(box.applyMatrix4(transform));
	}
	return bounds;
}
