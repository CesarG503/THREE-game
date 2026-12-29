/**
 * Camera Director framing: where a camera must stand to frame one or more characters with a chosen shot.
 * Pure math over bounding boxes, shared by every camera that frames (map cameras, presentations). It never moves
 * a camera itself: callers own their camera and apply the result with their own smoothing.
 */
import * as THREE from "three";

export type CameraShot = "full" | "torso" | "close";
export const CAMERA_SHOTS: readonly CameraShot[] = ["full", "torso", "close"];

/** Part of a character's height each shot shows, from the top: full body, waist up, head and shoulders. */
const SHOT_SPAN: Record<CameraShot, number> = { full: 1, torso: 0.55, close: 0.28 };

export interface FramingOptions {
	shot: CameraShot;
	/** Vertical field of view in degrees and the viewport's width / height. */
	fov: number;
	aspect: number;
	/** Direction the camera looks along (from camera to subjects); only its horizontal part is used. */
	direction: THREE.Vector3;
	/** Empty space around the subjects, as a fraction of the frame (0.1 = 10% each side). */
	margin?: number;
	/** Never closer than this, in meters (keeps the camera out of the subjects). */
	minDistance?: number;
}

export interface Framing { position: THREE.Vector3; target: THREE.Vector3; distance: number }

/**
 * Frames the subjects' boxes. Several boxes are framed together (their union), so two fighters stay in shot and
 * the camera backs off as they separate. Height and width both fit, whichever needs the larger distance.
 */
export function frameSubjects(boxes: readonly THREE.Box3[], options: FramingOptions): Framing | null {
	const valid = boxes.filter((box) => !box.isEmpty());
	if (!valid.length) return null;
	const union = valid.reduce((acc, box) => acc.union(box), new THREE.Box3());
	// Each shot keeps the top part of the tallest subject: the heads stay in frame.
	const height = Math.max(...valid.map((box) => box.max.y - box.min.y));
	const span = Math.max(0.2, height * SHOT_SPAN[options.shot]);
	const top = union.max.y;
	const bottom = top - span;
	const forward = new THREE.Vector3(options.direction.x, 0, options.direction.z);
	if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
	forward.normalize();
	const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
	// Width as seen by the camera: the union's corners projected on the camera's right axis.
	let minR = Infinity, maxR = -Infinity, minF = Infinity, maxF = -Infinity;
	for (const x of [union.min.x, union.max.x]) for (const z of [union.min.z, union.max.z]) {
		const r = x * right.x + z * right.z;
		const f = x * forward.x + z * forward.z;
		minR = Math.min(minR, r); maxR = Math.max(maxR, r);
		minF = Math.min(minF, f); maxF = Math.max(maxF, f);
	}
	const width = Math.max(0.2, maxR - minR);
	const margin = Math.min(0.45, Math.max(0, options.margin ?? 0.12));
	const vFov = THREE.MathUtils.degToRad(Math.min(120, Math.max(10, options.fov)));
	const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.1, options.aspect));
	const fill = 1 - 2 * margin;
	const distance = Math.max(
		options.minDistance ?? 0.5,
		(span / fill) / 2 / Math.tan(vFov / 2),
		(width / fill) / 2 / Math.tan(hFov / 2),
	);
	const center = union.getCenter(new THREE.Vector3());
	const target = new THREE.Vector3(center.x, (top + bottom) / 2, center.z);
	// Center sideways on the projected middle, not on the box center (they differ for diagonal views).
	const sideways = (minR + maxR) / 2 - (center.x * right.x + center.z * right.z);
	target.addScaledVector(right, sideways);
	// The fit is for the subjects' near face: step back by half their depth so close shots do not clip.
	const total = distance + (maxF - minF) / 2;
	const position = target.clone().addScaledVector(forward, -total);
	return { position, target, distance: total };
}

/** Frame-rate independent approach of `current` to `goal` (`sharpness` per second; 0 = jump). */
export function dampTowards(current: THREE.Vector3, goal: THREE.Vector3, sharpness: number, dt: number): THREE.Vector3 {
	if (sharpness <= 0 || !Number.isFinite(dt)) return current.copy(goal);
	return current.lerp(goal, 1 - Math.exp(-sharpness * Math.max(0, dt)));
}
