import * as THREE from "three";
import { restPose } from "./RelativeMotion";

/** One floor of a lift: its height from the cabin at rest and the pieces that call it, send it there and close it. */
export interface LiftStop { y: number; call: string; go: string; door: string }
/** `logicProperties.lift` of the cabin floor. `front` is how far in front of its centre people wait. */
export interface LiftSettings { front: number; stops: LiftStop[] }

export const liftOf = (object: any): LiftSettings | null => { const lift = object?.userData?.logicProperties?.lift; return Array.isArray(lift?.stops) && lift.stops.length > 1 ? lift : null; };

export interface LiftLanding { stop: LiftStop; landing: THREE.Vector3; inside: THREE.Vector3 }
export function liftLandings(object: any): LiftLanding[] {
	const lift = liftOf(object);
	if (!lift) return [];
	const { position, quaternion } = restPose(object), half = (object.userData.originalScale?.y ?? 0.1) / 2, at = (y: number, z: number) => new THREE.Vector3(0, y + half, z).applyQuaternion(quaternion).add(position);
	return lift.stops.map((stop) => ({ stop, landing: at(stop.y, lift.front), inside: at(stop.y, 0) }));
}
export const nearestLanding = (landings: LiftLanding[], y: number): number => landings.reduce((best, item, i) => (Math.abs(item.landing.y - y) < Math.abs(landings[best]!.landing.y - y) ? i : best), 0);

export type RideStep = "call" | "board" | "travel" | "leave";
export interface Ride { key: string; from: number; step: RideStep; time: number; asked: number; still: number; height: number }

interface Rider {
	position: THREE.Vector3;
	walk(target: THREE.Vector3): boolean;
	/** Stands on the moving floor. */
	hold(at: THREE.Vector3): void;
	/** Presses a button. */
	press(id: string): void;
}
/** Leaves wide enough apart to go through. */
const OPEN = 0.6;
const GIVE_UP = 90;

/** One frame of taking a lift as anyone would: call it, wait for the doors, get in, press the floor and walk out. */
export function rideLift(ride: Ride, cabin: any, find: (id: string) => any, to: number, rider: Rider, dt: number): "going" | "done" | "failed" {
	const landings = liftLandings(cabin), here = landings[ride.from], there = landings[to];
	if (!here || !there) return "failed";
	if (ride.from === to) return "done";
	const height = cabin.userData.logicProperties.motionOffset?.y ?? 0;
	ride.still = Math.abs(height - ride.height) < 1e-4 ? ride.still + dt : 0;
	ride.height = height; ride.time += dt; ride.asked -= dt;
	const open = (i: number) => Math.abs(height - landings[i]!.stop.y) < 0.02 && Math.abs(find(landings[i]!.stop.door)?.userData.logicProperties.motionOffset?.x ?? 0) > OPEN;
	// Somebody else may have sent it away: it insists once the lift is quiet.
	const ask = (id: string) => { if (ride.asked <= 0 && ride.still > 1.5) { rider.press(id); ride.asked = 4; } };
	switch (ride.step) {
		case "call":
			if (ride.time > GIVE_UP) return "failed";
			if (!rider.walk(here.landing)) return "going";
			if (open(ride.from)) ride.step = "board"; else ask(here.stop.call);
			return "going";
		case "board":
			if (rider.walk(here.inside)) { ride.step = "travel"; ride.asked = 0; ride.still = 2; }
			else if (!open(ride.from) && rider.position.distanceTo(here.landing) < rider.position.distanceTo(here.inside)) ride.step = "call";
			return "going";
		case "travel":
			rider.hold(here.inside.clone().setY(here.inside.y + height - here.stop.y));
			if (open(to)) ride.step = "leave"; else ask(there.stop.go);
			return "going";
		case "leave":
			if (rider.walk(there.landing)) return "done";
			// The doors closed before it was out: once more, the same button opens them.
			if (!open(to)) ask(there.stop.go);
			return "going";
	}
}
