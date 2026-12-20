import type {
	DeathScreenConfig,
	DeathState,
	DeathActionButtonType,
	ExperienceModeProfile,
	DeathContext,
} from "../types/experienceMode.types";
import {
	evaluateDynamicTokens,
	sanitizeImageUrl,
	normalizeDeathScreenBackground,
	DEFAULT_DEATH_SCREEN_VIGNETTE,
	resolveDeathScreenRewardRows,
	anchorTranslate,
} from "../types/experienceMode.types";
import { DeathAnimationService, loadAnime } from "../managers/DeathAnimationService";
import { isTextInput } from "../input/InteractionCoordinator";
import { createDeathCubeScene, type DeathCubeScene } from "./studio/DeathCubeBackground";
import { createSpatialCompositionScene, type SpatialCompositionScene } from "./studio/SpatialCompositionScene";
import { MOTION_FONTS, MOTION_PARTICLE_LAYER_TYPES, buildMotionVector, isSafeMotionStyleValue, expandMotionTimeline, reducedMotionCss, splitMotionLayers, splitMotionTimeline, getMotionPhaseDuration, resolveMotionColorRef, validateMotionCss, validateMotionJson, type MotionComposition, type MotionSegmentIndex } from "./studio/ViperMotion";
import { motionLayerBox } from "./studio/MotionLayout";
import { MotionParticleField } from "./studio/MotionParticles";
import { applyMotionFinalStates, applyMotionInitialStates, getMotionPhaseSpan, playMotionTracks, playMotionExitSnapshot, cancelMotionExitSnapshots } from "./studio/MotionTimeline";
import { MotionLayerLifecycle } from "./studio/MotionLayerLifecycle";
import { applyMotionAlphaMattes, applyMotionIdentity, applyMotionLayerClip, motionMatteSourceIds } from "./studio/MotionLayerDecor";
import { MotionAudioCues } from "./studio/MotionAudioCues";
import { getAssetFileBlob } from "../platform/api";
import { applyDeathAmbient, applyDeathOverlay } from "./deathScreen/DeathAmbientFx";
import { createDefaultCubeEnvironment, type DeathCubeRenderHost } from "./deathScreen/DeathCubeEnvironment";
import {
	buildKillerCard,
	buildKillFeed,
	buildPlacement,
	buildProgressBar,
	buildRadialTimer,
	fitInside,
	playHudKeyframes,
	respawnProgress,
	type HudLiveWidget,
} from "./deathScreen/DeathHudRuntime";
import type { DeathScreenElement, DeathScreenKeyframe } from "../types/experienceMode.types";
import { resetGameHud, suppressGameHud } from "./hudSuppression";
import { ensureViperTheme } from "./viperTheme";

/** Hand-made keyframes of an element (top-level or inside its animation). */
function elementKeyframes(elem: DeathScreenElement): DeathScreenKeyframe[] {
	if (Array.isArray(elem.keyframes) && elem.keyframes.length > 0) return elem.keyframes;
	if (Array.isArray(elem.animation?.keyframes) && elem.animation!.keyframes!.length > 0) return elem.animation!.keyframes!;
	return [];
}

export type DeathScreenActionCallback = (action: DeathActionButtonType) => void;

export function parseToRgba(colorStr: string, fallbackAlpha = 0.9): string {
	if (!colorStr || typeof colorStr !== "string") {
		return `rgba(13, 15, 23, ${fallbackAlpha})`;
	}
	const trimmed = colorStr.trim();

	// Match hex #rgb, #rgba, #rrggbb, #rrggbbaa
	if (trimmed.startsWith("#")) {
		let hex = trimmed.slice(1);
		if (hex.length === 3 || hex.length === 4) {
			hex = hex.split("").map((c) => c + c).join("");
		}
		if (hex.length === 6 || hex.length === 8) {
			const r = parseInt(hex.slice(0, 2), 16);
			const g = parseInt(hex.slice(2, 4), 16);
			const b = parseInt(hex.slice(4, 6), 16);
			const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : fallbackAlpha;
			return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
		}
	}

	// Match rgba(r, g, b, a) or rgb(r, g, b)
	const match = trimmed.match(/^rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
	if (match) {
		const r = match[1];
		const g = match[2];
		const b = match[3];
		const a = match[4] !== undefined ? match[4] : fallbackAlpha;
		return `rgba(${r}, ${g}, ${b}, ${a})`;
	}

	return trimmed;
}

export class DeathScreen {
	private element: HTMLDivElement;
	private bgLayer: HTMLDivElement;
	private card: HTMLDivElement;
	private visualContainer: HTMLDivElement;
	private titleEl: HTMLHeadingElement;
	private messageEl: HTMLParagraphElement;
	private statusEl: HTMLParagraphElement;
	private countdownEl: HTMLParagraphElement;
	private buttonsContainer: HTMLDivElement;
	private previewBanner: HTMLDivElement;

	private intervalId: number | null = null;
	private respawnAt = 0;
	private onActionCallback: DeathScreenActionCallback | null = null;
	private isPreviewing = false;
	private currentButtons: Array<{ button: HTMLButtonElement; action: DeathActionButtonType; isPrimary?: boolean }> = [];
	private countdownElements: Array<{ el: HTMLElement; template: string; fallback?: string; layerId?: string }> = [];
	/** Progress bars and radial timers that follow the respawn countdown. */
	private liveWidgets: HudLiveWidget[] = [];
	private respawnTotalSeconds = 0;
	/** Cancels running keyframe animations of HUD elements. */
	private hudAnimationCancels: Array<() => void> = [];
	private onResize = () => this.fitElementsInside();
	private lastDeathState: DeathState | null = null;
	private hiddenHudElements: Array<{ element: HTMLElement; visibility: string }> = [];
	private motionStyle: HTMLStyleElement | null = null;
	private motionAnimations: Array<{ cancel: () => void }> = [];
	private motionLifecycle: MotionLayerLifecycle | null = null;
	private motionSplit: MotionSegmentIndex | null = null;
	private motionParamProps: string[] = [];
	/** The composition's sound cues (enter, ambient, exit), the same player as the Motion renderer. */
	private motionAudio: MotionAudioCues | null = null;
	private motionAudioAbort: AbortController | null = null;
	private motionAudioUrls: string[] = [];
	private cubeScene: DeathCubeScene | null = null;
	private spatialScene: SpatialCompositionScene | null = null;
	private hiddenStudioCanvases: Array<{ element: HTMLElement; visibility: string }> = [];
	private motionRun = 0;
	/** Creative particles of the composition (same emitter as the other Motion screens). */
	private particleField: MotionParticleField | null = null;
	private actionGuardTimer: ReturnType<typeof setTimeout> | null = null;
	private actionFallback: HTMLElement | null = null;
	private essentialAction: HTMLElement | null = null;
	private isExiting = false;
	private renderHost?: DeathCubeRenderHost;
	private previewHiddenElements: Array<{ element: HTMLElement; display: string }> = [];
	private previewBodyOverflow: string | null = null;
	public animationService: DeathAnimationService;
	/** Called once when a preview closes (Probar uses it to stop the world experience). */
	public onPreviewClosed: (() => void) | null = null;

	constructor(onAction?: DeathScreenActionCallback, renderHost?: DeathCubeRenderHost) {
		this.onActionCallback = onAction || null;
		this.renderHost = renderHost;
		this.animationService = new DeathAnimationService();

		if (typeof document === "undefined") {
			const dummy: any = {
				style: {},
				append: () => {},
				appendChild: () => {},
				remove: () => {},
				dataset: {},
				setAttribute: () => {},
			};
			this.element = dummy;
			this.bgLayer = dummy;
			this.card = dummy;
			this.visualContainer = dummy;
			this.titleEl = dummy;
			this.messageEl = dummy;
			this.statusEl = dummy;
			this.countdownEl = dummy;
			this.buttonsContainer = dummy;
			this.previewBanner = dummy;
			return;
		}

		this.element = document.createElement("div");
		this.element.id = "viper-death-screen";
		this.element.setAttribute("role", "alertdialog");
		this.element.setAttribute("aria-modal", "true");
		this.element.setAttribute("aria-label", "Pantalla de muerte");
		this.element.style.cssText = `
			position: fixed;
			inset: 0;
			z-index: 9999;
			display: none;
			align-items: center;
			justify-content: center;
			padding: 0;
			box-sizing: border-box;
			overflow: hidden;
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
			user-select: none;
			pointer-events: auto;
			overflow: hidden;
			transition: opacity 0.25s ease;
		`;
		const responsiveStyle = document.createElement("style");
		responsiveStyle.textContent = `
			@media (max-width: 760px) {
				#viper-death-visual-viewport .viper-death-title {
					width: 94% !important;
					font-size: clamp(22px, 4.2vw, 38px) !important;
					letter-spacing: clamp(1px, .42vw, 3px) !important;
					line-height: 1 !important;
				}
				#viper-death-visual-viewport .viper-death-subtitle {
					width: 90% !important;
					font-size: clamp(9px, 1.8vw, 13px) !important;
					letter-spacing: clamp(.4px, .2vw, 1.2px) !important;
					line-height: 1.2 !important;
				}
				#viper-death-visual-viewport .viper-death-stats,
				#viper-death-visual-viewport .viper-death-killer_info {
					width: 84% !important;
					font-size: clamp(9px, 1.75vw, 12px) !important;
					letter-spacing: .5px !important;
					padding: 8px !important;
				}
				#viper-death-visual-viewport .viper-death-element.viper-death-text {
					font-size: clamp(11px, 2.5vw, 14px) !important;
					letter-spacing: .2px !important;
					line-height: 1.25 !important;
					white-space: normal !important;
					overflow-wrap: anywhere;
				}
				#viper-death-visual-viewport .viper-death-action_button {
					font-size: clamp(10px, 2vw, 14px) !important;
					letter-spacing: .7px !important;
					padding: 9px !important;
				}
			}
		`;
		this.element.appendChild(responsiveStyle);

		// Preview top banner
		this.previewBanner = document.createElement("div");
		this.previewBanner.style.cssText = `
			position: absolute;
			top: 18px;
			left: 50%;
			transform: translateX(-50%);
			background: rgba(0, 0, 0, 0.75);
			border: 1px solid rgba(255, 255, 255, 0.25);
			padding: 6px 16px;
			border-radius: 20px;
			font-size: 13px;
			font-weight: 600;
			color: #ffd166;
			display: none;
			align-items: center;
			gap: 12px;
			backdrop-filter: blur(8px);
			z-index: 10000;
		`;
		const bannerText = document.createElement("span");
		bannerText.textContent = "MODO PREVISUALIZACIÓN";
		const closePreviewBtn = document.createElement("button");
		closePreviewBtn.type = "button";
		closePreviewBtn.textContent = "Cerrar Vista Previa";
		closePreviewBtn.style.cssText = `
			background: #e63946;
			color: white;
			border: none;
			padding: 4px 10px;
			border-radius: 12px;
			cursor: pointer;
			font-size: 12px;
			font-weight: bold;
		`;
		closePreviewBtn.onclick = () => this.hide();
		this.previewBanner.append(bannerText, closePreviewBtn);
		this.element.appendChild(this.previewBanner);

		// Dedicated Background Layer (isolated from UI elements and element animations)
		this.bgLayer = document.createElement("div");
		this.bgLayer.id = "viper-death-bg-layer";
		this.bgLayer.style.cssText = `
			position: absolute;
			inset: -5%;
			width: 110%;
			height: 110%;
			overflow: hidden;
			pointer-events: none;
			z-index: 0;
		`;
		this.element.appendChild(this.bgLayer);

		// Visual Layout Viewport Container (for v2 schema)
		this.visualContainer = document.createElement("div");
		this.visualContainer.id = "viper-death-visual-viewport";
		this.visualContainer.style.cssText = `
			position: absolute;
			top: env(safe-area-inset-top, 0px);
			right: env(safe-area-inset-right, 0px);
			bottom: env(safe-area-inset-bottom, 0px);
			left: env(safe-area-inset-left, 0px);
			overflow: hidden;
			display: none;
			pointer-events: auto;
			container-type: size;
			color: #ffffff;
		`;
		// container-type: anchored / proportional Motion layers measure against this box (motionLayerBox).
		// color: text without its own color is white, as in the Studio (dark on dark before, NEON-03).
		this.element.appendChild(this.visualContainer);

		// Central Card (for legacy v1 fallback)
		this.card = document.createElement("div");
		this.card.style.cssText = `
			width: min(480px, 92vw);
			padding: 38px 32px 32px;
			border-radius: 20px;
			box-shadow: 0 24px 80px rgba(0, 0, 0, 0.65), 0 0 30px rgba(0, 0, 0, 0.3);
			text-align: center;
			box-sizing: border-box;
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 14px;
		`;

		this.titleEl = document.createElement("h1");
		this.titleEl.style.cssText = `
			margin: 0;
			font-size: clamp(26px, 6vw, 36px);
			font-weight: 800;
			letter-spacing: 0.08em;
			text-transform: uppercase;
		`;

		this.messageEl = document.createElement("p");
		this.messageEl.style.cssText = `
			margin: 0;
			font-size: 15px;
			line-height: 1.5;
			color: rgba(255, 255, 255, 0.85);
			max-width: 400px;
		`;

		this.statusEl = document.createElement("p");
		this.statusEl.style.cssText = `
			margin: 0;
			font-size: 14px;
			font-weight: 600;
			letter-spacing: 0.02em;
			color: rgba(255, 255, 255, 0.6);
		`;

		this.countdownEl = document.createElement("p");
		this.countdownEl.setAttribute("aria-live", "polite");
		this.countdownEl.style.cssText = `
			min-height: 22px;
			margin: 0;
			font-size: 14px;
			font-weight: 700;
			letter-spacing: 0.04em;
		`;

		this.buttonsContainer = document.createElement("div");
		this.buttonsContainer.style.cssText = `
			display: flex;
			flex-wrap: wrap;
			gap: 12px;
			justify-content: center;
			margin-top: 10px;
			width: 100%;
		`;

		this.card.append(this.titleEl, this.messageEl, this.statusEl, this.countdownEl, this.buttonsContainer);
		this.element.appendChild(this.card);
		document.body.appendChild(this.element);
	}

	setActionCallback(callback: DeathScreenActionCallback) {
		this.onActionCallback = callback;
	}

	show(state: DeathState) {
		cancelMotionExitSnapshots();
		resetGameHud("death");
		suppressGameHud("death");
		if (this.isPreviewing) this.restorePreviewChrome();
		this.clearCountdown();
		this.clearCustomMotion();
		this.respawnAt = 0;
		this.isPreviewing = false;
		this.lastDeathState = state;
		if (typeof document === "undefined") {
			return;
		}
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.handleKeyDown);
			window.addEventListener("keydown", this.handleKeyDown);
		}
		this.previewBanner.style.display = "none";

		const mode = state.activeMode;
		const config = mode.deathScreen;

		if (!config.enabled) {
			this.renderHost?.setDeathScreenScene?.(null);
			this.element.style.display = "none";
			this.restoreGameplayHud();
			return;
		}
		this.hideGameplayHud();

		this.applyVisualStyles(config);

		// A composition that fails to render never leaves the player without the engine's own death card.
		try {
			if (Array.isArray(config.elements) && (config.version === 2 || config.elements.length > 0)) {
				this.card.style.display = "none";
				this.visualContainer.style.display = "block";
				this.renderVisualElements(config, state);
			} else {
				this.renderLegacyCard(config, state);
			}
		} catch (error) {
			console.warn("[Viper Motion] La pantalla de muerte personalizada falló; se muestra la de respaldo:", error);
			this.clearCountdown();
			this.visualContainer.replaceChildren();
			this.renderLegacyCard(config, state);
		}
		this.ensureEssentialAction(state);

		this.updateRespawnButtonState();

		const isReducedMotion = config.accessibility?.reduceMotion || this.animationService.isReducedMotion();
		const hasMotion = Boolean(config.motion && validateMotionJson(config.motion).composition?.compatibleTypes.includes("death"));
		let motionApplied = hasMotion;
		try {
			this.applyCustomMotion(config, isReducedMotion);
		} catch (error) {
			console.warn("[Viper Motion] La animación de la pantalla de muerte falló; continúa sin ella:", error);
			this.clearCustomMotion();
			motionApplied = false;
		}
		this.element.style.display = "flex";
		if (!motionApplied) {
			this.startEntrance(config);
		}

		// Auto-focus primary button for screen-readers and gamepad/keyboard navigation
		setTimeout(() => {
			const primary = this.currentButtons.find((b) => b.isPrimary) || this.currentButtons[0];
			if (primary && primary.button && typeof primary.button.focus === "function") {
				primary.button.focus();
			}
		}, 50);
	}

	showPreview(
		mode: ExperienceModeProfile,
		previewState: "respawn" | "last_life" | "game_over" | "spectator" = "respawn",
		previewContext?: Partial<DeathContext>
	) {
		// A new preview replaces the old one: let its owner clean up first.
		const previous = this.onPreviewClosed;
		this.onPreviewClosed = null;
		previous?.();
		if (this.isPreviewing) this.restorePreviewChrome();
		this.clearCountdown();
		this.clearCustomMotion();
		this.respawnAt = 0;
		this.isPreviewing = true;
		if (typeof document === "undefined") {
			return;
		}
		if (typeof document.querySelectorAll === "function") {
			for (const node of document.querySelectorAll<HTMLElement>("#construction-menu, .studio-canvas-viewport, #viper-studio-fullscreen-overlay")) {
				this.hiddenStudioCanvases.push({ element: node, visibility: node.style.visibility });
				node.style.visibility = "hidden";
			}
		}
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.handleKeyDown);
			window.addEventListener("keydown", this.handleKeyDown);
		}
		this.hidePreviewChrome();
		this.previewBanner.style.display = "flex";

		const isRespawn = previewState === "respawn" || previewState === "last_life";
		const mockState: DeathState = {
			cause: previewContext?.cause || "damage",
			willRespawn: isRespawn,
			respawnDelay: isRespawn ? Math.max(0, mode.respawnDelay ?? 3) : 0,
			remainingRespawns: previewState === "last_life" ? 1 : (previewState === "game_over" ? 0 : (mode.respawns ?? 3)),
			activeMode: mode,
			context: {
				cause: previewContext?.cause || "damage",
				killerName: previewContext?.killerName ?? "Fantasma_99",
				killerWeapon: previewContext?.killerWeapon ?? "Rifle de Plasma",
				details: previewContext?.details ?? "Eliminado en sector central",
				...(mode.deathScreen.rewards?.enabled ? {
					xpGained: previewContext?.xpGained ?? 125,
					score: previewContext?.score ?? 840,
					killCount: previewContext?.killCount ?? 3,
					placement: previewContext?.placement ?? "#4",
					timeAlive: previewContext?.timeAlive ?? "03:42",
					damageDealt: previewContext?.damageDealt ?? 620,
					damageTaken: previewContext?.damageTaken ?? 440,
					rewards: previewContext?.rewards ?? (mode.deathScreen.rewards?.rows || [])
						.filter((r) => r.type === "reward")
						.map((r) => ({
							id: r.claimId || r.id,
							label: r.label ? `${r.label} [PREVIEW / DEMO]` : "Recompensa [DEMO]",
							value: "MUESTRA DEMO",
							icon: r.icon || "✦",
						})),
				} : {}),
				...previewContext,
			},
		};

		this.lastDeathState = mockState;
		const config = mode.deathScreen;
		this.applyVisualStyles(config);

		if (Array.isArray(config.elements) && (config.version === 2 || config.elements.length > 0)) {
			this.card.style.display = "none";
			this.visualContainer.style.display = "block";
			this.renderVisualElements(config, mockState);
		} else {
			this.visualContainer.style.display = "none";
			this.card.style.display = "flex";
			this.titleEl.textContent = config.title || "HAS MUERTO";
			this.messageEl.textContent = config.message || "Has sido eliminado de la partida.";

			if (previewState === "respawn") {
				this.statusEl.textContent = mode.respawns === -1 ? "Vidas: Infinitas" : `Vidas restantes: ${mode.respawns ?? 3}`;
				this.respawnAt = Date.now() + Math.max(0, mode.respawnDelay ?? 3) * 1000;
				this.updateCountdown();
				if (mockState.respawnDelay > 0) this.intervalId = setInterval(() => this.updateCountdown(), 100) as any;
			} else if (previewState === "last_life") {
				this.statusEl.textContent = "¡ÚLTIMA VIDA RESTANTE! (1 vida restante)";
				this.respawnAt = Date.now() + Math.max(0, mode.respawnDelay ?? 3) * 1000;
				this.updateCountdown();
				if (mockState.respawnDelay > 0) this.intervalId = setInterval(() => this.updateCountdown(), 100) as any;
			} else {
				this.statusEl.textContent = "No te quedan más vidas. Fin de la partida.";
				this.countdownEl.textContent = "Estado: Partida Finalizada";
			}

			this.renderButtons(config, isRespawn);
		}

		this.updateRespawnButtonState();

		// Trigger entrance animations in preview mode too
		const isReducedMotion = config.accessibility?.reduceMotion || this.animationService.isReducedMotion();
		const hasMotion = Boolean(config.motion && validateMotionJson(config.motion).composition?.compatibleTypes.includes("death"));
		this.applyCustomMotion(config, isReducedMotion);
		this.element.style.display = "flex";
		if (!hasMotion) {
			this.startEntrance(config);
		}
	}

	private hideGameplayHud() {
		if (typeof document === "undefined" || typeof document.getElementById !== "function" || this.hiddenHudElements.length > 0) return;
		for (const id of ["game-hud-layer", "motion-hud-layer", "crosshair", "chat-container", "inventory-container"]) {
			const element = document.getElementById(id);
			if (!element) continue;
			this.hiddenHudElements.push({ element, visibility: element.style.visibility });
			element.style.visibility = "hidden";
		}
	}

	private restoreGameplayHud() {
		for (const { element, visibility } of this.hiddenHudElements) element.style.visibility = visibility;
		this.hiddenHudElements = [];
	}

	private releaseMotionAudio(): void {
		this.motionAudio?.dispose();
		this.motionAudio = null;
		this.motionAudioAbort?.abort();
		this.motionAudioAbort = null;
		const urls = this.motionAudioUrls;
		this.motionAudioUrls = [];
		// Revoked after the cues stop, so a fading exit sound is not cut by a dead URL.
		if (urls.length) setTimeout(() => { for (const url of urls) URL.revokeObjectURL(url); }, 4000);
	}

	/** Sound cues through the same authorized asset path as the Motion renderer. */
	private createMotionAudio(motion: MotionComposition): MotionAudioCues | null {
		if (!motion.audio?.length) return null;
		const abort = new AbortController();
		this.motionAudioAbort = abort;
		const urls = this.motionAudioUrls;
		return new MotionAudioCues(motion.audio, async (assetId) => {
			const blob = await getAssetFileBlob(assetId, abort.signal);
			if (abort.signal.aborted) throw new Error("aborted");
			if (!/^audio\//.test(blob.type)) throw new Error("El recurso no es un sonido compatible.");
			const url = URL.createObjectURL(blob);
			urls.push(url);
			return url;
		});
	}

	private clearCustomMotion() {
		this.motionRun++;
		for (const animation of this.motionAnimations) animation.cancel();
		this.motionAnimations = [];
		this.motionLifecycle?.stop();
		this.motionLifecycle = null;
		this.motionSplit?.revert();
		this.motionSplit = null;
		for (const prop of this.motionParamProps) this.element?.style?.removeProperty(prop);
		this.motionParamProps = [];
		this.releaseMotionAudio();
		this.cubeScene?.dispose();
		this.cubeScene = null;
		this.spatialScene?.dispose();
		this.spatialScene = null;
		this.particleField?.dispose();
		this.particleField = null;
		this.visualContainer?.querySelector?.(".viper-motion-spatial-scene")?.remove();
		this.motionStyle?.remove();
		this.motionStyle = null;
		if (this.actionGuardTimer) clearTimeout(this.actionGuardTimer);
		this.actionGuardTimer = null;
		this.actionFallback?.remove();
		this.actionFallback = null;
	}

	/**
	 * Engine guarantee: once a composition's entrance has played, the primary action must be visible, on screen
	 * and on top. If the composition hides, shrinks, moves or covers it, the engine shows its own button, which
	 * composition CSS cannot select (Enter / Space also keep working, as always).
	 */
	private scheduleActionGuard(afterMs: number) {
		if (this.actionGuardTimer) clearTimeout(this.actionGuardTimer);
		const run = this.motionRun;
		this.actionGuardTimer = setTimeout(() => {
			this.actionGuardTimer = null;
			if (run === this.motionRun && !this.isExiting) {
				// A composition may animate a layer beyond the viewport during its entrance. Clamp the
				// settled pose only after the phase ends, so responsive fit never changes its keyframes.
				this.fitElementsInside();
				this.ensureActionReachable();
			}
		}, Math.max(0, afterMs));
	}

	private ensureActionReachable() {
		const primary = this.currentButtons.find((b) => b.isPrimary) || this.currentButtons[0];
		if (!primary || !this.element.isConnected) return;
		// Re-evaluate from the composition each time: an existing fallback can itself cover a
		// now-visible action button after the entrance animation has settled.
		this.actionFallback?.remove();
		this.actionFallback = null;
		const btn = primary.button;
		const rect = btn.getBoundingClientRect();
		const inView = rect.width >= 24 && rect.height >= 16 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
		const overlapsViewport = rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
		let opacity = 1;
		for (let node: HTMLElement | null = btn; node && node !== document.body; node = node.parentElement) {
			const style = getComputedStyle(node);
			if (style.display === "none" || style.visibility === "hidden") { opacity = 0; break; }
			opacity *= Number(style.opacity) || 0;
		}
		if (overlapsViewport) {
			// The action is engine-owned in the sense that it must remain usable. If an authored
			// decorative layer covers it, raise the real button before introducing a duplicate.
			btn.style.zIndex = "2147482000";
			btn.style.pointerEvents = "auto";
		}
		const hit = inView ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
		const onTop = !!hit && (hit === btn || btn.contains(hit));
		if (inView && opacity >= 0.2 && onTop) return;
		const fallback = document.createElement("button");
		fallback.type = "button";
		fallback.className = "viper-btn viper-btn--primary viper-death-action-fallback";
		fallback.textContent = primary.action === "respawn" ? "Reaparecer (Enter)" : `${btn.textContent?.trim() || "Continuar"} (Enter)`;
		const fallbackWidth = Math.max(160, Math.min(240, window.innerWidth - 16));
		let fallbackLeft = Math.round((window.innerWidth - fallbackWidth) / 2);
		let fallbackTop = Math.round(window.innerHeight * 0.94 - 44);
		if (overlapsViewport) {
			fallbackLeft = Math.round(Math.max(8, Math.min(window.innerWidth - fallbackWidth - 8, rect.left + (rect.width - fallbackWidth) / 2)));
			// Leave a clear visual gutter: authored buttons can extend beyond their CSS box while
			// transforms settle, so the fallback needs more than its nominal 44px height.
			const below = Math.round(rect.bottom + 20);
			const above = Math.round(rect.top - 64);
			if (below + 44 <= window.innerHeight - 8) fallbackTop = below;
			else if (above >= 8) fallbackTop = above;
			else fallbackTop = Math.round(Math.max(8, Math.min(window.innerHeight - 52, below)));
		}
		fallback.style.cssText = `position:fixed;left:${fallbackLeft}px;top:${fallbackTop}px;bottom:auto;transform:none;z-index:2147483000;pointer-events:auto;opacity:1;width:${fallbackWidth}px;min-width:${Math.min(220, fallbackWidth)}px;`;
		fallback.onclick = (e) => { e.stopPropagation(); this.triggerAction(primary.action); };
		this.element.appendChild(fallback);
		this.actionFallback = fallback;
	}

	private applyCustomMotion(config: DeathScreenConfig, reducedMotion: boolean) {
		const checkedMotion = config.motion ? validateMotionJson(config.motion).composition : undefined;
		const motion = checkedMotion?.compatibleTypes.includes("death") ? checkedMotion : undefined;
		const css = motion?.css || config.customCss;
		if (css) {
			const checked = validateMotionCss(css);
			if (!checked.errors.length) {
				this.motionStyle = document.createElement("style");
				// Reduced motion also stops the composition's CSS animations, not only its tracks.
				this.motionStyle.textContent = reducedMotion ? `${checked.css}
${reducedMotionCss()}` : checked.css;
				this.element.appendChild(this.motionStyle);
			}
		}
		if (!motion) return;
		if (motion.layers.some((layer) => layer.spatial)) {
			const host = document.createElement("div");
			host.className = "viper-motion-spatial-scene";
			host.style.cssText = "position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden";
			this.visualContainer.prepend(host);
			const above = motion.spatialScene?.above ? Array.from(this.visualContainer.children).find((child) => (child as HTMLElement).dataset.elementId === motion.spatialScene!.above) : undefined;
			above?.after(host);
			try { this.spatialScene = createSpatialCompositionScene(host, motion); }
			catch (error) { host.remove(); console.warn("[Viper Motion] La escena espacial no está disponible; la pantalla funcional continúa:", error); }
		}
		this.motionParamProps.push(...applyMotionIdentity(this.element, motion.identity));
		// Alpha track mattes, measured on each node's untransformed box (entrances may already scale the node).
		const nodeOf = (id: string) => this.visualContainer.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(id)}"]`) ?? undefined;
		const run = this.motionRun;
		applyMotionAlphaMattes(motion, nodeOf, (node) => {
			if (!node.isConnected) return null;
			const box = document.createElement("div");
			box.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;left:${node.style.left};top:${node.style.top};width:${node.style.width};height:${node.offsetHeight}px;translate:${node.style.translate || "none"};margin:${getComputedStyle(node).margin};`;
			node.parentElement?.appendChild(box);
			return box;
		}, () => run !== this.motionRun, (box) => box.remove(), (target, source) => {
			// Death elements grow with their text (min-height): the filled layer must cover the letters it shows.
			if (source.offsetHeight > target.offsetHeight) target.style.height = `${source.offsetHeight}px`;
			if (source.offsetWidth > target.offsetWidth) target.style.width = `${source.offsetWidth}px`;
		});
		this.motionAudio = this.createMotionAudio(motion);
		// Simple-level parameters as CSS custom properties, like the loading and transition renderer.
		for (const [id, param] of Object.entries(motion.params ?? {})) {
			const value = param.type === "font" ? MOTION_FONTS[String(param.value)] : String(param.value);
			if (value !== undefined) {
				this.element.style.setProperty(`--vm-${id}`, value);
				this.motionParamProps.push(`--vm-${id}`);
			}
		}
		if (reducedMotion) {
			const resolveFinal = (id: string) => this.visualContainer.querySelector<HTMLElement>(`[data-element-id="${id}"]`) ?? undefined;
			applyMotionFinalStates(resolveFinal, splitMotionTimeline(motion.timeline).enter, { appendTransform: true, composition: motion });
			this.motionLifecycle = new MotionLayerLifecycle(motion, resolveFinal);
			this.motionLifecycle.applyFinal(getMotionPhaseDuration(splitMotionTimeline(motion.timeline).enter, motion.labels) / (motion.speed ?? 1));
			this.cubeScene?.play(motion.backgroundTimeline || [], false, { labels: motion.labels });
			this.motionAudio?.playPhase("enter");
			this.motionAudio?.playPhase("ambient");
			this.scheduleActionGuard(150);
			return;
		}
		// Same track runner as the loading / transition screens (studio/MotionTimeline).
		// Tracks without a phase are "enter", so existing compositions play exactly as before.
		const resolveNode = (targetId: string) =>
			Array.from(this.visualContainer.children).find((child) => (child as HTMLElement).dataset.elementId === targetId) as HTMLElement | undefined;
		const phases = splitMotionTimeline(motion.timeline);
		this.motionSplit = splitMotionLayers(resolveNode, motion);
		applyMotionInitialStates(resolveNode, phases.enter, { appendTransform: true, composition: motion, segments: this.motionSplit });
		const enterSpan = getMotionPhaseSpan(resolveNode, phases.enter, { composition: motion, segments: this.motionSplit });
		this.cubeScene?.play(motion.backgroundTimeline || [], true, { labels: motion.labels, ambientStart: enterSpan });
		this.spatialScene?.playLive(enterSpan);
		for (const layer of motion.layers) {
			const node = layer.particles && MOTION_PARTICLE_LAYER_TYPES.has(layer.type) ? resolveNode(layer.id) : undefined;
			if (!node) continue;
			this.particleField ??= new MotionParticleField({ enter: { start: 0 }, ambient: { start: enterSpan } });
			this.particleField.attach(node, { ...layer.particles!, colors: layer.particles!.colors.map((c) => resolveMotionColorRef(c, motion) ?? c) });
		}
		this.particleField?.playLive();
		this.motionAnimations.push(...playMotionTracks(resolveNode, phases.enter, { composition: motion, segments: this.motionSplit }));
		this.motionLifecycle = new MotionLayerLifecycle(motion, resolveNode);
		this.motionLifecycle.playLive();
		this.motionAnimations.push(...playMotionTracks(resolveNode, phases.ambient, { loop: true, offset: enterSpan, composition: motion, segments: this.motionSplit }));
		this.motionAudio?.playPhase("enter");
		this.motionAudio?.playPhase("ambient", enterSpan);
		this.scheduleActionGuard(enterSpan + 150);
	}

	/** The engine's death card: title, message, lives, buttons and countdown, with no composition involved. */
	private renderLegacyCard(config: DeathScreenConfig, state: DeathState) {
		// Legacy fallback
		this.visualContainer.style.display = "none";
		this.card.style.display = "flex";

		// Set text content
		this.titleEl.textContent = config.title || "HAS MUERTO";

		if (state.cause === "fall") {
			this.messageEl.textContent = state.context?.details || config.message || "Has caído al vacío.";
		} else {
			this.messageEl.textContent = config.message || "Has sido eliminado de la partida.";
		}

		if (state.remainingRespawns === -1) {
			this.statusEl.textContent = "Vidas: Infinitas";
		} else if (state.remainingRespawns > 0) {
			this.statusEl.textContent = `Vidas restantes: ${state.remainingRespawns}`;
		} else {
			this.statusEl.textContent = "No te quedan más vidas.";
		}

		this.renderButtons(config, state.willRespawn);

		if (state.willRespawn && state.respawnDelay > 0) {
			this.respawnAt = Date.now() + state.respawnDelay * 1000;
			this.updateCountdown();
			this.intervalId = setInterval(() => this.updateCountdown(), 100) as any;
		} else if (state.willRespawn && state.respawnDelay === 0) {
			this.countdownEl.textContent = state.respawnDelayBehavior === "button"
				? "¡Listo para reaparecer!"
				: "Reaparición inmediata disponible";
		} else {
			this.countdownEl.textContent = "";
		}
	}

	/**
	 * Engine guarantee: a player who will respawn on a button press always has that button, even when a custom
	 * design left it out. The engine's own button stays reachable through ensureActionReachable and Enter.
	 */
	private ensureEssentialAction(state: DeathState) {
		this.essentialAction?.remove?.();
		this.essentialAction = null;
		if (!state.willRespawn || this.currentButtons.some((entry) => entry.action === "respawn")) return;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "viper-btn viper-btn--primary viper-death-action-fallback";
		button.dataset.action = "respawn";
		button.textContent = "Reaparecer (Enter)";
		button.style.cssText = "position:fixed;left:50%;bottom:6vh;transform:translateX(-50%);z-index:2147483000;pointer-events:auto;min-width:200px;";
		button.onclick = (event) => { event.stopPropagation(); if (this.canRespawnNow()) this.triggerAction("respawn"); };
		this.element.appendChild(button);
		this.essentialAction = button;
		this.currentButtons.push({ button, action: "respawn", isPrimary: !this.currentButtons.some((entry) => entry.isPrimary) });
	}

	hide() {
		this.essentialAction?.remove?.();
		this.essentialAction = null;
		this.isExiting = false;
		for (const { element, visibility } of this.hiddenStudioCanvases) element.style.visibility = visibility;
		this.hiddenStudioCanvases = [];
		resetGameHud("death");
		const closedPreview = this.isPreviewing ? this.onPreviewClosed : null;
		this.onPreviewClosed = null;
		this.clearCountdown();
		this.clearCustomMotion();
		this.restoreGameplayHud();
		this.stopHudAnimations();
		this.animationService.cancelScreenAnimations(true);
		this.renderHost?.setDeathScreenScene?.(null);
		this.restorePreviewChrome();
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.handleKeyDown);
			window.removeEventListener("resize", this.onResize);
		}
		if (this.element && this.element.style) {
			this.element.style.display = "none";
		}
		if (this.previewBanner && this.previewBanner.style) {
			this.previewBanner.style.display = "none";
		}
		this.isPreviewing = false;
		closedPreview?.();
	}

	destroy() {
		cancelMotionExitSnapshots();
		for (const { element, visibility } of this.hiddenStudioCanvases) element.style.visibility = visibility;
		this.hiddenStudioCanvases = [];
		this.clearCountdown();
		this.clearCustomMotion();
		this.restoreGameplayHud();
		this.stopHudAnimations();
		this.renderHost?.setDeathScreenScene?.(null);
		this.restorePreviewChrome();
		this.animationService.dispose();
		if (typeof window !== "undefined") {
			window.removeEventListener("keydown", this.handleKeyDown);
			window.removeEventListener("resize", this.onResize);
		}
		if (this.element && typeof this.element.remove === "function") {
			this.element.remove();
		}
	}

	private hidePreviewChrome(): void {
		if (typeof document === "undefined" || typeof document.querySelector !== "function") return;
		if (document.body && this.previewBodyOverflow === null) {
			this.previewBodyOverflow = document.body.style.overflow;
			document.body.style.overflow = "hidden";
		}
		for (const selector of ["#construction-menu", "#game-hud-layer", "#crosshair", "#chat-container", "#scope-ui-overlay"]) {
			const element = document.querySelector<HTMLElement>(selector);
			if (!element || this.previewHiddenElements.some((entry) => entry.element === element)) continue;
			this.previewHiddenElements.push({ element, display: element.style.display });
			element.style.display = "none";
		}
	}

	private restorePreviewChrome(): void {
		for (const entry of this.previewHiddenElements.splice(0)) {
			entry.element.style.display = entry.display;
		}
		if (typeof document !== "undefined" && document.body && this.previewBodyOverflow !== null) {
			document.body.style.overflow = this.previewBodyOverflow;
			this.previewBodyOverflow = null;
		}
	}

	private renderVisualElements(config: DeathScreenConfig, state: DeathState) {
		this.stopHudAnimations();
		this.visualContainer.innerHTML = "";
		this.countdownElements = [];
		this.liveWidgets = [];
		this.currentButtons = [];
		ensureViperTheme();
		if (typeof this.visualContainer.style.setProperty === "function") this.visualContainer.style.setProperty("--viper-accent", config.accentColor || "#ff3b47");
		// Cinematic grade over the game view: desaturate a bit, add contrast and a vignette (CSS only).
		const grade = document.createElement("div");
		grade.className = "viper-death-grade";
		grade.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:0;opacity:0;transition:opacity 250ms cubic-bezier(0.22,1,0.36,1);backdrop-filter:saturate(0.72) contrast(1.06);-webkit-backdrop-filter:saturate(0.72) contrast(1.06);background:radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.55) 100%);";
		this.visualContainer.appendChild(grade);
		if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => { grade.style.opacity = "1"; });
		else grade.style.opacity = "1";

		const willRespawn = state.willRespawn;
		const remainingLives = state.remainingRespawns;
		const isLastLife = remainingLives === 1;
		const isGameOver = !willRespawn && remainingLives === 0;
		const isSpectator = state.activeMode?.respawnPolicy === "spectator";

		const currentStateType: "respawn" | "last_life" | "game_over" | "spectator" = isSpectator
			? "spectator"
			: (isGameOver ? "game_over" : (isLastLife ? "last_life" : "respawn"));

		const elements = config.elements || [];
		const anchorAsTranslate = Boolean(config.motion);
		const checkedComposition = config.motion ? validateMotionJson(config.motion).composition : undefined;
		const motionLayers = checkedComposition?.layers;
		const motionLayersById = motionLayers ? new Map(motionLayers.map((layer) => [layer.id, layer])) : null;
		const matteSources = checkedComposition ? motionMatteSourceIds(checkedComposition) : null;
		// v2: the Studio's Ctrl+G frame (a container other elements point to with groupId) is an editing aid, not part of the composition.
		const studioGroupFrames = (config.motion as { schemaVersion?: number } | undefined)?.schemaVersion === 2
			? new Set(elements.filter((e) => e.groupId && e.groupId !== e.id).map((e) => e.groupId as string))
			: null;
		elements.forEach((elem) => {
			if (elem.visible === false) return;
			if (studioGroupFrames && elem.type === "container" && studioGroupFrames.has(elem.id)) return;

			// Condition Checks
			const cond = elem.conditions;
			if (cond) {
				if (cond.causes && cond.causes.length > 0 && !cond.causes.includes(state.cause)) {
					return;
				}
				if (cond.roles && cond.roles.length > 0) {
					const playerRole = (state as any).playerRoleId;
					if (playerRole && !cond.roles.includes(playerRole)) return;
				}
				if (cond.states && cond.states.length > 0 && !cond.states.includes(currentStateType)) {
					return;
				}
				if (cond.requireData && cond.requireData.length > 0) {
					if (cond.requireData.includes("killer") && !state.context?.killerName) {
						return;
					}
					if (cond.requireData.includes("countdown") && (!willRespawn || state.respawnDelay <= 0)) {
						return;
					}
				}
			}

			// Cause Overrides
			const override = elem.causeOverrides?.[state.cause];
			const contentTemplate = override?.content || elem.content || "";
			const elemColor = override?.color || elem.style?.color;

			// Token Evaluation with fallback
			// Stats: a line whose value the match didn't provide is not rendered (no "+—" placeholders).
			if (elem.type === "stats" && (contentTemplate.match(/\{[a-z_]+\}/g) || []).some((token) => !evaluateDynamicTokens(token, state, ""))) {
				return;
			}
			const resolvedText = elem.type === "stats"
				? contentTemplate.replace(/\{[a-z_]+\}/g, (token) => evaluateDynamicTokens(token, state, ""))
				: evaluateDynamicTokens(contentTemplate, state, elem.fallbackContent || "");

			// Hide if missing required data flag
			if (cond?.hideWhenMissingData && contentTemplate.includes("{killer_name}") && !state.context?.killerName) {
				return;
			}

			// If action button is respawn and player will not respawn:
			if (elem.type === "action_button" && elem.action === "respawn" && !willRespawn) {
				return;
			}

			const tagName = elem.type === "action_button"
				? "button"
				: (elem.type === "title" ? "h1" : (elem.type === "subtitle" || elem.type === "text" ? "p" : "div"));
			const el = document.createElement(tagName);
			el.className = `viper-death-element viper-death-${elem.type}`;
			if (elem.type === "title") el.className += " viper-title";
			else if (elem.type === "subtitle") el.className += " viper-subtitle";
			else if (elem.type === "action_button") el.className += elem.isPrimary ? " viper-btn viper-btn--primary" : " viper-btn viper-btn--ghost";
			el.dataset.elementId = elem.id;

			// Positioning & Anchors
			el.style.position = "absolute";
			el.style.left = `${elem.x}%`;
			el.style.top = `${elem.y}%`;
			el.style.width = `${elem.width}%`;
			el.style.minHeight = `${elem.height}%`;
			el.style.boxSizing = "border-box";
			el.style.zIndex = String(elem.zIndex ?? 1);
			// Decorative and informational layers must never steal clicks from functional actions.
			el.style.pointerEvents = elem.type === "action_button" ? "auto" : "none";

			// Screens that are not 16:9: the composition layer's anchor / kept proportions (same rule as the renderer).
			const motionLayer = motionLayers?.find((layer) => layer.id === elem.id);
			if (motionLayer && (motionLayer.anchor || motionLayer.keepAspect)) {
				const box = motionLayerBox({ ...motionLayer, x: elem.x, y: elem.y, width: elem.width, height: elem.height });
				el.style.left = box.left;
				el.style.top = box.top;
				if (box.width) el.style.width = box.width;
				if (box.height) {
					el.style.minHeight = box.height;
					if (motionLayer.keepAspect) el.style.height = box.height;
				}
			}

			const anchorTransform = anchorTranslate(elem.anchor);
			// Motion compositions animate transforms with Anime.js, which cannot keep a two-value translate() in the
			// transform it rewrites: the anchor goes to the separate `translate` property, which composes with it.
			if (anchorAsTranslate) {
				const match = /^translate\((.+), (.+)\)$/.exec(anchorTransform);
				const ax = match ? (match[1] === "0" ? "0px" : match[1]!) : "-50%";
				const ay = match ? (match[2] === "0" ? "0px" : match[2]!) : "-50%";
				el.style.translate = `${ax} ${ay}`;
				if (typeof el.style.setProperty === "function") {
					el.style.setProperty("--vdx-ax", ax);
					el.style.setProperty("--vdx-ay", ay);
				}
			}

			// Maps saved before the server checked element styles may hold unsafe values: they are skipped, never applied.
			const s: Record<string, any> = Object.fromEntries(Object.entries(elem.style || {}).filter(([, value]) => isSafeMotionStyleValue(value)));
			let transformStr = anchorAsTranslate ? "" : anchorTransform;
			if (typeof s.rotation === "number" && s.rotation !== 0) {
				transformStr += ` rotate(${s.rotation}deg)`;
			}
			if ((s.scaleX !== undefined && s.scaleX !== 1) || (s.scaleY !== undefined && s.scaleY !== 1)) {
				transformStr += ` scale(${s.scaleX ?? 1}, ${s.scaleY ?? 1})`;
			}
			transformStr = transformStr.trim();
			el.style.transform = transformStr;

			// Styling
			if (s.fontSize) el.style.fontSize = `${s.fontSize}px`;
			if (s.fontWeight) el.style.fontWeight = String(s.fontWeight);
			if (s.fontFamily) el.style.fontFamily = Object.prototype.hasOwnProperty.call(MOTION_FONTS, s.fontFamily) ? MOTION_FONTS[s.fontFamily]! : s.fontFamily;
			if (elemColor) el.style.color = elemColor;
			if (s.textAlign) el.style.textAlign = s.textAlign;
			if (s.textTransform) el.style.textTransform = s.textTransform;
			if (s.letterSpacing !== undefined) el.style.letterSpacing = typeof s.letterSpacing === "number" ? `${s.letterSpacing}px` : String(s.letterSpacing);
			if (s.lineHeight) el.style.lineHeight = String(s.lineHeight);
			if (s.whiteSpace) el.style.whiteSpace = s.whiteSpace;
			if (s.textStroke) (el.style as any).webkitTextStroke = s.textStroke;
			if (s.backgroundColor) el.style.backgroundColor = s.backgroundColor;
			if (s.gradient) el.style.backgroundImage = s.gradient;
			if (s.borderColor) el.style.borderColor = s.borderColor;
			if (s.borderWidth) el.style.borderWidth = `${s.borderWidth}px`;
			if (s.borderStyle) el.style.borderStyle = s.borderStyle;
			if (s.borderRadius !== undefined) el.style.borderRadius = `${s.borderRadius}px`;
			if (s.opacity !== undefined) el.style.opacity = String(s.opacity);
			if (s.backdropBlur) el.style.backdropFilter = `blur(${s.backdropBlur}px)`;
			if (s.padding !== undefined) el.style.padding = typeof s.padding === "number" ? `${s.padding}px` : s.padding;
			if (s.boxShadow) el.style.boxShadow = s.boxShadow;
			if (s.textShadow) el.style.textShadow = s.textShadow;
			if (s.transformOrigin) el.style.transformOrigin = s.transformOrigin;
			if (s.blendMode) el.style.mixBlendMode = s.blendMode;
			if (s.filter) el.style.filter = s.filter;
			if (s.clipPath) el.style.clipPath = s.clipPath;

			// Shape & Badge Specific Geometry
			if (elem.type === "shape" || s.shapeType) {
				const shape = s.shapeType || "rectangle";
				if (shape === "circle") el.style.borderRadius = "50%";
				else if (shape === "pill") el.style.borderRadius = "9999px";
				else if (shape === "triangle") el.style.clipPath = "polygon(50% 0%, 0% 100%, 100% 100%)";
				else if (shape === "hexagon") el.style.clipPath = "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)";
				else if (shape === "star") el.style.clipPath = "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)";
				else if (shape === "arrow") el.style.clipPath = "polygon(0% 20%, 60% 20%, 60% 0%, 100% 50%, 60% 100%, 60% 80%, 0% 80%)";
				else if (shape === "corner") el.style.clipPath = "polygon(0 0, 100% 0, 100% 25%, 25% 25%, 25% 100%, 0 100%)";
			} else if (elem.type === "badge") {
				el.style.display = "inline-flex";
				el.style.alignItems = "center";
				el.style.justifyContent = "center";
				if (s.borderRadius === undefined) el.style.borderRadius = "9999px";
				if (s.padding === undefined) el.style.padding = "4px 12px";
				if (!s.letterSpacing) el.style.letterSpacing = "0.08em";
			} else if (elem.type === "progress_bar") {
				this.liveWidgets.push(buildProgressBar(el, s.color || config.accentColor || "#00d2ff"));
			} else if (elem.type === "effect_overlay") {
				el.style.pointerEvents = "none";
				el.style.zIndex = "999";
				if (elem.content?.includes("scanlines")) {
					el.style.backgroundImage = "repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 1px, transparent 1px, transparent 3px)";
				} else if (elem.content?.includes("vignette")) {
					el.style.background = "radial-gradient(circle, transparent 40%, rgba(0,0,0,0.85) 100%)";
				}
				// viper light overlays: streaks, grid, impact flash, heartbeat, scrolling scanlines
				applyDeathOverlay(el, elem.content, config.accentColor || "#ff3b47", { reducedMotion: this.isLoopReduced(config) });
			}

			// Content injection (strict textContent to prevent XSS)
			const accent = config.accentColor || "#ff3b47";
			if (elem.type === "progress_bar" || elem.type === "effect_overlay") {
				// fill / light layer only: the content is a keyword, not text
			} else if ((elem.type as string) === "vector") {
				el.style.height = `${elem.height}%`;
				el.style.pointerEvents = "none";
				const vectorLayer = motionLayers?.find((layer) => layer.id === elem.id && layer.type === "vector");
				if (vectorLayer) {
					el.appendChild(buildMotionVector(vectorLayer).svg);
				}
			} else if (elem.type === "radial_timer") {
				if (!willRespawn) return;
				this.liveWidgets.push(buildRadialTimer(el, accent, contentTemplate, state));
			} else if (elem.type === "killer_card") {
				if (!buildKillerCard(el, state, accent, this.isPreviewing)) return;
			} else if (elem.type === "placement") {
				if (!buildPlacement(el, state, contentTemplate)) return;
			} else if (elem.type === "killfeed" && !contentTemplate.trim()) {
				buildKillFeed(el, state, accent); // empty content = built-in row; custom text keeps working
			} else if (elem.type === "image") {
				const sanitizedSrc = sanitizeImageUrl(elem.imageUrl);
				if (sanitizedSrc) {
					const img = document.createElement("img");
					img.src = sanitizedSrc;
					img.alt = elem.name || "Imagen de muerte";
					img.style.maxWidth = "100%";
					img.style.maxHeight = "100%";
					img.style.objectFit = "contain";
					img.style.pointerEvents = "none";
					img.onerror = () => {
						img.style.display = "none";
						if (elem.fallbackContent || elem.content) {
							el.textContent = elem.fallbackContent || elem.content || "";
						}
					};
					el.appendChild(img);
				} else if (elem.fallbackContent || elem.content) {
					el.textContent = elem.fallbackContent || elem.content || "";
				}
			} else {
				el.textContent = resolvedText;
			}

			// Action Button Handling
			if (elem.type === "action_button") {
				const btn = el as HTMLButtonElement;
				btn.type = "button";
				btn.dataset.action = elem.action || "respawn";
				btn.tabIndex = 0;
				btn.style.cursor = "pointer";
				btn.style.userSelect = "none";
				btn.style.transition = "transform 0.15s ease, filter 0.15s ease";

				btn.onmouseenter = () => {
					btn.style.transform = `${transformStr} scale(1.03)`.trim();
					btn.style.filter = "brightness(1.15)";
				};
				btn.onmouseleave = () => {
					btn.style.transform = transformStr;
					btn.style.filter = "none";
				};

				btn.onclick = (e) => {
					e.stopPropagation();
					this.triggerAction(elem.action || "respawn");
				};

				this.currentButtons.push({
					button: btn,
					action: elem.action || "respawn",
					isPrimary: elem.isPrimary,
				});
			}

			// Countdown tracking
			if (elem.type === "respawn_countdown") {
				el.setAttribute("aria-live", "polite");
				this.countdownElements.push({
					el,
					template: contentTemplate,
					fallback: elem.fallbackContent,
					layerId: elem.id,
				});
			}

			// Looping light / motion, starting once the entrance has played.
			if (elem.ambient) {
				const entranceEnd = (elem.animation?.delay ?? 0) + (elem.animation?.duration ?? config.animations?.duration ?? 400);
				applyDeathAmbient(el, elem.ambient, config.accentColor || "#ff3b47", { reducedMotion: this.isLoopReduced(config), delayMs: entranceEnd });
			}

			// Masks and track mattes of the composition layer (the alpha matte follows in applyCustomMotion).
			if (motionLayer && motionLayersById) {
				applyMotionLayerClip(el, motionLayer, motionLayersById);
				if (matteSources!.has(elem.id)) el.style.visibility = "hidden";
			}

			this.visualContainer.appendChild(el);
		});

		this.renderRewardsPanel(config, state, currentStateType);

		// Start ticker if willRespawn and delay > 0
		if (willRespawn && state.respawnDelay > 0) {
			this.respawnTotalSeconds = state.respawnDelay;
			this.respawnAt = Date.now() + state.respawnDelay * 1000;
			this.updateCountdown();
			this.intervalId = setInterval(() => this.updateCountdown(), 100) as any;
		} else {
			this.respawnTotalSeconds = 0;
			for (const w of this.liveWidgets) w.update(1, 0);
		}
	}

	private isLoopReduced(config: DeathScreenConfig): boolean {
		const prefers = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		return config.accessibility?.reduceMotion === true || prefers;
	}

	private renderRewardsPanel(config: DeathScreenConfig, state: DeathState, currentState: "respawn" | "last_life" | "game_over" | "spectator") {
		const rewards = config.rewards;
		if (!rewards?.enabled) return;
		const rows = resolveDeathScreenRewardRows(config, state);
		if (rows.length === 0) return;

		const panel = document.createElement("section");
		panel.className = "viper-death-rewards viper-stats-card";
		panel.setAttribute("aria-label", rewards.title || "Recompensas");
		panel.style.cssText = `position:absolute;left:50%;bottom:7%;transform:translateX(-50%);z-index:20;max-width:min(760px,92vw);width:max-content;padding:14px 18px;border-radius:14px;border:1px solid ${rewards.accentColor || config.accentColor};background:${rewards.backgroundColor || "rgba(8,13,22,.88)"};color:#fff;box-sizing:border-box;backdrop-filter:blur(10px);font-family:inherit;`;
		const heading = document.createElement("strong"); heading.textContent = evaluateDynamicTokens(rewards.title || "Recompensas", state); heading.style.cssText = `display:block;color:${rewards.accentColor || config.accentColor};font-size:14px;margin-bottom:3px;`;
		if (this.isPreviewing) {
			const demoPill = document.createElement("span");
			demoPill.className = "studio-rewards-demo-pill";
			demoPill.style.cssText = "font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(255,180,0,0.2);color:#ffcc00;border:1px solid rgba(255,180,0,0.4);font-weight:700;margin-left:8px;letter-spacing:0.5px;";
			demoPill.textContent = "PREVIEW / DEMO";
			heading.appendChild(demoPill);
		}
		panel.appendChild(heading);
		if (rewards.copy) { const copy = document.createElement("div"); copy.textContent = evaluateDynamicTokens(rewards.copy, state); copy.style.cssText = "font-size:11px;opacity:.7;margin-bottom:9px"; panel.appendChild(copy); }
		const list = document.createElement("div"); list.style.cssText = `display:flex;flex-direction:${rewards.layout === "column" ? "column" : "row"};flex-wrap:wrap;gap:8px 16px;`;
		rows.forEach(({ row, value, icon, label }) => {
			const item = document.createElement("div"); item.style.cssText = `display:flex;align-items:center;gap:7px;font-size:12px;color:${row.color || "#fff"};`;
			const iconEl = document.createElement("span"); iconEl.textContent = icon; iconEl.setAttribute("aria-hidden", "true");
			const labelEl = document.createElement("span"); labelEl.textContent = label;
			const valueEl = document.createElement("b"); valueEl.textContent = String(value); valueEl.style.color = row.color || rewards.accentColor || config.accentColor;
			item.append(iconEl, labelEl, valueEl); list.appendChild(item);
		});
		panel.appendChild(list);
		this.visualContainer.appendChild(panel);
		const buttons = this.currentButtons.map((b) => b.button).filter((b) => b.isConnected);
		if (buttons.length > 0) {
			requestAnimationFrame(() => {
				const containerRect = this.visualContainer.getBoundingClientRect();
				const panelRect = panel.getBoundingClientRect();
				const overlapping = buttons.map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0 && r.bottom > panelRect.top && r.top < panelRect.bottom && r.right > panelRect.left && r.left < panelRect.right);
				if (overlapping.length === 0) return;
				const buttonsTop = Math.min(...overlapping.map((r) => r.top));
				panel.style.bottom = Math.max(0, containerRect.bottom - buttonsTop + 16) + "px";
			});
		}
	}

	private applyVisualStyles(config: DeathScreenConfig) {
		const bg = normalizeDeathScreenBackground(config.background, config.backgroundColor, config.backgroundImage);
		const bgType = bg.type || (bg.imageUrl ? "image" : "gradient");
		const rawBg = bg.color || config.backgroundColor || "rgba(13, 15, 23, 0.92)";
		const accent = config.accentColor || "#ff3b47";
		const blur = typeof config.transitions?.blur === "number"
			? config.transitions.blur
			: (typeof config.screenBlur === "number" ? config.screenBlur : 12);

		const cardBg = parseToRgba(rawBg, 0.94);
		// Accessibility check for reduced motion
		const prefersReducedMotion = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const isReducedMotion = config.accessibility?.reduceMotion || prefersReducedMotion;
		const hasCubeBackdrop = bgType === "viper_cubes" || Boolean(bg.cubeEnvironment);
		const rawCubeEnvironment = bg.cubeEnvironment || (hasCubeBackdrop ? createDefaultCubeEnvironment(bg) : null);
		const inheritMapLandscape = config.environment?.inheritMapLandscape === true;
		const cubeEnvironment = rawCubeEnvironment && inheritMapLandscape
			? { ...rawCubeEnvironment, composition: "hybrid" as const }
			: rawCubeEnvironment;
		this.renderHost?.setDeathScreenScene?.(cubeEnvironment, isReducedMotion, config.environment?.inheritMapLighting !== false);

		const duration = isReducedMotion ? 0 : (config.transitions?.duration ?? 0.25);
		this.element.style.transition = `opacity ${duration}s ease`;

		// Compose background layers inside dedicated bgLayer container
		if (this.bgLayer && this.bgLayer.style) {
			this.cubeScene?.dispose();
			this.cubeScene = null;
			this.bgLayer.innerHTML = "";
			this.bgLayer.style.background = "";
			this.bgLayer.style.filter = "";

			if (cubeEnvironment || inheritMapLandscape) {
				this.bgLayer.style.background = "transparent";
				this.bgLayer.style.backgroundColor = "transparent";
				const overlayOpacity = bg.overlayOpacity ?? (inheritMapLandscape && !cubeEnvironment ? 0.35 : 0);
				const overlayColor = bg.overlayColor || (bgType === "color" && bg.color ? bg.color : "rgba(2,5,11,.55)");
				if (overlayOpacity > 0) {
					const overlay = document.createElement("div");
					overlay.style.cssText = `position:absolute;inset:0;background:${overlayColor};opacity:${overlayOpacity};pointer-events:none;`;
					this.bgLayer.appendChild(overlay);
				}
			} else if (bgType === "color") {
				// Pure solid color without forced gradients
				this.bgLayer.style.backgroundColor = bg.color || rawBg;
			} else if (bgType === "gradient") {
				// Custom or preset gradient
				if (bg.gradient) {
					this.bgLayer.style.background = bg.gradient;
				} else {
					this.bgLayer.style.background = DEFAULT_DEATH_SCREEN_VIGNETTE;
				}
			} else if (bgType === "viper_cubes") {
				// If Three.js is unavailable, retain a clean color fallback; never fake 3D with CSS squares.
				this.bgLayer.style.backgroundColor = bg.color || "#050812";
				this.bgLayer.style.background = bg.gradient || DEFAULT_DEATH_SCREEN_VIGNETTE;
				const overlayOpacity = bg.overlayOpacity ?? 0.48;
				if (overlayOpacity > 0) {
					const overlayEl = document.createElement("div");
					overlayEl.className = "viper-death-cubes-readability-overlay";
					overlayEl.style.cssText = `position:absolute;inset:0;background:${bg.overlayColor || "rgba(3, 7, 15, 0.72)"};opacity:${overlayOpacity};pointer-events:none;z-index:1;`;
					this.bgLayer.appendChild(overlayEl);
				}
			} else if (bgType === "image" || bgType === "animated") {
				// Base backdrop color and gradient fallback for robustness if image fails or is loading
				this.bgLayer.style.backgroundColor = bg.color || "#05070c";
				this.bgLayer.style.background = bg.gradient || DEFAULT_DEATH_SCREEN_VIGNETTE;

				const imgUrl = bg.imageUrl;
				if (imgUrl) {
					const imgEl = document.createElement("div");
					imgEl.className = "viper-death-bg-image";
					imgEl.style.cssText = `
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						background-image: url("${imgUrl}");
						background-size: ${bg.imageFit || "cover"};
						background-position: ${bg.imagePosition || "center"};
						background-repeat: no-repeat;
						pointer-events: none;
					`;
					this.bgLayer.appendChild(imgEl);
				}
				if (bg.animation?.enabled && bg.animation.type === "voxel_cubes") {
					const motion = config.motion ? validateMotionJson(config.motion).composition : undefined;
					this.cubeScene = createDeathCubeScene(motion?.backgroundScene, isReducedMotion);
					this.bgLayer.appendChild(this.cubeScene.element);
				}

				// Readability overlay layer on top of image
				const overlayOpacity = bg.overlayOpacity ?? 0.7;
				if (overlayOpacity > 0) {
					const overlayEl = document.createElement("div");
					overlayEl.className = "viper-death-bg-overlay";
					overlayEl.style.cssText = `
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						background-color: ${bg.overlayColor || "rgba(0, 0, 0, 0.7)"};
						opacity: ${overlayOpacity};
						pointer-events: none;
					`;
					this.bgLayer.appendChild(overlayEl);
				}

				// Scanline decorative layer if requested
				if ((bg.animation?.type === "scanlines" || bg.pattern === "scanlines") && !isReducedMotion) {
					const scanlinesEl = document.createElement("div");
					scanlinesEl.className = "viper-death-bg-scanlines";
					scanlinesEl.style.cssText = `
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						background: repeating-linear-gradient(0deg, rgba(0,0,0,0.2) 0px, rgba(0,0,0,0.2) 1px, transparent 1px, transparent 3px);
						pointer-events: none;
						opacity: 0.8;
						z-index: 1;
					`;
					this.bgLayer.appendChild(scanlinesEl);
				}

				// Procedural pattern layer if configured
				if (bg.pattern && bg.pattern !== "none" && bg.pattern !== "scanlines") {
					const patternEl = document.createElement("div");
					patternEl.className = "viper-death-bg-pattern";
					patternEl.style.cssText = `
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						pointer-events: none;
						z-index: 1;
					`;
					if (bg.pattern === "grid") {
						patternEl.style.backgroundImage = "linear-gradient(to right, rgba(0,210,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,210,255,0.12) 1px, transparent 1px)";
						patternEl.style.backgroundSize = "24px 24px";
					} else if (bg.pattern === "dots") {
						patternEl.style.backgroundImage = "radial-gradient(circle, rgba(255,255,255,0.18) 1px, transparent 1px)";
						patternEl.style.backgroundSize = "18px 18px";
					} else if (bg.pattern === "vignette") {
						patternEl.style.background = "radial-gradient(circle at center, transparent 30%, rgba(0,0,0,0.85) 100%)";
					} else if (bg.pattern === "voronoi") {
						patternEl.style.background = "radial-gradient(circle at 20% 30%, rgba(0,210,255,0.15) 0%, transparent 40%), radial-gradient(circle at 80% 70%, rgba(255,0,85,0.12) 0%, transparent 40%)";
					}
					this.bgLayer.appendChild(patternEl);
				}

				// Procedural tactical vignette
				const vignetteAmount = typeof bg.vignette === "number" ? bg.vignette : (bg.vignette ? 35 : 0);
				if (vignetteAmount > 0) {
					const vigEl = document.createElement("div");
					vigEl.className = "viper-death-bg-vignette";
					vigEl.style.cssText = `
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						background: radial-gradient(circle at center, transparent ${Math.max(10, 100 - vignetteAmount)}%, rgba(0,0,0,${vignetteAmount / 100}) 100%);
						pointer-events: none;
						z-index: 2;
					`;
					this.bgLayer.appendChild(vigEl);
				}

				// Trigger independent background animation
				if ((bgType === "animated" || bg.animation?.enabled) && bg.animation?.type !== "voxel_cubes" && !isReducedMotion) {
					this.animationService.animateBackground(this.bgLayer, bg, { reducedMotion: isReducedMotion });
				} else {
					this.animationService.cancelBackgroundAnimation(true);
				}
			}
		}

		this.element.style.background = "transparent";

		const effectiveBlur = (bg.backdropBlur !== undefined) ? bg.backdropBlur : blur;
		const filterParts: string[] = [];
		if (bg.desaturation && bg.desaturation > 0) {
			filterParts.push(`grayscale(${bg.desaturation}%)`);
		}
		if (bg.filter) {
			filterParts.push(bg.filter);
		}
		if (filterParts.length > 0 && this.bgLayer) {
			this.bgLayer.style.filter = filterParts.join(" ");
		}
		if (!isReducedMotion && effectiveBlur > 0) {
			this.element.style.backdropFilter = `blur(${effectiveBlur}px)`;
			(this.element.style as any).webkitBackdropFilter = `blur(${effectiveBlur}px)`;
		} else {
			this.element.style.backdropFilter = "none";
			(this.element.style as any).webkitBackdropFilter = "none";
		}

		this.card.style.background = cardBg;
		this.card.style.border = `1px solid ${accent}55`;
		this.card.style.boxShadow = `0 24px 80px rgba(0, 0, 0, 0.65), 0 0 40px ${accent}25`;

		this.titleEl.style.color = "#ffffff";
		this.titleEl.style.textShadow = `0 0 20px ${accent}80`;
		this.countdownEl.style.color = accent;
	}

	private renderButtons(config: DeathScreenConfig, willRespawn: boolean) {
		this.buttonsContainer.innerHTML = "";
		this.currentButtons = [];

		const accent = config.accentColor || "#ff3b47";
		const buttons = config.buttons && config.buttons.length > 0
			? config.buttons
			: [{ id: "btn_respawn", label: "Reaparecer", action: "respawn" as DeathActionButtonType, isPrimary: true }];

		buttons.forEach((btnData) => {
			if (!willRespawn && btnData.action === "respawn") {
				return;
			}

			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = btnData.label;
			btn.dataset.action = btnData.action;
			btn.tabIndex = 0;

			const isPrimary = btnData.isPrimary;
			btn.style.cssText = `
				padding: 10px 22px;
				font-size: 14px;
				font-weight: 700;
				border-radius: 10px;
				cursor: pointer;
				transition: all 0.2s ease;
				outline: none;
				letter-spacing: 0.03em;
				${
					isPrimary
						? `background: ${accent}; color: white; border: 1px solid ${accent}; box-shadow: 0 4px 16px ${accent}40;`
						: `background: rgba(255, 255, 255, 0.1); color: #e5e5e5; border: 1px solid rgba(255, 255, 255, 0.25);`
				}
			`;

			btn.onmouseenter = () => {
				btn.style.transform = "translateY(-2px)";
				btn.style.filter = "brightness(1.15)";
			};
			btn.onmouseleave = () => {
				btn.style.transform = "translateY(0)";
				btn.style.filter = "none";
			};

			btn.onclick = (e) => {
				e.stopPropagation();
				this.triggerAction(btnData.action);
			};

			this.buttonsContainer.appendChild(btn);
			this.currentButtons.push({ button: btn, action: btnData.action, isPrimary: btnData.isPrimary });
		});
	}

	/**
	 * Entrance: keeps elements inside the safe area, then plays hand-made
	 * keyframes with the HUD keyframe player and the rest with the preset
	 * animations of DeathAnimationService.
	 */
	private startEntrance(config: DeathScreenConfig): void {
		const isReducedMotion = config.accessibility?.reduceMotion || this.animationService.isReducedMotion();
		const isVisual = Array.isArray(config.elements) && (config.version === 2 || config.elements.length > 0);
		if (!isVisual) {
			this.animationService.animateScreenEntrance(this.card, [], config.animations, { reducedMotion: isReducedMotion });
			return;
		}
		this.fitElementsInside();
		if (typeof window !== "undefined") {
			window.removeEventListener("resize", this.onResize);
			window.addEventListener("resize", this.onResize);
		}
		const elements = config.elements || [];
		const keyed = elements.filter((e) => elementKeyframes(e).length > 0);
		const preset = elements.filter((e) => elementKeyframes(e).length === 0);
		if (preset.length > 0) {
			this.animationService.animateScreenEntrance(this.visualContainer, preset, config.animations, { reducedMotion: isReducedMotion });
		} else {
			this.animationService.cancelScreenAnimations(true);
		}
		if (keyed.length === 0) return;
		const rect = this.visualContainer.getBoundingClientRect?.();
		const size = { width: rect?.width || window.innerWidth, height: rect?.height || window.innerHeight };
		const nodes = new Map<string, HTMLElement>();
		for (const node of Array.from(this.visualContainer.children) as HTMLElement[]) {
			if (node?.dataset?.elementId) nodes.set(node.dataset.elementId, node);
		}
		for (const elem of keyed) {
			const node = nodes.get(elem.id);
			if (!node?.style) continue;
			this.hudAnimationCancels.push(playHudKeyframes(node, elementKeyframes(elem), size, { reducedMotion: isReducedMotion }));
		}
	}

	private stopHudAnimations(): void {
		for (const cancel of this.hudAnimationCancels.splice(0)) cancel();
	}

	/** Moves elements that spill out of the screen (small or narrow phones) back inside. */
	private fitElementsInside(): void {
		if (typeof document === "undefined" || this.visualContainer.style.display === "none") return;
		if (typeof this.visualContainer.getBoundingClientRect !== "function") return;
		for (const node of Array.from(this.visualContainer.children) as HTMLElement[]) {
			if (!node?.dataset?.elementId || typeof node.getBoundingClientRect !== "function") continue;
			if (String(node.className || "").includes("viper-death-element")) fitInside(node, this.visualContainer, 8);
		}
	}

	public canRespawnNow(): boolean {
		if (this.isPreviewing) return true;
		if (!this.lastDeathState || !this.lastDeathState.willRespawn) return false;
		if (this.lastDeathState.allowSkipRespawnDelay === true) return true;
		return Date.now() >= this.respawnAt;
	}

	private updateRespawnButtonState() {
		const canRespawn = this.canRespawnNow();
		const config = this.lastDeathState?.activeMode?.deathScreen;
		const motion = config?.motion as MotionComposition | undefined;
		const reducedMotion = config?.accessibility?.reduceMotion || this.animationService.isReducedMotion();
		for (const b of this.currentButtons) {
			if (b.action === "respawn") {
				b.button.disabled = !canRespawn;
				const animatedOpacity = !reducedMotion && Boolean(motion?.timeline?.length) && expandMotionTimeline(motion!.timeline).some((track) =>
					track.target === b.button.dataset.elementId && track.properties?.opacity !== undefined
				);
				if (!animatedOpacity) b.button.style.opacity = canRespawn ? "1" : "0.5";
				b.button.style.cursor = canRespawn ? "pointer" : "not-allowed";
				if (canRespawn) {
					b.button.removeAttribute("aria-disabled");
				} else {
					b.button.setAttribute("aria-disabled", "true");
				}
			}
		}
	}

	private triggerAction(action: DeathActionButtonType) {
		if (this.isExiting) return;
		if (this.isPreviewing) {
			this.hide();
			return;
		}

		if (action === "respawn" && !this.canRespawnNow()) {
			return;
		}

		const config = this.lastDeathState?.activeMode?.deathScreen;
		const exitType = config?.animations?.exitAnimation || "none";
		const isReduced = config?.accessibility?.reduceMotion || this.animationService.isReducedMotion();
		const motion = config?.motion ? validateMotionJson(config.motion).composition : undefined;
		if (!isReduced && motion && splitMotionTimeline(motion.timeline).exit.length && action !== "lobby") {
			const snapshot = this.element.cloneNode(true) as HTMLElement;
			const exitSpatialScene = this.spatialScene;
			this.spatialScene = null;
			// The exit sound outlives the screen like the spatial scene: it is released with the exit snapshot.
			const exitAudio = this.motionAudio;
			const exitAudioAbort = this.motionAudioAbort;
			const exitAudioUrls = this.motionAudioUrls;
			this.motionAudio = null; this.motionAudioAbort = null; this.motionAudioUrls = [];
			exitAudio?.stopAll();
			exitAudio?.playPhase("exit");
			this.hide();
			this.onActionCallback?.(action); // gameplay authority is never held by the artistic duration
			if (this.element.isConnected) playMotionExitSnapshot(snapshot, motion, this.element, {
				onMount: () => {
					const host = snapshot.querySelector<HTMLElement>(".viper-motion-spatial-scene");
					if (host) exitSpatialScene?.playExit(host);
				},
				onCleanup: () => {
					exitSpatialScene?.dispose();
					// Let the exit cue finish its fade before stopping it.
					setTimeout(() => { exitAudio?.dispose(); exitAudioAbort?.abort(); for (const url of exitAudioUrls) URL.revokeObjectURL(url); }, 1500);
				},
			});
			else { exitSpatialScene?.dispose(); exitAudio?.dispose(); exitAudioAbort?.abort(); for (const url of exitAudioUrls) URL.revokeObjectURL(url); }
			return;
		}

		if (exitType !== "none" && !isReduced && this.element?.style?.display === "flex") {
			this.isExiting = true;
			const run = this.motionRun;
			const playExit = () => {
				if (run !== this.motionRun || this.element.style.display !== "flex") return;
				this.animationService.animateScreenExit(
					this.element,
					() => {
						this.hide();
						this.onActionCallback?.(action);
					},
					exitType
				);
			};
			void loadAnime().then(playExit, playExit);
		} else {
			this.hide();
			if (this.onActionCallback) {
				this.onActionCallback(action);
			}
		}
	}

	public requestAutoRespawn(): void {
		this.triggerAction("respawn");
	}

	private handleKeyDown = (e: KeyboardEvent) => {
		if (isTextInput(e.target) || isTextInput(document.activeElement)) return;
		if (this.element.style.display !== "flex") return;

		if (e.key === "Escape" && this.isPreviewing) {
			this.hide();
			return;
		}

		// Tab navigation trap for accessibility
		if (e.key === "Tab" && this.currentButtons.length > 0) {
			const activeEl = document.activeElement;
			const buttons = this.currentButtons.map((b) => b.button);
			const idx = buttons.indexOf(activeEl as any);

			if (e.shiftKey) {
				if (idx <= 0) {
					e.preventDefault();
					buttons[buttons.length - 1].focus();
				}
			} else {
				if (idx === -1 || idx >= buttons.length - 1) {
					e.preventDefault();
					buttons[0].focus();
				}
			}
			return;
		}

		if (e.key === " " || e.key === "Enter") {
			// If focused on a specific button, activate that button
			const focusedBtn = this.currentButtons.find((b) => b.button === document.activeElement);
			if (focusedBtn) {
				e.preventDefault();
				if (focusedBtn.action === "respawn" && !this.canRespawnNow()) return;
				this.triggerAction(focusedBtn.action);
				return;
			}

			// Otherwise activate primary
			const primary = this.currentButtons.find((b) => b.isPrimary) || this.currentButtons[0];
			if (primary) {
				e.preventDefault();
				if (primary.action === "respawn" && !this.canRespawnNow()) return;
				this.triggerAction(primary.action);
			}
		}
	};

	private updateCountdown() {
		const seconds = Math.max(0, (this.respawnAt - Date.now()) / 1000);
		const behavior = this.lastDeathState?.activeMode?.respawnDelayBehavior || "auto";
		const progress = respawnProgress(this.respawnTotalSeconds, seconds);
		for (const w of this.liveWidgets) w.update(progress, seconds);

		if (seconds > 0) {
			this.countdownEl.textContent = behavior === "button"
				? `Espera obligatoria: ${seconds.toFixed(1)} s…`
				: `Reapareciendo en ${seconds.toFixed(1)} s…`;
			if (this.countdownElements.length > 0 && this.lastDeathState) {
				const tempState = { ...this.lastDeathState, respawnDelay: seconds };
				this.countdownElements.forEach((item) => this.setCountdownText(item, evaluateDynamicTokens(item.template, tempState, item.fallback || "")));
			}
			this.updateRespawnButtonState();
		} else {
			this.countdownEl.textContent = behavior === "button"
				? "¡Listo para reaparecer!"
				: "Reapareciendo…";
			this.countdownElements.forEach((item) => this.setCountdownText(item, item.fallback || "¡Listo para reaparecer!"));
			this.updateRespawnButtonState();
			this.clearCountdown();
		}
	}

	/** A countdown split into letters keeps its spans (and their animation) when only the digits change. */
	private setCountdownText(item: { el: HTMLElement; layerId?: string }, text: string): void {
		const split = this.motionSplit;
		if (item.layerId && split?.updateInPlace(item.layerId, text)) return;
		if (item.layerId && split) { split.revertLayer(item.layerId); item.el.textContent = text; split.resplit(item.layerId); return; }
		item.el.textContent = text;
	}

	private clearCountdown() {
		if (this.intervalId !== null) {
			clearInterval(this.intervalId);
			this.intervalId = null;
		}
	}
}
