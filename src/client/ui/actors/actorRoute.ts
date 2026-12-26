import * as THREE from "three";
import { MAIN_ROUTINE_ID, ownPointAt, type ActorDefinition, type ActorRoutine } from "../../../../server/shared/actorContract";
import { checkWalk, type WalkCheck } from "../../actors/actorPath";
import { objectPlaces, toWorld } from "./actorPlaces";
import { liftLandings } from "../../utils/Lifts";

export interface RouteLeg {
	id: string;
	from: THREE.Vector3;
	to: THREE.Vector3;
	/** Point this leg arrives at. */
	pointId: string;
	/** Inserting a point here puts it at this index; null for the way back to the start and inside a place. */
	insertAt: number | null;
	closing: boolean;
	label: string;
}

/** Where a point sits on the map, or null when its place no longer exists. */
export function pointSpot(point: ActorRoutine["points"][number], findObject: (uuid: string) => THREE.Object3D | null) {
	if (point.kind === "world") return point.pos ? { at: new THREE.Vector3(point.pos.x, point.pos.y, point.pos.z), object: null, place: null } : null;
	const object = findObject(point.objectId ?? ""), place = object && objectPlaces(object).find((item) => item.id === point.placeId);
	return object && place ? { at: toWorld(object, place.approach), object, place } : null;
}

/** Where the character stands once it is done at a point: on another floor if it took a lift there. */
export function pointExit(point: ActorRoutine["points"][number], findObject: (uuid: string) => THREE.Object3D | null): THREE.Vector3 | null {
	const ride = [...point.actions].reverse().find((action) => action.type === "ride"), landing = ride?.type === "ride" ? liftLandings(findObject(ride.objectId))[ride.stop]?.landing : null;
	return landing ?? pointSpot(point, findObject)?.at ?? null;
}

/** The straight walks of a routine, in order: from home to the first point, between points, into places and back. */
export function routeLegs(routine: ActorRoutine, home: THREE.Vector3, findObject: (uuid: string) => THREE.Object3D | null): RouteLeg[] {
	const legs: RouteLeg[] = [];
	const spots = routine.points.map((point, index) => ({ point, index, spot: pointSpot(point, findObject) })).filter((item) => item.spot);
	let previous: { at: THREE.Vector3; name: string } | null = routine.id === MAIN_ROUTINE_ID ? { at: home, name: "inicio" } : null;
	for (const { point, index, spot } of spots) {
		// A corner is on the way to the next point of the creator, and is named after it.
		const own = ownPointAt(routine, index)!, name = String(own.number), { at, object, place } = spot!;
		if (previous) legs.push({ id: `to:${point.id}`, from: previous.at, to: at, pointId: own.point.id, insertAt: index, closing: false, label: `${previous.name} → ${name}` });
		if (object && place && point.stop) legs.push({ id: `use:${point.id}`, from: at, to: toWorld(object, place.use), pointId: point.id, insertAt: null, closing: false, label: `la llegada a «${place.name}»` });
		previous = { at: pointExit(point, findObject) ?? at, name: point.auto ? previous?.name ?? name : name };
	}
	const first = spots.find((item) => !item.point.auto);
	if (routine.mode === "loop" && first && spots.some((item) => !item.point.auto && item !== first)) {
		legs.push({ id: "closing", from: previous!.at, to: first.spot!.at, pointId: first.point.id, insertAt: null, closing: true, label: `${previous!.name} → ${ownPointAt(routine, first.index)!.number}` });
	}
	return legs;
}

/** Remembers each leg's result and rechecks one at a time, so moving a wall shows up without a hitch. */
export class RouteChecker {
	private results = new Map<string, { key: string; check: WalkCheck }>();
	private next = 0;
	constructor(private world: any) {}
	private key(leg: RouteLeg, actor: ActorDefinition) { return [leg.from, leg.to].map((p) => p.toArray().map((n) => n.toFixed(3)).join()).join("|") + actor.scale; }
	get(leg: RouteLeg, actor: ActorDefinition): WalkCheck {
		const key = this.key(leg, actor), known = this.results.get(leg.id);
		if (known?.key === key) return known.check;
		const check = checkWalk(this.world, leg.from, leg.to, actor.scale);
		this.results.set(leg.id, { key, check });
		return check;
	}
	/** True when the world changed the answer. */
	recheckNext(legs: RouteLeg[], actor: ActorDefinition): boolean {
		const leg = legs[this.next++ % Math.max(1, legs.length)];
		if (!leg) return false;
		const before = this.results.get(leg.id)?.check;
		this.results.delete(leg.id);
		const after = this.get(leg, actor);
		return !!before && (before.ok !== after.ok || before.reason !== after.reason);
	}
	clear() { this.results.clear(); }
}
