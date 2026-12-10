/**
 * ScreenExperienceStore — loads, edits, undoes/redoes and saves a ScreenExperience
 * by composing `DeathExperienceStore` (zero duplicated undo/redo, save-state,
 * session-isolation, phase or track logic).
 *
 * Pure state/validation module (no DOM): directly testable in Node.
 */

import {
	DEATH_EXPERIENCE_TONES,
	DEATH_EXPERIENCE_VERSION,
	DEFAULT_DEATH_WORLD,
	normalizeDeathTrack,
	type DeathExperience,
	type DeathExperienceTone,
	type DeathPhaseAdvance,
	type DeathTrack,
	type DeathTrackKeyframe,
	type DeathWorldConfig,
} from "../../types/deathExperience.types";
import {
	createDefaultDeathScreenElements,
	type DeathScreenConfig,
	type ExperienceModeProfile,
} from "../../types/experienceMode.types";
import {
	SCREEN_EXPERIENCE_LIMITS,
	SCREEN_EXPERIENCE_VERSION,
	createDefaultScreenExperience,
	normalizeScreenAssetRefs,
	normalizeScreenExperience,
	normalizeScreenPresetKind,
	normalizeScreenProgressBinding,
	type ScreenAssetRefs,
	type ScreenExperience,
	type ScreenExperienceBasic,
	type ScreenPhase,
	type ScreenPresetKind,
	type ScreenProgressBinding,
	type ScreenTrack,
	type ScreenTrackKeyframe,
	type ScreenWorldConfig,
} from "../../types/screenExperience.types";
import { sanitizeColor, sanitizeText } from "../../utils/sanitize";
import {
	DeathExperienceStore,
	type DeathModuleInfo,
	type DeathSaveState,
} from "../deathEditor/DeathExperienceStore";
import { validateMotionJson, type MotionComposition } from "../studio/ViperMotion";

export type ScreenSaveState = DeathSaveState;

export interface ScreenPresetMetadata {
	presetId?: string | null;
	name?: string;
	description?: string | null;
	isPublished?: boolean;
	isTemplate?: boolean;
	ownerId?: string | null;
	readOnly?: boolean;
	savedVersion?: number | null;
}

export interface ScreenPresetSavePayload {
	presetId: string | null;
	name: string;
	description: string | null;
	kind: ScreenPresetKind;
	isPublished: boolean;
	data: ScreenExperience;
	notes?: string;
}

export interface ScreenSaveResult {
	id?: string;
	version: number;
	name?: string;
	hasPendingChanges?: boolean;
}

export type ScreenPersist = (payload: ScreenPresetSavePayload) => Promise<ScreenSaveResult>;

export interface ScreenExperienceStoreOptions extends ScreenPresetMetadata {
	modified?: boolean;
	persist?: ScreenPersist;
	maxHistory?: number;
	onChange?: () => void;
}

interface ScreenMetaSnapshot {
	kind: ScreenPresetKind;
	minDurationMs: number;
	progressBinding: ScreenProgressBinding;
	assets: ScreenAssetRefs;
	motion?: MotionComposition;
}

interface ScreenHostDeathConfig extends DeathScreenConfig {
	__screenMeta?: ScreenMetaSnapshot;
}

const DEFAULT_PRESET_NAME = "Mi pantalla";
const PRESET_NAME_MAX = 80;
const PRESET_DESCRIPTION_MAX = 500;
const PRESET_NOTES_MAX = 300;
const BEZIER_TUPLE_RE = /^cubicBezier\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/i;
// #rrggbb with an optional alpha pair (#rrggbbaa keeps its alpha when the color is replaced), or #rgb.
const QUICK_IMAGE_LAYER_ID = "logo";
// Colour tokens the quick colour editor understands: #rgb, #rrggbb, #rrggbbaa, rgb() and rgba() (comma or space
// syntax). Each token keeps its own format and transparency when it is recoloured.
const MOTION_HEX_COLOR_RE =
	/#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-fA-F])|#([0-9a-fA-F]{3})(?![0-9a-fA-F])|rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*([0-9]*\.?[0-9]+%?)\s*)?\)/gi;

/** Base colour of a matched token as #rrggbb (lowercase), or null when it is not a valid colour. */
function motionColorTokenHex(match: RegExpMatchArray | string[]): string | null {
	const [, hex6, , hex3, r, g, b] = match;
	if (hex6) return `#${hex6}`.toLowerCase();
	if (hex3) return `#${hex3.split("").map((c) => c + c).join("")}`.toLowerCase();
	const channels = [r, g, b].map((v) => Number(v));
	if (channels.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return null;
	return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The token recoloured to `toHex`, keeping its own syntax and alpha. */
function recolorMotionToken(match: string[], toHex: string): string {
	const [token, hex6, alpha8, hex3, r, , , alpha] = match;
	if (hex6) return `${toHex}${alpha8 ?? ""}`;
	if (hex3) return toHex;
	if (r === undefined) return token;
	const [nr, ng, nb] = [1, 3, 5].map((i) => parseInt(toHex.slice(i, i + 2), 16));
	return alpha !== undefined ? `rgba(${nr}, ${ng}, ${nb}, ${alpha})` : `rgb(${nr}, ${ng}, ${nb})`;
}
const MOTION_HEX_EXACT_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const MOTION_HEX6_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_MOTION_COLORS = 8;
const MOTION_LAYER_CONTENT_MAX = 500;

function cloneJson<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

function extractOptionalWorld(world: DeathWorldConfig | undefined): Partial<ScreenWorldConfig> | undefined {
	if (!world) return undefined;
	const out: Partial<ScreenWorldConfig> = {};
	if (world.timeScale !== DEFAULT_DEATH_WORLD.timeScale) out.timeScale = world.timeScale;
	if (world.desaturate !== DEFAULT_DEATH_WORLD.desaturate) out.desaturate = world.desaturate;
	if (world.freezeMs !== DEFAULT_DEATH_WORLD.freezeMs) out.freezeMs = world.freezeMs;
	if (world.sky) out.sky = world.sky;
	return Object.keys(out).length > 0 ? out : undefined;
}

function buildHostMode(modeId: string, experience: ScreenExperience): ExperienceModeProfile {
	const normalized = normalizeScreenExperience(experience);
	const deathExperience: DeathExperience = {
		version: DEATH_EXPERIENCE_VERSION,
		basic: {
			tone: normalized.basic.tone,
			palette: { ...normalized.basic.palette },
			title: normalized.basic.title,
			message: normalized.basic.subtitle,
			showKiller: false,
			stats: [],
		},
		phases: cloneJson(normalized.phases),
		world: { ...DEFAULT_DEATH_WORLD, ...(normalized.world ?? {}) },
		actions: [],
	};

	const deathScreen: ScreenHostDeathConfig = {
		version: DEATH_EXPERIENCE_VERSION,
		enabled: true,
		title: normalized.basic.title,
		message: normalized.basic.subtitle,
		subtitle: normalized.basic.subtitle,
		accentColor: normalized.basic.palette.accent,
		backgroundColor: normalized.basic.palette.background,
		buttons: [],
		elements: createDefaultDeathScreenElements(),
		experience: deathExperience,
		__screenMeta: {
			kind: normalized.kind,
			minDurationMs: normalized.minDurationMs,
			progressBinding: cloneJson(normalized.progressBinding),
			assets: cloneJson(normalized.assets),
			...(normalized.motion ? { motion: cloneJson(normalized.motion) } : {}),
		},
	};

	return {
		id: modeId,
		name: "Screen Preset Host",
		enabledCauses: { damage: false, fall: false, logic: false },
		respawnPolicy: "start",
		respawnDelay: 0,
		respawns: -1,
		deathScreen,
	};
}

/**
 * Tiny DeathExperienceStore subclass used internally so `PhaseList` and
 * `TrackTimeline` work directly without modification while ensuring
 * transition modules (`tr_*`) land on the `"hud"` lane (playable without a 3D Game).
 */
class ScreenTimelineDeathStore extends DeathExperienceStore {
	override addTrack(phaseId: string, mod: DeathModuleInfo): string | null {
		const normalizedMod =
			mod.category === "transition" || mod.id.startsWith("tr_") || mod.id.startsWith("screen_")
				? { ...mod, category: "hud" }
				: mod;
		return super.addTrack(phaseId, normalizedMod);
	}
}

/** Formats a cubic-bezier tuple as an Anime.js easing string accepted by track normalizers. */
export function formatBezierEasing(curve: readonly [number, number, number, number]): string {
	const [x1, y1, x2, y2] = curve;
	const clampX = (n: number) => Math.round(Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0)) * 100) / 100;
	const clampY = (n: number) => Math.round(Math.max(-0.8, Math.min(1.8, Number.isFinite(n) ? n : 0)) * 100) / 100;
	return `cubicBezier(${clampX(x1)}, ${clampY(y1)}, ${clampX(x2)}, ${clampY(y2)})`;
}

/** Parses `cubicBezier(x1, y1, x2, y2)` back into a tuple, or null if not a bezier string. */
export function parseBezierEasing(easing: unknown): [number, number, number, number] | null {
	if (typeof easing !== "string") return null;
	const match = BEZIER_TUPLE_RE.exec(easing.trim());
	if (!match) return null;
	const vals = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
	if (vals.some((n) => !Number.isFinite(n))) return null;
	return [vals[0]!, vals[1]!, vals[2]!, vals[3]!];
}

/**
 * Normalizes and sanitizes the exact payload the editor sends to the
 * `/api/screen-presets` API (name, description, kind, isPublished, data, notes).
 */
export function normalizeScreenPresetSavePayload(input: {
	presetId?: string | null;
	name?: unknown;
	description?: unknown;
	kind?: unknown;
	isPublished?: unknown;
	data?: unknown;
	notes?: unknown;
}): ScreenPresetSavePayload {
	const rawDataObj = input.data && typeof input.data === "object" && !Array.isArray(input.data)
		? (input.data as Record<string, unknown>)
		: null;
	const kind = normalizeScreenPresetKind(rawDataObj?.kind ?? input.kind, "LOADING");
	const data = normalizeScreenExperience({
		...(rawDataObj ?? {}),
		kind,
	});
	const fallbackName = kind === "LOADING" ? "Pantalla de carga" : "Transición";
	const name = sanitizeText(input.name, PRESET_NAME_MAX, fallbackName) || DEFAULT_PRESET_NAME;
	const cleanedDescription = sanitizeText(input.description, PRESET_DESCRIPTION_MAX, "");
	const cleanedNotes = sanitizeText(input.notes, PRESET_NOTES_MAX, "");
	const presetId = typeof input.presetId === "string" && input.presetId.trim() ? input.presetId.trim() : null;

	return {
		presetId,
		name,
		description: cleanedDescription || null,
		kind: data.kind,
		isPublished: input.isPublished === true,
		data,
		...(cleanedNotes ? { notes: cleanedNotes } : {}),
	};
}

export class ScreenExperienceStore {
	private readonly inner: ScreenTimelineDeathStore;
	private persistFn?: ScreenPersist;
	private _presetId: string | null;
	private _name: string;
	private _description: string;
	private _isPublished: boolean;
	private _isTemplate: boolean;
	private _readOnly: boolean;
	private _ownerId: string | null;
	private _metaDirty = false;
	private loadSeq = 0;
	private pendingNotes?: string;

	constructor(rawExperience?: unknown, opts: ScreenExperienceStoreOptions = {}) {
		const initial = normalizeScreenExperience(rawExperience ?? createDefaultScreenExperience("LOADING"));
		this.persistFn = opts.persist;
		this._presetId = opts.presetId ?? null;
		this._name = sanitizeText(opts.name, PRESET_NAME_MAX, initial.kind === "LOADING" ? "Pantalla de carga" : "Transición");
		this._description = sanitizeText(opts.description, PRESET_DESCRIPTION_MAX, "");
		this._isPublished = opts.isPublished === true;
		this._isTemplate = opts.isTemplate === true;
		this._readOnly = opts.readOnly === true || this._isTemplate;
		this._ownerId = opts.ownerId ?? null;

		const hostMode = buildHostMode(`screen_${++this.loadSeq}`, initial);
		this.inner = new ScreenTimelineDeathStore(hostMode, {
			savedVersion: opts.savedVersion ?? null,
			modified: opts.modified === true,
			maxHistory: opts.maxHistory,
			onChange: opts.onChange,
			persist: async () => {
				if (this._isTemplate || this._readOnly) {
					throw new Error("Esta pantalla es de solo lectura. Duplícala como preset para guardar cambios.");
				}
				if (!this.persistFn) {
					throw new Error("No hay una función de guardado configurada para el preset.");
				}
				const activeSeq = this.loadSeq;
				const payload = this.buildSavePayload(this.pendingNotes);
				const result = await this.persistFn(payload);
				if (activeSeq === this.loadSeq) {
					if (result.id) this._presetId = result.id;
					if (typeof result.name === "string" && result.name.trim()) {
						this._name = sanitizeText(result.name, PRESET_NAME_MAX, this._name);
					}
					this._isTemplate = false;
					this._readOnly = false;
					this._metaDirty = false;
				}
				return {
					version: result.version,
					hasPendingChanges: result.hasPendingChanges,
				};
			},
		});
	}

	/** Exposes the composed DeathExperienceStore for PhaseList / TrackTimeline reuse. */
	get deathStore(): DeathExperienceStore {
		return this.inner;
	}

	private get hostScreen(): ScreenHostDeathConfig {
		return this.inner.screen as ScreenHostDeathConfig;
	}

	private get metaSnapshot(): ScreenMetaSnapshot {
		const screen = this.hostScreen;
		if (!screen.__screenMeta) {
			const def = createDefaultScreenExperience("LOADING");
			screen.__screenMeta = {
				kind: def.kind,
				minDurationMs: def.minDurationMs,
				progressBinding: { ...def.progressBinding },
				assets: {},
			};
		}
		return screen.__screenMeta;
	}

	// ─── Read state (delegated to DeathExperienceStore) ───────────────────

	get presetId(): string | null { return this._presetId; }
	get name(): string { return this._name; }
	get description(): string { return this._description; }
	get isPublished(): boolean { return this._isPublished; }
	get isTemplate(): boolean { return this._isTemplate; }
	get readOnly(): boolean { return this._readOnly; }
	get ownerId(): string | null { return this._ownerId; }
	get metadataChanged(): boolean { return this._metaDirty; }

	get dirty(): boolean { return this.inner.dirty; }
	get saveState(): ScreenSaveState { return this.inner.saveState; }
	get saveError(): string { return this.inner.saveError; }
	get savedVersion(): number | null { return this.inner.savedVersion; }
	get isSaving(): boolean { return this.inner.isSaving; }
	get revision(): number { return this.inner.revision; }
	get canUndo(): boolean { return this.inner.canUndo; }
	get canRedo(): boolean { return this.inner.canRedo; }

	get kind(): ScreenPresetKind { return this.metaSnapshot.kind; }
	get minDurationMs(): number { return this.metaSnapshot.minDurationMs; }
	get progressBinding(): ScreenProgressBinding { return this.metaSnapshot.progressBinding; }
	get assets(): ScreenAssetRefs { return this.metaSnapshot.assets; }
	get motion(): MotionComposition | undefined { return this.metaSnapshot.motion; }
	get phases(): ScreenPhase[] { return this.inner.phases; }
	get basic(): ScreenExperienceBasic { return this.experience.basic; }
	get world(): Partial<ScreenWorldConfig> | undefined { return extractOptionalWorld(this.inner.experience.world); }

	/** Returns a clean, normalized v1 ScreenExperience snapshot reflecting the current state. */
	get experience(): ScreenExperience {
		const screen = this.hostScreen;
		const deathExp = this.inner.experience;
		const meta = this.metaSnapshot;
		const world = extractOptionalWorld(deathExp.world);

		return normalizeScreenExperience({
			version: SCREEN_EXPERIENCE_VERSION,
			kind: meta.kind,
			minDurationMs: meta.minDurationMs,
			progressBinding: meta.progressBinding,
			assets: meta.assets,
			basic: {
				tone: deathExp.basic.tone,
				palette: {
					accent: screen.accentColor,
					background: screen.backgroundColor,
				},
				title: screen.title,
				subtitle: screen.message,
			},
			phases: deathExp.phases,
			...(world ? { world } : {}),
			...(meta.motion ? { motion: meta.motion } : {}),
		});
	}

	subscribe(listener: () => void): () => void {
		return this.inner.subscribe(listener);
	}

	// ─── Load / Duplicate ─────────────────────────────────────────────────

	/** Loads another template or preset, resetting history and dropping late saves. */
	load(rawExperience: unknown, meta: ScreenPresetMetadata = {}): void {
		const normalized = normalizeScreenExperience(rawExperience ?? createDefaultScreenExperience("LOADING"));
		this._presetId = meta.presetId ?? null;
		this._name = sanitizeText(meta.name, PRESET_NAME_MAX, normalized.kind === "LOADING" ? "Pantalla de carga" : "Transición");
		this._description = sanitizeText(meta.description, PRESET_DESCRIPTION_MAX, "");
		this._isPublished = meta.isPublished === true;
		this._isTemplate = meta.isTemplate === true;
		this._readOnly = meta.readOnly === true || this._isTemplate;
		this._ownerId = meta.ownerId ?? null;
		this._metaDirty = false;
		this.inner.savedVersion = meta.savedVersion ?? null;
		this.inner.setMode(buildHostMode(`screen_${++this.loadSeq}`, normalized));
	}

	/** Turns the current (possibly read-only) template or preset into a new editable preset draft. */
	duplicateAsPreset(newName?: string): void {
		const snapshot = this.experience;
		const copyName = sanitizeText(
			newName ?? `${this._name || "Pantalla"} (Copia)`,
			PRESET_NAME_MAX,
			"Pantalla (Copia)",
		);
		this._presetId = null;
		this._name = copyName;
		this._isPublished = false;
		this._isTemplate = false;
		this._readOnly = false;
		this._ownerId = null;
		this._metaDirty = true;
		this.inner.savedVersion = null;
		this.inner.setMode(buildHostMode(`screen_${++this.loadSeq}`, snapshot));
		this.inner.touch();
	}

	// ─── History ──────────────────────────────────────────────────────────

	record(): void {
		if (this._readOnly) return;
		this.inner.record();
	}

	touch(): void {
		if (this._readOnly) return;
		this.inner.touch();
	}

	undo(): boolean {
		if (this._readOnly) return false;
		return this.inner.undo();
	}

	redo(): boolean {
		if (this._readOnly) return false;
		return this.inner.redo();
	}

	// ─── Metadata & Basic Settings ────────────────────────────────────────

	setMetadata(patch: { name?: string; description?: string; isPublished?: boolean }): void {
		if (this._readOnly) return;
		let changed = false;
		if (patch.name !== undefined) {
			const next = sanitizeText(patch.name, PRESET_NAME_MAX, "");
			if (next !== this._name) {
				this._name = next;
				changed = true;
			}
		}
		if (patch.description !== undefined) {
			const next = sanitizeText(patch.description, PRESET_DESCRIPTION_MAX, "");
			if (next !== this._description) {
				this._description = next;
				changed = true;
			}
		}
		if (patch.isPublished !== undefined && patch.isPublished !== this._isPublished) {
			this._isPublished = patch.isPublished === true;
			changed = true;
		}
		if (changed) {
			this._metaDirty = true;
			this.inner.touch();
		}
	}

	setKind(kind: ScreenPresetKind): void {
		if (this._readOnly) return;
		const nextKind = normalizeScreenPresetKind(kind, this.kind);
		if (nextKind === this.kind) return;
		this._metaDirty = true;
		this.inner.change((screen) => {
			const host = screen as ScreenHostDeathConfig;
			const meta = host.__screenMeta!;
			meta.kind = nextKind;
			if (nextKind === "LOADING" && !meta.progressBinding.enabled && meta.progressBinding.mode === "none") {
				meta.progressBinding = {
					enabled: true,
					mode: "bar",
					labelTemplate: "Cargando... {percent}%",
					showPercent: true,
					showStage: true,
				};
			} else if (nextKind === "TRANSITION" && meta.progressBinding.enabled) {
				meta.progressBinding = {
					...meta.progressBinding,
					enabled: false,
					mode: "none",
				};
			}
			if (meta.motion) {
				const nextContext = nextKind === "LOADING" ? "loading" : "transition";
				const check = validateMotionJson(meta.motion, { context: nextContext });
				if (check.errors.length > 0 || !check.composition) {
					delete meta.motion;
				}
			}
		});
	}

	setTexts(patch: { title?: string; subtitle?: string }): void {
		if (this._readOnly) return;
		this.inner.change((screen) => {
			if (patch.title !== undefined) {
				screen.title = sanitizeText(patch.title, SCREEN_EXPERIENCE_LIMITS.titleMax, "");
			}
			if (patch.subtitle !== undefined) {
				const sub = sanitizeText(patch.subtitle, SCREEN_EXPERIENCE_LIMITS.subtitleMax, "");
				screen.message = sub;
				screen.subtitle = sub;
			}
		});
	}

	setPalette(patch: { accent?: string; background?: string }): void {
		if (this._readOnly) return;
		const nextAccent = patch.accent !== undefined ? sanitizeColor(patch.accent, "") : undefined;
		const nextBg = patch.background !== undefined ? sanitizeColor(patch.background, "") : undefined;
		if ((patch.accent !== undefined && !nextAccent) && (patch.background !== undefined && !nextBg)) return;
		if (nextAccent === undefined && nextBg === undefined) return;
		if (nextAccent === "" && nextBg === undefined) return;
		if (nextBg === "" && nextAccent === undefined) return;
		this.inner.change((screen) => {
			if (nextAccent) {
				// Tracks painted with the accent follow it (e.g. the sweep of "Barrido de transición"),
				// so the quick colour control changes what the creator sees. Other colours are left alone.
				const previous = String(screen.accentColor || "").toLowerCase();
				if (previous && previous !== nextAccent.toLowerCase()) {
					for (const phase of screen.experience?.phases ?? []) {
						for (const track of phase.tracks ?? []) {
							if (typeof track.params?.color === "string" && track.params.color.toLowerCase() === previous) track.params.color = nextAccent;
						}
					}
				}
				screen.accentColor = nextAccent;
			}
			if (nextBg) screen.backgroundColor = nextBg;
		});
	}

	setTone(tone: DeathExperienceTone): void {
		if (this._readOnly) return;
		if (!DEATH_EXPERIENCE_TONES.includes(tone)) return;
		this.inner.setTone(tone);
	}

	setMinDurationMs(ms: number): void {
		if (this._readOnly) return;
		if (typeof ms !== "number" || !Number.isFinite(ms)) return;
		const clamped = Math.round(Math.max(0, Math.min(SCREEN_EXPERIENCE_LIMITS.maxMinDurationMs, ms)));
		this.inner.change((screen) => {
			const meta = (screen as ScreenHostDeathConfig).__screenMeta!;
			meta.minDurationMs = clamped;
		});
	}

	setProgressBinding(patch: Partial<ScreenProgressBinding>): void {
		if (this._readOnly) return;
		this.inner.change((screen) => {
			const meta = (screen as ScreenHostDeathConfig).__screenMeta!;
			meta.progressBinding = normalizeScreenProgressBinding(
				{ ...meta.progressBinding, ...patch },
				meta.progressBinding,
			);
		});
	}

	setAssets(patch: {
		backgroundImageAssetId?: string | null;
		backgroundVideoAssetId?: string | null;
		logoAssetId?: string | null;
		musicAssetId?: string | null;
		sfxAssetId?: string | null;
		extraAssetIds?: string[] | null;
	}): void {
		if (this._readOnly) return;
		this.inner.change((screen) => {
			const meta = (screen as ScreenHostDeathConfig).__screenMeta!;
			const merged: Record<string, unknown> = { ...meta.assets };
			for (const [key, val] of Object.entries(patch)) {
				if (val === null || val === undefined || val === "") {
					delete merged[key];
				} else {
					merged[key] = val;
				}
			}
			meta.assets = normalizeScreenAssetRefs(merged);
		});
	}

	setWorld(patch: Partial<Omit<ScreenWorldConfig, "sky">> & { sky?: string | null }): void {
		if (this._readOnly) return;
		this.inner.setWorld(patch);
	}

	// ─── Viper Motion ─────────────────────────────────────────────────────

	motionContext(): "loading" | "transition" {
		return this.kind === "LOADING" ? "loading" : "transition";
	}

	setMotion(next: unknown | null): string[] {
		if (this._readOnly) return ["Esta pantalla es de solo lectura."];
		try {
			if (next === null) {
				if (!this.metaSnapshot.motion) return [];
				this.inner.change((screen) => {
					delete (screen as ScreenHostDeathConfig).__screenMeta!.motion;
				});
				return [];
			}
			const checked = validateMotionJson(next, { context: this.motionContext() });
			if (checked.errors.length > 0 || !checked.composition) {
				return checked.errors.length ? checked.errors : ["Composición inválida."];
			}
			const cloned = cloneJson(checked.composition);
			this.inner.change((screen) => {
				(screen as ScreenHostDeathConfig).__screenMeta!.motion = cloned;
			});
			return [];
		} catch {
			return ["No se pudo validar la composición."];
		}
	}

	setMotionLayerContent(layerId: string, content: string): void {
		if (this._readOnly) return;
		const current = this.metaSnapshot.motion;
		if (!current || typeof layerId !== "string" || typeof content !== "string") return;
		try {
			const candidate = cloneJson(current);
			const layer = candidate.layers.find((item) => item.id === layerId);
			if (!layer) return;
			const nextContent = content.slice(0, MOTION_LAYER_CONTENT_MAX);
			if (layer.content === nextContent) return;
			layer.content = nextContent;
			const checked = validateMotionJson(candidate, { context: this.motionContext() });
			if (checked.errors.length > 0 || !checked.composition) return;
			const cloned = cloneJson(checked.composition);
			this.inner.change((screen) => {
				(screen as ScreenHostDeathConfig).__screenMeta!.motion = cloned;
			});
		} catch {
			// Mutators never throw
		}
	}

	/**
	 * Quick image for the composition: sets the library asset of its first image layer, or adds a small
	 * "logo" image layer (top centre, fades in) when it has none. `null` removes the image again.
	 * Returns validation errors; nothing changes when there are any.
	 */
	setMotionImage(image: { assetId: string; alt: string } | null): string[] {
		if (this._readOnly) return ["Esta pantalla es de solo lectura."];
		const current = this.metaSnapshot.motion;
		if (!current) return ["La pantalla no tiene composición Viper Motion."];
		try {
			const candidate = cloneJson(current);
			const existing = candidate.layers.find((layer) => layer.type === "image");
			if (!image) {
				if (!existing) return [];
				if (existing.id === QUICK_IMAGE_LAYER_ID) {
					candidate.layers = candidate.layers.filter((layer) => layer.id !== QUICK_IMAGE_LAYER_ID);
					candidate.timeline = candidate.timeline.filter((track) => track.target !== QUICK_IMAGE_LAYER_ID);
				} else {
					delete existing.assetId;
				}
			} else if (existing) {
				existing.assetId = image.assetId;
				existing.alt = image.alt.slice(0, 500);
			} else {
				candidate.layers.push({ id: QUICK_IMAGE_LAYER_ID, type: "image", x: 50, y: 14, width: 14, height: 14, assetId: image.assetId, alt: image.alt.slice(0, 500), fit: "contain" });
				candidate.timeline.push({ target: QUICK_IMAGE_LAYER_ID, at: 0, duration: Math.min(700, candidate.durationMs), properties: { opacity: [0, 1], translateY: [-12, 0] }, ease: "outCubic", phase: "enter" } as MotionComposition["timeline"][number]);
			}
			const checked = validateMotionJson(candidate, { context: this.motionContext() });
			if (checked.errors.length > 0 || !checked.composition) return checked.errors;
			const cloned = cloneJson(checked.composition);
			this.inner.change((screen) => {
				(screen as ScreenHostDeathConfig).__screenMeta!.motion = cloned;
			});
			return [];
		} catch (err) {
			return [err instanceof Error ? err.message : "No se pudo cambiar la imagen."];
		}
	}

	listMotionColors(): string[] {
		const motion = this.metaSnapshot.motion;
		if (!motion) return [];
		const colors: string[] = [];
		const seen = new Set<string>();
		const collect = (text: unknown): void => {
			if (typeof text !== "string" || colors.length >= MAX_MOTION_COLORS) return;
			for (const match of text.matchAll(MOTION_HEX_COLOR_RE)) {
				const hex = motionColorTokenHex(match);
				if (hex && !seen.has(hex)) {
					seen.add(hex);
					colors.push(hex);
					if (colors.length >= MAX_MOTION_COLORS) return;
				}
			}
		};
		try {
			for (const layer of motion.layers) {
				if (layer.style) {
					for (const value of Object.values(layer.style)) {
						collect(value);
						if (colors.length >= MAX_MOTION_COLORS) return colors;
					}
				}
			}
			collect(motion.css);
			if (colors.length >= MAX_MOTION_COLORS) return colors;
			if (motion.backgroundScene && Array.isArray(motion.backgroundScene.colors)) {
				for (const c of motion.backgroundScene.colors) {
					collect(c);
					if (colors.length >= MAX_MOTION_COLORS) return colors;
				}
			}
			for (const track of motion.timeline) {
				if (!track.properties || typeof track.properties !== "object") continue;
				for (const propKey of ["color", "backgroundColor"] as const) {
					const pair = track.properties[propKey];
					if (Array.isArray(pair)) {
						for (const val of pair) {
							collect(val);
							if (colors.length >= MAX_MOTION_COLORS) return colors;
						}
					}
				}
			}
		} catch {
			// Safe read
		}
		return colors;
	}

	replaceMotionColor(from: string, to: string): void {
		if (this._readOnly) return;
		const current = this.metaSnapshot.motion;
		if (!current || typeof from !== "string" || typeof to !== "string") return;
		const fromTrim = from.trim();
		const toTrim = to.trim();
		if (!MOTION_HEX_EXACT_RE.test(fromTrim) || !MOTION_HEX6_RE.test(toTrim)) return;
		const normalizedTarget = motionColorTokenHex([fromTrim, ...(fromTrim.length === 4 ? [undefined, undefined, fromTrim.slice(1)] : [fromTrim.slice(1)])] as string[]);
		const toHex = toTrim.toLowerCase();
		const replaceInString = (value: string): string =>
			value.replace(MOTION_HEX_COLOR_RE, (...args: unknown[]) => {
				const parts = args.slice(0, 8).map((v) => (typeof v === "string" ? v : undefined)) as string[];
				return motionColorTokenHex(parts) === normalizedTarget ? recolorMotionToken(parts, toHex) : parts[0];
			});

		try {
			const candidate = cloneJson(current);
			let changed = false;

			for (const layer of candidate.layers) {
				if (!layer.style) continue;
				for (const [key, value] of Object.entries(layer.style)) {
					if (typeof value === "string") {
						const next = replaceInString(value);
						if (next !== value) {
							layer.style[key] = next;
							changed = true;
						}
					}
				}
			}

			if (typeof candidate.css === "string") {
				const nextCss = replaceInString(candidate.css);
				if (nextCss !== candidate.css) {
					candidate.css = nextCss;
					changed = true;
				}
			}

			if (candidate.backgroundScene && Array.isArray(candidate.backgroundScene.colors)) {
				candidate.backgroundScene.colors = candidate.backgroundScene.colors.map((c) => {
					if (typeof c !== "string") return c;
					const next = replaceInString(c);
					if (next !== c) changed = true;
					return next;
				});
			}

			for (const track of candidate.timeline) {
				if (!track.properties || typeof track.properties !== "object") continue;
				for (const propKey of ["color", "backgroundColor"] as const) {
					const pair = track.properties[propKey];
					if (Array.isArray(pair)) {
						const nextPair = pair.map((value) => (typeof value === "string" ? replaceInString(value) : value));
						if (nextPair.some((value, index) => value !== pair[index])) {
							track.properties[propKey] = nextPair;
							changed = true;
						}
					}
				}
			}

			if (!changed) return;
			const checked = validateMotionJson(candidate, { context: this.motionContext() });
			if (checked.errors.length > 0 || !checked.composition) return;
			const cloned = cloneJson(checked.composition);
			this.inner.change((screen) => {
				(screen as ScreenHostDeathConfig).__screenMeta!.motion = cloned;
			});
		} catch {
			// Mutators never throw
		}
	}

	setMotionBackground(preset: "bg_3d_vignette" | "bg_proc_competitivo" | "bg_voxel_cubes" | null): void {
		if (this._readOnly) return;
		const current = this.metaSnapshot.motion;
		if (!current) return;
		try {
			const candidate = cloneJson(current);
			if (preset === null) {
				delete candidate.backgroundPreset;
			} else {
				candidate.backgroundPreset = preset;
			}
			if (preset !== "bg_voxel_cubes") {
				delete candidate.backgroundScene;
				delete candidate.backgroundTimeline;
			}
			const checked = validateMotionJson(candidate, { context: this.motionContext() });
			if (checked.errors.length > 0 || !checked.composition) return;
			const cloned = cloneJson(checked.composition);
			this.inner.change((screen) => {
				(screen as ScreenHostDeathConfig).__screenMeta!.motion = cloned;
			});
		} catch {
			// Mutators never throw
		}
	}

	// ─── Phases & Tracks (delegated to DeathExperienceStore) ──────────────

	phase(phaseId: string): ScreenPhase | undefined {
		return this.inner.phase(phaseId);
	}

	addPhase(afterId?: string): string | null {
		if (this._readOnly) return null;
		return this.inner.addPhase(afterId);
	}

	removePhase(phaseId: string): void {
		if (this._readOnly) return;
		this.inner.removePhase(phaseId);
	}

	movePhase(phaseId: string, toIndex: number): void {
		if (this._readOnly) return;
		this.inner.movePhase(phaseId, toIndex);
	}

	updatePhase(
		phaseId: string,
		patch: { name?: string; advance?: DeathPhaseAdvance; world?: Partial<DeathWorldConfig> | null },
	): void {
		if (this._readOnly) return;
		this.inner.updatePhase(phaseId, patch);
	}

	track(phaseId: string, trackId: string): ScreenTrack | undefined {
		return this.inner.track(phaseId, trackId);
	}

	addTrack(phaseId: string, mod: DeathModuleInfo): string | null {
		if (this._readOnly) return null;
		return this.inner.addTrack(phaseId, mod);
	}

	updateTrack(
		phaseId: string,
		trackId: string,
		patch: Partial<Pick<DeathTrack, "name" | "enabled" | "startTime" | "duration">> & {
			params?: Record<string, unknown>;
			keyframes?: ScreenTrackKeyframe[];
		},
	): void {
		if (this._readOnly) return;
		if (patch.keyframes !== undefined) {
			const phase = this.inner.phase(phaseId);
			const index = phase?.tracks.findIndex((t) => t.id === trackId) ?? -1;
			if (!phase || index < 0) return;
			this.inner.change(() => {
				const current = phase.tracks[index]!;
				const next = normalizeDeathTrack(
					{
						...current,
						...patch,
						params: { ...current.params, ...(patch.params ?? {}) },
						keyframes: patch.keyframes,
					},
					index,
				);
				if (next) phase.tracks[index] = next;
			});
			return;
		}
		this.inner.updateTrack(phaseId, trackId, patch);
	}

	/** Applies an Anime.js easing string (including `cubicBezier(...)`) to a track's ease param and keyframes. */
	setTrackEasing(phaseId: string, trackId: string, easing: string): void {
		if (this._readOnly) return;
		const trimmed = typeof easing === "string" ? easing.trim() : "";
		if (!/^[a-zA-Z]+(\([\d.,\s-]*\))?$/.test(trimmed)) return;
		const track = this.track(phaseId, trackId);
		if (!track) return;
		const nextKeyframes: DeathTrackKeyframe[] = track.keyframes.map((kf) => ({
			...kf,
			easing: trimmed,
		}));
		this.updateTrack(phaseId, trackId, {
			params: { ease: trimmed },
			keyframes: nextKeyframes,
		});
	}

	removeTrack(phaseId: string, trackId: string): void {
		if (this._readOnly) return;
		this.inner.removeTrack(phaseId, trackId);
	}

	// ─── Save ─────────────────────────────────────────────────────────────

	/** Builds the normalized payload ready to be persisted via `/api/screen-presets`. */
	buildSavePayload(notes?: string): ScreenPresetSavePayload {
		return normalizeScreenPresetSavePayload({
			presetId: this._presetId,
			name: this._name,
			description: this._description,
			kind: this.kind,
			isPublished: this._isPublished,
			data: this.experience,
			notes,
		});
	}

	async save(notes?: string): Promise<void> {
		this.pendingNotes = notes;
		try {
			await this.inner.save();
		} finally {
			this.pendingNotes = undefined;
			if (this._readOnly) this.inner.dirty = false;
		}
	}
}
