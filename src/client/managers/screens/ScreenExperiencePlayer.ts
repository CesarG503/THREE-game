/**
 * ScreenExperiencePlayer — plays loading and transition ScreenExperience presets
 * by composing `DeathExperiencePlayer` (phase/advance/cleanup lifecycle) and
 * `DeathHudRuntime` (progress bar, radial ring, HUD keyframes).
 *
 * Works as a standalone overlay even when no `Game` instance exists yet:
 *   - Without an active `Game`, only `hud` and `audio` track lanes run;
 *     `camera`, `world`, and `character` lanes (and world overrides) are ignored.
 *   - Supports background image/video, logo, and audio assets referenced by id
 *     (resolved via `ASSET_PUBLIC_BASE_URL` or `/api/assets/:id/file`).
 *   - Enforces `minDurationMs` for both transitions and loading screens.
 *   - Never throws into callers on missing/broken presets or media; logs and
 *     continues cleanly.
 */

import {
	DEATH_EXPERIENCE_VERSION,
	DEFAULT_DEATH_WORLD,
	type DeathExperience,
	type DeathWorldConfig,
} from "../../types/deathExperience.types";
import type { DeathScreenKeyframe, DeathState } from "../../types/experienceMode.types";
import {
	normalizeScreenExperience,
	type ScreenExperience,
	type ScreenPhase,
	type ScreenProgressBinding,
	type ScreenTrack,
	type ScreenTrackKeyframe,
	type ScreenTrackLane,
} from "../../types/screenExperience.types";
import {
	DeathExperiencePlayer,
	type DeathPlayerEvent,
	type DeathPlayerHost,
} from "../death/DeathExperiencePlayer";
import {
	applyHudFrame,
	buildProgressBar,
	buildRadialTimer,
	hudKeyframesDuration,
	playHudKeyframes,
	sampleHudKeyframes,
	type HudClock,
	type HudLiveWidget,
} from "../../ui/deathScreen/DeathHudRuntime";
import { getAssetFileUrl, getScreenPreset, type PlatformScreenPreset } from "../../platform/api";
import { createScreenTemplate, isScreenTemplateId } from "../../ui/screens/ScreenTemplates";
import { sanitizeColor, sanitizeText } from "../../utils/sanitize";
import { releaseGameHud, suppressGameHud } from "../../ui/hudSuppression";
import { ensureViperTheme } from "../../ui/viperTheme";
import { createMotionRenderer, type MotionRenderer } from "../../ui/studio/MotionCompositionRenderer";
import { MOTION_LIMITS, getMotionPhaseDuration, splitMotionTimeline } from "../../ui/studio/ViperMotion";
import { cancelMotionExitSnapshots } from "../../ui/studio/MotionTimeline";

export type ScreenPlaybackRole = "loading" | "transition_in" | "transition_out";

export interface ScreenContext {
	mapId?: string;
	mapName?: string;
	fromMapName?: string;
	toMapName?: string;
	mode?: string;
	roomId?: string;
}

export interface ScreenProgressUpdate {
	/** 0..1 when measurable, or null/undefined for indeterminate progress. */
	progress?: number | null;
	/** Optional human-readable loading stage text. */
	stage?: string;
}

export interface ScreenProgressState {
	/** Clamped 0..1 when determinate, null when indeterminate. */
	value: number | null;
	indeterminate: boolean;
	/** Rounded 0..100 when determinate, null when indeterminate. */
	percent: number | null;
	stage: string;
	label: string;
}

export interface ScreenPlayerHost {
	now(): number;
	schedule(fn: () => void, ms: number): () => void;
	runPhase?(phase: ScreenPhase, tracks: ScreenTrack[], info: { hasActiveGame: boolean }): (() => void) | void;
	applyWorld?(world: DeathWorldConfig): void;
	hudClock?: HudClock;
}

export interface ScreenExperiencePlayerOptions {
	role?: ScreenPlaybackRole;
	context?: ScreenContext;
	/** Optional active Game instance. When omitted, camera/world/character lanes are ignored. */
	game?: any;
	/** Optional DOM mount container (defaults to `document.body`). */
	container?: HTMLElement | null;
	reduceMotion?: boolean;
	resolveAssetUrl?: (assetId: string) => string;
	onWorld?: (world: DeathWorldConfig) => void;
	onPhaseChange?: (phase: ScreenPhase | null, index: number) => void;
	onProgressChange?: (state: ScreenProgressState) => void;
	onComplete?: () => void;
	host?: Partial<ScreenPlayerHost>;
}

export interface ResolveScreenPresetOptions {
	mapId?: string | null;
	fetchPreset?: (
		identifier: string,
		options?: { mapId?: string },
	) => Promise<PlatformScreenPreset | ScreenExperience | null>;
}

// ---------------------------------------------------------------------------
// Pure helpers (reused by runtime and directly testable without DOM)
// ---------------------------------------------------------------------------

/** Resolves a stored MinIO asset id via ASSET_PUBLIC_BASE_URL (when set) or `/api/assets/:id/file`. */
export function resolveScreenAssetUrl(
	assetId: string,
	envOverride?: { assetPublicBaseUrl?: string | null },
): string {
	const envBase =
		envOverride?.assetPublicBaseUrl !== undefined
			? envOverride.assetPublicBaseUrl
			: ((import.meta as any)?.env?.VITE_ASSET_PUBLIC_BASE_URL ||
				(import.meta as any)?.env?.ASSET_PUBLIC_BASE_URL);

	if (typeof envBase === "string" && envBase.trim()) {
		return `${envBase.trim().replace(/\/+$/, "")}/${encodeURIComponent(assetId)}`;
	}
	return getAssetFileUrl(assetId);
}

/** Resolves the effective lane of a ScreenTrack when `track.lane` is omitted. */
export function resolveTrackLane(track: ScreenTrack): ScreenTrackLane {
	if (track.lane) return track.lane;
	const id = track.moduleId || "";
	if (id.startsWith("hud_") || id.startsWith("tr_") || id.startsWith("screen_")) return "hud";
	if (id.startsWith("audio_")) return "audio";
	if (id.startsWith("cam_")) return "camera";
	if (id.startsWith("char_")) return "character";
	return "world";
}

/**
 * Filters tracks for a phase:
 * - Always drops disabled tracks.
 * - Without an active Game, keeps ONLY `hud` and `audio` lanes (ignores `camera`, `world`, `character`).
 * - With `reduceMotion`, drops `camera` tracks.
 */
export function filterScreenPhaseTracks(
	tracks: readonly ScreenTrack[],
	hasActiveGame: boolean,
	reduceMotion = false,
): ScreenTrack[] {
	return tracks.filter((track) => {
		if (!track.enabled) return false;
		const lane = resolveTrackLane(track);
		if (!hasActiveGame && lane !== "hud" && lane !== "audio") return false;
		if (reduceMotion && lane === "camera") return false;
		return true;
	});
}

/** Adapts a v1 ScreenExperience into the v3 DeathExperience shape consumed by DeathExperiencePlayer. */
export function screenToDeathExperience(screen: ScreenExperience): DeathExperience {
	return {
		version: DEATH_EXPERIENCE_VERSION,
		basic: {
			tone: screen.basic.tone,
			palette: { ...screen.basic.palette },
			title: screen.basic.title,
			message: screen.basic.subtitle,
			showKiller: false,
			stats: [],
		},
		phases: screen.phases,
		world: { ...DEFAULT_DEATH_WORLD, ...(screen.world ?? {}) },
		actions: [],
	};
}

/** Replaces screen tokens (`{map_name}`, `{mode}`, `{room_id}`, `{percent}`, `{stage}`) and sanitizes text. */
export function formatScreenText(
	template: string,
	context: ScreenContext = {},
	progress?: { percent: number | null; stage?: string },
): string {
	if (!template) return "";
	const mapName = sanitizeText(context.mapName, 64, "");
	const mode = sanitizeText(context.mode, 32, "");
	const roomId = sanitizeText(context.roomId, 64, "");
	const stage = sanitizeText(progress?.stage, 96, "");
	const pct = progress?.percent ?? null;

	let out = template
		.replace(/\{map_name\}/gi, mapName)
		.replace(/\{mode\}/gi, mode)
		.replace(/\{room_id\}/gi, roomId)
		.replace(/\{stage\}/gi, stage);

	if (pct !== null) {
		out = out.replace(/\{percent\}/gi, String(pct));
	} else {
		out = out.replace(/\{percent\}\s*%/gi, "").replace(/\{percent\}/gi, "");
	}

	return sanitizeText(out, 160, "");
}

/** Computes a normalized ScreenProgressState from a progress update and binding config. */
export function computeProgressState(
	binding: ScreenProgressBinding,
	update: ScreenProgressUpdate,
	context: ScreenContext = {},
): ScreenProgressState {
	const raw = update.progress;
	const hasNumber = typeof raw === "number" && Number.isFinite(raw);
	const value = hasNumber ? Math.max(0, Math.min(1, raw)) : null;
	const indeterminate = value === null;
	const percent = value === null ? null : Math.round(value * 100);
	const stage = sanitizeText(update.stage, 96, "");

	let label = "";
	if (binding.labelTemplate) {
		label = formatScreenText(binding.labelTemplate, context, { percent, stage });
	} else if (binding.showPercent !== false && percent !== null) {
		label = `${percent}%`;
	} else if (indeterminate) {
		label = "Cargando...";
	}

	return {
		value,
		indeterminate,
		percent,
		stage,
		label,
	};
}

const BEZIER_EASING_RE = /^cubicBezier\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/i;

function parseHudBezier(easing: string | undefined): [number, number, number, number] | undefined {
	if (!easing) return undefined;
	const m = BEZIER_EASING_RE.exec(easing.trim());
	if (!m) return undefined;
	const nums = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
	if (nums.some((n) => !Number.isFinite(n))) return undefined;
	return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

function trackKeyframesToHudKeyframes(
	keyframes: readonly ScreenTrackKeyframe[],
	reverseOpacity: boolean,
): DeathScreenKeyframe[] {
	const numeric: DeathScreenKeyframe[] = [];
	for (const kf of keyframes) {
		if (typeof kf.value !== "number" || !Number.isFinite(kf.value)) continue;
		const prop = kf.property.startsWith("hud.") ? kf.property.slice(4) : kf.property;
		if (prop !== "opacity" && prop !== "x" && prop !== "y" && prop !== "scale" && prop !== "rotation") continue;
		const bezierCurve = parseHudBezier(kf.easing);
		numeric.push({
			time: kf.time,
			property: prop,
			value: kf.value,
			easing: kf.easing,
			...(bezierCurve ? { bezierCurve } : {}),
		});
	}
	numeric.sort((a, b) => (a.time || 0) - (b.time || 0));
	if (!reverseOpacity) return numeric;

	const opacityKeys = numeric.filter((k) => k.property === "opacity").sort((a, b) => a.time - b.time);
	if (opacityKeys.length < 2) return numeric;
	const reversedValues = opacityKeys.map((k) => k.value).reverse();
	let opIdx = 0;
	return numeric.map((k) => {
		if (k.property !== "opacity") return k;
		const nextVal = reversedValues[opIdx++];
		return nextVal !== undefined ? { ...k, value: nextVal } : k;
	});
}

function createMinimalRadialDeathState(): DeathState {
	return {
		cause: "logic",
		willRespawn: true,
		respawnDelay: 1,
		remainingRespawns: -1,
		activeMode: {} as any,
	};
}

// ---------------------------------------------------------------------------
// Lazy CompositionEngine bridge (kept out of initial bundle & headless tests)
// ---------------------------------------------------------------------------

interface LazyCompositionRuntime {
	CompositionEngine: typeof import("../../dev/death-lab/studio/CompositionEngine").CompositionEngine;
	registry: import("../../dev/death-lab/studio/ModuleRegistry").ModuleRegistry;
	audio: import("../../dev/death-lab/DeathLabAudio").DeathLabAudio;
}

let cachedCompositionRuntime: Promise<LazyCompositionRuntime> | null = null;

function loadCompositionRuntime(): Promise<LazyCompositionRuntime> {
	if (!cachedCompositionRuntime) {
		cachedCompositionRuntime = Promise.all([
			import("../../dev/death-lab/studio/CompositionEngine"),
			import("../../dev/death-lab/studio/ModuleRegistry"),
			import("../../dev/death-lab/studio/BuiltinModules"),
			import("../../dev/death-lab/DeathLabAudio"),
		]).then(([engineMod, regMod, builtinsMod, audioMod]) => {
			const registry = new regMod.ModuleRegistry();
			registry.registerAll(builtinsMod.ALL_BUILTIN_MODULES);
			return {
				CompositionEngine: engineMod.CompositionEngine,
				registry,
				audio: new audioMod.DeathLabAudio(),
			};
		});
	}
	return cachedCompositionRuntime;
}

function createOverlayOnlyStage(): any {
	const noopVec = { x: 0, y: 0, z: 0 };
	return {
		root: { background: null, fog: null },
		camera: {
			fov: 60,
			position: { ...noopVec, set() {}, copy() {} },
			rotation: { ...noopVec, set() {} },
			quaternion: { copy() {} },
			lookAt() {},
			updateProjectionMatrix() {},
			rotateZ() {},
		},
		cameraTarget: { ...noopVec, set() {}, copy() {} },
		anchor: noopVec,
		victimRig: {
			root: { position: { ...noopVec }, rotation: { ...noopVec } },
			pelvis: { position: { ...noopVec }, rotation: { ...noopVec } },
			materials: {},
			setPose() {},
		},
		fx: {},
		spawnTemp: () => () => {},
	};
}

/**
 * How long the engine lets a transition-out composition cover the screen before it changes map.
 * This is not a creative limit: the animation keeps playing over the change; only the wait is capped.
 */
export const MOTION_COVER_BUDGET_MS = 2500;

const INDETERMINATE_STYLE_ID = "viper-screen-player-styles";

function ensureScreenPlayerStyles(): void {
	if (typeof document === "undefined") return;
	if (document.getElementById(INDETERMINATE_STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = INDETERMINATE_STYLE_ID;
	style.textContent = `
		@keyframes viperScreenIndeterminate {
			0% { transform: translateX(-100%); }
			100% { transform: translateX(350%); }
		}
		.viper-screen-progress-bar[data-indeterminate="true"] .viper-death-progress-fill {
			width: 32% !important;
			transition: none !important;
			animation: viperScreenIndeterminate 1.2s ease-in-out infinite;
		}
		@media (prefers-reduced-motion: reduce) {
			.viper-screen-progress-bar[data-indeterminate="true"] .viper-death-progress-fill {
				animation: none !important;
				width: 100% !important;
				opacity: 0.45;
			}
		}
	`;
	document.head?.appendChild(style);
}

// ---------------------------------------------------------------------------
// ScreenExperiencePlayer
// ---------------------------------------------------------------------------

export class ScreenExperiencePlayer {
	readonly experience: ScreenExperience;
	readonly role: ScreenPlaybackRole;
	readonly hasActiveGame: boolean;

	private context: ScreenContext;
	private readonly game: any;
	private readonly container: HTMLElement | null;
	private readonly reduceMotion: boolean;
	private readonly resolveAssetUrl: (assetId: string) => string;
	private readonly onWorld?: (world: DeathWorldConfig) => void;
	private readonly onPhaseChange?: (phase: ScreenPhase | null, index: number) => void;
	private readonly onProgressChange?: (state: ScreenProgressState) => void;
	private readonly onComplete?: () => void;
	private readonly runtimeHost: ScreenPlayerHost;
	private readonly deathPlayer: DeathExperiencePlayer;

	private started = false;
	private disposed = false;
	private completed = false;
	private readyToFinish = false;
	private phasesFinished = false;
	private suppressedHud = false;
	private startedAt = 0;
	private cancelMinDurationTimer: (() => void) | null = null;
	private cancelCoverDeadline: (() => void) | null = null;
	private completionWaiters: Array<() => void> = [];
	private finishPromise: Promise<void> | null = null;
	private cancelHandoff: (() => void) | null = null;

	private overlayEl: HTMLDivElement | null = null;
	private hudTracksLayerEl: HTMLDivElement | null = null;
	private progressBarEl: HTMLDivElement | null = null;
	private progressWidget: HudLiveWidget | null = null;
	private progressLabelEl: HTMLElement | null = null;
	private progressStageEl: HTMLElement | null = null;
	private radialTextEl: HTMLElement | null = null;
	private videoEl: HTMLVideoElement | null = null;
	private audioElements: HTMLAudioElement[] = [];
	private hudKeyframesCancels: Array<() => void> = [];
	private timelineEngines: Array<{ seek(ms: number): void; getDuration(): number }> = [];
	private timelineKeyframes: Array<{ node: HTMLElement; keyframes: DeathScreenKeyframe[]; base: { transform: string; opacity: number } }> = [];
	private activeTakeover: { release(): void } | null = null;
	private activeStage: { dispose(): void } | null = null;
	private motionRenderer: MotionRenderer | null = null;
	private readonly effectiveMinDurationMs: number;

	private currentProgress: ScreenProgressState;

	constructor(rawExperience: unknown, options: ScreenExperiencePlayerOptions = {}) {
		this.experience = normalizeScreenExperience(rawExperience);
		this.role = options.role ?? (this.experience.kind === "LOADING" ? "loading" : "transition_out");
		this.context = { ...(options.context ?? {}) };
		this.game = options.game ?? null;
		this.hasActiveGame = Boolean(this.game);
		this.container = options.container ?? null;
		this.reduceMotion = options.reduceMotion === true || this.detectReducedMotion();
		this.resolveAssetUrl = options.resolveAssetUrl ?? ((assetId) => resolveScreenAssetUrl(assetId));
		this.onWorld = options.onWorld;
		this.onPhaseChange = options.onPhaseChange;
		this.onProgressChange = options.onProgressChange;
		this.onComplete = options.onComplete;

		this.effectiveMinDurationMs = this.computeEffectiveMinDurationMs();

		this.runtimeHost = {
			now: options.host?.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now())),
			schedule:
				options.host?.schedule ??
				((fn, ms) => {
					const id = setTimeout(fn, ms);
					return () => clearTimeout(id);
				}),
			runPhase: options.host?.runPhase,
			applyWorld: options.host?.applyWorld,
			hudClock: options.host?.hudClock,
		};

		this.currentProgress = computeProgressState(
			this.experience.progressBinding,
			{ progress: null, stage: "" },
			this.context,
		);

		const deathHost: DeathPlayerHost = {
			runPhase: (phase) => this.handleRunPhase(phase),
			applyWorld: (world) => this.handleApplyWorld(world),
			schedule: (fn, ms) => this.runtimeHost.schedule(fn, ms),
			onPhaseChange: (phase, index) => this.handlePhaseChange(phase, index),
		};

		this.deathPlayer = new DeathExperiencePlayer(
			screenToDeathExperience(this.experience),
			deathHost,
			{ respawnDelayMs: this.effectiveMinDurationMs, reduceMotion: this.reduceMotion },
		);
	}

	private computeEffectiveMinDurationMs(): number {
		const base = this.experience.minDurationMs;
		if (this.role !== "transition_out" || !this.experience.motion) {
			return base;
		}
		// The map change waits for the cover animation, but never longer than the engine budget.
		const { enter } = splitMotionTimeline(this.experience.motion.timeline || []);
		return Math.min(Math.max(base, getMotionPhaseDuration(enter, this.experience.motion.labels) / (this.experience.motion.speed ?? 1)), MOTION_COVER_BUDGET_MS);
	}

	get isStarted(): boolean {
		return this.started;
	}

	get isDisposed(): boolean {
		return this.disposed;
	}

	get isCompleted(): boolean {
		return this.completed;
	}

	get phaseIndex(): number {
		return this.deathPlayer.phaseIndex;
	}

	get currentPhase(): ScreenPhase | null {
		return this.deathPlayer.currentPhase;
	}

	get progressState(): ScreenProgressState {
		return { ...this.currentProgress };
	}

	get overlayElement(): HTMLDivElement | null {
		return this.overlayEl;
	}

	/** Remaining milliseconds before `minDurationMs` is satisfied. */
	getRemainingMinDurationMs(): number {
		if (!this.started) return this.effectiveMinDurationMs;
		const elapsed = Math.max(0, this.runtimeHost.now() - this.startedAt);
		return Math.max(0, this.effectiveMinDurationMs - elapsed);
	}

	start(options: { previous?: ScreenExperiencePlayer } = {}): void {
		if (this.started || this.disposed) return;
		this.started = true;
		this.startedAt = this.runtimeHost.now();

		cancelDetachedScreenExits();
		cancelMotionExitSnapshots();
		this.mountOverlay();
		this.motionRenderer?.start({ covered: this.role === "transition_in" });
		// A held transition-out hands the screen over with the same short crossfade as loading → transition-in,
		// instead of a hard cut. Only one presentation owns the screen once the crossfade ends.
		const held = takeHeldScreen();
		if (held && held !== this && options.previous && held !== options.previous) held.dispose();
		if (held && held !== this && !options.previous) options = { ...options, previous: held };
		this.startAudioAssets();
		this.applyProgressToDom(this.currentProgress);

		this.deathPlayer.start();
		if (this.role === "transition_out") {
			this.cancelCoverDeadline = this.runtimeHost.schedule(() => this.markCompleted(), MOTION_COVER_BUDGET_MS);
		}
		const previous = options.previous;
		if (previous && previous !== this) {
			const overlay = this.overlayEl;
			const old = previous.overlayElement;
			if (!this.reduceMotion && overlay?.animate && old?.animate) {
				const incoming = overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: "both" });
				const outgoing = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "both" });
				let finished = false;
				const cleanup = () => {
					if (finished) return;
					finished = true;
					incoming.cancel(); outgoing.cancel(); previous.dispose(); this.cancelHandoff = null;
				};
				this.cancelHandoff = cleanup;
				void incoming.finished.then(cleanup, cleanup);
			} else previous.dispose();
		}
	}

	/** Context variables known to this screen. Missing data stays missing: the renderer shows its fallback. */
	private motionVariables(): Record<string, string> {
		const variables: Record<string, string> = {};
		if (this.context.mapName) variables.map_name = this.context.mapName;
		if (this.context.mode) variables.mode = this.context.mode;
		const fromMap = this.context.fromMapName ?? this.context.mapName;
		if (fromMap) variables.from_map = fromMap;
		if (this.context.toMapName) variables.to_map = this.context.toMapName;
		return variables;
	}

	/** Real data that arrives after the screen started (e.g. the destination name during a transition-out). */
	updateContext(next: Partial<ScreenContext>): void {
		if (this.disposed) return;
		this.context = { ...this.context, ...next };
		this.motionRenderer?.setVariables(this.motionVariables());
	}

	/** Forwards signal/data/input events to the composed DeathExperiencePlayer. */
	notify(event: DeathPlayerEvent): void {
		if (this.disposed) return;
		this.deathPlayer.notify(event);
	}

	/** Updates loading progress (0..1 for determinate, null/undefined for indeterminate). */
	setProgress(update: number | null | undefined | ScreenProgressUpdate): void {
		if (this.disposed) return;
		const normalized: ScreenProgressUpdate =
			update == null || typeof update === "number"
				? { progress: typeof update === "number" ? update : null, stage: this.currentProgress.stage }
				: update;

		const next = computeProgressState(this.experience.progressBinding, normalized, this.context);
		this.currentProgress = next;
		this.applyProgressToDom(next);
		this.onProgressChange?.({ ...next });
	}

	/** Resolves once the screen completes (after phases/finish AND `minDurationMs`), or on `dispose()`. */
	waitForCompletion(): Promise<void> {
		if (this.completed || this.disposed) return Promise.resolve();
		return new Promise<void>((resolve) => {
			this.completionWaiters.push(resolve);
		});
	}

	/** Starts playback, awaits completion (respecting `minDurationMs`), and disposes unless `autoDispose: false`. */
	async play(opts: { autoDispose?: boolean } = {}): Promise<void> {
		if (this.disposed) return;
		if (!this.started) this.start();
		await this.waitForCompletion();
		if (opts.autoDispose !== false && !this.disposed) {
			if (this.role !== "transition_out") {
				void this.detachForMotionExit();
			}
			this.dispose();
		}
	}

	/**
	 * Marks a LOADING screen as finished loading, waits any remaining `minDurationMs`,
	 * and disposes unless `autoDispose: false`. Safe to call on TRANSITION screens too.
	 */
	finish(opts: { autoDispose?: boolean } = {}): Promise<void> {
		if (this.finishPromise) return this.finishPromise;

		this.finishPromise = (async () => {
			if (this.disposed) return;
			this.readyToFinish = true;

			if (!this.started) {
				this.markCompleted();
				if (opts.autoDispose !== false) this.dispose();
				return;
			}

			if (this.experience.progressBinding.enabled) {
				this.setProgress({ progress: 1, stage: this.currentProgress.stage });
			}

			this.scheduleCompletionAfterMinDuration();
			await this.waitForCompletion();
			if (opts.autoDispose !== false && !this.disposed) {
				if (this.role !== "transition_out") {
					void this.detachForMotionExit();
				}
				this.dispose();
			}
		})();

		return this.finishPromise;
	}

	/**
	 * @internal Hands the overlay to the composition's exit animation and returns at once: the engine
	 * never waits for an exit. Input and the game HUD are released before the exit starts, and the
	 * overlay removes itself when the exit ends (with the composition length as a safety net).
	 */
	public detachForMotionExit(): Promise<void> {
		const renderer = this.motionRenderer;
		const overlay = this.overlayEl;
		if (!renderer || !overlay || this.disposed) return Promise.resolve();
		this.motionRenderer = null;
		this.overlayEl = null;
		const video = this.videoEl;
		this.videoEl = null;
		overlay.style.pointerEvents = "none";
		delete overlay.dataset.blocksInput;
		overlay.removeAttribute("aria-live");
		if (this.suppressedHud) {
			releaseGameHud("screen");
			this.suppressedHud = false;
		}
		return new Promise<void>((resolve) => {
			let done = false;
			const cleanup = () => {
				if (done) return;
				done = true;
				clearTimeout(safety);
				detachedScreenExits.delete(cleanup);
				try {
					renderer.dispose();
				} catch {}
				try {
					video?.pause();
					video?.removeAttribute("src");
				} catch {}
				overlay.remove();
				resolve();
			};
			const safety = setTimeout(cleanup, MOTION_LIMITS.durationMs + 1000);
			detachedScreenExits.add(cleanup);
			renderer.playExit().then(cleanup, cleanup);
		});
	}

	/** Cleanly tears down timers, DeathExperiencePlayer, HUD animations, media, and DOM overlay. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.cancelCoverDeadline?.();
		this.cancelCoverDeadline = null;
		this.cancelHandoff?.();

		this.cancelMinDurationTimer?.();
		this.cancelMinDurationTimer = null;

		this.deathPlayer.stop();

		for (const cancel of this.hudKeyframesCancels.splice(0)) {
			try {
				cancel();
			} catch (err) {
				console.warn("[ScreenExperiencePlayer] HUD animation cleanup failed:", err);
			}
		}

		this.timelineEngines = [];
		this.timelineKeyframes = [];

		if (this.activeTakeover) {
			try {
				this.activeTakeover.release();
			} catch {}
			this.activeTakeover = null;
		}

		if (this.activeStage) {
			try {
				this.activeStage.dispose();
			} catch {}
			this.activeStage = null;
		}

		if (this.videoEl) {
			try {
				this.videoEl.pause();
				this.videoEl.removeAttribute("src");
				this.videoEl.load?.();
			} catch {}
			this.videoEl = null;
		}

		for (const audio of this.audioElements.splice(0)) {
			try {
				audio.pause();
				audio.src = "";
			} catch {}
		}

		if (this.motionRenderer) {
			try {
				this.motionRenderer.dispose();
			} catch {}
			this.motionRenderer = null;
		}

		if (this.overlayEl) {
			try {
				this.overlayEl.remove();
			} catch {}
			this.overlayEl = null;
		}
		if (this.suppressedHud) {
			releaseGameHud("screen");
			this.suppressedHud = false;
		}
		this.hudTracksLayerEl = null;
		this.progressBarEl = null;
		this.progressWidget = null;
		this.progressLabelEl = null;
		this.progressStageEl = null;
		this.radialTextEl = null;

		this.flushCompletionWaiters();
	}

	// ---------------------------------------------------------------------------
	// Internal lifecycle (wired to DeathExperiencePlayer)
	// ---------------------------------------------------------------------------

	private handleApplyWorld(world: DeathWorldConfig): void {
		if (!this.hasActiveGame) return;
		this.runtimeHost.applyWorld?.(world);
		this.onWorld?.(world);
	}

	private handlePhaseChange(phase: ScreenPhase | null, index: number): void {
		this.onPhaseChange?.(phase, index);
		if (phase === null && index >= this.experience.phases.length && !this.disposed) {
			this.phasesFinished = true;
			if (this.experience.kind === "TRANSITION" || this.readyToFinish) {
				this.scheduleCompletionAfterMinDuration();
			}
		}
	}

	private scheduleCompletionAfterMinDuration(): void {
		if (this.completed || this.disposed) return;
		if (this.experience.kind === "LOADING" && !this.readyToFinish) return;
		if (this.experience.kind === "TRANSITION" && !this.phasesFinished && !this.readyToFinish) return;

		const remaining = this.getRemainingMinDurationMs();
		if (remaining <= 0) {
			this.markCompleted();
			return;
		}
		if (this.cancelMinDurationTimer) return;
		this.cancelMinDurationTimer = this.runtimeHost.schedule(() => {
			this.cancelMinDurationTimer = null;
			if (!this.disposed) this.markCompleted();
		}, remaining);
	}

	private markCompleted(): void {
		if (this.completed) return;
		this.completed = true;
		this.cancelMinDurationTimer?.();
		this.cancelMinDurationTimer = null;
		try {
			this.onComplete?.();
		} catch (err) {
			console.warn("[ScreenExperiencePlayer] onComplete failed:", err);
		}
		this.flushCompletionWaiters();
	}

	private flushCompletionWaiters(): void {
		const waiters = this.completionWaiters.splice(0);
		for (const resolve of waiters) {
			resolve();
		}
	}

	private handleRunPhase(phase: ScreenPhase): (() => void) | void {
		const tracks = filterScreenPhaseTracks(phase.tracks, this.hasActiveGame, this.reduceMotion);
		if (this.runtimeHost.runPhase) {
			return this.runtimeHost.runPhase(phase, tracks, { hasActiveGame: this.hasActiveGame });
		}
		if (tracks.length === 0) return;

		const cleanups: Array<() => void> = [];
		const engineTracks: ScreenTrack[] = [];

		for (const track of tracks) {
			if (track.moduleId === "screen_fade") {
				const cancel = this.runFadeTrack(track);
				if (cancel) cleanups.push(cancel);
			} else {
				engineTracks.push(track);
			}
		}

		if (engineTracks.length > 0 && typeof document !== "undefined" && this.hudTracksLayerEl) {
			const cancelEngine = this.runCompositionTracks(phase, engineTracks);
			cleanups.push(cancelEngine);
		}

		if (cleanups.length === 0) return;
		return () => {
			for (const fn of cleanups.reverse()) {
				try {
					fn();
				} catch (err) {
					console.warn("[ScreenExperiencePlayer] track cleanup failed:", err);
				}
			}
		};
	}

	private runFadeTrack(track: ScreenTrack): (() => void) | null {
		if (!this.overlayEl) return null;
		const reverseOpacity = this.role === "transition_in" && track.params?.autoReverseOnIn !== false;
		const hudKfs = trackKeyframesToHudKeyframes(track.keyframes, reverseOpacity);
		if (hudKfs.length === 0) return null;

		const containerSize = {
			width: this.container?.clientWidth || (typeof window !== "undefined" ? window.innerWidth || 1280 : 1280),
			height: this.container?.clientHeight || (typeof window !== "undefined" ? window.innerHeight || 720 : 720),
		};

		if (this.experience.progressBinding.enabled && this.experience.progressBinding.mode === "timeline") {
			const base = { transform: this.overlayEl.style.transform || "", opacity: 1 };
			this.timelineKeyframes.push({ node: this.overlayEl, keyframes: hudKfs, base });
			applyHudFrame(this.overlayEl, sampleHudKeyframes(hudKfs, 0), base, containerSize);
			return () => {
				this.timelineKeyframes = this.timelineKeyframes.filter((item) => item.node !== this.overlayEl);
			};
		}

		const cancel = playHudKeyframes(this.overlayEl, hudKfs, containerSize, {
			reducedMotion: this.reduceMotion,
			clock: this.runtimeHost.hudClock,
		});
		this.hudKeyframesCancels.push(cancel);
		return () => {
			this.hudKeyframesCancels = this.hudKeyframesCancels.filter((fn) => fn !== cancel);
			cancel();
		};
	}

	private runCompositionTracks(phase: ScreenPhase, tracks: ScreenTrack[]): () => void {
		const layer = this.hudTracksLayerEl;
		if (!layer) return () => {};

		let cancelled = false;
		let engineCleanup: (() => void) | null = null;
		const duration = tracks.reduce((max, t) => Math.max(max, t.startTime + t.duration), 0);
		const isTimelineDriven =
			this.experience.progressBinding.enabled && this.experience.progressBinding.mode === "timeline";

		void loadCompositionRuntime()
			.then(async (runtime) => {
				if (cancelled || this.disposed || !this.hudTracksLayerEl) return;

				let stage: any = createOverlayOnlyStage();
				const needs3D =
					this.hasActiveGame &&
					tracks.some((t) => {
						const lane = resolveTrackLane(t);
						return lane === "camera" || lane === "world" || lane === "character";
					});

				if (needs3D && this.game?.sceneManager?.scene && this.game?.sceneManager?.camera) {
					try {
						const [{ GameDeathStage, DeathCameraTakeover }, THREE] = await Promise.all([
							import("../death/GameDeathStage"),
							import("three"),
						]);
						if (cancelled || this.disposed) return;
						const camera = this.game.sceneManager.camera;
						const model = this.game.character?.getActiveModelGroup?.() ?? null;
						const anchor = model
							? model.getWorldPosition(new THREE.Vector3())
							: (this.game.character?.getPosition?.()?.clone?.() ?? new THREE.Vector3());
						const gameStage = new GameDeathStage({
							scene: this.game.sceneManager.scene,
							camera,
							anchor,
							model,
							host: this.game.sceneManager,
						});
						this.activeStage?.dispose();
						this.activeStage = gameStage;
						stage = gameStage;

						if (tracks.some((t) => resolveTrackLane(t) === "camera")) {
							this.activeTakeover?.release();
							const takeover = new DeathCameraTakeover(camera);
							takeover.activate();
							this.activeTakeover = takeover;
						}
					} catch (err) {
						console.warn("[ScreenExperiencePlayer] 3D stage setup skipped:", err);
					}
				}

				const engine = new runtime.CompositionEngine(runtime.registry);
				engine.execute(
					{
						id: phase.id,
						version: 1,
						name: phase.name,
						description: "",
						author: "",
						createdAt: "",
						updatedAt: "",
						scene: {},
						tracks,
						conditions: [],
						duration,
					},
					stage,
					runtime.audio,
					layer,
					{
						killerName: this.context.mapName || "",
						weaponName: "",
						distanceMeters: 0,
					} as any,
					!isTimelineDriven,
				);

				if (isTimelineDriven) {
					this.timelineEngines.push(engine);
					if (this.currentProgress.value !== null) {
						engine.seek(this.currentProgress.value * engine.getDuration());
					}
				}

				engineCleanup = () => {
					this.timelineEngines = this.timelineEngines.filter((e) => e !== engine);
					engine.cleanup();
				};
			})
			.catch((err) => {
				console.warn("[ScreenExperiencePlayer] CompositionEngine track playback failed:", err);
			});

		return () => {
			cancelled = true;
			engineCleanup?.();
			engineCleanup = null;
		};
	}

	// ---------------------------------------------------------------------------
	// DOM Overlay & Media Assets
	// ---------------------------------------------------------------------------

	private mountOverlay(): void {
		if (typeof document === "undefined") return;
		const hostEl = this.container ?? document.body;
		if (!hostEl) return;

		ensureScreenPlayerStyles();

		const { basic, assets, progressBinding } = this.experience;
		const accent = sanitizeColor(basic.palette.accent, "#00d2ff");
		const background = sanitizeColor(basic.palette.background, "#090b0e");

		const isContained = Boolean(this.container);
		const overlay = document.createElement("div");
		overlay.className = `viper-screen-overlay viper-screen-${this.experience.kind.toLowerCase()}`;
		overlay.dataset.screenRole = this.role;
		if (!isContained) overlay.dataset.blocksInput = "true";
		overlay.setAttribute("role", "status");
		overlay.setAttribute("aria-live", "polite");
		overlay.style.cssText = `
			position: ${isContained ? "absolute" : "fixed"};
			inset: 0;
			z-index: ${isContained ? "5" : "10050"};
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			overflow: hidden;
			user-select: none;
			pointer-events: ${this.experience.kind === "LOADING" ? "auto" : "none"};
			background-color: ${this.experience.motion ? "transparent" : background};
			color: #f1f5f9;
			font-family: 'Rajdhani', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
		`;
		ensureViperTheme();
		overlay.style.setProperty("--viper-accent", accent);

		// Background media (image / video by asset id)
		if (assets.backgroundImageAssetId) {
			const img = document.createElement("img");
			img.className = "viper-screen-bg-image";
			img.alt = "";
			img.src = this.resolveAssetUrl(assets.backgroundImageAssetId);
			img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0;";
			img.onerror = () => {
				console.warn(`[ScreenExperiencePlayer] Background image failed to load: ${assets.backgroundImageAssetId}`);
				img.style.display = "none";
			};
			overlay.appendChild(img);
		}

		if (assets.backgroundVideoAssetId) {
			const video = document.createElement("video");
			video.className = "viper-screen-bg-video";
			video.src = this.resolveAssetUrl(assets.backgroundVideoAssetId);
			video.autoplay = true;
			video.muted = true;
			video.playsInline = true;
			video.loop = this.experience.kind === "LOADING";
			video.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:1;";
			video.onerror = () => {
				console.warn(`[ScreenExperiencePlayer] Background video failed to load: ${assets.backgroundVideoAssetId}`);
				video.style.display = "none";
			};
			this.videoEl = video;
			overlay.appendChild(video);
			try {
				video.play?.()?.catch(() => {});
			} catch {}
		}

		if (assets.backgroundImageAssetId || assets.backgroundVideoAssetId) {
			const scrim = document.createElement("div");
			scrim.className = "viper-screen-scrim";
			scrim.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse at center, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.38) 55%, rgba(0,0,0,0.55) 100%);";
			overlay.appendChild(scrim);
		}

		// Optional Viper Motion composition layer
		if (this.experience.motion) {
			try {
				const variables = this.motionVariables();
				const renderer = createMotionRenderer(this.experience.motion, {
					context: this.experience.kind === "LOADING" ? "loading" : "transition",
					variables,
					reducedMotion: this.reduceMotion,
					playAudio: true,
				});
				renderer.element.style.zIndex = "2";
				overlay.appendChild(renderer.element);
				this.motionRenderer = renderer;
			} catch (err) {
				console.warn("[ScreenExperiencePlayer] Viper Motion renderer failed, falling back to basic screen:", err);
				this.motionRenderer = null;
			}
		}

		// Layer for CompositionEngine HUD tracks (tr_light_wipe, hud_visor_frame, etc.)
		const hudTracksLayer = document.createElement("div");
		hudTracksLayer.className = "viper-screen-tracks-layer";
		hudTracksLayer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2;";
		overlay.appendChild(hudTracksLayer);
		this.hudTracksLayerEl = hudTracksLayer;

		// Foreground content (logo, title, subtitle, progress indicator)
		const titleText = formatScreenText(basic.title, this.context);
		const subtitleText = formatScreenText(basic.subtitle, this.context);
		const showContent =
			!this.motionRenderer &&
			Boolean(assets.logoAssetId || titleText || subtitleText || (progressBinding.enabled && progressBinding.mode !== "none"));

		if (showContent) {
			const content = document.createElement("div");
			content.className = "viper-screen-content";
			content.style.cssText = `
				position: relative;
				z-index: 3;
				display: flex;
				flex-direction: column;
				align-items: center;
				justify-content: center;
				gap: 14px;
				max-width: min(1600px, 92vw);
				width: 100%;
				padding: 28px 32px;
				text-align: center;
				box-sizing: border-box;
			`;

			if (assets.logoAssetId) {
				const logo = document.createElement("img");
				logo.className = "viper-screen-logo viper-logo";
				logo.alt = titleText || "Logo";
				logo.src = this.resolveAssetUrl(assets.logoAssetId);
				logo.style.cssText = "max-height:72px;max-width:240px;object-fit:contain;pointer-events:none;";
				logo.onerror = () => {
					logo.style.display = "none";
				};
				content.appendChild(logo);
			}

			if (titleText) {
				const titleEl = document.createElement("h1");
				titleEl.className = "viper-screen-title viper-title";
				titleEl.textContent = titleText;
				titleEl.style.cssText = `
					margin: 0;
					font-size: clamp(24px, 4.5vw, 44px);
					font-weight: 900;
					letter-spacing: 0.12em;
					text-transform: uppercase;
					color: #f8fafc;
					text-shadow: 0 2px 14px rgba(0,0,0,0.75), 0 0 24px ${accent}55;
					white-space: nowrap;
					max-width: 100%;
					overflow: hidden;
					font-family: var(--viper-font-display);
				`;
				content.appendChild(titleEl);
				requestAnimationFrame(() => {
					let size = parseFloat(getComputedStyle(titleEl).fontSize) || 44;
					while (titleEl.scrollWidth > titleEl.clientWidth && size > 18) {
						size -= 2;
						titleEl.style.fontSize = size + "px";
					}
				});
			}

			if (subtitleText) {
				const subEl = document.createElement("p");
				subEl.className = "viper-screen-subtitle viper-subtitle";
				subEl.textContent = subtitleText;
				subEl.style.cssText = `
					margin: 0;
					font-size: 14px;
					font-weight: 600;
					letter-spacing: 0.08em;
					color: rgba(226, 232, 240, 0.82);
					text-shadow: 0 1px 6px rgba(0,0,0,0.8);
				`;
				content.appendChild(subEl);
			}

			if (progressBinding.enabled && progressBinding.mode !== "none") {
				this.mountProgressIndicator(content, progressBinding, accent);
			}

			overlay.appendChild(content);
		}

		hostEl.appendChild(overlay);
		this.overlayEl = overlay;
		if (!isContained) {
			suppressGameHud("screen");
			this.suppressedHud = true;
		}
	}

	private mountProgressIndicator(parent: HTMLElement, binding: ScreenProgressBinding, accent: string): void {
		const wrapper = document.createElement("div");
		wrapper.className = "viper-screen-progress";
		if (binding.targetId) {
			wrapper.dataset.screenTarget = binding.targetId;
		}
		wrapper.style.cssText = "width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:8px;";

		if (binding.mode === "bar") {
			const barHost = document.createElement("div");
			barHost.className = "viper-screen-progress-bar";
			barHost.style.cssText = `
				width: min(420px, 82%);
				height: 8px;
				border-radius: 999px;
				background: rgba(255, 255, 255, 0.12);
				border: 1px solid ${accent}55;
				box-shadow: 0 0 18px ${accent}33;
			`;
			// Reuse DeathHudRuntime.buildProgressBar directly.
			this.progressWidget = buildProgressBar(barHost, accent);
			this.progressBarEl = barHost;
			wrapper.appendChild(barHost);
		} else if (binding.mode === "radial") {
			const radialHost = document.createElement("div");
			radialHost.className = "viper-screen-progress-radial";
			radialHost.style.cssText = "position:relative;width:84px;height:84px;font-size:16px;font-weight:800;color:#f8fafc;";
			// Reuse DeathHudRuntime.buildRadialTimer directly.
			this.progressWidget = buildRadialTimer(radialHost, accent, "", createMinimalRadialDeathState());
			this.radialTextEl = radialHost.querySelector<HTMLElement>(".viper-death-radial-text");
			this.progressBarEl = radialHost;
			wrapper.appendChild(radialHost);
		}

		if (binding.labelTemplate || binding.showPercent !== false || binding.mode === "text") {
			const labelEl = document.createElement("div");
			labelEl.className = "viper-screen-progress-label";
			labelEl.style.cssText = `
				font-size: 13px;
				font-weight: 700;
				letter-spacing: 0.1em;
				text-transform: uppercase;
				color: ${accent};
				font-variant-numeric: tabular-nums;
			`;
			this.progressLabelEl = labelEl;
			wrapper.appendChild(labelEl);
		}

		if (binding.showStage) {
			const stageEl = document.createElement("div");
			stageEl.className = "viper-screen-progress-stage";
			stageEl.style.cssText = "font-size:12px;color:rgba(203,213,225,0.72);min-height:16px;";
			this.progressStageEl = stageEl;
			wrapper.appendChild(stageEl);
		}

		parent.appendChild(wrapper);
	}

	private applyProgressToDom(state: ScreenProgressState): void {
		this.motionRenderer?.setProgress({
			value: state.value,
			percent: state.percent,
			stage: state.stage,
			label: state.label,
		});

		const binding = this.experience.progressBinding;
		if (!binding.enabled) return;

		if (this.progressBarEl) {
			if (state.indeterminate) {
				this.progressBarEl.dataset.indeterminate = "true";
				this.progressBarEl.removeAttribute("aria-valuenow");
				this.progressBarEl.setAttribute("aria-valuetext", state.label || "Cargando");
			} else {
				delete this.progressBarEl.dataset.indeterminate;
				this.progressBarEl.removeAttribute("aria-valuetext");
			}
		}

		if (this.progressWidget) {
			if (!state.indeterminate && state.value !== null) {
				this.progressWidget.update(state.value, state.value < 1 ? 1 : 0);
				if (this.radialTextEl) {
					this.radialTextEl.textContent = `${state.percent ?? 0}%`;
				}
			} else if (this.radialTextEl) {
				this.progressWidget.update(0.25, 1);
				this.radialTextEl.textContent = "...";
			}
		}

		if (this.progressLabelEl) {
			this.progressLabelEl.textContent = state.label;
		}

		if (this.progressStageEl) {
			this.progressStageEl.textContent = state.stage;
		}

		if (binding.targetId && this.overlayEl) {
			const target =
				this.overlayEl.querySelector<HTMLElement>(`[data-screen-target="${binding.targetId}"]`) ??
				(typeof document !== "undefined" ? document.getElementById(binding.targetId) : null);
			if (target) {
				target.dataset.progress = state.value === null ? "indeterminate" : String(state.value);
				target.style.setProperty("--screen-progress", state.value === null ? "0" : String(state.value));
			}
		}

		if (binding.mode === "timeline" && state.value !== null) {
			for (const engine of this.timelineEngines) {
				try {
					engine.seek(state.value * engine.getDuration());
				} catch {}
			}
			const containerSize = {
				width: this.container?.clientWidth || (typeof window !== "undefined" ? window.innerWidth || 1280 : 1280),
				height: this.container?.clientHeight || (typeof window !== "undefined" ? window.innerHeight || 720 : 720),
			};
			for (const entry of this.timelineKeyframes) {
				const dur = hudKeyframesDuration(entry.keyframes);
				applyHudFrame(entry.node, sampleHudKeyframes(entry.keyframes, state.value * dur), entry.base, containerSize);
			}
		}
	}

	private startAudioAssets(): void {
		if (typeof Audio === "undefined") return;
		const { musicAssetId, sfxAssetId } = this.experience.assets;

		const playAsset = (assetId: string, volume: number, loop: boolean) => {
			try {
				const audio = new Audio(this.resolveAssetUrl(assetId));
				audio.volume = volume;
				audio.loop = loop;
				this.audioElements.push(audio);
				audio.play?.()?.catch(() => {});
			} catch (err) {
				console.warn(`[ScreenExperiencePlayer] Audio asset failed: ${assetId}`, err);
			}
		};

		if (musicAssetId) playAsset(musicAssetId, 0.4, this.experience.kind === "LOADING");
		if (sfxAssetId) playAsset(sfxAssetId, 0.55, false);
	}

	private detectReducedMotion(): boolean {
		try {
			return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
		} catch {
			return false;
		}
	}
}

// ---------------------------------------------------------------------------
// Seamless transition handoff across route changes
// ---------------------------------------------------------------------------

let heldScreen: ScreenExperiencePlayer | null = null;
const detachedScreenExits = new Set<() => void>();

/** A new navigation owns the presentation, including exits already detached from a player. */
export function cancelDetachedScreenExits(): void {
	for (const cleanup of [...detachedScreenExits]) cleanup();
}
let heldScreenTimer: ReturnType<typeof setTimeout> | null = null;

export function holdScreenForHandoff(player: ScreenExperiencePlayer, maxMs = 20000): void {
	if (heldScreen && heldScreen !== player) {
		try {
			heldScreen.dispose();
		} catch {}
	}
	if (heldScreenTimer !== null) {
		clearTimeout(heldScreenTimer);
		heldScreenTimer = null;
	}
	heldScreen = player;
	if (maxMs > 0 && Number.isFinite(maxMs)) {
		heldScreenTimer = setTimeout(() => {
			heldScreenTimer = null;
			if (heldScreen === player) {
				void releaseHeldScreen({ withExit: true });
			}
		}, maxMs);
		if (typeof (heldScreenTimer as any)?.unref === "function") {
			(heldScreenTimer as any).unref();
		}
	}
}

function takeHeldScreen(): ScreenExperiencePlayer | null {
	const player = heldScreen;
	heldScreen = null;
	if (heldScreenTimer !== null) {
		clearTimeout(heldScreenTimer);
		heldScreenTimer = null;
	}
	return player;
}

export async function releaseHeldScreen(options?: { withExit?: boolean }): Promise<void> {
	const player = heldScreen;
	if (!player) return;
	heldScreen = null;
	if (heldScreenTimer !== null) {
		clearTimeout(heldScreenTimer);
		heldScreenTimer = null;
	}
	const exit = options?.withExit ? player.detachForMotionExit() : Promise.resolve();
	try {
		player.dispose();
	} catch {}
	await exit;
}

// ---------------------------------------------------------------------------
// Preset loader & safe runner (never blocks gameplay on errors)
// ---------------------------------------------------------------------------

/**
 * Resolves a preset id from `gameConfig.screens`:
 *  - `"template:<name>"` resolves locally from `ScreenTemplates` without DB/network.
 *  - Any other id fetches from `/api/screen-presets/:id` via `getScreenPreset`.
 * Errors are logged and yield `null` so the game is never blocked.
 */
export async function resolveScreenPreset(
	presetId: string | null | undefined,
	options: ResolveScreenPresetOptions = {},
): Promise<ScreenExperience | null> {
	if (!presetId || typeof presetId !== "string") return null;
	const trimmed = presetId.trim();
	if (!trimmed) return null;

	if (isScreenTemplateId(trimmed)) {
		const template = createScreenTemplate(trimmed);
		if (!template) {
			console.warn(`[Screens] Unknown built-in screen template: "${trimmed}"`);
			return null;
		}
		return template;
	}

	const mapId = typeof options.mapId === "string" ? options.mapId.trim() || undefined : undefined;

	try {
		const fetchFn =
			options.fetchPreset ??
			((id: string, fetchOptions?: { mapId?: string }) =>
				getScreenPreset(id, fetchOptions?.mapId ? { mapId: fetchOptions.mapId } : undefined));
		const result = await fetchFn(trimmed, mapId ? { mapId } : undefined);
		if (!result || typeof result !== "object") {
			console.warn(`[Screens] Empty response for screen preset "${trimmed}"`);
			return null;
		}
		const rawData =
			"data" in result && result.data
				? result.data
				: "currentVersion" in result && result.currentVersion?.data
					? result.currentVersion.data
					: "phases" in result
						? result
						: null;

		if (!rawData) {
			console.warn(`[Screens] Screen preset "${trimmed}" has no playable data`);
			return null;
		}
		return normalizeScreenExperience(rawData);
	} catch (err) {
		console.warn(`[Screens] Failed to load screen preset "${trimmed}", continuing without screen:`, err);
		return null;
	}
}

/**
 * Resolves and plays a screen preset to completion, returning the player (or null on fallback).
 * Errors never reject or block the caller.
 */
export async function playScreenPreset(
	presetId: string | null | undefined,
	options: ScreenExperiencePlayerOptions & ResolveScreenPresetOptions & { autoDispose?: boolean } = {},
): Promise<ScreenExperiencePlayer | null> {
	const mapId = options.mapId ?? options.context?.mapId ?? options.game?.activePlatformMap?.id ?? undefined;
	const experience = await resolveScreenPreset(presetId, { ...options, mapId });
	if (!experience) return null;

	const player = new ScreenExperiencePlayer(experience, options);
	try {
		await player.play({ autoDispose: options.autoDispose });
		return player;
	} catch (err) {
		console.warn(`[Screens] Playback error for preset "${presetId}", continuing without screen:`, err);
		player.dispose();
		return null;
	}
}
