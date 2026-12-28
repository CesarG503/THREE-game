/**
 * DeathExperienceStore — the one place that loads, changes, undoes and saves
 * a mode's death experience. Both editor levels (basic panel and the full
 * studio) go through it, so they can never disagree.
 *
 *  - Load: `ensure()` fills defaults and migrates anything older than v3.
 *  - Change: `change(fn)` records undo history, applies the edit and keeps
 *    `deathScreen.experience` in step with the HUD fields (title, message,
 *    palette, recipe, actions). Studio code that mutates the screen in place
 *    calls `record()` before and `touch()` after, which does the same.
 *  - World (slow motion, freeze, grey) is authored on the experience and
 *    mirrored to the legacy fields the old runtime still reads.
 *  - Save: `save()` calls the host's persist function and tracks
 *    modified / saving / saved / error, ignoring results from an old mode.
 *
 * No DOM: testable in node.
 */

import { DEATH_SKY_MAP, normalizeDeathSky } from "../../types/deathLandscapes";
import type { DeathActionButtonType, DeathScreenAnimationPreset, DeathScreenConfig, DeathScreenElement, ExperienceModeProfile } from "../../types/experienceMode.types";
import {
	createDefaultDeathScreenElements,
	DEATH_ACTION_TYPES,
	migrateDeathScreenConfig,
	normalizeDeathScreenBackground,
	normalizeDeathScreenElements,
} from "../../types/experienceMode.types";
import {
	DEATH_BASIC_STATS,
	DEATH_EXPERIENCE_TONES,
	DEATH_EXPERIENCE_VERSION,
	DEATH_EXPERIENCE_LIMITS,
	DEFAULT_DEATH_WORLD,
	normalizeDeathAction,
	normalizeDeathPhase,
	normalizeDeathTrack,
	type DeathExperience,
	type DeathExperienceAction,
	type DeathBasicStat,
	type DeathExperienceBasic,
	type DeathExperienceTone,
	type DeathPhase,
	type DeathPhaseAdvance,
	type DeathTrack,
	type DeathTrackLane,
	type DeathWorldConfig,
} from "../../types/deathExperience.types";
import { sanitizeColor, sanitizeText } from "../../utils/sanitize";
import { createDeathScreenTemplate } from "../deathScreen/DeathScreenTemplates";
import type { DeathScreenTemplateId } from "../../types/experienceMode.types";

export type DeathSaveState = "modified" | "saving" | "saved" | "error";
export type DeathPersist = () => Promise<{ version: number; hasPendingChanges?: boolean }>;

export interface DeathExperienceStoreOptions {
	savedVersion?: number | null;
	modified?: boolean;
	persist?: DeathPersist;
	maxHistory?: number;
	/** Called after every change (the host marks the map dirty, re-renders previews). */
	onChange?: () => void;
}

/** Labels used when the basic panel adds an action button. */
export const DEATH_ACTION_LABELS: Record<DeathActionButtonType, string> = {
	respawn: "Reaparecer",
	spectate: "Espectar",
	restart: "Reiniciar",
	lobby: "Volver a la sala",
	spectate_killer: "Ver a tu asesino",
	switch_loadout: "Cambiar equipamiento",
	report: "Reportar",
};

/** Labels used when the basic panel shows a stat. */
export const DEATH_STAT_LABELS: Record<DeathBasicStat, string> = {
	xpGained: "XP ganada",
	score: "Puntuación",
	killCount: "Bajas",
	placement: "Puesto",
	timeAlive: "Tiempo vivo",
	damageDealt: "Daño hecho",
	damageTaken: "Daño recibido",
};

/** Tone picks the entrance animation style (it is a starting point, every element can override it). */
export const TONE_PRESET: Record<DeathExperienceTone, DeathScreenAnimationPreset> = {
	neutral: "subtle",
	dramatic: "cinematic",
	playful: "arcade",
	tactical: "tactical",
	horror: "dramatic",
};

const TEXT_MAX = { title: 60, message: 160 };

/** What the store needs to know about a module to add a track for it (no Three.js / Anime.js). */
export interface DeathModuleInfo {
	id: string;
	name: string;
	category: string;
	defaultParams: Record<string, unknown>;
}

const LANE_BY_CATEGORY: Record<string, DeathTrackLane> = {
	camera: "camera",
	transition: "camera",
	character: "character",
	effect: "world",
	hud: "hud",
	audio: "audio",
};

/** Where a phase's content ends (ms): the end of its last track. */
export function phaseContentMs(phase: DeathPhase): number {
	return phase.tracks.reduce((max, t) => Math.max(max, t.startTime + t.duration), 0);
}

function uid(prefix: string): string {
	return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export class DeathExperienceStore {
	private _mode: ExperienceModeProfile;
	private undoStack: string[] = [];
	private redoStack: string[] = [];
	private readonly maxHistory: number;
	private readonly listeners = new Set<() => void>();
	private persist?: DeathPersist;
	private onChange?: () => void;

	dirty: boolean;
	saveState: DeathSaveState;
	saveError = "";
	savedVersion: number | null;
	isSaving = false;
	/** Bumped on every change; a save only clears `dirty` if nothing changed meanwhile. */
	revision = 0;
	/** Bumped when another mode is loaded; late save results for the old one are dropped. */
	private session = 0;

	constructor(mode: ExperienceModeProfile, opts: DeathExperienceStoreOptions = {}) {
		this._mode = mode;
		this.persist = opts.persist;
		this.onChange = opts.onChange;
		this.maxHistory = Math.max(1, opts.maxHistory ?? 40);
		this.savedVersion = opts.savedVersion ?? null;
		this.dirty = opts.modified === true;
		this.saveState = this.dirty ? "modified" : "saved";
		this.ensure();
	}

	get mode(): ExperienceModeProfile {
		return this._mode;
	}

	get screen(): DeathScreenConfig {
		return this._mode.deathScreen;
	}

	get experience(): DeathExperience {
		this.ensure();
		return this.screen.experience!;
	}

	get canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	get canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Loads another mode. The same mode again counts as an external edit. */
	setMode(mode: ExperienceModeProfile): void {
		const same = this._mode.id === mode.id;
		this._mode = mode;
		if (same) {
			this.markModified();
		} else {
			this.undoStack = [];
			this.redoStack = [];
			this.dirty = false;
			this.saveState = "saved";
			this.saveError = "";
			this.revision += 1;
			this.session += 1;
		}
		this.ensure();
		this.emit();
	}

	/** Fills missing parts and migrates to v3. Safe to call any time. */
	ensure(): void {
		const mode = this._mode;
		if (!mode.deathScreen) {
			mode.deathScreen = {
				enabled: true,
				title: "HAS MUERTO",
				message: "Volviendo al punto de inicio...",
				subtitle: "Volviendo al punto de inicio...",
				accentColor: "#00d2ff",
				backgroundColor: "#090b0e",
				buttons: [{ id: "btn_respawn", action: "respawn", label: "Reaparecer", isPrimary: true }],
				elements: createDefaultDeathScreenElements(),
			};
		}
		const screen = mode.deathScreen;
		if (!screen.elements || screen.elements.length === 0) screen.elements = createDefaultDeathScreenElements();
		screen.elements = normalizeDeathScreenElements(screen.elements);
		if (!screen.background) screen.background = normalizeDeathScreenBackground(undefined, screen.backgroundColor);
		if ((screen.version ?? 0) < DEATH_EXPERIENCE_VERSION || !screen.experience) {
			const migrated = migrateDeathScreenConfig(screen, mode);
			screen.version = migrated.version;
			screen.experience = migrated.experience;
		}
		this.syncExperience();
	}

	// ─── History ──────────────────────────────────────────────────────────

	/** Saves the current screen as an undo step (call before an in-place edit). */
	record(): void {
		this.undoStack.push(JSON.stringify(this.screen));
		if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
		this.redoStack = [];
	}

	undo(): boolean {
		return this.step(this.undoStack, this.redoStack);
	}

	redo(): boolean {
		return this.step(this.redoStack, this.undoStack);
	}

	private step(from: string[], to: string[]): boolean {
		const snapshot = from.pop();
		if (!snapshot) return false;
		try {
			const restored = JSON.parse(snapshot) as DeathScreenConfig;
			to.push(JSON.stringify(this.screen));
			this._mode.deathScreen = restored;
			this.touch();
			return true;
		} catch (err) {
			console.error("[DeathExperienceStore] could not restore history step:", err);
			return false;
		}
	}

	// ─── Changes ──────────────────────────────────────────────────────────

	/** Records an undo step, runs `edit`, then syncs and notifies. */
	change(edit: (screen: DeathScreenConfig, mode: ExperienceModeProfile) => void): void {
		this.record();
		edit(this.screen, this._mode);
		this.touch();
	}

	/** After an in-place edit: syncs the experience, marks modified, notifies. */
	touch(): void {
		this.markModified();
		this.onChange?.(); // the host may adjust fields (e.g. title from the title element) — sync after it
		this.syncExperience();
		this.emit();
	}

	/** Marks the experience modified without other side effects. */
	markModified(): void {
		this.dirty = true;
		this.saveState = "modified";
		this.saveError = "";
		this.revision += 1;
	}

	/** Copies the HUD fields the experience mirrors (title, message, palette, recipe, actions). */
	syncExperience(): void {
		const screen = this.screen;
		const exp = screen.experience;
		if (!exp) return;
		exp.basic.title = screen.title;
		exp.basic.message = screen.message;
		exp.basic.palette = { accent: screen.accentColor, background: screen.backgroundColor };
		if (screen.templateId) exp.basic.recipeId = screen.templateId;
		else delete exp.basic.recipeId;
		exp.basic.showKiller = (screen.elements ?? []).some((e) => (e.type === "killer_info" || e.type === "killer_card") && e.visible !== false);
		exp.actions = this.deriveActions();
		const rows = screen.rewards?.enabled ? screen.rewards.rows ?? [] : [];
		exp.basic.stats = DEATH_BASIC_STATS.filter((stat) => rows.some((r) => r.type === "stat" && r.dataKey === stat && r.visible !== false));
	}

	/** Shows or hides one stat in the rewards panel (adds the row the first time). */
	setStat(stat: DeathBasicStat, show: boolean): void {
		if (!DEATH_BASIC_STATS.includes(stat)) return;
		this.change((screen) => {
			const rewards = (screen.rewards ??= { enabled: false, rows: [] });
			const rows = (rewards.rows ??= []);
			const row = rows.find((r) => r.type === "stat" && r.dataKey === stat);
			if (row) row.visible = show;
			else if (show) rows.push({ id: `stat_${stat}`, type: "stat", label: DEATH_STAT_LABELS[stat], dataKey: stat, visible: true, condition: "always" });
			if (show) rewards.enabled = true;
		});
	}

	/** Actions are the visible action buttons of the HUD (or the legacy button list without elements). */
	private deriveActions(): DeathExperienceAction[] {
		const buttons = (this.screen.elements ?? [])
			.filter((e) => e.type === "action_button" && e.visible !== false)
			.map((e) => ({ id: e.id, label: e.content || DEATH_ACTION_LABELS[e.action ?? "respawn"], action: e.action ?? "respawn", isPrimary: e.isPrimary }));
		const source = buttons.length > 0 || (this.screen.elements ?? []).length > 0 ? buttons : this.screen.buttons ?? [];
		return source.map((b, i) => normalizeDeathAction(b, i)).filter((a): a is DeathExperienceAction => a !== null);
	}

	// ─── Basic settings ───────────────────────────────────────────────────

	get basic(): DeathExperienceBasic {
		return this.experience.basic;
	}

	setTexts(patch: { title?: string; message?: string }): void {
		this.change((screen) => {
			if (patch.title !== undefined) {
				const title = sanitizeText(patch.title, TEXT_MAX.title) || "HAS MUERTO";
				const old = screen.title;
				screen.title = title;
				for (const e of screen.elements ?? []) if (e.type === "title" && e.content === old) e.content = title;
			}
			if (patch.message !== undefined) {
				const message = sanitizeText(patch.message, TEXT_MAX.message);
				const old = screen.message;
				screen.message = message;
				screen.subtitle = message;
				for (const e of screen.elements ?? []) if (e.type === "subtitle" && e.content === old) e.content = message;
			}
		});
	}

	setAccent(color: string): void {
		const accent = sanitizeColor(color, "");
		if (!accent) return;
		this.change((screen) => {
			const old = screen.accentColor;
			screen.accentColor = accent;
			if (screen.rewards && (!screen.rewards.accentColor || screen.rewards.accentColor === old)) screen.rewards.accentColor = accent;
		});
	}

	setTone(tone: DeathExperienceTone): void {
		if (!DEATH_EXPERIENCE_TONES.includes(tone)) return;
		this.change((screen) => {
			this.experience.basic.tone = tone;
			screen.animations = { ...(screen.animations ?? {}), preset: TONE_PRESET[tone] };
		});
	}

	setShowKiller(show: boolean): void {
		this.change((screen) => {
			const killers = (screen.elements ?? []).filter((e) => e.type === "killer_info" || e.type === "killer_card");
			if (killers.length > 0) {
				for (const e of killers) e.visible = show;
			} else if (show) {
				screen.elements = [...(screen.elements ?? []), ...normalizeDeathScreenElements([{
					id: `elem_killer_${Date.now()}`, name: "Tarjeta del asesino", type: "killer_card",
					x: 50, y: 58, width: 36, height: 10, style: { color: "#ffffff", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 10, padding: 10 },
				}])];
			}
		});
	}

	/** Respawn delay of the mode (seconds) and whether respawn waits for the button. */
	setRespawn(patch: { delaySeconds?: number; waitForButton?: boolean }): void {
		this.change((_screen, mode) => {
			if (patch.delaySeconds !== undefined && Number.isFinite(patch.delaySeconds)) {
				mode.respawnDelay = Math.round(Math.max(0, Math.min(60, patch.delaySeconds)) * 10) / 10;
			}
			if (patch.waitForButton !== undefined) {
				mode.respawnDelayBehavior = patch.waitForButton ? "button" : "auto";
				for (const phase of this.experience.phases) {
					const a = phase.advance;
					if (patch.waitForButton && a.kind === "time" && a.durationMs === "respawn_delay") phase.advance = { kind: "input", action: "respawn" };
					else if (!patch.waitForButton && a.kind === "input" && a.action === "respawn" && a.timeoutMs === undefined) phase.advance = { kind: "time", durationMs: "respawn_delay" };
				}
			}
		});
	}

	/** World effects, mirrored to the legacy fields the HUD runtime still reads. */
	setWorld(patch: Partial<Omit<DeathWorldConfig, "sky">> & { sky?: string | null }): void {
		this.change((screen) => {
			const world: DeathWorldConfig = { ...DEFAULT_DEATH_WORLD, ...this.experience.world };
			if ("sky" in patch) {
				const sky = normalizeDeathSky(patch.sky);
				if (sky && sky !== DEATH_SKY_MAP) world.sky = sky;
				else delete world.sky;
			}
			if (patch.timeScale !== undefined && Number.isFinite(patch.timeScale)) world.timeScale = Math.max(0.05, Math.min(1, patch.timeScale));
			if (patch.desaturate !== undefined && Number.isFinite(patch.desaturate)) world.desaturate = Math.max(0, Math.min(1, patch.desaturate));
			if (patch.freezeMs !== undefined && Number.isFinite(patch.freezeMs)) world.freezeMs = Math.round(Math.max(0, Math.min(5000, patch.freezeMs)));
			this.experience.world = world;
			screen.transitions = { ...(screen.transitions ?? {}), slowMotion: world.timeScale < 1, freezeDuration: world.freezeMs / 1000 };
		});
	}

	/** Whether the HUD has a button for `action`. */
	hasAction(action: DeathActionButtonType): boolean {
		return (this.screen.elements ?? []).some((e) => e.type === "action_button" && e.action === action && e.visible !== false);
	}

	/** Adds or hides the action button for `action`. */
	setAction(action: DeathActionButtonType, enabled: boolean): void {
		if (!DEATH_ACTION_TYPES.includes(action)) return;
		this.change((screen) => {
			const elements = screen.elements ?? (screen.elements = []);
			const existing = elements.filter((e) => e.type === "action_button" && e.action === action);
			if (existing.length > 0) {
				for (const e of existing) e.visible = enabled;
				return;
			}
			if (!enabled) return;
			const buttons = elements.filter((e) => e.type === "action_button" && e.visible !== false);
			const lowest = buttons.reduce((y, e) => Math.max(y, e.y), 70);
			const added: DeathScreenElement[] = normalizeDeathScreenElements([{
				id: `elem_action_${action}_${Date.now()}`, name: DEATH_ACTION_LABELS[action], type: "action_button", action,
				content: DEATH_ACTION_LABELS[action], isPrimary: buttons.length === 0,
				x: 50, y: Math.min(94, lowest + (buttons.length > 0 ? 9 : 0)), width: 30, height: 7,
				style: { color: "#ffffff", backgroundColor: buttons.length === 0 ? screen.accentColor : "rgba(255,255,255,0.1)", borderRadius: 8, fontWeight: "700", textAlign: "center" },
			}]);
			screen.elements = [...elements, ...added];
		});
	}

	/** Replaces the screen with a template copy. Everything stays editable; the id is only a "based on" label. */
	applyTemplate(templateId: DeathScreenTemplateId): void {
		this.change((screen) => {
			const keepExperience = screen.experience;
			Object.assign(screen, createDeathScreenTemplate(templateId, screen));
			if (!screen.experience) screen.experience = keepExperience;
		});
	}

	// ─── Phases and tracks (pro editor) ──────────────────────────────────
	// Every edit goes back through the map-data normalizers, so the editor can
	// never produce something the game would reject or that breaks the limits.

	get phases(): DeathPhase[] {
		return this.experience.phases;
	}

	phase(phaseId: string): DeathPhase | undefined {
		return this.phases.find((p) => p.id === phaseId);
	}

	/** Adds a 1.5 s phase after `afterId` (or at the end). Returns its id, or null at the limit. */
	addPhase(afterId?: string): string | null {
		if (this.phases.length >= DEATH_EXPERIENCE_LIMITS.maxPhases) return null;
		const id = uid("phase");
		this.change(() => {
			const phases = this.experience.phases;
			const at = afterId ? phases.findIndex((p) => p.id === afterId) + 1 : phases.length;
			phases.splice(at <= 0 ? phases.length : at, 0, { id, name: `Fase ${phases.length + 1}`, advance: { kind: "time", durationMs: 1500 }, tracks: [] });
		});
		return id;
	}

	/** Removes a phase; the last remaining phase cannot be removed. */
	removePhase(phaseId: string): void {
		if (this.phases.length <= 1 || !this.phase(phaseId)) return;
		this.change(() => {
			this.experience.phases = this.experience.phases.filter((p) => p.id !== phaseId);
		});
	}

	movePhase(phaseId: string, toIndex: number): void {
		const from = this.phases.findIndex((p) => p.id === phaseId);
		const to = Math.max(0, Math.min(this.phases.length - 1, Math.round(toIndex)));
		if (from < 0 || from === to) return;
		this.change(() => {
			const phases = this.experience.phases;
			const [moved] = phases.splice(from, 1);
			phases.splice(to, 0, moved);
		});
	}

	/** Renames, changes the advance rule or the world override (null clears it). */
	updatePhase(phaseId: string, patch: { name?: string; advance?: DeathPhaseAdvance; world?: Partial<DeathWorldConfig> | null }): void {
		const index = this.phases.findIndex((p) => p.id === phaseId);
		if (index < 0) return;
		this.change(() => {
			const current = this.experience.phases[index];
			const raw: any = { ...current, ...patch };
			if (patch.world === null) delete raw.world;
			const next = normalizeDeathPhase(raw, index);
			if (next) this.experience.phases[index] = next;
		});
	}

	/** Adds a track for a module at the start of the phase. Returns its id, or null. */
	addTrack(phaseId: string, mod: DeathModuleInfo): string | null {
		const phase = this.phase(phaseId);
		if (!phase || phase.tracks.length >= DEATH_EXPERIENCE_LIMITS.maxTracksPerPhase) return null;
		const id = uid("track");
		const duration = typeof mod.defaultParams.duration === "number" ? mod.defaultParams.duration : 1500;
		const track = normalizeDeathTrack({
			id, name: mod.name, moduleId: mod.id, lane: LANE_BY_CATEGORY[mod.category] ?? "world",
			enabled: true, startTime: 0, duration, params: { ...mod.defaultParams }, keyframes: [],
		}, phase.tracks.length);
		if (!track) return null;
		this.change(() => {
			this.phase(phaseId)?.tracks.push(track);
		});
		return id;
	}

	track(phaseId: string, trackId: string): DeathTrack | undefined {
		return this.phase(phaseId)?.tracks.find((t) => t.id === trackId);
	}

	/** Changes timing, name, enabled or params (params are merged). */
	updateTrack(phaseId: string, trackId: string, patch: Partial<Pick<DeathTrack, "name" | "enabled" | "startTime" | "duration">> & { params?: Record<string, unknown> }): void {
		const phase = this.phase(phaseId);
		const index = phase?.tracks.findIndex((t) => t.id === trackId) ?? -1;
		if (!phase || index < 0) return;
		this.change(() => {
			const current = phase.tracks[index];
			const next = normalizeDeathTrack({ ...current, ...patch, params: { ...current.params, ...(patch.params ?? {}) } }, index);
			if (next) phase.tracks[index] = next;
		});
	}

	removeTrack(phaseId: string, trackId: string): void {
		const phase = this.phase(phaseId);
		if (!phase?.tracks.some((t) => t.id === trackId)) return;
		this.change(() => {
			phase.tracks = phase.tracks.filter((t) => t.id !== trackId);
		});
	}

	// ─── Save ─────────────────────────────────────────────────────────────

	async save(): Promise<void> {
		if (this.isSaving) return;
		if (!this.persist) {
			this.saveState = "error";
			this.saveError = "No hay un guardado persistente configurado. Usa Construcción > Guardar Mapa (Descargar).";
			this.emit();
			return;
		}
		const revision = this.revision;
		const session = this.session;
		this.isSaving = true;
		this.saveState = "saving";
		this.saveError = "";
		this.emit();
		try {
			const result = await this.persist();
			if (session !== this.session) return;
			this.savedVersion = result.version;
			this.dirty = this.revision !== revision || result.hasPendingChanges === true;
			this.saveState = this.dirty ? "modified" : "saved";
		} catch (error) {
			if (session !== this.session) return;
			this.dirty = true;
			this.saveState = "error";
			this.saveError = error instanceof Error ? error.message : "No se pudo guardar el mapa.";
			console.error("No se pudo guardar la pantalla de muerte en el mapa:", error);
		} finally {
			this.isSaving = false;
			this.emit();
		}
	}

	private emit(): void {
		for (const listener of this.listeners) {
			try {
				listener();
			} catch (err) {
				console.error("[DeathExperienceStore] listener failed:", err);
			}
		}
	}
}
