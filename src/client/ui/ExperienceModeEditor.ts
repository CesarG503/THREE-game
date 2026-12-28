import type {
	ExperienceModeProfile,
	ExperienceModesData,
	DeathActionButtonType,
	DeathScreenActionButton,
	DeathScreenConfig,
	DeathScreenElement,
} from "../types/experienceMode.types";
import {
	createDefaultDeathScreenElements,
	normalizeDeathScreenBackground,
	normalizeExperienceModesConfig,
} from "../types/experienceMode.types";
import type { DeathScreenEditor } from "./DeathScreenEditor";
import { renderStudioIcon } from "./studio/StudioIcons";
import { StudioTokens } from "./studio/StudioTokens";
import type { MotionComposition } from "./studio/ViperMotion";
import { resolveTrackStart, validateMotionJson } from "./studio/ViperMotion";
import { StudioBackgroundManager } from "./studio/StudioBackgroundManager";
import ultimaLuz from "./studio/presets/ultima-luz.json";
import protocoloFractura from "./studio/presets/protocolo-fractura.json";
import orbitaImpacto from "./studio/presets/orbita-impacto.json";
import puntoFinal from "./studio/presets/punto-final.json";
import eclipseOrbital from "./studio/presets/eclipse-orbital.json";
import eclipseTunnel from "./studio/presets/eclipse-tunnel.json";
import eclipseDispersion from "./studio/presets/eclipse-dispersion.json";
import colapsoOrbital from "./studio/presets/colapso-orbital.json";
import tunelCinetico from "./studio/presets/tunel-cinetico.json";
import reconstruccion from "./studio/presets/reconstruccion.json";
import edicionEspecial from "./studio/presets/edicion-especial.json";
import marcadorArcade from "./studio/presets/marcador-arcade.json";
import cartelSuizo from "./studio/presets/cartel-suizo.json";
import diana from "./studio/presets/diana.json";
import supernovaLluviaEstelar from "./studio/presets/supernova-lluvia-estelar.json";
import fuegosArtificiales from "./studio/presets/fuegos-artificiales.json";
import bauhaus from "./studio/presets/bauhaus.json";
import planoTecnico from "./studio/presets/plano-tecnico.json";
import actaCaida from "./studio/presets/acta-caida.json";
import senalPerdida from "./studio/presets/senal-perdida.json";
import viboraSegundaSenal from "./studio/presets/vibora-segunda-senal.json";
import { savePlatformMapForRoom } from "../platform/mapRuntime";
import { deleteScreenPreset, listDeathPresets, listScreenPresets, saveDeathPreset, updateScreenPreset, type PlatformScreenPreset } from "../platform/api";
import {
	normalizeMapScreensConfig,
	type MapScreensConfig,
	type MapScreenPresetSlot,
	type ScreenPresetKind,
} from "../types/screenExperience.types";
import { SCREEN_TEMPLATES } from "./screens/ScreenTemplates";
import { createHudSettingsPanel } from "./screens/HudSettingsPanel";
import { collectMapSignalNames } from "./screens/RoundHudTemplate";
import type { MotionComposition as HudMotionComposition } from "../../../server/shared/viperMotionContract";
import type { ScreenExperiencePlayer, ScreenPlaybackRole } from "../managers/screens/ScreenExperiencePlayer";
import type { ScreenPresetEditor } from "./screens/ScreenPresetEditor";
import {
	DEATH_TEMPLATE_CATALOG,
	MAP_SCREEN_SLOTS,
	ScreenThumbnailRegistry,
	applyBadgeStyle,
	buildDeathThumbnailComposition,
	createScreenCard,
	openDeathTemplateGallery,
	validateCompositionQuietly,
	type DeathTemplateGalleryHandle,
	type DeathTemplateMeta,
	type RenderedScreenCard,
	type ScreenSlotDescriptor,
} from "./screens/ScreenCards";
import {
	openMotionQuickEditor,
	syncMotionLayersFromElements,
	type MotionQuickEditorHandle,
} from "./screens/MotionQuickEditor";

const MOTION_DEATH_TEMPLATES: Record<string, unknown> = {
	"vibora-segunda-senal": viboraSegundaSenal,
	"acta-caida": actaCaida,
	"senal-perdida": senalPerdida,
	"ultima-luz": ultimaLuz,
	"protocolo-fractura": protocoloFractura,
	"orbita-impacto": orbitaImpacto,
	"punto-final": puntoFinal,
	"eclipse-orbital": eclipseOrbital,
	"eclipse-tunnel": eclipseTunnel,
	"eclipse-dispersion": eclipseDispersion,
	"colapso-orbital": colapsoOrbital,
	"tunel-cinetico": tunelCinetico,
	"reconstruccion": reconstruccion,
	"edicion-especial": edicionEspecial,
	"marcador-arcade": marcadorArcade,
	"cartel-suizo": cartelSuizo,
	"diana": diana,
	"bauhaus": bauhaus,
	"plano-tecnico": planoTecnico,
	"supernova_lluvia_estelar": supernovaLluviaEstelar,
	"fuegos_artificiales": fuegosArtificiales,
};

type PanelView = "screens" | "rules";

interface OpenSlotEditorOptions {
	mode: "pick" | "customize";
	triggerAction: "change" | "customize";
}

export class ExperienceModeEditor {
	private game: any;
	private gameConfigPanel: any;
	private container: HTMLElement | null = null;
	private selectedModeId: string | null = null;
	private activeView: PanelView = "screens";
	private openRuleGroups = new Set<string>(["identity", "death_actions"]);
	private previewState: "respawn" | "last_life" | "game_over" | "spectator" = "respawn";
	private visualEditor: DeathScreenEditor | null = null;
	private hasUnsavedChanges = false;
	private editRevision = 0;
	private cachedScreenPresets: PlatformScreenPreset[] = [];
	private activeScreenEditor: ScreenPresetEditor | null = null;
	private activeScreenPreview: ScreenExperiencePlayer | null = null;
	private activeScreenPreviewCloseBtn: HTMLButtonElement | null = null;
	private thumbnailRegistry: ScreenThumbnailRegistry | null = null;
	private activeDeathGallery: DeathTemplateGalleryHandle | null = null;
	private activeDeathQuickEditor: MotionQuickEditorHandle | null = null;
	private deathLevelHandoff: { modeId: string; baseline: DeathScreenConfig; prevUnsaved: boolean } | null = null;
	private modeMenuCleanup: (() => void) | null = null;
	private renderGeneration = 0;
	private slotHydrateSeq = 0;
	private slotHydrateRequests = new Map<MapScreenPresetSlot, { token: string; presetId: string }>();
	private appliedDeathTemplateByMode = new Map<string, string>();
	/** Death compositions saved on the server (public, or the creator's own), offered beside the built-in templates. Keyed `lib:<presetId>`. */
	private deathLibrary = new Map<string, { meta: DeathTemplateMeta; motion: unknown; mine: boolean; isPublished: boolean }>();
	private renderedSlotCards = new Map<MapScreenPresetSlot, { card: RenderedScreenCard; slot: ScreenSlotDescriptor }>();
	private modeSelectEl: HTMLSelectElement | null = null;
	private unsavedSaveBtn: HTMLButtonElement | null = null;
	private unsavedStatusText: string | null = null;
	private unsavedStatusTone: "warning" | "busy" | "success" | "error" = "warning";
	private unsavedClearTimer: ReturnType<typeof setTimeout> | null = null;
	private isPersistingMap = false;

	constructor(game: any, gameConfigPanel: any) {
		this.game = game;
		this.gameConfigPanel = gameConfigPanel;
	}

	private get gameConfig(): any {
		return this.gameConfigPanel?.logicSystem?.gameConfig;
	}

	private ensureModesData(): ExperienceModesData {
		const raw = this.gameConfig;
		const normalized = normalizeExperienceModesConfig(raw);

		if (raw) {
			raw.experienceModes = normalized.modes;
			raw.activeExperienceModeId = normalized.activeModeId;
		}

		if (!this.selectedModeId || !normalized.modes.some((m) => m.id === this.selectedModeId)) {
			this.selectedModeId = normalized.activeModeId;
		}

		return normalized;
	}

	private sync(markModified = true) {
		for (const mode of this.gameConfig?.experienceModes || []) {
			const screen = mode.deathScreen;
			const motion = screen?.motion as MotionComposition | undefined;
			if (motion?.layers && Array.isArray(screen.elements)) {
				syncMotionLayersFromElements(motion, screen.elements, screen.customCss);
			}
		}
		if (markModified) {
			this.hasUnsavedChanges = true;
			this.editRevision += 1;
			if (this.unsavedClearTimer !== null) {
				clearTimeout(this.unsavedClearTimer);
				this.unsavedClearTimer = null;
			}
			this.unsavedStatusText = null;
			this.unsavedStatusTone = "warning";
		}
		this.updateUnsavedIndicator();
		if (this.gameConfigPanel && typeof this.gameConfigPanel.syncConfig === "function") {
			this.gameConfigPanel.syncConfig();
		}
	}

	private async persistActiveMap(): Promise<{ version: number; hasPendingChanges: boolean }> {
		const revision = this.editRevision;
		this.sync(false);
		const activeMap = this.game?.activePlatformMap;
		if (!activeMap?.id) {
			throw new Error("No hay un mapa persistido abierto. Abre un mapa desde Biblioteca o usa Construcción > Guardar Mapa (Descargar).");
		}
		if (typeof this.game?.saveMap !== "function") {
			throw new Error("No se pudo preparar el documento del mapa.");
		}
		const savedMap = await savePlatformMapForRoom(activeMap.id, this.game.saveMap());
		const version = savedMap?.currentVersion?.version;
		if (!savedMap?.currentVersionId || typeof version !== "number") {
			throw new Error("La plataforma no confirmó una nueva versión del mapa.");
		}
		if (this.game?.activePlatformMap?.id !== activeMap.id) {
			throw new Error("El mapa activo cambió durante el guardado. Vuelve a intentarlo desde el mapa actual.");
		}
		this.game.activePlatformMap = savedMap;
		const hasPendingChanges = this.editRevision !== revision;
		if (!hasPendingChanges) this.hasUnsavedChanges = false;
		this.updateUnsavedIndicator();
		return { version, hasPendingChanges };
	}

	private updateUnsavedIndicator(): void {
		const btn = this.unsavedSaveBtn;
		if (!btn) return; // styled before it joins the DOM too, so a fresh render shows the right state

		if (this.isPersistingMap) {
			btn.style.display = "inline-flex";
			btn.disabled = true;
			btn.textContent = "Guardando…";
			btn.style.background = StudioTokens.colors.accentMuted;
			btn.style.borderColor = StudioTokens.colors.accentBorder;
			btn.style.color = StudioTokens.colors.accent;
			btn.style.cursor = "wait";
			return;
		}

		if (this.unsavedStatusText) {
			btn.style.display = "inline-flex";
			btn.disabled = this.unsavedStatusTone === "success";
			btn.textContent = this.unsavedStatusText;
			if (this.unsavedStatusTone === "success") {
				btn.style.background = StudioTokens.colors.successBg;
				btn.style.borderColor = "rgba(16, 185, 129, 0.45)";
				btn.style.color = StudioTokens.colors.success;
				btn.style.cursor = "default";
			} else {
				btn.style.background = StudioTokens.colors.dangerBg;
				btn.style.borderColor = "rgba(244, 63, 94, 0.5)";
				btn.style.color = StudioTokens.colors.danger;
				btn.style.cursor = "pointer";
			}
			return;
		}

		if (this.hasUnsavedChanges) {
			btn.style.display = "inline-flex";
			btn.disabled = false;
			btn.textContent = "Cambios sin guardar · Guardar en el mapa";
			btn.style.background = StudioTokens.colors.warningBg;
			btn.style.borderColor = "rgba(245, 158, 11, 0.5)";
			btn.style.color = StudioTokens.colors.warning;
			btn.style.cursor = "pointer";
			return;
		}

		btn.style.display = "none";
	}

	private async saveUnsavedFromBar(): Promise<void> {
		if (this.isPersistingMap) return;
		if (this.unsavedClearTimer !== null) {
			clearTimeout(this.unsavedClearTimer);
			this.unsavedClearTimer = null;
		}
		this.isPersistingMap = true;
		this.unsavedStatusText = null;
		this.updateUnsavedIndicator();
		try {
			const res = await this.persistActiveMap();
			this.isPersistingMap = false;
			if (!res.hasPendingChanges) {
				this.unsavedStatusText = `Guardado en el mapa · v${res.version}`;
				this.unsavedStatusTone = "success";
				this.updateUnsavedIndicator();
				this.unsavedClearTimer = setTimeout(() => {
					this.unsavedClearTimer = null;
					if (!this.hasUnsavedChanges) {
						this.unsavedStatusText = null;
						this.updateUnsavedIndicator();
					}
				}, 4000);
			} else {
				this.updateUnsavedIndicator();
			}
		} catch (err) {
			this.isPersistingMap = false;
			const msg = err instanceof Error ? err.message : "No se pudo guardar en el mapa.";
			this.unsavedStatusText = `Error: ${msg} · Reintentar`;
			this.unsavedStatusTone = "error";
			this.updateUnsavedIndicator();
		}
	}

	private disposeRenderedResources(disposeStudio = true): void {
		this.renderGeneration += 1;
		this.modeMenuCleanup?.();
		this.modeMenuCleanup = null;
		this.thumbnailRegistry?.dispose();
		this.thumbnailRegistry = null;
		this.renderedSlotCards.clear();
		this.slotHydrateRequests.clear();
		this.modeSelectEl = null;
		this.unsavedSaveBtn = null;
		if (this.activeDeathGallery) {
			const gallery = this.activeDeathGallery;
			this.activeDeathGallery = null;
			gallery.close();
		}
		if (disposeStudio && this.visualEditor && !this.visualEditor.isStudioExpanded) {
			this.visualEditor.dispose();
			this.visualEditor = null;
		}
	}

	public render(container: HTMLElement) {
		this.disposeRenderedResources(true);
		this.container = container;
		container.innerHTML = "";

		const modesData = this.ensureModesData();
		const currentMode = modesData.modes.find((m) => m.id === this.selectedModeId) || modesData.modes[0];
		this.selectedModeId = currentMode.id;

		const wrapper = document.createElement("div");
		wrapper.className = "game-config-scroll viper-em-panel";
		wrapper.style.cssText = `
			display: flex;
			flex-direction: column;
			gap: 12px;
			padding: 12px;
			background: #18191f;
			border: 1px solid #333;
			border-radius: 8px;
			color: #eee;
			font-family: inherit;
			font-size: 13px;
			overflow-y: auto;
			max-height: 100%;
			box-sizing: border-box;
		`;

		wrapper.appendChild(this.createPanelStyles());

		// 1. Compact mode bar + segmented view switch (Pantallas / Reglas de partida)
		wrapper.appendChild(this.createModeSelectorBar(modesData, currentMode));

		// 2. Active view
		if (this.activeView === "screens") {
			wrapper.appendChild(this.createScreensSection(currentMode));
		} else {
			wrapper.appendChild(this.createRulesView(modesData, currentMode));
		}

		container.appendChild(wrapper);

		if (this.visualEditor && this.visualEditor.isStudioExpanded) {
			const studioMode = modesData.modes.find((m) => m.id === this.visualEditor!.mode.id) || currentMode;
			if (studioMode && this.visualEditor.mode !== studioMode) {
				this.visualEditor.setMode(studioMode);
			}
		}
	}

	private createPanelStyles(): HTMLStyleElement {
		const style = document.createElement("style");
		style.textContent = `
			.viper-em-panel button:focus-visible,
			.viper-em-panel select:focus-visible,
			.viper-em-panel input:focus-visible,
			.viper-em-panel summary:focus-visible,
			.viper-em-panel [tabindex]:focus-visible {
				outline: 2px solid #00d2ff !important;
				outline-offset: 2px !important;
			}
			.viper-em-cards-grid {
				display: grid;
				grid-template-columns: repeat(4, minmax(0, 1fr));
				gap: 12px;
				align-items: stretch;
			}
			@media (max-width: 1180px) {
				.viper-em-cards-grid {
					grid-template-columns: repeat(2, minmax(0, 1fr));
				}
			}
			@media (max-width: 640px) {
				.viper-em-cards-grid {
					grid-template-columns: 1fr;
				}
			}
			.viper-em-card:hover {
				border-color: #3d495d !important;
			}
			.viper-em-card button:not(:disabled):hover {
				filter: brightness(1.1);
			}
			.viper-em-mode-menu-item:not(:disabled):hover {
				background: #242c3c !important;
			}
			.viper-em-details {
				background: #1e2027;
				border: 1px solid #2d303b;
				border-radius: 8px;
				overflow: hidden;
			}
			.viper-em-details > summary {
				list-style: none;
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
				padding: 10px 14px;
				cursor: pointer;
				user-select: none;
				background: #22242c;
			}
			.viper-em-details > summary::-webkit-details-marker {
				display: none;
			}
			.viper-em-details > summary:hover {
				background: #272a34;
			}
			.viper-em-details[open] > summary {
				border-bottom: 1px solid #2d303b;
			}
			.viper-em-details .viper-em-chevron {
				transition: transform 0.16s ease;
				flex-shrink: 0;
			}
			.viper-em-details[open] .viper-em-chevron {
				transform: rotate(90deg);
			}
			.viper-em-details-body {
				padding: 12px 14px;
				display: flex;
				flex-direction: column;
				gap: 10px;
			}
		`;
		return style;
	}

	private createModeSelectorBar(modesData: ExperienceModesData, currentMode: ExperienceModeProfile): HTMLElement {
		const bar = document.createElement("div");
		bar.className = "viper-em-topbar";
		bar.style.cssText = `
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			background: #22242c;
			padding: 8px 12px;
			border-radius: 8px;
			border: 1px solid #3a3d4a;
			flex-shrink: 0;
		`;

		// Left side: Mode selector + "Activo" badge + "⋯" menu
		const left = document.createElement("div");
		left.style.cssText = "display: flex; align-items: center; gap: 8px; flex: 1 1 320px; min-width: 0; position: relative;";

		const label = document.createElement("label");
		const selectId = `viper-em-mode-select-${this.renderGeneration}`;
		label.htmlFor = selectId;
		label.textContent = "Modo:";
		label.style.cssText = "font-weight: 700; color: #f1f5f9; white-space: nowrap; font-size: 12.5px;";

		const select = document.createElement("select");
		select.id = selectId;
		select.setAttribute("aria-label", "Modo a editar");
		select.style.cssText = "background: #111; color: #fff; border: 1px solid #555; padding: 5px 10px; border-radius: 5px; flex: 0 1 280px; min-width: 150px; max-width: 100%; font-size: 12.5px;";
		modesData.modes.forEach((mode) => {
			const opt = document.createElement("option");
			opt.value = mode.id;
			opt.textContent = mode.name;
			if (mode.id === currentMode.id) opt.selected = true;
			select.appendChild(opt);
		});
		select.onchange = () => {
			this.selectedModeId = select.value;
			if (this.container) this.render(this.container);
		};
		this.modeSelectEl = select;

		const isActive = currentMode.id === modesData.activeModeId;
		const activeBadge = document.createElement("span");
		activeBadge.className = "viper-em-active-badge";
		activeBadge.textContent = isActive ? "Activo" : "Inactivo";
		activeBadge.style.cssText = isActive
			? "display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(42, 157, 143, 0.22); color: #38e5c5; border: 1px solid rgba(42, 157, 143, 0.55); white-space: nowrap;"
			: "display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; background: #181a22; color: #94a3b8; border: 1px solid #35394a; white-space: nowrap;";

		// Compact "⋯" menu button
		const menuWrap = document.createElement("div");
		menuWrap.style.cssText = "position: relative; display: inline-flex;";

		const menuBtn = document.createElement("button");
		menuBtn.type = "button";
		menuBtn.className = "viper-em-mode-menu-btn";
		menuBtn.setAttribute("aria-label", "Acciones del modo");
		menuBtn.setAttribute("aria-haspopup", "menu");
		menuBtn.setAttribute("aria-expanded", "false");
		menuBtn.title = "Acciones del modo (Nuevo, Duplicar, Hacer activo, Eliminar)";
		menuBtn.innerHTML = renderStudioIcon("more-horizontal", 15, "#f1f5f9");
		menuBtn.style.cssText = `
			display: inline-flex; align-items: center; justify-content: center;
			width: 30px; height: 28px; border-radius: 5px; cursor: pointer;
			background: #2b2f3c; border: 1px solid #454b5e; color: #f1f5f9;
		`;

		const menuPopup = document.createElement("div");
		menuPopup.setAttribute("role", "menu");
		menuPopup.setAttribute("aria-label", "Acciones del modo");
		menuPopup.style.cssText = `
			display: none; position: absolute; top: calc(100% + 6px); left: 0; z-index: 60;
			min-width: 175px; padding: 5px; border-radius: 7px;
			background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderStrong};
			box-shadow: ${StudioTokens.shadows.dropdown}; flex-direction: column; gap: 2px;
		`;

		let menuOpen = false;
		const closeMenu = (restoreFocus = false) => {
			if (!menuOpen) return;
			menuOpen = false;
			menuPopup.style.display = "none";
			menuBtn.setAttribute("aria-expanded", "false");
			if (restoreFocus && menuBtn.isConnected) menuBtn.focus();
		};
		const openMenu = () => {
			menuOpen = true;
			menuPopup.style.display = "flex";
			menuBtn.setAttribute("aria-expanded", "true");
			const firstItem = menuPopup.querySelector<HTMLButtonElement>("button:not([disabled])");
			firstItem?.focus();
		};

		const addMenuItem = (
			labelText: string,
			icon: "plus" | "copy" | "star" | "trash",
			onClick: () => void,
			opts: { disabled?: boolean; danger?: boolean } = {},
		) => {
			const item = document.createElement("button");
			item.type = "button";
			item.setAttribute("role", "menuitem");
			item.className = "viper-em-mode-menu-item";
			item.disabled = Boolean(opts.disabled);
			const color = opts.danger ? "#f87171" : "#f1f5f9";
			item.innerHTML = `${renderStudioIcon(icon, 13, color)} <span>${labelText}</span>`;
			item.style.cssText = `
				display: flex; align-items: center; gap: 8px; width: 100%; text-align: left;
				padding: 7px 9px; border: none; border-radius: 5px; background: transparent;
				color: ${color}; font-size: 12px; font-weight: 600;
				cursor: ${opts.disabled ? "not-allowed" : "pointer"};
				opacity: ${opts.disabled ? "0.42" : "1"};
			`;
			if (!opts.disabled) {
				item.onclick = () => {
					closeMenu(false);
					onClick();
				};
			}
			menuPopup.appendChild(item);
		};

		addMenuItem("Nuevo modo", "plus", () => {
			const newId = `mode_${Date.now()}`;
			const newMode: ExperienceModeProfile = {
				id: newId,
				name: `Nuevo Modo ${modesData.modes.length + 1}`,
				description: "Descripción del modo personalizado",
				enabledCauses: { damage: true, fall: true, logic: true },
				respawnPolicy: "start",
				respawnDelay: 2.0,
				respawns: -1,
				explodeOnDeath: false,
				deathScreen: {
					enabled: true,
					title: "HAS MUERTO",
					message: "Reapareciendo...",
					backgroundColor: "rgba(13, 15, 23, 0.92)",
					accentColor: "#ff3b47",
					screenBlur: 12,
					buttons: [{ id: "btn_respawn", label: "Reaparecer", action: "respawn", isPrimary: true }],
				},
			};
			this.gameConfig.experienceModes.push(newMode);
			this.selectedModeId = newId;
			this.sync();
			if (this.container) this.render(this.container);
		});

		addMenuItem("Duplicar", "copy", () => {
			const cloneId = `mode_${Date.now()}`;
			const clone: ExperienceModeProfile = JSON.parse(JSON.stringify(currentMode));
			clone.id = cloneId;
			clone.name = `${currentMode.name} (Copia)`;
			this.gameConfig.experienceModes.push(clone);
			this.selectedModeId = cloneId;
			this.sync();
			if (this.container) this.render(this.container);
		});

		addMenuItem(
			"Hacer activo",
			"star",
			() => {
				this.gameConfig.activeExperienceModeId = currentMode.id;
				this.sync();
				if (this.container) this.render(this.container);
			},
			{ disabled: isActive },
		);

		addMenuItem(
			"Eliminar",
			"trash",
			() => {
				if (confirm(`¿Eliminar el modo "${currentMode.name}"?`)) {
					const idx = this.gameConfig.experienceModes.findIndex((m: any) => m.id === currentMode.id);
					if (idx !== -1) {
						this.gameConfig.experienceModes.splice(idx, 1);
						if (this.gameConfig.activeExperienceModeId === currentMode.id) {
							this.gameConfig.activeExperienceModeId = this.gameConfig.experienceModes[0].id;
						}
						this.selectedModeId = this.gameConfig.experienceModes[0].id;
						this.sync();
						if (this.container) this.render(this.container);
					}
				}
			},
			{ disabled: modesData.modes.length <= 1, danger: true },
		);

		menuBtn.onclick = (e) => {
			e.stopPropagation();
			if (menuOpen) closeMenu(false);
			else openMenu();
		};

		const onOutsideClick = (e: MouseEvent) => {
			if (menuOpen && !menuWrap.contains(e.target as Node)) closeMenu(false);
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (menuOpen && e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				closeMenu(true);
			}
		};
		document.addEventListener("mousedown", onOutsideClick);
		window.addEventListener("keydown", onKeyDown, true);
		this.modeMenuCleanup = () => {
			document.removeEventListener("mousedown", onOutsideClick);
			window.removeEventListener("keydown", onKeyDown, true);
		};

		menuWrap.append(menuBtn, menuPopup);
		left.append(label, select, activeBadge, menuWrap);

		// Right side: Unsaved changes indicator + Segmented control ("Pantallas" | "Reglas de partida")
		const rightGroup = document.createElement("div");
		rightGroup.style.cssText = "display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; flex-shrink: 0;";

		const unsavedBtn = document.createElement("button");
		unsavedBtn.type = "button";
		unsavedBtn.className = "viper-em-unsaved-btn";
		unsavedBtn.dataset.action = "save-map";
		unsavedBtn.setAttribute("role", "status");
		unsavedBtn.setAttribute("aria-live", "polite");
		unsavedBtn.style.cssText = `
			display: none; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 6px;
			border: 1px solid rgba(245, 158, 11, 0.5); background: ${StudioTokens.colors.warningBg};
			color: ${StudioTokens.colors.warning}; font-size: 11.5px; font-weight: 700;
			cursor: pointer; white-space: nowrap; max-width: 340px; overflow: hidden; text-overflow: ellipsis;
		`;
		unsavedBtn.onclick = () => {
			void this.saveUnsavedFromBar();
		};
		this.unsavedSaveBtn = unsavedBtn;
		this.updateUnsavedIndicator();

		const segmented = document.createElement("div");
		segmented.className = "viper-em-segmented";
		segmented.setAttribute("role", "tablist");
		segmented.setAttribute("aria-label", "Secciones de Modos y Pantallas");
		segmented.style.cssText = `
			display: inline-flex; align-items: center; gap: 3px; padding: 3px;
			border-radius: 7px; background: #14161d; border: 1px solid #35394a; flex-shrink: 0;
		`;

		const makeSegBtn = (view: PanelView, text: string) => {
			const active = this.activeView === view;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.setAttribute("role", "tab");
			btn.setAttribute("aria-selected", active ? "true" : "false");
			btn.dataset.view = view;
			btn.textContent = text;
			btn.style.cssText = `
				padding: 5px 12px; border-radius: 5px; border: 1px solid ${active ? "#00d2ff66" : "transparent"};
				background: ${active ? "#162636" : "transparent"};
				color: ${active ? "#00d2ff" : "#b8c0d0"};
				font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;
			`;
			btn.onclick = () => {
				if (this.activeView === view) return;
				this.activeView = view;
				if (this.container) this.render(this.container);
			};
			return btn;
		};

		segmented.append(
			makeSegBtn("screens", "Pantallas"),
			makeSegBtn("rules", "Reglas de partida"),
		);

		rightGroup.append(unsavedBtn, segmented);
		bar.append(left, rightGroup);
		return bar;
	}

	// ─── Vista Pantallas (4 cards in grid) ────────────────────────────────────────

	private getDeathVariables(mode: ExperienceModeProfile): Record<string, string> {
		const mapName = this.game?.activePlatformMap?.name || "Mi Mapa";
		return {
			title: mode.deathScreen.title || "HAS MUERTO",
			message: mode.deathScreen.message || "Reapareciendo...",
			cause: "Daño de combate",
			killer_name: "Operador",
			killer_weapon: "Rifle táctico",
			countdown: "3.0",
			remaining_lives: "2",
			game_mode: mode.name || "VIPER.IO",
			map_name: mapName,
		};
	}

	private getSlotVariables(context: "loading" | "transition", mode: ExperienceModeProfile): Record<string, string> {
		const mapName = this.game?.activePlatformMap?.name || "Mi Mapa";
		if (context === "loading") {
			return {
				map_name: mapName,
				mode: mode.name || "Partida",
				percent: "68",
				stage: "Cargando objetos",
				progress_label: "Cargando... 68%",
			};
		}
		return {
			map_name: mapName,
			from_map: mapName,
			to_map: "Arena VIPER",
			mode: mode.name || "Partida",
		};
	}

	private resolveDeathAppliedName(mode: ExperienceModeProfile): string {
		if (!mode.deathScreen.enabled) return "Desactivada";
		const motion = mode.deathScreen.motion as Partial<MotionComposition> | undefined;
		if (motion && typeof motion.name === "string" && motion.name.trim()) {
			return motion.name.trim();
		}
		const tracked = this.appliedDeathTemplateByMode.get(mode.id);
		if (tracked) return tracked;
		return mode.deathScreen.title?.trim() || "Personalizada";
	}

	private resolveSlotAppliedName(presetId: string): { name: string; backdrop?: string; badge?: string; tone?: "active" | "muted" | "accent" } {
		if (!presetId) {
			return { name: "Ninguna", badge: "Por defecto", tone: "muted" };
		}
		const tpl = SCREEN_TEMPLATES.find((t) => t.presetId === presetId);
		if (tpl) {
			return { name: tpl.name, backdrop: tpl.thumbnail, badge: "Plantilla", tone: "accent" };
		}
		const saved = this.cachedScreenPresets.find((p) => p.id === presetId);
		if (saved) {
			return { name: saved.name, badge: `v${saved.version || 1}`, tone: "active" };
		}
		return { name: `Preset (${presetId.slice(0, 12)})`, badge: "Guardado", tone: "active" };
	}

	private extractLayerKeyframes(motion: MotionComposition, layerId: string) {
		return (motion.timeline || [])
			.filter((track) =>
				track.target === layerId &&
				!track.targets &&
				!track.group &&
				!track.segments &&
				!track.shapes &&
				track.properties &&
				typeof track.properties === "object",
			)
			.flatMap((track) => {
				const entries = Object.entries(track.properties).filter(([, pair]) => Array.isArray(pair) && pair.length >= 2);
				if (!entries.length) return [];
				const start = resolveTrackStart(track, motion.labels);
				return [
					{ time: start, ...Object.fromEntries(entries.map(([key, pair]) => [key, (pair as unknown[])[0]])) },
					{ time: start + track.duration, ...Object.fromEntries(entries.map(([key, pair]) => [key, (pair as unknown[])[(pair as unknown[]).length - 1]])) },
				];
			});
	}

	public applyDeathTemplate(templateId: string, targetMode?: ExperienceModeProfile): boolean {
		const modesData = this.ensureModesData();
		// ensureModesData() replaces the stored list with fresh objects: edit the stored one, never a stale reference.
		const wantedId = targetMode?.id ?? this.selectedModeId;
		const mode = modesData.modes.find((m) => m.id === wantedId) ?? modesData.modes[0];
		if (!mode) return false;
		const template = DEATH_TEMPLATE_CATALOG.find((item) => item.id === templateId) ?? this.deathLibrary.get(templateId)?.meta;
		if (!template) return false;

		const screen = mode.deathScreen;
		const preset = MOTION_DEATH_TEMPLATES[template.id] ?? this.deathLibrary.get(template.id)?.motion;
		if (preset) {
			const checked = validateMotionJson(preset);
			if (!checked.composition) return false;
			const motion = structuredClone(checked.composition);
			screen.accentColor = template.accent;
			screen.motion = motion;
			screen.customCss = motion.css || "";
			screen.version = 2;
			screen.elements = motion.layers.map((layer) => ({
				id: layer.id, name: layer.id, type: layer.type, x: layer.x ?? 50, y: layer.y ?? 50,
				width: layer.width ?? 40, height: layer.height ?? 10, visible: true,
				content: layer.content || "", action: layer.action, style: layer.style || {},
				keyframes: this.extractLayerKeyframes(motion, layer.id),
			})) as DeathScreenElement[];
			const title = screen.elements.find((element) => element.type === "title");
			if (title) screen.title = title.content;
			const background = StudioBackgroundManager.PRESETS.find((item) => item.id === motion.backgroundPreset);
			if (background) {
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground({ ...background.config, imageUrl: "" }, screen.backgroundColor);
			} else {
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground(
					{ type: "color", color: "transparent", imageUrl: "", overlayOpacity: 0, backdropBlur: 0, animation: { enabled: false, type: "none" } },
					"transparent",
				);
			}
		} else {
			screen.motion = undefined;
			screen.customCss = "";
			screen.backgroundImage = "";
			screen.background = normalizeDeathScreenBackground({ type: "color", color: screen.backgroundColor, imageUrl: "", animation: { enabled: false, type: "none" } }, screen.backgroundColor);
			screen.elements = createDefaultDeathScreenElements(
				template.id as Parameters<typeof createDefaultDeathScreenElements>[0],
				screen.accentColor,
				screen.backgroundColor,
				screen.title,
				screen.message,
			);
		}
		const actions = screen.elements.filter((element) => element.type === "action_button");
		if (!preset) {
			actions.forEach((element) => {
				const existing = screen.buttons.find((button) => button.action === element.action);
				if (existing) {
					element.content = existing.label;
					element.isPrimary = existing.isPrimary;
				}
			});
		}
		screen.buttons = actions.map((element) => ({
			id: element.id,
			label: element.content || "Aceptar",
			action: element.action || "respawn",
			isPrimary: Boolean(element.isPrimary),
		}));

		this.appliedDeathTemplateByMode.set(mode.id, template.name);
		this.sync();
		if (this.visualEditor) {
			if (this.visualEditor.isStudioExpanded) {
				this.visualEditor.setMode(mode);
			} else {
				this.visualEditor.dispose();
				this.visualEditor = null;
			}
		}
		if (this.container) this.render(this.container);
		return true;
	}

	/** Loads the death compositions of the preset library; the built-in templates stay available when the server can't be reached. */
	private async refreshDeathLibrary(): Promise<void> {
		try {
			const presets = await listDeathPresets();
			this.deathLibrary = new Map(presets.map((preset) => {
				const motion = preset.motion as { identity?: { primary?: unknown }; description?: unknown };
				const accent = typeof motion?.identity?.primary === "string" && /^#[0-9a-f]{6}$/i.test(motion.identity.primary) ? motion.identity.primary : "#94a3b8";
				const description = (preset.description || (typeof motion?.description === "string" ? motion.description : "")).slice(0, 160);
				const id = `lib:${preset.id}`;
				return [id, { meta: { id, name: preset.name, accent, description }, motion: preset.motion, mine: preset.mine, isPublished: preset.isPublished }];
			}));
		} catch {
			// Offline or signed out with no public presets: keep the last list.
		}
	}

	private buildDeathTemplateScreen(templateId: string, baseScreen: DeathScreenConfig): DeathScreenConfig | null {
		const template = DEATH_TEMPLATE_CATALOG.find((item) => item.id === templateId) ?? this.deathLibrary.get(templateId)?.meta;
		if (!template) return null;

		const screen: DeathScreenConfig = structuredClone(baseScreen);
		const preset = MOTION_DEATH_TEMPLATES[template.id] ?? this.deathLibrary.get(template.id)?.motion;
		if (preset) {
			const checked = validateMotionJson(preset);
			if (!checked.composition) return null;
			const motion = structuredClone(checked.composition);
			screen.accentColor = template.accent;
			screen.motion = motion;
			screen.customCss = motion.css || "";
			screen.version = 2;
			screen.elements = motion.layers.map((layer) => ({
				id: layer.id, name: layer.id, type: layer.type, x: layer.x ?? 50, y: layer.y ?? 50,
				width: layer.width ?? 40, height: layer.height ?? 10, visible: true,
				content: layer.content || "", action: layer.action, style: layer.style || {},
				keyframes: this.extractLayerKeyframes(motion, layer.id),
			})) as DeathScreenElement[];
			const title = screen.elements.find((element) => element.type === "title");
			if (title) screen.title = title.content || screen.title;
			const background = StudioBackgroundManager.PRESETS.find((item) => item.id === motion.backgroundPreset);
			if (background) {
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground({ ...background.config, imageUrl: "" }, screen.backgroundColor);
			} else {
				screen.backgroundImage = "";
				screen.background = normalizeDeathScreenBackground(
					{ type: "color", color: "transparent", imageUrl: "", overlayOpacity: 0, backdropBlur: 0, animation: { enabled: false, type: "none" } },
					"transparent",
				);
			}
		} else {
			screen.accentColor = template.accent;
			screen.motion = undefined;
			screen.customCss = "";
			screen.backgroundImage = "";
			screen.background = normalizeDeathScreenBackground({ type: "color", color: screen.backgroundColor, imageUrl: "", animation: { enabled: false, type: "none" } }, screen.backgroundColor);
			screen.elements = createDefaultDeathScreenElements(
				template.id as Parameters<typeof createDefaultDeathScreenElements>[0],
				screen.accentColor,
				screen.backgroundColor,
				"HAS MUERTO",
				"Reapareciendo...",
			);
		}
		const actions = (screen.elements || []).filter((element) => element.type === "action_button");
		screen.buttons = actions.map((element) => ({
			id: element.id,
			label: element.content || "Aceptar",
			action: element.action || "respawn",
			isPrimary: Boolean(element.isPrimary),
		}));
		return screen;
	}

	private resolveDeathTemplateMotion(current: DeathScreenConfig, modeId: string): MotionComposition | null {
		const motionName = (current.motion as Partial<MotionComposition> | undefined)?.name?.trim().toLowerCase();
		const trackedName = this.appliedDeathTemplateByMode.get(modeId)?.trim().toLowerCase();
		const lookupName = motionName || trackedName;
		if (!lookupName) return null;
		const catalogMatch = DEATH_TEMPLATE_CATALOG.find((item) => item.name.trim().toLowerCase() === lookupName);
		let preset = catalogMatch ? MOTION_DEATH_TEMPLATES[catalogMatch.id] : undefined;
		if (!preset) {
			preset = Object.values(MOTION_DEATH_TEMPLATES).find((tpl) => {
				const n = (tpl as Partial<MotionComposition> | undefined)?.name?.trim().toLowerCase();
				return Boolean(n && n === lookupName);
			});
		}
		if (!preset) return null;
		return validateMotionJson(preset, { context: "death" }).composition ?? null;
	}

	private openDeathQuickEditor(mode: ExperienceModeProfile, returnFocusTo?: HTMLElement | null): void {
		const resolveLiveMode = (): ExperienceModeProfile =>
			(this.gameConfig?.experienceModes || []).find((m: ExperienceModeProfile) => m.id === mode.id) ?? mode;

		const liveInitialMode = resolveLiveMode();
		const templateMotion = this.resolveDeathTemplateMotion(liveInitialMode.deathScreen, liveInitialMode.id);
		const activeHandoff = this.deathLevelHandoff?.modeId === liveInitialMode.id ? this.deathLevelHandoff : null;
		this.activeDeathQuickEditor?.close();
		this.activeDeathQuickEditor = openMotionQuickEditor({
			mode: liveInitialMode,
			variables: this.getDeathVariables(liveInitialMode),
			templateMotion: templateMotion ?? undefined,
			returnFocusTo,
			baseline: activeHandoff ? activeHandoff.baseline : undefined,
			onDiscard: activeHandoff
				? () => {
					const h = activeHandoff;
					const live = resolveLiveMode();
					live.deathScreen = structuredClone(h.baseline);
					this.hasUnsavedChanges = h.prevUnsaved;
					this.deathLevelHandoff = null;
					this.sync(false);
					if (this.container?.isConnected) this.render(this.container);
				}
				: undefined,
			onSaveAndApply: async (updatedDeathScreen) => {
				const liveMode = resolveLiveMode();
				const previous = structuredClone(liveMode.deathScreen);
				const prevUnsaved = this.hasUnsavedChanges;
				liveMode.deathScreen = structuredClone(updatedDeathScreen);
				this.sync(true);
				const committed = structuredClone(resolveLiveMode().deathScreen);
				try {
					const result = await this.persistActiveMap();
					if (this.deathLevelHandoff) {
						this.deathLevelHandoff = {
							modeId: liveMode.id,
							baseline: committed,
							prevUnsaved: Boolean(result.hasPendingChanges),
						};
					}
					if (this.container && this.container.isConnected) {
						this.render(this.container);
					}
					return result;
				} catch (err) {
					liveMode.deathScreen = previous;
					this.hasUnsavedChanges = prevUnsaved;
					this.sync(false);
					throw err;
				}
			},
			onOpenAdvancedStudio: (handoff) => {
				const live = resolveLiveMode();
				if (!this.deathLevelHandoff || this.deathLevelHandoff.modeId !== live.id) {
					this.deathLevelHandoff = {
						modeId: live.id,
						baseline: structuredClone(handoff.baseline),
						prevUnsaved: this.hasUnsavedChanges,
					};
				}
				if (handoff.dirty) {
					live.deathScreen = structuredClone(handoff.draft);
					this.sync(true);
				}
				this.activeDeathQuickEditor = null;
				void this.openDeathStudio(live, returnFocusTo, { fromQuickEditor: true });
			},
			onTestInGame: (draftMode, onDone) => {
				const ds = this.game?.deathManager?.deathScreen;
				if (ds) {
					ds.showPreview(draftMode, this.previewState);
					ds.onPreviewClosed = onDone;
				} else {
					onDone();
				}
			},
			onResolveTemplateDefaults: (current) => {
				const motionName = (current.motion as Partial<MotionComposition> | undefined)?.name?.trim().toLowerCase();
				const trackedName = this.appliedDeathTemplateByMode.get(mode.id)?.trim().toLowerCase();
				const match = DEATH_TEMPLATE_CATALOG.find((item) => {
					const n = item.name.trim().toLowerCase();
					return (motionName && n === motionName) || (trackedName && n === trackedName);
				});
				return match ? this.buildDeathTemplateScreen(match.id, current) : null;
			},
			onClose: () => {
				this.activeDeathQuickEditor = null;
				requestAnimationFrame(() => {
					if (this.visualEditor?.isStudioExpanded || this.activeDeathQuickEditor) return;
					const btn = this.container?.querySelector<HTMLElement>('.map-screen-slot-death button[data-action="customize"]');
					if (btn?.isConnected) btn.focus();
					else if (returnFocusTo?.isConnected) returnFocusTo.focus();
				});
			},
		});
	}

	private async openDeathStudio(
		mode: ExperienceModeProfile,
		returnFocusTo?: HTMLElement | null,
		opts?: { fromQuickEditor?: boolean },
	): Promise<void> {
		if (this.visualEditor) {
			this.visualEditor.dispose();
			this.visualEditor = null;
		}
		const resolveLive = (): ExperienceModeProfile =>
			(this.gameConfig?.experienceModes || []).find((m: ExperienceModeProfile) => m.id === mode.id) ?? mode;
		const serializeNormalized = (screen: DeathScreenConfig): string => {
			const copy = structuredClone(screen);
			const motion = copy.motion as MotionComposition | undefined;
			if (motion?.layers && Array.isArray(copy.elements)) {
				syncMotionLayersFromElements(motion, copy.elements, copy.customCss);
			}
			return JSON.stringify(copy);
		};
		try {
			const { DeathScreenEditor: Editor } = await import("./DeathScreenEditor");
			let cleanScreenSnapshot: string | null = null;
			let editor!: DeathScreenEditor;
			editor = new Editor({
				mode,
				initialSavedVersion: this.game?.activePlatformMap?.version ?? null,
				initiallyModified: this.hasUnsavedChanges,
				onPersist: async () => {
					const committed = structuredClone(resolveLive().deathScreen);
					const res = await this.persistActiveMap();
					if (this.deathLevelHandoff) {
						this.deathLevelHandoff = {
							modeId: resolveLive().id,
							baseline: committed,
							prevUnsaved: Boolean(res.hasPendingChanges),
						};
					}
					if (res.hasPendingChanges === false) {
						cleanScreenSnapshot = serializeNormalized(resolveLive().deathScreen);
					}
					return res;
				},
				onReturnToQuickEditor: opts?.fromQuickEditor
					? () => {
						editor.dispose();
						if (this.visualEditor === editor) this.visualEditor = null;
						if (this.container?.isConnected) this.render(this.container);
						this.openDeathQuickEditor(resolveLive(), returnFocusTo);
					}
					: undefined,
				onSync: () => {
					const activeMode = this.visualEditor?.mode ?? mode;
					const titleElem = activeMode.deathScreen.elements?.find((e) => e.type === "title");
					if (titleElem && titleElem.content) activeMode.deathScreen.title = titleElem.content;
					const btnElems = activeMode.deathScreen.elements?.filter((e) => e.type === "action_button") || [];
					if (btnElems.length > 0) {
						activeMode.deathScreen.buttons = btnElems.map((b, idx) => ({
							id: b.id || `btn_${idx}`,
							label: b.content || "Aceptar",
							action: b.action || "respawn",
							isPrimary: b.isPrimary,
						}));
					}
					if (!this.hasUnsavedChanges && cleanScreenSnapshot !== null && serializeNormalized(activeMode.deathScreen) === cleanScreenSnapshot) {
						this.sync(false);
					} else {
						cleanScreenSnapshot = null;
						this.sync(true);
					}
				},
				onPreviewFullscreen: (previewState) => {
					const activeMode = this.visualEditor?.mode ?? mode;
					if (this.game?.deathManager?.deathScreen) this.game.deathManager.deathScreen.showPreview(activeMode, previewState);
				},
				onTestExperience: (testMode, done) => {
					const dm = this.game?.deathManager;
					if (typeof dm?.previewExperience === "function") dm.previewExperience(testMode, done);
					else done();
				},
				onTemplatePreview: (previewMode) => {
					if (this.game?.deathManager?.deathScreen) this.game.deathManager.deathScreen.showPreview(previewMode, this.previewState);
				},
			});
			if (!this.hasUnsavedChanges) {
				cleanScreenSnapshot = serializeNormalized(editor.mode.deathScreen);
			}

			const originalCollapse = editor.collapseStudio.bind(editor);
			editor.collapseStudio = () => {
				originalCollapse();
				editor.dispose();
				if (this.visualEditor === editor) this.visualEditor = null;
				this.deathLevelHandoff = null;
				if (this.container && this.container.isConnected) {
					this.render(this.container);
					requestAnimationFrame(() => {
						const btn = this.container?.querySelector<HTMLElement>('.map-screen-slot-death button[data-action="customize"]');
						if (btn?.isConnected) btn.focus();
						else if (returnFocusTo?.isConnected) returnFocusTo.focus();
					});
				}
			};

			this.visualEditor = editor;
			editor.expandStudio();
			if (opts?.fromQuickEditor) {
				editor.setAdvancedMode(true);
			}
		} catch (error) {
			console.error("No se pudo cargar el editor visual de muerte:", error);
			this.game?.showToast?.("No se pudo abrir el Studio de pantalla de muerte.", "warning");
		}
	}

	private createScreensSection(mode: ExperienceModeProfile): HTMLElement {
		const generation = this.renderGeneration;
		const registry = new ScreenThumbnailRegistry();
		this.thumbnailRegistry = registry;
		this.renderedSlotCards.clear();
		this.slotHydrateRequests.clear();

		const grid = document.createElement("div");
		grid.className = "viper-em-cards-grid";

		// Card 1: Muerte
		const deathScreen = mode.deathScreen;
		const deathEnabled = deathScreen.enabled !== false;
		const deathName = this.resolveDeathAppliedName(mode);
		const deathVars = this.getDeathVariables(mode);
		const deathComp = deathEnabled ? buildDeathThumbnailComposition(deathScreen) : null;

		const deathCard = createScreenCard(
			{
				slotId: "death",
				slotClass: "map-screen-slot-death",
				slotLabel: "Muerte",
				appliedName: deathName,
				statusBadge: deathEnabled ? (deathScreen.motion ? "Motion" : "Activa") : "Desactivada",
				statusTone: deathEnabled ? (deathScreen.motion ? "accent" : "active") : "muted",
				context: "death",
				composition: deathComp,
				variables: deathVars,
				fallbackBackdrop: deathEnabled
					? (deathScreen.background?.color || deathScreen.backgroundColor || "#0d0f17")
					: "#11131a",
				fallbackLabel: deathName,
				canPlay: deathEnabled,
				playDisabledHint: "Activa la pantalla de muerte en Reglas de partida",
				onChange: async (btn) => {
					this.activeDeathGallery?.close();
					await this.refreshDeathLibrary();
					if (!btn.isConnected) return;
					const library = [...this.deathLibrary.values()];
					this.activeDeathGallery = openDeathTemplateGallery({
						templates: [...library.map((entry) => entry.meta), ...DEATH_TEMPLATE_CATALOG],
						motionTemplates: { ...MOTION_DEATH_TEMPLATES, ...Object.fromEntries(library.map((entry) => [entry.meta.id, entry.motion])) },
						activeTemplateName: deathEnabled ? deathName : null,
						variables: deathVars,
						returnFocusTo: btn,
						libraryActions: {
							isMine: (id) => this.deathLibrary.get(id)?.mine === true,
							isPublished: (id) => this.deathLibrary.get(id)?.isPublished === true,
							publish: async (id, on) => { await updateScreenPreset(id.slice(4), { isPublished: on }); },
							rename: async (id, name) => { await updateScreenPreset(id.slice(4), { name }); },
							duplicate: async (id) => { const entry = this.deathLibrary.get(id); if (entry) await saveDeathPreset(`${entry.meta.name} (copia)`, entry.motion); },
							remove: async (id) => { await deleteScreenPreset(id.slice(4)); },
							refresh: async () => { await this.refreshDeathLibrary(); this.activeDeathGallery?.close(); if (btn.isConnected) btn.click(); },
						},
						onSelect: (templateId) => {
							this.activeDeathGallery = null;
							this.applyDeathTemplate(templateId, mode);
							requestAnimationFrame(() => {
								this.container?.querySelector<HTMLElement>('.map-screen-slot-death button[data-action="change"]')?.focus();
							});
						},
						onClose: () => {
							this.activeDeathGallery = null;
						},
					});
				},
				onCustomize: (btn) => {
					this.openDeathQuickEditor(mode, btn);
				},
				onPlay: () => {
					if (this.game?.deathManager?.deathScreen) {
						this.game.deathManager.deathScreen.showPreview(mode, this.previewState);
					}
				},
			},
			registry,
		);
		grid.appendChild(deathCard.element);

		// Cards 2, 3, 4: Carga, Entrada, Salida
		const currentScreens = this.getMapScreensConfig();
		for (const slot of MAP_SCREEN_SLOTS) {
			const presetId = currentScreens[slot.key] || "";
			const resolvedMeta = this.resolveSlotAppliedName(presetId);
			const slotVars = this.getSlotVariables(slot.context, mode);

			const rendered = createScreenCard(
				{
					slotId: slot.key,
					slotClass: `map-screen-slot-${slot.key}`,
					slotLabel: slot.label,
					appliedName: resolvedMeta.name,
					statusBadge: resolvedMeta.badge,
					statusTone: resolvedMeta.tone,
					context: slot.context,
					composition: null,
					variables: slotVars,
					fallbackBackdrop: resolvedMeta.backdrop || "#0b0e16",
					fallbackLabel: resolvedMeta.name,
					canPlay: Boolean(presetId),
					playDisabledHint: "Elige una pantalla primero",
					onChange: () => {
						void this.openScreenEditorForSlot(slot.key, slot.kind, { mode: "pick", triggerAction: "change" });
					},
					onCustomize: () => {
						void this.openScreenEditorForSlot(slot.key, slot.kind, { mode: "customize", triggerAction: "customize" });
					},
					onPlay: () => {
						const latestId = this.getMapScreensConfig()[slot.key] || "";
						if (latestId) void this.testMapScreenSlot(latestId, slot.role);
					},
				},
				registry,
			);

			this.renderedSlotCards.set(slot.key, { card: rendered, slot });
			grid.appendChild(rendered.element);

			if (presetId) {
				void this.hydrateSlotCardThumbnail(slot, presetId, rendered, slotVars, generation);
			}
		}

		// Card 5: HUD en partida (inline settings below the grid; no extra modal).
		const hudSection = document.createElement("div");
		const hudMotion = this.getMapScreensConfig().hudMotion ?? null;
		const hudCard = createScreenCard(
			{
				slotId: "hud",
				slotClass: "map-screen-slot-hud",
				slotLabel: "HUD",
				appliedName: hudMotion ? hudMotion.name : "HUD clásico",
				statusBadge: hudMotion ? "Motion" : "Clásico",
				statusTone: hudMotion ? "accent" : "muted",
				context: "hud",
				composition: hudMotion,
				variables: { map_name: this.game?.activePlatformMap?.name || "Mi Mapa", mode: mode.name || "Partida", player_name: "Jugador", health: "80", max_health: "100", time_remaining: "12", phase: "0", last_signal: "" },
				fallbackBackdrop: "#0b0e16",
				fallbackLabel: hudMotion ? hudMotion.name : "HUD clásico",
				canPlay: Boolean(hudMotion),
				playDisabledHint: "Activa el HUD animado para probarlo",
				onChange: () => this.toggleHudSettings(hudSection, true),
				onCustomize: () => this.toggleHudSettings(hudSection, true),
				onPlay: () => this.tryHudInEditor(),
			},
			registry,
		);
		grid.appendChild(hudCard.element);
		if (this.hudSettingsOpen) this.toggleHudSettings(hudSection, false);

		// Load saved presets asynchronously so saved preset names stay up to date
		void listScreenPresets("all", undefined, false)
			.then((presets) => {
				this.cachedScreenPresets = presets;
				if (generation !== this.renderGeneration || !grid.isConnected) return;
				this.refreshSlotCardMetadata();
			})
			.catch(() => {
				// Non-blocking: card thumbnails already work via resolveScreenPreset
			});

		const section = document.createElement("div");
		section.append(grid, hudSection);
		return section;
	}

	private hudSettingsOpen = false;

	/** Shows the HUD settings under the cards (`focus` scrolls to them when the creator opened them). */
	private toggleHudSettings(host: HTMLElement, focus: boolean): void {
		this.hudSettingsOpen = true;
		const scene = this.game?.sceneManager?.scene;
		const objectLogic: unknown[] = [];
		scene?.traverse?.((object: { userData?: { logicProperties?: unknown } }) => {
			if (object.userData?.logicProperties) objectLogic.push(object.userData.logicProperties);
		});
		const panel = createHudSettingsPanel({
			composition: this.getMapScreensConfig().hudMotion ?? null,
			signals: collectMapSignalNames(this.gameConfig, objectLogic),
			onChange: (composition) => this.setHudMotion(composition),
			onSave: () => this.persistMapNow(),
			onTry: () => this.tryHudInEditor(),
		});
		host.replaceChildren(panel);
		if (focus) panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}

	private setHudMotion(composition: HudMotionComposition | null): void {
		const raw = this.gameConfig;
		if (!raw) return;
		const next = normalizeMapScreensConfig({ ...(raw.screens ?? {}), hudMotion: composition ?? undefined });
		if (Object.keys(next).length > 0) raw.screens = next;
		else delete raw.screens;
		if (this.game?.gameConfig && this.game.gameConfig !== raw) {
			if (raw.screens) this.game.gameConfig.screens = raw.screens;
			else delete this.game.gameConfig.screens;
		}
		this.sync();
		this.game?.refreshMotionHud?.();
	}

	/** Starts the round simulation (▶) so the HUD appears and reacts to the map's own sequence. */
	private tryHudInEditor(): void {
		const logic = this.game?.constructionMenu?.logicSystem;
		if (!logic || !(logic.gameConfig?.sequences?.length > 0)) {
			this.game?.showToast?.("Añade una secuencia lógica para ver el HUD reaccionar.", "warning");
			return;
		}
		if (logic.configRuntime?.hasStarted) logic.stopConfig?.();
		logic.playConfig();
		// The HUD is what the creator wants to see: close the build menu that covers it.
		const menu = this.game?.constructionMenu;
		if (menu?.isVisible) menu.toggle();
		this.game?.showToast?.("Simulación iniciada. Abre el menú (E) para detenerla con ■.", "success");
	}

	private async hydrateSlotCardThumbnail(
		slot: ScreenSlotDescriptor,
		presetId: string,
		card: RenderedScreenCard,
		variables: Record<string, string>,
		generation: number,
	): Promise<void> {
		const requestToken = `${++this.slotHydrateSeq}:${presetId}`;
		card.element.dataset.presetRequest = requestToken;
		this.slotHydrateRequests.set(slot.key, { token: requestToken, presetId });

		try {
			const { resolveScreenPreset } = await import("../managers/screens/ScreenExperiencePlayer");
			const mapId = this.game?.activePlatformMap?.id;
			const experience = await resolveScreenPreset(presetId, { mapId });
			const activeRequest = this.slotHydrateRequests.get(slot.key);
			const currentPresetId = this.getMapScreensConfig()[slot.key] || "";
			if (
				generation !== this.renderGeneration ||
				!this.thumbnailRegistry ||
				!card.thumbHost.isConnected ||
				card.element.dataset.presetRequest !== requestToken ||
				activeRequest?.token !== requestToken ||
				currentPresetId !== presetId
			) {
				return;
			}

			const meta = this.resolveSlotAppliedName(presetId);
			const displayName =
				meta.name.startsWith("Preset (") && experience?.basic?.title?.trim()
					? experience.basic.title.trim()
					: meta.name;

			card.nameEl.textContent = displayName;
			card.nameEl.title = displayName;
			card.thumbHost.setAttribute("aria-label", `Miniatura de ${slot.label}: ${displayName}`);

			const validComp = experience?.motion
				? validateCompositionQuietly(experience.motion, slot.context)
				: null;

			if (validComp) {
				applyBadgeStyle(card.badgeEl, "Motion", "accent");
			}

			const fallbackBackdrop =
				meta.backdrop ||
				(experience?.basic?.palette?.background
					? `radial-gradient(circle at 50% 35%, ${experience.basic.palette.accent || "#00d2ff"}28, ${experience.basic.palette.background} 78%)`
					: "#0b0e16");

			this.thumbnailRegistry.mountThumbnail(card.thumbHost, {
				composition: validComp,
				context: slot.context,
				variables,
				fallbackLabel: displayName,
				fallbackBackdrop,
			});
		} catch {
			// Quiet fallback: neutral backdrop with name already shown
		}
	}

	private refreshSlotCardMetadata(): void {
		const screens = this.getMapScreensConfig();
		for (const [key, entry] of this.renderedSlotCards.entries()) {
			const presetId = screens[key] || "";
			const meta = this.resolveSlotAppliedName(presetId);
			entry.card.nameEl.textContent = meta.name;
			entry.card.nameEl.title = meta.name;
			entry.card.playBtn.disabled = !presetId;
			entry.card.playBtn.style.opacity = presetId ? "1" : "0.42";
			entry.card.playBtn.style.cursor = presetId ? "pointer" : "not-allowed";
		}
	}

	// ─── Vista Reglas de partida (collapsible <details> with 1-line summaries) ────

	private createRulesView(modesData: ExperienceModesData, mode: ExperienceModeProfile): HTMLElement {
		const container = document.createElement("div");
		container.className = "viper-em-rules-view";
		container.style.cssText = "display: flex; flex-direction: column; gap: 10px;";

		// 1. Identificación del modo (open by default)
		const identityGroup = this.createRuleDetailsGroup(
			"identity",
			"Identificación del modo",
			() => this.summarizeIdentity(mode),
		);
		identityGroup.body.appendChild(this.createBasicInfoSection(mode, identityGroup.updateSummary));
		container.appendChild(identityGroup.details);

		// 2. Pantalla de muerte y botones de acción (open by default)
		const deathActionsGroup = this.createRuleDetailsGroup(
			"death_actions",
			"Pantalla de muerte y botones de acción",
			() => this.summarizeDeathActions(mode),
		);
		deathActionsGroup.body.appendChild(this.createDeathScreenSection(mode, deathActionsGroup.updateSummary));
		container.appendChild(deathActionsGroup.details);

		// 3. Causas de muerte (closed by default)
		const causesGroup = this.createRuleDetailsGroup(
			"causes",
			"Causas de muerte",
			() => this.summarizeCauses(mode),
		);
		causesGroup.body.appendChild(this.createCausesSection(mode, causesGroup.updateSummary));
		container.appendChild(causesGroup.details);

		// 4. Reaparición y vidas (closed by default)
		const respawnGroup = this.createRuleDetailsGroup(
			"respawn",
			"Reaparición y vidas",
			() => this.summarizeRespawnRules(mode),
		);
		respawnGroup.body.appendChild(this.createRespawnRulesSection(mode, respawnGroup.updateSummary));
		container.appendChild(respawnGroup.details);

		// 5. Roles y observador (closed by default)
		const rolesGroup = this.createRuleDetailsGroup(
			"roles",
			"Roles y observador",
			() => this.summarizeRolesAndSpectator(mode),
		);
		rolesGroup.body.appendChild(this.createRoleAndSpectatorSection(modesData, mode, rolesGroup.updateSummary));
		container.appendChild(rolesGroup.details);

		return container;
	}

	private createRuleDetailsGroup(
		id: string,
		title: string,
		getSummary: () => string,
	): { details: HTMLDetailsElement; body: HTMLElement; updateSummary: () => void } {
		const details = document.createElement("details");
		details.className = `viper-em-details viper-em-rule-${id}`;
		details.open = this.openRuleGroups.has(id);

		const summary = document.createElement("summary");
		const left = document.createElement("div");
		left.style.cssText = "display: flex; align-items: center; gap: 8px; min-width: 0;";

		const chevron = document.createElement("span");
		chevron.className = "viper-em-chevron";
		chevron.innerHTML = renderStudioIcon("chevron-right", 14, "#00d2ff");

		const titleEl = document.createElement("strong");
		titleEl.textContent = title;
		titleEl.style.cssText = "color: #f1f5f9; font-size: 13px; white-space: nowrap;";

		left.append(chevron, titleEl);

		const summaryText = document.createElement("span");
		summaryText.className = "viper-em-details-summary-text";
		summaryText.style.cssText = "color: #94a3b8; font-size: 12px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;";

		const updateSummary = () => {
			summaryText.textContent = getSummary();
			summaryText.title = summaryText.textContent;
		};
		updateSummary();

		summary.append(left, summaryText);
		details.appendChild(summary);

		details.addEventListener("toggle", () => {
			if (details.open) this.openRuleGroups.add(id);
			else this.openRuleGroups.delete(id);
		});

		const body = document.createElement("div");
		body.className = "viper-em-details-body";
		details.appendChild(body);

		return { details, body, updateSummary };
	}

	private summarizeIdentity(mode: ExperienceModeProfile): string {
		const desc = mode.description?.trim();
		if (!desc) return mode.name || "Modo sin nombre";
		const shortDesc = desc.length > 52 ? `${desc.slice(0, 51)}…` : desc;
		return `${mode.name} · ${shortDesc}`;
	}

	private summarizeDeathActions(mode: ExperienceModeProfile): string {
		const screen = mode.deathScreen;
		if (!screen.enabled) return "Pantalla de muerte desactivada";
		const buttons = screen.buttons || [];
		const labels = buttons.map((b) => b.label).filter(Boolean).join(", ");
		const countText = `${buttons.length} ${buttons.length === 1 ? "botón" : "botones"}`;
		return labels ? `Activa · ${countText} (${labels})` : `Activa · ${countText}`;
	}

	private summarizeCauses(mode: ExperienceModeProfile): string {
		const active: string[] = [];
		if (mode.enabledCauses.damage) active.push("Daño");
		if (mode.enabledCauses.fall) active.push("Caída");
		if (mode.enabledCauses.logic) active.push("Lógica");
		return active.length ? active.join(" · ") : "Ninguna causa habilitada";
	}

	private summarizeRespawnRules(mode: ExperienceModeProfile): string {
		const policyLabels: Record<string, string> = {
			start: "Reaparece en el inicio",
			checkpoint: "Reaparece en checkpoint",
			spectator: "Modo observador",
			none: "Sin reaparición",
		};
		const policyText = policyLabels[mode.respawnPolicy] || "Reaparece en el inicio";

		const delayText =
			mode.respawnDelay === null || mode.respawnDelay === undefined
				? "demora del perfil"
				: mode.respawnDelay === 0
					? "inmediata"
					: `${Number(mode.respawnDelay).toFixed(1).replace(/\.0$/, "")} s`;

		let livesText = "vidas del perfil";
		if (mode.respawns === -1) livesText = "vidas infinitas";
		else if (mode.respawns === 0) livesText = "muerte permanente";
		else if (mode.respawns === 1) livesText = "1 vida extra";
		else if (typeof mode.respawns === "number") livesText = `${mode.respawns} vidas extra`;

		const parts = [policyText, delayText, livesText];
		if (mode.respawnProtection?.enabled) parts.push("con protección");
		return parts.join(" · ");
	}

	private summarizeRolesAndSpectator(mode: ExperienceModeProfile): string {
		const spec = mode.spectator;
		const parts: string[] = [];
		if (spec?.enabled === false) {
			parts.push("Observador desactivado");
		} else {
			const persp =
				spec?.perspective === "first_person"
					? "1ª persona"
					: spec?.perspective === "switchable"
						? "1ª/3ª persona"
						: "3ª persona";
			const qual =
				spec?.quality === "full"
					? "calidad completa"
					: spec?.quality === "low"
						? "máximo rendimiento"
						: "equilibrado";
			parts.push(`Observador activo · ${persp} · ${qual}`);
		}
		const assignedCount = Object.keys(mode.roleModeAssignments || {}).length;
		if (assignedCount > 0) {
			parts.push(`${assignedCount} ${assignedCount === 1 ? "rol asignado" : "roles asignados"}`);
		}
		return parts.join(" · ");
	}

	private createBasicInfoSection(mode: ExperienceModeProfile, onSummaryChange?: () => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 10px;";

		const row1 = document.createElement("div");
		row1.style.cssText = "display: flex; gap: 10px; align-items: center;";
		const nameLabel = document.createElement("label");
		nameLabel.textContent = "Nombre:";
		nameLabel.style.width = "84px";
		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.value = mode.name;
		nameInput.setAttribute("aria-label", "Nombre del modo");
		nameInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px 8px; border-radius: 4px; flex: 1;";
		nameInput.oninput = () => {
			mode.name = nameInput.value.trim() || "Modo Sin Nombre";
			const opt = this.modeSelectEl?.querySelector<HTMLOptionElement>(`option[value="${CSS.escape(mode.id)}"]`);
			if (opt) opt.textContent = mode.name;
			onSummaryChange?.();
		};
		nameInput.onchange = () => {
			mode.name = nameInput.value.trim() || "Modo Sin Nombre";
			nameInput.value = mode.name;
			this.sync();
			onSummaryChange?.();
		};
		row1.append(nameLabel, nameInput);

		const row2 = document.createElement("div");
		row2.style.cssText = "display: flex; gap: 10px; align-items: center;";
		const descLabel = document.createElement("label");
		descLabel.textContent = "Descripción:";
		descLabel.style.width = "84px";
		const descInput = document.createElement("input");
		descInput.type = "text";
		descInput.value = mode.description || "";
		descInput.placeholder = "Breve explicación de las reglas de este modo...";
		descInput.setAttribute("aria-label", "Descripción del modo");
		descInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px 8px; border-radius: 4px; flex: 1;";
		descInput.oninput = () => {
			mode.description = descInput.value.trim();
			onSummaryChange?.();
		};
		descInput.onchange = () => {
			mode.description = descInput.value.trim();
			this.sync();
			onSummaryChange?.();
		};
		row2.append(descLabel, descInput);

		wrap.append(row1, row2);
		return wrap;
	}

	private createDeathScreenSection(mode: ExperienceModeProfile, onSummaryChange?: () => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 10px;";
		const screen = mode.deathScreen;

		// Enabled toggle ("Mostrar pantalla de muerte")
		const toggleRow = document.createElement("label");
		toggleRow.style.cssText = "display: flex; align-items: center; gap: 8px; cursor: pointer;";
		const enableCb = document.createElement("input");
		enableCb.type = "checkbox";
		enableCb.checked = screen.enabled !== false;
		enableCb.onchange = () => {
			screen.enabled = enableCb.checked;
			this.sync();
			onSummaryChange?.();
			if (this.container) this.render(this.container);
		};
		const toggleText = document.createElement("span");
		toggleText.textContent = "Mostrar pantalla de muerte";
		toggleText.style.fontWeight = "700";
		toggleRow.append(enableCb, toggleText);
		wrap.appendChild(toggleRow);

		if (!screen.enabled) {
			const disabledNotice = document.createElement("div");
			disabledNotice.textContent = "La pantalla de muerte está desactivada. El jugador reaparecerá directamente según la política.";
			disabledNotice.style.cssText = "color: #94a3b8; font-style: italic; font-size: 12px;";
			wrap.appendChild(disabledNotice);
			return wrap;
		}

		// Action buttons list
		const btnHeader = document.createElement("div");
		btnHeader.style.cssText = "display: flex; justify-content: space-between; align-items: center; margin-top: 2px;";
		const btnTitle = document.createElement("strong");
		btnTitle.textContent = "Botones de acción en pantalla";
		const addBtn = document.createElement("button");
		addBtn.type = "button";
		addBtn.textContent = "+ Añadir Botón";
		addBtn.style.cssText = "background: #2a9d8f; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600;";
		addBtn.onclick = () => {
			if (screen.buttons.length >= 3) {
				alert("Máximo 3 botones permitidos");
				return;
			}
			const newButton = {
				id: `btn_${Date.now()}`,
				label: "Nuevo Botón",
				action: "respawn" as DeathActionButtonType,
				isPrimary: false,
			};
			screen.buttons.push(newButton);
			screen.elements ||= [];
			screen.elements.push({ id: newButton.id, name: newButton.label, type: "action_button", x: 50, y: 78, width: 18, height: 7, anchor: "center", zIndex: 20, visible: true, content: newButton.label, action: newButton.action, isPrimary: false, style: { backgroundColor: "rgba(255,255,255,0.16)", color: "#fff", textAlign: "center", fontSize: 16, borderRadius: 6 } });
			this.sync();
			onSummaryChange?.();
			if (this.container) this.render(this.container);
		};
		btnHeader.append(btnTitle, addBtn);
		wrap.appendChild(btnHeader);

		const btnList = document.createElement("div");
		btnList.style.cssText = "display: flex; flex-direction: column; gap: 8px;";

		screen.buttons.forEach((b: DeathScreenActionButton, bIdx: number) => {
			const bRow = document.createElement("div");
			bRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: #22242c; padding: 6px 10px; border-radius: 5px; border: 1px solid #333;";

			const lInput = document.createElement("input");
			lInput.type = "text";
			lInput.value = b.label;
			lInput.setAttribute("aria-label", `Texto del botón ${bIdx + 1}`);
			lInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px 7px; border-radius: 4px; width: 140px;";
			lInput.onchange = () => {
				b.label = lInput.value.trim() || "Aceptar";
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.content = b.label;
				this.sync();
				onSummaryChange?.();
				this.visualEditor?.setMode(mode);
			};

			const aSelect = document.createElement("select");
			aSelect.setAttribute("aria-label", `Acción del botón ${bIdx + 1}`);
			aSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 5px 7px; border-radius: 4px; flex: 1; min-width: 180px;";
			const actions: Array<{ v: DeathActionButtonType; t: string }> = [
				{ v: "respawn", t: "Acción: Reaparecer" },
				{ v: "spectate", t: "Acción: Observar (Espectador)" },
				{ v: "restart", t: "Acción: Reiniciar Partida" },
				{ v: "lobby", t: "Acción: Volver al Lobby" },
				{ v: "spectate_killer", t: "Acción: Observar al Asesino" },
				{ v: "switch_loadout", t: "Acción: Cambiar Equipamiento (señal)" },
				{ v: "report", t: "Acción: Reportar (señal)" },
			];
			actions.forEach((act) => {
				const opt = document.createElement("option");
				opt.value = act.v;
				opt.textContent = act.t;
				if (b.action === act.v) opt.selected = true;
				aSelect.appendChild(opt);
			});
			aSelect.onchange = () => {
				b.action = aSelect.value as DeathActionButtonType;
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.action = b.action;
				this.sync();
				onSummaryChange?.();
				this.visualEditor?.setMode(mode);
			};

			const pLabel = document.createElement("label");
			pLabel.style.cssText = "display: flex; align-items: center; gap: 4px; font-size: 11.5px; cursor: pointer;";
			const pCb = document.createElement("input");
			pCb.type = "checkbox";
			pCb.checked = Boolean(b.isPrimary);
			pCb.onchange = () => {
				screen.buttons.forEach((other) => (other.isPrimary = false));
				screen.elements?.filter((item) => item.type === "action_button").forEach((item) => (item.isPrimary = false));
				b.isPrimary = pCb.checked;
				const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
				if (element) element.isPrimary = b.isPrimary;
				this.sync();
				onSummaryChange?.();
				if (this.container) this.render(this.container);
			};
			pLabel.append(pCb, document.createTextNode("Primario"));

			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.textContent = "✕";
			delBtn.title = "Eliminar botón";
			delBtn.setAttribute("aria-label", `Eliminar botón ${b.label}`);
			delBtn.style.cssText = "background: #8b0000; color: white; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer;";
			if (screen.buttons.length <= 1) {
				delBtn.disabled = true;
				delBtn.style.opacity = "0.4";
				delBtn.style.cursor = "not-allowed";
			} else {
				delBtn.onclick = () => {
					screen.buttons.splice(bIdx, 1);
					const element = screen.elements?.find((item) => item.id === b.id) || screen.elements?.filter((item) => item.type === "action_button")[bIdx];
					if (element) screen.elements = screen.elements?.filter((item) => item.id !== element.id);
					this.sync();
					onSummaryChange?.();
					if (this.container) this.render(this.container);
				};
			}

			bRow.append(lInput, aSelect, pLabel, delBtn);
			btnList.appendChild(bRow);
		});

		wrap.appendChild(btnList);
		return wrap;
	}

	private createCausesSection(mode: ExperienceModeProfile, onSummaryChange?: () => void): HTMLElement {
		const grid = document.createElement("div");
		grid.style.cssText = "display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;";

		const causes: Array<{ key: "damage" | "fall" | "logic"; label: string; desc: string }> = [
			{ key: "damage", label: "Muerte por daño", desc: "Incluye ataques, explosiones y objetos. Si se desactiva, el daño deja al jugador con 1 de vida." },
			{ key: "fall", label: "Caída al Vacío", desc: "Muere si cae por debajo del límite de caída" },
			{ key: "logic", label: "Lógica / Trampas", desc: "Triggers y secuencias pueden provocar muerte" },
		];

		causes.forEach(({ key, label, desc }) => {
			const item = document.createElement("label");
			item.style.cssText = "display: flex; align-items: flex-start; gap: 8px; cursor: pointer; background: #22242c; padding: 8px; border-radius: 6px; border: 1px solid #333;";

			const cb = document.createElement("input");
			cb.type = "checkbox";
			cb.checked = mode.enabledCauses[key];
			cb.style.marginTop = "2px";
			cb.onchange = () => {
				mode.enabledCauses[key] = cb.checked;
				this.sync();
				onSummaryChange?.();
			};

			const textWrap = document.createElement("div");
			const title = document.createElement("div");
			title.textContent = label;
			title.style.fontWeight = "600";
			const subtitle = document.createElement("div");
			subtitle.textContent = desc;
			subtitle.style.fontSize = "11px";
			subtitle.style.color = "#888";

			textWrap.append(title, subtitle);
			item.append(cb, textWrap);
			grid.appendChild(item);
		});

		return grid;
	}

	private createRespawnRulesSection(mode: ExperienceModeProfile, onSummaryChange?: () => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 10px;";

		const grid = document.createElement("div");
		grid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 14px;";

		// Policy
		const policyCol = document.createElement("div");
		policyCol.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
		const policyLabel = document.createElement("label");
		policyLabel.textContent = "Política de Reaparición:";
		policyLabel.style.fontWeight = "bold";

		const policySelect = document.createElement("select");
		policySelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		const policies: Array<{ v: string; t: string }> = [
			{ v: "start", t: "Punto de Inicio (Spawn original)" },
			{ v: "checkpoint", t: "Último Punto de Control (Checkpoint)" },
			{ v: "spectator", t: "Modo Espectador (Sin reaparición)" },
			{ v: "none", t: "Sin Reaparición (Fin de partida)" },
		];
		policies.forEach((p) => {
			const opt = document.createElement("option");
			opt.value = p.v;
			opt.textContent = p.t;
			if (mode.respawnPolicy === p.v) opt.selected = true;
			policySelect.appendChild(opt);
		});
		policySelect.onchange = () => {
			mode.respawnPolicy = policySelect.value as any;
			this.sync();
			onSummaryChange?.();
		};
		policyCol.append(policyLabel, policySelect);

		// Lives (respawns)
		const livesCol = document.createElement("div");
		livesCol.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
		const livesLabel = document.createElement("label");
		livesLabel.textContent = "Número de Vidas:";
		livesLabel.style.fontWeight = "bold";

		const livesRow = document.createElement("div");
		livesRow.style.cssText = "display: flex; gap: 8px; align-items: center;";

		const livesSelect = document.createElement("select");
		livesSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; flex: 1;";
		const livesOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "-1", t: "Infinitas" },
			{ v: "0", t: "Muerte Permanente (0 vidas extras)" },
			{ v: "1", t: "1 Vida Extra" },
			{ v: "3", t: "3 Vidas Extras" },
			{ v: "5", t: "5 Vidas Extras" },
			{ v: "custom", t: "Personalizado" },
		];

		const customLivesInput = document.createElement("input");
		customLivesInput.type = "number";
		customLivesInput.min = "0";
		const currentLivesVal = (typeof mode.respawns === "number") ? mode.respawns : 3;
		customLivesInput.value = String(currentLivesVal > 0 ? currentLivesVal : 10);
		customLivesInput.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; width: 70px; display: none;";

		let selectedLivesVal = "inherit";
		if (mode.respawns === null || mode.respawns === undefined) {
			selectedLivesVal = "inherit";
		} else if (["-1", "0", "1", "3", "5"].includes(String(mode.respawns))) {
			selectedLivesVal = String(mode.respawns);
		} else {
			selectedLivesVal = "custom";
			customLivesInput.style.display = "block";
		}

		livesOpts.forEach((lo) => {
			const opt = document.createElement("option");
			opt.value = lo.v;
			opt.textContent = lo.t;
			if (selectedLivesVal === lo.v) opt.selected = true;
			livesSelect.appendChild(opt);
		});

		livesSelect.onchange = () => {
			if (livesSelect.value === "inherit") {
				customLivesInput.style.display = "none";
				mode.respawns = null;
			} else if (livesSelect.value === "custom") {
				customLivesInput.style.display = "block";
				mode.respawns = parseInt(customLivesInput.value, 10) || 10;
			} else {
				customLivesInput.style.display = "none";
				mode.respawns = parseInt(livesSelect.value, 10);
			}
			this.sync();
			onSummaryChange?.();
		};

		customLivesInput.onchange = () => {
			mode.respawns = Math.max(0, parseInt(customLivesInput.value, 10) || 0);
			this.sync();
			onSummaryChange?.();
		};

		livesRow.append(livesSelect, customLivesInput);
		livesCol.append(livesLabel, livesRow);

		// Delay
		const delayCol = document.createElement("div");
		delayCol.style.cssText = "display: flex; flex-direction: column; gap: 6px; grid-column: span 2;";
		const delayRow = document.createElement("div");
		delayRow.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
		const delayLabel = document.createElement("label");
		delayLabel.textContent = "Demora de Reaparición:";
		delayLabel.style.fontWeight = "bold";

		const delayVal = document.createElement("span");
		const isDelayInherited = mode.respawnDelay === null || mode.respawnDelay === undefined;
		delayVal.textContent = isDelayInherited
			? "(Heredado del perfil del jugador)"
			: `${Number(mode.respawnDelay).toFixed(1)} segundos ${mode.respawnDelay === 0 ? "(Inmediata)" : ""}`;
		delayVal.style.color = "#3a86ff";
		delayRow.append(delayLabel, delayVal);

		const delayControlsRow = document.createElement("div");
		delayControlsRow.style.cssText = "display: flex; gap: 10px; align-items: center;";

		const delaySelect = document.createElement("select");
		delaySelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px; width: 220px;";
		const delayOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "custom", t: "Personalizada por este modo" },
		];
		delayOpts.forEach((o) => {
			const opt = document.createElement("option");
			opt.value = o.v;
			opt.textContent = o.t;
			if ((isDelayInherited && o.v === "inherit") || (!isDelayInherited && o.v === "custom")) {
				opt.selected = true;
			}
			delaySelect.appendChild(opt);
		});

		const delaySlider = document.createElement("input");
		delaySlider.type = "range";
		delaySlider.min = "0";
		delaySlider.max = "10";
		delaySlider.step = "0.1";
		delaySlider.value = String(typeof mode.respawnDelay === "number" ? mode.respawnDelay : 2.0);
		delaySlider.style.cssText = `flex: 1; cursor: pointer; display: ${isDelayInherited ? "none" : "block"};`;

		delaySlider.oninput = () => {
			const v = parseFloat(delaySlider.value);
			mode.respawnDelay = v;
			delayVal.textContent = `${v.toFixed(1)} segundos ${v === 0 ? "(Inmediata)" : ""}`;
			this.sync();
			onSummaryChange?.();
		};

		delaySelect.onchange = () => {
			if (delaySelect.value === "inherit") {
				mode.respawnDelay = null;
				delaySlider.style.display = "none";
				delayVal.textContent = "(Heredado del perfil del jugador)";
			} else {
				const v = parseFloat(delaySlider.value) || 2.0;
				mode.respawnDelay = v;
				delaySlider.style.display = "block";
				delayVal.textContent = `${v.toFixed(1)} segundos ${v === 0 ? "(Inmediata)" : ""}`;
			}
			this.sync();
			onSummaryChange?.();
		};

		delayControlsRow.append(delaySelect, delaySlider);

		// Behavior & skip controls
		const delayExtraRow = document.createElement("div");
		delayExtraRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-top: 6px;";

		const behaviorLabel = document.createElement("label");
		behaviorLabel.style.cssText = "display: flex; gap: 6px; align-items: center; color: #ddd; font-size: 12px;";
		behaviorLabel.textContent = "Al llegar a cero:";
		const behaviorSelect = document.createElement("select");
		behaviorSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 4px 8px; border-radius: 4px; font-size: 12px;";
		[
			["auto", "Reaparecer automáticamente"],
			["button", "Habilitar botón de reaparición"],
		].forEach(([v, t]) => {
			const opt = document.createElement("option");
			opt.value = v;
			opt.textContent = t;
			if ((mode.respawnDelayBehavior || "auto") === v) opt.selected = true;
			behaviorSelect.appendChild(opt);
		});
		behaviorSelect.onchange = () => {
			mode.respawnDelayBehavior = behaviorSelect.value as any;
			this.sync();
		};
		behaviorLabel.appendChild(behaviorSelect);

		const skipLabel = document.createElement("label");
		skipLabel.style.cssText = "display: flex; gap: 6px; align-items: center; color: #ddd; font-size: 12px; cursor: pointer;";
		const skipCheckbox = document.createElement("input");
		skipCheckbox.type = "checkbox";
		skipCheckbox.checked = mode.allowSkipRespawnDelay === true;
		skipCheckbox.onchange = () => {
			mode.allowSkipRespawnDelay = skipCheckbox.checked;
			this.sync();
		};
		skipLabel.append(skipCheckbox, document.createTextNode("Permitir saltar la espera (reaparición anticipada)"));

		delayExtraRow.append(behaviorLabel, skipLabel);
		delayCol.append(delayRow, delayControlsRow, delayExtraRow);

		// Explode
		const explodeCol = document.createElement("div");
		explodeCol.style.cssText = "display: flex; flex-direction: column; gap: 6px; grid-column: span 2;";
		const explodeLabel = document.createElement("label");
		explodeLabel.textContent = "Explosión de Partes del Cuerpo:";
		explodeLabel.style.fontWeight = "bold";

		const explodeSelect = document.createElement("select");
		explodeSelect.style.cssText = "background: #111; color: white; border: 1px solid #555; padding: 6px; border-radius: 4px;";
		const explodeOpts = [
			{ v: "inherit", t: "Heredar del perfil del jugador" },
			{ v: "true", t: "Activado explícitamente (Siempre explotar partes)" },
			{ v: "false", t: "Desactivado explícitamente (No explotar partes)" },
		];

		const currentExplodeVal = mode.explodeOnDeath === true ? "true" : (mode.explodeOnDeath === false ? "false" : "inherit");
		explodeOpts.forEach((eo) => {
			const opt = document.createElement("option");
			opt.value = eo.v;
			opt.textContent = eo.t;
			if (eo.v === currentExplodeVal) opt.selected = true;
			explodeSelect.appendChild(opt);
		});

		explodeSelect.onchange = () => {
			if (explodeSelect.value === "inherit") {
				mode.explodeOnDeath = null;
			} else if (explodeSelect.value === "true") {
				mode.explodeOnDeath = true;
			} else {
				mode.explodeOnDeath = false;
			}
			this.sync();
		};

		explodeCol.append(explodeLabel, explodeSelect);

		grid.append(policyCol, livesCol, delayCol, explodeCol);
		wrap.appendChild(grid);

		// Respawn protection
		const protection = mode.respawnProtection ||= {
			enabled: false,
			duration: 3,
			type: "invulnerability",
			shieldPoints: 50,
			damageMultiplier: 0.25,
			showVisual: true,
		};
		const protectionBox = document.createElement("div");
		protectionBox.style.cssText = "display:flex;flex-direction:column;gap:10px;margin-top:4px;padding:12px;background:#20242f;border:1px solid #353c4e;border-radius:8px;min-width:0;";
		const protectionTitle = document.createElement("strong");
		protectionTitle.textContent = "Protección después de reaparecer";
		protectionTitle.style.color = "#68d9ff";
		const protectionHint = document.createElement("small");
		protectionHint.textContent = "Es independiente del tiempo de espera previo. La protección se aplica al daño recibido después del respawn.";
		protectionHint.style.cssText = "color:#aeb6c8;line-height:1.4;";
		const protectionEnabled = document.createElement("label");
		protectionEnabled.style.cssText = "display:flex;gap:8px;align-items:center;color:#eee;cursor:pointer;";
		const protectionCheckbox = document.createElement("input");
		protectionCheckbox.type = "checkbox";
		protectionCheckbox.checked = protection.enabled === true;
		protectionCheckbox.onchange = () => {
			protection.enabled = protectionCheckbox.checked;
			this.sync();
			onSummaryChange?.();
		};
		protectionEnabled.append(protectionCheckbox, document.createTextNode("Activar protección temporal"));

		const protectionFields = document.createElement("div");
		protectionFields.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px;min-width:0;";
		const protectionModeLabel = document.createElement("label");
		protectionModeLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		protectionModeLabel.appendChild(document.createTextNode("Tipo de protección"));
		const protectionMode = document.createElement("select");
		protectionMode.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;";
		[
			["invulnerability", "Invulnerabilidad"],
			["shield", "Escudo que absorbe daño"],
			["damage_reduction", "Reducción de daño"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			protectionMode.appendChild(option);
		});
		protectionMode.value = protection.type || "invulnerability";
		protectionModeLabel.appendChild(protectionMode);

		const durationLabel = document.createElement("label");
		durationLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		durationLabel.appendChild(document.createTextNode("Duración de la protección (segundos)"));
		const durationInput = document.createElement("input");
		durationInput.type = "number";
		durationInput.min = "0";
		durationInput.max = "30";
		durationInput.step = "0.5";
		durationInput.value = String(protection.duration ?? 3);
		durationInput.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;box-sizing:border-box;";
		durationInput.onchange = () => {
			protection.duration = Math.min(30, Math.max(0, Number(durationInput.value) || 0));
			durationInput.value = String(protection.duration);
			this.sync();
		};
		durationLabel.appendChild(durationInput);

		const shieldLabel = document.createElement("label");
		shieldLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		shieldLabel.appendChild(document.createTextNode("Puntos que absorbe el escudo"));
		const shieldInput = document.createElement("input");
		shieldInput.type = "number";
		shieldInput.min = "1";
		shieldInput.max = "10000";
		shieldInput.step = "5";
		shieldInput.value = String(protection.shieldPoints ?? 50);
		shieldInput.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:7px;border-radius:5px;max-width:100%;box-sizing:border-box;";
		shieldInput.onchange = () => {
			protection.shieldPoints = Math.min(10000, Math.max(1, Number(shieldInput.value) || 1));
			shieldInput.value = String(protection.shieldPoints);
			this.sync();
		};
		shieldLabel.appendChild(shieldInput);

		const reductionLabel = document.createElement("label");
		reductionLabel.style.cssText = "display:flex;flex-direction:column;gap:5px;color:#ddd;min-width:0;";
		const reductionTitle = document.createElement("span");
		const reductionInput = document.createElement("input");
		reductionInput.type = "range";
		reductionInput.min = "0";
		reductionInput.max = "100";
		reductionInput.step = "5";
		reductionInput.value = String(Math.round((protection.damageMultiplier ?? 0.25) * 100));
		reductionInput.oninput = () => {
			const receivedPercent = Number(reductionInput.value);
			reductionTitle.textContent = `Daño recibido durante la protección: ${receivedPercent}%`;
			protection.damageMultiplier = receivedPercent / 100;
			this.sync();
		};
		reductionTitle.textContent = `Daño recibido durante la protección: ${reductionInput.value}%`;
		reductionLabel.append(reductionTitle, reductionInput);

		const visualLabel = document.createElement("label");
		visualLabel.style.cssText = "display:flex;gap:8px;align-items:center;color:#ddd;cursor:pointer;";
		const visualCheckbox = document.createElement("input");
		visualCheckbox.type = "checkbox";
		visualCheckbox.checked = protection.showVisual !== false;
		visualCheckbox.onchange = () => { protection.showVisual = visualCheckbox.checked; this.sync(); };
		visualLabel.append(visualCheckbox, document.createTextNode("Mostrar barrera visual mientras dure"));

		const cancelAttackLabel = document.createElement("label");
		cancelAttackLabel.style.cssText = "display:flex;gap:8px;align-items:center;color:#ddd;cursor:pointer;";
		const cancelAttackCheckbox = document.createElement("input");
		cancelAttackCheckbox.type = "checkbox";
		cancelAttackCheckbox.checked = protection.cancelOnAttack === true;
		cancelAttackCheckbox.onchange = () => { protection.cancelOnAttack = cancelAttackCheckbox.checked; this.sync(); };
		cancelAttackLabel.append(cancelAttackCheckbox, document.createTextNode("Cancelar protección al disparar/atacar"));

		const updateProtectionFields = () => {
			const active = protection.enabled === true;
			protectionFields.style.opacity = active ? "1" : "0.5";
			protectionMode.disabled = !active;
			durationInput.disabled = !active;
			visualCheckbox.disabled = !active;
			cancelAttackCheckbox.disabled = !active;
			shieldLabel.style.display = active && protectionMode.value === "shield" ? "flex" : "none";
			reductionLabel.style.display = active && protectionMode.value === "damage_reduction" ? "flex" : "none";
		};
		protectionCheckbox.addEventListener("change", updateProtectionFields);
		protectionMode.onchange = () => {
			protection.type = protectionMode.value as "invulnerability" | "shield" | "damage_reduction";
			updateProtectionFields();
			this.sync();
		};
		protectionFields.append(protectionModeLabel, durationLabel, shieldLabel, reductionLabel, visualLabel, cancelAttackLabel);
		updateProtectionFields();

		const protectionNotice = document.createElement("div");
		protectionNotice.style.cssText = "font-size: 11px; color: #8899aa; background: #181c25; padding: 6px 10px; border-radius: 4px; border-left: 3px solid #68d9ff; line-height: 1.4;";
		protectionNotice.textContent = "La protección se activa únicamente al revivir en el mundo y cubre daños de proyectiles, trampas y vehículos. Las caídas al abismo fuera del mapa eliminan inmediatamente.";

		protectionBox.append(protectionTitle, protectionHint, protectionEnabled, protectionFields, protectionNotice);
		wrap.appendChild(protectionBox);
		return wrap;
	}

	private createRoleAndSpectatorSection(data: ExperienceModesData, mode: ExperienceModeProfile, onSummaryChange?: () => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		mode.roleModeAssignments ||= {};
		mode.spectator ||= { enabled: true, allowFollow: true, allowedRoleIds: [], quality: "balanced" };
		const roles: any[] = this.game?.playerConfigManager?.profiles || [];

		const intro = document.createElement("p");
		intro.textContent = "Asigna a cada rol otro perfil de muerte; los roles sin asignación usan este modo. El perfil elegido incluye sus propias vidas, reaparición y pantalla.";
		intro.style.cssText = "margin:0 0 4px;color:#aaa;font-size:11.5px;";
		wrap.appendChild(intro);

		if (!roles.length) {
			const empty = document.createElement("div");
			empty.textContent = "Todavía no hay roles/perfiles de jugador definidos.";
			empty.style.color = "#888";
			wrap.appendChild(empty);
		} else {
			roles.forEach((role) => {
				const row = document.createElement("div");
				row.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:2px 0;min-width:0;";
				const label = document.createElement("label");
				label.textContent = role.name || role.id;
				label.style.cssText = "flex:1 1 120px;color:#ddd;min-width:0;";
				const select = document.createElement("select");
				select.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;flex:1 1 170px;min-width:min(170px, 100%);max-width:100%;";
				const inherit = document.createElement("option");
				inherit.value = "";
				inherit.textContent = "Usar modo seleccionado";
				select.appendChild(inherit);
				data.modes.filter((candidate) => candidate.id !== mode.id).forEach((candidate) => {
					const option = document.createElement("option");
					option.value = candidate.id;
					option.textContent = candidate.name;
					select.appendChild(option);
				});
				select.value = mode.roleModeAssignments![role.id] || "";
				select.onchange = () => {
					if (select.value) mode.roleModeAssignments![role.id] = select.value;
					else delete mode.roleModeAssignments![role.id];
					this.sync();
					onSummaryChange?.();
				};
				row.append(label, select);
				wrap.appendChild(row);
			});
		}

		const options = document.createElement("div");
		options.style.cssText = "display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:6px;padding-top:10px;border-top:1px solid #383b45;";
		const enabledLabel = this.createInlineCheckbox("Permitir modo observador", mode.spectator.enabled !== false, (value) => {
			mode.spectator!.enabled = value;
			this.sync();
			onSummaryChange?.();
		});
		const followLabel = this.createInlineCheckbox("Seguir jugadores", mode.spectator.allowFollow !== false, (value) => {
			mode.spectator!.allowFollow = value;
			this.sync();
		});

		const perspectiveSelect = document.createElement("select");
		perspectiveSelect.title = "Perspectiva del observador";
		perspectiveSelect.setAttribute("aria-label", "Perspectiva del observador");
		perspectiveSelect.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[
			["third_person", "Tercera persona"],
			["first_person", "Primera persona"],
			["switchable", "Alternable (V: 1ª/3ª)"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			perspectiveSelect.appendChild(option);
		});
		perspectiveSelect.value = mode.spectator.perspective || "third_person";
		perspectiveSelect.onchange = () => {
			mode.spectator!.perspective = perspectiveSelect.value as any;
			this.sync();
			onSummaryChange?.();
		};

		const quality = document.createElement("select");
		quality.title = "Rendimiento del modo observador";
		quality.setAttribute("aria-label", "Rendimiento del modo observador");
		quality.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[["full", "Calidad completa"], ["balanced", "Equilibrado"], ["low", "Máximo rendimiento"]].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			quality.appendChild(option);
		});
		quality.value = mode.spectator.quality || "balanced";
		quality.onchange = () => {
			mode.spectator!.quality = quality.value as "full" | "balanced" | "low";
			this.sync();
			onSummaryChange?.();
		};

		const transitionSelect = document.createElement("select");
		transitionSelect.title = "Transición de cámara al cambiar objetivo";
		transitionSelect.setAttribute("aria-label", "Transición de cámara al cambiar objetivo");
		transitionSelect.style.cssText = "background:#111;color:#fff;border:1px solid #555;padding:6px;border-radius:4px;";
		[
			["smooth", "Cámara suave (500ms)"],
			["cinematic", "Cámara cinemática (850ms)"],
			["instant", "Cámara instantánea"],
		].forEach(([value, label]) => {
			const option = document.createElement("option");
			option.value = value;
			option.textContent = label;
			transitionSelect.appendChild(option);
		});
		transitionSelect.value = mode.spectator.transition?.style || "smooth";
		transitionSelect.onchange = () => {
			mode.spectator!.transition ||= {};
			mode.spectator!.transition.style = transitionSelect.value as any;
			mode.spectator!.transition.enabled = transitionSelect.value !== "instant";
			this.sync();
		};

		options.append(enabledLabel, followLabel, perspectiveSelect, quality, transitionSelect);
		wrap.appendChild(options);

		if (roles.length) {
			const filterTitle = document.createElement("div");
			filterTitle.textContent = "Roles que se pueden observar (vacío = todos):";
			filterTitle.style.cssText = "margin-top:6px;color:#bbb;font-weight:600;";
			wrap.appendChild(filterTitle);
			const roleFilters = document.createElement("div");
			roleFilters.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;";
			roles.forEach((role) => {
				const allowed = mode.spectator!.allowedRoleIds || [];
				roleFilters.appendChild(this.createInlineCheckbox(role.name || role.id, allowed.includes(role.id), (checked) => {
					const next = new Set(mode.spectator!.allowedRoleIds || []);
					if (checked) next.add(role.id);
					else next.delete(role.id);
					mode.spectator!.allowedRoleIds = Array.from(next);
					this.sync();
				}));
			});
			wrap.appendChild(roleFilters);
		}

		const hint = document.createElement("small");
		hint.textContent = "En equilibrado y máximo rendimiento se omiten animaciones detalladas de jugadores lejanos; la interpolación y el jugador observado se mantienen.";
		hint.style.cssText = "display:block;margin-top:4px;color:#888;";
		wrap.appendChild(hint);
		return wrap;
	}

	private createInlineCheckbox(text: string, checked: boolean, onChange: (value: boolean) => void): HTMLLabelElement {
		const label = document.createElement("label");
		label.style.cssText = "display:flex;gap:6px;align-items:center;color:#ddd;cursor:pointer;";
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.checked = checked;
		checkbox.onchange = () => onChange(checkbox.checked);
		label.append(checkbox, document.createTextNode(text));
		return label;
	}

	// ─── Map Loading & Transition Screen Slots (gameConfig.screens) ───────────────

	private getMapScreensConfig(): MapScreensConfig {
		return normalizeMapScreensConfig(this.gameConfig?.screens);
	}

	private setMapScreenSlot(key: MapScreenPresetSlot, presetId: string): void {
		const raw = this.gameConfig;
		if (!raw) return;
		const next = normalizeMapScreensConfig({
			...(raw.screens ?? {}),
			[key]: presetId || undefined,
		});
		if (Object.keys(next).length > 0) {
			raw.screens = next;
		} else {
			delete raw.screens;
		}
		if (this.game?.gameConfig && this.game.gameConfig !== raw) {
			if (Object.keys(next).length > 0) {
				this.game.gameConfig.screens = next;
			} else {
				delete this.game.gameConfig.screens;
			}
		}
		this.sync();
	}

	/** "Guardar y aplicar": the slot now uses the preset, and the map is saved as a new version. */
	private async applyScreenToSlotAndSave(key: MapScreenPresetSlot, presetId: string): Promise<string> {
		this.setMapScreenSlot(key, presetId);
		this.refreshSlotCardForKey(key);
		return this.persistMapNow();
	}

	/** Saves the map as a new platform version now (shared by "Guardar y aplicar" and the HUD settings). */
	private async persistMapNow(): Promise<string> {
		const activeMap = this.game?.activePlatformMap;
		if (!activeMap?.id || typeof this.game?.saveMap !== "function") {
			return "Aplicado. Guarda el mapa para conservarlo.";
		}
		const revision = this.editRevision;
		this.sync(false);
		const savedMap = await savePlatformMapForRoom(activeMap.id, this.game.saveMap());
		const version = savedMap?.currentVersion?.version;
		if (!savedMap?.currentVersionId || typeof version !== "number") throw new Error("La plataforma no confirmó la nueva versión del mapa.");
		if (this.game?.activePlatformMap?.id === activeMap.id) this.game.activePlatformMap = savedMap;
		if (this.editRevision === revision) this.hasUnsavedChanges = false;
		return `Aplicado al mapa · v${version}`;
	}

	private refreshSlotCardForKey(key: MapScreenPresetSlot): void {
		const entry = this.renderedSlotCards.get(key);
		if (!entry || !this.thumbnailRegistry || !entry.card.thumbHost.isConnected) return;
		const presetId = this.getMapScreensConfig()[key] || "";
		const meta = this.resolveSlotAppliedName(presetId);
		entry.card.nameEl.textContent = meta.name;
		entry.card.nameEl.title = meta.name;
		entry.card.thumbHost.setAttribute("aria-label", `Miniatura de ${entry.slot.label}: ${meta.name}`);
		applyBadgeStyle(entry.card.badgeEl, meta.badge, meta.tone);
		entry.card.playBtn.disabled = !presetId;
		entry.card.playBtn.title = presetId ? "" : "Elige una pantalla primero";
		entry.card.playBtn.style.opacity = presetId ? "1" : "0.42";
		entry.card.playBtn.style.cursor = presetId ? "pointer" : "not-allowed";
		if (!presetId) {
			entry.card.element.dataset.presetRequest = `${++this.slotHydrateSeq}:`;
			this.slotHydrateRequests.delete(key);
			this.thumbnailRegistry.mountThumbnail(entry.card.thumbHost, {
				composition: null,
				context: entry.slot.context,
				variables: {},
				fallbackLabel: "Ninguna",
				fallbackBackdrop: "#0b0e16",
			});
			return;
		}
		// Read only: replacing the stored modes here would leave open editors holding stale objects.
		const modesData = normalizeExperienceModesConfig(this.gameConfig);
		const currentMode = modesData.modes.find((m) => m.id === this.selectedModeId) || modesData.modes[0];
		const vars = this.getSlotVariables(entry.slot.context, currentMode);
		void this.hydrateSlotCardThumbnail(entry.slot, presetId, entry.card, vars, this.renderGeneration);
	}

	private stopScreenPreview(): void {
		if (this.activeScreenPreview) {
			this.activeScreenPreview.dispose();
			this.activeScreenPreview = null;
		}
		if (this.activeScreenPreviewCloseBtn) {
			this.activeScreenPreviewCloseBtn.remove();
			this.activeScreenPreviewCloseBtn = null;
		}
	}

	private async openScreenEditorForSlot(
		slotKey: MapScreenPresetSlot | null,
		preferredKind: ScreenPresetKind,
		options: OpenSlotEditorOptions = { mode: "customize", triggerAction: "customize" },
	): Promise<void> {
		const currentId = slotKey ? (this.getMapScreensConfig()[slotKey] || null) : null;
		this.activeScreenEditor?.dispose();
		this.activeScreenEditor = null;

		const isPickMode = options.mode === "pick";

		try {
			const { openScreenPresetEditor } = await import("./screens/ScreenPresetEditor");
			this.activeScreenEditor = openScreenPresetEditor({
				initialPresetId: currentId,
				initialKind: preferredKind,
				startInGallery: isPickMode || !currentId,
				allowClearSelection: Boolean(slotKey),
				previewContext: {
					mapName: this.game?.activePlatformMap?.name,
					mode: this.game?.gameMode,
					roomId: this.game?.roomId,
				},
				game: this.game,
				onSaved: (saved) => {
					const idx = this.cachedScreenPresets.findIndex((p) => p.id === saved.id);
					if (idx >= 0) this.cachedScreenPresets[idx] = saved;
					else this.cachedScreenPresets = [saved, ...this.cachedScreenPresets];
					if (slotKey && !this.getMapScreensConfig()[slotKey]) {
						this.setMapScreenSlot(slotKey, saved.id);
					}
					if (slotKey) this.refreshSlotCardForKey(slotKey);
					else this.refreshSlotCardMetadata();
				},
				// Choosing a screen for a slot also saves the map, like Emote Studio's single "Guardar en el mapa":
				// creators measured 3 separate save steps here (preset, use, map) and lost work on reload.
				onSelect: (presetId) => {
					if (!slotKey) return;
					this.applyScreenToSlotAndSave(slotKey, presetId)
						.then((text) => this.game?.showToast?.(text, "success"))
						.catch((err: unknown) => this.game?.showToast?.(err instanceof Error ? err.message : "No se pudo guardar el mapa.", "warning"));
				},
				copyTemplatesOnOpen: Boolean(slotKey) && !isPickMode,
				onSaveAndApply: slotKey ? (presetId) => this.applyScreenToSlotAndSave(slotKey, presetId) : undefined,
				onClose: () => {
					this.activeScreenEditor = null;
					if (slotKey && !(document.activeElement instanceof HTMLElement && document.activeElement !== document.body)) {
						document
							.querySelector<HTMLElement>(`.map-screen-slot-${slotKey} button[data-action="${options.triggerAction}"]`)
							?.focus();
					}
				},
			});
		} catch (err) {
			console.error("[Screens] No se pudo cargar ScreenPresetEditor:", err);
			this.game?.showToast?.("No se pudo abrir el editor de pantallas.", "warning");
		}
	}

	private async testMapScreenSlot(presetId: string, role: ScreenPlaybackRole): Promise<void> {
		if (!presetId) return;
		this.stopScreenPreview();

		try {
			const { ScreenExperiencePlayer: PlayerClass, resolveScreenPreset } = await import(
				"../managers/screens/ScreenExperiencePlayer"
			);
			const mapId = this.game?.activePlatformMap?.id;
			const experience = await resolveScreenPreset(presetId, { mapId });
			if (!experience) {
				this.game?.showToast?.("No se pudo cargar la pantalla seleccionada.", "warning");
				return;
			}

			const player = new PlayerClass(experience, {
				role,
				context: {
					mapName: this.game?.activePlatformMap?.name || "Mi Mapa",
					mode: this.game?.gameMode || "editor",
					roomId: this.game?.roomId || "",
				},
				game: role === "loading" ? undefined : this.game,
			});
			this.activeScreenPreview = player;

			const closeBtn = document.createElement("button");
			closeBtn.type = "button";
			closeBtn.textContent = "✕ Cerrar prueba";
			closeBtn.style.cssText = `
				position:fixed;top:18px;right:18px;z-index:10060;
				padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.28);
				background:rgba(9,11,14,0.88);color:#fff;font-size:12px;font-weight:700;cursor:pointer;
			`;
			closeBtn.onclick = () => this.stopScreenPreview();
			document.body.appendChild(closeBtn);
			this.activeScreenPreviewCloseBtn = closeBtn;

			if (experience.kind === "LOADING") {
				player.start();
				const steps = [0.2, 0.5, 0.82, 1];
				const stages = ["Entorno del mapa", "Jerarquía", "Cargando objetos", "Mapa listo"];
				for (let i = 0; i < steps.length; i++) {
					if (this.activeScreenPreview !== player) return;
					player.setProgress({ progress: steps[i], stage: stages[i] });
					await new Promise<void>((r) => setTimeout(r, 340));
				}
				if (this.activeScreenPreview !== player) return;
				await player.finish({ autoDispose: true });
			} else {
				await player.play({ autoDispose: true });
			}

			if (this.activeScreenPreview === player) {
				this.stopScreenPreview();
			}
		} catch (err) {
			console.error("[Screens] Error al probar pantalla:", err);
			this.stopScreenPreview();
			this.game?.showToast?.("Error al reproducir la pantalla.", "warning");
		}
	}
}
