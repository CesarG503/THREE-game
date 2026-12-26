import * as THREE from "three";
import { normalizePlaces, type ActorActivity, type ActorPlace, type ActorVec3 } from "../../../../server/shared/actorContract";

export const ACTIVITIES: { id: ActorActivity; label: string; hint: string }[] = [
	{ id: "work", label: "Trabajar", hint: "De frente al objeto: una terminal, un mostrador." },
	{ id: "guard", label: "Vigilar", hint: "De espaldas al objeto, mirando hacia afuera." },
	{ id: "talk", label: "Conversar", hint: "Al lado del objeto, para recibir gente." },
	{ id: "rest", label: "Descansar", hint: "Un banco o una zona tranquila." },
];

export const objectPlaces = (object: any): ActorPlace[] => normalizePlaces(object?.userData?.logicProperties?.places);

/** Place points ignore the object's scale, so they stay at arm's length when a terminal is resized. */
export function toWorld(object: THREE.Object3D, point: ActorVec3): THREE.Vector3 {
	return new THREE.Vector3(point.x, point.y, point.z).applyQuaternion(object.quaternion).add(object.position);
}
export function toLocal(object: THREE.Object3D, point: THREE.Vector3): ActorVec3 {
	const local = point.clone().sub(object.position).applyQuaternion(object.quaternion.clone().invert());
	return { x: local.x, y: local.y, z: local.z };
}
export function localYaw(object: THREE.Object3D, worldYaw: number): number {
	const facing = new THREE.Vector3(Math.sin(worldYaw), 0, Math.cos(worldYaw)).applyQuaternion(object.quaternion.clone().invert());
	return Math.atan2(facing.x, facing.z);
}
export function worldYaw(object: THREE.Object3D, yaw: number): number {
	const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(object.quaternion);
	return Math.atan2(facing.x, facing.z);
}

/** Sitting on top of the object, looking towards where the character comes from. */
export function seatOn(object: THREE.Object3D, place: ActorPlace): Pick<ActorPlace, "seat" | "yaw"> {
	const box = new THREE.Box3().setFromObject(object), top = box.getCenter(new THREE.Vector3()).setY(box.max.y), use = toWorld(object, place.use);
	return { seat: toLocal(object, top), yaw: localYaw(object, Math.atan2(use.x - top.x, use.z - top.z)) };
}

/** A new place in front of the side the creator is looking at, on the floor, ready to use. */
export function createPlace(object: THREE.Object3D, activity: ActorActivity, viewer: THREE.Vector3, floorAt: (point: THREE.Vector3) => number | null): ActorPlace {
	const places = objectPlaces(object);
	let n = 1;
	while (places.some((place) => place.id === `lugar${n}`)) n++;
	const box = new THREE.Box3().setFromObject(object), center = box.getCenter(new THREE.Vector3());
	const right = new THREE.Vector3(1, 0, 0).applyQuaternion(object.quaternion).setY(0).normalize();
	const front = new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion).setY(0).normalize();
	const toViewer = viewer.clone().sub(center).setY(0).normalize();
	const side = [right, right.clone().negate(), front, front.clone().negate()].sort((a, b) => b.dot(toViewer) - a.dot(toViewer))[0]!;
	// Distance from the centre to that face, measured on the real box.
	const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
	const reach = Math.min(half.x / Math.max(1e-3, Math.abs(side.x)), half.z / Math.max(1e-3, Math.abs(side.z)));
	const at = (distance: number) => {
		const point = center.clone().addScaledVector(side, reach + distance).setY(box.min.y + 0.4);
		point.y = floorAt(point) ?? box.min.y;
		return point;
	};
	const outwards = activity === "guard" || activity === "rest" || activity === "talk";
	return {
		id: `lugar${n}`,
		name: `${object.userData.customName || ACTIVITIES.find((item) => item.id === activity)!.label}${n > 1 ? ` ${n}` : ""}`.slice(0, 40),
		activity,
		approach: toLocal(object, at(1.7)),
		use: toLocal(object, at(0.65)),
		yaw: localYaw(object, Math.atan2(side.x, side.z) + (outwards ? 0 : Math.PI)),
		enabled: true,
	};
}
