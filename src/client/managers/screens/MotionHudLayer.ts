/**
 * Viper Motion HUD: a map's `gameConfig.screens.hudMotion` composition drawn over the game while playing.
 *
 * Presentation only. It never reads game objects: the game pushes what it already exposes through two
 * narrow entry points, `onLogicSignal` (map logic signals from `game.emitSignal`) and `onHealthChanged`
 * (the character's own `healthChanged` event). MotionGameFeed derives the countdown, phase and health events
 * and forwards them to the renderer's authorized API, which only accepts the contract's closed lists.
 */
import { createMotionRenderer, type MotionRenderer } from "../../ui/studio/MotionCompositionRenderer";
import type { MotionComposition } from "../../ui/studio/ViperMotion";
import { HEALTH_CRITICAL_RATIO, MotionGameFeed } from "./MotionGameFeed";

export const MOTION_HUD_LAYER_ID = "motion-hud-layer";
/** Below the death screen and editor panels, above the world and the classic HUD (z-index 800). */
const HUD_Z_INDEX = "810";
export { HEALTH_CRITICAL_RATIO };

export interface MotionHudContext {
	mapName: string;
	mode: string;
	playerName: string;
}

export class MotionHudLayer {
	private readonly host: HTMLElement;
	private renderer: MotionRenderer | null;
	private readonly feed: MotionGameFeed;

	constructor(composition: MotionComposition, context: MotionHudContext, options: { reducedMotion?: boolean } = {}) {
		const variables = { map_name: context.mapName, mode: context.mode, player_name: context.playerName };
		this.host = document.createElement("div");
		this.host.id = MOTION_HUD_LAYER_ID;
		this.host.setAttribute("aria-hidden", "true");
		this.host.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${HUD_Z_INDEX};`;
		document.body.appendChild(this.host);
		// Throws on an invalid composition; the caller keeps the classic HUD in that case.
		try {
			this.renderer = createMotionRenderer(composition, { context: "hud", variables, reducedMotion: options.reducedMotion });
		} catch (error) {
			this.host.remove();
			throw error;
		}
		const renderer = this.renderer;
		this.feed = new MotionGameFeed(renderer);
		this.host.appendChild(renderer.element);
		renderer.setAuthorizedData?.({ map_name: context.mapName, player_name: context.playerName });
		renderer.start();
	}

	/** Map logic signal (sequences, buttons, triggers) as emitted by `game.emitSignal`. */
	onLogicSignal(signalName: string): void {
		if (this.renderer) this.feed.onLogicSignal(signalName);
	}

	/** The local character's `healthChanged` payload. Derives `damage_taken` and `health_critical` edges. */
	onHealthChanged(current: number, max: number): void {
		if (this.renderer) this.feed.onHealthChanged(current, max);
	}

	/** A running timed block of the map's logic sequence (see MotionGameFeed.onSequenceTimer). */
	onSequenceTimer(remainingSeconds: number, blockIndex: number): void {
		if (this.renderer) this.feed.onSequenceTimer(remainingSeconds, blockIndex);
	}

	dispose(): void {
		this.renderer?.dispose();
		this.renderer = null;
		this.host.remove();
	}
}
