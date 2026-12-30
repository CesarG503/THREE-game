import { type VehicleController } from "./vehicleContract.js";

/** What kind of engine it is: where in the revs it pushes, where its red line is, and how it sounds. */
export interface EngineSpec {
	name: string; hint: string;
	/** What the needle marks at the red line. */
	redline: number;
	/** Share of its best push from low down, where the best is, and what is left at the red line. */
	low: number; peak: number; end: number;
	/** Share of the revs where the red starts, and where it changes when it is floored. */
	red: number; change: number;
	/** How much it holds the vehicle back when the gas is let go, in m/s² at the red line of the last gear. */
	hold: number;
	/** Quickness to rise and fall: a light engine jumps, a heavy one takes its time. */
	quick: number;
}
export const ENGINES = {
	sport: { name: "Moto deportiva", hint: "Floja abajo, explota arriba: pide estirar cada marcha", redline: 13500, low: 0.5, peak: 0.84, end: 0.93, red: 0.9, change: 0.96, hold: 3.4, quick: 18 },
	twin: { name: "Moto clásica", hint: "Dos cilindros con golpe desde abajo y ritmo desparejo", redline: 7500, low: 0.86, peak: 0.5, end: 0.72, red: 0.88, change: 0.88, hold: 3.6, quick: 12 },
	single: { name: "Todoterreno", hint: "Un cilindro grande: responde al instante y petardea", redline: 9500, low: 0.78, peak: 0.6, end: 0.78, red: 0.89, change: 0.92, hold: 3.8, quick: 15 },
	street: { name: "Auto de calle", hint: "Cuatro cilindros parejos y tranquilos", redline: 6800, low: 0.74, peak: 0.66, end: 0.82, red: 0.9, change: 0.92, hold: 2.2, quick: 10 },
	race: { name: "Deportivo", hint: "Seis cilindros que cantan cerca del rojo", redline: 9000, low: 0.58, peak: 0.8, end: 0.92, red: 0.91, change: 0.96, hold: 3, quick: 15 },
	v8: { name: "V8", hint: "Mucha fuerza en cualquier marcha y un rugido grave", redline: 6500, low: 0.9, peak: 0.55, end: 0.8, red: 0.89, change: 0.91, hold: 2.8, quick: 10 },
	diesel: { name: "Diésel", hint: "Todo el empuje abajo; arriba se ahoga y cambia temprano", redline: 3200, low: 0.95, peak: 0.42, end: 0.5, red: 0.82, change: 0.82, hold: 3.2, quick: 6 },
} as const satisfies Record<string, EngineSpec>;
export type EngineId = keyof typeof ENGINES;

/**
 * Gears and revs of whatever has an engine that turns wheels or tracks. Like the turbo it lives in `logicProperties`, and a vehicle
 * that says nothing about it has none: it pushes the same at any speed, as it always did.
 */
export interface VehicleGearbox {
	/** `auto` changes on its own; `manual` waits for whoever drives. */
	mode: "auto" | "manual";
	gears: number;
	/** Seconds without push while it changes. */
	shift: number;
	/** 0: every gear pulls the same. 1: the first ones throw it forward and the long ones take their time. */
	punch: number;
	engine: EngineId;
	/** What the needle marks at the red line. Only a number to read: it does not change how it drives. */
	redline: number;
	/** How much the engine holds it back with the gas let go. 0: it rolls free. */
	brake: number;
	/** Bangs at the exhaust when the gas is let go high up. */
	pops: boolean;
	/** By hand, changing just before the red gives a shove. */
	perfect: boolean;
}
type Range = readonly [min: number, max: number, value: number];
export const GEARBOX_RANGE = { gears: [2, 8, 5], shift: [0.05, 0.8, 0.18], punch: [0, 1, 0.6], redline: [1500, 18000, 7000], brake: [0, 1, 0.5] } as const satisfies Record<string, Range>;
export const GEARED: readonly VehicleController[] = ["motorbike", "wheeled", "tracked"];
const IDLE = 0.12, SHOVE = 0.6;
/** Between these revs, by hand, a change is perfect: around where that engine asks for it. */
export const perfectRevs = (engine: EngineId, rise = 0): readonly [number, number] => [ENGINES[engine].change - clamp(rise * 0.2, 0.06, 0.18), Math.min(0.985, ENGINES[engine].change + 0.035)];
/** Is it the moment to change by hand? The quicker the needle climbs the earlier it says so, to leave time for a hand, and just touching the limiter still counts. */
export const gearMoment = (box: VehicleGearbox, state: Readonly<GearState>): "now" | "late" | undefined => {
	if (state.gear < 1 || state.gear >= box.gears || state.cut > 0) return undefined;
	const [from, to] = perfectRevs(box.engine, state.rise);
	return state.over > 0.12 ? "late" : state.over > 0 || (state.revs >= from && state.revs <= Math.max(to, 0.985)) ? "now" : undefined;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const read = (value: unknown, [min, max, fallback]: Range) => typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;

/** Null when it has none: every vehicle that does not ask for it. */
export function normalizeGearbox(raw: any): VehicleGearbox | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const engine: EngineId = typeof raw.engine === "string" && Object.prototype.hasOwnProperty.call(ENGINES, raw.engine) ? raw.engine : "street";
	return { mode: raw.mode === "manual" ? "manual" : "auto", engine, brake: read(raw.brake, GEARBOX_RANGE.brake), pops: raw.pops !== false, perfect: raw.perfect !== false, gears: Math.round(read(raw.gears, GEARBOX_RANGE.gears)), shift: read(raw.shift, GEARBOX_RANGE.shift), punch: read(raw.punch, GEARBOX_RANGE.punch), redline: Math.round(read(raw.redline, [1500, 18000, ENGINES[engine].redline])) };
}
/** What suits each kind when it is switched on. */
export const usualGearbox = (controller: VehicleController, sound?: string): VehicleGearbox => normalizeGearbox(controller === "motorbike" ? { shift: 0.12, engine: "sport" } : controller === "tracked" ? { gears: 4, shift: 0.3, punch: 0.5, engine: "diesel" } : sound === "heavy" ? { gears: 5, shift: 0.3, engine: "diesel" } : { gears: 4, engine: sound === "buggy" ? "single" : "street" })!;

/** Share of the top speed where a gear, from 1, reaches the red line. The last one gets there a little later: flat out it does not live on the red. */
export function gearReach(box: VehicleGearbox, gear: number): number {
	const first = 1 / (1 + 0.45 * (box.gears - 1));
	return 1.1 * Math.pow(first, (box.gears - gear) / (box.gears - 1));
}
/** The push of each engine along its revs, 0 to 1. */
export function torque(engine: EngineId, revs: number): number {
	const { low, peak, end } = ENGINES[engine], ease = (t: number) => t * t * (3 - 2 * t);
	return revs < peak ? low + (1 - low) * ease(clamp((revs - 0.15) / (peak - 0.15), 0, 1)) : 1 - (1 - end) * ease(clamp((revs - peak) / (1 - peak), 0, 1));
}
/** What it gives on average between changes: every engine is measured against it, so that choosing one changes its character and not how fast the vehicle is. */
const usual = Object.fromEntries((Object.keys(ENGINES) as EngineId[]).map((id) => { let sum = 0; for (let i = 0; i < 20; i++) sum += torque(id, 0.5 + (ENGINES[id].change - 0.5) * i / 19); return [id, sum / 20 / 0.94]; })) as Record<EngineId, number>;
/** How many times its set acceleration it pushes with. */
export function gearPull(box: VehicleGearbox, gear: number, revs: number): number {
	return (1 + 0.7 * box.punch) * Math.pow(gearReach(box, 1) / gearReach(box, gear), 1.25 * box.punch) * (1 - box.punch + box.punch * torque(box.engine, revs) / usual[box.engine]);
}

export interface GearState { /** -1 backwards, 0 at rest, then 1… */ gear: number; /** 0 to 1, where 1 is the red line. */ revs: number; /** Seconds left of the change. */ cut: number; /** Seconds since the last one. */ since: number; /** Seconds left of the shove of a change made in its moment. */ shove: number; /** Seconds left of the blow of gas that matches the revs going down. */ blip: number; /** Bouncing on the limiter: 1 while it cuts. */ limiter: number; clock: number; /** Seconds on the limiter. */ over: number; /** How fast the needle climbs, per second. */ rise: number }
export const newGearState = (): GearState => ({ gear: 0, revs: IDLE, cut: 0, since: 9, shove: 0, blip: 0, limiter: 0, clock: 0, over: 0, rise: 0 });
export interface GearInput { speed: number; maxSpeed: number; reverseSpeed: number; /** -1 to 1; 0 with the engine off. */ throttle: number; grounded: boolean; /** Asked by hand in this step. */ shift?: number; /** False with the engine off. */ on?: boolean }
/** `limit`: m/s where this gear stops pushing. `hold`: m/s² that the engine takes away with the gas let go. */
export interface GearDrive { pull: number; limit: number; hold: number }

/** One step. The state is the only thing it changes. */
export function stepGearbox(box: VehicleGearbox, state: GearState, dt: number, input: GearInput): GearDrive {
	const { maxSpeed, throttle } = input, top = Math.max(1, maxSpeed), fast = Math.abs(input.speed), engine = ENGINES[box.engine];
	// Asking to go back while it still goes forward is braking: no gas in the engine.
	const push = throttle * input.speed < -0.5 ? 0 : clamp(Math.abs(throttle), 0, 1), slowing = push === 0 && throttle !== 0;
	state.cut = Math.max(0, state.cut - dt); state.since += dt; state.shove = Math.max(0, state.shove - dt); state.blip = Math.max(0, state.blip - dt); state.clock += dt;
	const at = (gear: number) => fast / (top * gearReach(box, gear)), before = state.gear, moment = gearMoment(box, state);
	state.gear = Math.min(state.gear, box.gears);
	if (input.speed < -0.3 || (input.speed < 0.3 && throttle < 0)) state.gear = -1;
	else if (state.gear < 1) { if (throttle > 0 || input.speed > 0.6) state.gear = 1; else state.gear = 0; }
	else if (fast < 0.4 && !throttle) state.gear = 0;
	else if (box.mode === "manual") {
		const wanted = clamp(state.gear + Math.sign(input.shift ?? 0), 1, box.gears);
		// It refuses the gear that would break it: going down waits until it is slow enough.
		if (wanted !== state.gear && (wanted > state.gear || at(wanted) < 1.08)) state.gear = wanted;
	} else if (state.cut <= 0 && input.grounded) {
		// With little gas it changes early; floored, it stretches each gear to the end.
		const up = 0.55 + (engine.change - 0.55) * push, down = slowing ? 0.6 : 0.3 + 0.38 * push;
		if (state.gear < box.gears && at(state.gear) > up && state.since > 0.25) state.gear++;
		else if (state.gear > 1 && at(state.gear - 1) < down && state.since > 0.3) while (state.gear > 1 && at(state.gear - 1) < down) state.gear--;
	}
	// Going into the first gear or backwards from rest is not a change anybody feels.
	if (state.gear !== before && state.gear > 0 && before > 0) {
		const up = state.gear > before, clean = up && box.mode === "manual" && box.perfect && push > 0.5 && moment === "now";
		state.cut = box.shift * (clean ? 0.4 : 1); state.since = 0; state.shove = clean ? SHOVE : 0; state.blip = up ? 0 : box.shift + 0.12;
	}
	const back = state.gear === -1, turning = back ? fast / Math.max(1, input.reverseSpeed) * 0.7 : state.gear ? at(state.gear) : 0;
	// The clutch slips when it sets off, and with nothing under the wheels the engine runs free.
	const slip = push * 0.42 * clamp(1 - turning / 0.45, 0, 1);
	// At the end of a gear that is not the last the limiter cuts and lets go, again and again.
	const over = !back && state.gear > 0 && state.gear < box.gears && push > 0.2 && state.cut <= 0 && turning > (state.over > 0 ? 0.93 : 0.985);
	state.over = over ? state.over + dt : 0;
	state.limiter = over ? (state.clock * 13) % 1 < 0.45 ? 1 : 0.5 : 0;
	const wanted = input.on === false ? 0 : clamp(Math.max(IDLE, (over ? 0.94 : turning * (state.cut > 0 ? 0.92 : 1)) + (state.limiter === 0.5 ? 0.06 : 0) + (state.blip > 0 ? 0.14 : 0), IDLE + slip, input.grounded ? 0 : IDLE + push * 0.88), IDLE, 1);
	const was = state.revs;
	state.revs += (wanted - state.revs) * (1 - Math.exp(-(state.limiter ? 40 : state.cut > 0 || (turning > IDLE + slip && input.grounded) ? 30 : engine.quick) * dt));
	if (state.cut <= 0 && !over) state.rise += (Math.max(0, (state.revs - was) / Math.max(dt, 1e-4)) - state.rise) * (1 - Math.exp(-12 * dt));
	if (state.gear < 1) return { pull: 1, limit: Infinity, hold: 0 };
	// The low gears hold it back much more than the long ones.
	const hold = push > 0.02 || !input.grounded || state.cut > 0 ? 0 : box.brake * 2 * engine.hold * clamp(turning, 0, 1.2) * Math.pow(gearReach(box, box.gears) / gearReach(box, state.gear), 0.6);
	const bite = state.shove > 0 ? 1.45 : state.since < box.shift + 0.16 ? 1.18 : 1;
	return { hold, pull: state.cut > 0 ? 0.04 : state.limiter === 1 ? 0 : gearPull(box, state.gear, turning) * bite, limit: state.gear < box.gears ? top * gearReach(box, state.gear) : Infinity };
}
export const gearName = (gear: number) => gear < 0 ? "R" : gear ? String(gear) : "N";
export const revsShown = (box: VehicleGearbox, revs: number) => Math.round(revs * box.redline / 50) * 50;
