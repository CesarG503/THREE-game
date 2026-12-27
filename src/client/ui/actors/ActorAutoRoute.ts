import * as THREE from "three";
import { ACTOR_LIMITS, MAIN_ROUTINE_ID, ownPoints, type ActorDefinition, type ActorRoutePoint, type ActorRoutine } from "../../../../server/shared/actorContract";
import { WalkPlanner, type WalkPlan } from "../../actors/actorNavigation";
import { pickStandable } from "../../actors/actorPath";
import { addAction, addPoint, setAutoCorners, updateRoutine } from "./actorRouteEdit";

type Place = { objectId: string; placeId: string };
export type AutoRouteStatus = { text: string; tone: "busy" | "error" } | null;
/** Between two points of the creator. `after` is null for the way from where the character starts. */
interface Stretch { after: string | null; to: string; from: THREE.Vector3; at: THREE.Vector3; name: string }
/** Yields when its share of the frame is over. */
type Work<T> = Generator<void, T>;

export interface AutoRouteHost {
	world: any;
	/** New stretches are worked out; otherwise they are straight. */
	automatic(): boolean;
	definition(): ActorDefinition;
	routine(): ActorRoutine;
	home(): THREE.Vector3;
	spot(point: ActorRoutePoint): THREE.Vector3 | null;
	/** Where it leaves a point from, if not the same spot. */
	exit?(point: ActorRoutePoint): THREE.Vector3 | null;
	edit(label: string, next: ActorDefinition): void;
	/** Adds to the undo step that has just been recorded, and does nothing if there is another one after it. */
	extendLastEdit(): (next: ActorDefinition) => void;
	status(status: AutoRouteStatus): void;
	preview(at: THREE.Vector3 | null, plan: WalkPlan | null): void;
	now(): number;
	planner?(from: THREE.Vector3, to: THREE.Vector3, scale: number): { run(ms: number): WalkPlan | null };
}

/** While someone waits for the answer, and while it is only a hint under the pointer. */
const FRAME_MS = 12;
const HINT_MS = 6;
/** Once it says it is working, finishing soon matters more than a perfectly smooth view. */
const LONG_MS = 25;
/** A drag waits this long for its corners, so most of the time they are there when the button is released. */
const RELEASE_MS = 40;
const SAY_BUSY_MS = 100;
const REST_MS = 120;
const SAME_SPOT = 0.3;
const FULL = `Una ruta puede tener hasta ${ACTOR_LIMITS.points} puntos, contando los tramos automáticos`;
const STROLL_SPOTS = 5;

interface Destination { at: THREE.Vector3; place?: Place; auto: boolean; plan: WalkPlan | null; added?: (pointId: string) => void }
/** Works out the corners of a route a little on every frame and hands them over as one edit. */
export class ActorAutoRoute {
	private queue: Destination[] = [];
	private task: { work: Work<string | void>; started: number } | null = null;
	/** The route all this is about. Any change made by someone else makes it worthless. */
	private key = "";
	private until = 0;
	private hovered: { at: THREE.Vector3; since: number; key: string; work: Work<WalkPlan> | null; plan: WalkPlan | null } | null = null;

	constructor(private host: AutoRouteHost) {}
	get busy() { return !!this.task || this.queue.length > 0; }
	cancel() { this.queue = []; this.task = null; this.cancelPreview(); this.host.status(null); }

	// ---- orders ----
	enqueue(at: THREE.Vector3, place?: Place, auto = this.host.automatic(), added?: (pointId: string) => void) {
		if (!this.busy) this.key = this.signature();
		const known = auto && !this.busy && this.hovered?.key === this.key && this.hovered.at.distanceTo(at) <= SAME_SPOT ? this.hovered.plan : null;
		this.queue.push({ at: known ? this.hovered!.at : at.clone(), place, auto, plan: known, added });
		this.cancelPreview(); this.host.status(null);
		this.advance(FRAME_MS);
	}
	strollAround(at: THREE.Vector3) { this.start(this.stroll(at.clone())); }
	/** Every stretch again, or only the ones that touch a point. */
	reroute(pointId?: string) {
		const { host } = this, all = this.stretches(host.definition());
		this.start(this.replan(host.definition(), pointId ? all.filter((stretch) => stretch.to === pointId || stretch.after === pointId) : all, (next) => host.edit("Recalcular recorrido", next)));
	}
	loop() {
		const { host } = this, next = updateRoutine(host.definition(), host.routine().id, { mode: "loop" });
		this.start(this.replan(next, host.automatic() ? this.stretches(next).slice(-1) : [], (result) => host.edit("Cambiar repetición", result)));
	}
	/** After something moved: the stretches that touch those points, as part of the same undo step. Null is where it starts. */
	repair(points: (string | null)[]) {
		const { host } = this, definition = host.definition();
		this.start(this.replan(definition, this.stretches(definition).filter((stretch) => points.includes(stretch.after) || points.includes(stretch.to)), host.extendLastEdit()), RELEASE_MS);
	}

	// ---- the way under the pointer ----
	hover(at: THREE.Vector3 | null) {
		if (!at || this.busy || !this.host.automatic()) { this.cancelPreview(); return; }
		if (this.hovered && this.hovered.at.distanceTo(at) <= SAME_SPOT) return;
		this.cancelPreview();
		this.hovered = { at: at.clone(), since: this.host.now(), key: this.signature(), work: null, plan: null };
	}
	cancelPreview() { if (!this.hovered) return; this.hovered = null; this.host.preview(null, null); }

	/** Once per frame. */
	update() {
		if (this.busy) { this.advance(FRAME_MS); return; }
		const { hovered, host } = this;
		if (!hovered || hovered.plan || host.now() - hovered.since < REST_MS) return;
		if (hovered.key !== this.signature()) { this.cancelPreview(); return; }
		const start = this.lastStop();
		if (!start) return;
		hovered.work ??= this.way(start.from, hovered.at);
		this.until = host.now() + HINT_MS;
		const step = hovered.work.next();
		if (step.done) { hovered.plan = step.value; host.preview(hovered.at, step.value); }
	}
	private start(work: Work<string | void>, ms = FRAME_MS) {
		this.cancel();
		this.key = this.signature();
		this.task = { work, started: this.host.now() };
		this.advance(ms);
	}
	private advance(ms: number) {
		if (this.key !== this.signature()) { this.cancel(); return; }
		if (!this.task) { const item = this.queue.shift(); if (!item) return; this.task = { work: this.destination(item), started: this.host.now() }; }
		const { task, host } = this;
		this.until = host.now() + (host.now() - task.started >= SAY_BUSY_MS ? LONG_MS : ms);
		const step = task.work.next();
		if (!step.done) { if (host.now() - task.started >= SAY_BUSY_MS) host.status({ text: "Calculando el camino…", tone: "busy" }); return; }
		// An edit that changes the selection has already put an end to this.
		if (this.task !== task) return;
		this.task = null; this.key = this.signature();
		host.status(step.value ? { text: step.value, tone: "error" } : null);
	}
	private signature() { return `${this.host.routine().id}|${JSON.stringify(this.host.definition())}`; }

	// ---- the work ----
	private *way(from: THREE.Vector3, to: THREE.Vector3): Work<WalkPlan> {
		const { host } = this, { scale } = host.definition(), planner = host.planner?.(from, to, scale) ?? new WalkPlanner(host.world, from, to, scale);
		for (;;) {
			const left = this.until - host.now(), plan = left > 0 ? planner.run(left) : null;
			if (plan) return plan;
			yield;
		}
	}
	/** Where the next stretch leaves from, or null if nobody walks it: another routine starts wherever the character is. */
	private lastStop(): { after: string | null; from: THREE.Vector3 } | null {
		const { host } = this, routine = host.routine(), last = ownPoints(routine).at(-1), from = last ? (host.exit ?? host.spot)(last) : routine.id === MAIN_ROUTINE_ID ? host.home() : null;
		return from ? { after: last?.id ?? null, from: from.clone() } : null;
	}
	private routineOf(definition: ActorDefinition) { const { id } = this.host.routine(); return definition.routines.find((routine) => routine.id === id)!; }
	private stretches(definition: ActorDefinition): Stretch[] {
		const { host } = this, routine = this.routineOf(definition), points = ownPoints(routine), result: Stretch[] = [];
		const add = (previous: ActorRoutePoint | null, point: ActorRoutePoint, name: string) => {
			const from = previous ? (host.exit ?? host.spot)(previous) : host.home(), at = host.spot(point);
			if (from && at) result.push({ after: previous?.id ?? null, to: point.id, from: from.clone(), at: at.clone(), name });
		};
		points.forEach((point, i) => { if (i || routine.id === MAIN_ROUTINE_ID) add(points[i - 1] ?? null, point, `Hasta el punto ${i + 1}`); });
		if (routine.mode === "loop" && points.length > 1) add(points.at(-1)!, points[0]!, "Para volver al primer punto");
		return result;
	}
	private explain(stretch: Stretch, plan: WalkPlan) { return `${stretch.name}: ${plan.reason.charAt(0).toLowerCase()}${plan.reason.slice(1)}`; }

	private *destination(item: Destination): Work<string | void> {
		const { host } = this, routine = host.routine(), last = ownPoints(routine).at(-1), start = this.lastStop();
		// The corners of the way back to the first point are no longer the end of the route.
		const open = setAutoCorners(host.definition(), routine.id, last?.id ?? null, []);
		let next = addPoint(open, routine.id, item.place ?? { pos: { x: item.at.x, y: item.at.y, z: item.at.z } });
		if (next === open) return FULL;
		if (item.auto && start) {
			const plan = item.plan ?? (yield* this.way(start.from, item.at));
			if (!plan.ok) return `${plan.reason}. Abrí el paso, o tocá «Dibujar ruta» y elegí «Directo».`;
			const complete = setAutoCorners(next, routine.id, start.after, plan.via);
			if (complete === next) return FULL;
			next = complete;
		}
		let problem = "";
		const closing = item.auto && routine.mode === "loop" ? this.stretches(next).at(-1) : null;
		if (closing && closing.to === ownPoints(this.routineOf(next))[0]!.id && closing.after !== null) {
			const plan = yield* this.way(closing.from, closing.at);
			if (plan.ok) next = setAutoCorners(next, routine.id, closing.after, plan.via); else problem = this.explain(closing, plan);
		}
		host.edit("Agregar destino", next);
		item.added?.(ownPoints(this.routineOf(next)).at(-1)!.id);
		return problem;
	}
	private *replan(definition: ActorDefinition, stretches: Stretch[], commit: (next: ActorDefinition) => void): Work<string | void> {
		const { id } = this.host.routine(), problems: string[] = [];
		let next = definition;
		// First all of them, so the ones that end up shorter leave room for the others.
		for (const stretch of stretches) next = setAutoCorners(next, id, stretch.after, []);
		for (const stretch of stretches) {
			const plan = yield* this.way(stretch.from, stretch.at);
			if (!plan.ok) { problems.push(this.explain(stretch, plan)); continue; }
			const complete = setAutoCorners(next, id, stretch.after, plan.via);
			if (complete === next) { problems.push(FULL); break; }
			next = complete;
		}
		commit(next);
		return problems.join(". ");
	}
	/** Five spots around a place, one on each side, as irregular as someone who has nowhere to go. */
	private *stroll(center: THREE.Vector3): Work<string | void> {
		const { host } = this, { id } = host.routine(), { scale } = host.definition();
		const noise = (n: number) => { const v = Math.sin(center.x * 12.9898 + center.z * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v); };
		let start = this.lastStop(), next = setAutoCorners(host.definition(), id, start?.after ?? null, []), found = 0;
		for (let side = 0; side < STROLL_SPOTS; side++) {
			const angle = ((side + 0.2 + noise(side) * 0.6) / STROLL_SPOTS) * Math.PI * 2, reach = 5 + noise(side + 10) * 4;
			for (const share of [1, 0.7, 0.45]) {
				const radius = Math.max(2, reach * share), above = new THREE.Vector3(center.x + Math.cos(angle) * radius, center.y + 1.5, center.z + Math.sin(angle) * radius);
				const spot = pickStandable(host.world, new THREE.Ray(above, new THREE.Vector3(0, -1, 0)), scale).point;
				if (!spot || Math.abs(spot.y - center.y) > 1) continue;
				const plan: WalkPlan | null = start ? yield* this.way(start.from, spot) : null;
				if (plan && !plan.ok) continue;
				const longer = addPoint(next, id, { pos: { x: spot.x, y: spot.y, z: spot.z } });
				const complete = plan ? setAutoCorners(longer, id, start!.after, plan.via) : longer;
				if (longer === next || complete === longer && plan) return FULL;
				next = complete;
				const { id: added } = ownPoints(this.routineOf(next)).at(-1)!;
				if (found === 1 || found === 3) next = addAction(next, id, added, "wait");
				start = { after: added, from: spot.clone() }; found++;
				break;
			}
		}
		if (found < 3) return "Acá no hay lugar para pasear";
		next = updateRoutine(next, id, { mode: "loop" });
		const closing = this.stretches(next).at(-1)!, back = yield* this.way(closing.from, closing.at);
		if (back.ok) next = setAutoCorners(next, id, closing.after, back.via);
		host.edit("Crear paseo", next);
		return back.ok ? "" : this.explain(closing, back);
	}
}
