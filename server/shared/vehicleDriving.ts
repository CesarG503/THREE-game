import { GEARED, normalizeGearbox, type VehicleGearbox } from "./vehicleGearbox.js";
import { craftRange, CRAFT_KIND, handlingRange, TRACK_RANGE, VEHICLE_FAMILIES, type VehicleController, type VehicleDefinition } from "./vehicleContract.js";

/** How something drives, apart from what it is: what a creator keeps under a name and gives to other vehicles that move the same way. */
export interface DrivingProfile {
	v: 1; controller: VehicleController;
	drive: Record<string, number>; handling: Record<string, number>; craft?: Record<string, number>; tracks?: Record<string, number>;
	/** Null: it was kept without gears. Absent in the ones kept before there were any, and then the vehicle keeps its own. */ gearbox?: VehicleGearbox | null;
}
export const DRIVING_LIMITS = { items: 60, name: 32 } as const;
type Range = readonly [number, number];
const DRIVE: Record<string, Range> = { maxSpeed: [1, 150], acceleration: [0.5, 80], braking: [0.5, 100], reverseSpeed: [0, 60], turnSpeed: [5, 360], driftTurnMultiplier: [0.5, 6], maxLean: [0, 60], jumpForce: [0, 40] };
// The mass, its centre and how deep a hull sits belong to the body, not to the way of driving.
const HANDLING = ["bump", "droop", "springHz", "compression", "rebound", "antiRoll", "grip", "slideGrip", "driftGrip", "steerAngle", "steerAngleFast", "steerResponse", "stability", "airControl", "engineBrake"] as const;
const CRAFT: Record<string, readonly string[]> = { rotor: ["climb", "tilt", "turn", "response"], hull: ["turn", "keel", "trim"], wing: ["stall", "pitch", "roll", "yaw"], hover: ["height", "climb", "tilt", "turn", "response"], legs: ["turn", "response", "step", "jump"] };
const COAST: Range = [0, 30];

const within = (raw: unknown, ranges: Record<string, Range>): Record<string, number> => {
	const out: Record<string, number> = {}; if (!raw || typeof raw !== "object") return out;
	for (const key of Object.keys(ranges)) { const value = Object.prototype.hasOwnProperty.call(raw, key) ? (raw as Record<string, unknown>)[key] : undefined; if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.min(ranges[key]![1], Math.max(ranges[key]![0], value)); }
	return out;
};
const craftRanges = (kind: string): Record<string, Range> => ({ ...Object.fromEntries((CRAFT[kind] ?? []).map((key) => [key, craftRange(kind as Parameters<typeof craftRange>[0], key)])), ...(kind === "hover" || kind === "legs" ? { coast: COAST } : {}) });

/** From a file, the network or the database: only known numbers within their limits, or null. */
export function readDriving(raw: unknown): DrivingProfile | null {
	const from = raw as Partial<DrivingProfile> | null; if (!from || typeof from !== "object" || typeof from.controller !== "string" || !Object.prototype.hasOwnProperty.call(VEHICLE_FAMILIES, from.controller)) return null;
	const { controller } = from, kind = (CRAFT_KIND as Record<string, string | undefined>)[controller], drive = within(from.drive, DRIVE); if (!Object.keys(drive).length) return null;
	return { v: 1, controller, drive, handling: within(from.handling, Object.fromEntries(HANDLING.map((key) => [key, handlingRange(key)]))), ...(kind ? { craft: within(from.craft, craftRanges(kind)) } : {}), ...(controller === "tracked" ? { tracks: within(from.tracks, { turn: TRACK_RANGE.turn, pivot: TRACK_RANGE.pivot }) } : {}), ...(GEARED.includes(controller) && from.gearbox !== undefined ? { gearbox: normalizeGearbox(from.gearbox) } : {}) };
}
/** The driving of a vehicle as it is now. */
export const takeDriving = (d: VehicleDefinition, logic: Record<string, unknown>): DrivingProfile | null => readDriving({ controller: d.controller, drive: logic, handling: d.handling, craft: d.craft, tracks: d.tracks, gearbox: logic.gearbox ?? null });
/** Gives it to a vehicle that moves the same way. False, and nothing changes, when it moves in another. */
export function applyDriving(d: VehicleDefinition, logic: Record<string, unknown>, profile: DrivingProfile): boolean {
	if (profile.controller !== d.controller) return false;
	d.profile = "custom"; Object.assign(logic, profile.drive); Object.assign(d.handling, profile.handling);
	if (d.craft && profile.craft) { if ("coast" in d.craft && !("coast" in profile.craft)) delete d.craft.coast; Object.assign(d.craft, profile.craft); }
	if (d.tracks && profile.tracks) Object.assign(d.tracks, profile.tracks);
	if (profile.gearbox) logic.gearbox = { ...profile.gearbox }; else if (profile.gearbox === null) delete logic.gearbox;
	return true;
}
export const sameDriving = (a: DrivingProfile | null, b: DrivingProfile | null): boolean => !!a && !!b && a.controller === b.controller && (b.gearbox === undefined || JSON.stringify(a.gearbox ?? null) === JSON.stringify(b.gearbox)) && (["drive", "handling", "craft", "tracks"] as const).every((part) => { const x = a[part] ?? {}, y = b[part] ?? {}; return Object.keys(y).every((key) => Math.abs((x[key] ?? NaN) - y[key]!) < 1e-6); });
export const drivingName = (raw: unknown): string => typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, DRIVING_LIMITS.name).trim() : "";
