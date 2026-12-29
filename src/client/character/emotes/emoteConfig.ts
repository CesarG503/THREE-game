import type { EmoteClip, EmoteJoint, EmoteKey, EmoteRot, EmoteStyle, EmoteStyleParams } from "./emote.types";
import { EMOTE_BENDS, EMOTE_JOINTS, EMOTE_STYLES } from "./emote.types";
import { DEFAULT_WHEEL_IDS, EMOTE_LIBRARY } from "./EmoteLibrary";
import { STYLE_PARAM_RANGES } from "./EmoteStyles";
import { normalizeEmoteCamera } from "./EmoteCamera";

/**
 * Map-level emotes, stored in `gameConfig.emotes` next to `gameConfig.screens`.
 * Creators make them in the emote studio; every player of the map receives them with the map config.
 */
export interface MapEmotesConfig {
	version: 1;
	/** Emotes made for this map. Ids start with "c_" so they never collide with built-ins. */
	clips: EmoteClip[];
	/** Ids shown on the B wheel, in order. Empty or missing means the default wheel. */
	wheel?: string[];
}

export const EMOTE_CONFIG_LIMITS = {
	maxClips: 32,
	maxKeys: 48,
	maxWheel: 10,
	maxDuration: 20,
	minDuration: 0.1,
	maxRotation: Math.PI * 1.25,
	maxLift: 1,
	minLift: -0.5,
	maxBend: 2.5,
	maxName: 32,
	maxIcon: 8,
};

const STYLE_IDS = EMOTE_STYLES.map((s) => s.id);
const ID_RE = /^[a-z0-9_-]{1,40}$/;

function isRecord(v: unknown): v is Record<string, any> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

function num(v: unknown, min: number, max: number, fallback: number): number {
	const n = typeof v === "number" ? v : Number(v);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

function optNum(v: unknown, min: number, max: number): number | undefined {
	if (v === undefined || v === null || v === "") return undefined;
	const n = typeof v === "number" ? v : Number(v);
	if (!Number.isFinite(n)) return undefined;
	return Math.min(max, Math.max(min, n));
}

function cleanText(v: unknown, max: number, fallback: string): string {
	if (typeof v !== "string") return fallback;
	// Plain text only: strip control characters and angle brackets.
	const text = v.replace(/[\u0000-\u001f<>]/g, "").trim();
	return Array.from(text).slice(0, max).join("") || fallback;
}

function cleanStyle(v: unknown): EmoteStyle | undefined {
	return STYLE_IDS.includes(v as EmoteStyle) ? (v as EmoteStyle) : undefined;
}

function cleanRot(raw: unknown): EmoteRot | undefined {
	if (!isRecord(raw)) return undefined;
	const max = EMOTE_CONFIG_LIMITS.maxRotation;
	const out: EmoteRot = {};
	for (const axis of ["x", "y", "z"] as const) {
		const v = optNum(raw[axis], -max, max);
		if (v !== undefined) out[axis] = v;
	}
	return Object.keys(out).length ? out : undefined;
}

export function normalizeEmoteKey(raw: unknown, duration: number): EmoteKey | null {
	if (!isRecord(raw)) return null;
	const joints: Partial<Record<EmoteJoint, EmoteRot>> = {};
	if (isRecord(raw.joints)) {
		for (const joint of EMOTE_JOINTS) {
			const rot = cleanRot(raw.joints[joint]);
			if (rot) joints[joint] = rot;
		}
	}
	const key: EmoteKey = { t: num(raw.t, 0, duration, 0), joints };
	const lift = optNum(raw.lift, EMOTE_CONFIG_LIMITS.minLift, EMOTE_CONFIG_LIMITS.maxLift);
	if (lift !== undefined) key.lift = lift;
	for (const bend of EMOTE_BENDS) {
		const v = optNum(raw[bend], 0, EMOTE_CONFIG_LIMITS.maxBend);
		if (v !== undefined) key[bend] = v;
	}
	const style = cleanStyle(raw.style);
	if (style) key.style = style;
	return key;
}

function cleanStyleParams(raw: unknown): EmoteStyleParams | undefined {
	if (!isRecord(raw)) return undefined;
	const out: EmoteStyleParams = {};
	for (const [name, range] of Object.entries(STYLE_PARAM_RANGES) as [keyof EmoteStyleParams, (typeof STYLE_PARAM_RANGES)[keyof EmoteStyleParams]][]) {
		const v = optNum(raw[name], range.min, range.max);
		if (v !== undefined) out[name] = v;
	}
	return Object.keys(out).length ? out : undefined;
}

function normalizePresentation(raw: unknown): EmoteClip["presentation"] {
	if (!isRecord(raw)) return undefined;
	const out: NonNullable<EmoteClip["presentation"]> = {};
	const lights = ["studio", "neon", "sunset", "drama", "hero"] as const;
	if (typeof raw.light === "string" && (lights as readonly string[]).includes(raw.light)) out.light = raw.light as (typeof lights)[number];
	const intensity = optNum(raw.intensity, 0, 2);
	if (intensity !== undefined) out.intensity = intensity;
	if (isRecord(raw.background) && ["none", "color", "gradient"].includes(raw.background.kind)) {
		const kind = raw.background.kind as "none" | "color" | "gradient";
		const colors = Array.isArray(raw.background.colors) ? raw.background.colors.filter((c: unknown): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 2).map((c: string) => c.toLowerCase()) : [];
		if (kind === "none") out.background = { kind };
		else if (colors.length) out.background = { kind, colors };
	}
	return Object.keys(out).length ? out : undefined;
}

/** Validates and clamps one clip that came from a map, the network or the studio. Returns null if unusable. */
export function normalizeEmoteClip(raw: unknown): EmoteClip | null {
	if (!isRecord(raw)) return null;
	const id = typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : null;
	if (!id) return null;
	const duration = num(raw.duration, EMOTE_CONFIG_LIMITS.minDuration, EMOTE_CONFIG_LIMITS.maxDuration, 1);
	const keys = (Array.isArray(raw.keys) ? raw.keys : [])
		.slice(0, EMOTE_CONFIG_LIMITS.maxKeys)
		.map((k: unknown) => normalizeEmoteKey(k, duration))
		.filter((k: EmoteKey | null): k is EmoteKey => !!k)
		.sort((a: EmoteKey, b: EmoteKey) => a.t - b.t);
	if (!keys.length) return null;
	const clip: EmoteClip = {
		id,
		name: cleanText(raw.name, EMOTE_CONFIG_LIMITS.maxName, "Emote"),
		icon: cleanText(raw.icon, EMOTE_CONFIG_LIMITS.maxIcon, "✨"),
		duration,
		loop: raw.loop === true,
		style: cleanStyle(raw.style) || "smooth",
		keys,
	};
	const params = cleanStyleParams(raw.styleParams);
	if (params) clip.styleParams = params;
	const speed = optNum(raw.speed, 0.25, 3);
	if (speed !== undefined && speed !== 1) clip.speed = speed;
	const camera = normalizeEmoteCamera(raw.camera, duration);
	if (camera) clip.camera = camera;
	const presentation = normalizePresentation(raw.presentation);
	if (presentation) clip.presentation = presentation;
	return clip;
}

/** Normalizes `gameConfig.emotes`. Maps without it yield an empty config and keep the default wheel. */
export function normalizeMapEmotesConfig(raw: unknown): MapEmotesConfig {
	const out: MapEmotesConfig = { version: 1, clips: [] };
	if (!isRecord(raw)) return out;
	const seen = new Set<string>(EMOTE_LIBRARY.map((c) => c.id));
	for (const item of Array.isArray(raw.clips) ? raw.clips : []) {
		if (out.clips.length >= EMOTE_CONFIG_LIMITS.maxClips) break;
		const clip = normalizeEmoteClip(item);
		if (!clip || seen.has(clip.id)) continue;
		seen.add(clip.id);
		out.clips.push(clip);
	}
	if (Array.isArray(raw.wheel)) {
		const wheel = raw.wheel.filter((id: unknown): id is string => typeof id === "string" && seen.has(id));
		const unique = Array.from(new Set(wheel)).slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
		if (unique.length) out.wheel = unique;
	}
	return out;
}

/** The gameConfig object the editor and the game share (the logic system's copy wins in the editor). */
export function getGameConfig(game: any): any {
	return game?.constructionMenu?.logicSystem?.gameConfig || game?.gameConfig || null;
}

const cache = new WeakMap<object, { raw: unknown; config: MapEmotesConfig }>();

/** Current map emotes, normalized (cached per gameConfig object until `emotes` changes). */
export function getMapEmotes(game: any): MapEmotesConfig {
	const gameConfig = getGameConfig(game);
	if (!gameConfig || typeof gameConfig !== "object") return normalizeMapEmotesConfig(null);
	const hit = cache.get(gameConfig);
	if (hit && hit.raw === gameConfig.emotes) return hit.config;
	const config = normalizeMapEmotesConfig(gameConfig.emotes);
	cache.set(gameConfig, { raw: gameConfig.emotes, config });
	return config;
}

/** Stores the emotes on every gameConfig copy the game holds. Returns the normalized value written. */
export function setMapEmotes(game: any, next: MapEmotesConfig): MapEmotesConfig {
	const config = normalizeMapEmotesConfig(next);
	const targets = new Set<any>([game?.constructionMenu?.logicSystem?.gameConfig, game?.gameConfig].filter(Boolean));
	for (const target of targets) {
		if (config.clips.length || config.wheel) target.emotes = config;
		else delete target.emotes;
	}
	return config;
}

/** Built-in or map emote by id. */
export function findEmote(game: any, id: string | null | undefined): EmoteClip | undefined {
	if (!id) return undefined;
	return EMOTE_LIBRARY.find((c) => c.id === id) || getMapEmotes(game).clips.find((c) => c.id === id);
}

/** Emotes the B wheel shows for this map, in order. */
export function wheelEmotes(game: any): EmoteClip[] {
	const config = getMapEmotes(game);
	const ids = config.wheel?.length ? config.wheel : [...DEFAULT_WHEEL_IDS, ...config.clips.map((c) => c.id)];
	return ids
		.map((id) => findEmote(game, id))
		.filter((c): c is EmoteClip => !!c)
		.slice(0, EMOTE_CONFIG_LIMITS.maxWheel);
}

export function newCustomEmoteId(existing: Iterable<string>): string {
	const taken = new Set(existing);
	for (let i = 0; i < 1000; i++) {
		const id = `c_${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
		if (!taken.has(id)) return id;
	}
	return `c_${Math.random().toString(36).slice(2, 10)}`;
}
