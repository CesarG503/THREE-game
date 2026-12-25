/**
 * DeathExperiencePlayer — runs a v3 DeathExperience phase by phase.
 *
 * Each phase gets its tracks played by a fresh engine (the death-lab
 * CompositionEngine in game) and ends by its advance rule:
 *   time   → after durationMs ("respawn_delay" = the mode's delay)
 *   input  → when the player triggers the action (optional timeout)
 *   signal → when the map logic emits the signal (optional timeout)
 *   data   → when the data arrives (e.g. the server-verified kill), always with a timeout
 * After the last phase the player stays "finished" until stop() (respawn/spectate).
 *
 * World settings (time scale, freeze, desaturation) apply for the whole
 * experience; a phase can override them while it runs. stop() always
 * restores normal time and colors.
 *
 * Everything the player touches comes through `DeathPlayerHost`, so it is
 * testable without Three.js, Anime.js or the game.
 */

import {
	DEFAULT_DEATH_WORLD,
	type DeathExperience,
	type DeathExperienceActionType,
	type DeathPhase,
	type DeathPhaseDataField,
	type DeathWorldConfig,
} from "../../types/deathExperience.types";

/** Plays one phase's tracks. Returned cleanup runs on stop(). */
export type PhaseRunner = (phase: DeathPhase) => (() => void) | void;

export interface DeathPlayerHost {
	runPhase: PhaseRunner;
	applyWorld(world: DeathWorldConfig): void;
	schedule(fn: () => void, ms: number): () => void;
	onPhaseChange?(phase: DeathPhase | null, index: number): void;
}

export type DeathPlayerEvent =
	| { kind: "input"; action: DeathExperienceActionType }
	| { kind: "signal"; signal: string }
	| { kind: "data"; field: DeathPhaseDataField };

export interface DeathPlayerOptions {
	respawnDelayMs: number;
	/** Skip slow motion and freeze (accessibility: reduce motion). */
	reduceMotion?: boolean;
}

export class DeathExperiencePlayer {
	private index = -1;
	private stopped = false;
	private cancelTimer: (() => void) | null = null;
	private cancelFreeze: (() => void) | null = null;
	private cleanups: Array<() => void> = [];
	/** Data that arrived before the phase waiting for it started. */
	private arrived = new Set<DeathPhaseDataField>();

	constructor(
		private readonly experience: DeathExperience,
		private readonly host: DeathPlayerHost,
		private readonly options: DeathPlayerOptions,
	) {}

	get phaseIndex(): number {
		return this.index;
	}

	get currentPhase(): DeathPhase | null {
		return this.experience.phases[this.index] ?? null;
	}

	get isFinished(): boolean {
		return !this.stopped && this.index >= this.experience.phases.length;
	}

	start(): void {
		if (this.index !== -1 || this.stopped) return;
		const world = this.effectiveWorld(null);
		if (world.freezeMs > 0) {
			this.host.applyWorld({ ...world, timeScale: 0 });
			this.cancelFreeze = this.host.schedule(() => {
				this.cancelFreeze = null;
				if (!this.stopped) this.host.applyWorld(this.effectiveWorld(this.currentPhase));
			}, world.freezeMs);
		}
		this.enterPhase(0);
	}

	/** Feeds an input, signal or data event; advances the current phase if it was waiting for it. */
	notify(event: DeathPlayerEvent): void {
		if (this.stopped) return;
		if (event.kind === "data") this.arrived.add(event.field);
		const phase = this.currentPhase;
		if (!phase) return;
		const rule = phase.advance;
		const matches =
			(rule.kind === "input" && event.kind === "input" && rule.action === event.action) ||
			(rule.kind === "signal" && event.kind === "signal" && rule.signal === event.signal) ||
			(rule.kind === "data" && event.kind === "data" && rule.field === event.field);
		if (matches) this.advance();
	}

	/** Ends the experience: cancels timers, cleans every phase up and restores the world. */
	stop(): void {
		if (this.stopped) return;
		this.stopped = true;
		this.cancelTimer?.();
		this.cancelFreeze?.();
		this.cancelTimer = this.cancelFreeze = null;
		for (const cleanup of this.cleanups.reverse()) {
			try {
				cleanup();
			} catch (err) {
				console.warn("[DeathExperiencePlayer] cleanup failed:", err);
			}
		}
		this.cleanups = [];
		this.host.applyWorld({ ...DEFAULT_DEATH_WORLD });
		this.host.onPhaseChange?.(null, -1);
	}

	private advance(): void {
		this.cancelTimer?.();
		this.cancelTimer = null;
		this.enterPhase(this.index + 1);
	}

	private enterPhase(index: number): void {
		if (this.stopped) return;
		this.index = index;
		const phase = this.currentPhase;
		if (!this.cancelFreeze) this.host.applyWorld(this.effectiveWorld(phase));
		this.host.onPhaseChange?.(phase, index);
		if (!phase) return; // finished: hold the last frame until stop()

		try {
			const cleanup = this.host.runPhase(phase);
			if (typeof cleanup === "function") this.cleanups.push(cleanup);
		} catch (err) {
			console.error(`[DeathExperiencePlayer] phase "${phase.id}" failed:`, err);
		}
		if (this.stopped || this.index !== index) return; // runPhase may have stopped or advanced us

		const rule = phase.advance;
		if (rule.kind === "data" && this.arrived.has(rule.field)) {
			this.advance();
			return;
		}
		const ms =
			rule.kind === "time"
				? rule.durationMs === "respawn_delay" ? this.options.respawnDelayMs : rule.durationMs
				: rule.timeoutMs;
		if (ms !== undefined) {
			this.cancelTimer = this.host.schedule(() => {
				this.cancelTimer = null;
				if (this.index === index) this.advance();
			}, Math.max(0, ms));
		}
	}

	private effectiveWorld(phase: DeathPhase | null): DeathWorldConfig {
		const world = { ...this.experience.world, ...(phase?.world ?? {}) };
		if (this.options.reduceMotion) return { ...world, timeScale: 1, freezeMs: 0 };
		return world;
	}
}

/** True when the experience changes anything beyond the HUD (worth starting a player for). */
export function experienceNeedsPlayer(experience: DeathExperience | undefined): experience is DeathExperience {
	if (!experience) return false;
	const w = experience.world;
	if (w.timeScale !== 1 || w.desaturate > 0 || w.freezeMs > 0 || (w.sky && w.sky !== "map")) return true;
	return experience.phases.some((p) => p.tracks.some((t) => t.enabled) || p.world !== undefined);
}
