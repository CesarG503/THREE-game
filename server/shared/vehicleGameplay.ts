/**
 * Boost and hits of a vehicle, for the client and the server. They live in `logicProperties` next to speed and fuel, so the
 * historical motorcycle can have them too. A vehicle that says nothing about them has neither: old maps drive as they always did.
 */
export type TurboMode = "recharge" | "limited" | "fuel" | "pads";
export interface VehicleTurbo {
	/** recharge: fills by itself. limited: what it starts with and no more. fuel: burns the tank. pads: only impulse pads and fuel zones fill it. */
	mode: TurboMode;
	/** m/s² added to the engine. */
	power: number;
	/** m/s added to the top speed. */
	speed: number;
	/** Seconds of boost with a full reserve. */
	duration: number;
	/** Seconds to fill an empty reserve. */
	recharge: number;
	/** Seconds after using it before it starts to fill. */
	delay: number;
	/** Seconds of fuel burnt for each second of boost, in `fuel`. */
	burn: number;
	/** `hold` lasts while the key is down; `press` spends the reserve once started. */
	activation: "hold" | "press";
	/** Works with the wheels off the ground too. */
	air: boolean;
	/** m/s it has to be moving at. */
	minSpeed: number;
}
export type ImpactProfile = "arcade" | "moderate" | "custom";
export interface VehicleImpact {
	profile: ImpactProfile;
	/** m/s of the hit, straight into the surface, that it takes without a scratch. */
	threshold: number;
	/** Share of its durability (%) lost for each m/s over that. */
	damage: number;
	/** The most (%) one hit can take. */
	limit: number;
	/** Seconds before the same thing can hurt it again. */
	cooldown: number;
	/** Share (%) of the hit's damage that reaches each person on board. */
	riders: number;
	/** % of its durability recovered each second, once it has gone five without a hit. */
	repair: number;
}
type Range = readonly [min: number, max: number, value: number];
export const TURBO_RANGE = { power: [1, 40, 15], speed: [0, 40, 12], duration: [0.5, 30, 3], recharge: [0.5, 120, 9], delay: [0, 20, 1], burn: [0, 20, 3], minSpeed: [0, 40, 2] } as const satisfies Record<string, Range>;
export const IMPACT_RANGE = { threshold: [1, 40, 7], damage: [0, 50, 3], limit: [1, 100, 45], cooldown: [0.1, 10, 0.7], riders: [0, 100, 0], repair: [0, 50, 0] } as const satisfies Record<string, Range>;
export const TURBO_MODES: Record<TurboMode, { name: string; hint: string }> = {
	recharge: { name: "Recargable", hint: "Se gasta al usarlo y se llena solo" }, limited: { name: "Limitado", hint: "Lo que trae y nada más" },
	fuel: { name: "Combustible", hint: "Gasta el tanque más rápido" }, pads: { name: "Por pads", hint: "Se llena al pasar por un pad de impulso o cargar en una zona de recarga" },
};
export const IMPACT_PROFILES: Record<Exclude<ImpactProfile, "custom">, Omit<VehicleImpact, "profile"> & { name: string; hint: string }> = {
	arcade: { name: "Arcade", hint: "Aguanta golpes; solo un choque fuerte se nota", threshold: 9, damage: 2, limit: 30, cooldown: 0.8, riders: 0, repair: 0 },
	moderate: { name: "Moderado", hint: "Cada choque cuenta y sacude a quien va adentro", threshold: 6, damage: 4, limit: 60, cooldown: 0.6, riders: 25, repair: 0 },
};
const read = (value: unknown, [min, max, fallback]: Range) => { const n = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN; return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const ranged = <K extends string>(raw: any, ranges: Record<K, Range>) => Object.fromEntries((Object.keys(ranges) as K[]).map((key) => [key, read(raw[key], ranges[key])])) as Record<K, number>;

/** Null when it has none: that is every vehicle that does not ask for it. */
export function normalizeTurbo(raw: any): VehicleTurbo | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	return { mode: Object.keys(TURBO_MODES).includes(raw.mode) ? raw.mode : "recharge", activation: raw.activation === "press" ? "press" : "hold", air: raw.air === true, ...ranged(raw, TURBO_RANGE) };
}
export function normalizeImpact(raw: any): VehicleImpact | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const profile: ImpactProfile = raw.profile === "custom" || Object.keys(IMPACT_PROFILES).includes(raw.profile) ? raw.profile : "arcade";
	if (profile === "custom") return { profile, ...ranged(raw, IMPACT_RANGE) };
	const { name, hint, ...values } = IMPACT_PROFILES[profile]; void name; void hint;
	return { profile, ...values };
}
/** Durability lost in a hit at `into` m/s. Zero under the threshold, so that rolling, leaning on a wall or landing softly are free. */
export const impactDamage = (impact: VehicleImpact, into: number, maxDurability: number) => into <= impact.threshold ? 0 : Math.min(impact.limit, (into - impact.threshold) * impact.damage) / 100 * maxDurability;

export type VehicleHealth = "intact" | "damaged" | "critical" | "broken";
export function vehicleHealth(props: any): VehicleHealth {
	if (props?.durabilityEnabled !== true) return "intact";
	const left = Number(props.durability ?? 1) / Math.max(1, Number(props.maxDurability ?? 100));
	return left <= 0 ? "broken" : left <= 0.25 ? "critical" : left <= 0.65 ? "damaged" : "intact";
}

/** What is left of the boost and whether it is pushing. One for each vehicle; nothing here knows about drawing or keys. */
export interface TurboState { reserve: number; active: boolean; wait: number; /** It ran dry with the key down: it has to be let go first. */ held: boolean }
export const newTurboState = (): TurboState => ({ reserve: 1, active: false, wait: 0, held: false });
/** Moves the reserve `dt` seconds and returns how much it pushes, from 0 to 1. `fuel` is what the tank holds. */
export function stepTurbo(turbo: VehicleTurbo, state: TurboState, dt: number, input: { key: boolean; speed: number; grounded: boolean; able: boolean; fuel: number }): number {
	if (!input.key) state.held = false;
	const can = input.able && input.speed >= turbo.minSpeed && (turbo.air || input.grounded) && (turbo.mode === "fuel" ? input.fuel > 0 : state.reserve > 0);
	// Held from a standstill or through a jump it comes in when it can. Once empty it needs a new press, or it would flicker at every drop.
	if (state.active && turbo.mode !== "fuel" && state.reserve <= 0) state.held = input.key;
	if (state.active) state.active = can && (turbo.activation === "press" || input.key);
	else state.active = can && input.key && !state.held && (turbo.mode === "fuel" || state.reserve > 0.08);
	if (state.active) { state.wait = turbo.delay; if (turbo.mode !== "fuel") state.reserve = Math.max(0, state.reserve - dt / turbo.duration); }
	else if ((state.wait = Math.max(0, state.wait - dt)) === 0 && turbo.mode === "recharge") state.reserve = Math.min(1, state.reserve + dt / turbo.recharge);
	return state.active ? 1 : 0;
}
