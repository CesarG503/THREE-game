/**
 * ScreenPresetEditor — focused, intuitive editor for VIPER.IO loading and
 * transition screens (`ScreenExperience` v1).
 *
 * Composed from existing pieces (never extending DeathScreenEditor):
 *  - `ScreenExperienceStore` (reusing `DeathExperienceStore` for undo/redo, save & phases/tracks)
 *  - `ScreenBasicPanel` (default basic mode + drag-and-drop asset uploads)
 *  - `PhaseList`, `TrackTimeline`, `ParamInspector`, `StudioGraphEditor` (advanced timeline mode)
 *  - `ScreenExperiencePlayer` (dynamically imported for live preview & fullscreen test)
 *  - `ScreenTemplates` + `/api/screen-presets` CRUD & versioning
 */

import {
	createDefaultScreenExperience,
	type ScreenExperience,
	type ScreenPresetKind,
} from "../../types/screenExperience.types";
import {
	createScreenPreset,
	createScreenPresetVersion,
	getScreenPreset,
	listScreenPresets,
	updateScreenPreset,
	type PlatformScreenPreset,
} from "../../platform/api";
import { getStoredAuth } from "../../platform/auth";
import { trackEngine } from "../../platform/telemetry";
import type {
	ScreenContext,
	ScreenExperiencePlayer,
	ScreenPlaybackRole,
} from "../../managers/screens/ScreenExperiencePlayer";
import { renderPhaseList } from "../deathEditor/PhaseList";
import { loadDeathModuleCatalog } from "../deathEditor/ProPanel";
import { renderTrackTimeline, type DeathModuleCatalogEntry } from "../deathEditor/TrackTimeline";
import { StudioGraphEditor, type BezierCurveTuple } from "../studio/StudioGraphEditor";
import { StudioTokens } from "../studio/StudioTokens";
import { renderStudioIcon } from "../studio/StudioIcons";
import { renderMotionCodePanel } from "../studio/MotionCodePanel";
import { DEATH_ONLY_LAYER_TYPES, type MotionComposition } from "../studio/ViperMotion";
import { DeathScreenEditor } from "../DeathScreenEditor";
import type {
	DeathActionButtonType,
	DeathScreenElement,
	DeathScreenElementType,
	ExperienceModeProfile,
} from "../../types/experienceMode.types";
import { renderScreenBasicPanel } from "./ScreenBasicPanel";
import {
	ScreenExperienceStore,
	formatBezierEasing,
	parseBezierEasing,
} from "./ScreenExperienceStore";
import {
	SCREEN_TEMPLATES,
	createScreenTemplate,
	isScreenTemplateId,
	type ScreenTemplateDefinition,
} from "./ScreenTemplates";
import { buildScreenTrackCatalog } from "./ScreenTrackCatalog";
import { ScreenThumbnailRegistry } from "./ScreenCards";

export interface ScreenPresetEditorOptions {
	/** Optional preset id (`template:<name>` or saved preset id) to open directly. */
	initialPresetId?: string | null;
	/** Optional filter / default kind hint ("LOADING" | "TRANSITION"). */
	initialKind?: ScreenPresetKind;
	/** Force opening in the gallery view even when `initialPresetId` is set. */
	startInGallery?: boolean;
	/** Show a "Ninguna · usar la del juego" card in the gallery to clear the slot assignment. */
	allowClearSelection?: boolean;
	/** Preview context tokens (`{map_name}`, `{mode}`, `{room_id}`). */
	previewContext?: ScreenContext;
	/** Optional active Game instance (used when testing fullscreen transitions). */
	game?: any;
	/** Called after a preset is created or saved as a new version. */
	onSaved?: (preset: PlatformScreenPreset) => void;
	/** Called when the user clicks "Usar en el mapa" with the active preset/template id. */
	onSelect?: (presetId: string) => void;
	/** Called when the editor closes. */
	onClose?: () => void;
	/**
	 * One-step flow for a map slot: after saving, puts the preset in the slot and persists the map.
	 * Returns a short status for the creator ("Aplicado al mapa · v12"). Throws with a readable message.
	 */
	onSaveAndApply?: (presetId: string) => Promise<string>;
	/** Opening an official template from a slot starts an editable copy, so beginners never duplicate by hand. */
	copyTemplatesOnOpen?: boolean;
}

type EditorView = "gallery" | "editor";
type EditorMode = "basic" | "advanced";
type GalleryFilter = "ALL" | ScreenPresetKind;

const SCREEN_FADE_CATALOG_ENTRY: DeathModuleCatalogEntry = {
	id: "screen_fade",
	name: "Fundido de pantalla",
	category: "hud",
	description: "Fundido de opacidad de pantalla completa (se invierte automáticamente en transición de entrada).",
	defaultParams: {
		color: "#05070c",
		autoReverseOnIn: true,
		duration: 450,
	},
	paramSchema: [
		{ name: "color", label: "Color de fundido", type: "color", default: "#05070c", group: "Estilo" },
		{ name: "autoReverseOnIn", label: "Invertir al entrar al mapa", type: "boolean", default: true, group: "Comportamiento" },
	],
};

function extractPresetData(preset: PlatformScreenPreset): ScreenExperience | null {
	if (preset.data) return preset.data;
	if (preset.currentVersion?.data) return preset.currentVersion.data;
	return null;
}

let playerModulePromise: Promise<typeof import("../../managers/screens/ScreenExperiencePlayer")> | null = null;

function loadScreenPlayerModule() {
	playerModulePromise ??= import("../../managers/screens/ScreenExperiencePlayer");
	return playerModulePromise;
}

export class ScreenPresetEditor {
	readonly store: ScreenExperienceStore;
	private readonly options: ScreenPresetEditorOptions;

	private overlayEl: HTMLElement | null = null;
	private rootEl: HTMLElement | null = null;
	private topbarEl: HTMLElement | null = null;
	private errorBannerEl: HTMLElement | null = null;
	private bodyEl: HTMLElement | null = null;
	private editorPanelHostEl: HTMLElement | null = null;
	private previewStageEl: HTMLElement | null = null;
	private previewControlsEl: HTMLElement | null = null;

	private activeView: EditorView;
	private editorMode: EditorMode = "basic";
	private galleryFilter: GalleryFilter = "ALL";
	private selectedPhaseId: string | null = null;
	private selectedTrackId: string | null = null;

	private savedPresets: PlatformScreenPreset[] = [];
	/** Real thumbnails of the gallery (the same poster + hover preview as the map's screen cards). */
	private galleryThumbs: ScreenThumbnailRegistry | null = null;
	private presetsLoading = false;
	private presetsError = "";
	private selectedGalleryId: string | null = null;

	private catalog: DeathModuleCatalogEntry[] = buildScreenTrackCatalog([SCREEN_FADE_CATALOG_ENTRY]);
	private catalogLoaded = false;
	private graphEditor: StudioGraphEditor | null = null;

	private previewPlayer: ScreenExperiencePlayer | null = null;
	private fullscreenPlayer: ScreenExperiencePlayer | null = null;
	private fullscreenCloseBtn: HTMLButtonElement | null = null;
	private onFullscreenPreviewEnded: (() => void) | null = null;
	private studioEditor: DeathScreenEditor | null = null;
	private previewTimer: ReturnType<typeof setTimeout> | null = null;
	private previewToken = 0;
	private previewProgress = 0.65;
	private previewIndeterminate = false;
	private previewRole: ScreenPlaybackRole = "transition_out";

	private unsubscribeStore: (() => void) | null = null;
	private keyHandler: ((e: KeyboardEvent) => void) | null = null;
	private disposed = false;
	private applyStatus: { text: string; tone: "ok" | "error" | "busy" } | null = null;
	/** Element that had focus before the modal opened; focus goes back to it on close. */
	private returnFocusEl: HTMLElement | null = null;

	constructor(options: ScreenPresetEditorOptions = {}) {
		this.options = options;
		const initialKind = options.initialKind ?? "LOADING";
		this.activeView = options.initialPresetId && !options.startInGallery ? "editor" : "gallery";
		this.galleryFilter = options.initialKind ?? "ALL";

		const initialExp = createDefaultScreenExperience(initialKind);
		this.store = new ScreenExperienceStore(initialExp, {
			name: initialKind === "LOADING" ? "Nueva pantalla de carga" : "Nueva transición",
			persist: async (payload) => {
				let saved: PlatformScreenPreset;
				if (!payload.presetId) {
					saved = await createScreenPreset({
						name: payload.name,
						description: payload.description,
						kind: payload.kind,
						isPublished: payload.isPublished,
						data: payload.data,
						notes: payload.notes,
					});
				} else if (this.store.metadataChanged) {
					saved = await updateScreenPreset(payload.presetId, {
						name: payload.name,
						description: payload.description,
						kind: payload.kind,
						isPublished: payload.isPublished,
						data: payload.data,
						notes: payload.notes,
					});
				} else {
					saved = await createScreenPresetVersion(payload.presetId, {
						data: payload.data,
						notes: payload.notes,
					});
				}

				this.upsertSavedPreset(saved);
				this.options.onSaved?.(saved);
				return {
					id: saved.id,
					version: saved.version ?? saved.currentVersion?.version ?? 1,
					name: saved.name,
				};
			},
		});

		this.unsubscribeStore = this.store.subscribe(() => {
			if (this.disposed) return;
			this.renderTopbar();
			this.renderErrorBanner();
			this.schedulePreviewRefresh();
		});
	}

	/** Opens the editor as a fullscreen studio modal overlay. */
	open(): void {
		if (typeof document === "undefined" || this.disposed) return;
		if (this.overlayEl) return;

		const overlay = document.createElement("div");
		overlay.className = "viper-screen-preset-editor-modal";
		overlay.setAttribute("role", "dialog");
		overlay.setAttribute("aria-modal", "true");
		overlay.setAttribute("aria-label", "Editor de pantallas de carga y transición");
		overlay.style.cssText = `
			position:fixed;inset:0;z-index:10020;
			background:rgba(4,7,12,0.84);backdrop-filter:blur(6px);
			display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;
		`;

		const shell = document.createElement("div");
		shell.style.cssText = `
			width:min(1240px, 100%);height:min(820px, 100%);
			background:${StudioTokens.colors.surfaceBase};
			border:1px solid ${StudioTokens.colors.borderNormal};
			border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.72);
			overflow:hidden;display:flex;flex-direction:column;
		`;
		overlay.appendChild(shell);
		const active = document.activeElement;
		this.returnFocusEl = active instanceof HTMLElement && active !== document.body ? active : null;
		document.body.appendChild(overlay);
		this.overlayEl = overlay;

		this.render(shell);
		requestAnimationFrame(() => {
			if (this.disposed || !this.overlayEl) return;
			const first = this.overlayEl.querySelector<HTMLElement>(".screen-editor-save-btn, .screen-editor-duplicate-btn, .screen-editor-gallery-btn");
			first?.focus();
		});
	}

	/** Focusable controls of the modal, in tab order (used to keep Tab inside the dialog). */
	private focusableInModal(): HTMLElement[] {
		if (!this.overlayEl) return [];
		return Array.from(this.overlayEl.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"))
			.filter((el) => !(el as HTMLButtonElement).disabled && el.getAttribute("type") !== "file" && el.offsetParent !== null);
	}

	/** Mounts the editor inside an arbitrary DOM container. */
	render(container: HTMLElement): void {
		this.rootEl = container;
		container.replaceChildren();

		const root = document.createElement("div");
		root.className = "viper-screen-preset-editor";
		root.style.cssText = `
			display:flex;flex-direction:column;width:100%;height:100%;min-height:0;
			background:${StudioTokens.colors.surfaceBase};color:${StudioTokens.colors.textPrimary};
			font-family:${StudioTokens.typography.fontFamily};font-size:12px;
		`;

		this.topbarEl = document.createElement("header");
		this.topbarEl.style.cssText = `
			display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
			padding:10px 14px;background:${StudioTokens.colors.surface1};
			border-bottom:1px solid ${StudioTokens.colors.borderSubtle};flex-shrink:0;
		`;

		this.errorBannerEl = document.createElement("div");
		this.errorBannerEl.style.display = "none";

		this.bodyEl = document.createElement("div");
		this.bodyEl.style.cssText = "display:flex;flex:1;min-height:0;overflow:hidden;";

		root.append(this.topbarEl, this.errorBannerEl, this.bodyEl);
		container.appendChild(root);

		this.attachKeyboardShortcuts();
		this.renderTopbar();
		this.renderErrorBanner();
		this.renderBody();

		void this.bootstrapInitialState();
	}

	close(): void {
		this.dispose();
		this.options.onClose?.();
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;

		if (this.previewTimer !== null) {
			clearTimeout(this.previewTimer);
			this.previewTimer = null;
		}
		this.stopLivePreview();
		this.stopFullscreenPreview();
		this.galleryThumbs?.dispose();
		this.galleryThumbs = null;
		if (this.studioEditor) {
			this.studioEditor.dispose();
			this.studioEditor = null;
		}
		this.disposeGraphEditor();

		this.unsubscribeStore?.();
		this.unsubscribeStore = null;

		if (this.keyHandler && typeof window !== "undefined") {
			window.removeEventListener("keydown", this.keyHandler, true);
			this.keyHandler = null;
		}

		this.overlayEl?.remove();
		if (this.returnFocusEl?.isConnected) this.returnFocusEl.focus();
		this.returnFocusEl = null;
		this.overlayEl = null;
		this.rootEl = null;
	}

	// ─── Initialization & Remote Preset Loading ───────────────────────────

	private async bootstrapInitialState(): Promise<void> {
		const initialId = this.options.initialPresetId?.trim() || null;
		const presetsTask = this.refreshSavedPresets();

		if (initialId) {
			await this.loadPresetById(initialId, this.activeView === "editor");
			if (!this.disposed && this.options.copyTemplatesOnOpen && this.activeView === "editor" && this.store.readOnly) {
				this.duplicateCurrentAsPreset(true);
			}
		} else {
			// Preview first matching built-in template in the gallery
			const firstTpl =
				SCREEN_TEMPLATES.find((t) => this.galleryFilter === "ALL" || t.kind === this.galleryFilter) ??
				SCREEN_TEMPLATES[0];
			if (firstTpl) {
				this.selectTemplateInGallery(firstTpl, false);
			}
		}

		await presetsTask;
		if (!this.disposed && this.activeView === "gallery") {
			this.renderBody();
		}
	}

	private async refreshSavedPresets(): Promise<void> {
		this.presetsLoading = true;
		this.presetsError = "";
		try {
			this.savedPresets = await listScreenPresets("all", undefined, false);
		} catch (err) {
			this.presetsError = err instanceof Error ? err.message : "No se pudieron cargar los presets guardados.";
		} finally {
			this.presetsLoading = false;
		}
	}

	private upsertSavedPreset(preset: PlatformScreenPreset): void {
		const idx = this.savedPresets.findIndex((p) => p.id === preset.id);
		if (idx >= 0) {
			this.savedPresets[idx] = preset;
		} else {
			this.savedPresets = [preset, ...this.savedPresets];
		}
	}

	private async loadPresetById(presetId: string, openEditor: boolean): Promise<void> {
		if (isScreenTemplateId(presetId)) {
			const tplDef = SCREEN_TEMPLATES.find((t) => t.presetId === presetId);
			const exp = createScreenTemplate(presetId);
			if (exp) {
				this.selectedGalleryId = presetId;
				this.store.load(exp, {
					presetId,
					name: tplDef?.name ?? "Plantilla",
					description: tplDef?.description ?? "",
					isTemplate: true,
					readOnly: true,
				});
				if (openEditor) {
					this.activeView = "editor";
					this.editorMode = "basic";
				}
				this.renderAll();
				return;
			}
		}

		try {
			const preset = await getScreenPreset(presetId);
			if (this.disposed) return;
			const data = extractPresetData(preset) ?? createDefaultScreenExperience(preset.kind);
			const currentUserId = getStoredAuth()?.user?.id ?? null;
			const isForeign = Boolean(preset.ownerId && currentUserId && preset.ownerId !== currentUserId);
			this.selectedGalleryId = preset.id;
			this.upsertSavedPreset(preset);
			this.store.load(data, {
				presetId: preset.id,
				name: preset.name,
				description: preset.description ?? "",
				isPublished: preset.isPublished,
				isTemplate: false,
				ownerId: preset.ownerId ?? null,
				readOnly: isForeign,
				savedVersion: preset.version ?? preset.currentVersion?.version ?? 1,
			});
			if (openEditor) {
				this.activeView = "editor";
				this.editorMode = "basic";
			}
			this.renderAll();
		} catch (err) {
			if (this.disposed) return;
			this.presetsError = err instanceof Error ? err.message : "No se pudo cargar el preset seleccionado.";
			this.activeView = "gallery";
			this.renderAll();
		}
	}

	private selectTemplateInGallery(tpl: ScreenTemplateDefinition, openEditor: boolean): void {
		const exp = createScreenTemplate(tpl.presetId);
		if (!exp) return;
		this.selectedGalleryId = tpl.presetId;
		this.store.load(exp, {
			presetId: tpl.presetId,
			name: tpl.name,
			description: tpl.description,
			isTemplate: true,
			readOnly: true,
		});
		if (openEditor) {
			this.activeView = "editor";
			this.editorMode = "basic";
		}
		this.renderAll();
	}

	private createBlankPreset(kind: ScreenPresetKind): void {
		const exp = createDefaultScreenExperience(kind);
		this.selectedGalleryId = null;
		this.store.load(exp, {
			presetId: null,
			name: kind === "LOADING" ? "Nueva pantalla de carga" : "Nueva transición",
			description: "",
			isPublished: false,
			isTemplate: false,
			readOnly: false,
			savedVersion: null,
		});
		this.store.touch();
		this.activeView = "editor";
		this.editorMode = "basic";
		this.renderAll();
	}

	/** Official templates are read-only: make the personal copy and go straight to the Studio. */
	private openTemplateCopyInStudio(): void {
		if (this.store.readOnly) this.duplicateCurrentAsPreset(true);
		if (!this.store.readOnly) this.openAdvancedStudio();
	}

	private duplicateCurrentAsPreset(personal = false): void {
		this.store.duplicateAsPreset(personal ? `${this.store.name || "Pantalla"} (mi versión)` : undefined);
		this.selectedGalleryId = null;
		this.activeView = "editor";
		this.renderAll();
	}

	/** Save, then use the saved preset in the map slot that opened the editor. */
	private async saveAndApply(): Promise<void> {
		if (this.store.readOnly || this.store.isSaving || !this.options.onSaveAndApply) return;
		this.applyStatus = { text: "Guardando…", tone: "busy" };
		this.renderTopbar();
		if (this.store.dirty || !this.store.presetId) await this.store.save();
		if (this.disposed) return;
		const presetId = this.store.presetId;
		if (this.store.saveState === "error" || !presetId) {
			this.applyStatus = null;
			this.renderTopbar();
			return;
		}
		this.applyStatus = { text: "Aplicando al mapa…", tone: "busy" };
		this.renderTopbar();
		try {
			const text = await this.options.onSaveAndApply(presetId);
			this.applyStatus = { text, tone: "ok" };
		} catch (err) {
			this.applyStatus = { text: err instanceof Error ? err.message : "No se pudo aplicar al mapa.", tone: "error" };
		}
		if (!this.disposed) this.renderTopbar();
	}

	// ─── Rendering: Topbar, Error Banner, Body ────────────────────────────

	private renderAll(): void {
		this.renderTopbar();
		this.renderErrorBanner();
		this.renderBody();
		this.schedulePreviewRefresh(true);
	}

	private renderTopbar(): void {
		if (!this.topbarEl) return;
		// The top bar is rebuilt on every change: keep keyboard focus on the same control.
		const focused = document.activeElement instanceof HTMLElement && this.topbarEl.contains(document.activeElement)
			? (document.activeElement.className || document.activeElement.title || "")
			: "";
		this.renderTopbarContent();
		if (focused) {
			const again = Array.from(this.topbarEl.querySelectorAll<HTMLElement>("button")).find((el) => (el.className || el.title || "") === focused);
			again?.focus();
		}
	}

	private renderTopbarContent(): void {
		if (!this.topbarEl) return;
		this.topbarEl.replaceChildren();

		// Left: Navigation & Title
		const left = document.createElement("div");
		left.style.cssText = "display:flex;align-items:center;gap:8px;min-width:0;";

		const galleryBtn = document.createElement("button");
		galleryBtn.type = "button";
		galleryBtn.className = "screen-editor-gallery-btn";
		galleryBtn.innerHTML = `${renderStudioIcon("grid", 13)} <span>Galería</span>`;
		galleryBtn.style.cssText = this.navBtnCss(this.activeView === "gallery");
		galleryBtn.onclick = () => {
			this.activeView = "gallery";
			this.renderAll();
		};
		left.appendChild(galleryBtn);

		const titleWrap = document.createElement("div");
		titleWrap.style.cssText = "display:flex;align-items:center;gap:6px;min-width:0;";
		const titleEl = document.createElement("strong");
		titleEl.textContent = this.activeView === "gallery" ? "Editor de Pantallas" : (this.store.name || "Pantalla sin nombre");
		titleEl.title = titleEl.textContent;
		titleEl.style.cssText = "font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;";
		titleWrap.appendChild(titleEl);

		if (this.activeView === "editor") {
			const kindBadge = document.createElement("span");
			kindBadge.textContent = this.store.kind === "LOADING" ? "CARGA" : "TRANSICIÓN";
			kindBadge.style.cssText = `font-size:9.5px;font-weight:800;letter-spacing:0.7px;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};border:1px solid ${StudioTokens.colors.accentBorder};`;
			titleWrap.appendChild(kindBadge);

			if (this.store.readOnly) {
				const roBadge = document.createElement("span");
				roBadge.textContent = this.store.isTemplate ? "PLANTILLA · SOLO LECTURA" : "SOLO LECTURA";
				roBadge.style.cssText = `font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.warningBg};color:${StudioTokens.colors.warning};border:1px solid ${StudioTokens.colors.warning}55;`;
				titleWrap.appendChild(roBadge);
			}
		}
		left.appendChild(titleWrap);

		// Right: Undo/Redo, Save / Duplicate, Select, Close
		const right = document.createElement("div");
		right.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";

		if (this.activeView === "editor" && !this.store.readOnly) {
			const undoBtn = document.createElement("button");
			undoBtn.type = "button";
			undoBtn.title = "Deshacer (Ctrl+Z)";
			undoBtn.setAttribute("aria-label", "Deshacer");
			undoBtn.disabled = !this.store.canUndo;
			undoBtn.innerHTML = renderStudioIcon("undo", 13);
			undoBtn.style.cssText = this.iconBtnCss(undoBtn.disabled);
			undoBtn.onclick = () => {
				if (this.store.undo()) this.renderEditorPanelOnly();
			};

			const redoBtn = document.createElement("button");
			redoBtn.type = "button";
			redoBtn.title = "Rehacer (Ctrl+Y)";
			redoBtn.setAttribute("aria-label", "Rehacer");
			redoBtn.disabled = !this.store.canRedo;
			redoBtn.innerHTML = renderStudioIcon("redo", 13);
			redoBtn.style.cssText = this.iconBtnCss(redoBtn.disabled);
			redoBtn.onclick = () => {
				if (this.store.redo()) this.renderEditorPanelOnly();
			};
			right.append(undoBtn, redoBtn);

			const studioBtn = document.createElement("button");
			studioBtn.type = "button";
			studioBtn.className = "screen-editor-advanced-studio-btn";
			studioBtn.title = "Abrir el Studio visual completo de Viper Motion";
			studioBtn.innerHTML = `${renderStudioIcon("sparkles", 13, StudioTokens.colors.accent)} <span>Studio avanzado</span>`;
			studioBtn.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:11.5px;font-weight:700;cursor:pointer;`;
			studioBtn.onclick = () => this.openAdvancedStudio();
			right.appendChild(studioBtn);
		}

		if (this.store.readOnly) {
			const dupBtn = document.createElement("button");
			dupBtn.type = "button";
			dupBtn.className = "screen-editor-duplicate-btn";
			dupBtn.innerHTML = `${renderStudioIcon("copy", 13, "#06090f")} <span>Personalizar</span>`;
			dupBtn.title = "Crea tu propia copia editable; la plantilla original no cambia.";
			dupBtn.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:6px;border:none;background:${StudioTokens.colors.accent};color:#06090f;font-size:11.5px;font-weight:800;cursor:pointer;`;
			dupBtn.onclick = () => this.duplicateCurrentAsPreset();
			right.appendChild(dupBtn);
			// One step: copy the official template and open it in the Studio (no manual copy first).
			const studioCopyBtn = document.createElement("button");
			studioCopyBtn.type = "button";
			studioCopyBtn.className = "screen-editor-advanced-studio-btn";
			studioCopyBtn.title = "Crea tu copia y ábrela en el Studio avanzado; la plantilla original no cambia.";
			studioCopyBtn.innerHTML = `${renderStudioIcon("sparkles", 13, StudioTokens.colors.accent)} <span>Abrir en el Studio</span>`;
			studioCopyBtn.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:11px;font-weight:700;cursor:pointer;`;
			studioCopyBtn.onclick = () => this.openTemplateCopyInStudio();
			// Only Viper Motion templates open in the Studio; classic ones are edited in this editor.
			if (this.store.motion?.schemaVersion === 2) right.appendChild(studioCopyBtn);
		} else if (this.activeView === "editor") {
			const statusPill = document.createElement("span");
			statusPill.className = "screen-editor-save-status";
			statusPill.setAttribute("role", "status");
			const st = this.store.saveState;
			const ver = this.store.savedVersion;
			if (st === "saving") {
				statusPill.textContent = "Guardando…";
				statusPill.style.color = StudioTokens.colors.accent;
			} else if (st === "error") {
				statusPill.textContent = "Error al guardar";
				statusPill.style.color = StudioTokens.colors.danger;
			} else if (this.store.dirty) {
				statusPill.textContent = "Sin guardar";
				statusPill.style.color = StudioTokens.colors.warning;
			} else if (ver !== null) {
				statusPill.textContent = `Guardado v${ver}`;
				statusPill.style.color = StudioTokens.colors.success;
			} else {
				statusPill.textContent = "Borrador";
				statusPill.style.color = StudioTokens.colors.textMuted;
			}
			statusPill.style.fontSize = "11px";
			statusPill.style.fontWeight = "600";
			statusPill.style.marginRight = "4px";
			right.appendChild(statusPill);

			const saveBtn = document.createElement("button");
			saveBtn.type = "button";
			saveBtn.className = "screen-editor-save-btn";
			saveBtn.disabled = this.store.isSaving;
			const applies = Boolean(this.options.onSaveAndApply);
			saveBtn.innerHTML = applies
				? `${renderStudioIcon("check", 13, "#06090f")} <span>Guardar y aplicar</span>`
				: `${renderStudioIcon("save", 13, "#06090f")} <span>${this.store.presetId ? "Guardar nueva versión" : "Guardar preset"}</span>`;
			if (applies) saveBtn.title = "Guarda la pantalla y la usa en este mapa (Ctrl+S)";
			saveBtn.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:6px;border:none;background:${StudioTokens.colors.accent};color:#06090f;font-size:11.5px;font-weight:800;cursor:${saveBtn.disabled ? "wait" : "pointer"};opacity:${saveBtn.disabled ? "0.65" : "1"};`;
			saveBtn.onclick = () => {
				if (applies) void this.saveAndApply();
				else void this.store.save();
			};
			if (applies) {
				const saveOnly = document.createElement("button");
				saveOnly.type = "button";
				saveOnly.className = "screen-editor-save-only-btn";
				saveOnly.disabled = this.store.isSaving;
				saveOnly.textContent = "Solo guardar";
				saveOnly.title = "Guarda una versión sin cambiar lo que usa el mapa";
				saveOnly.style.cssText = `padding:6px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderStrong};background:transparent;color:${StudioTokens.colors.textSecondary};font-size:11.5px;font-weight:600;cursor:pointer;`;
				saveOnly.onclick = () => { void this.store.save(); };
				right.appendChild(saveOnly);
			}
			right.appendChild(saveBtn);
			if (this.applyStatus) {
				const applyPill = document.createElement("span");
				applyPill.className = "screen-editor-apply-status";
				applyPill.setAttribute("role", "status");
				applyPill.textContent = this.applyStatus.text;
				applyPill.style.cssText = `font-size:11px;font-weight:600;max-width:260px;color:${this.applyStatus.tone === "error" ? StudioTokens.colors.danger : this.applyStatus.tone === "busy" ? StudioTokens.colors.accent : StudioTokens.colors.success};`;
				right.appendChild(applyPill);
			}
		}

		// A template chosen as-is (read-only) is used with one click; edited screens use "Guardar y aplicar".
		if (this.options.onSelect && this.store.presetId && (!this.options.onSaveAndApply || this.store.readOnly)) {
			const useBtn = document.createElement("button");
			useBtn.type = "button";
			useBtn.className = "screen-editor-use-btn";
			useBtn.innerHTML = `${renderStudioIcon("check", 13)} <span>Usar en el mapa</span>`;
			useBtn.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.success}88;background:${StudioTokens.colors.successBg};color:${StudioTokens.colors.success};font-size:11.5px;font-weight:700;cursor:pointer;`;
			useBtn.onclick = () => {
				if (this.store.presetId) {
					this.options.onSelect?.(this.store.presetId);
					this.close();
				}
			};
			right.appendChild(useBtn);
		}

		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.title = "Cerrar (Esc)";
		closeBtn.setAttribute("aria-label", "Cerrar editor");
		closeBtn.innerHTML = renderStudioIcon("x", 15);
		closeBtn.style.cssText = this.iconBtnCss(false);
		closeBtn.onclick = () => this.close();
		right.appendChild(closeBtn);

		this.topbarEl.append(left, right);
	}

	private renderErrorBanner(): void {
		if (!this.errorBannerEl) return;
		if (this.store.saveState !== "error" || !this.store.saveError) {
			this.errorBannerEl.style.display = "none";
			this.errorBannerEl.replaceChildren();
			return;
		}

		this.errorBannerEl.style.cssText = `
			display:flex;align-items:center;justify-content:space-between;gap:10px;
			padding:8px 14px;background:${StudioTokens.colors.dangerBg};
			border-bottom:1px solid ${StudioTokens.colors.danger}66;
			color:${StudioTokens.colors.danger};font-size:11.5px;flex-shrink:0;
		`;
		this.errorBannerEl.replaceChildren();

		const msg = document.createElement("span");
		msg.textContent = `No se pudo guardar (tus cambios siguen aquí): ${this.store.saveError}`;
		msg.style.fontWeight = "600";

		const retry = document.createElement("button");
		retry.type = "button";
		retry.textContent = "Reintentar";
		retry.style.cssText = `padding:4px 10px;border-radius:5px;border:1px solid ${StudioTokens.colors.danger};background:transparent;color:${StudioTokens.colors.danger};font-size:11px;font-weight:700;cursor:pointer;`;
		retry.onclick = () => {
			void this.store.save();
		};

		this.errorBannerEl.append(msg, retry);
	}

	private renderBody(): void {
		if (!this.bodyEl) return;
		this.disposeGraphEditor();
		this.galleryThumbs?.dispose();
		this.galleryThumbs = null;
		this.bodyEl.replaceChildren();

		const leftPane = document.createElement("div");
		leftPane.style.cssText = `
			width:${this.activeView === "gallery" ? "440px" : this.editorMode === "advanced" ? "480px" : "420px"};
			max-width:48%;min-width:300px;
			display:flex;flex-direction:column;min-height:0;
			background:${StudioTokens.colors.surface1};
			border-right:1px solid ${StudioTokens.colors.borderSubtle};
		`;

		if (this.activeView === "gallery") {
			this.renderGalleryPane(leftPane);
		} else {
			this.renderEditorPane(leftPane);
		}

		const rightPane = this.buildPreviewPane();
		this.bodyEl.append(leftPane, rightPane);
		this.schedulePreviewRefresh(true);
	}

	// ─── Gallery View ─────────────────────────────────────────────────────

	private renderGalleryPane(container: HTMLElement): void {
		const head = document.createElement("div");
		head.style.cssText = `padding:12px;border-bottom:1px solid ${StudioTokens.colors.borderSubtle};display:flex;flex-direction:column;gap:10px;`;

		const createRow = document.createElement("div");
		createRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";

		const newLoadBtn = document.createElement("button");
		newLoadBtn.type = "button";
		newLoadBtn.innerHTML = `${renderStudioIcon("plus", 13)} <span>Nueva carga</span>`;
		newLoadBtn.style.cssText = `display:flex;align-items:center;justify-content:center;gap:6px;padding:8px;border-radius:6px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:11.5px;font-weight:700;cursor:pointer;`;
		newLoadBtn.onclick = () => this.createBlankPreset("LOADING");

		const newTransBtn = document.createElement("button");
		newTransBtn.type = "button";
		newTransBtn.innerHTML = `${renderStudioIcon("sparkles", 13)} <span>Nueva transición</span>`;
		newTransBtn.style.cssText = `display:flex;align-items:center;justify-content:center;gap:6px;padding:8px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};font-size:11.5px;font-weight:700;cursor:pointer;`;
		newTransBtn.onclick = () => this.createBlankPreset("TRANSITION");

		createRow.append(newLoadBtn, newTransBtn);
		head.appendChild(createRow);

		// Filter pills
		const filtersRow = document.createElement("div");
		filtersRow.style.cssText = "display:flex;gap:6px;";
		const filters: Array<[GalleryFilter, string]> = [
			["ALL", "Todas"],
			["LOADING", "Carga"],
			["TRANSITION", "Transición"],
		];
		for (const [key, label] of filters) {
			const active = this.galleryFilter === key;
			const pill = document.createElement("button");
			pill.type = "button";
			pill.textContent = label;
			pill.style.cssText = `
				padding:4px 10px;border-radius:999px;font-size:11px;font-weight:600;cursor:pointer;
				border:1px solid ${active ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal};
				background:${active ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface2};
				color:${active ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			`;
			pill.onclick = () => {
				this.galleryFilter = key;
				this.renderBody();
			};
			filtersRow.appendChild(pill);
		}
		head.appendChild(filtersRow);
		container.appendChild(head);

		// Scrollable gallery content
		const scroll = document.createElement("div");
		scroll.className = "custom-scrollbar";
		scroll.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:14px;";

		if (this.options.allowClearSelection && this.options.onSelect) {
			const isNoneApplied = !this.options.initialPresetId;
			const noneCard = document.createElement("button");
			noneCard.type = "button";
			noneCard.className = "screen-gallery-card screen-gallery-none-card";
			noneCard.dataset.presetId = "";
			noneCard.setAttribute("aria-label", "Ninguna · usar la del juego");
			noneCard.style.cssText = `
				display:flex;align-items:center;gap:10px;width:100%;text-align:left;
				padding:10px;border-radius:8px;cursor:pointer;color:${StudioTokens.colors.textPrimary};
				background:${isNoneApplied ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};
				border:1px dashed ${isNoneApplied ? StudioTokens.colors.accent : StudioTokens.colors.borderStrong};
				font-family:inherit;
			`;

			const thumb = document.createElement("div");
			thumb.style.cssText = `
				width:68px;height:42px;border-radius:5px;flex-shrink:0;
				display:flex;align-items:center;justify-content:center;
				background:radial-gradient(circle at 50% 35%, rgba(148,163,184,0.12), #090b0e 78%);
				border:1px solid ${StudioTokens.colors.borderNormal};
				color:${StudioTokens.colors.textMuted};font-size:10px;font-weight:700;
			`;
			thumb.textContent = "Ninguna";

			const meta = document.createElement("div");
			meta.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;";
			const name = document.createElement("strong");
			name.textContent = "Ninguna · usar la del juego";
			name.style.cssText = "font-size:12px;";
			const desc = document.createElement("span");
			desc.textContent = "Quita la pantalla asignada y usa el comportamiento por defecto del juego.";
			desc.style.cssText = `font-size:10.5px;color:${StudioTokens.colors.textSecondary};line-height:1.3;`;
			meta.append(name, desc);

			const badge = document.createElement("span");
			badge.textContent = isNoneApplied ? "Actual" : "Por defecto";
			badge.style.cssText = `
				font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;flex-shrink:0;
				background:${isNoneApplied ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface1};
				color:${isNoneApplied ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
				border:1px solid ${isNoneApplied ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderNormal};
			`;

			noneCard.append(thumb, meta, badge);
			noneCard.onclick = () => {
				this.options.onSelect?.("");
				this.close();
			};
			scroll.appendChild(noneCard);
		}

		// Section 1: Built-in templates
		const tplTitle = document.createElement("div");
		tplTitle.textContent = "PLANTILLAS INTEGRADAS (SOLO LECTURA)";
		tplTitle.style.cssText = `font-size:10px;font-weight:800;letter-spacing:1px;color:${StudioTokens.colors.accent};`;
		scroll.appendChild(tplTitle);

		const tplGrid = document.createElement("div");
		tplGrid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;";
		const matchingTpls = SCREEN_TEMPLATES.filter((t) => this.galleryFilter === "ALL" || t.kind === this.galleryFilter);

		for (const tpl of matchingTpls) {
			const selected = this.selectedGalleryId === tpl.presetId;
			const card = document.createElement("div");
			card.className = "screen-gallery-card";
			card.dataset.presetId = tpl.presetId;
			card.style.cssText = `
				display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;cursor:pointer;
				background:${selected ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};
				border:1px solid ${selected ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
			`;
			card.onclick = (e) => {
				if ((e.target as HTMLElement).closest("button")) return;
				this.selectTemplateInGallery(tpl, false);
			};

			const topRow = document.createElement("div");
			topRow.style.cssText = "display:flex;flex-direction:column;gap:8px;";

			// The real composition as its poster, playing while the card is hovered or focused.
			const thumb = this.galleryThumbnail(createScreenTemplate(tpl.presetId)?.motion ?? null, tpl.kind, tpl.name, tpl.thumbnail, card);

			const meta = document.createElement("div");
			meta.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;";
			const name = document.createElement("strong");
			name.textContent = tpl.name;
			name.style.cssText = "font-size:12px;";
			const desc = document.createElement("span");
			desc.textContent = tpl.description;
			desc.title = tpl.description;
			desc.style.cssText = `font-size:10.5px;color:${StudioTokens.colors.textSecondary};line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;`;
			meta.append(name, desc);

			const badges = document.createElement("div");
			badges.style.cssText = "display:flex;align-items:center;gap:4px;flex-wrap:wrap;";
			const badge = document.createElement("span");
			badge.textContent = tpl.kind === "LOADING" ? "Carga" : "Transición";
			badge.style.cssText = `font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textSecondary};border:1px solid ${StudioTokens.colors.borderNormal};`;
			badges.appendChild(badge);
			if (createScreenTemplate(tpl.presetId)?.motion) {
				const motionBadge = document.createElement("span");
				motionBadge.textContent = "Viper Motion";
				motionBadge.style.cssText = `font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};border:1px solid ${StudioTokens.colors.accentBorder};`;
				badges.appendChild(motionBadge);
			}

			topRow.append(thumb, meta, badges);
			card.tabIndex = 0;
			card.setAttribute("role", "button");
			card.setAttribute("aria-label", `${tpl.name}: ver en grande`);
			card.onkeydown = (e) => {
				if (e.target === card && (e.key === "Enter" || e.key === " ")) {
					e.preventDefault();
					this.selectTemplateInGallery(tpl, false);
				}
			};

			const actions = document.createElement("div");
			actions.style.cssText = "display:flex;gap:6px;justify-content:flex-end;";

			const dupBtn = document.createElement("button");
			dupBtn.type = "button";
			dupBtn.textContent = "Personalizar";
			dupBtn.title = "Crea tu propia copia editable; la plantilla original no cambia.";
			dupBtn.style.cssText = `padding:4px 9px;border-radius:5px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:10.5px;font-weight:700;cursor:pointer;`;
			dupBtn.onclick = () => {
				this.selectTemplateInGallery(tpl, false);
				this.duplicateCurrentAsPreset();
			};

			// Clicking the card selects it and the top bar offers Usar / Personalizar / Studio for the selection:
			// only "Personalizar" is repeated per card (fewer identical buttons in the first screen).
			actions.append(dupBtn);
			card.append(topRow, actions);
			tplGrid.appendChild(card);
		}
		scroll.appendChild(tplGrid);

		// Section 2: Saved presets
		const savedHeader = document.createElement("div");
		savedHeader.style.cssText = "display:flex;align-items:center;justify-content:space-between;margin-top:4px;";
		const savedTitle = document.createElement("div");
		savedTitle.textContent = "PRESETS GUARDADOS";
		savedTitle.style.cssText = `font-size:10px;font-weight:800;letter-spacing:1px;color:${StudioTokens.colors.accent};`;
		const refreshBtn = document.createElement("button");
		refreshBtn.type = "button";
		refreshBtn.textContent = "Actualizar";
		refreshBtn.style.cssText = `background:none;border:none;color:${StudioTokens.colors.textSecondary};font-size:10.5px;cursor:pointer;text-decoration:underline;`;
		refreshBtn.onclick = () => {
			void this.refreshSavedPresets().then(() => {
				if (!this.disposed && this.activeView === "gallery") this.renderBody();
			});
		};
		savedHeader.append(savedTitle, refreshBtn);
		scroll.appendChild(savedHeader);

		if (this.presetsLoading) {
			const loading = document.createElement("div");
			loading.textContent = "Cargando presets guardados…";
			loading.style.cssText = `font-size:11px;color:${StudioTokens.colors.textMuted};padding:8px 0;`;
			scroll.appendChild(loading);
		} else if (this.presetsError) {
			const errBox = document.createElement("div");
			errBox.textContent = `No se pudieron cargar presets: ${this.presetsError}`;
			errBox.style.cssText = `font-size:11px;color:${StudioTokens.colors.warning};background:${StudioTokens.colors.warningBg};border:1px solid ${StudioTokens.colors.warning}44;padding:8px;border-radius:6px;`;
			scroll.appendChild(errBox);
		} else {
			const matchingSaved = this.savedPresets.filter(
				(p) => this.galleryFilter === "ALL" || p.kind === this.galleryFilter,
			);
			if (matchingSaved.length === 0) {
				const empty = document.createElement("div");
				empty.textContent = "Aún no tienes presets guardados. Duplica una plantilla o crea uno nuevo.";
				empty.style.cssText = `font-size:11px;color:${StudioTokens.colors.textMuted};padding:8px;background:${StudioTokens.colors.surface2};border-radius:6px;`;
				scroll.appendChild(empty);
			} else {
				const list = document.createElement("div");
				list.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;";
				const currentUserId = getStoredAuth()?.user?.id ?? null;

				for (const preset of matchingSaved) {
					const selected = this.selectedGalleryId === preset.id;
					const isMine = !preset.ownerId || !currentUserId || preset.ownerId === currentUserId;
					const card = document.createElement("div");
					card.className = "screen-gallery-card";
					card.dataset.presetId = preset.id;
					card.style.cssText = `
						display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:8px;cursor:pointer;
						background:${selected ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};
						border:1px solid ${selected ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
					`;
					card.onclick = (e) => {
						if ((e.target as HTMLElement).closest("button")) return;
						void this.loadPresetById(preset.id, false);
					};

					const row = document.createElement("div");
					row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;";
					const name = document.createElement("strong");
					name.textContent = preset.name;
					name.style.cssText = "font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
					const badges = document.createElement("div");
					badges.style.cssText = "display:flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:flex-end;flex-shrink:0;";
					const metaBadge = document.createElement("span");
					metaBadge.textContent = `${preset.kind === "LOADING" ? "Carga" : "Transición"} · v${preset.version || 1}`;
					metaBadge.style.cssText = `font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textSecondary};border:1px solid ${StudioTokens.colors.borderNormal};flex-shrink:0;`;
					badges.appendChild(metaBadge);
					if (extractPresetData(preset)?.motion) {
						const motionBadge = document.createElement("span");
						motionBadge.textContent = "Viper Motion";
						motionBadge.style.cssText = `font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};border:1px solid ${StudioTokens.colors.accentBorder};flex-shrink:0;`;
						badges.appendChild(motionBadge);
					}
					row.append(name, badges);

					const info = document.createElement("span");
					info.textContent = preset.description || `${preset.phaseCount ?? 1} fase(s)${preset.isPublished ? " · Público" : " · Privado"}`;
					info.style.cssText = `font-size:10.5px;color:${StudioTokens.colors.textMuted};`;

					const actions = document.createElement("div");
					actions.style.cssText = "display:flex;gap:6px;justify-content:flex-end;";
					const editBtn = document.createElement("button");
					editBtn.type = "button";
					editBtn.textContent = isMine ? "Editar" : "Abrir (solo lectura)";
					editBtn.style.cssText = `padding:4px 10px;border-radius:5px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:10.5px;font-weight:700;cursor:pointer;`;
					editBtn.onclick = () => {
						void this.loadPresetById(preset.id, true);
					};
					actions.appendChild(editBtn);

					const savedThumb = this.galleryThumbnail(extractPresetData(preset)?.motion ?? null, preset.kind, preset.name, undefined, card);
					card.append(savedThumb, row, info, actions);
					list.appendChild(card);
				}
				scroll.appendChild(list);
			}
		}

		container.appendChild(scroll);
	}

	/** A 16:9 gallery thumbnail: the composition's real poster, animated while `trigger` is hovered or focused. */
	private galleryThumbnail(motion: MotionComposition | null, kind: ScreenPresetKind, label: string, backdrop: string | undefined, trigger: HTMLElement): HTMLElement {
		const host = document.createElement("div");
		host.style.cssText = `position:relative;width:100%;aspect-ratio:16/9;border-radius:6px;overflow:hidden;background:${backdrop ?? "#0b0e16"};border:1px solid ${StudioTokens.colors.borderNormal};`;
		this.galleryThumbs ??= new ScreenThumbnailRegistry();
		const mapName = this.options.previewContext?.mapName || "Arena VIPER";
		const variables: Record<string, string> = kind === "LOADING"
			? { map_name: mapName, mode: "Partida", percent: "68", stage: "Cargando objetos", progress_label: "Cargando... 68%" }
			: { map_name: mapName, from_map: mapName, to_map: "Arena VIPER", mode: "Partida" };
		// Mounted once the card is in the document, so the registry can size it.
		queueMicrotask(() => {
			if (this.disposed || !host.isConnected || !this.galleryThumbs) return;
			this.galleryThumbs.mountThumbnail(host, { composition: motion, context: kind === "LOADING" ? "loading" : "transition", variables, fallbackLabel: label, fallbackBackdrop: backdrop, interactiveTrigger: trigger });
		});
		return host;
	}

	// ─── Editor Pane (Basic & Advanced Modes) ─────────────────────────────

	private renderEditorPane(container: HTMLElement): void {
		// Mode switcher tabs
		const modeBar = document.createElement("div");
		modeBar.style.cssText = `display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:8px 12px;border-bottom:1px solid ${StudioTokens.colors.borderSubtle};background:${StudioTokens.colors.surface1};flex-shrink:0;`;

		const makeTab = (mode: EditorMode, label: string, icon: "sliders" | "timeline") => {
			const active = this.editorMode === mode;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.dataset.editorMode = mode;
			btn.innerHTML = `${renderStudioIcon(icon, 13, active ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary)} <span>${label}</span>`;
			btn.style.cssText = `
				display:flex;align-items:center;justify-content:center;gap:6px;padding:7px 10px;border-radius:6px;cursor:pointer;
				font-size:11.5px;font-weight:700;
				border:1px solid ${active ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				background:${active ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface2};
				color:${active ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			`;
			btn.onclick = () => {
				if (this.editorMode === mode) return;
				this.editorMode = mode;
				if (mode === "advanced") void this.ensureCatalogLoaded();
				this.renderBody();
			};
			return btn;
		};

		modeBar.append(makeTab("basic", "Básico", "sliders"), makeTab("advanced", "Avanzado (Timeline)", "timeline"));
		container.appendChild(modeBar);

		// Read-only template banner
		if (this.store.readOnly) {
			const roBox = document.createElement("div");
			roBox.style.cssText = `margin:10px 12px 0;padding:10px;border-radius:7px;background:${StudioTokens.colors.warningBg};border:1px solid ${StudioTokens.colors.warning}66;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0;`;
			const txt = document.createElement("span");
			txt.textContent = this.store.isTemplate
				? "Plantilla integrada de solo lectura. Duplícala para personalizar y guardar."
				: "Este preset pertenece a otro creador. Duplícalo para crear tu propia versión.";
			txt.style.cssText = `font-size:11px;color:${StudioTokens.colors.textPrimary};line-height:1.35;`;
			const dup = document.createElement("button");
			dup.type = "button";
			dup.textContent = "Duplicar";
			dup.style.cssText = `flex-shrink:0;padding:5px 10px;border-radius:5px;border:none;background:${StudioTokens.colors.accent};color:#06090f;font-size:11px;font-weight:800;cursor:pointer;`;
			dup.onclick = () => this.duplicateCurrentAsPreset();
			roBox.append(txt, dup);
			container.appendChild(roBox);
		}

		this.editorPanelHostEl = document.createElement("div");
		this.editorPanelHostEl.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;";
		container.appendChild(this.editorPanelHostEl);

		this.renderEditorPanelOnly();
	}

	private renderEditorPanelOnly(): void {
		if (!this.editorPanelHostEl) return;
		this.disposeGraphEditor();
		this.editorPanelHostEl.replaceChildren();

		if (this.editorMode === "basic") {
			const basicEl = renderScreenBasicPanel(this.store, {
				requestPanelRefresh: () => {
					this.renderTopbar();
					this.renderEditorPanelOnly();
					this.schedulePreviewRefresh(true);
				},
				requestPreviewRefresh: () => this.schedulePreviewRefresh(),
			});
			this.editorPanelHostEl.appendChild(basicEl);
			return;
		}

		// Advanced Mode: PhaseList + TrackTimeline (with ParamInspector) + StudioGraphEditor
		const scroll = document.createElement("div");
		scroll.className = "screen-advanced-panel custom-scrollbar";
		scroll.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:12px;";

		const phases = this.store.phases;
		if (!phases.some((p) => p.id === this.selectedPhaseId)) {
			this.selectedPhaseId = phases[0]?.id ?? null;
			this.selectedTrackId = null;
		}
		if (this.selectedPhaseId && this.selectedTrackId && !this.store.track(this.selectedPhaseId, this.selectedTrackId)) {
			this.selectedTrackId = null;
		}

		const wrapper = document.createElement("div");
		wrapper.style.cssText = `display:flex;flex-direction:column;gap:12px;${this.store.readOnly ? "pointer-events:none;opacity:0.65;" : ""}`;

		const phaseHeader = document.createElement("strong");
		phaseHeader.textContent = "FASES";
		phaseHeader.style.cssText = `font-size:10px;letter-spacing:1.1px;color:${StudioTokens.colors.accent};`;
		wrapper.appendChild(phaseHeader);

		wrapper.appendChild(
			renderPhaseList(this.store.deathStore, {
				selectedPhaseId: this.selectedPhaseId,
				selectPhase: (id) => {
					this.selectedPhaseId = id;
					this.selectedTrackId = null;
					this.renderEditorPanelOnly();
				},
				refresh: () => this.renderEditorPanelOnly(),
			}),
		);

		if (this.selectedPhaseId) {
			const phase = this.store.phase(this.selectedPhaseId);
			const tracksHeader = document.createElement("strong");
			tracksHeader.textContent = `LÍNEA DE TIEMPO · ${phase?.name ?? ""}`;
			tracksHeader.style.cssText = `font-size:10px;letter-spacing:1.1px;color:${StudioTokens.colors.accent};margin-top:4px;`;
			wrapper.appendChild(tracksHeader);

			if (!this.catalogLoaded) {
				const loading = document.createElement("span");
				loading.textContent = "Cargando biblioteca de módulos…";
				loading.style.cssText = `font-size:10px;color:${StudioTokens.colors.textMuted};`;
				wrapper.appendChild(loading);
				void this.ensureCatalogLoaded();
			}

			wrapper.appendChild(
				renderTrackTimeline(this.store.deathStore, this.selectedPhaseId, this.catalog, {
					selectedTrackId: this.selectedTrackId,
					selectTrack: (id) => {
						this.selectedTrackId = id;
						this.renderEditorPanelOnly();
					},
					refresh: () => this.renderEditorPanelOnly(),
				}),
			);

			// StudioGraphEditor for the selected track's easing curve
			const activeTrack = this.selectedTrackId ? this.store.track(this.selectedPhaseId, this.selectedTrackId) : undefined;
			if (activeTrack) {
				const existingEase =
					activeTrack.keyframes[activeTrack.keyframes.length - 1]?.easing ??
					(typeof activeTrack.params.ease === "string" ? activeTrack.params.ease : undefined);
				const initialCurve: BezierCurveTuple = parseBezierEasing(existingEase) ?? [0.16, 1, 0.3, 1];

				const curveHeading = document.createElement("strong");
				curveHeading.textContent = `CURVA DE ACELERACIÓN · ${activeTrack.name}`;
				curveHeading.style.cssText = `font-size:10px;letter-spacing:1.1px;color:${StudioTokens.colors.accent};margin-top:4px;`;
				wrapper.appendChild(curveHeading);

				const phaseId = this.selectedPhaseId;
				const trackId = activeTrack.id;
				const graph = new StudioGraphEditor({
					curve: initialCurve,
					onCommit: (curve) => {
						this.store.setTrackEasing(phaseId, trackId, formatBezierEasing(curve));
					},
				});
				this.graphEditor = graph;
				wrapper.appendChild(graph.render());
			}
		}

		scroll.appendChild(wrapper);
		scroll.appendChild(
			renderMotionCodePanel({
				context: this.store.motionContext(),
				allowCssWithoutComposition: false,
				readOnly: this.store.readOnly,
				open: Boolean(this.store.motion),
				read: () => ({ css: this.store.motion?.css ?? "", composition: this.store.motion }),
				apply: (composition) => {
					const errors = this.store.setMotion(composition ?? null);
					if (errors.length === 0) {
						this.renderTopbar();
						this.renderEditorPanelOnly();
						this.schedulePreviewRefresh(true);
					}
					return errors;
				},
			}),
		);
		this.editorPanelHostEl.appendChild(scroll);
	}

	private async ensureCatalogLoaded(): Promise<void> {
		if (this.catalogLoaded) return;
		try {
			const loaded = await loadDeathModuleCatalog();
			if (this.disposed) return;
			this.catalog = buildScreenTrackCatalog([SCREEN_FADE_CATALOG_ENTRY, ...loaded]);
			this.catalogLoaded = true;
			if (this.activeView === "editor" && this.editorMode === "advanced") {
				this.renderEditorPanelOnly();
			}
		} catch (err) {
			console.error("[ScreenPresetEditor] Failed to load module catalog:", err);
		}
	}

	private disposeGraphEditor(): void {
		if (this.graphEditor) {
			this.graphEditor.dispose();
			this.graphEditor = null;
		}
	}

	private buildStudioSampleVariables(): Record<string, string> {
		const experience = this.store.experience;
		const title = experience.basic.title || this.store.name || (experience.kind === "LOADING" ? "Cargando..." : "Transición");
		const message = experience.basic.subtitle || "";
		const vars: Record<string, string> = {
			title,
			message,
			subtitle: message,
			mapName: this.options.previewContext?.mapName || "Arena VIPER",
			mode: this.options.previewContext?.mode || "play",
			roomId: this.options.previewContext?.roomId || "DEMO-1",
			accentColor: experience.basic.palette.accent || "#00d2ff",
		};
		if (experience.kind === "LOADING") {
			vars.progress = this.previewIndeterminate ? "" : `${Math.round(this.previewProgress * 100)}%`;
			vars.stage = this.previewIndeterminate ? "Conectando al servidor..." : "Cargando objetos del mapa...";
		}
		return vars;
	}

	private openAdvancedStudio(): void {
		if (this.disposed || this.store.readOnly || this.studioEditor) return;

		const deathScreen = structuredClone(this.store.hostScreen);
		const currentMotion = this.store.motion ? structuredClone(this.store.motion) : undefined;
		deathScreen.motion = currentMotion;

		if (currentMotion && Array.isArray(currentMotion.layers)) {
			deathScreen.elements = currentMotion.layers.map((layer): DeathScreenElement => ({
				id: layer.id,
				name: layer.id,
				type: layer.type as DeathScreenElementType,
				x: typeof layer.x === "number" ? layer.x : 50,
				y: typeof layer.y === "number" ? layer.y : 50,
				width: typeof layer.width === "number" ? layer.width : 40,
				height: typeof layer.height === "number" ? layer.height : 12,
				...(layer.content !== undefined ? { content: layer.content } : {}),
				style: layer.style ? (structuredClone(layer.style) as DeathScreenElement["style"]) : {},
				...(layer.action !== undefined ? { action: layer.action as DeathActionButtonType } : {}),
			}));
		} else if (Array.isArray(deathScreen.elements)) {
			deathScreen.elements = deathScreen.elements.filter((el) => !DEATH_ONLY_LAYER_TYPES.has(el.type));
		}

		const hostMode: ExperienceModeProfile = {
			id: this.store.presetId || `screen_studio_${this.store.kind.toLowerCase()}`,
			name: this.store.name || (this.store.kind === "LOADING" ? "Carga" : "Transición"),
			enabledCauses: { damage: false, fall: false, logic: false },
			respawnPolicy: "start",
			respawnDelay: 0,
			respawns: -1,
			deathScreen,
		};

		let editor!: DeathScreenEditor;
		editor = new DeathScreenEditor({
			mode: hostMode,
			context: this.store.motionContext(),
			sampleVariables: this.buildStudioSampleVariables(),
			onSync: () => {
				const motion = editor.mode.deathScreen.motion as MotionComposition | undefined;
				if (!motion || motion.schemaVersion !== 2) return;
				const errors = this.store.setMotion(motion);
				if (errors.length > 0) {
					editor.showStatusMessage(errors[0] || "Composición inválida.");
					return;
				}
				this.schedulePreviewRefresh();
			},
			onPreviewFullscreen: () => {
				const overlay = editor.studioOverlayEl;
				if (overlay) overlay.style.display = "none";
				void this.playFullscreenPreview(() => {
					if (!this.disposed && this.studioEditor === editor && overlay && overlay.isConnected) {
						overlay.style.display = "";
					}
				});
			},
		});

		const originalCollapse = editor.collapseStudio.bind(editor);
		editor.collapseStudio = () => {
			originalCollapse();
			editor.dispose();
			if (this.studioEditor === editor) this.studioEditor = null;
			if (!this.disposed) {
				this.renderTopbar();
				this.renderEditorPanelOnly();
				this.schedulePreviewRefresh(true);
			}
		};

		this.studioEditor = editor;
		editor.expandStudio();
		editor.setAdvancedMode(true);
		if (editor.studioOverlayEl) {
			const currentZ = Number.parseInt(editor.studioOverlayEl.style.zIndex || "0", 10);
			if (!Number.isFinite(currentZ) || currentZ <= 10020) {
				editor.studioOverlayEl.style.zIndex = "10040";
			}
		}
	}

	// ─── Live Preview Pane (powered by ScreenExperiencePlayer) ────────────

	private buildPreviewPane(): HTMLElement {
		const pane = document.createElement("div");
		pane.style.cssText = `
			flex:1;min-width:0;display:flex;flex-direction:column;gap:12px;
			padding:16px;background:${StudioTokens.colors.surfaceBase};
			overflow:hidden;
		`;

		const header = document.createElement("div");
		header.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;";
		const label = document.createElement("div");
		label.innerHTML = `${renderStudioIcon("monitor", 14, StudioTokens.colors.accent)} <strong style="font-size:11.5px;letter-spacing:0.6px;">VISTA PREVIA EN VIVO</strong>`;
		label.style.cssText = "display:flex;align-items:center;gap:6px;";

		const actions = document.createElement("div");
		actions.style.cssText = "display:flex;align-items:center;gap:6px;";

		const replayBtn = document.createElement("button");
		replayBtn.type = "button";
		replayBtn.innerHTML = `${renderStudioIcon("play", 12, StudioTokens.colors.accent)} <span>Reproducir</span>`;
		replayBtn.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.accentBorder};background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};font-size:11px;font-weight:700;cursor:pointer;`;
		replayBtn.onclick = () => this.schedulePreviewRefresh(true);

		const fsBtn = document.createElement("button");
		fsBtn.type = "button";
		fsBtn.innerHTML = `${renderStudioIcon("maximize", 12)} <span>Pantalla completa</span>`;
		fsBtn.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};font-size:11px;font-weight:600;cursor:pointer;`;
		fsBtn.onclick = () => {
			void this.playFullscreenPreview();
		};

		actions.append(replayBtn, fsBtn);
		header.append(label, actions);

		// Stage frame (16:9 responsive viewport with checkerboard backdrop for transparent transitions)
		const stageWrap = document.createElement("div");
		stageWrap.style.cssText = "flex:1;min-height:0;display:flex;align-items:center;justify-content:center;";

		const stage = document.createElement("div");
		stage.className = "screen-live-preview-stage";
		stage.style.cssText = `
			position:relative;width:100%;max-height:100%;aspect-ratio:16 / 9;
			border-radius:10px;overflow:hidden;
			border:1px solid ${StudioTokens.colors.borderNormal};
			background:repeating-conic-gradient(#121824 0% 25%, #0b0f17 0% 50%) 50% / 18px 18px;
			box-shadow:0 12px 32px rgba(0,0,0,0.55);
		`;
		this.previewStageEl = stage;
		stageWrap.appendChild(stage);

		const controls = document.createElement("div");
		controls.style.cssText = `display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px;border-radius:8px;background:${StudioTokens.colors.surface1};border:1px solid ${StudioTokens.colors.borderSubtle};`;
		this.previewControlsEl = controls;
		this.renderPreviewControls();

		pane.append(header, stageWrap, controls);
		return pane;
	}

	private renderPreviewControls(): void {
		if (!this.previewControlsEl) return;
		this.previewControlsEl.replaceChildren();

		const kind = this.store.kind;
		if (kind === "LOADING") {
			const lbl = document.createElement("span");
			lbl.textContent = "Progreso simulado:";
			lbl.style.cssText = `font-size:11px;color:${StudioTokens.colors.textSecondary};font-weight:600;`;

			const slider = document.createElement("input");
			slider.type = "range";
			slider.min = "0";
			slider.max = "100";
			slider.step = "1";
			slider.value = String(Math.round(this.previewProgress * 100));
			slider.disabled = this.previewIndeterminate;
			slider.style.cssText = "flex:1;min-width:120px;cursor:pointer;";

			const pct = document.createElement("span");
			pct.textContent = this.previewIndeterminate ? "Indet." : `${Math.round(this.previewProgress * 100)}%`;
			pct.style.cssText = `font-size:11px;font-family:${StudioTokens.typography.fontMono};color:${StudioTokens.colors.accent};min-width:44px;text-align:right;`;

			slider.oninput = () => {
				this.previewProgress = Number(slider.value) / 100;
				pct.textContent = `${slider.value}%`;
				this.applySimulatedProgress();
			};

			const indLbl = document.createElement("label");
			indLbl.style.cssText = `display:flex;align-items:center;gap:5px;font-size:11px;color:${StudioTokens.colors.textSecondary};cursor:pointer;`;
			const indCb = document.createElement("input");
			indCb.type = "checkbox";
			indCb.checked = this.previewIndeterminate;
			indCb.onchange = () => {
				this.previewIndeterminate = indCb.checked;
				slider.disabled = this.previewIndeterminate;
				pct.textContent = this.previewIndeterminate ? "Indet." : `${Math.round(this.previewProgress * 100)}%`;
				this.applySimulatedProgress();
			};
			indLbl.append(indCb, document.createTextNode("Indeterminado"));

			this.previewControlsEl.append(lbl, slider, pct, indLbl);
		} else {
			const lbl = document.createElement("span");
			lbl.textContent = "Dirección de transición:";
			lbl.style.cssText = `font-size:11px;color:${StudioTokens.colors.textSecondary};font-weight:600;`;

			const roleSelect = document.createElement("select");
			roleSelect.style.cssText = `background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:5px;padding:4px 8px;font-size:11px;`;
			const roles: Array<[ScreenPlaybackRole, string]> = [
				["transition_out", "Transición de salida"],
				["transition_in", "Transición de entrada"],
			];
			for (const [val, text] of roles) {
				const o = document.createElement("option");
				o.value = val;
				o.textContent = text;
				o.selected = this.previewRole === val;
				roleSelect.appendChild(o);
			}
			roleSelect.onchange = () => {
				this.previewRole = roleSelect.value as ScreenPlaybackRole;
				this.schedulePreviewRefresh(true);
			};

			const hint = document.createElement("span");
			hint.textContent = `Duración mínima: ${this.store.minDurationMs} ms · ${this.store.phases.length} fase(s)`;
			hint.style.cssText = `margin-left:auto;font-size:10.5px;color:${StudioTokens.colors.textMuted};`;

			this.previewControlsEl.append(lbl, roleSelect, hint);
		}
	}

	private schedulePreviewRefresh(immediate = false): void {
		if (this.previewTimer !== null) {
			clearTimeout(this.previewTimer);
			this.previewTimer = null;
		}
		if (immediate) {
			void this.mountLivePreview();
			return;
		}
		this.previewTimer = setTimeout(() => {
			this.previewTimer = null;
			void this.mountLivePreview();
		}, 70);
	}

	private async mountLivePreview(): Promise<void> {
		if (this.disposed || !this.previewStageEl) return;
		const token = ++this.previewToken;
		this.stopLivePreview();
		this.renderPreviewControls();

		const experience = this.store.experience;
		const context: ScreenContext = {
			mapName: this.options.previewContext?.mapName || "Arena VIPER",
			mode: this.options.previewContext?.mode || "play",
			roomId: this.options.previewContext?.roomId || "DEMO-1",
		};
		const role: ScreenPlaybackRole =
			experience.kind === "LOADING" ? "loading" : this.previewRole;

		try {
			const { ScreenExperiencePlayer: PlayerClass } = await loadScreenPlayerModule();
			if (this.disposed || token !== this.previewToken || !this.previewStageEl) return;

			const player = new PlayerClass(experience, {
				role,
				context,
				container: this.previewStageEl,
			});
			this.previewPlayer = player;
			player.start();
			if (experience.kind === "LOADING") {
				this.applySimulatedProgress();
			}
		} catch (err) {
			console.warn("[ScreenPresetEditor] Live preview failed:", err); trackEngine("preview", "preview_failed");
		}
	}

	private applySimulatedProgress(): void {
		if (!this.previewPlayer || this.store.kind !== "LOADING") return;
		this.previewPlayer.setProgress({
			progress: this.previewIndeterminate ? null : this.previewProgress,
			stage: this.previewIndeterminate ? "Conectando al servidor..." : "Cargando objetos del mapa...",
		});
	}

	private stopLivePreview(): void {
		if (this.previewPlayer) {
			this.previewPlayer.dispose();
			this.previewPlayer = null;
		}
	}

	private async playFullscreenPreview(onEnded?: () => void): Promise<void> {
		this.stopFullscreenPreview();
		this.onFullscreenPreviewEnded = onEnded ?? null;
		const experience = this.store.experience;
		const context: ScreenContext = {
			mapName: this.options.previewContext?.mapName || "Arena VIPER",
			mode: this.options.previewContext?.mode || "play",
			roomId: this.options.previewContext?.roomId || "DEMO-1",
		};
		const role: ScreenPlaybackRole =
			experience.kind === "LOADING" ? "loading" : this.previewRole;

		try {
			const { ScreenExperiencePlayer: PlayerClass } = await loadScreenPlayerModule();
			if (this.disposed) return;

			const player = new PlayerClass(experience, {
				role,
				context,
				game: experience.kind === "TRANSITION" ? this.options.game : undefined,
			});
			this.fullscreenPlayer = player;

			// Floating close button above the fullscreen overlay
			const closeBtn = document.createElement("button");
			closeBtn.type = "button";
			closeBtn.textContent = "✕ Cerrar vista previa";
			closeBtn.style.cssText = `
				position:fixed;top:18px;right:18px;z-index:10060;
				padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.28);
				background:rgba(9,11,14,0.88);color:#fff;font-size:12px;font-weight:700;cursor:pointer;
			`;
			closeBtn.onclick = () => this.stopFullscreenPreview();
			document.body.appendChild(closeBtn);
			this.fullscreenCloseBtn = closeBtn;

			if (experience.kind === "LOADING") {
				player.start();
				const steps = [0.15, 0.42, 0.74, 1];
				const stages = ["Entorno del mapa", "Jerarquía", "Cargando objetos", "Mapa listo"];
				for (let i = 0; i < steps.length; i++) {
					if (this.fullscreenPlayer !== player) return;
					player.setProgress({ progress: steps[i], stage: stages[i] });
					await new Promise<void>((r) => setTimeout(r, 380));
				}
				if (this.fullscreenPlayer !== player) return;
				await player.finish({ autoDispose: true });
			} else {
				await player.play({ autoDispose: true });
			}
			if (this.fullscreenPlayer === player) {
				this.stopFullscreenPreview();
			}
		} catch (err) {
			console.warn("[ScreenPresetEditor] Fullscreen preview failed:", err);
			this.stopFullscreenPreview();
		}
	}

	private stopFullscreenPreview(): void {
		if (this.fullscreenPlayer) {
			this.fullscreenPlayer.dispose();
			this.fullscreenPlayer = null;
		}
		if (this.fullscreenCloseBtn) {
			this.fullscreenCloseBtn.remove();
			this.fullscreenCloseBtn = null;
		}
		const onEnded = this.onFullscreenPreviewEnded;
		this.onFullscreenPreviewEnded = null;
		onEnded?.();
	}

	// ─── Keyboard Shortcuts & Style Helpers ───────────────────────────────

	private attachKeyboardShortcuts(): void {
		if (typeof window === "undefined" || this.keyHandler) return;
		this.keyHandler = (e: KeyboardEvent) => {
			if (this.disposed) return;
			if (this.studioEditor && !this.fullscreenPlayer) return;
			if (e.key === "Tab" && this.overlayEl && !this.fullscreenPlayer) {
				const items = this.focusableInModal();
				if (items.length) {
					const first = items[0]!, last = items[items.length - 1]!;
					const current = document.activeElement as HTMLElement | null;
					const inside = Boolean(current && this.overlayEl.contains(current));
					if (!inside || (e.shiftKey && current === first) || (!e.shiftKey && current === last)) {
						e.preventDefault();
						(e.shiftKey ? last : first).focus();
					}
				}
				return;
			}
			if (e.key === "Escape") {
				if (this.fullscreenPlayer) {
					e.preventDefault();
					e.stopImmediatePropagation();
					this.stopFullscreenPreview();
					return;
				}
				if (this.overlayEl) {
					// Handled here: the game must not also open its pause menu.
					e.preventDefault();
					e.stopImmediatePropagation();
					this.close();
				}
				return;
			}
			const mod = e.ctrlKey || e.metaKey;
			if (!mod) return;
			const target = e.target as HTMLElement | null;
			const inInput = Boolean(
				target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable),
			);
			const key = e.key.toLowerCase();
			// Editor shortcuts never reach the map editor underneath (its own Ctrl+Z / Ctrl+S).
			if (this.overlayEl && (key === "s" || key === "z" || key === "y")) e.stopImmediatePropagation();
			if (key === "s") {
				e.preventDefault();
				if (!this.store.readOnly && this.activeView === "editor") {
					if (this.options.onSaveAndApply) void this.saveAndApply();
					else void this.store.save();
				}
			} else if (!inInput && key === "z" && !e.shiftKey) {
				e.preventDefault();
				if (this.store.undo()) this.renderEditorPanelOnly();
			} else if (!inInput && (key === "y" || (key === "z" && e.shiftKey))) {
				e.preventDefault();
				if (this.store.redo()) this.renderEditorPanelOnly();
			}
		};
		// Capture phase: the dialog sees its keys before the game's global keyboard handlers.
		window.addEventListener("keydown", this.keyHandler, true);
	}

	private navBtnCss(active: boolean): string {
		return `display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;cursor:pointer;font-size:11.5px;font-weight:700;border:1px solid ${active ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal};background:${active ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface2};color:${active ? StudioTokens.colors.accent : StudioTokens.colors.textPrimary};`;
	}

	private iconBtnCss(disabled: boolean): string {
		return `display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};cursor:${disabled ? "not-allowed" : "pointer"};opacity:${disabled ? "0.4" : "1"};`;
	}
}

/** Convenience helper to dynamically open ScreenPresetEditor as a modal overlay. */
export function openScreenPresetEditor(options: ScreenPresetEditorOptions = {}): ScreenPresetEditor {
	const editor = new ScreenPresetEditor(options);
	editor.open();
	return editor;
}
