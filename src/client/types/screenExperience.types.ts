/**
 * ScreenExperience v1 — reusable loading and transition screen presets.
 *
 * Reuses the phase / track / keyframe timeline model and normalizers from
 * `deathExperience.types.ts` (lanes: camera / world / character / hud / audio),
 * adding screen-specific fields: `kind` (LOADING | TRANSITION), `minDurationMs`,
 * `progressBinding`, and MinIO asset references by id.
 *
 * Everything here is plain JSON. Untrusted data is normalized and bounded.
 */

import {
	DEATH_EXPERIENCE_LIMITS,
	DEATH_EXPERIENCE_TONES,
	DEATH_TRACK_LANES,
	DEFAULT_DEATH_WORLD,
	normalizeDeathPhase,
	normalizeDeathTrack,
	type DeathExperienceTone,
	type DeathPhase,
	type DeathPhaseAdvance,
	type DeathTrack,
	type DeathTrackKeyframe,
	type DeathTrackLane,
	type DeathWorldConfig,
} from "./deathExperience.types";
import { normalizeDeathSky } from "./deathLandscapes";
import { validateMotionJson, type MotionComposition } from "../ui/studio/ViperMotion";

export {
	DEATH_EXPERIENCE_LIMITS,
	DEATH_EXPERIENCE_TONES,
	DEATH_TRACK_LANES,
	DEFAULT_DEATH_WORLD,
	normalizeDeathPhase as normalizeScreenPhase,
	normalizeDeathTrack as normalizeScreenTrack,
};

export type ScreenTrackLane = DeathTrackLane;
export type ScreenTrackKeyframe = DeathTrackKeyframe;
export type ScreenTrack = DeathTrack;
export type ScreenPhaseAdvance = DeathPhaseAdvance;
export type ScreenPhase = DeathPhase;
export type ScreenExperienceTone = DeathExperienceTone;
export type ScreenWorldConfig = DeathWorldConfig;

export const SCREEN_EXPERIENCE_VERSION = 1 as const;

export type ScreenPresetKind = "LOADING" | "TRANSITION";
export const SCREEN_PRESET_KINDS: readonly ScreenPresetKind[] = ["LOADING", "TRANSITION"];

export type ScreenProgressMode = "none" | "bar" | "radial" | "text" | "timeline";
export const SCREEN_PROGRESS_MODES: readonly ScreenProgressMode[] = ["none", "bar", "radial", "text", "timeline"];

export const SCREEN_EXPERIENCE_LIMITS = {
	...DEATH_EXPERIENCE_LIMITS,
	maxMinDurationMs: DEATH_EXPERIENCE_LIMITS.maxPhaseMs,
	maxExtraAssets: 24,
	assetIdMax: 120,
	titleMax: 64,
	subtitleMax: 160,
	labelTemplateMax: 80,
} as const;

export interface ScreenProgressBinding {
	enabled: boolean;
	mode: ScreenProgressMode;
	/** Optional HUD element or track id driven by loading progress (0..1). */
	targetId?: string;
	/** Optional text template, e.g. "Cargando... {percent}%". */
	labelTemplate?: string;
	showPercent?: boolean;
	showStage?: boolean;
}

export interface ScreenAssetRefs {
	backgroundImageAssetId?: string;
	backgroundVideoAssetId?: string;
	logoAssetId?: string;
	musicAssetId?: string;
	sfxAssetId?: string;
	/** Additional asset ids referenced by tracks or custom overlays. */
	extraAssetIds?: string[];
}

export interface ScreenExperienceBasic {
	tone: ScreenExperienceTone;
	palette: { accent: string; background: string };
	title: string;
	subtitle: string;
}

export interface ScreenExperience {
	version: typeof SCREEN_EXPERIENCE_VERSION;
	kind: ScreenPresetKind;
	/** Minimum time in ms the screen stays visible before completing. */
	minDurationMs: number;
	/** How real loading progress (0..1) is bound to the screen. */
	progressBinding: ScreenProgressBinding;
	/** Stored MinIO assets referenced by Asset.id. */
	assets: ScreenAssetRefs;
	basic: ScreenExperienceBasic;
	phases: ScreenPhase[];
	world?: Partial<ScreenWorldConfig>;
	motion?: MotionComposition;
}

/** Slots of `gameConfig.screens` that reference a reusable screen preset by id. */
export type MapScreenPresetSlot = "loadingPresetId" | "transitionInPresetId" | "transitionOutPresetId";

/** Optional reference from a map's `gameConfig.screens` to reusable screen presets. */
export interface MapScreensConfig {
	loadingPresetId?: string;
	transitionInPresetId?: string;
	transitionOutPresetId?: string;
	/**
	 * Optional Viper Motion composition drawn over the game while playing (context "hud").
	 * Presentation only: it reads authorized data and events, never game state.
	 */
	hudMotion?: MotionComposition;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

export function createDefaultScreenExperience(kind: ScreenPresetKind = "LOADING"): ScreenExperience {
	const isLoading = kind === "LOADING";
	return {
		version: SCREEN_EXPERIENCE_VERSION,
		kind,
		minDurationMs: isLoading ? 600 : 400,
		progressBinding: {
			enabled: isLoading,
			mode: isLoading ? "bar" : "none",
			...(isLoading ? { labelTemplate: "Cargando... {percent}%" } : {}),
			showPercent: isLoading,
			showStage: isLoading,
		},
		assets: {},
		basic: {
			tone: "neutral",
			palette: { accent: "#00d2ff", background: "#090b0e" },
			title: isLoading ? "CARGANDO" : "",
			subtitle: isLoading ? "Preparando la experiencia..." : "",
		},
		phases: [
			{
				id: "phase_0",
				name: isLoading ? "Carga" : "Transición",
				advance: { kind: "time", durationMs: isLoading ? 1500 : 600 },
				tracks: [],
			},
		],
	};
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

const PRESET_OR_ASSET_ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i;
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent)$/i;

function num(value: unknown, min: number, max: number, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function cleanText(value: unknown, maxLen: number, fallback: string, allowEmpty = false): string {
	if (typeof value !== "string") return fallback;
	const cleaned = value.replace(CONTROL_RE, "").replace(/\s+/g, " ").trim();
	if (!cleaned) return allowEmpty ? "" : fallback;
	return Array.from(cleaned).slice(0, maxLen).join("");
}

function cleanColor(value: unknown, fallback: string): string {
	return typeof value === "string" && COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

function cleanRefId(value: unknown, maxLen: number = SCREEN_EXPERIENCE_LIMITS.assetIdMax): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	if (!trimmed || trimmed.length > maxLen || !PRESET_OR_ASSET_ID_RE.test(trimmed)) return undefined;
	return trimmed;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function dedupeIds<T extends { id: string }>(items: T[]): T[] {
	const seen = new Set<string>();
	return items.map((item, i) => {
		const next = seen.has(item.id) ? { ...item, id: `${item.id}_${i}` } : item;
		seen.add(next.id);
		return next;
	});
}

export function normalizeScreenPresetKind(value: unknown, fallback: ScreenPresetKind = "LOADING"): ScreenPresetKind {
	if (typeof value !== "string") return fallback;
	const upper = value.trim().toUpperCase();
	return SCREEN_PRESET_KINDS.includes(upper as ScreenPresetKind) ? (upper as ScreenPresetKind) : fallback;
}

export function normalizeScreenProgressBinding(
	raw: unknown,
	fallback: ScreenProgressBinding,
): ScreenProgressBinding {
	if (!isPlainRecord(raw)) return { ...fallback };
	const mode = oneOf(raw.mode, SCREEN_PROGRESS_MODES, fallback.mode);
	const enabled = typeof raw.enabled === "boolean" ? raw.enabled : fallback.enabled;
	const targetId = cleanRefId(raw.targetId, SCREEN_EXPERIENCE_LIMITS.idMax);
	const labelTemplate = raw.labelTemplate === undefined
		? fallback.labelTemplate
		: cleanText(raw.labelTemplate, SCREEN_EXPERIENCE_LIMITS.labelTemplateMax, "", true) || undefined;

	return {
		enabled,
		mode,
		...(targetId ? { targetId } : {}),
		...(labelTemplate ? { labelTemplate } : {}),
		...(typeof raw.showPercent === "boolean"
			? { showPercent: raw.showPercent }
			: fallback.showPercent !== undefined
				? { showPercent: fallback.showPercent }
				: {}),
		...(typeof raw.showStage === "boolean"
			? { showStage: raw.showStage }
			: fallback.showStage !== undefined
				? { showStage: fallback.showStage }
				: {}),
	};
}

export function normalizeScreenAssetRefs(raw: unknown): ScreenAssetRefs {
	if (!isPlainRecord(raw)) return {};
	const out: ScreenAssetRefs = {};

	const backgroundImageAssetId = cleanRefId(raw.backgroundImageAssetId);
	if (backgroundImageAssetId) out.backgroundImageAssetId = backgroundImageAssetId;

	const backgroundVideoAssetId = cleanRefId(raw.backgroundVideoAssetId);
	if (backgroundVideoAssetId) out.backgroundVideoAssetId = backgroundVideoAssetId;

	const logoAssetId = cleanRefId(raw.logoAssetId);
	if (logoAssetId) out.logoAssetId = logoAssetId;

	const musicAssetId = cleanRefId(raw.musicAssetId);
	if (musicAssetId) out.musicAssetId = musicAssetId;

	const sfxAssetId = cleanRefId(raw.sfxAssetId);
	if (sfxAssetId) out.sfxAssetId = sfxAssetId;

	if (Array.isArray(raw.extraAssetIds)) {
		const seen = new Set<string>();
		const extras: string[] = [];
		for (const item of raw.extraAssetIds) {
			if (extras.length >= SCREEN_EXPERIENCE_LIMITS.maxExtraAssets) break;
			const id = cleanRefId(item);
			if (id && !seen.has(id)) {
				seen.add(id);
				extras.push(id);
			}
		}
		if (extras.length > 0) out.extraAssetIds = extras;
	}

	return out;
}

function normalizeScreenBasic(raw: unknown, fallback: ScreenExperienceBasic): ScreenExperienceBasic {
	if (!isPlainRecord(raw)) {
		return {
			...fallback,
			palette: { ...fallback.palette },
		};
	}
	const rawPalette = isPlainRecord(raw.palette) ? raw.palette : undefined;
	return {
		tone: oneOf(raw.tone, DEATH_EXPERIENCE_TONES, fallback.tone),
		palette: {
			accent: cleanColor(rawPalette?.accent, fallback.palette.accent),
			background: cleanColor(rawPalette?.background, fallback.palette.background),
		},
		title: cleanText(raw.title, SCREEN_EXPERIENCE_LIMITS.titleMax, fallback.title, true),
		subtitle: cleanText(raw.subtitle, SCREEN_EXPERIENCE_LIMITS.subtitleMax, fallback.subtitle, true),
	};
}

function normalizePartialWorld(raw: unknown): Partial<ScreenWorldConfig> | undefined {
	if (!isPlainRecord(raw)) return undefined;
	const out: Partial<ScreenWorldConfig> = {};
	if (typeof raw.timeScale === "number") out.timeScale = num(raw.timeScale, 0, 1, 1);
	if (typeof raw.desaturate === "number") out.desaturate = num(raw.desaturate, 0, 1, 0);
	if (typeof raw.freezeMs === "number") out.freezeMs = Math.round(num(raw.freezeMs, 0, 5000, 0));
	const sky = normalizeDeathSky(raw.sky);
	if (sky) out.sky = sky;
	return Object.keys(out).length > 0 ? out : undefined;
}

export function normalizeScreenExperience(
	raw: unknown,
	fallback?: ScreenExperience,
): ScreenExperience {
	const rawObj = isPlainRecord(raw) ? raw : null;
	const kind = normalizeScreenPresetKind(rawObj?.kind, fallback?.kind ?? "LOADING");
	const base = fallback ?? createDefaultScreenExperience(kind);

	if (!rawObj) {
		return {
			...base,
			kind,
			progressBinding: { ...base.progressBinding },
			assets: normalizeScreenAssetRefs(base.assets),
			basic: { ...base.basic, palette: { ...base.basic.palette } },
			phases: base.phases.map((p, i) => normalizeDeathPhase(p, i)).filter((p): p is ScreenPhase => p !== null),
		};
	}

	let phases: ScreenPhase[];
	if (Array.isArray(rawObj.phases)) {
		const normalizedPhases = rawObj.phases
			.slice(0, SCREEN_EXPERIENCE_LIMITS.maxPhases)
			.map((phase, index) => normalizeDeathPhase(phase, index))
			.filter((phase): phase is ScreenPhase => phase !== null);
		phases = normalizedPhases.length > 0
			? dedupeIds(normalizedPhases)
			: (rawObj.phases.length === 0 ? [] : base.phases);
	} else {
		phases = base.phases;
	}

	const world = normalizePartialWorld(rawObj.world);

	let motion: MotionComposition | undefined;
	if (rawObj.motion !== undefined) {
		try {
			const motionContext = kind === "LOADING" ? "loading" : "transition";
			const result = validateMotionJson(rawObj.motion, { context: motionContext });
			if (result.composition && result.errors.length === 0) {
				motion = result.composition;
			} else {
				console.warn("[Screens] Composición Viper Motion ignorada:", result.errors);
			}
		} catch (err) {
			console.warn("[Screens] Composición Viper Motion ignorada:", err);
		}
	}

	return {
		version: SCREEN_EXPERIENCE_VERSION,
		kind,
		minDurationMs: Math.round(num(rawObj.minDurationMs, 0, SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs, base.minDurationMs)),
		progressBinding: normalizeScreenProgressBinding(rawObj.progressBinding, base.progressBinding),
		assets: normalizeScreenAssetRefs(rawObj.assets),
		basic: normalizeScreenBasic(rawObj.basic, base.basic),
		phases,
		...(world ? { world } : {}),
		...(motion ? { motion } : {}),
	};
}

/** Collects all unique MinIO asset ids referenced by a ScreenExperience. */
export function extractScreenAssetIds(experience: ScreenExperience): string[] {
	const refs = experience.assets;
	const ids = new Set<string>();
	if (refs.backgroundImageAssetId) ids.add(refs.backgroundImageAssetId);
	if (refs.backgroundVideoAssetId) ids.add(refs.backgroundVideoAssetId);
	if (refs.logoAssetId) ids.add(refs.logoAssetId);
	if (refs.musicAssetId) ids.add(refs.musicAssetId);
	if (refs.sfxAssetId) ids.add(refs.sfxAssetId);
	if (Array.isArray(refs.extraAssetIds)) {
		for (const id of refs.extraAssetIds) {
			if (id) ids.add(id);
		}
	}
	return Array.from(ids);
}

/**
 * Normalizes optional map-level screen preset references (`gameConfig.screens`).
 * Existing maps without `screens` yield `{}` and continue loading unchanged.
 */
export function normalizeMapScreensConfig(raw: unknown): MapScreensConfig {
	if (!isPlainRecord(raw)) return {};
	const out: MapScreensConfig = {};

	const loadingPresetId = cleanRefId(raw.loadingPresetId);
	if (loadingPresetId) out.loadingPresetId = loadingPresetId;

	const transitionInPresetId = cleanRefId(raw.transitionInPresetId);
	if (transitionInPresetId) out.transitionInPresetId = transitionInPresetId;

	const transitionOutPresetId = cleanRefId(raw.transitionOutPresetId);
	if (transitionOutPresetId) out.transitionOutPresetId = transitionOutPresetId;

	// An invalid HUD composition is dropped (the map keeps loading); the server rejects it on save.
	if (raw.hudMotion !== undefined && raw.hudMotion !== null) {
		const checked = validateMotionJson(raw.hudMotion, { context: "hud" });
		if (checked.composition) out.hudMotion = checked.composition;
	}

	return out;
}
