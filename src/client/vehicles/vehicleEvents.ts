import * as THREE from 'three';
import { applyAnimatedObjectScale, getWaypointPosition, interpolateWaypointRotation, interpolateWaypointScale, normalizeMovementWaypoint } from '../utils/MovementWaypointUtils';
import { VEHICLE_EVENTS, type VehicleDefinition, type VehicleEvent, type VehicleSignal } from '../../../server/shared/vehicleContract';
import { vehicleDefinition } from './vehicleDefinition';
import { engineOn } from './vehicleOperation';
import { isMotorbikeBroken } from './VehicleDurability';

/** What only the player at this keyboard knows of a vehicle. */
export interface LocalState { lights: boolean; turbo: boolean; doors: number }
interface Seen extends LocalState { engine: boolean; damaged: boolean; empty: boolean; broken: boolean }

/**
 * Tells the logic of the map what happened to a vehicle, once for each change.
 * A vehicle that names no signal is never looked at.
 */
export class VehicleEvents {
	muted = false;
	private seen = new WeakMap<THREE.Object3D, Seen>();
	constructor(private emit: (signal: string) => void, private local: (vehicle: THREE.Object3D) => LocalState) {}

	private read(vehicle: THREE.Object3D): Seen {
		const props = vehicle.userData.logicProperties ?? {};
		return { ...this.local(vehicle), engine: engineOn(vehicle), damaged: !!props.durabilityEnabled && props.durability < props.maxDurability, empty: props.consumableUse <= 0, broken: isMotorbikeBroken(props) };
	}
	/** Takes it as it is now without telling: somebody else did it, and tells it from their side. */
	sync(vehicle: THREE.Object3D) { if (vehicleDefinition(vehicle)?.events) this.seen.set(vehicle, this.read(vehicle)); }
	/** Before doing something to it, so that the change has something to be compared with. */
	watch(vehicle: THREE.Object3D) { if (!this.seen.has(vehicle)) this.sync(vehicle); }
	check(vehicle: THREE.Object3D) {
		if (!vehicleDefinition(vehicle)?.events) return;
		const was = this.seen.get(vehicle), now = this.read(vehicle);
		// Stored first: a signal may come back here, for instance by getting the driver off.
		this.seen.set(vehicle, now);
		if (!was) return;
		const changed: [boolean, VehicleEvent][] = [
			[now.engine && !was.engine, 'engineOn'], [!now.engine && was.engine, 'engineOff'], [now.turbo && !was.turbo, 'turbo'], [now.lights && !was.lights, 'lightsOn'], [now.doors > was.doors, 'doorOpen'],
			[now.damaged && !was.damaged, 'damaged'], [!now.damaged && was.damaged, 'repaired'], [now.broken && !was.broken, 'destroyed'], [now.empty && !was.empty, 'empty']];
		for (const [happened, event] of changed) if (happened) this.fire(vehicle, event);
	}
	/** Something that is a moment and not a state: getting on, getting off. */
	fire(vehicle: THREE.Object3D, event: VehicleEvent) {
		const signal = vehicleDefinition(vehicle)?.events?.[event];
		if (signal && !this.muted) this.emit(signal);
	}
}

/** Restore only movement, without replaying the signal's other effects. */
export function restoreVehicleMotion(game: any, signal: string, elapsed: number) {
	if (!Number.isFinite(elapsed) || elapsed < 0) return;
	game.sceneManager?.scene?.traverse((object: any) => {
		if (game.roomDay?.manages(object.userData.uuid)) return;
		for (const seq of object.userData.logicProperties?.sequences ?? []) {
			const ids = Array.isArray(seq.triggerSignals) ? seq.triggerSignals.map((s: any) => typeof s === 'string' ? s : s?.id ?? s?.name) : [seq.triggerSignal];
			if (seq.relative || seq.triggerType !== 'signal' || !ids.includes(signal) || !Array.isArray(seq.waypoints) || !seq.waypoints.length) continue;
			const points = seq.waypoints; points.forEach((p: any) => normalizeMovementWaypoint(p, object));
			seq.active = true;
			const state = seq.currentState = { wpIndex: 0, moveAlpha: 0, waiting: false, waitTimer: 0, segmentStart: object.position.clone(), waitingCompleted: false };
			let left = elapsed, index = 0, alpha = 0;
			const after = (i: number) => points[(i + 1) % points.length], legs = seq.loop ? points.length : points.length - 1;
			// A loop is taken up in the lap it is in, unless it stops somewhere to wait for a signal.
			if (seq.loop && !points.some((p: any) => p.type === 'wait_signal')) {
				const lap = points.reduce((sum: number, a: any, i: number) => { const p = getWaypointPosition(a, object), q = getWaypointPosition(after(i), object), d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); return sum + Math.max(0, Number(a.delay) || 0) + (after(i).teleport || d < .05 ? 0 : d / (seq.speed || 2)); }, 0);
				if (lap > 0.05) left %= lap; else continue;
			}
			for (; index < legs; index++) {
				const a = points[index], b = after(index), delay = Math.max(0, Number(a.delay) || 0);
				if (a.type === 'wait_signal') break;
				if (left < delay) { state.waiting = true; state.waitTimer = left; break; }
				left -= delay;
				const from = getWaypointPosition(a, object), to = getWaypointPosition(b, object);
				const distance = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
				const duration = b.teleport || distance < .05 ? 0 : distance / (seq.speed || 2);
				if (duration > left) { alpha = left / duration; state.waitingCompleted = true; break; }
				left -= duration;
			}
			if (index >= points.length) index = 0;
			const from = points[index], to = seq.loop ? after(index) : points[Math.min(index + 1, points.length - 1)];
			const p = getWaypointPosition(from, object), q = getWaypointPosition(to, object);
			const position = { x: THREE.MathUtils.lerp(p.x, q.x, alpha), y: THREE.MathUtils.lerp(p.y, q.y, alpha), z: THREE.MathUtils.lerp(p.z, q.z, alpha) };
			const rotation = interpolateWaypointRotation(from, to, alpha, object);
			object.position.set(position.x, position.y, position.z); object.rotation.set(rotation.x, rotation.y, rotation.z);
			applyAnimatedObjectScale(object, interpolateWaypointScale(from, to, alpha, object));
			game.setObjectBodyType?.(object, 'kinematic');
			object.userData.rigidBody?.setNextKinematicTranslation(position);
			object.userData.rigidBody?.setNextKinematicRotation(object.quaternion);
			state.wpIndex = index; state.moveAlpha = alpha; state.segmentStart = new THREE.Vector3(p.x, p.y, p.z);
		}
	});
}

export const EVENT_NAMES: Record<VehicleEvent, string> = {
	mount: "Al subir", dismount: "Al bajar", seat: "Al cambiar de asiento", engineOn: "Al encender el motor", engineOff: "Al apagarse el motor", turbo: "Al usar el turbo", lightsOn: "Al prender las luces",
	doorOpen: "Al abrir una puerta", damaged: "Al dañarse", repaired: "Al quedar como nuevo", destroyed: "Al romperse", empty: "Al quedarse sin combustible", recovered: "Al enderezarlo o devolverlo a la pista",
};

/** The moments this vehicle can actually have. */
export function possibleEvents({ seats, controller, doors, operation, lights, look }: VehicleDefinition, logic: Record<string, any>): VehicleEvent[] {
	const lit: VehicleSignal[] = ["head", "tail", "nav"], signals = look.kind === 'parts' ? look.parts.map((p) => p.signal) : look.kind === 'glb' ? Object.values(look.signals ?? {}) : [];
	const no: Partial<Record<VehicleEvent, boolean>> = {
		seat: controller !== 'motorbike' && seats.length < 2,
		turbo: !logic.turbo,
		lightsOn: ![...signals, ...(lights ?? []).map((l) => l.signal)].some((s) => !!s && lit.includes(s)),
		doorOpen: !doors?.length || operation?.doors !== 'manual',
		damaged: !logic.durabilityEnabled, repaired: !logic.durabilityEnabled, destroyed: !logic.durabilityEnabled,
		empty: Number(logic.fuelConsumption ?? 1) <= 0,
	};
	return VEHICLE_EVENTS.filter((event) => !no[event]);
}
