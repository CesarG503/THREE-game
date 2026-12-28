import * as THREE from "three";

/** Room around two vehicles in which they count as touching, in metres. */
const REACH = 1.5;
/** Faster than this it is passing by, in m/s. */
const PASSING = 1;
/** How long it stays out of the way once it stopped being so, in milliseconds. */
const HOLD = 700;
/** Nothing drives this fast: it was put somewhere else, in m/s. */
const JUMP = 200;
type Seen = { at: THREE.Vector3; time: number; until: number; moving: boolean };

/**
 * Which vehicles the camera of a driver looks through: the one that is being hit or grazed and the ones that go past.
 * A vehicle parked away from the driver, or next to one that has not moved yet, is part of the scenery and blocks the
 * view like a wall does.
 */
export class VehiclesInTheWay {
	private seen = new WeakMap<THREE.Object3D, Seen>();
	constructor(private now: () => number = () => performance.now()) {}
	passes(own: THREE.Object3D, other: THREE.Object3D): boolean {
		const time = this.now(), me = this.look(own, time), it = this.look(other, time);
		const close = own.position.distanceTo(other.position) < half(own) + half(other) + REACH;
		// Once it has been let through it stays so while they touch: stopping against it must not throw the camera forward.
		if (it.moving || (close && (me.moving || time < it.until))) it.until = time + HOLD;
		return time < it.until;
	}
	/** Asked many times in the same picture: the speed is only worth measuring over some time. */
	private look(vehicle: THREE.Object3D, time: number): Seen {
		let seen = this.seen.get(vehicle); if (!seen) this.seen.set(vehicle, seen = { at: vehicle.position.clone(), time, until: 0, moving: false });
		const elapsed = time - seen.time;
		if (elapsed > 90) { const speed = seen.at.distanceTo(vehicle.position) / elapsed * 1000; seen.moving = elapsed < 1500 && speed > PASSING && speed < JUMP; seen.at.copy(vehicle.position); seen.time = time; }
		return seen;
	}
}
const half = (vehicle: THREE.Object3D) => { const { x = 1, z = 2 } = vehicle.userData.originalScale ?? {}; return Math.hypot(x, z) / 2; };
