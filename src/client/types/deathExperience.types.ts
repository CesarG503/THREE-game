/**
 * DeathExperience v3 — one data model for every death experience.
 *
 * A death experience is a list of phases (like the steps of LogicSequenceEditor).
 * Each phase plays tracks on lanes (camera / world / character / hud / audio)
 * and ends by an advance rule: time, player input, a logic signal, or data
 * arriving (e.g. the server-verified kill). `world` controls slow motion,
 * freeze and desaturation; `actions` are the buttons the player can press.
 *
 * The basic editor only edits `basic`; the pro editor edits everything.
 * Both write the same object, which lives at DeathScreenConfig.experience.
 *
 * Everything here is plain JSON. Map data is untrusted, so
 * `normalizeDeathExperience` bounds every field and drops unknown ones.
 */

import { normalizeDeathSky } from "./deathLandscapes";

export const DEATH_EXPERIENCE_VERSION = 3 as const;

export const DEATH_EXPERIENCE_LIMITS = {
	maxPhases: 8,
	maxTracksPerPhase: 32,
	maxKeyframesPerTrack: 64,
	maxActions: 6,
	maxPhaseMs: 60_000,
	maxTrackMs: 30_000,
	idMax: 48,
	labelMax: 32,
	signalMax: 48,
} as const;

// ---------------------------------------------------------------------------
// Tracks (superset of the death-lab studio track; the studio re-exports these)
// ---------------------------------------------------------------------------

export type DeathTrackLane = "camera" | "world" | "character" | "hud" | "audio";
export const DEATH_TRACK_LANES: readonly DeathTrackLane[] = ["camera", "world", "character", "hud", "audio"];

export interface DeathTrackKeyframe {
	/** Milliseconds relative to the owning track's `startTime`. */
	time: number;
	/** Dot path into the module's targets, e.g. "camera.position.y". */
	property: string;
	value: number | string | boolean | number[];
	/** Anime.js easing name. */
	easing: string;
}

export interface DeathTrack {
	id: string;
	name: string;
	/** Registered module id (see death-lab studio ModuleRegistry). */
	moduleId: string;
	/** Editor lane. Optional for tracks authored in the death lab. */
	lane?: DeathTrackLane;
	enabled: boolean;
	/** Start offset in ms from the start of the phase. */
	startTime: number;
	duration: number;
	params: Record<string, unknown>;
	keyframes: DeathTrackKeyframe[];
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------

/** Actions the death screen can trigger. */
export type DeathExperienceActionType =
	| "respawn"
	| "spectate"
	| "restart"
	| "lobby"
	| "spectate_killer"
	| "switch_loadout"
	| "report";
export const DEATH_EXPERIENCE_ACTIONS: readonly DeathExperienceActionType[] = [
	"respawn", "spectate", "restart", "lobby", "spectate_killer", "switch_loadout", "report",
];

/** Data a phase can wait for before advancing. */
export type DeathPhaseDataField = "verified_kill" | "respawn_ready";

export type DeathPhaseAdvance =
	/** "respawn_delay" = the mode's respawn delay (resolved at runtime). */
	| { kind: "time"; durationMs: number | "respawn_delay" }
	| { kind: "input"; action: DeathExperienceActionType; timeoutMs?: number }
	| { kind: "signal"; signal: string; timeoutMs?: number }
	| { kind: "data"; field: DeathPhaseDataField; timeoutMs: number };

export interface DeathPhase {
	id: string;
	name: string;
	advance: DeathPhaseAdvance;
	tracks: DeathTrack[];
	/** HUD element ids visible in this phase. Omitted = all elements. */
	hudElementIds?: string[];
	/** World overrides while this phase runs. */
	world?: Partial<DeathWorldConfig>;
}

// ---------------------------------------------------------------------------
// World, actions, basic settings
// ---------------------------------------------------------------------------

export interface DeathWorldConfig {
	/** Local simulation speed while dead: 1 = normal, 0.25 = slow motion. Never affects network interpolation. */
	timeScale: number;
	/** 0..1 grayscale applied to the game view. */
	desaturate: number;
	/** Freeze the local simulation for `freezeMs` at the start. */
	freezeMs: number;
	/**
	 * viper.io landscape shown as the 3D sky while the experience plays
	 * (an id from DEATH_LANDSCAPES, or "map" for the map's own sky). Omitted =
	 * the map's sky.
	 */
	sky?: string;
}

export interface DeathExperienceAction {
	id: string;
	label: string;
	action: DeathExperienceActionType;
	isPrimary?: boolean;
	/** Only shown from this phase on. Omitted = every phase. */
	phaseId?: string;
}

export type DeathExperienceTone = "neutral" | "dramatic" | "playful" | "tactical" | "horror";
export const DEATH_EXPERIENCE_TONES: readonly DeathExperienceTone[] = ["neutral", "dramatic", "playful", "tactical", "horror"];

/** Stats the basic editor can show. Matches ALLOWED_DEATH_STAT_KEYS. */
export type DeathBasicStat = "xpGained" | "score" | "killCount" | "placement" | "timeAlive" | "damageDealt" | "damageTaken";
export const DEATH_BASIC_STATS: readonly DeathBasicStat[] = ["xpGained", "score", "killCount", "placement", "timeAlive", "damageDealt", "damageTaken"];

/** What the basic editor edits. The pro editor can override any of it per phase. */
export interface DeathExperienceBasic {
	recipeId?: string;
	tone: DeathExperienceTone;
	palette: { accent: string; background: string };
	title: string;
	message: string;
	showKiller: boolean;
	stats: DeathBasicStat[];
}

export interface DeathExperience {
	version: typeof DEATH_EXPERIENCE_VERSION;
	basic: DeathExperienceBasic;
	phases: DeathPhase[];
	world: DeathWorldConfig;
	actions: DeathExperienceAction[];
}

// ---------------------------------------------------------------------------
// Normalization (map data is untrusted)
// ---------------------------------------------------------------------------

const ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i;
const EASE_RE = /^[a-zA-Z]+(\([\d.,\s-]*\))?$/;
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g;
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent)$/i;
const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function num(value: unknown, min: number, max: number, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function id(value: unknown, fallback: string): string {
	return typeof value === "string" && value.length <= DEATH_EXPERIENCE_LIMITS.idMax && ID_RE.test(value) ? value : fallback;
}

function text(value: unknown, maxLen: number, fallback: string): string {
	if (typeof value !== "string") return fallback;
	const cleaned = value.replace(CONTROL_RE, "").replace(/\s+/g, " ").trim();
	return cleaned ? Array.from(cleaned).slice(0, maxLen).join("") : fallback;
}

function color(value: unknown, fallback: string): string {
	return typeof value === "string" && COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

/** JSON-safe copy of module params: primitives and number arrays only, no prototype keys. */
function params(value: unknown): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (!value || typeof value !== "object" || Array.isArray(value)) return out;
	for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, 48)) {
		if (BLOCKED_KEYS.has(key) || key.length > 48) continue;
		if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
		else if (typeof v === "boolean") out[key] = v;
		else if (typeof v === "string") out[key] = text(v, 120, "");
		else if (Array.isArray(v) && v.length <= 16 && v.every((n) => typeof n === "number" && Number.isFinite(n))) out[key] = [...v];
	}
	return out;
}

function keyframe(raw: any): DeathTrackKeyframe | null {
	if (!raw || typeof raw !== "object" || typeof raw.property !== "string") return null;
	if (raw.property.length > 64 || raw.property.split(".").some((s: string) => !s || BLOCKED_KEYS.has(s))) return null;
	const v = raw.value;
	const value =
		typeof v === "number" && Number.isFinite(v) ? v
		: typeof v === "boolean" ? v
		: typeof v === "string" ? text(v, 64, "")
		: Array.isArray(v) && v.length <= 4 && v.every((n: unknown) => typeof n === "number" && Number.isFinite(n)) ? [...v]
		: null;
	if (value === null) return null;
	return {
		time: num(raw.time, 0, DEATH_EXPERIENCE_LIMITS.maxTrackMs, 0),
		property: raw.property,
		value,
		easing: typeof raw.easing === "string" && EASE_RE.test(raw.easing) ? raw.easing : "linear",
	};
}

export function normalizeDeathTrack(raw: any, index: number): DeathTrack | null {
	if (!raw || typeof raw !== "object") return null;
	const moduleId = id(raw.moduleId, "");
	if (!moduleId) return null;
	const keyframes = Array.isArray(raw.keyframes)
		? raw.keyframes.slice(0, DEATH_EXPERIENCE_LIMITS.maxKeyframesPerTrack).map(keyframe).filter((k: DeathTrackKeyframe | null): k is DeathTrackKeyframe => k !== null)
		: [];
	return {
		id: id(raw.id, `track_${index}`),
		name: text(raw.name, DEATH_EXPERIENCE_LIMITS.labelMax, moduleId),
		moduleId,
		...(DEATH_TRACK_LANES.includes(raw.lane) ? { lane: raw.lane as DeathTrackLane } : {}),
		enabled: raw.enabled !== false,
		startTime: num(raw.startTime, 0, DEATH_EXPERIENCE_LIMITS.maxPhaseMs, 0),
		duration: num(raw.duration, 0, DEATH_EXPERIENCE_LIMITS.maxTrackMs, 1000),
		params: params(raw.params),
		keyframes,
	};
}

function advance(raw: any): DeathPhaseAdvance {
	const timeout = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? num(v, 50, DEATH_EXPERIENCE_LIMITS.maxPhaseMs, 0) : undefined);
	switch (raw?.kind) {
		case "input": {
			const t = timeout(raw.timeoutMs);
			return { kind: "input", action: oneOf(raw.action, DEATH_EXPERIENCE_ACTIONS, "respawn"), ...(t ? { timeoutMs: t } : {}) };
		}
		case "signal": {
			const signal = text(raw.signal, DEATH_EXPERIENCE_LIMITS.signalMax, "");
			const t = timeout(raw.timeoutMs);
			if (signal) return { kind: "signal", signal, ...(t ? { timeoutMs: t } : {}) };
			break;
		}
		case "data":
			return {
				kind: "data",
				field: oneOf<DeathPhaseDataField>(raw.field, ["verified_kill", "respawn_ready"], "verified_kill"),
				// Data phases must always time out, so a missing event never soft-locks the player.
				timeoutMs: timeout(raw.timeoutMs) ?? 1000,
			};
	}
	if (raw?.kind === "time" && raw.durationMs === "respawn_delay") return { kind: "time", durationMs: "respawn_delay" };
	return { kind: "time", durationMs: num(raw?.durationMs, 0, DEATH_EXPERIENCE_LIMITS.maxPhaseMs, 1000) };
}

function world(raw: any, fallback: DeathWorldConfig): DeathWorldConfig {
	const out: DeathWorldConfig = {
		timeScale: num(raw?.timeScale, 0, 1, fallback.timeScale),
		desaturate: num(raw?.desaturate, 0, 1, fallback.desaturate),
		freezeMs: num(raw?.freezeMs, 0, 5000, fallback.freezeMs),
	};
	const sky = normalizeDeathSky(raw?.sky) ?? fallback.sky;
	if (sky) out.sky = sky;
	return out;
}

function partialWorld(raw: any): Partial<DeathWorldConfig> | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const out: Partial<DeathWorldConfig> = {};
	if (typeof raw.timeScale === "number") out.timeScale = num(raw.timeScale, 0, 1, 1);
	if (typeof raw.desaturate === "number") out.desaturate = num(raw.desaturate, 0, 1, 0);
	if (typeof raw.freezeMs === "number") out.freezeMs = num(raw.freezeMs, 0, 5000, 0);
	const sky = normalizeDeathSky(raw.sky);
	if (sky) out.sky = sky;
	return Object.keys(out).length ? out : undefined;
}

export function normalizeDeathPhase(raw: any, index: number): DeathPhase | null {
	if (!raw || typeof raw !== "object") return null;
	const tracks = Array.isArray(raw.tracks)
		? raw.tracks.slice(0, DEATH_EXPERIENCE_LIMITS.maxTracksPerPhase).map(normalizeDeathTrack).filter((t: DeathTrack | null): t is DeathTrack => t !== null)
		: [];
	const hudIds = Array.isArray(raw.hudElementIds)
		? raw.hudElementIds.filter((v: unknown): v is string => typeof v === "string" && v.length <= 64).slice(0, 64)
		: undefined;
	const w = partialWorld(raw.world);
	return {
		id: id(raw.id, `phase_${index}`),
		name: text(raw.name, DEATH_EXPERIENCE_LIMITS.labelMax, `Fase ${index + 1}`),
		advance: advance(raw.advance),
		tracks,
		...(hudIds ? { hudElementIds: hudIds } : {}),
		...(w ? { world: w } : {}),
	};
}

export function normalizeDeathAction(raw: any, index: number): DeathExperienceAction | null {
	if (!raw || typeof raw !== "object") return null;
	const action = oneOf(raw.action, DEATH_EXPERIENCE_ACTIONS, "respawn");
	return {
		id: id(raw.id, `action_${index}`),
		label: text(raw.label, DEATH_EXPERIENCE_LIMITS.labelMax, "Aceptar"),
		action,
		...(raw.isPrimary === true ? { isPrimary: true } : {}),
		...(typeof raw.phaseId === "string" && ID_RE.test(raw.phaseId) ? { phaseId: raw.phaseId } : {}),
	};
}

export const DEFAULT_DEATH_WORLD: DeathWorldConfig = { timeScale: 1, desaturate: 0, freezeMs: 0 };

export function normalizeDeathExperienceBasic(raw: any, fallback: DeathExperienceBasic): DeathExperienceBasic {
	const stats = Array.isArray(raw?.stats)
		? DEATH_BASIC_STATS.filter((s) => raw.stats.includes(s))
		: fallback.stats;
	const recipeId = raw?.recipeId === undefined ? fallback.recipeId : id(raw.recipeId, "");
	return {
		...(recipeId ? { recipeId } : {}),
		tone: oneOf(raw?.tone, DEATH_EXPERIENCE_TONES, fallback.tone),
		palette: {
			accent: color(raw?.palette?.accent, fallback.palette.accent),
			background: color(raw?.palette?.background, fallback.palette.background),
		},
		title: text(raw?.title, 48, fallback.title),
		message: text(raw?.message, 160, fallback.message),
		showKiller: typeof raw?.showKiller === "boolean" ? raw.showKiller : fallback.showKiller,
		stats,
	};
}

/**
 * Bounds an already-v3 experience. Returns null when `raw` is not a v3 object,
 * so the caller can derive one from legacy fields instead.
 */
export function normalizeDeathExperience(raw: any, fallback: DeathExperience): DeathExperience | null {
	if (!raw || typeof raw !== "object" || raw.version !== DEATH_EXPERIENCE_VERSION) return null;
	const phases = Array.isArray(raw.phases)
		? raw.phases.slice(0, DEATH_EXPERIENCE_LIMITS.maxPhases).map(normalizeDeathPhase).filter((p: DeathPhase | null): p is DeathPhase => p !== null)
		: [];
	const actions = Array.isArray(raw.actions)
		? raw.actions.slice(0, DEATH_EXPERIENCE_LIMITS.maxActions).map(normalizeDeathAction).filter((a: DeathExperienceAction | null): a is DeathExperienceAction => a !== null)
		: fallback.actions;
	return {
		version: DEATH_EXPERIENCE_VERSION,
		basic: normalizeDeathExperienceBasic(raw.basic, fallback.basic),
		phases: phases.length ? dedupeIds(phases) : fallback.phases,
		world: world(raw.world, fallback.world),
		actions: dedupeIds(actions),
	};
}

function dedupeIds<T extends { id: string }>(items: T[]): T[] {
	const seen = new Set<string>();
	return items.map((item, i) => {
		const next = seen.has(item.id) ? { ...item, id: `${item.id}_${i}` } : item;
		seen.add(next.id);
		return next;
	});
}
