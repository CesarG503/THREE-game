import * as THREE from "three";

/**
 * Stop of a relative sequence: where the object goes, measured from its place and in its own directions (metres).
 * Once there it sends `emit` as a logic signal and stays `delay` seconds.
 */
export interface RelativeStop { x: number; y: number; z: number; delay?: number; emit?: string }

const offset = new THREE.Vector3();

/** Starts a relative sequence from wherever the object is. Its other relative sequences stop, so the last order wins. */
export function startRelativeSequence(object: any, sequence: any): void {
	for (const other of object.userData.logicProperties.sequences) if (other.relative) other.active = false;
	sequence.active = true;
	sequence.currentState = null;
}

/**
 * Movement of sequences marked `relative: true`: lifts and sliding doors that keep working when their prefab is placed,
 * copied, moved or turned. The current offset travels in `logicProperties.motionOffset`, so a saved map resumes correctly.
 */
export function stepRelativeSequence(object: any, sequence: any, dt: number, emitSignal: (id: string) => void): void {
	const body = object.userData.rigidBody, properties = object.userData.logicProperties;
	if (!body) return;
	const now = properties.motionOffset ?? { x: 0, y: 0, z: 0 };
	const state = (sequence.currentState ??= { stop: 0, time: 0, arrived: false, from: { ...now }, wait: sequence.startDelay ?? 0 });
	const stop: RelativeStop | undefined = sequence.waypoints[state.stop];
	if (!stop) { sequence.active = false; return; }

	state.time += dt;
	if (state.wait > 0) {
		if (state.time < state.wait) return;
		state.time -= state.wait; state.wait = 0;
	}
	if (!state.arrived) {
		const { from } = state, length = Math.hypot(stop.x - from.x, stop.y - from.y, stop.z - from.z);
		const t = length < 1e-3 ? 1 : Math.min(1, (state.time * (sequence.speed || 2)) / length), eased = t * t * (3 - 2 * t);
		const next = { x: from.x + (stop.x - from.x) * eased, y: from.y + (stop.y - from.y) * eased, z: from.z + (stop.z - from.z) * eased };
		object.position.add(offset.set(next.x - now.x, next.y - now.y, next.z - now.z).applyQuaternion(object.quaternion));
		body.setNextKinematicTranslation(object.position);
		body.setNextKinematicRotation(object.quaternion);
		properties.motionOffset = next;
		if (t < 1) return;
		state.arrived = true; state.time = 0;
		if (stop.emit) emitSignal(stop.emit);
		return;
	}
	if (state.time < (stop.delay ?? 0)) return;
	state.stop = sequence.loop ? (state.stop + 1) % sequence.waypoints.length : state.stop + 1;
	state.time = 0; state.arrived = false; state.from = { ...properties.motionOffset };
}
