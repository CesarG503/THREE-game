import * as THREE from "three";

export type StudioAxis = "top" | "bottom" | "front" | "back" | "left" | "right";
export interface Insets { left: number; right: number; top: number; bottom: number }

export function axisAngles(axis: StudioAxis, yaw: number, maxPitch: number) {
	const north = Math.round(yaw / (Math.PI / 2)) * Math.PI / 2;
	switch (axis) {
		case "top": return { yaw: north, pitch: -maxPitch };
		case "bottom": return { yaw: north, pitch: maxPitch };
		case "front": return { yaw: 0, pitch: 0 };
		case "back": return { yaw: Math.PI, pitch: 0 };
		case "left": return { yaw: -Math.PI / 2, pitch: 0 };
		case "right": return { yaw: Math.PI / 2, pitch: 0 };
	}
}

export function fitBox(box: THREE.Box3, rotation: THREE.Quaternion, camera: THREE.PerspectiveCamera, width: number, height: number, free: Insets, minimum: number) {
	const matrix = camera.projectionMatrix.elements;
	const left = ((2 * free.left / width - 1) + matrix[8]) / matrix[0];
	const right = ((1 - 2 * free.right / width) + matrix[8]) / matrix[0];
	const bottom = ((2 * free.bottom / height - 1) + matrix[9]) / matrix[5];
	const top = ((1 - 2 * free.top / height) + matrix[9]) / matrix[5];
	const mx = (left + right) / 2, my = (bottom + top) / 2;
	const center = box.getCenter(new THREE.Vector3());
	const inverse = rotation.clone().invert();
	let distance = minimum;
	for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
		const p = new THREE.Vector3(x, y, z).sub(center).applyQuaternion(inverse);
		const depth = -p.z;
		distance = Math.max(distance, (left * depth - p.x) / Math.max(1e-6, mx - left), (p.x - right * depth) / Math.max(1e-6, right - mx), (bottom * depth - p.y) / Math.max(1e-6, my - bottom), (p.y - top * depth) / Math.max(1e-6, top - my), -depth + camera.near);
	}
	distance = THREE.MathUtils.clamp(distance, minimum, 900);
	const offset = new THREE.Vector3(-mx * distance, -my * distance, distance).applyQuaternion(rotation);
	return { position: center.add(offset), distance };
}

/** Room taken by the map, leaving out what stands alone far away: one lost block must not make everything else a dot. */
export function sceneBounds(boxes: THREE.Box3[]): THREE.Box3 | null {
	if (!boxes.length) return null;
	const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
	const centers = boxes.map((box) => box.getCenter(new THREE.Vector3()));
	const heart = new THREE.Vector3(middle(centers.map((c) => c.x)), middle(centers.map((c) => c.y)), middle(centers.map((c) => c.z)));
	const reach = boxes.map((box) => Math.max(heart.distanceTo(box.min), heart.distanceTo(box.max)));
	const limit = [...reach].sort((a, b) => a - b)[Math.floor((boxes.length - 1) * 0.9)]! * 4;
	const all = new THREE.Box3();
	boxes.forEach((box, i) => { if (reach[i]! <= limit) all.union(box); });
	return all;
}
