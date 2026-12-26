import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { ActorVec3 } from "../../../server/shared/actorContract";
import { ACTOR_STEP } from "./ActorBody";
import { checkWalk } from "./actorPath";
import { ACTOR_GROUPS } from "../utils/Doors";

export interface WalkPlan {
	ok: boolean;
	reason: string;
	/** Corners between the start and the end, both excluded. */
	via: THREE.Vector3[];
	/** What the body walks, for drawing. */
	path: THREE.Vector3[];
	length: number;
}
/** A spot of the grid on one floor. The same column has another one on every storey. */
interface Cell { ix: number; iz: number; x: number; y: number; z: number; free: boolean; tight: boolean; cost: number; walked: number; parent: Cell | null; done: boolean; fromEnd: boolean }

const GROUPS = ACTOR_GROUPS;
const SOLID = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const MIN_NORMAL_Y = Math.cos((46 * Math.PI) / 180);
const NEIGHBOURS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
const MAX_CELLS = 60000;
/** Walking close to things is possible, but the middle of a door or a corridor looks better. */
const TIGHT = 1.6;
/** What each metre up or down costs: anyone would rather walk around a chair or a low table than over it. */
const CLIMB = 2.5;
/** A step this tall (for scale 1) is a block and not a stair: the side of a staircase, a plinth. The body can, but may trip when it runs. */
const TALL_STEP = 0.36;
const TALL_PRICE = 3;
const NO_WAY = "No hay un camino hasta ahí";
const NO_STAIRS = "No encontré una escalera para llegar a esa altura";
const NO_ROOM = "Ahí no puede pararse";

/** Smallest estimate first; equal ones in the order they came, so the same map always gives the same route. */
class Queue {
	private items: { cell: Cell; value: number; order: number }[] = [];
	private order = 0;
	push(cell: Cell, value: number) {
		const { items } = this, item = { cell, value, order: this.order++ };
		let i = items.length;
		items.push(item);
		while (i) {
			const parent = (i - 1) >> 1;
			if (!this.before(item, items[parent]!)) break;
			items[i] = items[parent]!; i = parent;
		}
		items[i] = item;
	}
	pop(): Cell | null {
		const { items } = this, first = items[0], last = items.pop();
		if (!first || !last) return null;
		if (items.length) {
			let i = 0;
			for (;;) {
				let child = i * 2 + 1;
				if (child >= items.length) break;
				if (child + 1 < items.length && this.before(items[child + 1]!, items[child]!)) child++;
				if (!this.before(items[child]!, last)) break;
				items[i] = items[child]!; i = child;
			}
			items[i] = last;
		}
		return first.cell;
	}
	private before(a: { value: number; order: number }, b: { value: number; order: number }) { return a.value < b.value || (a.value === b.value && a.order < b.order); }
}

/**
 * Finds how to walk from one spot to another: around walls and furniture, through openings and up the stairs.
 * It explores with the same measures the body has, keeps only the corners that matter and lets `checkWalk`,
 * which moves a real body, have the last word. It works in slices, so the editor never stops.
 */
export class WalkPlanner {
	private result: WalkPlan | null = null;
	private work: Generator<void, WalkPlan>;
	private columns = new Map<number, Cell[]>();
	private count = 0;
	private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
	private cell: number;
	private step: number;
	private ball: RAPIER.Ball;
	private body: RAPIER.Capsule;
	private roomy: RAPIER.Capsule;

	constructor(private world: RAPIER.World, private from: ActorVec3, private to: ActorVec3, private scale: number) {
		this.cell = 0.25 * scale; this.step = ACTOR_STEP * scale;
		this.ball = new RAPIER.Ball(0.15 * scale);
		const radius = 0.4 * scale, half = (1.8 * scale - this.step) / 2 - radius;
		// A little thinner than the body: a door of its own width is found wherever the grid falls, and the body slides in.
		this.body = new RAPIER.Capsule(half, radius - 0.04 * scale);
		this.roomy = new RAPIER.Capsule(half, radius + 0.25 * scale);
		this.work = this.search();
	}
	/** Works for about `ms` and returns the plan once it is finished. */
	run(ms: number): WalkPlan | null {
		const deadline = performance.now() + ms;
		while (!this.result) {
			const next = this.work.next();
			if (next.done) this.result = next.value;
			else if (performance.now() >= deadline) break;
		}
		return this.result;
	}

	// ---- the map ----
	/** Floor under a spot, from one step above `y` to one below, as the body feels it. */
	private floor(x: number, y: number, z: number): number | null {
		const radius = 0.15 * this.scale, { origin } = this.ray;
		origin.x = x; origin.y = y + this.step + radius; origin.z = z;
		const hit = this.world.castRayAndGetNormal(this.ray, this.step * 2 + radius, true, SOLID, GROUPS);
		if (hit) return hit.normal.y < MIN_NORMAL_Y && origin.y - hit.timeOfImpact > y + 0.02 ? null : origin.y - hit.timeOfImpact;
		// The foot spans the crack between two blocks that a ray falls through.
		const wide = this.world.castShape(origin, UPRIGHT, DOWN, this.ball, 0, this.step * 2, true, SOLID, GROUPS);
		return wide ? origin.y - wide.time_of_impact - radius : null;
	}
	private touches(x: number, y: number, z: number, shape: RAPIER.Capsule) {
		return !!this.world.intersectionWithShape({ x, y: y + (this.step + 1.8 * this.scale) / 2, z }, UPRIGHT, shape, SOLID, GROUPS);
	}
	private at(ix: number, iz: number, near: number, always = false): Cell | null {
		const x = this.from.x + ix * this.cell, z = this.from.z + iz * this.cell, key = (ix + 32768) * 65536 + iz + 32768;
		let column = this.columns.get(key);
		// Nobody fits between two floors that are both within one step, so the one already known is the one.
		const known = column?.find((cell) => Math.abs(cell.y - near) <= this.step);
		if (known) return known.free ? known : null;
		const y = this.floor(x, near, z);
		if (y === null) return null;
		const free = always || !this.touches(x, y, z, this.body);
		const cell: Cell = { ix, iz, x, y, z, free, tight: free && this.touches(x, y, z, this.roomy), cost: Infinity, walked: Infinity, parent: null, done: false, fromEnd: false };
		if (!column) this.columns.set(key, column = []);
		column.push(cell); this.count++;
		return free ? cell : null;
	}
	private price(length: number, climb: number, tight: boolean) { return length * (tight ? TIGHT : 1) + Math.abs(climb) * CLIMB + (Math.abs(climb) > TALL_STEP * this.scale ? TALL_PRICE : 0); }
	/** What a straight walk costs, or null if something is in the way. */
	private straight(a: ActorVec3, b: ActorVec3): number | null {
		const flat = Math.hypot(b.x - a.x, b.z - a.z), parts = Math.max(1, Math.ceil(flat / (this.cell * 0.8)));
		let y = a.y, cost = 0;
		for (let i = 1; i <= parts; i++) {
			const x = a.x + ((b.x - a.x) * i) / parts, z = a.z + ((b.z - a.z) * i) / parts, floor = this.floor(x, y, z);
			if (floor === null || this.touches(x, floor, z, this.body)) return null;
			cost += this.price(Math.hypot(flat / parts, floor - y), floor - y, this.touches(x, floor, z, this.roomy));
			y = floor;
		}
		return Math.abs(y - b.y) < this.step ? cost : null;
	}

	// ---- the way ----
	private fail(reason: string): WalkPlan { return { ok: false, reason, via: [], path: [], length: 0 }; }
	private plan(stops: ActorVec3[], walks: THREE.Vector3[][]): WalkPlan {
		const path = walks.flatMap((walk, i) => (i ? walk.slice(1) : walk));
		return { ok: true, reason: "", via: stops.slice(1, -1).map((p) => new THREE.Vector3(p.x, p.y, p.z)), path, length: path.reduce((sum, p, i) => (i ? sum + p.distanceTo(path[i - 1]!) : 0), 0) };
	}
	private *search(): Generator<void, WalkPlan> {
		const { from, to, scale } = this, floor = this.floor(to.x, to.y, to.z);
		if (floor === null || this.touches(to.x, floor, to.z, this.body)) return this.fail(NO_ROOM);
		const direct = checkWalk(this.world, from, to, scale), climbed = direct.path.reduce((sum, p, i) => (i ? sum + Math.abs(p.y - direct.path[i - 1]!.y) : 0), 0);
		const shortest = direct.ok ? this.plan([from, to], [direct.path]) : null;
		// Up and down again is something in the middle: it can be walked over, but there may be a better way.
		if (shortest && climbed - Math.abs(to.y - from.y) < 0.3 * scale) return shortest;
		const limit = shortest ? shortest.length + climbed * CLIMB : Infinity;
		yield;
		// Someone already stands at the start, even if a chair touches them.
		const start = this.at(0, 0, from.y, true);
		if (!start) return this.fail("Empieza donde no hay suelo");
		// Every metre of height will be paid at the price of climbing: without it, the stairs look like a bad idea until the whole storey is explored.
		const far = (cell: Cell) => Math.hypot(cell.x - to.x, cell.y - to.y, cell.z - to.z), guess = (cell: Cell) => far(cell) + Math.abs(cell.y - to.y) * CLIMB, longest = far(start) * 4 + 40;
		const queue = new Queue();
		let low = start.y, high = start.y, opened = 0, end: Cell | null = null, backwards: Generator<void, boolean> | null = null;
		const noWay = () => shortest ?? this.fail(to.y > high + 1.2 * scale || to.y < low - 1.2 * scale ? NO_STAIRS : NO_WAY);
		start.cost = start.walked = 0;
		queue.push(start, guess(start));
		for (let cell = queue.pop(); cell; cell = queue.pop()) {
			if (cell.done) continue;
			cell.done = true;
			if (Math.hypot(cell.x - to.x, cell.z - to.z) <= this.cell * 1.5 && Math.abs(cell.y - floor) < this.step && this.straight(cell, to) !== null) { end = cell; break; }
			low = Math.min(low, cell.y); high = Math.max(high, cell.y);
			for (const [dx, dz] of NEIGHBOURS) {
				const next = this.at(cell.ix + dx, cell.iz + dz, cell.y);
				if (!next || next.done) continue;
				const climb = next.y - cell.y, length = Math.hypot(dx * this.cell, dz * this.cell, climb), walked = cell.walked + length;
				const cost = cell.cost + this.price(length, climb, next.tight);
				if (cost >= next.cost || walked > longest || cost + guess(next) > limit) continue;
				next.cost = cost; next.walked = walked; next.parent = cell;
				queue.push(next, cost + guess(next));
			}
			if (this.count > MAX_CELLS) return noWay();
			if (++opened % 8 === 0) yield;
			// A closed room is known sooner from the inside than after visiting the whole map around it.
			if (opened === 1500) backwards = this.closedFromTheEnd(floor);
			if (backwards) { const look = backwards.next(); if (look.done) { if (look.value) return noWay(); backwards = null; } }
		}
		if (!end) return noWay();

		const cells: { x: number; y: number; z: number; cost: number }[] = [{ x: to.x, y: to.y, z: to.z, cost: end.cost + guess(end) }];
		for (let cell: Cell | null = end; cell; cell = cell.parent) cells.push(cell);
		cells.reverse();
		cells[0] = { x: from.x, y: from.y, z: from.z, cost: 0 };
		const found = yield* this.tighten(cells);
		return found.ok || !shortest ? found : shortest;
	}
	/** Fills the surroundings of the destination. True when they are closed and the search is not inside. */
	private *closedFromTheEnd(floor: number): Generator<void, boolean> {
		const ix = Math.round((this.to.x - this.from.x) / this.cell), iz = Math.round((this.to.z - this.from.z) / this.cell);
		const first = [[0, 0], ...NEIGHBOURS].map(([dx, dz]) => this.at(ix + dx!, iz + dz!, floor)).find((cell) => cell);
		if (!first) return false;
		const waiting = [first];
		first.fromEnd = true;
		for (let i = 0; i < waiting.length; i++) {
			const cell = waiting[i]!;
			if (cell.cost < Infinity || waiting.length > 6000) return false;
			for (const [dx, dz] of NEIGHBOURS) {
				const next = this.at(cell.ix + dx, cell.iz + dz, cell.y);
				if (next && !next.fromEnd) { next.fromEnd = true; waiting.push(next); }
			}
			yield;
		}
		return true;
	}
	/** From hundreds of cells to the few corners a person would mark, each stretch walked by a real body. */
	private *tighten(cells: { x: number; y: number; z: number; cost: number }[]): Generator<void, WalkPlan> {
		const reaches = (i: number, j: number) => {
			const cost = j === i + 1 ? 0 : this.straight(cells[i]!, cells[j]!);
			return cost !== null && cost <= (cells[j]!.cost - cells[i]!.cost) * 1.04 + 0.01;
		};
		const last = cells.length - 1, corners = [0];
		while (corners[corners.length - 1]! < last) {
			const here = corners[corners.length - 1]!;
			let good = here + 1, bad = last + 1;
			for (let stride = 2; bad > last && good < last; stride *= 2) {
				const ahead = Math.min(last, here + stride);
				if (reaches(here, ahead)) good = ahead; else bad = ahead;
				yield;
			}
			while (bad <= last && bad - good > 1) {
				const middle = (good + bad) >> 1;
				if (reaches(here, middle)) good = middle; else bad = middle;
				yield;
			}
			corners.push(good);
		}
		const walks: THREE.Vector3[][] = [], walk = (i: number, j: number) => checkWalk(this.world, cells[i]!, cells[j]!, this.scale);
		for (let i = 0; i + 1 < corners.length;) {
			const a = corners[i]!, b = corners[i + 1]!, check = walk(a, b);
			yield;
			if (check.ok) { walks[i++] = check.path; continue; }
			if (b - a < 3) return this.fail(NO_WAY);
			corners.splice(i + 1, 0, (a + b) >> 1);
		}
		// A corner that saves nothing, or that sits on top of another, is one thing more to look after.
		for (let i = 1; i + 1 < corners.length;) {
			const a = corners[i - 1]!, b = corners[i + 1]!, here = cells[corners[i]!]!, gap = (k: number) => Math.hypot(cells[k]!.x - here.x, cells[k]!.z - here.z);
			const check = reaches(a, b) || Math.min(gap(a), gap(b)) < 0.35 * this.scale ? walk(a, b) : null;
			yield;
			if (check?.ok) { corners.splice(i, 1); walks.splice(i - 1, 2, check.path); } else i++;
		}
		return this.plan(corners.map((i) => cells[i]!), walks);
	}
}

export function planWalk(world: RAPIER.World, from: ActorVec3, to: ActorVec3, scale: number): WalkPlan {
	return new WalkPlanner(world, from, to, scale).run(Infinity)!;
}
