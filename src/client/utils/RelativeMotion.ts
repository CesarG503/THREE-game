import * as THREE from "three";

/**
 * Stop of a relative sequence: where the object goes, measured from its place and in its own directions (metres),
 * and how far it has turned about its hinge (degrees). Once there it sends `emit` as a logic signal and stays `delay` seconds.
 */
export interface RelativeStop { x: number; y: number; z: number; turn?: number; delay?: number; emit?: string }
interface Offset { x: number; y: number; z: number; turn?: number }
/** Vertical axis a piece turns about, from its centre and in its own directions. */
export interface Hinge { x: number; z: number }

const UP = new THREE.Vector3(0, 1, 0);
const swing = new THREE.Quaternion(), arm = new THREE.Vector3(), turned = new THREE.Vector3(), shift = new THREE.Vector3();

/** Puts the object `sign` (1 = there, -1 = back) times an offset away from where it is. */
function displace(position: THREE.Vector3, quaternion: THREE.Quaternion, hinge: Hinge | undefined, at: Offset, sign: 1 | -1) {
	swing.setFromAxisAngle(UP, THREE.MathUtils.degToRad(at.turn ?? 0));
	arm.set(hinge?.x ?? 0, 0, hinge?.z ?? 0); turned.copy(arm).applyQuaternion(swing);
	shift.set(at.x, at.y, at.z).add(arm).sub(turned);
	if (sign < 0 && at.turn) quaternion.multiply(swing.clone().invert());
	position.addScaledVector(shift.applyQuaternion(quaternion), sign);
	if (sign > 0 && at.turn) quaternion.multiply(swing);
}

/** Where a piece is when none of its movements has carried it away. */
export function restPose(object: any): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
	const position = object.position.clone(), quaternion = object.quaternion.clone(), { motionOffset, hinge } = object.userData.logicProperties ?? {};
	if (motionOffset) displace(position, quaternion, hinge, motionOffset, -1);
	return { position, quaternion };
}

/** What the creator made, and not where a lift or a door happens to be now: for saving and copying. */
export function authoredState(object: any): { pos: { x: number; y: number; z: number }; rot: { x: number; y: number; z: number }; logicProperties: any } {
	const { logicProperties } = object.userData;
	if (!logicProperties?.sequences?.some((sequence: any) => sequence?.relative)) {
		const { position: p, rotation: r } = object;
		return { pos: { x: p.x, y: p.y, z: p.z }, rot: { x: r.x, y: r.y, z: r.z }, logicProperties };
	}
	const { position, quaternion } = restPose(object);
	const turn = logicProperties?.motionOffset?.turn ? new THREE.Euler().setFromQuaternion(quaternion, object.rotation.order) : object.rotation;
	const data = { pos: { x: position.x, y: position.y, z: position.z }, rot: { x: turn.x, y: turn.y, z: turn.z } };
	const { motionOffset: _moved, ...rest } = logicProperties;
	return { ...data, logicProperties: { ...rest, sequences: rest.sequences.map((sequence: any) => {
		if (!sequence?.relative) return sequence;
		const { currentState: _state, ...own } = sequence;
		return own.triggerType === "signal" ? { ...own, active: false } : own;
	}) } };
}

/** Starts a relative sequence from wherever the object is. Its other relative sequences stop, so the last order wins. */
export function startRelativeSequence(object: any, sequence: any): void {
	for (const other of object.userData.logicProperties.sequences) if (other.relative) other.active = false;
	sequence.active = true;
	sequence.currentState = null;
}

/**
 * Movement of sequences marked `relative: true`: lifts and doors that keep working when their prefab is placed,
 * copied, moved or turned. A `held` one stays at its stop until it is let go.
 * The current offset is kept in `logicProperties.motionOffset`; `authoredState` leaves it out of what is saved.
 */
export function stepRelativeSequence(object: any, sequence: any, dt: number, emitSignal: (id: string) => void, held = false): void {
	const body = object.userData.rigidBody, properties = object.userData.logicProperties;
	if (!body) return;
	const now: Offset = properties.motionOffset ?? { x: 0, y: 0, z: 0 };
	const state = (sequence.currentState ??= { stop: 0, time: 0, arrived: false, from: { ...now }, wait: sequence.startDelay ?? 0 });
	const stop: RelativeStop | undefined = sequence.waypoints[state.stop];
	if (!stop) { sequence.active = false; return; }

	state.time += dt;
	if (state.wait > 0) {
		if (state.time < state.wait) return;
		state.time -= state.wait; state.wait = 0;
	}
	if (!state.arrived) {
		const { from } = state, { hinge } = properties, a = from.turn ?? 0, b = stop.turn ?? 0;
		const length = Math.max(Math.hypot(stop.x - from.x, stop.y - from.y, stop.z - from.z), Math.abs(THREE.MathUtils.degToRad(b - a)));
		const t = length < 1e-3 ? 1 : Math.min(1, (state.time * (sequence.speed || 2)) / length), eased = t * t * (3 - 2 * t);
		const next: Offset = { x: from.x + (stop.x - from.x) * eased, y: from.y + (stop.y - from.y) * eased, z: from.z + (stop.z - from.z) * eased };
		if (a || b) next.turn = a + (b - a) * eased;
		const rest = restPose(object);
		displace(rest.position, rest.quaternion, hinge, next, 1);
		object.position.copy(rest.position); object.quaternion.copy(rest.quaternion).normalize();
		body.setNextKinematicTranslation(object.position);
		body.setNextKinematicRotation(object.quaternion);
		properties.motionOffset = next;
		if (t < 1) return;
		state.arrived = true; state.time = 0;
		if (stop.emit) emitSignal(stop.emit);
		return;
	}
	if (state.time < (stop.delay ?? 0) || held) return;
	state.stop = sequence.loop ? (state.stop + 1) % sequence.waypoints.length : state.stop + 1;
	state.time = 0; state.arrived = false; state.from = { ...properties.motionOffset };
}
