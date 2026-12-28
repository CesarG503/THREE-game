import { clearDraft, draftConflict, draftDiffers, draftKey, readDraft, screenSignature, writeDraft, type StudioDraft, type StudioDraftScreen } from "./studio/StudioDraftStore";
import { getStoredAuth } from "../platform/auth";
import { labelUnnamedFields } from "./studio/studioFieldLabels";
import { StudioDock, type StudioWindowId } from "./studio/dock/StudioDock";
import { levelFor, STUDIO_LEVELS, type StudioLevelId } from "./studio/studioLevels";
import { openStudioWindowsMenu } from "./studio/dock/StudioWindowsMenu";
import { StudioWebMCP, type AgentActivity, type StudioAgentBridge } from "./studio/webmcp/StudioWebMCP";
import { agentModeLabel, askAgentApproval, openAgentPopover } from "./studio/webmcp/StudioAgentPanel";
import type {
	ExperienceModeProfile,
	DeathScreenConfig,
	DeathScreenElement,
	DeathScreenElementType,
	DeathScreenAnchor,
	DeathCause,
	DeathActionButtonType,
	DeathState,
	DeathScreenBackgroundConfig,
	DeathCubeEnvironmentConfig,
	DeathCubeLayer,
	DeathCubeLayout,
	DeathScreenBackgroundType,
	DeathScreenBgAnimationType,
	DeathScreenAnimationPreset,
	DeathScreenShapeType,
	DeathScreenAnimationType,
	DeathScreenEasing,
	DeathScreenKeyframe,
	DeathScreenCustomComponent,
	DeathScreenTemplateId,
} from "../types/experienceMode.types";
import {
	createDefaultDeathScreenElements,
	normalizeDeathScreenElements,
	normalizeDeathScreenBackground,
	evaluateDynamicTokens,
	sanitizeImageUrl,
	DEFAULT_DEATH_SCREEN_VIGNETTE,
	anchorTranslate,
} from "../types/experienceMode.types";
import { DeathAnimationService, resolveEasing } from "../managers/DeathAnimationService";
import { StudioTokens } from "./studio/StudioTokens";
import { renderStudioIcon, type StudioIconName } from "./studio/StudioIcons";
import { StudioBackgroundManager } from "./studio/StudioBackgroundManager";
import { createDeathCubeScene, CUBE_DEFAULTS, type DeathCubeScene } from "./studio/DeathCubeBackground";
import {
	MOTION_FONTS,
	MOTION_EFFECTS,
	MOTION_PROPERTIES,
	MOTION_EASE_NAMES,
	MOTION_LIMITS,
	MOTION_LAYER_TYPES,
	closestMotionFont,
	upgradeMotionComposition,
	motionGroups,
	trackLayerIds,
	buildMotionVector,
	validateMotionCss,
	validateMotionJson,
	resolveTrackStart,
	resolveBackgroundTrack,
	splitMotionTimeline,
	getMotionPhaseDuration,
	BACKGROUND_RANGES,
	MOTION_CAMERA_TARGET,
	MOTION_LIGHTING_TARGET,
	type MotionComposition,
	type MotionRuntimeContext,
	type MotionBackgroundProperty,
	type MotionLayer,
	type MotionShape,
	type MotionTrack,
	type SpatialMotionLayer,
	type MotionTrackPhase,
	type MotionEase,
	type MotionStagger,
	type MotionValue,
	type MotionLayerMask,
	type MotionLayerColorTag,
	MOTION_LAYER_COLOR_TAGS,
	compileLayerMaskCss,
	TEXT_LAYER_TYPES,
	MOTION_LAYER_METADATA_KEYS,
	MOTION_ANCHORS,
	MOTION_PARTICLE_LAYER_TYPES,
} from "./studio/ViperMotion";
import { applySpatialModel, MOTION_OVERLAY_LABELS } from "./studio/MotionModelInspector";
import { createVectorPrimitiveShape, analyzeMorphCompatibility, type VectorPrimitiveKind } from "./studio/CreativeVectorLab";
import { elementsDescribeMotionLayers } from "./screens/ScreenCards";
import { downloadBlob, motionExportFileName, renderMotionFramePng, renderMotionFrameSequenceZip, renderMotionVideoWebm } from "./studio/MotionFrameExport";
import { BUILTIN_CREATIVE_COMPONENTS, createCreativeComponentFromLayers, detachPrecompInstance, instantiateComponentInComposition, propagateComponentMasterUpdate, type CreativeComponentMaster } from "./studio/CreativeComponents";
import { createMotionRenderer, type MotionRenderer } from "./studio/MotionCompositionRenderer";
import { MotionAudioCues } from "./studio/MotionAudioCues";
import { createMotionAudioPanel } from "./studio/MotionAudioPanel";
import { createMotionParticlesPanel } from "./studio/MotionParticlesPanel";
import { getAssetFileBlob, listAssets, saveDeathPreset } from "../platform/api";
import { createSpatialCompositionScene, type SpatialCompositionScene } from "./studio/SpatialCompositionScene";
import { MOTION_OVERLAY_KINDS, MOTION_SPATIAL_MAX_DEPTH } from "../../../server/shared/viperMotionContract";
import { renderMotionCodePanel } from "./studio/MotionCodePanel";
import {
	animeEquivalent,
	animeEquivalentForLayer,
	buildLayerFragment,
	highlightJsonInto,
	isTrackForLayer,
	mergeLayerFragment,
} from "./studio/MotionFragment";
import { StudioGraphEditor, type BezierCurveTuple } from "./studio/StudioGraphEditor";
import { renderMotionValueGraph } from "./studio/MotionValueGraph";
import { createMotionLabel, renameMotionLabel, scaleMotionTracks, shiftMotionTracks } from "./studio/MotionTimelineEdits";
import { motionKeyframeTimes, insertMotionKeyframe, moveMotionKeyframe, deleteMotionKeyframe, shiftMotionKeyframesAcrossTracks, copyMotionKeyframe, pasteMotionKeyframe, resizeMotionTrack, setMotionKeyframe, setMotionNumericKeyframe, type CopiedMotionKeyframe } from "./studio/MotionKeyframeOps";
import { createDeathScreenTemplate, DEATH_SCREEN_TEMPLATES } from "./deathScreen/DeathScreenTemplates";
import { createDefaultCubeEnvironment } from "./deathScreen/DeathCubeEnvironment";
import { applyDeathAmbient, applyDeathOverlay, DEATH_AMBIENT_LABELS, DEATH_OVERLAY_LABELS } from "./deathScreen/DeathAmbientFx";
import { DeathExperienceStore } from "./deathEditor/DeathExperienceStore";
import { renderDeathBasicPanel } from "./deathEditor/BasicPanel";
import { DeathProPanel } from "./deathEditor/ProPanel";
import {
	createStudioCommands,
	describeStudioCommands,
	type StudioCommand,
	type StudioCommandHost,
} from "./studio/StudioCommands";
import { openStudioCommandPalette, type StudioCommandPaletteHandle } from "./studio/StudioCommandPalette";
import { buildStudioAIContext } from "./studio/StudioAIContext";

export const STUDIO_PALETTE_SHORTCUT = { key: "k", ctrl: true } as const;

const spatialModelClipCache = new Map<string, Promise<string[]>>();
async function readSpatialModelClipNames(assetId: string): Promise<string[]> {
	let cached = spatialModelClipCache.get(assetId);
	if (!cached) {
		cached = (async () => {
			const [{ GLTFLoader }, blob] = await Promise.all([import("three/addons/loaders/GLTFLoader.js"), getAssetFileBlob(assetId)]);
			const gltf = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), "");
			const names = gltf.animations.map(clip => clip.name).filter(Boolean);
			gltf.scene.traverse(node => {
				const mesh = node as import("three").Mesh;
				mesh.geometry?.dispose();
				for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
					for (const value of Object.values(material)) if (value && typeof value === "object" && "isTexture" in value && value.isTexture) (value as import("three").Texture).dispose();
					material.dispose();
				}
			});
			return names;
		})();
		spatialModelClipCache.set(assetId, cached);
		cached.catch(() => { if (spatialModelClipCache.get(assetId) === cached) spatialModelClipCache.delete(assetId); });
	}
	return cached;
}

export interface DeathScreenEditorOptions {
	mode: ExperienceModeProfile;
	onSync: () => void;
	onPersist?: () => Promise<{ version: number; hasPendingChanges?: boolean }>;
	initialSavedVersion?: number | null;
	initiallyModified?: boolean;
	onPreviewFullscreen?: (previewState: "respawn" | "last_life" | "game_over" | "spectator") => void;
	onTemplatePreview?: (mode: ExperienceModeProfile) => void;
	/** Plays the experience in the game world; call `done` when it ends so the studio comes back. */
	onTestExperience?: (mode: ExperienceModeProfile, done: () => void) => void;
	/** Returns to Personalizar keeping all in-memory edits. */
	onReturnToQuickEditor?: () => void;
	/** Runtime context for Viper Motion validation and UI adaptation (defaults to "death"). */
	context?: MotionRuntimeContext;
	/** Sample variables for live preview when editing non-death contexts. */
	sampleVariables?: Record<string, string>;
}

export type StudioWorkspaceMode = "design" | "animate" | "test";
export type StudioLeftTab = "home" | "experience" | "phases" | "quick_design" | "backgrounds" | "layers" | "animations" | "advanced";

const STUDIO_ELEMENT_TYPE_LABELS: Record<string, string> = {
	title: "Título", subtitle: "Subtítulo", text: "Texto", shape: "Forma", badge: "Insignia", action_button: "Botón",
	container: "Grupo", vector: "Gráfico vectorial", image: "Imagen", radial_timer: "Temporizador", placement: "Puesto",
	reward: "Recompensas", killer_card: "Tarjeta del rival", killfeed: "Registro de bajas", effect_overlay: "Efecto de pantalla",
	viper_cubes: "Cubos", voxel_cubes: "Cubos", number: "Número", divider: "Línea divisora",
};
/** Natural name for an element type; the internal id stays in titles and code. */
function studioElementTypeLabel(type: string | undefined): string {
	return (type && STUDIO_ELEMENT_TYPE_LABELS[type]) || "Elemento";
}
const STUDIO_EASE_DIRECTIONS: Record<string, string> = { in: "Acelera", out: "Frena", inOut: "Suave", outIn: "Frena y acelera" };
const STUDIO_EASE_FAMILIES: Record<string, string> = { Quad: "leve", Cubic: "media", Quart: "marcada", Quint: "fuerte", Sine: "seno", Expo: "exponencial", Circ: "circular", Back: "con retroceso", Elastic: "elástica", Bounce: "con rebote" };
/** «Frena · exponencial (outExpo)»: natural first, Anime.js name kept visible. */
function studioEaseLabel(name: string): string {
	if (name === "linear") return "Lineal (linear)";
	const m = /^(inOut|outIn|in|out)([A-Z][a-z]+)$/.exec(name);
	if (!m) return name;
	return `${STUDIO_EASE_DIRECTIONS[m[1]!] || m[1]} · ${STUDIO_EASE_FAMILIES[m[2]!] || m[2]} (${name})`;
}

export class DeathScreenEditor {
	/** Load, history, save and v3 sync for the death experience; both editor levels go through it. */
	public readonly store: DeathExperienceStore;
	private onSync: () => void;
	private onPersist?: () => Promise<{ version: number; hasPendingChanges?: boolean }>;
	private onPreviewFullscreen?: (previewState: "respawn" | "last_life" | "game_over" | "spectator") => void;
	private onTemplatePreview?: (mode: ExperienceModeProfile) => void;
	private onTestExperience?: (mode: ExperienceModeProfile, done: () => void) => void;
	private onReturnToQuickEditor?: () => void;
	private readonly motionContext: MotionRuntimeContext;
	private readonly sampleVariables?: Record<string, string>;
	private proPanel: DeathProPanel | null = null;

	// Containers
	public container: HTMLElement | null = null;
	private embeddedContainer: HTMLElement | null = null;
	public studioOverlayEl: HTMLElement | null = null;
	private canvasWrapper: HTMLElement | null = null;
	private canvasViewport: HTMLElement | null = null;
	public canvasEl: HTMLElement | null = null;
	private canvasBgLayer: HTMLElement | null = null;
	private guidesOverlayEl: HTMLElement | null = null;
	private gridOverlayEl: HTMLElement | null = null;
	private safeAreaEl: HTMLElement | null = null;
	private propertiesPanelEl: HTMLElement | null = null;
	private layersListEl: HTMLElement | null = null;
	private timelineDockEl: HTMLElement | null = null;
	private statusBarEl: HTMLElement | null = null;

	// Studio Workspace States
	public isStudioExpanded = false;
	public isAdvancedMode = false;
	private studioLevelRestored = false;
	public activeWorkspaceMode: StudioWorkspaceMode = "design";
	public activeLeftTab: StudioLeftTab = "home";
	private lastSimpleTab: Exclude<StudioLeftTab, "advanced"> = "home";
	private layerSearchQuery = "";
	private elementSearchQuery = "";
	private selectedTemplateId: DeathScreenTemplateId | null = null;
	private selectedCubeLayerId: string | null = null;

	// Multi-selection & Layers
	public selectedElementIds: Set<string> = new Set();
	private previewState: "respawn" | "last_life" | "game_over" | "spectator" = "respawn";
	private previewCause: DeathCause = "damage";
	private previewDevice: "desktop" | "ultrawide" | "tablet" | "mobile" | "mobile_land" = "desktop";

	// Snapping, Grid, Zoom & Pan
	private smartSnappingEnabled = true;
	private showGrid = false;
	private showSafeArea = true;
	private zoomLevel = 1.0;
	public activeCanvasTool: "select" | "hand" = "select";
	public canvasPanX = 0;
	public canvasPanY = 0;
	private isPanning = false;
	private panStartX = 0;
	private panStartY = 0;
	public canvasBackdropMode: "dark" | "checker" | "cyberpunk" | "hangar" = "dark";

	// Resizable & Collapsible Panels
	private static readonly LAYOUT_STORAGE_KEY = "viper_studio_layout_v1";
	public leftPanelWidth = 280;
	public rightPanelWidth = 340;
	public timelineHeight = 220;
	private manualTimelineHeight: number | null = null;
	public isLeftPanelCollapsed = false;
	public isRightPanelCollapsed = false;
	public isTimelineCollapsed = true;
	private preTestPanelState: { left: boolean; right: boolean; timeline: boolean } | null = null;
	private topBarMoreMenuEl: HTMLElement | null = null;
	private topBarMoreMenuOutsideHandler: ((event: MouseEvent) => void) | null = null;
	private topBarMoreMenuKeyHandler: ((event: KeyboardEvent) => void) | null = null;
	private topBarMoreBtnEl: HTMLButtonElement | null = null;
	private studioCommands: StudioCommand[] | null = null;
	private commandPaletteHandle: StudioCommandPaletteHandle | null = null;
	public emptyCanvasGuideDismissed = false;
	public expandedSectionKeys: Set<string> = new Set(["Ajustes Básicos", "Contenido", "adv_design"]);
	public inspectorScrollTop = 0;
	public contextualActionBarEl: HTMLElement | null = null;
	private v2ConfirmDialogEl: HTMLElement | null = null;
	private v2ConfirmDialogKeyHandler: ((ev: KeyboardEvent) => void) | null = null;
	private static readonly VIPER_MOTION_UPGRADE_COPY =
		"Activa animaciones avanzadas: tus cambios se conservan";

	// Marquee Selection & Context Menu
	private isMarqueeSelecting = false;
	private marqueeStartX = 0;
	private marqueeStartY = 0;
	private marqueeEl: HTMLElement | null = null;
	private contextMenuEl: HTMLElement | null = null;
	private clipboardElement: DeathScreenElement | null = null;


	// Dragging, Resizing & Rotating state
	private isDragging = false;
	private isResizing = false;
	private isRotating = false;
	private resizeHandle: string | null = null;
	private animationService = new DeathAnimationService();
	private dragStartX = 0;
	private dragStartY = 0;
	private elementStartPos = { x: 0, y: 0, width: 0, height: 0 };
	private multiDragStartPositions: Map<string, { x: number; y: number }> = new Map();
	private rotationCenter = { x: 0, y: 0 };
	private elementStartRotation = 0;

	// Timeline & Keyframe State
	public isPlayingSequence = false;
	public timelineCurrentTime = 0; // ms
	public timelineTotalDuration = 3000; // ms
	private timelineTimerId: number | null = null;
	private canvasCubeScene: DeathCubeScene | null = null;
	private canvasSpatialScene: SpatialCompositionScene | null = null;
	private canvasSpatialSignature = "";
	private spatialCanvasTool: "move" | "rotate" | "scale" = "move";
	private spatialCanvasControlsEl: HTMLElement | null = null;
	private canvasMotionParamProps: string[] = [];
	public playbackSpeed: 0.5 | 1 | 2 = 1;
	public isLooping = false;
	/** Off by default: dragging an element should not silently create keyframes. */
	public autoKeyEnabled = false;
	public timelineSnapEnabled = false;
	private timelineZoom = 1;
	private timelinePanMs = 0;
	public timelineViewMode: "dopesheet" | "graph" = "dopesheet";
	public graphEditor: StudioGraphEditor | null = null;
	private v2GraphHistoryRecorded = false;
	public activeCurve: BezierCurveTuple = [0.34, 1.56, 0.64, 1];
	public expandedTracks: Set<string> = new Set();
	public selectedKeyframeInfo: { elemId: string; keyframeIdx: number } | null = null;
	public selectedMotionTrackIndex: number | null = null;
	private selectedMotionTrackIndices = new Set<number>();
	private selectedV2Keyframe: { trackIndex: number; property: string; index: number } | null = null;
	private selectedV2KeyframeIndices = new Set<number>();
	private selectedV2Keyframes = new Map<string, { trackIndex: number; property: string; index: number }>();
	private copiedV2Keyframe: CopiedMotionKeyframe | null = null;
	private selectedVectorShapeId: string | null = null;
	private hiddenPreviewHostEl: HTMLElement | null = null;
	private hiddenPreviewRenderer: MotionRenderer | null = null;
	private hiddenPreviewTimer: ReturnType<typeof setTimeout> | null = null;
	private hiddenPreviewPhases: Record<MotionTrackPhase, { start: number; end: number }> = {
		enter: { start: 0, end: 0 },
		ambient: { start: 0, end: 0 },
		exit: { start: 0, end: 0 },
	};
	private hiddenPreviewDuration = 3000;
	private hiddenPreviewKey = "";
	private isCanvasAnimationView = false;
	private canvasPreviewContainerEl: HTMLElement | null = null;
	private canvasPreviewBadgeEl: HTMLElement | null = null;
	private canvasDragBadgeText: string | null = null;
	private canvasPreviewRenderer: MotionRenderer | null = null;
	private canvasPreviewKey = "";
	private spatialPreviewDialog: HTMLDialogElement | null = null;
	private spatialPreviewRenderer: MotionRenderer | null = null;
	private spatialPreviewUpdateConfig: ((config: SpatialMotionLayer) => void) | null = null;
	private addAnimationMenuEl: HTMLElement | null = null;
	private addAnimationMenuOutsideHandler: ((event: MouseEvent) => void) | null = null;
	private addAnimationMenuKeyHandler: ((event: KeyboardEvent) => void) | null = null;
	private addAnimationMenuAnchorEl: HTMLElement | null = null;
	private addAnimationPreviewTimer: ReturnType<typeof setTimeout> | null = null;
	private addAnimationPreviewActive = false;
	private addAnimationMenuRestorePreview: (() => void) | null = null;
	private repeatLayerPopoverEl: HTMLElement | null = null;
	private repeatLayerPopoverOutsideHandler: ((event: MouseEvent) => void) | null = null;
	private repeatLayerPopoverKeyHandler: ((event: KeyboardEvent) => void) | null = null;
	private repeatLayerPopoverAnchorEl: HTMLElement | null = null;
	/** Window system of the advanced Studio (null in the simple mode and in the embedded editor). */
	public studioDock: StudioDock | null = null;
	private codeWindowEl: HTMLElement | null = null;
	private canvasPreviewStageEl: HTMLElement | null = null;
	private closeWindowsMenu: (() => void) | null = null;
	/** Agent tools (WebMCP). Published only while the Studio is open and the person allowed it. */
	public webmcp: StudioWebMCP | null = null;
	private agentActivity: AgentActivity[] = [];
	private agentButtonEl: HTMLElement | null = null;
	private closeAgentPopover: (() => void) | null = null;
	private validationWindowEl: HTMLElement | null = null;
	/** Unapplied code per layer, kept when the code window follows another selection. */
	private layerCodeDrafts = new Map<string, string>();
	private layerCodePanelState: {
		layerId: string;
		initialText: string;
		trackRelIndex: number | null;
		activeTab: "json" | "anime";
		sessionHistoryRecorded: boolean;
		debounceTimer: ReturnType<typeof setTimeout> | null;
		rootEl: HTMLElement;
		titleEl: HTMLElement;
		textarea: HTMLTextAreaElement;
		highlightPre: HTMLPreElement;
		animePre: HTMLPreElement;
		jsonWrap: HTMLElement;
		animeWrap: HTMLElement;
		statusEl: HTMLElement;
		jsonTabBtn: HTMLButtonElement;
		animeTabBtn: HTMLButtonElement;
		formatBtn: HTMLButtonElement;
		restoreBtn: HTMLButtonElement;
		keyHandler: (event: KeyboardEvent) => void;
	} | null = null;
	private isApplyingFromCodePanel = false;
	private statusMessage: string | null = null;
	private statusMessageTimer: ReturnType<typeof setTimeout> | null = null;
	private studioCreatedGroupIds: Set<string> = new Set();

	// Custom Components Library
	public customComponents: DeathScreenCustomComponent[] = [];

	// Background Manager Premium
	public backgroundManager: StudioBackgroundManager;
	private guideLinesContainer: HTMLElement | null = null;
	private inlineEditorEl: HTMLElement | null = null;
	private keyboardShortcutsHandler: ((event: KeyboardEvent) => void) | null = null;
	private resizeHandler: (() => void) | null = null;
	private spacePressed = false;
	private spaceKeyUpHandler: ((event: KeyboardEvent) => void) | null = null;
	private canvasPanMoveHandler: ((event: MouseEvent) => void) | null = null;
	private canvasPanUpHandler: (() => void) | null = null;
	private contextMenuOutsideHandler: ((event: MouseEvent) => void) | null = null;

	constructor(options: DeathScreenEditorOptions) {
		this.motionContext = options.context ?? "death";
		this.sampleVariables = options.sampleVariables ? { ...options.sampleVariables } : undefined;
		this.onPersist = options.onPersist;
		this.store = new DeathExperienceStore(options.mode, {
			savedVersion: options.initialSavedVersion ?? null,
			modified: options.initiallyModified === true,
			persist: options.onPersist,
			onChange: () => options.onSync(),
		});
		this.store.subscribe(() => this.updateSaveIndicator());
		this.store.subscribe(() => this.onStoreChangedForDraft());
		this.draftBase = { modeId: options.mode.id, signature: screenSignature(this.draftScreen()), version: options.initialSavedVersion ?? null };
		if (typeof window !== "undefined") {
			this.draftFlushHandler = () => this.flushDraft();
			window.addEventListener("pagehide", this.draftFlushHandler);
		}
		// Studio code edits the screen in place and then calls onSync.
		this.onSync = () => {
			const composition = this.screen.motion as MotionComposition | undefined;
			if (composition?.layers) {
				const isV2 = composition.schemaVersion === 2;
				const supportedStyle = new Set([
					"fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform",
					"letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth",
					"borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation",
					"scaleX", "scaleY", "gradient", "filter", "clipPath",
					...(isV2 ? ["fontStyle", "perspective", "mixBlendMode", "zIndex"] : []),
				]);
				const prevById = new Map<string, MotionLayer>(composition.layers.map((layer) => [layer.id, layer]));
				const preservedKeys = MOTION_LAYER_METADATA_KEYS;
				const validV2Actions = new Set(["respawn", "spectate", "restart", "lobby"]);
				const allElements = this.screen.elements || [];
				const studioGroupFrameIds = isV2 ? this.getStudioGroupFrameIds(allElements) : null;
				const sourceElements = isV2
					? allElements.filter((element) =>
						!(element.type === "container" && studioGroupFrameIds!.has(element.id))
						&& this.isElementTypeAllowedInMotion(element.type),
					)
					: allElements;
				composition.layers = sourceElements.map((element) => {
					const styleEntries = Object.entries(element.style || {}).filter(([key, rawValue]) =>
						supportedStyle.has(key) && (!isV2 || typeof rawValue === "string" || typeof rawValue === "number"),
					);
					const layerStyle: Record<string, string | number> = {};
					for (const [key, rawValue] of styleEntries) {
						if (isV2 && key === "fontFamily" && typeof rawValue === "string") {
							if (Object.prototype.hasOwnProperty.call(MOTION_FONTS, rawValue) || /^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(rawValue)) {
								layerStyle[key] = rawValue;
							} else {
								layerStyle[key] = closestMotionFont(rawValue);
							}
						} else {
							layerStyle[key] = rawValue as string | number;
						}
					}
					const nextLayer: MotionLayer = {
						id: element.id,
						type: element.type,
						content: element.content,
						x: element.x,
						y: element.y,
						width: element.width,
						height: element.height,
						style: layerStyle,
					};
					if (!isV2) {
						nextLayer.action = element.action;
					} else if (element.action && validV2Actions.has(element.action)) {
						nextLayer.action = element.action;
					}
					if (isV2) {
						const prev = prevById.get(element.id);
						if (prev) {
							for (const key of preservedKeys) {
								if (prev[key] !== undefined) {
									(nextLayer as unknown as Record<string, unknown>)[key] = structuredClone(prev[key]);
								}
							}
						}
						if (element.groupId) {
							const hasCompositionGroup = Boolean(nextLayer.group && !this.studioCreatedGroupIds.has(nextLayer.group));
							if (!hasCompositionGroup) {
								const normalizedGroup = this.normalizeStudioGroupId(element.groupId);
								this.studioCreatedGroupIds.add(normalizedGroup);
								nextLayer.group = normalizedGroup;
							}
						} else if (nextLayer.group && this.studioCreatedGroupIds.has(nextLayer.group)) {
							delete nextLayer.group;
						}
					}
					return nextLayer;
				});
				if (!isV2) {
					const previous = composition.timeline;
					// Imported v1 compositions can own tracks without mirroring them in element.keyframes.
					// Only rebuild targets whose keyframes are explicitly edited in the visual editor.
					const keyedTargets = new Set((this.screen.elements || [])
						.filter((element) => Array.isArray(element.keyframes))
						.map((element) => element.id));
					const tracks: MotionComposition["timeline"] = previous.filter((track) => !keyedTargets.has(track.target));
					for (const element of this.screen.elements || []) {
						if (!keyedTargets.has(element.id)) continue;
						const frames = [...(element.keyframes || [])].sort((a, b) => a.time - b.time);
						for (let index = 1; index < frames.length; index++) {
							const start = frames[index - 1] as unknown as Record<string, unknown>;
							const end = frames[index] as unknown as Record<string, unknown>;
							const properties: MotionComposition["timeline"][number]["properties"] = {};
							for (const key of ["opacity", "translateX", "translateY", "scale", "rotate", "color", "backgroundColor"]) {
								if (start[key] !== undefined && end[key] !== undefined) properties[key] = [start[key], end[key]] as [number | string, number | string];
							}
							if (!Object.keys(properties).length) continue;
							const at = Number(start.time);
							const duration = Number(end.time) - at;
							const prior = previous.find((track) => track.target === element.id && track.at === at && track.duration === duration)
								|| previous.filter((track) => track.target === element.id)[index - 1];
							tracks.push({ target: element.id, at, duration, properties, ease: prior?.ease || "linear" });
						}
					}
					composition.timeline = tracks;
					composition.durationMs = Math.max(composition.durationMs, ...tracks.map((track) => resolveTrackStart(track, composition.labels) + track.duration));
				} else {
					this.scheduleHiddenMotionPreviewRebuild();
				}
				const jsonField = this.propertiesPanelEl?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Motion JSON"]');
				if (jsonField && document.activeElement !== jsonField) jsonField.value = JSON.stringify(composition, null, 2);
			}
			this.store.touch();
		};
		this.onPreviewFullscreen = options.onPreviewFullscreen;
		this.onTemplatePreview = options.onTemplatePreview;
		this.onTestExperience = options.onTestExperience;
		this.onReturnToQuickEditor = options.onReturnToQuickEditor;

		this.backgroundManager = new StudioBackgroundManager((bg) => {
			this.recordHistory();
			this.mode.deathScreen.background = bg;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
			this.updatePropertiesPanel();
		});

		this.graphEditor = new StudioGraphEditor({
			curve: this.activeCurve,
			onChange: (newCurve) => {
				this.activeCurve = newCurve;
				const v2 = this.getV2Motion();
				const selectedTrack = this.selectedMotionTrackIndex;
				if (v2 && selectedTrack !== null && v2.timeline[selectedTrack]) {
					const selected = this.selectedV2Keyframe;
					const useSegment = selected?.trackIndex === selectedTrack && selected.index > 0 && Boolean(motionKeyframeTimes(v2.timeline[selectedTrack]!, selected.property));
					const setCurve = (track: MotionTrack) => {
						const bezier: MotionEase = { name: "cubicBezier", points: [...newCurve] };
						if (useSegment && selected) {
							const times = motionKeyframeTimes(track, selected.property)!;
							(track.keyframeTimes ||= {})[selected.property] = times;
							const count = times.length - 1;
						const eases = (track.segmentEases ||= {})[selected.property] ||= Array.from({ length: count }, () => null);
							eases[selected.index - 1] = bezier;
						} else track.ease = bezier;
					};
					const candidate = structuredClone(v2);
					setCurve(candidate.timeline[selectedTrack]!);
					const checked = validateMotionJson(candidate, { context: this.motionContext });
					if (!checked.composition) return;
					if (!this.v2GraphHistoryRecorded) { this.recordHistory(); this.v2GraphHistoryRecorded = true; }
					setCurve(v2.timeline[selectedTrack]!);
					this.hasUnsavedChanges = true;
					this.onSync();
					this.scheduleHiddenMotionPreviewRebuild();
					this.syncLayerCodePanelFromComposition();
					return;
				}
				if (this.selectedKeyframeInfo) {
					const elem = this.screen.elements?.find((e) => e.id === this.selectedKeyframeInfo?.elemId);
					if (elem && elem.keyframes && elem.keyframes[this.selectedKeyframeInfo.keyframeIdx]) {
						elem.keyframes[this.selectedKeyframeInfo.keyframeIdx].bezierCurve = [...newCurve];
						elem.keyframes[this.selectedKeyframeInfo.keyframeIdx].easing = "cubicBezier";
						this.hasUnsavedChanges = true;
						this.onSync();
					}
				}
			},
			onCommit: () => { this.v2GraphHistoryRecorded = false; },
		});

		this.ensureConfig();
		this.initResponsiveDefaultWidths();
		this.loadLayoutPreferences();
		this.loadCustomComponents();
		this.bindKeyboardShortcuts();
	}

	private initResponsiveDefaultWidths(): void {
		if (typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 1440) {
			this.leftPanelWidth = 280;
			this.rightPanelWidth = 290;
		}
	}

	private loadLayoutPreferences(): void {
		try {
			if (typeof localStorage === "undefined") return;
			const raw = localStorage.getItem(DeathScreenEditor.LAYOUT_STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as {
				leftPanelWidth?: unknown;
				rightPanelWidth?: unknown;
				manualTimelineHeight?: unknown;
				isLeftPanelCollapsed?: unknown;
				isRightPanelCollapsed?: unknown;
			} | null;
			if (!parsed || typeof parsed !== "object") return;
			if (typeof parsed.leftPanelWidth === "number" && Number.isFinite(parsed.leftPanelWidth)) {
				this.leftPanelWidth = Math.max(180, Math.min(480, Math.round(parsed.leftPanelWidth)));
			}
			if (typeof parsed.rightPanelWidth === "number" && Number.isFinite(parsed.rightPanelWidth)) {
				this.rightPanelWidth = Math.max(240, Math.min(520, Math.round(parsed.rightPanelWidth)));
			}
			if (typeof parsed.manualTimelineHeight === "number" && Number.isFinite(parsed.manualTimelineHeight)) {
				const clamped = Math.max(100, Math.min(550, Math.round(parsed.manualTimelineHeight)));
				this.manualTimelineHeight = clamped;
				this.timelineHeight = clamped;
			} else if (parsed.manualTimelineHeight === null) {
				this.manualTimelineHeight = null;
			}
			if (typeof parsed.isLeftPanelCollapsed === "boolean") {
				this.isLeftPanelCollapsed = parsed.isLeftPanelCollapsed;
			}
			if (typeof parsed.isRightPanelCollapsed === "boolean") {
				this.isRightPanelCollapsed = parsed.isRightPanelCollapsed;
			}
		} catch {
			/* ignore storage errors */
		}
	}

	private saveLayoutPreferences(): void {
		try {
			if (typeof localStorage === "undefined") return;
			const payload = {
				leftPanelWidth: Math.max(180, Math.min(480, Math.round(this.leftPanelWidth))),
				rightPanelWidth: Math.max(240, Math.min(520, Math.round(this.rightPanelWidth))),
				manualTimelineHeight: this.manualTimelineHeight !== null
					? Math.max(100, Math.min(550, Math.round(this.manualTimelineHeight)))
					: null,
				isLeftPanelCollapsed: this.isLeftPanelCollapsed,
				isRightPanelCollapsed: this.isRightPanelCollapsed,
			};
			localStorage.setItem(DeathScreenEditor.LAYOUT_STORAGE_KEY, JSON.stringify(payload));
		} catch {
			/* ignore storage errors */
		}
	}

	private getTimelineRowCount(): number {
		const motion = this.screen.motion as MotionComposition | undefined;
		const bgCount = motion?.backgroundTimeline?.length ?? 0;
		const elemCount = this.screen.elements?.length ?? 0;
		const trackCount = motion?.timeline?.length ?? 0;
		return elemCount + bgCount + trackCount;
	}

	private computeProportionalTimelineHeight(): number {
		if (this.manualTimelineHeight !== null) {
			return Math.max(100, Math.min(550, this.manualTimelineHeight));
		}
		const rows = this.getTimelineRowCount();
		// Toolbar (~36 px) + ruler (~24 px) + one 28 px row per layer, background and track.
		const raw = 64 + rows * 28 + 8;
		if (this.activeWorkspaceMode === "animate") {
			const winH = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 768;
			const maxH = Math.max(160, Math.floor(winH * 0.4));
			return Math.max(160, Math.min(maxH, raw));
		}
		return Math.min(200, Math.max(96, raw));
	}

	private closeTopBarMoreMenu(): void {
		if (this.topBarMoreMenuOutsideHandler && typeof document !== "undefined") {
			document.removeEventListener("mousedown", this.topBarMoreMenuOutsideHandler);
			this.topBarMoreMenuOutsideHandler = null;
		}
		if (this.topBarMoreMenuKeyHandler && typeof window !== "undefined") {
			window.removeEventListener("keydown", this.topBarMoreMenuKeyHandler);
			this.topBarMoreMenuKeyHandler = null;
		}
		this.topBarMoreMenuEl?.remove();
		this.topBarMoreMenuEl = null;
		if (this.topBarMoreBtnEl) {
			this.topBarMoreBtnEl.setAttribute("aria-expanded", "false");
		}
	}

	public get mode(): ExperienceModeProfile {
		return this.store.mode;
	}

	private get hasUnsavedChanges(): boolean {
		return this.store.dirty;
	}

	private set hasUnsavedChanges(value: boolean) {
		this.store.dirty = value;
	}

	private get isSaving(): boolean {
		return this.store.isSaving;
	}

	private get saveState() {
		return this.store.saveState;
	}

	private get saveError(): string {
		return this.store.saveError;
	}

	private get savedVersion(): number | null {
		return this.store.savedVersion;
	}

	public setMode(mode: ExperienceModeProfile) {
		if (this.mode.id !== mode.id) {
			this.selectedElementIds.clear();
			this.selectedMotionTrackIndex = null;
			this.studioCreatedGroupIds.clear();
		}
		this.store.setMode(mode);
		this.stopTimelineSequence();
		this.exitCanvasAnimationView();
		this.disposeHiddenMotionPreview();
		if (this.container) {
			this.render(this.container);
		}
	}

	public getScreenConfig(): DeathScreenConfig {
		return this.mode.deathScreen;
	}

	private get screen(): DeathScreenConfig {
		return this.mode.deathScreen;
	}

	public get selectedElementId(): string | null {
		if (this.selectedElementIds.size === 0) return null;
		return Array.from(this.selectedElementIds)[0];
	}

	public set selectedElementId(id: string | null) {
		this.selectedElementIds.clear();
		if (id) this.selectedElementIds.add(id);
	}

	public getWorkspaceMode(): StudioWorkspaceMode {
		return this.activeWorkspaceMode;
	}

	public isExpanded(): boolean {
		return this.isStudioExpanded;
	}

	public setLeftTab(tab: StudioLeftTab) {
		if (tab === "advanced") {
			this.setAdvancedMode(true);
			return;
		}
		this.activeLeftTab = tab;
		if (!this.isAdvancedMode) this.lastSimpleTab = tab;
		this.updateLayersList();
		this.updateActivityNavigation();
	}

	public switchLeftTab(tab: StudioLeftTab | string) {
		if (tab === "elements") tab = "quick_design";
		if (tab === "assets") tab = "backgrounds";
		this.setLeftTab(tab as StudioLeftTab);
	}

	public setWorkspaceMode(mode: StudioWorkspaceMode) {
		if (mode !== "design" && !this.isAdvancedMode) {
			this.lastSimpleTab = this.activeLeftTab === "advanced" ? "home" : this.activeLeftTab;
			this.isAdvancedMode = true;
			this.activeLeftTab = "advanced";
		}
		const prevMode = this.activeWorkspaceMode;
		this.activeWorkspaceMode = mode;
		if (mode === "test") {
			if (prevMode !== "test") {
				this.preTestPanelState = {
					left: this.isLeftPanelCollapsed,
					right: this.isRightPanelCollapsed,
					timeline: this.isTimelineCollapsed,
				};
			}
			this.isLeftPanelCollapsed = true;
			this.isRightPanelCollapsed = true;
			this.isTimelineCollapsed = true;
		} else {
			if (this.preTestPanelState) {
				this.isLeftPanelCollapsed = this.preTestPanelState.left;
				this.isRightPanelCollapsed = this.preTestPanelState.right;
				this.preTestPanelState = null;
			}
			if (mode === "animate") {
				this.isTimelineCollapsed = false;
				this.timelineHeight = this.computeProportionalTimelineHeight();
			} else if (mode === "design") {
				this.isTimelineCollapsed = !this.isAdvancedMode;
				this.timelineHeight = this.computeProportionalTimelineHeight();
			}
		}
		if (mode !== "animate" && (this.isCanvasAnimationView || this.canvasPreviewRenderer || (this.getV2Motion() && this.isPlayingSequence))) {
			this.isPlayingSequence = false;
			if (this.timelineTimerId) {
				clearInterval(this.timelineTimerId);
				this.timelineTimerId = null;
			}
			this.timelineCurrentTime = 0;
			this.exitCanvasAnimationView();
		}
		if (this.studioDock && this.useDockLayout()) {
			// With windows, «Probar» maximizes the canvas and leaving it restores the arrangement.
			const dock = this.studioDock;
			if (mode === "test" && !dock.api.hasMaximizedGroup() && dock.isOpen("canvas")) dock.toggleMaximize("canvas");
			else if (mode !== "test" && prevMode === "test" && dock.api.hasMaximizedGroup()) dock.api.exitMaximizedGroup();
			if (mode === "animate" && !dock.isOpen("timeline")) dock.open("timeline");
		}
		if (this.container) {
			this.render(this.container);
		}
	}

	public setAdvancedMode(enabled: boolean) {
		if (this.isAdvancedMode === enabled) {
			if (enabled && this.activeLeftTab !== "advanced") {
				this.activeLeftTab = "advanced";
				this.updateLayersList();
				this.updateActivityNavigation();
			}
			return;
		}
		this.isAdvancedMode = enabled;
		// Leaving the advanced Studio is the Rápido level; entering it keeps whichever deeper level was chosen.
		if (!enabled) { try { localStorage.setItem("viper.studio.level", "rapido"); } catch { /* Storage may be unavailable. */ } }
		if (this.preTestPanelState) {
			this.isLeftPanelCollapsed = this.preTestPanelState.left;
			this.isRightPanelCollapsed = this.preTestPanelState.right;
			this.preTestPanelState = null;
		}
		if (enabled) {
			if (this.activeLeftTab !== "advanced") this.lastSimpleTab = this.activeLeftTab;
			this.activeLeftTab = "advanced";
			this.activeWorkspaceMode = "design";
			this.isTimelineCollapsed = false;
			this.timelineHeight = this.computeProportionalTimelineHeight();
		} else {
			this.activeLeftTab = this.lastSimpleTab;
			this.activeWorkspaceMode = "design";
			this.isTimelineCollapsed = true;
			this.stopTimelineSequence();
		}
		if (this.container) this.render(this.container);
	}

	/** Alias of setLeftTab kept for existing callers. */
	public setActiveLeftTab(tab: StudioLeftTab) {
		this.setLeftTab(tab);
	}

	public zoomToSelection() {
		const sel = this.getSelectedElements();
		if (sel.length === 0) {
			this.zoomLevel = 1.0;
			this.canvasPanX = 0;
			this.canvasPanY = 0;
			this.recalculateCanvasFit();
			return;
		}
		const motion = this.getV2Motion();
		const spatialCenters = this.canvasSpatialScene && sel.every(element => motion?.layers.some(layer => layer.id === element.id && layer.spatial))
			? sel.map(element => this.canvasSpatialScene!.projectLayerCenter(element.id)) : [];
		if (spatialCenters.length === sel.length && spatialCenters.every(Boolean)) {
			const centerX = spatialCenters.reduce((sum, point) => sum + point!.x, 0) / spatialCenters.length;
			const centerY = spatialCenters.reduce((sum, point) => sum + point!.y, 0) / spatialCenters.length;
			this.zoomLevel = 1.4;
			this.canvasPanX = (50 - centerX) * 4;
			this.canvasPanY = (50 - centerY) * 4;
			this.recalculateCanvasFit();
			return;
		}

		let minX = 100, minY = 100, maxX = 0, maxY = 0;
		sel.forEach((e) => {
			minX = Math.min(minX, e.x);
			minY = Math.min(minY, e.y);
			maxX = Math.max(maxX, e.x + (e.width || 20));
			maxY = Math.max(maxY, e.y + (e.height || 10));
		});

		const centerX = (minX + maxX) / 2;
		const centerY = (minY + maxY) / 2;
		this.zoomLevel = 1.4;
		this.canvasPanX = (50 - centerX) * 4;
		this.canvasPanY = (50 - centerY) * 4;
		this.recalculateCanvasFit();
	}

	public selectElement(id: string | null, multi = false) {
		if (!id) {
			this.selectedElementIds.clear();
			this.selectedMotionTrackIndex = null;
		} else {
			if (!multi) {
				this.selectedElementIds.clear();
				this.selectedElementIds.add(id);
			} else {
				if (this.selectedElementIds.has(id)) {
					this.selectedElementIds.delete(id);
				} else {
					this.selectedElementIds.add(id);
				}
			}
			const v2 = this.getV2Motion();
			const selectedTrack = v2 && this.selectedMotionTrackIndex !== null ? v2.timeline[this.selectedMotionTrackIndex] : null;
			if (!selectedTrack || multi || selectedTrack.target !== id) {
				this.selectedMotionTrackIndex = null;
			}
		}
		this.updateLayersList();
		this.updateCanvas();
		this.updatePropertiesPanel();
		this.updateTimelineDock();
		this.updateStatusBar();
		this.syncCodeWindowToSelection();
	}

	public getSelectedElements(): DeathScreenElement[] {
		if (!this.screen.elements) return [];
		return this.screen.elements.filter((e) => this.selectedElementIds.has(e.id));
	}

	private ensureConfig() {
		this.store.ensure();
		// A composition authored outside the Studio (JSON, templates) can sit next to stale default elements:
		// show and edit what the game really plays.
		this.reconcileElementsWithMotion();
		this.timelineTotalDuration = Math.max(100, (this.mode.deathScreen.motion as MotionComposition | undefined)?.durationMs || 3000);
	}

	// --- CUSTOM COMPONENTS SYSTEM ---
	public loadCustomComponents(): DeathScreenCustomComponent[] {
		try {
			if (typeof localStorage !== "undefined") {
				const saved = localStorage.getItem("viper_death_custom_components");
				if (saved) {
					this.customComponents = JSON.parse(saved);
				}
			}
		} catch (e) {
			console.warn("Could not load custom components:", e);
		}
		if (!Array.isArray(this.customComponents) || this.customComponents.length === 0) {
			this.customComponents = this.getDefaultCustomComponents();
		}
		return this.customComponents;
	}

	public getCustomComponents(): DeathScreenCustomComponent[] {
		return this.customComponents;
	}

	private saveCustomComponentsToStorage() {
		try {
			if (typeof localStorage !== "undefined") {
				localStorage.setItem("viper_death_custom_components", JSON.stringify(this.customComponents));
			}
		} catch (e) {
			console.warn("Could not save custom components to storage:", e);
		}
	}

	private getDefaultCustomComponents(): DeathScreenCustomComponent[] {
		return [
			{
				id: "comp_killer_card",
				name: "Ficha Asesino VIPER",
				category: "Gameplay",
				icon: "crosshair",
				description: "Tarjeta con avatar, nombre de asesino, clan y arma",
				elements: [
					{
						id: "comp_k_card",
						name: "Contenedor Asesino",
						type: "container",
						x: 50,
						y: 60,
						width: 44,
						height: 14,
						style: {
							backgroundColor: "rgba(10, 14, 22, 0.85)",
							borderColor: "#00d2ff88",
							borderWidth: 1,
							borderRadius: 6,
							backdropBlur: 8,
							boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
						},
					},
					{
						id: "comp_k_name",
						name: "Nombre Asesino",
						type: "title",
						x: 50,
						y: 57,
						width: 40,
						height: 6,
						text: "ELIMINADO POR: {killer_name}",
						style: {
							color: "#ffffff",
							fontSize: 16,
							fontWeight: "bold",
							textAlign: "center",
						},
					},
					{
						id: "comp_k_meta",
						name: "Meta Asesino",
						type: "badge",
						x: 50,
						y: 63,
						width: 36,
						height: 4,
						text: "CLAN: [{killer_clan}]  |  ARMA: {killer_weapon}",
						style: {
							color: "#00d2ff",
							backgroundColor: "rgba(0, 210, 255, 0.12)",
							borderColor: "#00d2ff55",
							borderWidth: 1,
							borderRadius: 4,
							fontSize: 11,
							textAlign: "center",
						},
					},
				],
			},
			{
				id: "comp_headshot_badge",
				name: "Insignia Headshot Pro",
				category: "Insignias",
				icon: "crosshair",
				description: "Insignia circular dorada con aviso de impacto crítico",
				elements: [
					{
						id: "comp_hs_badge",
						name: "Insignia Crítico",
						type: "badge",
						x: 50,
						y: 35,
						width: 24,
						height: 5,
						text: "IMPACTO CRÍTICO EN CABEZA",
						style: {
							backgroundColor: "rgba(255, 184, 48, 0.15)",
							borderColor: "#ffb830",
							borderWidth: 1,
							borderRadius: 9999,
							color: "#ffb830",
							fontSize: 11,
							fontWeight: "bold",
							textAlign: "center",
							boxShadow: "0 0 12px rgba(255, 184, 48, 0.3)",
						},
					},
				],
			},
			{
				id: "comp_squad_banner",
				name: "Banner Reaparición Squad",
				category: "HUD",
				icon: "shield",
				description: "Aviso de cuenta regresiva con barra de refuerzos",
				elements: [
					{
						id: "comp_sq_bg",
						name: "Fondo Banner Squad",
						type: "panel",
						x: 50,
						y: 78,
						width: 38,
						height: 10,
						style: {
							backgroundColor: "rgba(16, 20, 28, 0.9)",
							borderColor: "#00d2ff44",
							borderWidth: 1,
							borderRadius: 4,
						},
					},
					{
						id: "comp_sq_bar",
						name: "Barra Squad",
						type: "progress_bar",
						x: 50,
						y: 81,
						width: 32,
						height: 3,
						style: {
							color: "#00d2ff",
							backgroundColor: "rgba(0, 210, 255, 0.15)",
							borderColor: "#00d2ff88",
							borderRadius: 3,
						},
					},
				],
			},
		];
	}

	public createCustomComponentFromSelection(name?: string) {
		const sel = this.getSelectedElements();
		if (sel.length === 0) {
			alert("Selecciona al menos un elemento para crear un componente reutilizable.");
			return;
		}

		const compName = name || prompt("Nombre del componente:", "Nuevo Componente");
		if (!compName) return;

		const minX = Math.min(...sel.map((e) => e.x));
		const minY = Math.min(...sel.map((e) => e.y));

		const clonedElements: DeathScreenElement[] = JSON.parse(JSON.stringify(sel)).map((e: DeathScreenElement) => {
			return {
				...e,
				id: `comp_sub_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
				x: e.x - minX + 50,
				y: e.y - minY + 50,
			};
		});

		const newComp: DeathScreenCustomComponent = {
			id: `comp_${Date.now()}`,
			name: compName,
			category: "Personalizados",
			icon: "component",
			description: `Componente compuesto por ${sel.length} elemento(s)`,
			elements: clonedElements,
		};

		this.customComponents.push(newComp);
		this.saveCustomComponentsToStorage();
		this.setActiveLeftTab("advanced");
	}

	/** Turns the selected Motion layers into a component (precomp master) and replaces them with one instance. */
	private createMotionComponentFromSelection(): void {
		const motion = this.getV2Motion();
		if (!motion) { this.setStatusMessage("Activa Viper Motion para crear componentes reutilizables."); return; }
		const ids = new Set(this.selectedElementIds);
		// Named right away (renamed inline in the instance inspector), no blocking browser dialog.
		const name = `Componente ${Object.keys(motion.precomps || {}).length + 1}`;
		const draft = createCreativeComponentFromLayers(motion, [...ids], name);
		if (!draft) { this.setStatusMessage("Selecciona capas Motion (las instancias de componentes no se pueden anidar desde aquí)."); return; }
		const instanceId = `instance_${Date.now().toString(36)}`;
		const applied = this.applyMotionEdit((composition) => {
			composition.layers = composition.layers.filter((layer) => !ids.has(layer.id));
			composition.timeline = composition.timeline.filter((track) => !(track.target && ids.has(track.target)) && !(track.targets || []).some((target) => ids.has(target)));
			instantiateComponentInComposition(composition, draft.master, { instanceId, ...draft.bounds });
		}, null, { rerenderInspector: true });
		if (applied) { this.selectedElementIds.clear(); this.selectedElementIds.add(instanceId); this.setStatusMessage(`Componente «${draft.master.name}» creado. Renómbralo en el inspector; lo reutilizas desde Diseño › Componentes.`); this.updateLayersList(); this.updateCanvas(); this.updatePropertiesPanel(); }
	}

	/** Masters offered in Add › Components: built-ins plus this composition's own, one entry per id (local wins). */
	private listMotionComponentMasters(motion: MotionComposition): CreativeComponentMaster[] {
		const local = Object.entries(motion.precomps || {}).map(([id, precomp]): CreativeComponentMaster => ({ id, name: precomp.name, version: precomp.version, category: "procedural", description: "Componente de esta composición", exposedParams: precomp.params || {}, layers: precomp.layers, timeline: precomp.timeline || [] }));
		const localIds = new Set(local.map((master) => master.id));
		return [...local, ...BUILTIN_CREATIVE_COMPONENTS.filter((master) => !localIds.has(master.id))];
	}

	private insertCreativeComponent(master: CreativeComponentMaster): void {
		const instanceId = `instance_${Date.now().toString(36)}`;
		const applied = this.applyMotionEdit((composition) => { instantiateComponentInComposition(composition, master, { instanceId }); }, null, { rerenderInspector: true });
		if (applied) { this.selectedElementIds.clear(); this.selectedElementIds.add(instanceId); this.updateLayersList(); this.updateCanvas(); this.updatePropertiesPanel(); }
	}

	/** Inspector block for a component instance: per-instance param overrides, master update and detach. */
	/** How a layer adapts to screens that are not 16:9 (anchor + keep proportions). Closed by default. */
	private renderLayerAdaptInspector(layerId: string): HTMLElement {
		const layer = this.getV2Motion()?.layers.find((item) => item.id === layerId);
		const box = document.createElement("details");
		box.setAttribute("aria-label", "Adaptación a pantallas");
		box.open = Boolean(layer?.anchor || layer?.keepAspect);
		box.style.cssText = `margin:8px 0;padding:8px 10px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:6px;font-size:11px;color:${StudioTokens.colors.textSecondary};`;
		const summary = document.createElement("summary");
		summary.textContent = "Adaptación a pantallas";
		summary.style.cssText = `cursor:pointer;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
		box.appendChild(summary);
		if (!layer) return box;
		const labels: Record<string, string> = {
			"": "Sin anclar (porcentaje de pantalla)", "top-left": "Arriba izquierda", top: "Arriba", "top-right": "Arriba derecha",
			left: "Izquierda", center: "Centro", right: "Derecha", "bottom-left": "Abajo izquierda", bottom: "Abajo", "bottom-right": "Abajo derecha",
		};
		const error = document.createElement("div"); error.setAttribute("role", "alert"); error.style.cssText = `color:${StudioTokens.colors.danger};font-size:10px;`;
		const row = document.createElement("label");
		row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;";
		row.append("Anclar a");
		const select = document.createElement("select");
		select.style.cssText = `flex:1;min-width:0;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:3px;`;
		for (const value of ["", ...MOTION_ANCHORS]) { const opt = document.createElement("option"); opt.value = value; opt.textContent = labels[value] ?? value; select.appendChild(opt); }
		select.value = layer.anchor ?? "";
		select.onchange = () => this.applyMotionEdit((draft) => {
			const target = draft.layers.find((item) => item.id === layerId);
			if (!target) return;
			if (select.value) target.anchor = select.value as MotionLayer["anchor"]; else delete target.anchor;
		}, error, { rerenderInspector: true });
		row.appendChild(select);
		const keep = document.createElement("label");
		keep.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:6px;";
		const check = document.createElement("input"); check.type = "checkbox"; check.checked = layer.keepAspect === true;
		check.onchange = () => this.applyMotionEdit((draft) => {
			const target = draft.layers.find((item) => item.id === layerId);
			if (!target) return;
			if (check.checked) target.keepAspect = true; else delete target.keepAspect;
		}, error, { rerenderInspector: true });
		keep.append(check, "Mantener proporción (no se deforma en pantallas anchas o estrechas)");
		const hint = document.createElement("div");
		hint.textContent = "En 16:9 no cambia nada. En otras pantallas, la capa se mide desde el borde elegido.";
		hint.style.cssText = "margin-top:6px;font-size:10px;opacity:.8;";
		box.append(row, keep, hint, error);
		return box;
	}

	/** When the layer exists (layer `life`): appears / disappears at an instant, with no hiding tracks. */
	private renderLayerLifeInspector(layerId: string): HTMLElement {
		const layer = this.getV2Motion()?.layers.find((item) => item.id === layerId);
		const box = document.createElement("details");
		box.setAttribute("aria-label", "Cuándo aparece");
		box.open = Boolean(layer?.life);
		box.style.cssText = `margin:8px 0;padding:8px 10px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:6px;font-size:11px;color:${StudioTokens.colors.textSecondary};`;
		const summary = document.createElement("summary");
		summary.textContent = "Cuándo aparece";
		summary.style.cssText = `cursor:pointer;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
		box.appendChild(summary);
		if (!layer || layer.spatial) {
			if (layer?.spatial) { const note = document.createElement("div"); note.textContent = "Las capas 3D aparecen con su escala o su opacidad de material."; note.style.cssText = "margin-top:6px;font-size:10px;opacity:.8;"; box.appendChild(note); }
			return box;
		}
		const error = document.createElement("div"); error.setAttribute("role", "alert"); error.style.cssText = `color:${StudioTokens.colors.danger};font-size:10px;`;
		const edit = (key: "start" | "end", value: number | null) => this.applyMotionEdit((draft) => {
			const target = draft.layers.find((item) => item.id === layerId);
			if (!target) return;
			const life = { ...(target.life ?? {}) };
			if (value === null) delete life[key]; else life[key] = Math.max(0, Math.round(value));
			if (life.start === undefined && life.end === undefined) delete target.life; else target.life = life;
		}, error, { rerenderInspector: true });
		const row = (label: string, key: "start" | "end") => {
			const line = document.createElement("div");
			line.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:6px;";
			const name = document.createElement("span"); name.textContent = label; name.style.cssText = "flex:1;";
			const input = document.createElement("input");
			input.type = "number"; input.min = "0"; input.step = "0.1"; input.placeholder = key === "start" ? "desde el inicio" : "hasta el final";
			input.setAttribute("aria-label", `${label} (segundos)`);
			input.value = layer.life?.[key] !== undefined ? String(layer.life[key]! / 1000) : "";
			input.style.cssText = `width:84px;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:3px;`;
			input.onchange = () => edit(key, input.value.trim() === "" ? null : Number(input.value) * 1000);
			const now = document.createElement("button");
			now.type = "button"; now.textContent = "Aquí"; now.title = "Usar el segundo actual de la línea de tiempo";
			now.style.cssText = `background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:2px 6px;cursor:pointer;`;
			now.onclick = () => edit(key, this.timelineCurrentTime);
			line.append(name, input, now);
			return line;
		};
		const hint = document.createElement("div");
		hint.textContent = "Segundos en el reloj de la composición. Antes de «Aparece» y después de «Desaparece» la capa no se ve, sin pistas extra.";
		hint.style.cssText = "margin-top:6px;font-size:10px;opacity:.8;";
		box.append(row("Aparece en", "start"), row("Desaparece en", "end"), hint, error);
		return box;
	}

	private renderComponentInstanceInspector(layerId: string): HTMLElement {
		const section = document.createElement("section");
		section.setAttribute("aria-label", "Componente · parámetros de la instancia");
		section.style.cssText = `margin:10px;padding:9px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.accentBorder};border-radius:8px;display:flex;flex-direction:column;gap:7px;`;
		const composition = this.getV2Motion();
		const layer = composition?.layers.find((candidate) => candidate.id === layerId);
		const precomp = layer?.precompId ? composition?.precomps?.[layer.precompId] : undefined;
		if (!composition || !layer || !precomp) return section;
		const error = document.createElement("div"); error.setAttribute("role", "alert"); error.style.cssText = `color:${StudioTokens.colors.danger};font-size:10px;min-height:0;`;
		const heading = document.createElement("label");
		heading.style.cssText = `display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:${StudioTokens.colors.accent};`;
		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.maxLength = 80;
		nameInput.value = precomp.name;
		nameInput.setAttribute("aria-label", "Nombre del componente");
		nameInput.style.cssText = `flex:1;min-width:0;padding:3px 6px;border-radius:4px;border:1px solid ${StudioTokens.colors.borderNormal};background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};font-size:12px;font-weight:700;`;
		nameInput.onchange = () => {
			const next = nameInput.value.trim().slice(0, 80);
			if (!next || next === precomp.name || !layer.precompId) return;
			const precompId = layer.precompId;
			if (this.applyMotionEdit((draft) => { if (draft.precomps?.[precompId]) draft.precomps[precompId].name = next; }, error, { rerenderInspector: true })) this.updateLayersList();
		};
		heading.append(document.createTextNode("Componente"), nameInput, document.createTextNode(`v${precomp.version}`));
		const uses = composition.layers.filter((candidate) => candidate.type === "precomp" && candidate.precompId === layer.precompId).length;
		const info = document.createElement("p");
		info.textContent = uses > 1 ? `${uses} instancias comparten este componente. Lo que cambies aquí solo afecta a esta.` : "Lo que cambies aquí solo afecta a esta instancia.";
		info.style.cssText = `margin:0;font-size:10px;line-height:1.4;color:${StudioTokens.colors.textSecondary};`;
		section.append(heading, info);
		const setOverride = (param: string, value: string | number | null) => {
			if (this.applyMotionEdit((draft) => {
				const target = draft.layers.find((candidate) => candidate.id === layerId);
				if (!target) return;
				const next = { ...(target.paramOverrides || {}) };
				if (value === null) delete next[param]; else next[param] = value;
				target.paramOverrides = Object.keys(next).length ? next : undefined;
			}, error, { rerenderInspector: true })) this.updateCanvas();
		};
		const labelStyle = `display:flex;align-items:center;justify-content:space-between;gap:6px;color:${StudioTokens.colors.textSecondary};font-size:10px;`;
		for (const [param, def] of Object.entries(precomp.params || {})) {
			const current = layer.paramOverrides?.[param] ?? def.value;
			const row = document.createElement("label"); row.style.cssText = labelStyle;
			const text = document.createElement("span"); text.textContent = def.label || param;
			const input = document.createElement("input");
			input.setAttribute("aria-label", def.label || param);
			if (def.type === "color") { input.type = "color"; input.value = /^#[0-9a-f]{6}$/i.test(String(current)) ? String(current) : "#ffffff"; }
			else if (def.type === "number") { input.type = "number"; input.value = String(current); if (def.min !== undefined) input.min = String(def.min); if (def.max !== undefined) input.max = String(def.max); input.style.width = "70px"; }
			else { input.type = "text"; input.value = String(current); input.style.width = "110px"; }
			input.onchange = () => setOverride(param, def.type === "number" ? Number(input.value) : input.value);
			row.append(text, input);
			if (layer.paramOverrides && param in layer.paramOverrides) {
				const reset = document.createElement("button"); reset.type = "button"; reset.textContent = "↺"; reset.title = "Volver al valor del componente";
				reset.onclick = () => setOverride(param, null);
				row.appendChild(reset);
			}
			section.appendChild(row);
		}
		const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;";
		const newer = BUILTIN_CREATIVE_COMPONENTS.find((master) => master.id === layer.precompId && master.version > precomp.version);
		if (newer) {
			const update = document.createElement("button"); update.type = "button"; update.textContent = `Actualizar a v${newer.version}`;
			update.title = "Actualiza todas las instancias conservando sus valores propios";
			update.onclick = () => { if (this.applyMotionEdit((draft) => { propagateComponentMasterUpdate(draft, newer); }, error, { rerenderInspector: true })) this.updateCanvas(); };
			actions.appendChild(update);
		}
		const detach = document.createElement("button"); detach.type = "button"; detach.textContent = "Desvincular";
		detach.title = "Convierte esta instancia en capas sueltas editables; las demás instancias no cambian";
		detach.onclick = () => {
			let detached: MotionLayer[] = [];
			if (this.applyMotionEdit((draft) => { detached = detachPrecompInstance(draft, layerId); }, error, { rerenderInspector: true })) {
				this.selectedElementIds.clear(); for (const child of detached) this.selectedElementIds.add(child.id);
				this.updateLayersList(); this.updateCanvas();
			}
		};
		actions.appendChild(detach);
		section.append(actions, error);
		return section;
	}

	public instantiateCustomComponent(compId: string, targetX = 50, targetY = 50) {
		const comp = this.customComponents.find((c) => c.id === compId);
		if (!comp || !comp.elements || comp.elements.length === 0) return;

		this.recordHistory();
		if (!this.screen.elements) this.screen.elements = [];

		const originX = comp.elements[0].x || 50;
		const originY = comp.elements[0].y || 50;
		const deltaX = targetX - originX;
		const deltaY = targetY - originY;

		const newIds: string[] = [];
		const baseZ = this.screen.elements.length + 1;

		comp.elements.forEach((srcElem, idx) => {
			const clone: DeathScreenElement = JSON.parse(JSON.stringify(srcElem));
			clone.content = clone.content ?? clone.text;
			delete clone.text;
			clone.id = `elem_${Date.now()}_${Math.floor(Math.random() * 1000)}_${idx}`;
			clone.name = `${srcElem.name || "Elemento"}`;
			clone.x = Math.max(5, Math.min(95, (clone.x || 50) + deltaX));
			clone.y = Math.max(5, Math.min(95, (clone.y || 50) + deltaY));
			clone.zIndex = baseZ + idx;
			this.screen.elements!.push(clone);
			newIds.push(clone.id);
		});

		this.selectedElementIds.clear();
		newIds.forEach((id) => this.selectedElementIds.add(id));
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
	}

	// --- FREEFORM VISUAL COMPOSER 4.2 METHODS ---
	private getStudioGroupFrameIds(elements: readonly DeathScreenElement[]): Set<string> {
		const frameIds = new Set<string>();
		for (const element of elements) {
			if (element.groupId && element.groupId !== element.id) {
				frameIds.add(element.groupId);
			}
		}
		return frameIds;
	}

	public groupSelectedElements() {
		const sel = this.getSelectedElements();
		if (sel.length < 2) return;
		this.recordHistory();

		const v2Motion = this.getV2Motion();
		const compositionGroups: string[] = [];
		if (v2Motion) {
			const layerById = new Map((v2Motion.layers || []).map((layer) => [layer.id, layer]));
			for (const element of sel) {
				const existingGroup = layerById.get(element.id)?.group;
				if (existingGroup && !this.studioCreatedGroupIds.has(existingGroup) && !compositionGroups.includes(existingGroup)) {
					compositionGroups.push(existingGroup);
				}
			}
		}

		const minX = Math.min(...sel.map((e) => e.x - e.width / 2));
		const maxX = Math.max(...sel.map((e) => e.x + e.width / 2));
		const minY = Math.min(...sel.map((e) => e.y - e.height / 2));
		const maxY = Math.max(...sel.map((e) => e.y + e.height / 2));
		const cx = (minX + maxX) / 2;
		const cy = (minY + maxY) / 2;
		const w = Math.max(10, maxX - minX + 2);
		const h = Math.max(6, maxY - minY + 2);

		const groupCount = (this.screen.elements?.filter((e) => e.type === "container").length || 0) + 1;
		const groupElem: DeathScreenElement = {
			id: `group_${Date.now()}`,
			name: `Grupo ${groupCount}`,
			type: "container",
			x: Math.round(cx * 10) / 10,
			y: Math.round(cy * 10) / 10,
			width: Math.round(w * 10) / 10,
			height: Math.round(h * 10) / 10,
			zIndex: Math.max(...sel.map((e) => e.zIndex || 10)) + 1,
			style: {
				backgroundColor: "rgba(10, 15, 25, 0.4)",
				borderColor: StudioTokens.colors.accentBorder,
				borderStyle: "dashed",
				borderWidth: 1,
				borderRadius: 6,
				backdropBlur: 2,
			},
		};

		sel.forEach((e) => {
			e.groupId = groupElem.id;
		});

		if (compositionGroups.length === 0) {
			this.studioCreatedGroupIds.add(this.normalizeStudioGroupId(groupElem.id));
		}
		this.screen.elements!.push(groupElem);
		this.selectedElementIds.clear();
		this.selectedElementIds.add(groupElem.id);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
		if (compositionGroups.length > 0) {
			this.setStatusMessage(
				`Estas capas ya pertenecen al grupo «${compositionGroups.join(", ")}» de la composición; su grupo de animación no cambia.`,
			);
		}
	}

	public ungroupSelectedElements() {
		const sel = this.getSelectedElements();
		if (sel.length === 0) return;
		this.recordHistory();

		let modified = false;
		sel.forEach((s) => {
			const children = this.screen.elements?.filter((c) => c.groupId === s.id) || [];
			if (children.length > 0) {
				children.forEach((c) => delete c.groupId);
				this.screen.elements = this.screen.elements?.filter((e) => e.id !== s.id);
				this.selectedElementIds.delete(s.id);
				modified = true;
			} else if (s.groupId) {
				delete s.groupId;
				modified = true;
			}
		});

		if (modified) {
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateAll();
		}
	}

	public alignSelectedElements(alignment: "left" | "center-h" | "right" | "top" | "center-v" | "bottom") {
		const sel = this.getSelectedElements();
		if (sel.length === 0) return;
		this.recordHistory();

		if (sel.length === 1) {
			const el = sel[0];
			if (alignment === "left") el.x = el.width / 2 + 5;
			else if (alignment === "center-h") el.x = 50;
			else if (alignment === "right") el.x = 100 - el.width / 2 - 5;
			else if (alignment === "top") el.y = el.height / 2 + 5;
			else if (alignment === "center-v") el.y = 50;
			else if (alignment === "bottom") el.y = 100 - el.height / 2 - 5;
		} else {
			if (alignment === "left") {
				const minLeft = Math.min(...sel.map((e) => e.x - e.width / 2));
				sel.forEach((e) => { e.x = Math.round((minLeft + e.width / 2) * 10) / 10; });
			} else if (alignment === "center-h") {
				const avgCenter = sel.reduce((acc, e) => acc + e.x, 0) / sel.length;
				sel.forEach((e) => { e.x = Math.round(avgCenter * 10) / 10; });
			} else if (alignment === "right") {
				const maxRight = Math.max(...sel.map((e) => e.x + e.width / 2));
				sel.forEach((e) => { e.x = Math.round((maxRight - e.width / 2) * 10) / 10; });
			} else if (alignment === "top") {
				const minTop = Math.min(...sel.map((e) => e.y - e.height / 2));
				sel.forEach((e) => { e.y = Math.round((minTop + e.height / 2) * 10) / 10; });
			} else if (alignment === "center-v") {
				const avgCenter = sel.reduce((acc, e) => acc + e.y, 0) / sel.length;
				sel.forEach((e) => { e.y = Math.round(avgCenter * 10) / 10; });
			} else if (alignment === "bottom") {
				const maxBottom = Math.max(...sel.map((e) => e.y + e.height / 2));
				sel.forEach((e) => { e.y = Math.round((maxBottom - e.height / 2) * 10) / 10; });
			}
		}

		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
	}

	public distributeSelectedElements(axis: "h" | "v") {
		const sel = this.getSelectedElements();
		if (sel.length < 3) return;
		this.recordHistory();

		if (axis === "h") {
			const sorted = [...sel].sort((a, b) => a.x - b.x);
			const first = sorted[0];
			const last = sorted[sorted.length - 1];
			const step = (last.x - first.x) / (sorted.length - 1);
			sorted.forEach((e, idx) => {
				e.x = Math.round((first.x + step * idx) * 10) / 10;
			});
		} else {
			const sorted = [...sel].sort((a, b) => a.y - b.y);
			const first = sorted[0];
			const last = sorted[sorted.length - 1];
			const step = (last.y - first.y) / (sorted.length - 1);
			sorted.forEach((e, idx) => {
				e.y = Math.round((first.y + step * idx) * 10) / 10;
			});
		}

		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
	}

	public insertShape(shapeType: DeathScreenShapeType): DeathScreenElement {
		const isCorner = shapeType === "corner";
		const isDivider = shapeType === "line";
		const isArrow = shapeType === "arrow";
		const isCircle = shapeType === "circle";
		const isPill = shapeType === "pill";

		const shapeNames: Record<string, string> = { rectangle: "Cuadrado", square: "Cuadrado", circle: "Círculo", star: "Estrella", hexagon: "Hexágono", triangle: "Triángulo", diamond: "Rombo" };
		const elem = this.addElement("shape", shapeNames[shapeType] || "Forma", shapeType);
		elem.x = 50;
		elem.y = 50;
		elem.width = isCorner ? 6 : (isDivider ? 40 : (isArrow ? 24 : 14));
		elem.height = isCorner ? 6 : (isDivider ? 0.5 : (isArrow ? 10 : 14));
		elem.style = {
			...elem.style,
			shapeType,
			backgroundColor: isDivider ? "#00d2ff" : (isCorner ? "transparent" : "rgba(0, 210, 255, 0.22)"),
			borderColor: "#00d2ff",
			borderWidth: isCorner ? 2 : 1,
			borderRadius: isCircle ? 50 : (isPill ? 9999 : 4),
		};

		this.selectElement(elem.id);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
		return elem;
	}

	public insertVectorLayer(options: { skipHistory?: boolean } = {}): DeathScreenElement | null {
		const motion = this.getV2Motion();
		if (!motion) {
			this.openViperMotionConfirmDialog("añadir figuras vectoriales", () => {
				this.insertVectorLayer({ skipHistory: true });
			});
			return null;
		}

		const usedIds = new Set<string>([
			...(this.screen.elements || []).map((e) => e.id),
			...(motion.layers || []).map((l) => l.id),
		]);
		let seq = 1;
		while (usedIds.has(`vector-${seq}`)) seq++;
		const id = `vector-${seq}`;

		const newLayer: MotionLayer = {
			id,
			type: "vector",
			x: 50,
			y: 50,
			width: 24,
			height: 24,
			viewBox: [0, 0, 100, 100],
			shapes: [
				{ id: "figura-1", kind: "circle", cx: 50, cy: 50, r: 40, fill: "#00d2ff" },
			],
		};

		const candidate = structuredClone(motion);
		candidate.layers.push(structuredClone(newLayer));
		const checked = validateMotionJson(candidate, { context: this.motionContext });
		if (!checked.composition) {
			this.setStatusMessage(checked.errors[0] || "No se pudo añadir la capa vectorial.");
			return null;
		}

		if (!options.skipHistory) {
			this.recordHistory();
		}
		motion.layers.push(newLayer);
		if (!Array.isArray(this.screen.elements)) {
			this.screen.elements = [];
		}
		const elem = {
			id,
			type: "vector",
			name: "Figuras",
			x: 50,
			y: 50,
			width: 24,
			height: 24,
			style: {},
		} as DeathScreenElement;
		this.screen.elements.push(elem);

		this.selectedVectorShapeId = "figura-1";
		this.selectElement(elem.id);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.scheduleHiddenMotionPreviewRebuild();
		this.updateAll();
		return elem;
	}

	public insertSpatialLayer(): DeathScreenElement | null {
		const motion = this.getV2Motion();
		if (!motion) {
			this.openViperMotionConfirmDialog("añadir geometría espacial", () => this.insertSpatialLayer());
			return null;
		}
		const used = new Set([...motion.layers.map((layer) => layer.id), ...(this.screen.elements ?? []).map((element) => element.id)]);
		let index = 1;
		while (used.has(`spatial-${index}`)) index++;
		const id = `spatial-${index}`;
		const layer: MotionLayer = { id, type: "spatial", x: 50, y: 50, width: 26, height: 26, spatial: this.defaultSpatialMotionConfig(1) };
		const candidate = structuredClone(motion);
		candidate.layers.push(layer);
		const checked = validateMotionJson(candidate, { context: this.motionContext });
		if (!checked.composition) { this.setStatusMessage(checked.errors[0] || "No se pudo añadir la geometría espacial."); return null; }
		this.recordHistory();
		motion.layers.push(layer);
		const element = { id, type: "spatial", name: "Objeto 3D", x: 50, y: 50, width: 26, height: 26, style: {} } as DeathScreenElement;
		(this.screen.elements ||= []).push(element);
		this.selectElement(id);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.scheduleHiddenMotionPreviewRebuild();
		this.updateAll();
		return element;
	}

	private openInlineTextEditor(elem: DeathScreenElement, node: HTMLElement) {
		if (this.inlineEditorEl) {
			this.inlineEditorEl.remove();
			this.inlineEditorEl = null;
		}
		if (!this.canvasEl) return;

		const s = elem.style || {};
		const input = document.createElement("input");
		input.type = "text";
		input.className = "studio-inline-text-editor";
		input.value = elem.content || elem.text || node.textContent || "";

		input.style.cssText = `
			position: absolute;
			left: ${elem.x}%;
			top: ${elem.y}%;
			width: ${Math.max(elem.width, 24)}%;
			height: ${Math.max(elem.height, 5)}%;
			transform: translate(-50%, -50%) rotate(${s.rotation || 0}deg);
			transform-origin: ${s.transformOrigin || "center center"};
			background: ${StudioTokens.colors.surface1};
			border: 2px solid ${StudioTokens.colors.accent};
			box-shadow: ${StudioTokens.shadows.accentGlow};
			color: ${s.color || "#ffffff"};
			font-family: ${s.fontFamily || StudioTokens.typography.fontFamily};
			font-size: ${s.fontSize ? `${s.fontSize}px` : "20px"};
			font-weight: ${s.fontWeight || "bold"};
			text-align: ${s.textAlign || "center"};
			letter-spacing: ${s.letterSpacing ? `${s.letterSpacing}px` : "normal"};
			padding: 2px 6px;
			border-radius: ${s.borderRadius || 4}px;
			outline: none;
			z-index: 10000;
			box-sizing: border-box;
		`;

		const commit = () => {
			const newVal = input.value.trim();
			if (newVal) {
				this.recordHistory();
				elem.content = newVal;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updateAll();
			}
			if (this.inlineEditorEl) {
				this.inlineEditorEl.remove();
				this.inlineEditorEl = null;
			}
		};

		input.onkeydown = (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commit();
			} else if (e.key === "Escape") {
				e.preventDefault();
				if (this.inlineEditorEl) {
					this.inlineEditorEl.remove();
					this.inlineEditorEl = null;
				}
			}
		};

		input.onblur = () => commit();

		this.inlineEditorEl = input;
		this.canvasEl.appendChild(input);
		input.focus();
		input.select();
	}

	private renderSnapGuides(snapX: number | null, snapY: number | null) {
		if (!this.canvasEl) return;
		let guidesLayer = this.canvasEl.querySelector(".studio-snap-guides-layer") as HTMLElement;
		if (!guidesLayer) {
			guidesLayer = document.createElement("div");
			guidesLayer.className = "studio-snap-guides-layer";
			guidesLayer.style.cssText = "position:absolute; inset:0; pointer-events:none; z-index:9999;";
			this.canvasEl.appendChild(guidesLayer);
		}
		guidesLayer.innerHTML = "";

		if (snapX !== null) {
			const vLine = document.createElement("div");
			vLine.style.cssText = `
				position: absolute;
				left: ${snapX}%;
				top: 0;
				bottom: 0;
				width: 1px;
				border-left: 1px dashed ${StudioTokens.colors.accent};
				box-shadow: 0 0 6px ${StudioTokens.colors.accent};
			`;
			const badge = document.createElement("span");
			badge.textContent = `X: ${snapX}%`;
			badge.style.cssText = `
				position: absolute;
				top: 6px;
				left: 4px;
				font-size: 9px;
				font-family: ${StudioTokens.typography.fontMono};
				background: ${StudioTokens.colors.accent};
				color: #05070b;
				padding: 1px 4px;
				border-radius: 2px;
				font-weight: bold;
			`;
			vLine.appendChild(badge);
			guidesLayer.appendChild(vLine);
		}

		if (snapY !== null) {
			const hLine = document.createElement("div");
			hLine.style.cssText = `
				position: absolute;
				top: ${snapY}%;
				left: 0;
				right: 0;
				height: 1px;
				border-top: 1px dashed ${StudioTokens.colors.accent};
				box-shadow: 0 0 6px ${StudioTokens.colors.accent};
			`;
			const badge = document.createElement("span");
			badge.textContent = `Y: ${snapY}%`;
			badge.style.cssText = `
				position: absolute;
				left: 6px;
				top: 4px;
				font-size: 9px;
				font-family: ${StudioTokens.typography.fontMono};
				background: ${StudioTokens.colors.accent};
				color: #05070b;
				padding: 1px 4px;
				border-radius: 2px;
				font-weight: bold;
			`;
			hLine.appendChild(badge);
			guidesLayer.appendChild(hLine);
		}
	}

	private clearSnapGuides() {
		if (!this.canvasEl) return;
		const guidesLayer = this.canvasEl.querySelector(".studio-snap-guides-layer");
		if (guidesLayer) guidesLayer.remove();
	}

	private bindKeyboardShortcuts() {
		if (typeof window === "undefined" || this.keyboardShortcutsHandler) return;
		this.keyboardShortcutsHandler = (e: KeyboardEvent) => {
			if (!this.isExpanded()) return;

			const isCtrl = e.ctrlKey || e.metaKey;
			if (
				STUDIO_PALETTE_SHORTCUT.ctrl === isCtrl
				&& !e.altKey
				&& !e.shiftKey
				&& e.key.toLowerCase() === STUDIO_PALETTE_SHORTCUT.key
			) {
				e.preventDefault();
				if (this.commandPaletteHandle) {
					this.commandPaletteHandle.close();
				} else {
					this.openCommandPalette();
				}
				return;
			}

			if (typeof document !== "undefined" && document.querySelector('[aria-label="Paleta de comandos"]')) {
				return;
			}

			const target = e.target as HTMLElement;
			if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
				return;
			}

			if (e.code === "Space") {
				this.spacePressed = true;
				e.preventDefault();
				return;
			}

			// Delete / Backspace
			if (e.key === "Delete" || e.key === "Backspace") {
				if (this.selectedElementIds.size > 0) {
					e.preventDefault();
					this.deleteSelectedElements();
				}
				return;
			}

			// Ctrl+D: Duplicate
			if (isCtrl && (e.key === "d" || e.key === "D")) {
				e.preventDefault();
				this.duplicateSelectedElements();
				return;
			}

			// Ctrl+G: Group
			if (isCtrl && !e.shiftKey && (e.key === "g" || e.key === "G")) {
				e.preventDefault();
				this.groupSelectedElements();
				return;
			}

			// Ctrl+Shift+G: Ungroup
			if (isCtrl && e.shiftKey && (e.key === "g" || e.key === "G")) {
				e.preventDefault();
				this.ungroupSelectedElements();
				return;
			}

			// Ctrl+C: Copy
			if (isCtrl && (e.key === "c" || e.key === "C")) {
				const sel = this.getSelectedElements();
				if (sel.length > 0) {
					this.clipboardElement = JSON.parse(JSON.stringify(sel[0]));
				}
				return;
			}

			// Ctrl+V: Paste
			if (isCtrl && (e.key === "v" || e.key === "V")) {
				if (this.clipboardElement) {
					e.preventDefault();
					this.duplicateElement(this.clipboardElement.id);
				}
				return;
			}

			// Ctrl+Z: Undo
			if (isCtrl && !e.shiftKey && (e.key === "z" || e.key === "Z")) {
				e.preventDefault();
				this.undo();
				return;
			}

			// Ctrl+Y or Ctrl+Shift+Z: Redo
			if ((isCtrl && (e.key === "y" || e.key === "Y")) || (isCtrl && e.shiftKey && (e.key === "z" || e.key === "Z"))) {
				e.preventDefault();
				this.redo();
				return;
			}

			// Escape: Exit test mode or Deselect
			if (e.key === "Escape") {
				if (this.activeWorkspaceMode === "test") {
					this.setWorkspaceMode("design");
					return;
				}
				this.selectElement(null);
				return;
			}

			// Arrow keys nudge
			if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
				const sel = this.getSelectedElements();
				if (sel.length > 0) {
					e.preventDefault();
					const step = e.shiftKey ? 2 : 0.5;
					sel.forEach((el) => {
						if (e.key === "ArrowUp") el.y = Math.max(0, el.y - step);
						if (e.key === "ArrowDown") el.y = Math.min(100, el.y + step);
						if (e.key === "ArrowLeft") el.x = Math.max(0, el.x - step);
						if (e.key === "ArrowRight") el.x = Math.min(100, el.x + step);
					});
					this.updateCanvas();
					this.updatePropertiesPanel();
				}
			}
		};
		window.addEventListener("keydown", this.keyboardShortcutsHandler);
		this.spaceKeyUpHandler = (event) => {
			if (event.code === "Space") this.spacePressed = false;
		};
		window.addEventListener("keyup", this.spaceKeyUpHandler);
	}

	public dispose() {
		this.flushDraft();
		this.closeSpatialMotionPreview();
		this.disposeTimelineAudio();
		if (this.draftFlushHandler && typeof window !== "undefined") window.removeEventListener("pagehide", this.draftFlushHandler);
		this.draftFlushHandler = null;
		this.routeWatch?.abort();
		this.routeWatch = null;
		this.draftBannerEl?.remove();
		this.stopAgentTools();
		this.webmcp = null;
		this.studioDock?.dispose();
		this.studioDock = null;
		this.proPanel?.dispose();
		this.proPanel = null;
		if (this.keyboardShortcutsHandler && typeof window !== "undefined") {
			window.removeEventListener("keydown", this.keyboardShortcutsHandler);
			this.keyboardShortcutsHandler = null;
		}
		if (this.resizeHandler && typeof window !== "undefined") {
			window.removeEventListener("resize", this.resizeHandler);
			this.resizeHandler = null;
		}
		if (this.spaceKeyUpHandler && typeof window !== "undefined") {
			window.removeEventListener("keyup", this.spaceKeyUpHandler);
			this.spaceKeyUpHandler = null;
		}
		if (this.canvasPanMoveHandler && typeof window !== "undefined") {
			window.removeEventListener("mousemove", this.canvasPanMoveHandler);
			this.canvasPanMoveHandler = null;
		}
		if (this.canvasPanUpHandler && typeof window !== "undefined") {
			window.removeEventListener("mouseup", this.canvasPanUpHandler);
			this.canvasPanUpHandler = null;
		}
		if (this.contextMenuOutsideHandler && typeof document !== "undefined") {
			document.removeEventListener("mousedown", this.contextMenuOutsideHandler);
			this.contextMenuOutsideHandler = null;
		}
		this.spacePressed = false;
		this.stopTimelineSequence();
		this.exitCanvasAnimationView();
		this.disposeHiddenMotionPreview();
		this.canvasCubeScene?.dispose();
		this.canvasCubeScene = null;
		this.canvasSpatialScene?.dispose();
		this.canvasSpatialScene = null;
		this.canvasSpatialSignature = "";
		this.closeAddAnimationMenu();
		this.closeTopBarMoreMenu();
		this.commandPaletteHandle?.close();
		this.inlineEditorEl?.remove();
		this.contextMenuEl?.remove();
		this.studioOverlayEl?.remove();
		this.inlineEditorEl = null;
		this.contextMenuEl = null;
		this.studioOverlayEl = null;
	}

	// --- HISTORY MANAGEMENT ---
	public recordHistory() {
		this.store.record();
	}

	public undo() {
		if (this.store.undo()) {
			this.selectedMotionTrackIndex = null;
			this.scheduleHiddenMotionPreviewRebuild();
			this.updateAll();
		}
	}

	public redo() {
		if (this.store.redo()) {
			this.selectedMotionTrackIndex = null;
			this.scheduleHiddenMotionPreviewRebuild();
			this.updateAll();
		}
	}

	// --- EXPAND / COLLAPSE STUDIO WORKSPACE ---
	public expandStudio() {
		this.isStudioExpanded = true;
		if (typeof document === "undefined") return;
		if (!this.studioOverlayEl) {
			this.studioOverlayEl = document.createElement("div");
			this.studioOverlayEl.id = "viper-studio-fullscreen-overlay";
			this.studioOverlayEl.style.cssText = `
				position: fixed;
				inset: 0;
				width: 100vw;
				height: 100vh;
				z-index: 999999;
				background: ${StudioTokens.colors.surfaceBase};
				display: flex;
				flex-direction: column;
				overflow: hidden;
				font-family: ${StudioTokens.typography.fontFamily};
				color: ${StudioTokens.colors.textPrimary};
			`;
			document.body.appendChild(this.studioOverlayEl);
		}
		this.studioOverlayEl.style.display = "flex";
		this.render(this.studioOverlayEl);
		this.startAgentTools();
		this.offerDraftRecovery();
		this.watchRouteWhileExpanded();
	}

	private routeWatch: AbortController | null = null;

	/** The Studio overlay lives outside the game: if the route changes underneath it, close it. */
	private watchRouteWhileExpanded(): void {
		if (typeof window === "undefined" || this.routeWatch) return;
		const path = location.pathname;
		const watch = new AbortController();
		this.routeWatch = watch;
		const onRoute = () => {
			if (location.pathname === path || !this.isStudioExpanded) return;
			this.stopAgentTools();
			this.flushDraft();
			try {
				this.collapseStudio();
			} catch (err) {
				if (this.studioOverlayEl) this.studioOverlayEl.style.display = "none";
				console.warn("[Studio] cierre por cambio de ruta:", err);
			}
		};
		window.addEventListener("popstate", onRoute, { signal: watch.signal });
		window.addEventListener("viper:route-change", onRoute, { signal: watch.signal });
	}

	public collapseStudio() {
		this.isStudioExpanded = false;
		this.routeWatch?.abort();
		this.routeWatch = null;
		this.stopAgentTools();
		if (this.isPlayingSequence && this.getV2Motion()) {
			this.isPlayingSequence = false;
			if (this.timelineTimerId) {
				clearInterval(this.timelineTimerId);
				this.timelineTimerId = null;
			}
		}
		if (this.isCanvasAnimationView || this.canvasPreviewRenderer) {
			this.timelineCurrentTime = 0;
			this.exitCanvasAnimationView();
		}
		if (typeof document === "undefined") return;
		this.closeAddAnimationMenu();
		this.commandPaletteHandle?.close();
		if (this.studioOverlayEl) {
			this.studioOverlayEl.style.display = "none";
		}
		if (this.embeddedContainer) {
			this.render(this.embeddedContainer);
		}
	}

	public setLayoutPreset(preset: "design" | "timeline" | "canvas") {
		if (this.studioDock && this.useDockLayout()) {
			this.studioDock.setWorkspace(preset === "timeline" ? "motion" : preset === "canvas" ? "enfoque" : "profesional");
			if (preset === "timeline") this.activeWorkspaceMode = "animate";
			else if (preset === "design") this.activeWorkspaceMode = "design";
			this.updateAll();
			return;
		}
		this.preTestPanelState = null;
		if (preset === "design") {
			const compact = typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 1440;
			this.isLeftPanelCollapsed = false;
			this.isRightPanelCollapsed = false;
			this.isTimelineCollapsed = false;
			this.leftPanelWidth = 280;
			this.rightPanelWidth = compact ? 290 : 340;
			this.manualTimelineHeight = null;
			this.activeWorkspaceMode = "design";
			this.timelineHeight = this.computeProportionalTimelineHeight();
		} else if (preset === "timeline") {
			if (!this.isAdvancedMode) {
				this.lastSimpleTab = this.activeLeftTab === "advanced" ? "home" : this.activeLeftTab;
				this.isAdvancedMode = true;
				this.activeLeftTab = "advanced";
			}
			this.isLeftPanelCollapsed = false;
			this.isRightPanelCollapsed = false;
			this.isTimelineCollapsed = false;
			this.leftPanelWidth = 240;
			this.rightPanelWidth = 320;
			this.manualTimelineHeight = 320;
			this.timelineHeight = 320;
			this.activeWorkspaceMode = "animate";
		} else if (preset === "canvas") {
			this.isLeftPanelCollapsed = true;
			this.isRightPanelCollapsed = true;
			this.isTimelineCollapsed = true;
		}
		this.saveLayoutPreferences();
		if (this.container) {
			this.render(this.container);
		}
	}

	public setTimelineViewMode(mode: "dopesheet" | "graph") {
		this.timelineViewMode = mode;
		if (mode === "graph" && this.timelineHeight < 280) {
			this.timelineHeight = 280;
			if (this.timelineDockEl) this.timelineDockEl.style.height = `${this.timelineHeight}px`;
		}
		this.updateTimelineDock();
	}

	public startResizeLeftPanel(e: MouseEvent) {
		e.preventDefault();
		const startX = e.clientX;
		const startW = this.leftPanelWidth;

		const onMove = (ev: MouseEvent) => {
			const delta = ev.clientX - startX;
			this.leftPanelWidth = Math.max(180, Math.min(480, startW + delta));
			if (this.container) {
				const leftEl = this.container.querySelector(".death-screen-editor-left-sidebar") as HTMLElement;
				if (leftEl) {
					leftEl.style.width = `${this.leftPanelWidth}px`;
					leftEl.style.flex = `0 0 ${this.leftPanelWidth}px`;
				}
				this.recalculateCanvasFit();
			}
		};

		const onUp = () => {
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			this.saveLayoutPreferences();
			this.recalculateCanvasFit();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
	}

	public startResizeRightPanel(e: MouseEvent) {
		e.preventDefault();
		const startX = e.clientX;
		const startW = this.rightPanelWidth;

		const onMove = (ev: MouseEvent) => {
			const delta = startX - ev.clientX;
			this.rightPanelWidth = Math.max(240, Math.min(520, startW + delta));
			if (this.container) {
				const rightEl = this.container.querySelector(".death-screen-editor-inspector") as HTMLElement;
				if (rightEl) {
					rightEl.style.width = `${this.rightPanelWidth}px`;
					rightEl.style.flex = `0 0 ${this.rightPanelWidth}px`;
				}
				this.recalculateCanvasFit();
			}
		};

		const onUp = () => {
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			this.saveLayoutPreferences();
			this.recalculateCanvasFit();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
	}

	public startResizeTimeline(e: MouseEvent) {
		e.preventDefault();
		const startY = e.clientY;
		const startH = this.timelineHeight;

		const onMove = (ev: MouseEvent) => {
			const delta = startY - ev.clientY;
			this.timelineHeight = Math.max(100, Math.min(550, startH + delta));
			this.manualTimelineHeight = this.timelineHeight;
			if (this.container) {
				const timeEl = this.container.querySelector(".death-screen-editor-timeline-dock") as HTMLElement;
				if (timeEl) timeEl.style.height = `${this.timelineHeight}px`;
				this.recalculateCanvasFit();
			}
		};

		const onUp = () => {
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			this.saveLayoutPreferences();
			this.recalculateCanvasFit();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
	}

	// --- RENDER MAIN INTERFACE ---
	public render(container: HTMLElement) {
		this.container = container;
		if (!this.studioLevelRestored) {
			this.studioLevelRestored = true;
			try {
				const saved = typeof localStorage !== "undefined" ? localStorage.getItem("viper.studio.level") : null;
				if (STUDIO_LEVELS.some((level) => level.id === saved)) {
					const level = saved as StudioLevelId;
					this.isAdvancedMode = level !== "rapido";
					if (level !== "rapido") {
						this.activeLeftTab = "advanced";
						this.activeWorkspaceMode = "design";
						this.isTimelineCollapsed = false;
					}
				}
			} catch { /* Ignore unavailable storage. */ }
		}
		if (!this.isStudioExpanded) {
			this.embeddedContainer = container;
		}
		if (this.canvasPanMoveHandler) {
			window.removeEventListener("mousemove", this.canvasPanMoveHandler);
			this.canvasPanMoveHandler = null;
		}
		if (this.canvasPanUpHandler) {
			window.removeEventListener("mouseup", this.canvasPanUpHandler);
			this.canvasPanUpHandler = null;
		}
		if (this.contextMenuOutsideHandler) {
			document.removeEventListener("mousedown", this.contextMenuOutsideHandler);
			this.contextMenuOutsideHandler = null;
		}
		this.contextMenuEl?.remove();
		this.contextMenuEl = null;
		this.closeAddAnimationMenu();
		this.closeTopBarMoreMenu();
		this.commandPaletteHandle?.close();
		this.isPanning = false;
		this.container.innerHTML = "";

		const shell = document.createElement("div");
		shell.className = "viper-death-studio-shell";
		shell.style.cssText = `
			display: flex;
			flex-direction: column;
			width: 100%;
			height: 100%;
			background: ${StudioTokens.colors.surfaceBase};
			overflow: hidden;
			position: relative;
			font-family: ${StudioTokens.typography.fontFamily};
		`;

		// Global styles
		const styleEl = document.createElement("style");
		styleEl.textContent = `
			.viper-death-studio-shell * { box-sizing: border-box; }
			.viper-studio-splitter-v {
				width: 4px;
				cursor: col-resize;
				background: ${StudioTokens.colors.borderSubtle};
				transition: background 0.15s ease;
				z-index: 20;
				position: relative;
			}
			.viper-studio-splitter-v:hover, .viper-studio-splitter-v:active {
				background: ${StudioTokens.colors.accent};
			}
			.viper-studio-splitter-h {
				height: 4px;
				cursor: row-resize;
				background: ${StudioTokens.colors.borderSubtle};
				transition: background 0.15s ease;
				z-index: 20;
				position: relative;
			}
			.viper-studio-splitter-h:hover, .viper-studio-splitter-h:active {
				background: ${StudioTokens.colors.accent};
			}
			.custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
			.custom-scrollbar::-webkit-scrollbar-track { background: ${StudioTokens.colors.surface1}; }
			.custom-scrollbar::-webkit-scrollbar-thumb { background: ${StudioTokens.colors.borderNormal}; border-radius: 3px; }
			.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: ${StudioTokens.colors.borderStrong}; }
			@media (max-width: 1499px) {
				.studio-top-bar .studio-topbar-secondary-btn .studio-topbar-btn-label { display: none; }
				.studio-top-bar .studio-topbar-secondary-btn { padding: 4px 7px !important; gap: 0 !important; }
			}
			.studio-panel-collapse-btn {
				width: 22px;
				flex: 0 0 22px;
				background: ${StudioTokens.colors.surface2};
				border: none;
				color: ${StudioTokens.colors.textSecondary};
				cursor: pointer;
				display: flex;
				align-items: center;
				justify-content: center;
				padding: 0;
				transition: ${StudioTokens.transitions.fast};
			}
			.studio-panel-collapse-btn:hover {
				background: ${StudioTokens.colors.surface3};
				color: ${StudioTokens.colors.accent};
			}
			@keyframes studioFadeIn { from { opacity: 0; } to { opacity: 1; } }
		`;
		shell.appendChild(styleEl);

		// 1. Top Bar
		shell.appendChild(this.createTopBar());

		if (this.useDockLayout()) {
			this.renderDockedWorkspace(shell);
			return;
		}

		// 2. Middle Row (Left Panel, Center Canvas, Right Inspector)
		const workArea = document.createElement("div");
		workArea.className = "death-screen-editor-work-area";
		workArea.style.cssText = "flex: 1; display: flex; flex-direction: row; overflow: hidden; position: relative;";

		// Left Panel
		const leftCol = this.createLeftPanel();
		workArea.appendChild(leftCol);

		// Left Splitter
		if (!this.isLeftPanelCollapsed) {
			const leftSplitter = document.createElement("div");
			leftSplitter.className = "viper-studio-splitter-v";
			leftSplitter.onmousedown = (e) => this.startResizeLeftPanel(e);
			workArea.appendChild(leftSplitter);
		}

		// Center Canvas Column
		const centerCol = document.createElement("div");
		centerCol.className = "death-screen-editor-center-column";
		centerCol.style.cssText = "flex: 1; display: flex; flex-direction: column; overflow: hidden; background: #07090c; position: relative;";
		centerCol.appendChild(this.createCanvasColumn());
		if (this.activeWorkspaceMode === "test") {
			const exitTestBtn = document.createElement("button");
			exitTestBtn.type = "button";
			exitTestBtn.className = "studio-exit-test-btn";
			exitTestBtn.title = "Volver al modo Diseñar (Esc)";
			exitTestBtn.setAttribute("aria-label", "Salir de Probar");
			exitTestBtn.style.cssText = `
				position: absolute;
				top: 14px;
				right: 16px;
				z-index: 60;
				background: rgba(15, 23, 42, 0.92);
				color: ${StudioTokens.colors.textPrimary};
				border: 1px solid ${StudioTokens.colors.accentBorder};
				border-radius: ${StudioTokens.radii.pill};
				padding: 7px 14px;
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 600;
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 6px;
				box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
				transition: ${StudioTokens.transitions.fast};
			`;
			const exitIcon = document.createElement("span");
			exitIcon.style.cssText = "display:inline-flex; align-items:center;";
			exitIcon.innerHTML = renderStudioIcon("arrow-left", 13, StudioTokens.colors.accent);
			const exitLabel = document.createElement("span");
			exitLabel.textContent = "Salir de Probar";
			exitTestBtn.append(exitIcon, exitLabel);
			exitTestBtn.onclick = () => this.setWorkspaceMode("design");
			centerCol.appendChild(exitTestBtn);
		}
		workArea.appendChild(centerCol);

		// Right Splitter
		if (!this.isRightPanelCollapsed) {
			const rightSplitter = document.createElement("div");
			rightSplitter.className = "viper-studio-splitter-v";
			rightSplitter.onmousedown = (e) => this.startResizeRightPanel(e);
			workArea.appendChild(rightSplitter);
		}

		// Right Inspector Panel
		const rightCol = this.createPropertiesPanel();
		workArea.appendChild(rightCol);

		shell.appendChild(workArea);

		// Professional timeline is mounted only in Advanced mode.
		if (this.isAdvancedMode && !this.isTimelineCollapsed) {
			const timeSplitter = document.createElement("div");
			timeSplitter.className = "viper-studio-splitter-h";
			timeSplitter.onmousedown = (e) => this.startResizeTimeline(e);
			shell.appendChild(timeSplitter);
		}

		// 4. Timeline Dock
		if (this.isAdvancedMode) shell.appendChild(this.createTimelineDock());

		// The technical status strip belongs to the professional workspace.
		if (this.isAdvancedMode) shell.appendChild(this.createStatusBar());

		this.container.appendChild(shell);

		// Initialize resize observer for auto-fit
		requestAnimationFrame(() => {
			this.recalculateCanvasFit();
			if (!this.resizeHandler) {
				this.resizeHandler = () => this.recalculateCanvasFit();
				window.addEventListener("resize", this.resizeHandler, { passive: true });
			}
		});

		this.updateAll();
	}

	// --- 1. TOP BAR PREMIUM 4.4 ---
	private createTopBar(): HTMLElement {
		const bar = document.createElement("div");
		bar.className = "studio-top-bar";
		bar.style.cssText = `
			height: 44px;
			background: ${StudioTokens.colors.surface1};
			border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 0 10px;
			user-select: none;
			gap: 8px;
			z-index: 30;
			min-width: 0;
		`;

		const makeIconSpan = (icon: StudioIconName, size: number, color = "currentColor"): HTMLSpanElement => {
			const span = document.createElement("span");
			span.style.cssText = "display:inline-flex; align-items:center; flex-shrink:0;";
			span.innerHTML = renderStudioIcon(icon, size, color);
			return span;
		};

		// LEFT SECTION: Single Back, Studio Name, Save Status
		const leftSec = document.createElement("div");
		leftSec.style.cssText = "display: flex; align-items: center; gap: 8px; flex-shrink: 0; min-width: 0;";

		if (this.onReturnToQuickEditor) {
			const backBtn = document.createElement("button");
			backBtn.type = "button";
			backBtn.dataset.action = "return-to-quick-editor";
			backBtn.title = "Volver a Personalizar con tus cambios";
			backBtn.setAttribute("aria-label", "Volver a Personalizar con tus cambios");
			backBtn.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				color: ${StudioTokens.colors.textPrimary};
				border: 1px solid ${StudioTokens.colors.accentBorder};
				padding: 4px 8px;
				border-radius: ${StudioTokens.radii.sm};
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 5px;
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 600;
				white-space: nowrap;
				transition: ${StudioTokens.transitions.fast};
			`;
			const backLbl = document.createElement("span");
			backLbl.textContent = "Volver";
			backBtn.append(makeIconSpan("arrow-left", 13, StudioTokens.colors.accent), backLbl);
			backBtn.onclick = () => {
				if (this.isPlayingSequence) {
					this.stopTimelineSequence();
				}
				this.exitCanvasAnimationView();
				this.onReturnToQuickEditor?.();
			};
			leftSec.appendChild(backBtn);
		} else {
			const modeToggleBtn = document.createElement("button");
			modeToggleBtn.type = "button";
			modeToggleBtn.title = this.isStudioExpanded ? "Volver al modo integrado" : "Expandir Studio";
			modeToggleBtn.setAttribute("aria-label", modeToggleBtn.title);
			modeToggleBtn.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				color: ${StudioTokens.colors.textSecondary};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				padding: 4px 8px;
				border-radius: ${StudioTokens.radii.sm};
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 5px;
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 500;
				white-space: nowrap;
				transition: ${StudioTokens.transitions.fast};
			`;
			const toggleLbl = document.createElement("span");
			toggleLbl.textContent = this.isStudioExpanded ? "Volver" : "Expandir";
			modeToggleBtn.append(
				makeIconSpan(this.isStudioExpanded ? "arrow-left" : "maximize", 13),
				toggleLbl,
			);
			modeToggleBtn.onclick = () => {
				if (this.isStudioExpanded) this.collapseStudio();
				else this.expandStudio();
			};
			leftSec.appendChild(modeToggleBtn);
		}

		const titleBadge = document.createElement("span");
		titleBadge.textContent = "VIPER STUDIO";
		titleBadge.style.cssText = `
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 700;
			color: ${StudioTokens.colors.accent};
			letter-spacing: 0.4px;
			white-space: nowrap;
		`;
		leftSec.appendChild(titleBadge);

		const saveStatePill = document.createElement("div");
		saveStatePill.className = "studio-save-indicator";
		saveStatePill.style.cssText = `
			display: flex;
			align-items: center;
			gap: 5px;
			font-size: ${StudioTokens.typography.sizeXs};
			color: ${this.hasUnsavedChanges ? StudioTokens.colors.warning : StudioTokens.colors.success};
			padding: 2px 6px;
			white-space: nowrap;
		`;
		const initialStatusLabel = this.hasUnsavedChanges ? "Cambios sin guardar" : "Guardado";
		const initialStatusColor = this.hasUnsavedChanges ? StudioTokens.colors.warning : StudioTokens.colors.success;
		const statusTxt = document.createElement("span");
		statusTxt.textContent = initialStatusLabel;
		saveStatePill.append(
			makeIconSpan(this.hasUnsavedChanges ? "circle" : "check", 12, initialStatusColor),
			statusTxt,
		);
		leftSec.appendChild(saveStatePill);
		bar.appendChild(leftSec);

		// CENTER SECTION: Diseñar · Animar · Código · Probar
		const centerSec = document.createElement("div");
		centerSec.style.cssText = "display: flex; align-items: center; gap: 6px; flex-shrink: 0;";
		const activeLevel = levelFor(this.isAdvancedMode, this.studioDock?.activeWorkspace ?? "");
		const levelGroup = document.createElement("div");
		levelGroup.setAttribute("role", "radiogroup");
		levelGroup.setAttribute("aria-label", "Nivel de Viper Motion");
		levelGroup.style.cssText = `display:flex;align-items:center;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};padding:2px;gap:2px;`;
		const levelButtons: HTMLButtonElement[] = [];
		STUDIO_LEVELS.forEach((level, index) => {
			const selected = level.id === activeLevel;
			const radio = document.createElement("button");
			radio.type = "button";
			radio.textContent = level.label;
			radio.title = level.title;
			radio.setAttribute("role", "radio");
			radio.setAttribute("aria-checked", String(selected));
			radio.tabIndex = selected ? 0 : -1;
			radio.style.cssText = `background:${selected ? StudioTokens.colors.accent : "transparent"};color:${selected ? "#090b0e" : StudioTokens.colors.textSecondary};border:0;padding:3px 8px;border-radius:${StudioTokens.radii.xs};cursor:pointer;font-size:${StudioTokens.typography.sizeSm};font-weight:600;white-space:nowrap;`;
			const select = () => {
				try { localStorage.setItem("viper.studio.level", level.id); } catch { /* Storage may be unavailable. */ }
				if (level.id === "rapido") { this.setAdvancedMode(false); return; }
				this.setAdvancedMode(true);
				this.studioDock?.setWorkspace(level.id === "creativo" ? "esencial" : "profesional");
				if (this.container) this.render(this.container);
			};
			radio.onclick = select;
			radio.onkeydown = (event) => {
				if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
				event.preventDefault();
				const nextIndex = (index + (event.key === "ArrowRight" ? 1 : -1) + STUDIO_LEVELS.length) % STUDIO_LEVELS.length;
				levelButtons[nextIndex].focus();
				levelButtons[nextIndex].click();
			};
			levelButtons.push(radio);
			levelGroup.appendChild(radio);
		});
		centerSec.appendChild(levelGroup);

		const modeGroup = document.createElement("div");
		modeGroup.style.cssText = `display: flex; align-items: center; background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: ${StudioTokens.radii.sm}; padding: 2px; gap: 2px;`;

		const makeWorkspaceBtn = (
			label: string,
			icon: StudioIconName,
			isActive: boolean,
			onClick: () => void,
		): HTMLButtonElement => {
			const b = document.createElement("button");
			b.type = "button";
			b.style.cssText = `
				background: ${isActive ? StudioTokens.colors.accent : "transparent"};
				color: ${isActive ? "#090b0e" : StudioTokens.colors.textSecondary};
				border: none;
				padding: 3px 9px;
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 600;
				border-radius: ${StudioTokens.radii.xs};
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 5px;
				white-space: nowrap;
				transition: ${StudioTokens.transitions.fast};
			`;
			const lbl = document.createElement("span");
			lbl.textContent = label;
			b.append(makeIconSpan(icon, 12, isActive ? "#090b0e" : "currentColor"), lbl);
			b.onclick = onClick;
			return b;
		};

		modeGroup.appendChild(
			makeWorkspaceBtn("Diseñar", "layout", this.activeWorkspaceMode === "design", () => this.setWorkspaceMode("design")),
		);
		modeGroup.appendChild(
			makeWorkspaceBtn("Animar", "sparkles", this.activeWorkspaceMode === "animate", () => this.setWorkspaceMode("animate")),
		);

		const codeBtn = makeWorkspaceBtn("Código", "edit", false, () => {
			const selectedId = this.selectedElementId;
			if (!selectedId) return;
			this.openLayerCodePanel(selectedId);
		});
		codeBtn.className = "studio-topbar-code-btn";
		this.applyTopBarCodeButtonState(codeBtn);
		modeGroup.appendChild(codeBtn);

		modeGroup.appendChild(
			makeWorkspaceBtn("Probar", "play", this.activeWorkspaceMode === "test", () => this.setWorkspaceMode("test")),
		);

		centerSec.appendChild(modeGroup);
		bar.appendChild(centerSec);

		// RIGHT SECTION: Undo/Redo, Select/Move (icon-only), Preview, Overflow Menu (⋯), Save
		const rightSec = document.createElement("div");
		rightSec.style.cssText = "display: flex; align-items: center; gap: 6px; flex-shrink: 0;";

		// Undo / Redo
		const undoGroup = document.createElement("div");
		undoGroup.style.cssText = "display: flex; gap: 2px;";

		const undoBtn = document.createElement("button");
		undoBtn.type = "button";
		undoBtn.title = "Deshacer (Ctrl+Z)";
		undoBtn.setAttribute("aria-label", "Deshacer");
		undoBtn.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; color: ${StudioTokens.colors.textSecondary}; padding: 4px 7px; border-radius: ${StudioTokens.radii.sm}; cursor: pointer; display: flex; align-items: center;`;
		undoBtn.appendChild(makeIconSpan("undo", 13));
		undoBtn.onclick = () => this.undo();

		const redoBtn = document.createElement("button");
		redoBtn.type = "button";
		redoBtn.title = "Rehacer (Ctrl+Y)";
		redoBtn.setAttribute("aria-label", "Rehacer");
		redoBtn.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; color: ${StudioTokens.colors.textSecondary}; padding: 4px 7px; border-radius: ${StudioTokens.radii.sm}; cursor: pointer; display: flex; align-items: center;`;
		redoBtn.appendChild(makeIconSpan("redo", 13));
		redoBtn.onclick = () => this.redo();

		undoGroup.append(undoBtn, redoBtn);
		rightSec.appendChild(undoGroup);

		// Select / Move (icon-only)
		const toolGroup = document.createElement("div");
		toolGroup.style.cssText = `display: flex; background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: ${StudioTokens.radii.sm}; padding: 2px; gap: 2px;`;

		const selectToolBtn = document.createElement("button");
		selectToolBtn.type = "button";
		selectToolBtn.title = "Herramienta Selección (V)";
		selectToolBtn.setAttribute("aria-label", "Seleccionar");
		selectToolBtn.style.cssText = `
			background: ${this.activeCanvasTool === "select" ? StudioTokens.colors.surfaceActive : "transparent"};
			border: 1px solid ${this.activeCanvasTool === "select" ? StudioTokens.colors.accent : "transparent"};
			color: ${this.activeCanvasTool === "select" ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 6px;
			border-radius: ${StudioTokens.radii.xs};
			cursor: pointer;
			display: flex;
			align-items: center;
		`;
		selectToolBtn.appendChild(makeIconSpan("cursor", 13));
		selectToolBtn.onclick = () => {
			this.activeCanvasTool = "select";
			this.updateCanvasToolUI();
		};

		const handToolBtn = document.createElement("button");
		handToolBtn.type = "button";
		handToolBtn.title = "Herramienta Mano / Desplazar (H / Espacio)";
		handToolBtn.setAttribute("aria-label", "Mover");
		handToolBtn.style.cssText = `
			background: ${this.activeCanvasTool === "hand" ? StudioTokens.colors.surfaceActive : "transparent"};
			border: 1px solid ${this.activeCanvasTool === "hand" ? StudioTokens.colors.accent : "transparent"};
			color: ${this.activeCanvasTool === "hand" ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 6px;
			border-radius: ${StudioTokens.radii.xs};
			cursor: pointer;
			display: flex;
			align-items: center;
		`;
		handToolBtn.appendChild(makeIconSpan("hand", 13));
		handToolBtn.onclick = () => {
			this.activeCanvasTool = "hand";
			this.updateCanvasToolUI();
		};

		toolGroup.append(selectToolBtn, handToolBtn);
		rightSec.appendChild(toolGroup);

		// Preview button (secondary: icon-only below 1500px)
		const prevBtn = document.createElement("button");
		prevBtn.type = "button";
		prevBtn.className = "studio-topbar-secondary-btn";
		prevBtn.title = "Reproduce la pantalla real a pantalla completa";
		prevBtn.setAttribute("aria-label", "Previsualizar");
		prevBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.accent};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			padding: 4px 9px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
			white-space: nowrap;
			transition: ${StudioTokens.transitions.fast};
		`;
		const prevLbl = document.createElement("span");
		prevLbl.className = "studio-topbar-btn-label";
		prevLbl.textContent = "Previsualizar";
		prevBtn.append(makeIconSpan("maximize", 13, StudioTokens.colors.accent), prevLbl);
		prevBtn.onclick = () => {
			if (this.onPreviewFullscreen) this.onPreviewFullscreen("respawn");
		};
		rightSec.appendChild(prevBtn);

		// Windows and workspaces menu (window system only)
		if (this.useDockLayout()) {
			const winBtn = document.createElement("button");
			winBtn.type = "button";
			winBtn.className = "studio-topbar-windows-btn";
			winBtn.title = "Ventanas y espacios de trabajo";
			winBtn.setAttribute("aria-label", "Ventanas y espacios de trabajo");
			winBtn.setAttribute("aria-haspopup", "menu");
			winBtn.setAttribute("aria-expanded", "false");
			winBtn.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				color: ${StudioTokens.colors.textSecondary};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				padding: 4px 9px;
				border-radius: ${StudioTokens.radii.sm};
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 6px;
				font-size: 12px;
				font-weight: 600;
			`;
			const winLbl = document.createElement("span");
			winLbl.className = "studio-topbar-btn-label";
			winLbl.textContent = "Ventanas";
			winBtn.append(makeIconSpan("layout", 13), winLbl);
			winBtn.onclick = () => this.openWindowsMenu(winBtn);
			const recomposeBtn = document.createElement("button");
			recomposeBtn.type = "button";
			recomposeBtn.className = "studio-topbar-recompose-btn";
			recomposeBtn.title = "Recomponer ventanas: vuelve a la disposición limpia del espacio actual";
			recomposeBtn.setAttribute("aria-label", recomposeBtn.title);
			recomposeBtn.style.cssText = winBtn.style.cssText;
			const recomposeLbl = document.createElement("span");
			recomposeLbl.className = "studio-topbar-btn-label";
			recomposeLbl.textContent = "Recomponer";
			recomposeBtn.append(makeIconSpan("rotate-ccw", 13), recomposeLbl);
			recomposeBtn.onclick = () => {
				this.studioDock?.recompose();
				this.recalculateCanvasFit();
				this.showStatusMessage("Ventanas recompuestas");
			};
			rightSec.append(recomposeBtn, winBtn);
		}

		// Agents (WebMCP) permissions
		if (this.isStudioExpanded) rightSec.appendChild(this.createAgentButton());

		// Command Palette button (Ctrl+K)
		const paletteBtn = document.createElement("button");
		paletteBtn.type = "button";
		paletteBtn.className = "studio-topbar-palette-btn";
		paletteBtn.title = "Paleta de comandos (Ctrl+K)";
		paletteBtn.setAttribute("aria-label", "Paleta de comandos (Ctrl+K)");
		paletteBtn.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textSecondary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 7px;
			border-radius: ${StudioTokens.radii.sm};
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			transition: ${StudioTokens.transitions.fast};
		`;
		paletteBtn.appendChild(makeIconSpan("search", 14));
		paletteBtn.onclick = () => this.openCommandPalette();
		rightSec.appendChild(paletteBtn);

		// Overflow menu button ("⋯")
		const moreBtn = document.createElement("button");
		moreBtn.type = "button";
		moreBtn.className = "studio-topbar-more-btn";
		moreBtn.title = "Más opciones y distribución";
		moreBtn.setAttribute("aria-label", "Más opciones y distribución");
		moreBtn.setAttribute("aria-haspopup", "menu");
		moreBtn.setAttribute("aria-expanded", "false");
		moreBtn.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textSecondary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 7px;
			border-radius: ${StudioTokens.radii.sm};
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			transition: ${StudioTokens.transitions.fast};
		`;
		moreBtn.appendChild(makeIconSpan("more-horizontal", 14));
		this.topBarMoreBtnEl = moreBtn;
		moreBtn.onclick = (e) => {
			e.stopPropagation();
			if (this.topBarMoreMenuEl) {
				this.closeTopBarMoreMenu();
			} else {
				this.openTopBarMoreMenu(moreBtn);
			}
		};
		rightSec.appendChild(moreBtn);

		// Save button (primary, always keeps label)
		const saveBtn = document.createElement("button");
		saveBtn.type = "button";
		saveBtn.title = "Guardar en el mapa";
		saveBtn.setAttribute("aria-label", "Guardar en el mapa");
		saveBtn.className = "studio-save-map-btn";
		saveBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: none;
			padding: 4px 11px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 700;
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
			white-space: nowrap;
			transition: ${StudioTokens.transitions.fast};
		`;
		const saveLbl = document.createElement("span");
		saveLbl.textContent = "Guardar";
		saveBtn.append(makeIconSpan("save", 13, "#090b0e"), saveLbl);
		saveBtn.onclick = () => { void this.saveToMap(); };
		if (this.motionContext === "death") rightSec.appendChild(saveBtn);

		bar.appendChild(rightSec);
		return bar;
	}

	private applyTopBarCodeButtonState(btn: HTMLButtonElement): void {
		const hasSelection = this.selectedElementId !== null;
		btn.disabled = !hasSelection;
		if (hasSelection) {
			btn.removeAttribute("aria-disabled");
			btn.title = "Ver código de la capa seleccionada";
			btn.style.opacity = "1";
			btn.style.cursor = "pointer";
		} else {
			btn.setAttribute("aria-disabled", "true");
			btn.title = "Selecciona un elemento para ver su código";
			btn.style.opacity = "0.45";
			btn.style.cursor = "not-allowed";
		}
	}

	private updateTopBarCodeButton(): void {
		const btn = this.container?.querySelector<HTMLButtonElement>(".studio-topbar-code-btn");
		if (btn) this.applyTopBarCodeButtonState(btn);
	}

	private openTopBarMoreMenu(anchorBtn: HTMLButtonElement): void {
		this.closeTopBarMoreMenu();
		const menu = document.createElement("div");
		menu.className = "studio-topbar-more-menu";
		menu.setAttribute("role", "menu");
		menu.style.cssText = `
			position: fixed;
			min-width: 185px;
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			border-radius: ${StudioTokens.radii.md};
			box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
			padding: 5px;
			display: flex;
			flex-direction: column;
			gap: 2px;
			z-index: 1300;
		`;

		const makeMenuItem = (label: string, onClick: () => void, extraClass?: string): HTMLButtonElement => {
			const item = document.createElement("button");
			item.type = "button";
			item.setAttribute("role", "menuitem");
			if (extraClass) item.className = extraClass;
			item.textContent = label;
			item.style.cssText = `
				background: transparent;
				color: ${StudioTokens.colors.textPrimary};
				border: none;
				border-radius: ${StudioTokens.radii.xs};
				padding: 6px 10px;
				text-align: left;
				font-size: ${StudioTokens.typography.sizeSm};
				cursor: pointer;
				transition: ${StudioTokens.transitions.fast};
			`;
			item.onmouseenter = () => { item.style.background = StudioTokens.colors.surface3; };
			item.onmouseleave = () => { item.style.background = "transparent"; };
			item.onclick = () => {
				this.closeTopBarMoreMenu();
				onClick();
			};
			return item;
		};

		if (this.isAdvancedMode) {
			menu.appendChild(makeMenuItem("Diseño sencillo", () => this.setAdvancedMode(false), "studio-simple-mode-btn"));
			const sep = document.createElement("div");
			sep.style.cssText = `height: 1px; background: ${StudioTokens.colors.borderSubtle}; margin: 4px 2px;`;
			menu.appendChild(sep);
		}

		const headerLbl = document.createElement("div");
		headerLbl.textContent = "Distribución";
		headerLbl.style.cssText = `
			font-size: 10px;
			font-weight: 700;
			letter-spacing: 0.4px;
			text-transform: uppercase;
			color: ${StudioTokens.colors.textMuted};
			padding: 4px 10px 2px;
		`;
		menu.appendChild(headerLbl);

		menu.appendChild(makeMenuItem("Diseño", () => this.setLayoutPreset("design")));
		menu.appendChild(makeMenuItem("Línea de tiempo amplia", () => this.setLayoutPreset("timeline")));
		menu.appendChild(makeMenuItem("Solo lienzo", () => this.setLayoutPreset("canvas")));

		if (this.getV2Motion()) {
			const exportSep = document.createElement("div");
			exportSep.style.cssText = `height: 1px; background: ${StudioTokens.colors.borderSubtle}; margin: 4px 2px;`;
			menu.appendChild(exportSep);
			menu.appendChild(makeMenuItem("Exportar secuencia PNG…", () => { this.closeTopBarMoreMenu(); void this.exportMotionVideo("png"); }, "studio-export-png-btn"));
			menu.appendChild(makeMenuItem("Exportar vídeo WebM…", () => { this.closeTopBarMoreMenu(); void this.exportMotionVideo("webm"); }, "studio-export-webm-btn"));
			menu.appendChild(makeMenuItem("Exportar Motion JSON", () => { this.closeTopBarMoreMenu(); this.exportMotionJson(); }, "studio-export-json-btn"));
			if (this.motionContext === "death") {
				menu.appendChild(makeMenuItem("Guardar en la biblioteca", () => { this.closeTopBarMoreMenu(); void this.saveDeathToLibrary(); }, "studio-save-library-btn"));
			}
		}
		const aiSep = document.createElement("div");
		aiSep.style.cssText = `height: 1px; background: ${StudioTokens.colors.borderSubtle}; margin: 4px 2px;`;
		menu.appendChild(aiSep);
		menu.appendChild(
			makeMenuItem(
				"Copiar contexto para IA",
				() => {
					const cmd = this.getStudioCommands().find((c) => c.id === "ai.copyContext");
					if (cmd) cmd.run(this.getCommandHost());
				},
				"studio-copy-ai-context-btn",
			),
		);

		const rect = anchorBtn.getBoundingClientRect();
		const top = Math.round(rect.bottom + 6);
		const right = Math.max(8, Math.round(window.innerWidth - rect.right));
		menu.style.top = `${top}px`;
		menu.style.right = `${right}px`;

		// Inside the fullscreen Studio overlay (z-index 999999): appended to body it fell behind the inspector.
		(this.studioOverlayEl ?? document.body).appendChild(menu);
		this.topBarMoreMenuEl = menu;
		anchorBtn.setAttribute("aria-expanded", "true");

		this.topBarMoreMenuOutsideHandler = (ev: MouseEvent) => {
			const target = ev.target as Node | null;
			if (menu.contains(target) || anchorBtn.contains(target)) return;
			this.closeTopBarMoreMenu();
		};
		this.topBarMoreMenuKeyHandler = (ev: KeyboardEvent) => {
			if (ev.key === "Escape") {
				this.closeTopBarMoreMenu();
			}
		};
		document.addEventListener("mousedown", this.topBarMoreMenuOutsideHandler);
		window.addEventListener("keydown", this.topBarMoreMenuKeyHandler);
	}

	private updateCanvasToolUI() {
		if (this.canvasWrapper) {
			this.canvasWrapper.style.cursor = this.activeCanvasTool === "hand" ? "grab" : "default";
		}
		if (this.container) {
			const selectBtn = this.container.querySelector('button[title*="Selección"]') as HTMLElement;
			const handBtn = this.container.querySelector('button[title*="Mano"]') as HTMLElement;
			if (selectBtn && handBtn) {
				const isSel = this.activeCanvasTool === "select";
				selectBtn.style.borderColor = isSel ? StudioTokens.colors.accent : "transparent";
				selectBtn.style.background = isSel ? StudioTokens.colors.surfaceActive : "transparent";
				selectBtn.style.color = isSel ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;

				handBtn.style.borderColor = !isSel ? StudioTokens.colors.accent : "transparent";
				handBtn.style.background = !isSel ? StudioTokens.colors.surfaceActive : "transparent";
				handBtn.style.color = !isSel ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
			}
		}
		this.updateStatusBar();
	}

	// --- 2. LEFT PANEL PREMIUM ---
	private createLeftPanel(): HTMLElement {
		const isTestMode = this.activeWorkspaceMode === "test";
		const expandedWidth = this.activeLeftTab === "phases" ? Math.max(this.leftPanelWidth, 460) : this.leftPanelWidth;
		const panelWidth = this.isLeftPanelCollapsed ? 78 : expandedWidth;
		const panel = document.createElement("div");
		panel.className = "death-screen-editor-left-sidebar";
		panel.style.cssText = `
			width: ${panelWidth}px;
			flex: 0 0 ${panelWidth}px;
			background: ${StudioTokens.colors.surface1};
			border-right: 1px solid ${StudioTokens.colors.borderSubtle};
			display: ${isTestMode ? "none" : "flex"};
			flex-direction: row; /* icon bar beside the tab content */
			overflow: hidden;
			z-index: 10;
		`;

		// Activity navigation follows the main editor order; the complete workspace is last.
		const tabsBar = document.createElement("div");
		tabsBar.style.cssText = `
			width: 56px;
			flex: 0 0 56px;
			background: rgba(0, 0, 0, 0.42);
			border-right: 1px solid rgba(255, 255, 255, 0.12);
			padding: 7px 4px;
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 4px;
		`;

		const allTabs: { id: StudioLeftTab; label: string; icon: StudioIconName }[] = [
			{ id: "home", label: "Inicio", icon: "home" },
			{ id: "experience", label: "Experiencia", icon: "sliders" },
			{ id: "phases", label: "Fases", icon: "timeline" },
			{ id: "quick_design", label: "Diseño", icon: "layout" },
			{ id: "backgrounds", label: "Fondos", icon: "palette" },
			{ id: "animations", label: "Animar", icon: "play" },
			{ id: "layers", label: "Capas", icon: "layers" },
			{ id: "advanced", label: "Avanzado", icon: "settings" },
		];
		const tabs = this.motionContext === "death"
			? allTabs
			: allTabs.filter((t) => t.id !== "experience" && t.id !== "phases");

		tabs.forEach((t) => {
			const b = document.createElement("button");
			b.type = "button";
			b.title = t.id === "advanced" ? "Avanzado — Editor completo" : t.label;
			b.className = "studio-activity-tab";
			b.dataset.tab = t.id;
			b.setAttribute("aria-label", b.title);
			b.setAttribute("aria-pressed", String(this.activeLeftTab === t.id));
			const isA = this.activeLeftTab === t.id;
			b.style.cssText = `
				min-height: 46px;
				padding: 5px 2px;
				font-size: 9px;
				font-weight: ${isA ? 700 : 500};
				background: ${isA ? "rgba(255,255,255,0.08)" : "transparent"};
				color: ${isA ? StudioTokens.colors.textPrimary : "#888"};
				border: 1px solid ${isA ? "rgba(255,255,255,0.18)" : "transparent"};
				border-left: 2px solid ${isA ? "#e5e7eb" : "transparent"};
				border-radius: 6px;
				cursor: pointer;
				display: flex;
				flex-direction: column;
				align-items: center;
				gap: 4px;
				transition: ${StudioTokens.transitions.fast};
			`;
			b.innerHTML = `${renderStudioIcon(t.icon as any, 18, isA ? StudioTokens.colors.textPrimary : "currentColor")} <span>${t.id === "advanced" ? "Avanzado" : t.label}</span>`;
			b.onmouseenter = () => {
				if (this.activeLeftTab !== t.id) b.style.background = "rgba(255,255,255,0.08)";
			};
			b.onmouseleave = () => {
				if (this.activeLeftTab !== t.id) b.style.background = "transparent";
			};
			b.onclick = () => {
				if (this.isLeftPanelCollapsed) {
					this.isLeftPanelCollapsed = false;
					this.saveLayoutPreferences();
					this.setLeftTab(t.id);
					if (this.container) this.render(this.container);
					return;
				}
				this.setLeftTab(t.id);
			};
			tabsBar.appendChild(b);
		});

		// Dynamic Container
		const leftContent = document.createElement("div");
		leftContent.className = "death-screen-editor-left-content";
		leftContent.style.cssText = `flex:1; min-width:0; display:${this.isLeftPanelCollapsed ? "none" : "flex"}; flex-direction:column; overflow:hidden;`;
		this.layersListEl = document.createElement("div");
		this.layersListEl.className = "custom-scrollbar";
		this.layersListEl.style.cssText = "flex: 1; min-height:0; overflow-y: auto; display: flex; flex-direction: column;";
		leftContent.appendChild(this.layersListEl);

		// Inner-edge collapse/expand strip (22px)
		const collapseLeftBtn = document.createElement("button");
		collapseLeftBtn.type = "button";
		collapseLeftBtn.className = "studio-panel-collapse-btn studio-left-collapse-btn";
		const leftToggleLabel = this.isLeftPanelCollapsed ? "Mostrar panel de herramientas" : "Ocultar panel de herramientas";
		collapseLeftBtn.title = leftToggleLabel;
		collapseLeftBtn.setAttribute("aria-label", leftToggleLabel);
		collapseLeftBtn.setAttribute("aria-expanded", String(!this.isLeftPanelCollapsed));
		collapseLeftBtn.style.borderLeft = `1px solid ${StudioTokens.colors.borderSubtle}`;
		collapseLeftBtn.innerHTML = renderStudioIcon(
			"chevron-right",
			13,
			"currentColor",
			this.isLeftPanelCollapsed ? "" : "transform: rotate(180deg);",
		);
		collapseLeftBtn.onclick = () => {
			this.isLeftPanelCollapsed = !this.isLeftPanelCollapsed;
			this.saveLayoutPreferences();
			if (this.container) this.render(this.container);
		};

		panel.append(tabsBar, leftContent, collapseLeftBtn);

		return panel;
	}

	private updateActivityNavigation() {
		this.container?.querySelectorAll<HTMLButtonElement>(".studio-activity-tab").forEach((button) => {
			const active = button.dataset.tab === this.activeLeftTab;
			button.setAttribute("aria-pressed", String(active));
			button.style.background = active ? "rgba(255,255,255,0.08)" : "transparent";
			button.style.color = active ? StudioTokens.colors.textPrimary : "#888";
			button.style.borderColor = active ? "rgba(255,255,255,0.18)" : "transparent";
			button.style.borderLeftColor = active ? "#e5e7eb" : "transparent";
			button.style.fontWeight = active ? "700" : "500";
		});
	}

	private updateLayersList() {
		if (!this.layersListEl) return;
		this.layersListEl.innerHTML = "";
		this.proPanel?.dispose();
		this.proPanel = null;
		// The phase timeline needs room: widen the left panel while it is open.
		const leftEl = this.container?.querySelector?.(".death-screen-editor-left-sidebar") as HTMLElement | null;
		if (leftEl?.style) {
			const nextW = this.isLeftPanelCollapsed
				? 78
				: (this.activeLeftTab === "phases" ? Math.max(this.leftPanelWidth, 460) : this.leftPanelWidth);
			leftEl.style.width = `${nextW}px`;
			leftEl.style.flex = `0 0 ${nextW}px`;
		}

		const tab = this.activeLeftTab as string;
		if (tab === "home") {
			this.renderHomeTab();
		} else if (tab === "phases") {
			this.proPanel?.dispose();
			this.proPanel = new DeathProPanel(this.store, {
				test: this.onTestExperience ? () => this.testExperience() : undefined,
				onChanged: () => this.updateCanvas(),
			});
			this.layersListEl.appendChild(this.proPanel.el);
		} else if (tab === "experience") {
			this.layersListEl.appendChild(renderDeathBasicPanel(this.store, {
				onChanged: () => {
					this.updateCanvas();
					this.updatePropertiesPanel();
				},
				openTemplates: () => this.setLeftTab("home"),
				preview: this.onPreviewFullscreen ? () => this.onPreviewFullscreen?.(this.previewState) : undefined,
			}));
		} else if (tab === "quick_design" || tab === "elements") {
			if (this.isAdvancedMode) this.renderQuickDesignTab();
			else this.renderSimpleDesignTab();
		} else if (tab === "backgrounds") {
			this.renderBackgroundsManagerTab();
		} else if (tab === "layers") {
			if (this.isAdvancedMode) this.renderLayersTree();
			else this.renderSimpleLayersTab();
		} else if (tab === "animations") {
			if (this.isAdvancedMode) this.renderAnimationsTab();
			else this.renderSimpleAnimationsTab();
		} else if (tab === "advanced" || tab === "assets") {
			this.renderAdvancedTab();
		} else {
			this.renderHomeTab();
		}
	}

	private renderLayersTree() {
		const searchWrap = document.createElement("div");
		searchWrap.style.cssText = `padding: 8px 10px; background: ${StudioTokens.colors.surface1}; border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};`;

		const searchInput = document.createElement("input");
		searchInput.type = "text";
		searchInput.placeholder = "Buscar capa...";
		searchInput.value = this.layerSearchQuery;
		searchInput.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			padding: 4px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			outline: none;
		`;
		searchInput.oninput = () => {
			this.layerSearchQuery = searchInput.value.toLowerCase();
			this.renderLayersTree();
		};
		searchWrap.appendChild(searchInput);
		this.layersListEl!.appendChild(searchWrap);

		const list = document.createElement("div");
		list.style.cssText = "flex: 1; overflow-y: auto; padding: 4px 6px; display: flex; flex-direction: column; gap: 2px;";

		const elems = this.screen.elements || [];
		const sorted = [...elems].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));

		sorted.forEach((elem) => {
			const vectorMatch = elem.type === "vector" && "gráfico vectorial".includes(this.layerSearchQuery);
			if (this.layerSearchQuery && !elem.name.toLowerCase().includes(this.layerSearchQuery) && !vectorMatch) return;

			const isSelected = this.selectedElementIds.has(elem.id);
			const row = document.createElement("div");
			row.style.cssText = `
				padding: 5px 8px;
				display: flex;
				align-items: center;
				justify-content: space-between;
				background: ${isSelected ? StudioTokens.colors.surfaceActive : "transparent"};
				border: 1px solid ${isSelected ? StudioTokens.colors.accentBorder : "transparent"};
				border-radius: ${StudioTokens.radii.sm};
				cursor: pointer;
				transition: ${StudioTokens.transitions.fast};
			`;
			row.onmouseenter = () => {
				if (!isSelected) row.style.background = StudioTokens.colors.surface3;
			};
			row.onmouseleave = () => {
				if (!isSelected) row.style.background = "transparent";
			};
			row.onclick = (e) => {
				this.selectElement(elem.id, e.shiftKey || e.ctrlKey);
			};

			const left = document.createElement("div");
			left.style.cssText = "display: flex; align-items: center; gap: 6px; overflow: hidden;";

			const typeIcon = document.createElement("span");
			typeIcon.innerHTML = renderStudioIcon(
				elem.type === "title" ? "type" : (elem.type === "shape" ? "square" : (elem.type === "killfeed" ? "crosshair" : "square")),
				13,
				isSelected ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary
			);
			left.appendChild(typeIcon);

			const nameSpan = document.createElement("span");
			nameSpan.textContent = elem.name || (elem.type === "vector" ? "Gráfico vectorial" : elem.id);
			nameSpan.style.cssText = `
				font-size: ${StudioTokens.typography.sizeSm};
				color: ${isSelected ? StudioTokens.colors.textPrimary : StudioTokens.colors.textSecondary};
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			`;
			left.appendChild(nameSpan);

			if (elem.type === "vector") {
				const typeTag = document.createElement("span");
				typeTag.textContent = "Gráfico vectorial";
				typeTag.style.cssText = `
					font-size: 9px;
					color: ${StudioTokens.colors.accent};
					background: ${StudioTokens.colors.accentMuted};
					padding: 1px 5px;
					border-radius: 3px;
					white-space: nowrap;
					flex-shrink: 0;
				`;
				left.appendChild(typeTag);
			}

			if (!this.isElementTypeAllowedInMotion(elem.type)) {
				const unsupportedTag = document.createElement("span");
				unsupportedTag.textContent = "No se anima en esta pantalla";
				unsupportedTag.style.cssText = `
					font-size: 9px;
					color: ${StudioTokens.colors.warning};
					background: rgba(255, 184, 48, 0.14);
					border: 1px solid rgba(255, 184, 48, 0.35);
					padding: 1px 5px;
					border-radius: 3px;
					white-space: nowrap;
					flex-shrink: 0;
				`;
				left.appendChild(unsupportedTag);
			}

			const right = document.createElement("div");
			right.style.cssText = "display: flex; align-items: center; gap: 4px;";

			// Visibility toggle
			const eyeBtn = document.createElement("button");
			eyeBtn.type = "button";
			eyeBtn.style.cssText = "background:none; border:none; cursor:pointer; padding:2px; color:#6b7280;";
			eyeBtn.innerHTML = renderStudioIcon(elem.visible === false ? "eye-off" : "eye", 12);
			eyeBtn.onclick = (e) => {
				e.stopPropagation();
				this.recordHistory();
				elem.visible = elem.visible === false ? true : false;
				this.onSync();
				this.updateCanvas();
				this.renderLayersTree();
			};

			// Lock toggle
			const lockBtn = document.createElement("button");
			lockBtn.type = "button";
			lockBtn.style.cssText = "background:none; border:none; cursor:pointer; padding:2px; color:#6b7280;";
			lockBtn.innerHTML = renderStudioIcon(elem.locked ? "lock" : "unlock", 12);
			lockBtn.onclick = (e) => {
				e.stopPropagation();
				this.recordHistory();
				elem.locked = !elem.locked;
				this.onSync();
				this.updateCanvas();
				this.renderLayersTree();
			};

			// Delete
			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.style.cssText = "background:none; border:none; cursor:pointer; padding:2px; color:#6b7280;";
			delBtn.innerHTML = renderStudioIcon("trash", 12);
			delBtn.onclick = (e) => {
				e.stopPropagation();
				this.removeElement(elem.id);
			};

			right.append(eyeBtn, lockBtn, delBtn);
			row.append(left, right);
			list.appendChild(row);
		});
		this.layersListEl!.appendChild(list);
	}

	// --- VIPER STUDIO PREMIUM 4.3 NAVIGATION TABS ---

	private createSimpleActionButton(
		label: string,
		icon: StudioIconName,
		onClick: () => void,
		primary = false,
	): HTMLButtonElement {
		const button = document.createElement("button");
		button.type = "button";
		button.style.cssText = `
			min-height: 38px; padding: 8px 10px; border-radius: ${StudioTokens.radii.sm};
			border: 1px solid ${primary ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};
			background: ${primary ? StudioTokens.colors.accent : StudioTokens.colors.surface2};
			color: ${primary ? StudioTokens.colors.surfaceBase : StudioTokens.colors.textPrimary};
			font: 600 ${StudioTokens.typography.sizeSm} ${StudioTokens.typography.fontFamily};
			cursor: pointer; display: flex; align-items: center; gap: 8px; text-align: left;
			transition: ${StudioTokens.transitions.fast};
		`;
		const iconWrap = document.createElement("span");
		iconWrap.innerHTML = renderStudioIcon(icon, 15, primary ? StudioTokens.colors.surfaceBase : StudioTokens.colors.accent);
		const labelWrap = document.createElement("span");
		labelWrap.textContent = label;
		button.append(iconWrap, labelWrap);
		button.onclick = onClick;
		return button;
	}

	private renderSimpleHomeTab() {
		const wrap = document.createElement("div");
		wrap.className = "studio-home-tab studio-simple-home studio-template-gallery";
		wrap.style.cssText = "flex:1; min-height:0; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:10px;";

		const heading = document.createElement("div");
		heading.innerHTML = `<span style="display:block;color:${StudioTokens.colors.accent};font-size:9px;font-weight:800;letter-spacing:1.4px;">VIPER ${this.motionContext === "death" ? "DEATH " : ""}STUDIO</span><strong style="display:block;margin-top:4px;color:${StudioTokens.colors.textPrimary};font-size:15px;">Elige una pantalla</strong><span style="display:block;margin-top:4px;color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.45;">Parte de un diseño listo para jugar y personalízalo después.</span>`;
		wrap.appendChild(heading);

		if (!this.getV2Motion()) {
			wrap.appendChild(this.createV2UpgradeCard());
		}

		if (this.motionContext === "death") {
		const activeId = this.selectedTemplateId || this.screen.templateId || "viper_overdrive";
		const active = DEATH_SCREEN_TEMPLATES.find((template) => template.id === activeId) || DEATH_SCREEN_TEMPLATES[0]!;
		const featured = document.createElement("section");
		featured.setAttribute("aria-label", `Plantilla seleccionada: ${active.name}`);
		featured.style.cssText = `position:relative;overflow:hidden;min-height:94px;border:1px solid ${active.accent}66;border-radius:7px;background:${active.thumbnail};padding:10px;display:flex;flex-direction:column;justify-content:flex-end;gap:5px;`;
		featured.innerHTML = `<span style="color:${active.accent};font-size:8px;font-weight:800;letter-spacing:1.5px;">${active.shortName} · ${active.showcase ? "DESTACADA" : "VISTA PREVIA"}</span><strong style="color:#fff;font-size:12px;letter-spacing:.4px;">${active.name}</strong><span style="color:rgba(235,242,255,.78);font-size:9px;line-height:1.35;">${active.description}</span>`;
		wrap.appendChild(featured);

		const previewActions = document.createElement("div");
		previewActions.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		const previewButton = this.createSimpleActionButton("Vista inmersiva", "eye", () => this.previewTemplate(activeId));
		previewButton.title = "Ver la plantilla en la pantalla real del juego";
		const applyButton = this.createSimpleActionButton("Usar plantilla", "check", () => this.applyTemplate(activeId), true);
		previewActions.append(previewButton, applyButton);
		wrap.appendChild(previewActions);

		const grid = document.createElement("div");
		grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:7px;";
		DEATH_SCREEN_TEMPLATES.forEach((template) => {
			const selected = template.id === activeId;
			const card = document.createElement("button");
			card.type = "button";
			card.setAttribute("aria-selected", String(selected));
			card.title = `${template.name}: ${template.description}`;
			card.style.cssText = `min-width:0;padding:5px;text-align:left;cursor:pointer;border-radius:6px;border:1px solid ${selected ? template.accent : StudioTokens.colors.borderSubtle};background:${selected ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};transition:border-color .16s ease,transform .16s ease;`;
			const thumb = document.createElement("span");
			thumb.style.cssText = `position:relative;display:block;height:45px;overflow:hidden;border-radius:3px;background:${template.thumbnail};`;
			const ghost = document.createElement("span");
			ghost.setAttribute("aria-hidden", "true");
			ghost.style.cssText = `position:absolute;left:50%;top:50%;width:42%;height:1px;background:linear-gradient(90deg,transparent,${template.accent},transparent);transform:translate(-50%,-50%);box-shadow:0 0 8px ${template.accent};`;
			thumb.appendChild(ghost);
			const name = document.createElement("span");
			name.textContent = template.name;
			name.style.cssText = `display:block;margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${selected ? template.accent : StudioTokens.colors.textPrimary};font-size:9px;font-weight:750;`;
			card.append(thumb, name);
			card.onmouseenter = () => { card.style.transform = "translateY(-1px)"; };
			card.onmouseleave = () => { card.style.transform = "translateY(0)"; };
			card.onclick = () => {
				this.selectedTemplateId = template.id;
				this.updateLayersList();
				this.previewTemplate(template.id);
			};
			grid.appendChild(card);
		});
		wrap.appendChild(grid);
		}

		wrap.appendChild(this.createStartBlankCard());

		const footer = document.createElement("div");
		footer.style.cssText = `padding-top:8px;border-top:1px solid ${StudioTokens.colors.borderSubtle};color:${StudioTokens.colors.textMuted};font-size:9px;line-height:1.4;`;
		footer.textContent = `${this.screen.elements?.length || 0} elementos actuales · Avanzado conserva el editor completo.`;
		wrap.appendChild(footer);
		this.layersListEl?.appendChild(wrap);
	}

	private previewTemplate(templateId: DeathScreenTemplateId): void {
		const previewMode = JSON.parse(JSON.stringify(this.mode)) as ExperienceModeProfile;
		previewMode.deathScreen = createDeathScreenTemplate(templateId, this.screen);
		this.onTemplatePreview?.(previewMode);
	}

	/** Copies a template in as editable data (asks first when it would replace a design). */
	public applyTemplate(templateId: DeathScreenTemplateId, opts: { confirm?: boolean } = {}): void {
		if (opts.confirm !== false && this.screen.elements?.length && typeof window !== "undefined" && typeof window.confirm === "function") {
			const template = DEATH_SCREEN_TEMPLATES.find((item) => item.id === templateId);
			const confirmed = window.confirm(`Usar “${template?.name || "esta plantilla"}” reemplazará los elementos y el fondo de esta pantalla. ¿Continuar?`);
			if (!confirmed) return;
		}
		this.store.applyTemplate(templateId);
		this.selectedTemplateId = templateId;
		this.selectedMotionTrackIndex = null;
		this.selectedElementIds.clear();
		const title = this.screen.elements?.find((element) => element.type === "title");
		if (title) this.selectedElementIds.add(title.id);
		this.activeLeftTab = "quick_design";
		this.lastSimpleTab = "quick_design";
		this.scheduleHiddenMotionPreviewRebuild();
		this.updateAll();
	}

	private renderSimpleDesignTab() {
		if (!this.layersListEl) return;
		const wrap = document.createElement("div");
		wrap.className = "studio-quick-design studio-simple-design";
		wrap.style.cssText = "flex:1; min-height:0; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:12px;";

		const intro = document.createElement("div");
		intro.innerHTML = `<strong style="display:block;color:${StudioTokens.colors.textPrimary};font-size:12px;">Contenido</strong><span style="display:block;margin-top:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;">Los elementos nuevos aparecen seleccionados y listos para editar.</span>`;
		wrap.appendChild(intro);

		const addGrid = document.createElement("div");
		addGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		[
			{ label: "Título", icon: "type" as StudioIconName, type: "title" as DeathScreenElementType, action: () => this.addElement("title", "Título") },
			{ label: "Texto", icon: "align-left" as StudioIconName, type: "text" as DeathScreenElementType, action: () => this.addElement("text", "Texto") },
			{ label: "Forma", icon: "square" as StudioIconName, type: "shape" as DeathScreenElementType, action: () => this.insertShape("rectangle") },
			{ label: "Vector", icon: "layers" as StudioIconName, type: "vector" as DeathScreenElementType, action: () => this.insertVectorLayer() },
			{ label: "Objeto 3D", icon: "component" as StudioIconName, type: "spatial" as DeathScreenElementType, action: () => this.insertSpatialLayer() },
			{ label: "Botón", icon: "check" as StudioIconName, type: "action_button" as DeathScreenElementType, action: () => this.addElement("action_button", "Reaparecer") },
		].forEach((item) => {
			const button = this.createSimpleActionButton(item.label, item.icon, item.action);
			this.applyMotionElementTypeGuard(button, item.type);
			addGrid.appendChild(button);
		});
		wrap.appendChild(addGrid);

		const hint = document.createElement("div");
		hint.style.cssText = `padding:9px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.45;`;
		hint.textContent = this.selectedElementId
			? "Usa el Inspector de la derecha para cambiar las propiedades principales. Arrastra el elemento en el lienzo para colocarlo."
			: "Selecciona un elemento en el lienzo o en Capas para editarlo.";
		wrap.appendChild(hint);
		this.layersListEl.appendChild(wrap);
	}

	private renderSimpleLayersTab() {
		if (!this.layersListEl) return;
		const wrap = document.createElement("div");
		wrap.className = "studio-simple-layers";
		wrap.style.cssText = "flex:1; min-height:0; overflow-y:auto; padding:8px; display:flex; flex-direction:column; gap:4px;";
		const heading = document.createElement("div");
		heading.style.cssText = `padding:3px 4px 7px;color:${StudioTokens.colors.textSecondary};font-size:10px;`;
		heading.textContent = `${this.screen.elements?.length || 0} elementos · selecciona para editar`;
		wrap.appendChild(heading);
		[...(this.screen.elements || [])].slice().reverse().forEach((element) => {
			const rowLabel = element.type === "vector"
				? (element.name ? `${element.name} · Gráfico vectorial` : "Gráfico vectorial")
				: (element.name || studioElementTypeLabel(element.type));
			const row = this.createSimpleActionButton(rowLabel, "layers", () => this.selectElement(element.id));
			row.style.justifyContent = "space-between";
			row.style.background = this.selectedElementIds.has(element.id) ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2;
			row.style.borderColor = this.selectedElementIds.has(element.id) ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle;
			row.setAttribute("aria-pressed", String(this.selectedElementIds.has(element.id)));
			if (!this.isElementTypeAllowedInMotion(element.type)) {
				const unsupportedTag = document.createElement("span");
				unsupportedTag.textContent = "No se anima en esta pantalla";
				unsupportedTag.style.cssText = `
					font-size: 9px;
					color: ${StudioTokens.colors.warning};
					background: rgba(255, 184, 48, 0.14);
					border: 1px solid rgba(255, 184, 48, 0.35);
					padding: 1px 5px;
					border-radius: 3px;
					white-space: nowrap;
					flex-shrink: 0;
				`;
				row.appendChild(unsupportedTag);
			}
			wrap.appendChild(row);
		});
		this.layersListEl.appendChild(wrap);
	}

	private renderSimpleBackgroundsTab() {
		if (!this.layersListEl) return;
		const wrap = document.createElement("div");
		wrap.className = "studio-simple-backgrounds";
		wrap.style.cssText = "flex:1; min-height:0; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:9px;";
		const heading = document.createElement("div");
		heading.innerHTML = `<strong style="display:block;color:${StudioTokens.colors.textPrimary};font-size:12px;">Fondo</strong><span style="display:block;margin-top:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;">Elige un punto de partida; puedes ajustar los colores en el Inspector.</span>`;
		wrap.appendChild(heading);
		this.renderCubeEnvironmentEditor(wrap);
		const choices = [
			{ label: "Cubos 3D · VIPER IO", color: "radial-gradient(ellipse at 70% 20%, #48267a 0%, transparent 42%), linear-gradient(135deg,#071526,#071019 54%,#130b26)", value: { type: "viper_cubes" as const, color: "#050812", gradient: "", overlayColor: "rgba(3, 8, 18, 0.72)", overlayOpacity: 0.5, cubePrimaryColor: "#16d9ff", cubeSecondaryColor: "#a34dff", cubeIntensity: 0.62, cubeSpeed: 0.55, cubeScale: 1 } },
			{ label: "Táctico", color: "linear-gradient(135deg,#101b20,#081014)", value: { type: "gradient" as const, gradient: "linear-gradient(135deg, #101b20 0%, #081014 100%)", vignette: 35 } },
			{ label: "Cinemático", color: "linear-gradient(135deg,#181b27,#090b12)", value: { type: "gradient" as const, gradient: "linear-gradient(135deg, #181b27 0%, #090b12 100%)", vignette: 55 } },
			{ label: "Carmesí", color: "linear-gradient(135deg,#32131b,#09090d)", value: { type: "gradient" as const, gradient: "linear-gradient(135deg, #32131b 0%, #09090d 100%)", vignette: 40 } },
			{ label: "Azul profundo", color: "linear-gradient(135deg,#102437,#080d15)", value: { type: "gradient" as const, gradient: "linear-gradient(135deg, #102437 0%, #080d15 100%)", vignette: 35 } },
		];
		choices.forEach((choice) => {
			const button = this.createSimpleActionButton(choice.label, "palette", () => {
				this.recordHistory();
				this.screen.background = { ...choice.value };
				this.screen.backgroundColor = "#090b0e";
				this.onSync();
				this.updateCanvas();
				this.updatePropertiesPanel();
				this.updateLayersList();
			});
			button.style.backgroundImage = choice.color;
			button.style.backgroundColor = StudioTokens.colors.surface2;
			wrap.appendChild(button);
		});
		if (this.screen.background?.type === "viper_cubes") {
			const bg = this.screen.background;
			wrap.appendChild(this.createColorPickerInput("Cubo principal", bg.cubePrimaryColor || "#16d9ff", (color) => {
				this.recordHistory();
				this.screen.background = { ...bg, cubePrimaryColor: color };
				this.syncLegacyCubeEnvironmentControl("primary", color);
				this.onSync();
				this.updateCanvas();
			}));
			wrap.appendChild(this.createColorPickerInput("Cubo secundario", bg.cubeSecondaryColor || "#a34dff", (color) => {
				this.recordHistory();
				this.screen.background = { ...bg, cubeSecondaryColor: color };
				this.syncLegacyCubeEnvironmentControl("secondary", color);
				this.onSync();
				this.updateCanvas();
			}));
			wrap.appendChild(this.createSliderInput("Intensidad", Math.round((bg.cubeIntensity ?? 0.62) * 100), 0, 100, "%", (value) => {
				this.screen.background = { ...bg, cubeIntensity: value / 100 };
				this.syncLegacyCubeEnvironmentControl("intensity", value / 100);
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Velocidad", Math.round((bg.cubeSpeed ?? 0.55) * 100), 0, 150, "%", (value) => {
				this.screen.background = { ...bg, cubeSpeed: value / 100 };
				this.syncLegacyCubeEnvironmentControl("speed", value / 100);
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Escala", Math.round((bg.cubeScale ?? 1) * 100), 50, 200, "%", (value) => {
				this.screen.background = { ...bg, cubeScale: value / 100 };
				this.syncLegacyCubeEnvironmentControl("scale", value / 100);
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Oscurecimiento", Math.round((bg.overlayOpacity ?? 0.5) * 100), 0, 100, "%", (value) => {
				this.screen.background = { ...bg, overlayOpacity: value / 100 };
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Desenfoque", Math.round(bg.backdropBlur ?? 0), 0, 24, "px", (value) => {
				this.screen.background = { ...bg, backdropBlur: value };
				this.onSync();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSimpleActionButton("Restaurar fondo VIPER", "check", () => {
				this.recordHistory();
				this.screen.background = { type: "viper_cubes", color: "#050812", cubePrimaryColor: "#16d9ff", cubeSecondaryColor: "#a34dff", cubeIntensity: 0.62, cubeSpeed: 0.55, cubeScale: 1, overlayColor: "rgba(3, 8, 18, 0.72)", overlayOpacity: 0.5 };
				this.onSync();
				this.updateCanvas();
				this.updateLayersList();
			}));
		}
		wrap.appendChild(this.createSimpleActionButton("Abrir galería de fondos", "image", () => {
			this.backgroundManager.openGalleryModal(this.screen.background || {}, (background) => {
				this.recordHistory();
				this.screen.background = background;
				this.onSync();
				this.updateCanvas();
				this.updatePropertiesPanel();
			});
		}));
		this.layersListEl.appendChild(wrap);
	}

	private syncLegacyCubeEnvironmentControl(control: "primary" | "secondary" | "intensity" | "speed" | "scale", value: string | number) {
		const bg = this.screen.background;
		if (!bg || bg.type !== "viper_cubes") return;
		const environment = bg.cubeEnvironment || (bg.cubeEnvironment = createDefaultCubeEnvironment(bg));
		if (control === "primary") environment.layers.forEach((layer) => { if (layer.layout !== "image") layer.color = value as string; });
		if (control === "secondary") environment.layers.forEach((layer) => { if (layer.layout !== "image") layer.secondaryColor = value as string; });
		if (control === "intensity") environment.density = Math.max(0.15, (value as number) * 1.45);
		if (control === "speed") environment.layers.forEach((layer) => { layer.animationSpeed = value as number; });
		if (control === "scale") environment.cubeSize = 0.38 * (value as number);
	}

	private renderCubeEnvironmentEditor(wrap: HTMLElement) {
		const bg = this.screen.background || (this.screen.background = { type: "gradient" });
		const scene = bg.cubeEnvironment || (bg.type === "viper_cubes" ? (bg.cubeEnvironment = createDefaultCubeEnvironment(bg)) : undefined);
		const card = document.createElement("section");
		card.style.cssText = `padding:10px;border:1px solid ${scene ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};border-radius:7px;background:${StudioTokens.colors.surface1};display:flex;flex-direction:column;gap:8px;`;
		const heading = document.createElement("div");
		heading.innerHTML = `<strong style="display:block;color:${StudioTokens.colors.textPrimary};font-size:12px;">Volumen de cubos 3D</strong><span style="display:block;margin-top:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.4;">Formaciones cúbicas con perspectiva, luz y profundidad real. Se usan igual en esta previsualización y durante la partida.</span>`;
		card.appendChild(heading);
		const commit = (rerender = false) => {
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
			if (rerender) this.updateLayersList();
		};
		const makeBlank = (): DeathCubeEnvironmentConfig => ({
			composition: "standalone", backgroundColor: "#050812",
			camera: { position: [0, 1, 10], target: [0, 0, -8], fov: 50 },
			lighting: { ambient: 0.55, key: "#58d9ff", keyIntensity: 3, rim: "#c150ff", rimIntensity: 3 },
			density: 1, cubeSize: 0.42, depth: 48, layers: [],
		});
		const starterBtn = this.createSimpleActionButton(scene ? "Reiniciar volumen" : "Crear volumen de cubos", "plus", () => {
			this.recordHistory(); bg.cubeEnvironment = makeBlank(); bg.type = "viper_cubes"; this.selectedCubeLayerId = null; commit(true);
		});
		card.appendChild(starterBtn);
		card.appendChild(this.createSimpleActionButton("Restaurar ambiente VIPER", "check", () => {
			this.recordHistory(); bg.type = "viper_cubes"; bg.cubeEnvironment = createDefaultCubeEnvironment(bg); this.selectedCubeLayerId = bg.cubeEnvironment.layers[0]?.id || null; commit(true);
		}));
		if (!scene) { wrap.appendChild(card); return; }
		card.appendChild(this.createSimpleActionButton("Previsualizar cubos en 3D", "play", () => {
			const previewMode = JSON.parse(JSON.stringify(this.mode)) as ExperienceModeProfile;
			previewMode.deathScreen = JSON.parse(JSON.stringify(this.screen)) as DeathScreenConfig;
			this.onTemplatePreview?.(previewMode);
		}));
		const selectRow = (label: string, value: string, entries: Array<[string, string]>, onChange: (value: string) => void) => {
			const row = document.createElement("label"); row.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:8px;color:${StudioTokens.colors.textSecondary};font-size:10px;`;
			const title = document.createElement("span"); title.textContent = label;
			const select = document.createElement("select"); select.style.cssText = `max-width:58%;background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:5px;font-size:10px;`;
			for (const [key, text] of entries) { const option = document.createElement("option"); option.value = key; option.textContent = text; option.selected = key === value; select.appendChild(option); }
			select.onchange = () => { this.recordHistory(); onChange(select.value); commit(true); };
			row.append(title, select); card.appendChild(row);
		};
		selectRow("Composición", scene.composition, [["standalone", "Reemplazar mapa"], ["hybrid", "Combinar con mapa"]], (value) => scene.composition = value as DeathCubeEnvironmentConfig["composition"]);
		card.appendChild(this.createSliderInput("Densidad", Math.round(scene.density * 100), 15, 200, "%", (value) => { scene.density = value / 100; commit(); }, () => this.recordHistory()));
		card.appendChild(this.createSliderInput("Tamaño base de cubos", Math.round(scene.cubeSize * 100), 8, 250, "%", (value) => { scene.cubeSize = value / 100; commit(); }, () => this.recordHistory()));
		card.appendChild(this.createSliderInput("Profundidad del volumen", scene.depth, 8, 120, " m", (value) => { scene.depth = value; commit(); }, () => this.recordHistory()));
		const cameraTitle = document.createElement("div"); cameraTitle.textContent = "Cámara · posición"; cameraTitle.style.cssText = `padding-top:5px;color:${StudioTokens.colors.textPrimary};font-size:10px;font-weight:700;`; card.appendChild(cameraTitle);
		(["x", "y", "z"] as const).forEach((axis, index) => card.appendChild(this.createSliderInput(`Cámara ${axis.toUpperCase()}`, Math.round(scene.camera.position[index] * 10), -160, 160, "/10", (value) => { scene.camera.position[index] = value / 10; commit(); }, () => this.recordHistory())));
		(["x", "y", "z"] as const).forEach((axis, index) => card.appendChild(this.createSliderInput(`Enfoque ${axis.toUpperCase()}`, Math.round(scene.camera.target[index] * 10), -100, 100, "/10", (value) => { scene.camera.target[index] = value / 10; commit(); }, () => this.recordHistory())));
		card.appendChild(this.createSliderInput("Campo visual", scene.camera.fov, 25, 90, "°", (value) => { scene.camera.fov = value; commit(); }, () => this.recordHistory()));
		card.appendChild(this.createColorPickerInput("Fondo 3D", scene.backgroundColor, (color) => { scene.backgroundColor = color; commit(); }));
		card.appendChild(this.createSliderInput("Luz ambiente", Math.round(scene.lighting.ambient * 10), 0, 30, "/10", (value) => { scene.lighting.ambient = value / 10; commit(); }, () => this.recordHistory()));
		card.appendChild(this.createColorPickerInput("Luz principal", scene.lighting.key, (color) => { scene.lighting.key = color; commit(); }));
		card.appendChild(this.createSliderInput("Intensidad de luz", Math.round(scene.lighting.keyIntensity * 10), 0, 80, "/10", (value) => { scene.lighting.keyIntensity = value / 10; commit(); }, () => this.recordHistory()));
		card.appendChild(this.createColorPickerInput("Luz de contorno", scene.lighting.rim, (color) => { scene.lighting.rim = color; commit(); }));
		card.appendChild(this.createSliderInput("Intensidad de contorno", Math.round(scene.lighting.rimIntensity * 10), 0, 80, "/10", (value) => { scene.lighting.rimIntensity = value / 10; commit(); }, () => this.recordHistory()));
		const library = document.createElement("div"); library.textContent = "Biblioteca de formaciones de cubos"; library.style.cssText = `padding-top:5px;color:${StudioTokens.colors.textPrimary};font-size:10px;font-weight:700;`; card.appendChild(library);
		const layouts: Array<[DeathCubeLayout, string, number]> = [["single", "Cubo individual", 1], ["cluster", "Campo volumétrico", 120], ["arena", "Arena", 160], ["corridor", "Corredor", 120], ["orbit", "Órbita", 90], ["image", "Imagen secundaria", 1]];
		const assetGrid = document.createElement("div"); assetGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
		layouts.forEach(([layout, name, count]) => { const button = this.createSimpleActionButton(`+ ${name}`, "plus", () => {
			this.recordHistory(); const layer: DeathCubeLayer = { id: `cube_${Date.now().toString(36)}`, name, layout, position: [0, 0, layout === "image" ? -24 : -8], rotation: [0, 0, 0], scale: [1, 1, 1], count, spacing: 1, color: "#33445a", secondaryColor: "#16d9ff", emissive: "#06101a", metalness: 0.68, roughness: 0.28, animation: layout === "orbit" ? "orbit" : "none", animationSpeed: 0.5 };
			scene.layers.push(layer); this.selectedCubeLayerId = layer.id; commit(true);
		}); button.style.fontSize = "9px"; assetGrid.appendChild(button); }); card.appendChild(assetGrid);
		if (scene.layers.length) {
			const listTitle = document.createElement("div"); listTitle.textContent = `Capas · ${scene.layers.length}`; listTitle.style.cssText = `padding-top:5px;color:${StudioTokens.colors.textPrimary};font-size:10px;font-weight:700;`; card.appendChild(listTitle);
			const selected = scene.layers.find((layer) => layer.id === this.selectedCubeLayerId) || scene.layers[scene.layers.length - 1]!;
			this.selectedCubeLayerId = selected.id;
			scene.layers.forEach((layer, index) => {
				const row = document.createElement("div"); row.style.cssText = `display:flex;align-items:center;gap:3px;padding:4px;border-radius:4px;background:${layer.id === selected.id ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface2};`;
				const select = document.createElement("button"); select.textContent = `${layer.visible === false ? "◌" : "●"}  ${layer.name}`; select.title = "Seleccionar formación"; select.style.cssText = `flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:none;border:0;color:${StudioTokens.colors.textPrimary};font-size:9px;cursor:pointer;`; select.onclick = () => { this.selectedCubeLayerId = layer.id; this.updateLayersList(); };
				const action = (label: string, title: string, callback: () => void) => { const button = document.createElement("button"); button.textContent = label; button.title = title; button.style.cssText = `background:${StudioTokens.colors.surface3};border:0;border-radius:3px;color:${StudioTokens.colors.textPrimary};padding:3px 5px;font-size:9px;cursor:pointer;`; button.onclick = () => { this.recordHistory(); callback(); commit(true); }; row.appendChild(button); };
				row.appendChild(select);
				action("↑", "Subir", () => { if (index > 0) [scene.layers[index - 1], scene.layers[index]] = [scene.layers[index]!, scene.layers[index - 1]!]; });
				action("↓", "Bajar", () => { if (index < scene.layers.length - 1) [scene.layers[index + 1], scene.layers[index]] = [scene.layers[index]!, scene.layers[index + 1]!]; });
				action("◉", layer.visible === false ? "Mostrar" : "Ocultar", () => layer.visible = layer.visible === false);
				action("⧉", "Duplicar", () => { const copy = JSON.parse(JSON.stringify(layer)) as DeathCubeLayer; copy.id = `cube_${Date.now().toString(36)}`; copy.name += " copia"; copy.position[0] += 0.6; scene.layers.splice(index + 1, 0, copy); this.selectedCubeLayerId = copy.id; });
				action("×", "Eliminar", () => { scene.layers.splice(scene.layers.indexOf(layer), 1); this.selectedCubeLayerId = scene.layers.at(-1)?.id || null; });
				card.appendChild(row);
			});
			const transformTitle = document.createElement("div"); transformTitle.textContent = `Inspector · ${selected.name}`; transformTitle.style.cssText = `padding-top:5px;color:${StudioTokens.colors.textPrimary};font-size:10px;font-weight:700;`; card.appendChild(transformTitle);
			(["x", "y", "z"] as const).forEach((axis, index) => card.appendChild(this.createSliderInput(`Posición ${axis.toUpperCase()}`, Math.round(selected.position[index] * 10), -120, 120, "/10", (value) => { selected.position[index] = value / 10; commit(); }, () => this.recordHistory())));
			(["x", "y", "z"] as const).forEach((axis, index) => card.appendChild(this.createSliderInput(`Rotación ${axis.toUpperCase()}`, Math.round((selected.rotation[index] * 180 / Math.PI)), -180, 180, "°", (value) => { selected.rotation[index] = value * Math.PI / 180; commit(); }, () => this.recordHistory())));
			(["x", "y", "z"] as const).forEach((axis, index) => card.appendChild(this.createSliderInput(`Escala ${axis.toUpperCase()}`, Math.round(selected.scale[index] * 20), 2, 100, "/20", (value) => { selected.scale[index] = value / 20; commit(); }, () => this.recordHistory())));
			card.appendChild(this.createColorPickerInput("Material", selected.color || "#354254", (color) => { selected.color = color; commit(); }));
			card.appendChild(this.createColorPickerInput("Emisión", selected.emissive || "#000000", (color) => { selected.emissive = color; commit(); }));
			card.appendChild(this.createSliderInput("Metal", Math.round((selected.metalness ?? 0.72) * 100), 0, 100, "%", (value) => { selected.metalness = value / 100; commit(); }, () => this.recordHistory()));
			card.appendChild(this.createSliderInput("Rugosidad", Math.round((selected.roughness ?? 0.3) * 100), 0, 100, "%", (value) => { selected.roughness = value / 100; commit(); }, () => this.recordHistory()));
			card.appendChild(this.createSliderInput("Opacidad", Math.round((selected.opacity ?? 1) * 100), 5, 100, "%", (value) => { selected.opacity = value / 100; commit(); }, () => this.recordHistory()));
			card.appendChild(this.createSliderInput("Cantidad de cubos", selected.count ?? 64, 1, 400, "", (value) => { selected.count = value; commit(); }, () => this.recordHistory()));
			card.appendChild(this.createSliderInput("Separación", Math.round((selected.spacing ?? 1) * 100), 25, 400, "%", (value) => { selected.spacing = value / 100; commit(); }, () => this.recordHistory()));
			selectRow("Animación", selected.animation || "none", [["none", "Quieto"], ["float", "Flotar"], ["rotate", "Girar"], ["orbit", "Orbitar"], ["pulse", "Pulsar"]], (value) => selected.animation = value as DeathCubeLayer["animation"]);
			if (selected.layout === "image") {
				const image = document.createElement("input"); image.type = "text"; image.placeholder = "URL de imagen secundaria (/api/assets/…)"; image.value = selected.imageUrl || ""; image.style.cssText = `width:100%;box-sizing:border-box;background:${StudioTokens.colors.surface2};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;padding:6px;font-size:10px;`;
				const hintText = "Solo imágenes de la biblioteca de VIPER (sin URLs externas).";
				const imageHint = document.createElement("div"); imageHint.textContent = hintText; imageHint.style.cssText = `color:${StudioTokens.colors.textSecondary};font-size:9px;margin-top:2px;`;
				const setImageError = (msg: string | null) => {
					image.style.borderColor = msg ? StudioTokens.colors.danger : StudioTokens.colors.borderNormal;
					imageHint.textContent = msg || hintText;
					imageHint.style.color = msg ? StudioTokens.colors.danger : StudioTokens.colors.textSecondary;
				};
				if (selected.imageUrl?.trim() && !sanitizeImageUrl(selected.imageUrl)) setImageError("Solo imágenes de la biblioteca de VIPER (URL externa no permitida).");
				image.oninput = () => setImageError(null);
				image.onchange = () => {
					const raw = image.value.trim();
					if (raw && !sanitizeImageUrl(raw)) { setImageError("Solo imágenes de la biblioteca de VIPER (URL externa no permitida)."); return; }
					setImageError(null); this.recordHistory(); selected.imageUrl = raw; commit();
				};
				card.appendChild(image); card.appendChild(imageHint);
			}
		}
		wrap.appendChild(card);
	}

	private renderSimpleAnimationsTab() {
		if (!this.layersListEl) return;
		const wrap = document.createElement("div");
		wrap.className = "studio-simple-animations";
		wrap.style.cssText = "flex:1; min-height:0; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:10px;";
		const target = this.getSelectedElements()[0] || null;
		const heading = document.createElement("div");
		heading.innerHTML = `<strong style="display:block;color:${StudioTokens.colors.textPrimary};font-size:12px;">Animación sencilla</strong><span style="display:block;margin-top:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;">${target ? `Aplicada a ${target.name || "elemento seleccionado"}` : "Selecciona un elemento para empezar."}</span>`;
		wrap.appendChild(heading);
		if (!target) {
			wrap.appendChild(this.createSimpleActionButton("Ir a Diseño", "layout", () => this.setActiveLeftTab("quick_design")));
			this.layersListEl.appendChild(wrap);
			return;
		}
		const hasCustomKeyframes = this.isAnimationLockedByKeyframes(target);
		const presets: Array<{ label: string; type: DeathScreenAnimationType; easing: DeathScreenEasing }> = [
			{ label: "Aparecer", type: "fade", easing: "easeOutCubic" },
			{ label: "Deslizar", type: "slide_up", easing: "easeOutCubic" },
			{ label: "Escalar", type: "scale_up", easing: "easeOutCubic" },
			{ label: "Girar", type: "rotate_in", easing: "easeOutCubic" },
			{ label: "Rebote", type: "pop", easing: "easeOutBack" },
			{ label: "Desaparecer", type: "fade_out" as DeathScreenAnimationType, easing: "easeOutCubic" },
		];
		const grid = document.createElement("div");
		grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		presets.forEach((preset) => {
			const button = this.createSimpleActionButton(preset.label, "play", () => this.applySimpleAnimation(target, preset.type, preset.easing));
			button.disabled = hasCustomKeyframes;
			button.title = button.disabled ? "Abre Avanzado para editar una animación con keyframes sin reemplazarla." : `Aplicar ${preset.label}`;
			button.style.opacity = button.disabled ? "0.65" : "1";
			grid.appendChild(button);
		});
		wrap.appendChild(grid);
		if (hasCustomKeyframes) {
			const notice = document.createElement("div");
			notice.style.cssText = `padding:8px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.45;`;
			notice.textContent = "Este elemento tiene una animación paso a paso propia. La vista sencilla la protege; ábrela en Avanzado para editarla.";
			wrap.appendChild(notice);
		} else {
			wrap.appendChild(this.createSliderInput("Duración", target.animation?.duration ?? 600, 150, 3000, "ms", (value) => {
				if (!target.animation) target.animation = {};
				target.animation.duration = value;
				this.onSync();
				this.playElementQuickPreview(target.id);
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Retraso", target.animation?.delay ?? 0, 0, 2000, "ms", (value) => {
				if (!target.animation) target.animation = {};
				target.animation.delay = value;
				this.onSync();
			}, () => this.recordHistory()));
			wrap.appendChild(this.createSliderInput("Intensidad", Math.round((target.animation?.intensity ?? 0.75) * 100), 20, 120, "%", (value) => {
				if (!target.animation) target.animation = {};
				target.animation.intensity = value / 100;
				this.onSync();
				this.playElementQuickPreview(target.id);
			}, () => this.recordHistory()));
		}
		wrap.appendChild(this.createSimpleActionButton("Reproducir", "play", () => this.playElementQuickPreview(target.id), true));
		wrap.appendChild(this.createSimpleActionButton("Editar animación avanzada", "bezier", () => {
			this.setAdvancedMode(true);
			this.setWorkspaceMode("animate");
			this.setTimelineViewMode("dopesheet");
		}));
		this.layersListEl.appendChild(wrap);
	}

	private isAnimationLockedByKeyframes(element: DeathScreenElement) {
		return Boolean(element.keyframes?.length || element.animation?.keyframes?.length);
	}

	private applySimpleAnimation(element: DeathScreenElement, type: DeathScreenAnimationType, easing: DeathScreenEasing) {
		if (this.isAnimationLockedByKeyframes(element)) return;
		this.recordHistory();
		if (!element.animation) element.animation = {};
		element.animation.type = type;
		element.animation.easing = easing;
		element.animation.duration = Math.max(350, Math.min(900, element.animation.duration ?? 600));
		element.animation.delay = element.animation.delay ?? 0;
		element.animation.intensity = Math.max(0.2, Math.min(1.2, element.animation.intensity ?? 0.75));
		this.onSync();
		this.updatePropertiesPanel();
		this.updateLayersList();
		this.playElementQuickPreview(element.id);
	}

	public renderHomeTab() {
		if (!this.isAdvancedMode) {
			this.renderSimpleHomeTab();
			return;
		}
		const wrap = document.createElement("div");
		wrap.className = "studio-home-tab custom-scrollbar";
		wrap.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 14px;";

		// 1. Welcome Header
		const welcomeCard = document.createElement("div");
		welcomeCard.style.cssText = `
			background: linear-gradient(135deg, ${StudioTokens.colors.surface2} 0%, rgba(0, 210, 255, 0.08) 100%);
			border: 1px solid ${StudioTokens.colors.accentBorder};
			border-radius: ${StudioTokens.radii.md};
			padding: 12px;
			display: flex;
			flex-direction: column;
			gap: 6px;
		`;
		const welcomeHeader = document.createElement("div");
		welcomeHeader.style.cssText = "display:flex; align-items:center; gap:6px;";
		const welcomeIcon = document.createElement("span");
		welcomeIcon.style.cssText = "display:inline-flex; align-items:center;";
		welcomeIcon.innerHTML = renderStudioIcon("home", 15, StudioTokens.colors.accent);
		const welcomeTitle = document.createElement("strong");
		welcomeTitle.style.cssText = `color:${StudioTokens.colors.textPrimary}; font-size:${StudioTokens.typography.sizeMd};`;
		welcomeTitle.textContent = this.motionContext === "death" ? "VIPER STUDIO · PANTALLA DE MUERTE" : "VIPER STUDIO";
		welcomeHeader.append(welcomeIcon, welcomeTitle);

		const welcomeDesc = document.createElement("p");
		welcomeDesc.style.cssText = `margin:0; font-size:11px; color:${StudioTokens.colors.textSecondary}; line-height:1.4;`;
		welcomeDesc.append("Diseña experiencias visuales de muerte cinematográficas para el modo ");
		const welcomeModeName = document.createElement("strong");
		welcomeModeName.style.color = StudioTokens.colors.accent;
		welcomeModeName.textContent = this.mode.name || "Activo";
		welcomeDesc.append(welcomeModeName, ".");
		welcomeCard.append(welcomeHeader, welcomeDesc);
		wrap.appendChild(welcomeCard);

		if (!this.getV2Motion()) {
			wrap.appendChild(this.createV2UpgradeCard());
		}

		const elemCount = this.screen.elements?.length || 0;

		if (elemCount === 0) {
			// --- EMPTY COMPOSITION: FRIENDLY GUIDANCE ---
			const startCard = document.createElement("div");
			startCard.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px dashed ${StudioTokens.colors.accentBorder};
				border-radius: ${StudioTokens.radii.md};
				padding: 14px;
				display: flex;
				flex-direction: column;
				gap: 10px;
			`;
			startCard.innerHTML = `
				<div style="display:flex; align-items:center; gap:8px;">
					${renderStudioIcon("spark", 16, StudioTokens.colors.accent)}
					<strong style="color:${StudioTokens.colors.textPrimary}; font-size:12px;">Empieza a crear tu experiencia</strong>
				</div>
				<p style="margin:0; font-size:11px; color:${StudioTokens.colors.textSecondary}; line-height:1.4;">
					El lienzo está despejado. Elige una acción inmediata para comenzar tu diseño:
				</p>
			`;

			const actionsGrid = document.createElement("div");
			actionsGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px;";

			const createActionBtn = (label: string, icon: StudioIconName, onClick: () => void, elementType?: DeathScreenElementType) => {
				const b = document.createElement("button");
				b.type = "button";
				b.style.cssText = `
					background: ${StudioTokens.colors.surface3};
					border: 1px solid ${StudioTokens.colors.borderSubtle};
					border-radius: ${StudioTokens.radii.sm};
					padding: 9px 8px;
					display: flex;
					align-items: center;
					gap: 6px;
					font-size: 11px;
					font-weight: 600;
					color: ${StudioTokens.colors.textPrimary};
					cursor: pointer;
					text-align: left;
					transition: ${StudioTokens.transitions.fast};
				`;
				b.innerHTML = `${renderStudioIcon(icon, 13, StudioTokens.colors.accent)} <span>${label}</span>`;
				if (this.applyMotionElementTypeGuard(b, elementType)) {
					b.onmouseenter = () => { b.style.borderColor = StudioTokens.colors.accent; };
					b.onmouseleave = () => { b.style.borderColor = StudioTokens.colors.borderSubtle; };
					b.onclick = onClick;
				}
				return b;
			};

			actionsGrid.appendChild(createActionBtn("+ Añadir Texto", "type", () => {
				const element = this.addElement("text", "Has Sido Eliminado");
				this.selectElement(element.id);
				this.setActiveLeftTab("quick_design");
			}, "text"));

			actionsGrid.appendChild(createActionBtn("+ Elegir Fondo", "palette", () => {
				this.setActiveLeftTab("backgrounds");
			}));

			actionsGrid.appendChild(createActionBtn("+ Agregar Elemento", "square", () => {
				const element = this.addElement("title", "FIN DE LA PARTIDA");
				this.selectElement(element.id);
				this.setActiveLeftTab("quick_design");
			}, "title"));

			actionsGrid.appendChild(createActionBtn("+ Usar Diseño Inicial", "layout", () => {
				this.applyTemplate("viper_overdrive");
			}));

			startCard.appendChild(actionsGrid);
			wrap.appendChild(startCard);

		} else {
			// --- ACTIVE COMPOSITION: DESIGN SUMMARY & QUICK NAVIGATION ---
			const summaryCard = document.createElement("div");
			summaryCard.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				border-radius: ${StudioTokens.radii.md};
				padding: 12px;
				display: flex;
				flex-direction: column;
				gap: 8px;
			`;
			summaryCard.innerHTML = `
				<div style="display:flex; justify-content:space-between; align-items:center;">
					<div style="display:flex; align-items:center; gap:6px;">
						${renderStudioIcon("layers", 14, StudioTokens.colors.accent)}
						<strong style="color:${StudioTokens.colors.textPrimary}; font-size:12px;">Composición Activa</strong>
					</div>
					<span style="font-size:10px; color:${StudioTokens.colors.accent}; background:rgba(0,210,255,0.12); padding:2px 6px; border-radius:4px; font-weight:700;">${elemCount} capa(s)</span>
				</div>
				<div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px; font-size:10px; color:${StudioTokens.colors.textSecondary};">
					<span>Fondo: <strong style="color:#fff;">${this.screen.background?.type || "Color"}</strong></span>
				<span>Animación: <strong style="color:#fff;">${this.screen.animations?.preset || "pop"}</strong></span>
				</div>
			`;

			const continueBtn = document.createElement("button");
			continueBtn.type = "button";
			continueBtn.style.cssText = `
				width: 100%;
				background: ${StudioTokens.colors.accent};
				color: #07090c;
				border: none;
				padding: 9px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 700;
				cursor: pointer;
				display: flex;
				align-items: center;
				justify-content: center;
				gap: 6px;
				margin-top: 4px;
				transition: ${StudioTokens.transitions.fast};
			`;
			continueBtn.innerHTML = `${renderStudioIcon("edit", 14, "#07090c")} <span>Continuar Editando</span>`;
			continueBtn.onclick = () => this.setActiveLeftTab("quick_design");
			summaryCard.appendChild(continueBtn);

			const navRow = document.createElement("div");
			navRow.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 4px;";

			const bgShortcut = document.createElement("button");
			bgShortcut.type = "button";
			bgShortcut.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderSubtle}; color:${StudioTokens.colors.textPrimary}; padding:6px; font-size:10px; border-radius:4px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;`;
			bgShortcut.innerHTML = `${renderStudioIcon("palette", 12)} <span>Cambiar Fondo</span>`;
			bgShortcut.onclick = () => this.setActiveLeftTab("backgrounds");

			const animShortcut = document.createElement("button");
			animShortcut.type = "button";
			animShortcut.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderSubtle}; color:${StudioTokens.colors.textPrimary}; padding:6px; font-size:10px; border-radius:4px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:4px;`;
			animShortcut.innerHTML = `${renderStudioIcon("play", 12)} <span>Animaciones</span>`;
			animShortcut.onclick = () => this.setActiveLeftTab("animations");

			navRow.append(bgShortcut, animShortcut);
			summaryCard.appendChild(navRow);

			wrap.appendChild(summaryCard);
		}

		wrap.appendChild(this.createStartBlankCard());

		// 3. Preset Templates (Protected when composition active)
		const tmplSec = document.createElement("div");
		tmplSec.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		const tmplHeader = document.createElement("span");
		tmplHeader.textContent = "DISEÑOS PREESTABLECIDOS";
		tmplHeader.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		tmplSec.appendChild(tmplHeader);

		const tmplGrid = document.createElement("div");
		tmplGrid.style.cssText = "display: flex; flex-direction: column; gap: 6px;";

		// Same template library as the simple home tab (one source of templates).
		const templates = DEATH_SCREEN_TEMPLATES.map((t) => ({ id: t.id, name: t.name, desc: t.description, color: t.accent }));

		templates.forEach((t) => {
			const tCard = document.createElement("button");
			tCard.type = "button";
			tCard.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px solid ${StudioTokens.colors.borderSubtle};
				border-left: 3px solid ${t.color};
				border-radius: ${StudioTokens.radii.sm};
				padding: 8px 10px;
				display: flex;
				flex-direction: column;
				gap: 2px;
				cursor: pointer;
				text-align: left;
				transition: ${StudioTokens.transitions.fast};
			`;
			tCard.innerHTML = `
				<strong style="font-size:11px; color:${StudioTokens.colors.textPrimary};">${t.name}</strong>
				<span style="font-size:10px; color:${StudioTokens.colors.textSecondary};">${t.desc}</span>
			`;
			tCard.onmouseenter = () => { tCard.style.background = StudioTokens.colors.surface3; };
			tCard.onmouseleave = () => { tCard.style.background = StudioTokens.colors.surface2; };
			tCard.onclick = () => this.applyTemplate(t.id);
			tmplGrid.appendChild(tCard);
		});
		tmplSec.appendChild(tmplGrid);
		wrap.appendChild(tmplSec);

		// 4. Fondos Rápidos
		const bgSec = document.createElement("div");
		bgSec.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		const bgHeader = document.createElement("span");
		bgHeader.textContent = "FONDOS RÁPIDOS";
		bgHeader.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		bgSec.appendChild(bgHeader);

		const bgGrid = document.createElement("div");
		bgGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";

		const quickBgs = [
			{ n: "Escena 3D", set: () => { this.screen.background = { type: "color", color: "transparent" }; } },
			{ n: "Oscuro Viñeta", set: () => { this.screen.background = { type: "gradient", gradient: DEFAULT_DEATH_SCREEN_VIGNETTE, vignette: 70 }; } },
			{ n: "Gradiente Neón", set: () => { this.screen.background = { type: "gradient", gradient: "linear-gradient(135deg, #091322 0%, #2a0822 100%)", pattern: "grid" }; } },
			{ n: "Scanlines CRT", set: () => { this.screen.background = { type: "gradient", gradient: "linear-gradient(180deg, #050b14 0%, #152233 100%)", pattern: "scanlines" }; } },
		];

		quickBgs.forEach((qb) => {
			const qbBtn = document.createElement("button");
			qbBtn.type = "button";
			qbBtn.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px solid ${StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.sm};
				padding: 6px;
				font-size: 10px;
				color: ${StudioTokens.colors.textPrimary};
				cursor: pointer;
				text-align: center;
			`;
			qbBtn.textContent = qb.n;
			qbBtn.onclick = () => {
				this.recordHistory();
				qb.set();
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updateCanvas();
			};
			bgGrid.appendChild(qbBtn);
		});
		bgSec.appendChild(bgGrid);
		wrap.appendChild(bgSec);

		// 5. Actions Footer
		const actSec = document.createElement("div");
		actSec.style.cssText = "display: flex; flex-direction: column; gap: 6px; margin-top: auto; padding-top: 10px; border-top: 1px solid " + StudioTokens.colors.borderSubtle + ";";

		const prevBtn = document.createElement("button");
		prevBtn.type = "button";
		prevBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.accent};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			padding: 9px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		prevBtn.innerHTML = `${renderStudioIcon("play", 14, StudioTokens.colors.accent)} <span>Previsualizar Secuencia Completa</span>`;
		prevBtn.onclick = () => this.previewAnimation();

		const saveBtn = document.createElement("button");
		saveBtn.type = "button";
		saveBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #050810;
			border: none;
			padding: 9px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 700;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		saveBtn.className = "studio-save-map-btn";
		saveBtn.title = "Guardar permanentemente en el mapa activo";
		saveBtn.innerHTML = `${renderStudioIcon("save", 14, "#050810")} <span>Guardar en mapa</span>`;
		saveBtn.onclick = () => { void this.saveToMap(); };

		actSec.append(prevBtn, saveBtn);
		wrap.appendChild(actSec);

		this.layersListEl!.appendChild(wrap);
	}

	public renderQuickDesignTab() {
		if (!this.isAdvancedMode) {
			this.renderSimpleDesignTab();
			return;
		}
		const wrap = document.createElement("div");
		wrap.className = "studio-quick-design custom-scrollbar";
		wrap.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 14px;";

		// 1. Añadir Elementos Rápidos
		const addSec = document.createElement("div");
		addSec.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		const addHeader = document.createElement("span");
		addHeader.textContent = "AÑADIR ELEMENTOS RÁPIDOS";
		addHeader.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		addSec.appendChild(addHeader);

		const addGrid = document.createElement("div");
		addGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";

		const quickItems: Array<{ n: string; icon: string; type?: DeathScreenElementType; act: () => void }> = [
			{ n: "Título", icon: "type", type: "title", act: () => this.addElement("title", "Título Principal") },
			{ n: "Texto / Info", icon: "type", type: "text", act: () => this.addElement("text", "Texto Descriptivo") },
			{ n: "Insignia", icon: "badge", type: "badge", act: () => this.addElement("badge", "Insignia Táctica") },
			{ n: "Cuadrado", icon: "square", type: "shape", act: () => this.insertShape("rectangle") },
			{ n: "Círculo", icon: "circle", type: "shape", act: () => this.insertShape("circle") },
			{ n: "Estrella", icon: "star", type: "shape", act: () => this.insertShape("star") },
			{ n: "Hexágono", icon: "shield", type: "shape", act: () => this.insertShape("hexagon") },
			{ n: "Botón Acción", icon: "check", type: "action_button", act: () => this.addElement("action_button", "Botón Reaparecer") },
			{ n: "Línea Divisora", icon: "sliders", type: "shape", act: () => this.insertShape("line") },
			{ n: "Vector", icon: "layers", type: "vector", act: () => this.insertVectorLayer() },
			{ n: "Objeto 3D", icon: "component", type: "spatial", act: () => this.insertSpatialLayer() },
			{ n: "Catálogo Completo", icon: "component", act: () => this.renderElementsCatalog() },
		];

		quickItems.forEach((it) => {
			const b = document.createElement("button");
			b.type = "button";
			b.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px solid ${StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.sm};
				padding: 7px 6px;
				font-size: 11px;
				color: ${StudioTokens.colors.textPrimary};
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 6px;
				transition: ${StudioTokens.transitions.fast};
			`;
			b.innerHTML = `${renderStudioIcon(it.icon as any, 14, StudioTokens.colors.accent)} <span>${it.n}</span>`;
			if (this.applyMotionElementTypeGuard(b, it.type)) {
				b.onmouseenter = () => { b.style.borderColor = StudioTokens.colors.accent; b.style.background = StudioTokens.colors.surface3; };
				b.onmouseleave = () => { b.style.borderColor = StudioTokens.colors.borderSubtle; b.style.background = StudioTokens.colors.surface2; };
				b.onclick = it.act;
			}
			addGrid.appendChild(b);
		});
		addSec.appendChild(addGrid);
		wrap.appendChild(addSec);

		if (this.getV2Motion()) {
			const components = document.createElement("div");
			components.style.cssText = "display:flex;flex-direction:column;gap:6px;border-top:1px solid " + StudioTokens.colors.borderSubtle + ";padding-top:10px;";
			const title = document.createElement("span"); title.textContent = "COMPONENTES"; title.style.cssText = `font-size:${StudioTokens.typography.sizeXs};font-weight:700;color:${StudioTokens.colors.accent};letter-spacing:.5px;`;
			components.appendChild(title);
			const motion = this.getV2Motion()!;
			for (const master of this.listMotionComponentMasters(motion)) {
				const button = document.createElement("button"); button.type = "button"; button.textContent = `＋ ${master.name}`;
				button.style.cssText = `background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:4px;padding:6px;text-align:left;color:${StudioTokens.colors.textPrimary};cursor:pointer;font-size:11px;`;
				button.title = master.description;
				button.onclick = () => this.insertCreativeComponent(master);
				components.appendChild(button);
			}
			components.appendChild(createMotionAudioPanel({
				composition: motion,
				listAudioAssets: () => listAssets("mine", "SOUND"),
				loadSource: (assetId) => getAssetFileBlob(assetId).then((blob) => URL.createObjectURL(blob)),
				onChange: (audio) => this.applyMotionEdit((draft) => { if (audio.length) draft.audio = audio; else delete draft.audio; }),
			}));
			wrap.appendChild(components);
		}

		// 2. Ajustes Rápidos del Elemento Seleccionado
		const sel = this.getSelectedElements();
		const editSec = document.createElement("div");
		editSec.style.cssText = "display: flex; flex-direction: column; gap: 8px; border-top: 1px solid " + StudioTokens.colors.borderSubtle + "; padding-top: 10px;";

		const editHeader = document.createElement("span");
		editHeader.textContent = "AJUSTES RÁPIDOS";
		editHeader.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		editSec.appendChild(editHeader);

		if (sel.length === 1) {
			const elem = sel[0];
			const infoBadge = document.createElement("div");
			infoBadge.style.cssText = `font-size: 11px; color: ${StudioTokens.colors.textSecondary}; background: ${StudioTokens.colors.surface2}; padding: 6px 8px; border-radius: 4px; display: flex; justify-content: space-between;`;
			const infoLeft = document.createElement("span");
			infoLeft.append("Capa: ");
			const infoName = document.createElement("strong");
			infoName.style.color = StudioTokens.colors.textPrimary;
			infoName.textContent = elem.name || "";
			infoLeft.appendChild(infoName);
			const infoType = document.createElement("span");
			infoType.style.color = StudioTokens.colors.accent;
			infoType.textContent = studioElementTypeLabel(elem.type);
			infoBadge.append(infoLeft, infoType);
			editSec.appendChild(infoBadge);

			// Paleta de Colores Rápidos
			const colorWrap = document.createElement("div");
			colorWrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
			const colLbl = document.createElement("span");
			colLbl.textContent = "Color Rápido:";
			colLbl.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted};`;
			colorWrap.appendChild(colLbl);

			const colRow = document.createElement("div");
			colRow.style.cssText = "display: flex; gap: 6px;";
			const palette = ["#ffffff", "#00d2ff", "#ff0055", "#ffd700", "#00ffaa", "#9d4edd"];
			palette.forEach((hex) => {
				const cBtn = document.createElement("button");
				cBtn.type = "button";
				cBtn.style.cssText = `width: 26px; height: 26px; border-radius: 4px; background: ${hex}; border: 1px solid rgba(255,255,255,0.2); cursor: pointer;`;
				cBtn.onclick = () => {
					this.recordHistory();
					if (!elem.style) elem.style = {};
					if (elem.type === "title" || elem.type === "subtitle" || elem.type === "text" || elem.type === "badge") {
						elem.style.color = hex;
					} else {
						elem.style.backgroundColor = hex;
					}
					this.onSync();
					this.updateCanvas();
				};
				colRow.appendChild(cBtn);
			});
			colorWrap.appendChild(colRow);
			editSec.appendChild(colorWrap);

			// Posición Rápida (Centrar, Arriba, Abajo)
			const posRow = document.createElement("div");
			posRow.style.cssText = "display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;";
			[
				{ l: "Arriba", fn: () => { elem.y = 25; } },
				{ l: "Centrar", fn: () => { elem.x = 50; elem.y = 50; } },
				{ l: "Abajo", fn: () => { elem.y = 75; } },
			].forEach((p) => {
				const pBtn = document.createElement("button");
				pBtn.type = "button";
				pBtn.textContent = p.l;
				pBtn.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; color: ${StudioTokens.colors.textPrimary}; font-size: 10px; padding: 5px; border-radius: 4px; cursor: pointer;`;
				pBtn.onclick = () => {
					this.recordHistory();
					p.fn();
					this.onSync();
					this.updateCanvas();
				};
				posRow.appendChild(pBtn);
			});
			editSec.appendChild(posRow);

			// Duplicar y Eliminar
			const actRow = document.createElement("div");
			actRow.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 4px;";

			const dupBtn = document.createElement("button");
			dupBtn.type = "button";
			dupBtn.style.cssText = `background: ${StudioTokens.colors.surface3}; border: 1px solid ${StudioTokens.colors.borderNormal}; color: ${StudioTokens.colors.textPrimary}; padding: 6px; font-size: 11px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;`;
			dupBtn.innerHTML = `${renderStudioIcon("copy", 12, "currentColor")} <span>Duplicar</span>`;
			dupBtn.onclick = () => this.duplicateElement(elem.id);

			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.style.cssText = `background: rgba(255, 68, 68, 0.15); border: 1px solid rgba(255, 68, 68, 0.3); color: #ff6666; padding: 6px; font-size: 11px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;`;
			delBtn.innerHTML = `${renderStudioIcon("trash", 12, "#ff6666")} <span>Eliminar</span>`;
			delBtn.onclick = () => this.removeElement(elem.id);

			actRow.append(dupBtn, delBtn);
			editSec.appendChild(actRow);
		} else {
			const hint = document.createElement("span");
			hint.textContent = "Haz clic en cualquier elemento en el lienzo para ajustar sus propiedades básicas, o añade uno arriba.";
			hint.style.cssText = `font-size: 11px; color: ${StudioTokens.colors.textMuted}; line-height: 1.4;`;
			editSec.appendChild(hint);
		}

		wrap.appendChild(editSec);
		this.layersListEl!.appendChild(wrap);
	}

	public renderAnimationsTab() {
		const wrap = document.createElement("div");
		wrap.className = "studio-animations-tab custom-scrollbar";
		wrap.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 14px;";

		const sel = this.getSelectedElements();
		const targetElem = sel.length > 0 ? sel[0] : (this.screen.elements?.[0] || null);

		if (!targetElem) {
			const emptyHint = document.createElement("div");
			emptyHint.style.cssText = `background: ${StudioTokens.colors.surface2}; padding: 14px; border-radius: 6px; text-align: center; color: ${StudioTokens.colors.textMuted}; font-size: 11px;`;
			emptyHint.textContent = "Añade al menos un elemento a la composición para animarlo.";
			wrap.appendChild(emptyHint);
			this.layersListEl!.appendChild(wrap);
			return;
		}

		// Target indicator
		const targetCard = document.createElement("div");
		targetCard.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: 4px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; font-size: 11px;`;
		const targetLeft = document.createElement("span");
		targetLeft.append("Animando: ");
		const targetName = document.createElement("strong");
		targetName.style.color = StudioTokens.colors.textPrimary;
		targetName.textContent = targetElem.name || "";
		targetLeft.appendChild(targetName);
		const targetType = document.createElement("span");
		targetType.style.cssText = `font-size:9px; color:${StudioTokens.colors.accent}; background:${StudioTokens.colors.accentMuted}; padding:1px 4px; border-radius:2px;`;
		targetType.textContent = targetElem.type === "vector" ? "Gráfico vectorial" : targetElem.type;
		targetCard.append(targetLeft, targetType);
		wrap.appendChild(targetCard);

		// Animation Presets
		const anim = targetElem.animation || {};
		const presetSec = document.createElement("div");
		presetSec.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		const presetHeader = document.createElement("span");
		presetHeader.textContent = "PRESET DE ANIMACIÓN (ENTRADA)";
		presetHeader.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		presetSec.appendChild(presetHeader);

		const presetGrid = document.createElement("div");
		presetGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";

		const presets: { id: DeathScreenAnimationType; name: string }[] = [
			{ id: "fade", name: "Aparecer Suave" },
			{ id: "slide_up", name: "Deslizar Abajo" },
			{ id: "slide_down", name: "Deslizar Arriba" },
			{ id: "pop", name: "Impacto / Pop" },
			{ id: "rotate_in", name: "Giro Cinemático" },
			{ id: "blur_in", name: "Enfoque Progresivo" },
		];

		presets.forEach((p) => {
			const pBtn = document.createElement("button");
			pBtn.type = "button";
			const isActive = (anim.type || "fade") === p.id;
			pBtn.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : StudioTokens.colors.surface2};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textPrimary};
				padding: 7px 6px;
				font-size: 11px;
				font-weight: ${isActive ? "700" : "400"};
				border-radius: ${StudioTokens.radii.sm};
				cursor: pointer;
				text-align: center;
			`;
			pBtn.textContent = p.name;
			pBtn.onclick = () => {
				this.recordHistory();
				if (!targetElem.animation) targetElem.animation = {};
				targetElem.animation.type = p.id;
				this.onSync();
				this.updateLayersList();
				this.playElementQuickPreview(targetElem.id);
			};
			presetGrid.appendChild(pBtn);
		});
		presetSec.appendChild(presetGrid);
		wrap.appendChild(presetSec);

		// Simple Controls: Duración & Retraso
		const ctrlSec = document.createElement("div");
		ctrlSec.style.cssText = "display: flex; flex-direction: column; gap: 8px;";
		ctrlSec.appendChild(this.createSliderInput("Duración", anim.duration || 600, 200, 3000, "ms", (v) => {
			if (!targetElem.animation) targetElem.animation = {};
			targetElem.animation.duration = v;
			this.onSync();
		}));
		ctrlSec.appendChild(this.createSliderInput("Retraso (Delay)", anim.delay || 0, 0, 2000, "ms", (v) => {
			if (!targetElem.animation) targetElem.animation = {};
			targetElem.animation.delay = v;
			this.onSync();
		}));
		wrap.appendChild(ctrlSec);

		// Play Preview Button
		const playBtn = document.createElement("button");
		playBtn.type = "button";
		playBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.accent};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			padding: 9px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		playBtn.innerHTML = `${renderStudioIcon("play", 14, StudioTokens.colors.accent)} <span>Probar Animación</span>`;
		playBtn.onclick = () => {
			this.playElementQuickPreview(targetElem.id);
		};
		wrap.appendChild(playBtn);

		// Advanced Timeline / Graph Editor link button
		const advLink = document.createElement("div");
		advLink.style.cssText = "border-top: 1px solid " + StudioTokens.colors.borderSubtle + "; padding-top: 10px; margin-top: auto; display: flex; flex-direction: column; gap: 6px;";

		const openTimelineBtn = document.createElement("button");
		openTimelineBtn.type = "button";
		openTimelineBtn.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		openTimelineBtn.innerHTML = `${renderStudioIcon("timeline", 13, StudioTokens.colors.accent)} <span>Personalizar en Timeline Avanzada</span>`;
		openTimelineBtn.onclick = () => {
			this.setLayoutPreset("timeline");
			this.setWorkspaceMode("animate");
		};

		const openGraphBtn = document.createElement("button");
		openGraphBtn.type = "button";
		openGraphBtn.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		openGraphBtn.innerHTML = `${renderStudioIcon("bezier", 13, StudioTokens.colors.accent)} <span>Editar Curvas en Graph Editor</span>`;
		openGraphBtn.onclick = () => {
			this.setLayoutPreset("timeline");
			this.setTimelineViewMode("graph");
		};

		advLink.append(openTimelineBtn, openGraphBtn);
		wrap.appendChild(advLink);

		this.layersListEl!.appendChild(wrap);
	}

	public renderAdvancedTab() {
		const wrap = document.createElement("div");
		wrap.className = "studio-advanced-tab custom-scrollbar";
		wrap.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px;";

		const header = document.createElement("div");
		header.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: 4px; padding: 8px 10px; font-size: 11px; color: ${StudioTokens.colors.textSecondary}; display: flex; align-items: center; gap: 6px;`;
		header.innerHTML = `${renderStudioIcon("settings", 14, StudioTokens.colors.accent)} <span>Suite de Herramientas Avanzadas</span>`;
		wrap.appendChild(header);

		const sel = this.getSelectedElements();
		const currentElem = sel.length > 0 ? sel[0] : null;

		// 1. Diseño Avanzado (adv_design)
		const trSec = this.createCollapsibleSection("1. Diseño Avanzado", false, "crop", "adv_design");
		if (currentElem) {
			const trGrid = document.createElement("div");
			trGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; grid-gap: 8px;";
			trGrid.appendChild(this.createNumericInput("X (%)", currentElem.x, 0, 100, (v) => { currentElem.x = v; this.updateCanvas(); }));
			trGrid.appendChild(this.createNumericInput("Y (%)", currentElem.y, 0, 100, (v) => { currentElem.y = v; this.updateCanvas(); }));
			trGrid.appendChild(this.createNumericInput("Ancho (%)", currentElem.width, 1, 100, (v) => { currentElem.width = v; this.updateCanvas(); }));
			trGrid.appendChild(this.createNumericInput("Alto (%)", currentElem.height, 1, 100, (v) => { currentElem.height = v; this.updateCanvas(); }));
			trSec.content.appendChild(trGrid);

			trSec.content.appendChild(this.createSliderInput("Rotación", currentElem.style?.rotation || 0, 0, 360, "°", (v) => {
				if (!currentElem.style) currentElem.style = {};
				currentElem.style.rotation = v;
				this.updateCanvas();
			}));

			trSec.content.appendChild(this.createAnchorPointGrid(currentElem.style?.transformOrigin || "center center", (orig) => {
				this.recordHistory();
				if (!currentElem.style) currentElem.style = {};
				currentElem.style.transformOrigin = orig;
				this.onSync();
				this.updateCanvas();
			}));
		} else {
			const h = document.createElement("span");
			h.textContent = "Selecciona un elemento en el lienzo para ajustar coordenadas y anclajes exactos.";
			h.style.cssText = `font-size:10px; color:${StudioTokens.colors.textMuted};`;
			trSec.content.appendChild(h);
		}
		wrap.appendChild(trSec.box);

		// 2. Apariencia Avanzada (adv_appearance)
		const blendSec = this.createCollapsibleSection("2. Apariencia Avanzada", false, "sparkles", "adv_appearance");
		if (currentElem) {
			const bmOptions = [
				{ value: "normal", label: "Normal" },
				{ value: "screen", label: "Screen (Trama)" },
				{ value: "multiply", label: "Multiply (Multiplicar)" },
				{ value: "overlay", label: "Overlay (Superponer)" },
				{ value: "difference", label: "Difference (Inversión)" },
			];
			blendSec.content.appendChild(this.createSelectInput("Modo de Fusión (Blend Mode)", currentElem.style?.blendMode || "normal", bmOptions, (bm) => {
				if (!currentElem.style) currentElem.style = {};
				currentElem.style.blendMode = bm as any;
				this.onSync();
				this.updateCanvas();
			}));

			blendSec.content.appendChild(this.createSliderInput("Opacidad", Math.round((currentElem.style?.opacity ?? 1) * 100), 0, 100, "%", (op) => {
				if (!currentElem.style) currentElem.style = {};
				currentElem.style.opacity = op / 100;
				this.onSync();
				this.updateCanvas();
			}));

			blendSec.content.appendChild(this.createSliderInput("Backdrop Blur", currentElem.style?.backdropBlur || 0, 0, 30, "px", (bl) => {
				if (!currentElem.style) currentElem.style = {};
				currentElem.style.backdropBlur = bl;
				this.onSync();
				this.updateCanvas();
			}));
		} else {
			const h = document.createElement("span");
			h.textContent = "Selecciona un elemento para modificar su modo de mezcla y desenfoque.";
			h.style.cssText = `font-size:10px; color:${StudioTokens.colors.textMuted};`;
			blendSec.content.appendChild(h);
		}
		wrap.appendChild(blendSec.box);

		// 3. Animación Avanzada (adv_animation)
		const tlSec = this.createCollapsibleSection("3. Animación Avanzada", false, "timeline", "adv_animation");
		const tlDesc = document.createElement("p");
		tlDesc.style.cssText = `margin:0; font-size:10px; color:${StudioTokens.colors.textSecondary}; line-height:1.4;`;
		tlDesc.textContent = "Acceso directo a la suite de animación cinemática multipista y curvas Bézier:";
		tlSec.content.appendChild(tlDesc);

		const tlBtn = document.createElement("button");
		tlBtn.type = "button";
		tlBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderNormal}; color:${StudioTokens.colors.textPrimary}; padding:7px; border-radius:4px; font-size:11px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;`;
		tlBtn.innerHTML = `${renderStudioIcon("timeline", 13, StudioTokens.colors.accent)} <span>Abrir Timeline Multipista</span>`;
		tlBtn.onclick = () => {
			this.setLayoutPreset("timeline");
			this.setWorkspaceMode("animate");
		};

		const graphBtn = document.createElement("button");
		graphBtn.type = "button";
		graphBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderNormal}; color:${StudioTokens.colors.textPrimary}; padding:7px; border-radius:4px; font-size:11px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;`;
		graphBtn.innerHTML = `${renderStudioIcon("bezier", 13, StudioTokens.colors.accent)} <span>Abrir Graph Editor Bézier</span>`;
		graphBtn.onclick = () => {
			this.setLayoutPreset("timeline");
			this.setTimelineViewMode("graph");
		};

		tlSec.content.append(tlBtn, graphBtn);
		wrap.appendChild(tlSec.box);

		// 4. Datos y Lógica (adv_data)
		const tokSec = this.createCollapsibleSection("4. Datos y Lógica", false, "help", "adv_data");
		const tokDesc = document.createElement("p");
		tokDesc.style.cssText = `margin:0; font-size:10px; color:${StudioTokens.colors.textSecondary}; line-height:1.4;`;
		tokDesc.textContent = "Tokens dinámicos de telemetría con inserción directa en la capa de texto seleccionada:";
		tokSec.content.appendChild(tokDesc);

		const tokensList = [
			{ t: "{killer_name}", d: "Nombre del atacante o jugador asesino" },
			{ t: "{killer_weapon}", d: "Arma o causa de daño causante" },
			{ t: "{damage_dealt}", d: "Cantidad de daño recibido" },
			{ t: "{survival_time}", d: "Tiempo total de supervivencia" },
		];

		tokensList.forEach((it) => {
			const row = document.createElement("div");
			row.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderSubtle}; border-radius:4px; padding:6px 8px; display:flex; justify-content:space-between; align-items:center; font-size:10px;`;

			const left = document.createElement("div");
			left.style.cssText = "display:flex; flex-direction:column;";
			left.innerHTML = `<code style="color:${StudioTokens.colors.accent}; font-weight:700;">${it.t}</code><span style="color:${StudioTokens.colors.textMuted}; font-size:9px;">${it.d}</span>`;
			row.appendChild(left);

			const insBtn = document.createElement("button");
			insBtn.type = "button";
			insBtn.textContent = "+ Insertar";
			insBtn.title = "Insertar token en el texto del elemento seleccionado";
			insBtn.style.cssText = `background:${StudioTokens.colors.surface2}; border:1px solid ${StudioTokens.colors.borderNormal}; color:${StudioTokens.colors.accent}; font-size:10px; padding:3px 7px; border-radius:3px; cursor:pointer; font-weight:600;`;
			insBtn.onclick = () => {
				if (currentElem) {
					this.recordHistory();
					currentElem.content = (currentElem.content || "") + " " + it.t;
					this.hasUnsavedChanges = true;
					this.onSync();
					this.updateCanvas();
					this.updatePropertiesPanel();
				}
			};
			row.appendChild(insBtn);
			tokSec.content.appendChild(row);
		});

		if (currentElem) {
			const condNote = document.createElement("span");
			condNote.textContent = "Condiciones de activación según causa de muerte:";
			condNote.style.cssText = `font-size:10px; color:${StudioTokens.colors.textMuted}; margin-top:6px;`;
			tokSec.content.appendChild(condNote);

			const causesWrap = document.createElement("div");
			causesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
			const causes: DeathCause[] = ["damage", "fall", "logic", "vehicle"];
			const elemCauses = new Set(currentElem.conditions?.causes || []);
			causes.forEach((cause) => {
				const badge = document.createElement("button");
				badge.type = "button";
				const isActive = elemCauses.size === 0 || elemCauses.has(cause);
				badge.style.cssText = `
					background: ${isActive ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface3};
					border: 1px solid ${isActive ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};
					color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
					font-size: 10px;
					padding: 3px 8px;
					border-radius: 4px;
					cursor: pointer;
				`;
				badge.textContent = cause.toUpperCase();
				badge.onclick = () => {
					this.recordHistory();
					if (!currentElem.conditions) currentElem.conditions = {};
					let arr = currentElem.conditions.causes ? [...currentElem.conditions.causes] : [];
					if (arr.includes(cause)) {
						arr = arr.filter((c) => c !== cause);
					} else {
						arr.push(cause);
					}
					currentElem.conditions.causes = arr.length > 0 ? arr : undefined;
					this.hasUnsavedChanges = true;
					this.onSync();
					this.renderAdvancedTab();
				};
				causesWrap.appendChild(badge);
			});
			tokSec.content.appendChild(causesWrap);

			const statesNote = document.createElement("span");
			statesNote.textContent = "Filtrar por estado de la partida:";
			statesNote.style.cssText = `font-size:10px; color:${StudioTokens.colors.textMuted}; margin-top:8px;`;
			tokSec.content.appendChild(statesNote);

			const statesWrap = document.createElement("div");
			statesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
			const statesList: Array<"respawn" | "last_life" | "game_over" | "spectator"> = ["respawn", "last_life", "game_over", "spectator"];
			const elemStates = new Set(currentElem.conditions?.states || []);
			const stateLabels: Record<string, string> = {
				respawn: "RESPAWN",
				last_life: "ÚLTIMA VIDA",
				game_over: "GAME OVER",
				spectator: "ESPECTADOR",
			};
			statesList.forEach((st) => {
				const badge = document.createElement("button");
				badge.type = "button";
				const isActive = elemStates.size === 0 || elemStates.has(st);
				badge.style.cssText = `
					background: ${isActive ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface3};
					border: 1px solid ${isActive ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};
					color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
					font-size: 10px;
					padding: 3px 8px;
					border-radius: 4px;
					cursor: pointer;
				`;
				badge.textContent = stateLabels[st] || st.toUpperCase();
				badge.onclick = () => {
					this.recordHistory();
					if (!currentElem.conditions) currentElem.conditions = {};
					let arr = currentElem.conditions.states ? [...currentElem.conditions.states] : [];
					if (arr.includes(st)) {
						arr = arr.filter((s) => s !== st);
					} else {
						arr.push(st);
					}
					currentElem.conditions.states = arr.length > 0 ? arr : undefined;
					this.hasUnsavedChanges = true;
					this.onSync();
					this.renderAdvancedTab();
				};
				statesWrap.appendChild(badge);
			});
			tokSec.content.appendChild(statesWrap);

			const reqNote = document.createElement("span");
			reqNote.textContent = "Requerir datos presentes en contexto:";
			reqNote.style.cssText = `font-size:10px; color:${StudioTokens.colors.textMuted}; margin-top:8px;`;
			tokSec.content.appendChild(reqNote);

			const reqWrap = document.createElement("div");
			reqWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
			const reqList: Array<"killer" | "countdown"> = ["killer", "countdown"];
			const elemReq = new Set(currentElem.conditions?.requireData || []);
			const reqLabels: Record<string, string> = {
				killer: "REQUIERE ASESINO",
				countdown: "REQUIERE CUENTA ATRÁS",
			};
			reqList.forEach((rd) => {
				const badge = document.createElement("button");
				badge.type = "button";
				const isActive = elemReq.has(rd);
				badge.style.cssText = `
					background: ${isActive ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface3};
					border: 1px solid ${isActive ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};
					color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
					font-size: 10px;
					padding: 3px 8px;
					border-radius: 4px;
					cursor: pointer;
				`;
				badge.textContent = reqLabels[rd] || rd.toUpperCase();
				badge.onclick = () => {
					this.recordHistory();
					if (!currentElem.conditions) currentElem.conditions = {};
					let arr = currentElem.conditions.requireData ? [...currentElem.conditions.requireData] : [];
					if (arr.includes(rd)) {
						arr = arr.filter((r) => r !== rd);
					} else {
						arr.push(rd);
					}
					currentElem.conditions.requireData = arr.length > 0 ? arr : undefined;
					this.hasUnsavedChanges = true;
					this.onSync();
					this.renderAdvancedTab();
				};
				reqWrap.appendChild(badge);
			});
			tokSec.content.appendChild(reqWrap);
		}
		wrap.appendChild(tokSec.box);

		// 5. Componentes y Prefabs (adv_prefabs)
		const pfSec = this.createCollapsibleSection("5. Componentes y Prefabs", false, "component", "adv_prefabs");
		const makePfBtn = document.createElement("button");
		makePfBtn.type = "button";
		makePfBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px dashed ${StudioTokens.colors.accent}; color:${StudioTokens.colors.accent}; padding:7px; border-radius:4px; font-size:11px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;`;
		// One concept per composition: Viper Motion compositions reuse with Components (live instances);
		// the legacy prefab library stays for classic screens and for prefabs already saved.
		const makePfBtnUsesComponents = Boolean(this.getV2Motion());
		makePfBtn.innerHTML = `${renderStudioIcon("plus", 13, StudioTokens.colors.accent)} <span>${makePfBtnUsesComponents ? "Crear componente" : "Crear Prefab de Selección"}</span>`;
		makePfBtn.onclick = () => makePfBtnUsesComponents ? this.createMotionComponentFromSelection() : this.createCustomComponentFromSelection();
		pfSec.content.appendChild(makePfBtn);

		const pfList = document.createElement("div");
		pfList.style.cssText = "display: flex; flex-direction: column; gap: 6px; margin-top: 4px;";
		this.customComponents.forEach((comp) => {
			const cCard = document.createElement("div");
			cCard.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderSubtle}; border-radius:4px; padding:6px 8px; display:flex; justify-content:space-between; align-items:center; font-size:11px;`;
			const compLabel = document.createElement("span");
			const compName = document.createElement("strong");
			compName.style.color = StudioTokens.colors.textPrimary;
			compName.textContent = comp.name || "";
			const compCount = document.createElement("span");
			compCount.style.cssText = `font-size:9px; color:${StudioTokens.colors.textMuted};`;
			compCount.textContent = ` (${comp.elements?.length || 0} el.)`;
			compLabel.append(compName, compCount);
			cCard.appendChild(compLabel);
			const instBtn = document.createElement("button");
			instBtn.type = "button";
			instBtn.textContent = "Insertar";
			instBtn.style.cssText = `background:${StudioTokens.colors.accentMuted}; border:1px solid ${StudioTokens.colors.accentBorder}; color:${StudioTokens.colors.accent}; font-size:10px; padding:2px 6px; border-radius:3px; cursor:pointer;`;
			instBtn.onclick = () => this.instantiateCustomComponent(comp.id);
			cCard.appendChild(instBtn);
			pfList.appendChild(cCard);
		});
		pfSec.content.appendChild(pfList);
		wrap.appendChild(pfSec.box);

		this.layersListEl!.appendChild(wrap);
	}

	public playElementQuickPreview(elemId: string) {
		const elem = this.screen.elements?.find((e) => e.id === elemId);
		if (!elem || !this.canvasEl) return;
		const node = this.canvasEl.querySelector(`[data-element-id="${elem.id}"]`) as HTMLElement;
		if (!node) return;

		const anim = elem.animation || {};
		const type = anim.type || "fade";
		const dur = anim.duration || 600;
		const delay = anim.delay || 0;
		const intensity = Math.max(0.2, Math.min(1.5, anim.intensity ?? 1));

		const origTransform = node.style.transform;
		const origOpacity = node.style.opacity;

		if (type === "fade") {
			node.style.opacity = "0";
		} else if (type === "fade_out") {
			node.style.opacity = origOpacity || "1";
		} else if (type === "slide_up") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} translateY(${40 * intensity}px)`;
		} else if (type === "slide_down") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} translateY(${-40 * intensity}px)`;
		} else if (type === "slide_left") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} translateX(40px)`;
		} else if (type === "slide_right") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} translateX(-40px)`;
		} else if (type === "scale_up" || type === "pop") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} scale(${Math.max(0.1, 1 - 0.7 * intensity)})`;
		} else if (type === "rotate_in") {
			node.style.opacity = "0";
			node.style.transform = `${origTransform} rotate(${-90 * intensity}deg) scale(${Math.max(0.3, 1 - 0.5 * intensity)})`;
		} else if (type === "blur_in") {
			node.style.opacity = "0";
			node.style.filter = "blur(12px)";
		}

		void node.offsetWidth; // force reflow

		node.style.transition = `all ${dur}ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`;
		node.style.opacity = type === "fade_out" ? "0" : String(elem.style?.opacity ?? 1);
		node.style.transform = origTransform;
		if (type === "blur_in") {
			node.style.filter = elem.style?.filter || "none";
		}

		setTimeout(() => {
			node.style.transition = "";
			this.updateCanvas();
		}, dur + delay + 50);
	}

	public previewAnimation() {
		const animatedElements = (this.screen.elements || []).filter((element) =>
			element.visible !== false && element.animation && element.animation.type !== "none",
		);
		if (animatedElements.length === 0) {
			if (this.isAdvancedMode) this.setWorkspaceMode("animate");
			else this.setActiveLeftTab("animations");
			return;
		}
		animatedElements.forEach((element) => this.playElementQuickPreview(element.id));
	}

	private renderElementsCatalog() {
		const searchWrap = document.createElement("div");
		searchWrap.style.cssText = `padding: 8px 10px; background: ${StudioTokens.colors.surface1}; border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};`;

		const searchInput = document.createElement("input");
		searchInput.type = "text";
		searchInput.placeholder = "Buscar elemento...";
		searchInput.value = this.elementSearchQuery;
		searchInput.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			padding: 4px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			outline: none;
		`;
		searchInput.oninput = () => {
			this.elementSearchQuery = searchInput.value.toLowerCase();
			this.renderElementsCatalog();
		};
		searchWrap.appendChild(searchInput);
		this.layersListEl!.appendChild(searchWrap);

		const scroll = document.createElement("div");
		scroll.style.cssText = "flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 14px;";

		const categories = [
			{
				title: "TIPOGRAFÍA Y TEXTOS",
				items: [
					{ n: "Título Principal", t: "title", icon: "type" },
					{ n: "Subtítulo / Mensaje", t: "subtitle", icon: "type" },
					{ n: "Texto Libre / Lore", t: "text", icon: "type" },
					{ n: "Insignia / Badge Táctica", t: "badge", icon: "badge" },
					{ n: "Registro de Bajas (Killfeed)", t: "killfeed", icon: "crosshair" },
				],
			},
			{
				title: "FORMAS Y MARCOS",
				items: [
					{ n: "Tarjeta Contenedor (Glass)", t: "container", icon: "square" },
					{ n: "Marco Táctico Agrupador", t: "container", icon: "layout" },
					{ n: "Rectángulo Sólido", t: "shape", s: "rectangle", icon: "square" },
					{ n: "Círculo / Diana", t: "shape", s: "circle", icon: "circle" },
					{ n: "Píldora / Tag", t: "shape", s: "pill", icon: "badge" },
					{ n: "Triángulo Táctico", t: "shape", s: "triangle", icon: "triangle" },
					{ n: "Hexágono Militar", t: "shape", s: "hexagon", icon: "shield" },
					{ n: "Estrella de Rango", t: "shape", s: "star", icon: "star" },
					{ n: "Flecha Direccional", t: "shape", s: "arrow", icon: "arrow-right" },
					{ n: "Esquina Decorativa", t: "shape", s: "corner", icon: "crop" },
					{ n: "Línea Separadora", t: "divider", icon: "sliders" },
				],
			},
			{
				title: "GAMEPLAY Y TELEMETRÍA",
				items: [
					{ n: "Ficha del Asesino", t: "killer_info", icon: "crosshair" },
					{ n: "Estadísticas y Causa", t: "stats", icon: "sliders" },
					{ n: "Vidas Restantes", t: "remaining_lives", icon: "shield" },
					{ n: "Cuenta Regresiva", t: "respawn_countdown", icon: "timeline" },
					{ n: "Botón de Acción", t: "action_button", icon: "check" },
					{ n: "Barra de Progreso", t: "progress_bar", icon: "loader" },
					{ n: "Temporizador Radial", t: "radial_timer", icon: "timeline" },
					{ n: "Tarjeta del Asesino", t: "killer_card", icon: "crosshair" },
					{ n: "Puesto Final", t: "placement", icon: "star" },
					{ n: "Efecto / Superposición", t: "effect_overlay", icon: "sparkles" },
				],
			},
		];

		categories.forEach((cat) => {
			const filtered = cat.items.filter((i) => !this.elementSearchQuery || i.n.toLowerCase().includes(this.elementSearchQuery));
			if (filtered.length === 0) return;

			const section = document.createElement("div");
			section.style.cssText = "display: flex; flex-direction: column; gap: 6px;";

			const header = document.createElement("span");
			header.textContent = cat.title;
			header.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
			section.appendChild(header);

			const grid = document.createElement("div");
			grid.style.cssText = "display: grid; grid-template-columns: repeat(2, 1fr); grid-gap: 6px;";

			filtered.forEach((item) => {
				const card = document.createElement("button");
				card.type = "button";
				const allowed = this.isElementTypeAllowedInMotion(item.t);
				card.draggable = allowed;
				card.style.cssText = `
					background: ${StudioTokens.colors.surface2};
					border: 1px solid ${StudioTokens.colors.borderSubtle};
					border-radius: ${StudioTokens.radii.sm};
					padding: 8px 6px;
					display: flex;
					flex-direction: column;
					align-items: center;
					text-align: center;
					gap: 4px;
					cursor: grab;
					font: inherit;
					color: inherit;
					transition: ${StudioTokens.transitions.fast};
				`;
				if (this.applyMotionElementTypeGuard(card, item.t)) {
					card.ondragstart = (e) => {
						e.dataTransfer?.setData("text/plain", JSON.stringify({ type: item.t, shapeType: item.s, name: item.n }));
					};
					card.onmouseenter = () => {
						card.style.borderColor = StudioTokens.colors.accent;
						card.style.background = StudioTokens.colors.surface3;
					};
					card.onmouseleave = () => {
						card.style.borderColor = StudioTokens.colors.borderSubtle;
						card.style.background = StudioTokens.colors.surface2;
					};
					card.onclick = () => {
						this.addElement(item.t as any, item.n, item.s as any);
					};
				}

				const iconEl = document.createElement("span");
				iconEl.innerHTML = renderStudioIcon(item.icon as any, 16, StudioTokens.colors.textSecondary);

				const nameEl = document.createElement("span");
				nameEl.textContent = item.n;
				nameEl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textPrimary}; line-height: 1.2;`;

				card.append(iconEl, nameEl);
				grid.appendChild(card);
			});

			section.appendChild(grid);
			scroll.appendChild(section);
		});

		this.layersListEl!.appendChild(scroll);
	}

	private renderBackgroundsManagerTab() {
		if (!this.layersListEl) return;
		if (!this.isAdvancedMode) {
			this.renderSimpleBackgroundsTab();
			return;
		}
		this.backgroundManager.renderSidebarPanel(
			this.layersListEl,
			this.screen.background || {},
			(newBg) => {
				this.recordHistory();
				this.screen.background = newBg;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updateCanvas();
			}
		);
	}

	private createCanvasColumn(): HTMLElement {
		const col = document.createElement("div");
		col.style.cssText = "flex: 1; display: flex; flex-direction: column; overflow: hidden; position: relative;";

		// Canvas Viewport & Wrapper - Reclaims full height without stacked subBar (Studio 4.4 Protagonist Canvas)
		this.canvasViewport = document.createElement("div");
		this.canvasViewport.className = "studio-canvas-viewport";
		this.canvasViewport.style.cssText = "flex: 1; position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #07090c;";

		this.canvasWrapper = document.createElement("div");
		this.canvasWrapper.className = "studio-canvas-wrapper";
		this.canvasWrapper.style.cssText = "position: relative; transition: transform 0.05s ease-out;";

		// Pan & Zoom events
		this.canvasViewport.onmousedown = (e) => {
			if (e.button === 1 || this.activeCanvasTool === "hand" || this.spacePressed) {
				this.isPanning = true;
				this.panStartX = e.clientX - this.canvasPanX;
				this.panStartY = e.clientY - this.canvasPanY;
				if (this.canvasViewport) this.canvasViewport.style.cursor = "grabbing";
				e.preventDefault();
				return;
			}
			if (e.target === this.canvasViewport || e.target === this.canvasWrapper) {
				this.selectElement(null);
				this.startMarqueeSelection(e);
			}
		};

		// The canvas can be rebuilt (dock windows, workspaces): never stack window listeners.
		if (this.canvasPanMoveHandler) window.removeEventListener("mousemove", this.canvasPanMoveHandler);
		if (this.canvasPanUpHandler) window.removeEventListener("mouseup", this.canvasPanUpHandler);
		this.canvasPanMoveHandler = (e) => {
			if (this.isPanning && this.canvasWrapper) {
				this.canvasPanX = e.clientX - this.panStartX;
				this.canvasPanY = e.clientY - this.panStartY;
				this.recalculateCanvasFit();
			}
		};
		window.addEventListener("mousemove", this.canvasPanMoveHandler);

		this.canvasPanUpHandler = () => {
			if (this.isPanning) {
				this.isPanning = false;
				if (this.canvasViewport) {
					this.canvasViewport.style.cursor = this.activeCanvasTool === "hand" ? "grab" : "default";
				}
			}
		};
		window.addEventListener("mouseup", this.canvasPanUpHandler);

		// Wheel Zoom
		this.canvasViewport.onwheel = (e) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
				const delta = e.deltaY < 0 ? 0.05 : -0.05;
				this.zoomLevel = Math.max(0.25, Math.min(3.0, this.zoomLevel + delta));
				this.recalculateCanvasFit();
			}
		};

		// The Core Scaled Canvas
		this.canvasEl = document.createElement("div");
		this.canvasEl.id = "viper-studio-canvas";
		this.canvasEl.style.cssText = `
			position: relative;
			background: #090b0e;
			border: 1px solid #1a2230;
			box-shadow: 0 12px 40px rgba(0, 0, 0, 0.7);
			overflow: hidden;
			user-select: none;
		`;

		// Drag & Drop onto Canvas
		this.canvasEl.ondragover = (e) => e.preventDefault();
		this.canvasEl.ondrop = (e) => this.handleCanvasDrop(e);

		// Allow selecting and dragging layers while paused in animation view (t > 0)
		this.canvasEl.onmousedown = (e) => {
			if (e.button !== 0 || this.activeCanvasTool === "hand" || this.spacePressed) return;
			if (this.isPlayingSequence) return;
			if (!this.isCanvasAnimationView && this.canvasSpatialScene) {
				const layerId = this.canvasSpatialScene.pick(e.clientX, e.clientY);
				if (layerId) {
					e.stopPropagation();
					this.selectElement(layerId, e.shiftKey || e.ctrlKey);
					if (!this.screen.elements?.find(element => element.id === layerId)?.locked) this.startSpatialCanvasDrag(e, layerId);
					return;
				}
			}
			if (!this.isCanvasAnimationView || this.timelineCurrentTime <= 0 || !this.canvasEl) return;

			const nodes = Array.from(this.canvasEl.querySelectorAll<HTMLElement>("[data-element-id]"));
			let hitElem: DeathScreenElement | null = null;
			for (let i = nodes.length - 1; i >= 0; i--) {
				const node = nodes[i]!;
				const rect = node.getBoundingClientRect();
				if (rect.width <= 0 || rect.height <= 0) continue;
				if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
					const id = node.dataset.elementId;
					const found = id ? (this.screen.elements || []).find((item) => item.id === id) : undefined;
					if (found && found.visible !== false) {
						hitElem = found;
						break;
					}
				}
			}
			if (!hitElem) return;
			e.stopPropagation();
			if (!this.selectedElementIds.has(hitElem.id)) {
				this.selectElement(hitElem.id, e.shiftKey || e.ctrlKey);
			}
			if (!hitElem.locked) {
				this.startElementDrag(e, hitElem);
			}
		};

		this.canvasWrapper.appendChild(this.canvasEl);
		this.canvasViewport.appendChild(this.canvasWrapper);

		// Floating Canvas Controls (Studio 4.4 Protagonist Overlay)
		this.canvasViewport.appendChild(this.createFloatingCanvasControls());

		// Floating Contextual Action Bar (Studio 4.4 Quick Actions on Canvas Selection)
		this.contextualActionBarEl = this.createContextualActionBar();
		this.canvasViewport.appendChild(this.contextualActionBarEl);

		// Floating Test Mode Exit Banner
		this.canvasViewport.appendChild(this.createTestModeExitBanner());

		col.appendChild(this.canvasViewport);
		return col;
	}

	private createFloatingCanvasControls(): HTMLElement {
		const bar = document.createElement("div");
		bar.className = "studio-floating-canvas-controls";
		bar.style.cssText = `
			position: absolute;
			top: 12px;
			left: 14px;
			background: rgba(12, 16, 22, 0.88);
			backdrop-filter: blur(10px);
			-webkit-backdrop-filter: blur(10px);
			border: 1px solid rgba(255, 255, 255, 0.09);
			box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55);
			border-radius: ${StudioTokens.radii.md};
			padding: 4px 8px;
			display: flex;
			align-items: center;
			gap: 6px;
			z-index: 40;
			user-select: none;
		`;
		if (!this.isAdvancedMode) {
			const zoomOut = document.createElement("button");
			zoomOut.type = "button";
			zoomOut.title = "Alejar";
			zoomOut.setAttribute("aria-label", "Alejar lienzo");
			zoomOut.style.cssText = `background:transparent;border:0;color:${StudioTokens.colors.textSecondary};padding:5px 7px;cursor:pointer;`;
			zoomOut.innerHTML = renderStudioIcon("zoom-out", 14);
			zoomOut.onclick = () => { this.zoomLevel = Math.max(0.25, this.zoomLevel - 0.1); this.recalculateCanvasFit(); };
			const fit = document.createElement("button");
			fit.type = "button";
			fit.title = "Ajustar al lienzo";
			fit.textContent = "Ajustar";
			fit.style.cssText = `background:transparent;border:0;color:${StudioTokens.colors.accent};padding:5px 7px;font-size:${StudioTokens.typography.sizeXs};font-weight:600;cursor:pointer;`;
			fit.onclick = () => { this.zoomLevel = 1; this.canvasPanX = 0; this.canvasPanY = 0; this.recalculateCanvasFit(); };
			const zoomIn = document.createElement("button");
			zoomIn.type = "button";
			zoomIn.title = "Acercar";
			zoomIn.setAttribute("aria-label", "Acercar lienzo");
			zoomIn.style.cssText = `background:transparent;border:0;color:${StudioTokens.colors.textSecondary};padding:5px 7px;cursor:pointer;`;
			zoomIn.innerHTML = renderStudioIcon("zoom-in", 14);
			zoomIn.onclick = () => { this.zoomLevel = Math.min(3, this.zoomLevel + 0.1); this.recalculateCanvasFit(); };
			bar.append(zoomOut, fit, zoomIn);
			if (this.onPreviewFullscreen) {
				const realPreview = document.createElement("button");
				realPreview.type = "button";
				realPreview.textContent = "Vista real";
				realPreview.title = "Reproducir la secuencia completa sobre el mundo, con CSS y Viper Motion";
				realPreview.style.cssText = `background:${StudioTokens.colors.accent};color:#090b0e;border:0;border-radius:4px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;`;
				realPreview.onclick = () => this.onPreviewFullscreen?.(this.previewState);
				bar.appendChild(realPreview);
			}
			return bar;
		}

		// Aspect Ratio Select
		const aspectSelect = document.createElement("select");
		aspectSelect.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			padding: 2px 6px;
			border-radius: ${StudioTokens.radii.xs};
			font-size: 11px;
			cursor: pointer;
		`;
		[
			{ v: "desktop", t: "16:9 1080p" },
			{ v: "ultrawide", t: "21:9 Ultrawide" },
			{ v: "tablet", t: "4:3 Tablet" },
			{ v: "mobile", t: "9:16 Vertical" },
		].forEach((opt) => {
			const o = document.createElement("option");
			o.value = opt.v;
			o.textContent = opt.t;
			if (this.previewDevice === opt.v) o.selected = true;
			aspectSelect.appendChild(o);
		});
		aspectSelect.onchange = () => {
			this.previewDevice = aspectSelect.value as any;
			this.recalculateCanvasFit();
		};
		aspectSelect.setAttribute("aria-label", "Proporción de pantalla de la vista previa");
		bar.appendChild(aspectSelect);

		// Reference Backdrop Select
		const bgSelect = document.createElement("select");
		bgSelect.setAttribute("aria-label", "Fondo de referencia del lienzo");
		bgSelect.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			padding: 2px 6px;
			border-radius: ${StudioTokens.radii.xs};
			font-size: 11px;
			cursor: pointer;
		`;
		[
			{ v: "dark", t: "Fondo Oscuro" },
			{ v: "checker", t: "Transparencia" },
			{ v: "cyberpunk", t: "Escenario Ciberpunk" },
			{ v: "hangar", t: "Hangar Espacial" },
		].forEach((bg) => {
			const opt = document.createElement("option");
			opt.value = bg.v;
			opt.textContent = bg.t;
			if (this.canvasBackdropMode === bg.v) opt.selected = true;
			bgSelect.appendChild(opt);
		});
		bgSelect.onchange = () => {
			this.canvasBackdropMode = bgSelect.value as any;
			this.updateCanvas();
		};
		bar.appendChild(bgSelect);

		// Separator
		const sep1 = document.createElement("div");
		sep1.style.cssText = "width: 1px; height: 16px; background: rgba(255,255,255,0.12); margin: 0 2px;";
		bar.appendChild(sep1);

		// Zoom Group
		const zoomGroup = document.createElement("div");
		zoomGroup.style.cssText = "display: flex; align-items: center; gap: 2px;";

		const zoomOut = document.createElement("button");
		zoomOut.type = "button";
		zoomOut.title = "Alejar Zoom";
		zoomOut.style.cssText = "background:none; border:none; color:#888; padding:3px 5px; cursor:pointer; border-radius:3px; display:flex; align-items:center;";
		zoomOut.innerHTML = renderStudioIcon("zoom-out", 12);
		zoomOut.onclick = () => {
			this.zoomLevel = Math.max(0.25, this.zoomLevel - 0.1);
			this.recalculateCanvasFit();
		};

		const zoomFit = document.createElement("button");
		zoomFit.type = "button";
		zoomFit.title = "Ajustar al Lienzo (Auto-Fit)";
		zoomFit.style.cssText = "background:none; border:none; color:#00d2ff; padding:2px 6px; font-size:10px; font-weight:600; cursor:pointer; border-radius:3px;";
		zoomFit.textContent = "Fit";
		zoomFit.onclick = () => {
			this.zoomLevel = 1.0;
			this.canvasPanX = 0;
			this.canvasPanY = 0;
			this.recalculateCanvasFit();
		};

		const zoom100 = document.createElement("button");
		zoom100.type = "button";
		zoom100.title = "Escala Real 100%";
		zoom100.style.cssText = "background:none; border:none; color:#ccc; padding:2px 5px; font-size:10px; cursor:pointer; border-radius:3px;";
		zoom100.textContent = "100%";
		zoom100.onclick = () => {
			this.zoomLevel = 1.0;
			this.recalculateCanvasFit();
		};

		const zoomIn = document.createElement("button");
		zoomIn.type = "button";
		zoomIn.title = "Acercar Zoom";
		zoomIn.style.cssText = "background:none; border:none; color:#888; padding:3px 5px; cursor:pointer; border-radius:3px; display:flex; align-items:center;";
		zoomIn.innerHTML = renderStudioIcon("zoom-in", 12);
		zoomIn.onclick = () => {
			this.zoomLevel = Math.min(3.0, this.zoomLevel + 0.1);
			this.recalculateCanvasFit();
		};

		const zoomSel = document.createElement("button");
		zoomSel.type = "button";
		zoomSel.title = "Ajustar a Selección";
		zoomSel.style.cssText = "background:none; border:none; color:#888; padding:3px 5px; cursor:pointer; border-radius:3px; display:flex; align-items:center;";
		zoomSel.innerHTML = renderStudioIcon("crop", 12);
		zoomSel.onclick = () => this.zoomToSelection();

		zoomGroup.append(zoomOut, zoomFit, zoom100, zoomIn, zoomSel);
		bar.appendChild(zoomGroup);

		// Separator
		const sep2 = document.createElement("div");
		sep2.style.cssText = "width: 1px; height: 16px; background: rgba(255,255,255,0.12); margin: 0 2px;";
		bar.appendChild(sep2);

		// View Helpers (Snapping, Grid, Safe Area)
		const snapBtn = document.createElement("button");
		snapBtn.type = "button";
		snapBtn.title = "Ajuste Inteligente (Snapping)";
		snapBtn.style.cssText = `
			background: ${this.smartSnappingEnabled ? "rgba(0, 210, 255, 0.15)" : "transparent"};
			border: 1px solid ${this.smartSnappingEnabled ? StudioTokens.colors.accent : "transparent"};
			color: ${this.smartSnappingEnabled ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 6px;
			border-radius: ${StudioTokens.radii.xs};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 4px;
			font-size: 11px;
		`;
		snapBtn.innerHTML = `${renderStudioIcon("magnet", 12)} <span>Ajuste</span>`;
		snapBtn.onclick = () => {
			this.smartSnappingEnabled = !this.smartSnappingEnabled;
			snapBtn.style.background = this.smartSnappingEnabled ? "rgba(0, 210, 255, 0.15)" : "transparent";
			snapBtn.style.borderColor = this.smartSnappingEnabled ? StudioTokens.colors.accent : "transparent";
			snapBtn.style.color = this.smartSnappingEnabled ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
		};

		const gridBtn = document.createElement("button");
		gridBtn.type = "button";
		gridBtn.title = "Cuadrícula Guía";
		gridBtn.style.cssText = `
			background: ${this.showGrid ? "rgba(0, 210, 255, 0.15)" : "transparent"};
			border: 1px solid ${this.showGrid ? StudioTokens.colors.accent : "transparent"};
			color: ${this.showGrid ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 6px;
			border-radius: ${StudioTokens.radii.xs};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 4px;
			font-size: 11px;
		`;
		gridBtn.innerHTML = `${renderStudioIcon("grid", 12)} <span>Cuadrícula</span>`;
		gridBtn.onclick = () => {
			this.showGrid = !this.showGrid;
			if (this.gridOverlayEl) this.gridOverlayEl.style.display = this.showGrid ? "block" : "none";
			gridBtn.style.background = this.showGrid ? "rgba(0, 210, 255, 0.15)" : "transparent";
			gridBtn.style.borderColor = this.showGrid ? StudioTokens.colors.accent : "transparent";
			gridBtn.style.color = this.showGrid ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
		};

		const safeBtn = document.createElement("button");
		safeBtn.type = "button";
		safeBtn.title = "Área Segura 90%";
		safeBtn.style.cssText = `
			background: ${this.showSafeArea ? "rgba(0, 210, 255, 0.15)" : "transparent"};
			border: 1px solid ${this.showSafeArea ? StudioTokens.colors.accent : "transparent"};
			color: ${this.showSafeArea ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 6px;
			border-radius: ${StudioTokens.radii.xs};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 4px;
			font-size: 11px;
		`;
		safeBtn.innerHTML = `${renderStudioIcon("shield", 12)} <span>Safe Area</span>`;
		safeBtn.onclick = () => {
			this.showSafeArea = !this.showSafeArea;
			if (this.safeAreaEl) this.safeAreaEl.style.display = this.showSafeArea ? "block" : "none";
			safeBtn.style.background = this.showSafeArea ? "rgba(0, 210, 255, 0.15)" : "transparent";
			safeBtn.style.borderColor = this.showSafeArea ? StudioTokens.colors.accent : "transparent";
			safeBtn.style.color = this.showSafeArea ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
		};

		bar.append(snapBtn, gridBtn, safeBtn);
		if (this.onPreviewFullscreen) {
			const realPreview = document.createElement("button");
			realPreview.type = "button";
			realPreview.textContent = "Vista real";
			realPreview.title = "Reproducir la secuencia completa sobre el mundo, con CSS y Viper Motion";
			realPreview.style.cssText = `background:${StudioTokens.colors.accent};color:#090b0e;border:0;border-radius:4px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;`;
			realPreview.onclick = () => this.onPreviewFullscreen?.(this.previewState);
			bar.appendChild(realPreview);
		}
		return bar;
	}

	private createContextualActionBar(): HTMLElement {
		const bar = document.createElement("div");
		bar.className = "studio-floating-contextual-bar";
		bar.style.cssText = `
			position: absolute;
			bottom: 20px;
			left: 50%;
			transform: translateX(-50%);
			background: rgba(14, 18, 25, 0.94);
			backdrop-filter: blur(12px);
			-webkit-backdrop-filter: blur(12px);
			border: 1px solid rgba(0, 210, 255, 0.28);
			box-shadow: 0 10px 32px rgba(0, 0, 0, 0.65);
			border-radius: ${StudioTokens.radii.lg};
			padding: 6px 14px;
			display: none;
			align-items: center;
			gap: 8px;
			z-index: 60;
			user-select: none;
			transition: opacity 0.15s ease, transform 0.15s ease;
		`;
		return bar;
	}

	public updateContextualActionBar() {
		if (!this.contextualActionBarEl) return;
		if (!this.isAdvancedMode || this.activeWorkspaceMode === "test" || this.selectedElementIds.size === 0) {
			this.contextualActionBarEl.style.display = "none";
			return;
		}

		this.contextualActionBarEl.innerHTML = "";
		this.contextualActionBarEl.style.display = "flex";

		const sel = this.getSelectedElements();

		if (sel.length === 1) {
			const elem = sel[0];

			// Name & Type Badge
			const badge = document.createElement("div");
			badge.style.cssText = "display: flex; align-items: center; gap: 6px; padding-right: 6px; border-right: 1px solid rgba(255,255,255,0.12);";
			const badgeName = document.createElement("span");
			badgeName.style.cssText = "font-weight: 700; color: #00d2ff; font-size: 11px;";
			badgeName.textContent = elem.name || "";
			const badgeType = document.createElement("span");
			badgeType.style.cssText = "font-size: 9px; color: #8fa3b8; background: rgba(255,255,255,0.08); padding: 2px 5px; border-radius: 3px;";
			badgeType.textContent = studioElementTypeLabel(elem.type);
			badge.append(badgeName, badgeType);
			this.contextualActionBarEl.appendChild(badge);

			// Inline Text Edit Button (if text-based)
			const isText = ["title", "subtitle", "text", "badge", "action_button"].includes(elem.type);
			if (isText) {
				const editBtn = document.createElement("button");
				editBtn.type = "button";
				editBtn.title = "Editar Texto en Lienzo (Doble Clic)";
				editBtn.style.cssText = `
					background: ${StudioTokens.colors.surface2};
					border: 1px solid ${StudioTokens.colors.borderSubtle};
					color: ${StudioTokens.colors.textPrimary};
					padding: 4px 8px;
					font-size: 11px;
					border-radius: ${StudioTokens.radii.xs};
					cursor: pointer;
					display: flex;
					align-items: center;
					gap: 4px;
				`;
				editBtn.innerHTML = `${renderStudioIcon("edit", 12, StudioTokens.colors.accent)} <span>Editar</span>`;
				editBtn.onclick = () => {
					const elDom = this.canvasEl?.querySelector(`[data-element-id="${elem.id}"]`) as HTMLElement;
					if (elDom) this.openInlineTextEditor(elem, elDom);
				};
				this.contextualActionBarEl.appendChild(editBtn);
			}

			// Quick Color Palette
			const palWrap = document.createElement("div");
			palWrap.style.cssText = "display: flex; align-items: center; gap: 4px; padding: 0 4px;";
			const colors = ["#ffffff", "#00d2ff", "#ff0055", "#ffd700", "#00ffaa", "#9d4edd"];
			colors.forEach((hex) => {
				const dot = document.createElement("button");
				dot.type = "button";
				dot.title = `Aplicar ${hex}`;
				dot.style.cssText = `width: 16px; height: 16px; border-radius: 50%; background: ${hex}; border: 1px solid rgba(255,255,255,0.3); cursor: pointer; padding: 0;`;
				dot.onclick = () => {
					this.recordHistory();
					if (!elem.style) elem.style = {};
					if (isText) elem.style.color = hex;
					else elem.style.backgroundColor = hex;
					this.hasUnsavedChanges = true;
					this.onSync();
					this.updateCanvas();
				};
				palWrap.appendChild(dot);
			});
			this.contextualActionBarEl.appendChild(palWrap);

			// Action Buttons (Duplicate, Delete, Preview Anim)
			const sep = document.createElement("div");
			sep.style.cssText = "width: 1px; height: 16px; background: rgba(255,255,255,0.12); margin: 0 2px;";
			this.contextualActionBarEl.appendChild(sep);

			const dupBtn = document.createElement("button");
			dupBtn.type = "button";
			dupBtn.title = "Duplicar Capa (Ctrl+D)";
			dupBtn.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; color: ${StudioTokens.colors.textPrimary}; padding: 4px 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 4px; font-size: 11px;`;
			dupBtn.innerHTML = `${renderStudioIcon("copy", 12)} <span>Duplicar</span>`;
			dupBtn.onclick = () => this.duplicateElement(elem.id);
			this.contextualActionBarEl.appendChild(dupBtn);

			const repeatBtn = document.createElement("button");
			repeatBtn.type = "button";
			repeatBtn.className = "studio-repeat-layer-btn";
			repeatBtn.title = "Repetir capa en círculo, rejilla o línea";
			repeatBtn.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; color: ${StudioTokens.colors.textPrimary}; padding: 4px 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 4px; font-size: 11px;`;
			repeatBtn.textContent = "Repetir…";
			repeatBtn.onclick = (ev) => {
				ev.stopPropagation();
				if (this.getV2Motion()) {
					this.openRepeatLayerPopover(repeatBtn, elem.id);
					return;
				}
				this.openViperMotionConfirmDialog("repetir esta capa", () => {
					const freshAnchor = this.contextualActionBarEl?.querySelector<HTMLElement>(".studio-repeat-layer-btn")
						?? this.contextualActionBarEl
						?? repeatBtn;
					this.openRepeatLayerPopover(freshAnchor, elem.id);
				});
			};
			this.contextualActionBarEl.appendChild(repeatBtn);

			const animBtn = document.createElement("button");
			animBtn.type = "button";
			animBtn.title = "Previsualizar Animación";
			animBtn.style.cssText = `background: ${StudioTokens.colors.surface3}; border: 1px solid ${StudioTokens.colors.accentBorder}; color: ${StudioTokens.colors.accent}; padding: 4px 7px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 4px; font-size: 11px;`;
			animBtn.innerHTML = `${renderStudioIcon("sparkles", 12, StudioTokens.colors.accent)} <span>Animar</span>`;
			animBtn.onclick = () => this.playElementQuickPreview(elem.id);
			this.contextualActionBarEl.appendChild(animBtn);

			this.contextualActionBarEl.appendChild(this.createCodeTriggerButton(elem.id, null, "bar"));

			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.title = "Eliminar Capa (Del)";
			delBtn.style.cssText = "background: rgba(255,68,68,0.15); border: 1px solid rgba(255,68,68,0.3); color: #ff6666; padding: 4px 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center;";
			delBtn.innerHTML = renderStudioIcon("trash", 12, "#ff6666");
			delBtn.onclick = () => this.removeElement(elem.id);
			this.contextualActionBarEl.appendChild(delBtn);

		} else if (sel.length > 1) {
			// Multi-selection actions
			const badge = document.createElement("span");
			badge.style.cssText = "font-weight: 700; color: #00d2ff; font-size: 11px; padding-right: 6px; border-right: 1px solid rgba(255,255,255,0.12);";
			badge.textContent = `${sel.length} seleccionados`;
			this.contextualActionBarEl.appendChild(badge);

			const alignTools = [
				{ icon: "align-left", title: "Alinear Izquierda", fn: () => this.alignSelectedElements("left") },
				{ icon: "align-center", title: "Alinear Centro Horizontal", fn: () => this.alignSelectedElements("center-h") },
				{ icon: "align-right", title: "Alinear Derecha", fn: () => this.alignSelectedElements("right") },
				{ icon: "align-top", title: "Alinear Arriba", fn: () => this.alignSelectedElements("top") },
				{ icon: "align-middle", title: "Alinear Centro Vertical", fn: () => this.alignSelectedElements("center-v") },
				{ icon: "align-bottom", title: "Alinear Abajo", fn: () => this.alignSelectedElements("bottom") },
				{ icon: "distribute-h", title: "Distribuir Horizontalmente", fn: () => this.distributeSelectedElements("h") },
				{ icon: "distribute-v", title: "Distribuir Verticalmente", fn: () => this.distributeSelectedElements("v") },
				{ icon: "group", title: "Agrupar (Ctrl+G)", fn: () => this.groupSelectedElements() },
			];

			alignTools.forEach((tool) => {
				const tb = document.createElement("button");
				tb.type = "button";
				tb.title = tool.title;
				tb.style.cssText = "background:none; border:none; color:" + StudioTokens.colors.textSecondary + "; padding:3px 5px; cursor:pointer; border-radius:3px; display:flex; align-items:center;";
				tb.innerHTML = renderStudioIcon(tool.icon as any, 12);
				tb.onclick = () => tool.fn();
				this.contextualActionBarEl!.appendChild(tb);
			});
			if (this.getV2Motion()) {
				const componentBtn = document.createElement("button");
				componentBtn.type = "button";
				componentBtn.textContent = "Crear componente";
				componentBtn.title = "Convertir las capas seleccionadas en un componente reutilizable";
				componentBtn.style.cssText = "background:rgba(0,210,255,.12);border:1px solid rgba(0,210,255,.35);color:#00d2ff;padding:4px 7px;border-radius:4px;cursor:pointer;font-size:11px;";
				componentBtn.onclick = () => this.createMotionComponentFromSelection();
				this.contextualActionBarEl!.appendChild(componentBtn);
			}

			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.title = "Eliminar Selección (Del)";
			delBtn.style.cssText = "background: rgba(255,68,68,0.15); border: 1px solid rgba(255,68,68,0.3); color: #ff6666; padding: 4px 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; margin-left: 4px;";
			delBtn.innerHTML = renderStudioIcon("trash", 12, "#ff6666");
			delBtn.onclick = () => this.deleteSelectedElements();
			this.contextualActionBarEl.appendChild(delBtn);
		}
	}

	private createTestModeExitBanner(): HTMLElement {
		const banner = document.createElement("div");
		banner.className = "studio-test-mode-exit-banner";
		const isTest = this.activeWorkspaceMode === "test";
		banner.style.cssText = `
			position: absolute;
			top: 14px;
			left: 50%;
			transform: translateX(-50%);
			background: rgba(9, 13, 20, 0.92);
			backdrop-filter: blur(10px);
			-webkit-backdrop-filter: blur(10px);
			border: 1px solid ${StudioTokens.colors.accent};
			box-shadow: 0 4px 20px rgba(0, 210, 255, 0.25);
			border-radius: ${StudioTokens.radii.pill};
			padding: 6px 16px;
			display: ${isTest ? "flex" : "none"};
			align-items: center;
			gap: 12px;
			z-index: 80;
			user-select: none;
			font-size: 11px;
			color: ${StudioTokens.colors.textPrimary};
		`;

		banner.innerHTML = `
			<div style="display:flex; align-items:center; gap:6px;">
				${renderStudioIcon("play", 13, StudioTokens.colors.accent)}
				<span>Modo Probar Activo — Presiona <strong style="color:${StudioTokens.colors.accent};">ESC</strong> para volver a Diseñar</span>
			</div>
		`;

		const exitBtn = document.createElement("button");
		exitBtn.type = "button";
		exitBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #07090c;
			border: none;
			padding: 3px 10px;
			border-radius: ${StudioTokens.radii.xs};
			font-size: 10px;
			font-weight: 700;
			cursor: pointer;
		`;
		exitBtn.textContent = "Salir a Diseñar";
		exitBtn.onclick = () => this.setWorkspaceMode("design");
		banner.appendChild(exitBtn);

		return banner;
	}

	private handleCanvasDrop(e: DragEvent) {
		e.preventDefault();
		if (!this.canvasEl) return;
		const raw = e.dataTransfer?.getData("text/plain");
		if (!raw) return;

		const rect = this.canvasEl.getBoundingClientRect();
		const dropX = Math.round(((e.clientX - rect.left) / rect.width) * 100);
		const dropY = Math.round(((e.clientY - rect.top) / rect.height) * 100);

		try {
			const data = JSON.parse(raw);
			if (data.customComponentId) {
				this.instantiateCustomComponent(data.customComponentId, dropX, dropY);
				return;
			}
			if (data.type) {
				if (!this.isElementTypeAllowedInMotion(data.type)) {
					this.setStatusMessage("No disponible en composiciones Viper Motion");
					return;
				}
				const elem = this.addElement(data.type, data.name, data.shapeType);
				elem.x = dropX;
				elem.y = dropY;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updateAll();
			}
		} catch (err) {
			console.warn("Could not parse drag drop data", err);
		}
	}

	public recalculateCanvasFit() {
		if (!this.canvasViewport || !this.canvasEl || !this.canvasWrapper) return;

		const viewW = this.canvasViewport.clientWidth;
		const viewH = this.canvasViewport.clientHeight;
		if (viewW <= 0 || viewH <= 0) return;

		let targetAspect = 16 / 9;
		if (this.previewDevice === "ultrawide") targetAspect = 21 / 9;
		else if (this.previewDevice === "tablet") targetAspect = 4 / 3;
		else if (this.previewDevice === "mobile") targetAspect = 9 / 16;

		// Maximum utilization of viewport (>88%)
		const padding = 32;
		const availW = Math.max(100, viewW - padding * 2);
		const availH = Math.max(100, viewH - padding * 2);

		let canvasW = availW;
		let canvasH = canvasW / targetAspect;

		if (canvasH > availH) {
			canvasH = availH;
			canvasW = canvasH * targetAspect;
		}

		canvasW = Math.round(canvasW);
		canvasH = Math.round(canvasH);

		this.canvasEl.style.width = `${canvasW}px`;
		this.canvasEl.style.height = `${canvasH}px`;
		this.updateCanvas();

		this.canvasWrapper.style.transform = `translate(${this.canvasPanX}px, ${this.canvasPanY}px) scale(${this.zoomLevel})`;
		this.fitCanvasPreviewStage();
		this.updateStatusBar();
	}

	// --- 4. UPDATE CANVAS CONTENTS & GIZMOS ---
	public updateCanvas() {
		if (!this.canvasEl) return;
		this.spatialCanvasControlsEl?.remove();
		this.spatialCanvasControlsEl = null;
		if (this.canvasPreviewContainerEl && this.canvasPreviewContainerEl.parentElement === this.canvasEl) {
			this.canvasEl.removeChild(this.canvasPreviewContainerEl);
		}
		this.canvasCubeScene?.dispose();
		this.canvasCubeScene = null;
		for (const renderer of this.canvasPrecompRenderers.splice(0)) renderer.dispose();
		const canvasMotion = this.screen.motion as MotionComposition | undefined;
		const spatialSignature = !this.isCanvasAnimationView && canvasMotion?.layers?.some((layer) => layer.spatial)
			? JSON.stringify({ scene: canvasMotion.spatialScene, layers: canvasMotion.layers.filter((layer) => layer.spatial).map((layer) => ({ id: layer.id, x: layer.x, y: layer.y, spatial: layer.spatial })) })
			: "";
		const canUpdateSpatial = spatialSignature && this.canvasSpatialScene && canvasMotion && (spatialSignature === this.canvasSpatialSignature || this.canvasSpatialScene.updateComposition(canvasMotion));
		const retainedSpatialHost = canUpdateSpatial ? this.canvasEl.querySelector<HTMLElement>(".viper-motion-spatial-scene") : null;
		retainedSpatialHost?.remove();
		if (retainedSpatialHost) this.canvasSpatialSignature = spatialSignature;
		else {
			this.canvasSpatialScene?.dispose();
			this.canvasSpatialScene = null;
			this.canvasSpatialSignature = "";
		}
		this.canvasEl.innerHTML = "";
		this.canvasEl.id = "viper-motion-preview";
		for (const prop of this.canvasMotionParamProps) {
			this.canvasEl.style.removeProperty(prop);
		}
		this.canvasMotionParamProps = [];
		for (const [id, param] of Object.entries(canvasMotion?.params ?? {})) {
			const value = param.type === "font" ? MOTION_FONTS[String(param.value)] : String(param.value);
			if (value !== undefined) {
				const propName = `--vm-${id}`;
				this.canvasEl.style.setProperty(propName, value);
				this.canvasMotionParamProps.push(propName);
			}
		}

		// 1. Reference Backdrop
		this.canvasBgLayer = document.createElement("div");
		this.canvasBgLayer.className = "studio-canvas-backdrop";
		this.canvasBgLayer.style.cssText = "position: absolute; inset: 0; pointer-events: none; z-index: 0;";

		if (this.canvasBackdropMode === "checker") {
			this.canvasBgLayer.style.background = "repeating-conic-gradient(#141824 0% 25%, #0a0d14 0% 50%) 50% / 16px 16px";
		} else if (this.canvasBackdropMode === "cyberpunk") {
			this.canvasBgLayer.style.background = "linear-gradient(135deg, #091322 0%, #032030 45%, #2a0822 100%)";
		} else if (this.canvasBackdropMode === "hangar") {
			this.canvasBgLayer.style.background = "linear-gradient(180deg, #050b14 0%, #091a30 70%, #152233 100%)";
		} else {
			// Dark Studio / Screen Background
			const bg = this.screen.background;
			if (bg?.type === "viper_cubes" || bg?.cubeEnvironment) {
				this.canvasBgLayer.style.background = "linear-gradient(180deg,#071019 0%,#050812 100%)";
			} else if (bg && (bg.type === "image" || bg.type === "animated") && sanitizeImageUrl(bg.imageUrl)) {
				this.canvasBgLayer.style.backgroundImage = `url("${sanitizeImageUrl(bg.imageUrl)}")`;
				this.canvasBgLayer.style.backgroundSize = bg.imageFit || "cover";
				this.canvasBgLayer.style.backgroundPosition = bg.imagePosition || "center";
			} else if (bg && (bg.type === "gradient" || (bg.type === "animated" && bg.gradient) || bg.gradient)) {
				this.canvasBgLayer.style.background = bg.gradient || "radial-gradient(circle at center, #1a0b12 0%, #06080c 100%)";
			} else {
				this.canvasBgLayer.style.background = this.screen.backgroundColor || bg?.color || "#090b0e";
			}
		}
		this.canvasEl.appendChild(this.canvasBgLayer);
		if (!this.isCanvasAnimationView && canvasMotion?.layers?.some((layer) => layer.spatial)) {
			const host = retainedSpatialHost || document.createElement("div");
			host.className = "viper-motion-spatial-scene";
			host.style.cssText = "position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden";
			this.canvasEl.appendChild(host);
			if (!retainedSpatialHost) {
				try { this.canvasSpatialScene = createSpatialCompositionScene(host, canvasMotion); this.canvasSpatialSignature = spatialSignature; }
				catch (error) { host.remove(); console.warn("[Viper Motion] Vista espacial no disponible:", error); }
			}
			this.canvasSpatialScene?.setSelected(canvasMotion.layers.find(layer => layer.spatial && this.selectedElementIds.has(layer.id))?.id ?? null);
		}
		if (this.canvasBackdropMode === "dark" && this.screen.background?.animation?.enabled && this.screen.background.animation.type === "voxel_cubes") {
			const motion = this.screen.motion as MotionComposition | undefined;
			const ambientStart = this.getAmbientPhaseStart(motion);
			this.canvasCubeScene = createDeathCubeScene(motion?.backgroundScene, Boolean(this.screen.accessibility?.reduceMotion));
			this.canvasBgLayer.appendChild(this.canvasCubeScene.element);
			this.canvasCubeScene.play(motion?.backgroundTimeline || [], false, { labels: motion?.labels, ambientStart });
			this.canvasCubeScene.seek(this.timelineCurrentTime, !this.isPlayingSequence);
		}
		const motionCss = this.screen.customCss || (this.screen.motion as MotionComposition | undefined)?.css;
		if (motionCss) {
			const checked = validateMotionCss(motionCss);
			if (!checked.errors.length) {
				const style = document.createElement("style");
				style.textContent = checked.css.replaceAll("#viper-death-screen", "#viper-motion-preview");
				this.canvasEl.appendChild(style);
			}
		}
		// Procedural pattern overlay (scanlines, grid, dots, vignette, voronoi)
		const bgConfig = this.screen.background;
		if (bgConfig?.pattern && bgConfig.pattern !== "none") {
			const patEl = document.createElement("div");
			patEl.className = "studio-canvas-pattern";
			patEl.style.cssText = "position: absolute; inset: 0; pointer-events: none; z-index: 1;";
			if (bgConfig.pattern === "scanlines") {
				patEl.style.background = "repeating-linear-gradient(0deg, rgba(0,0,0,0.3) 0px, rgba(0,0,0,0.3) 1px, transparent 1px, transparent 3px)";
			} else if (bgConfig.pattern === "grid") {
				patEl.style.backgroundImage = "linear-gradient(to right, rgba(0,210,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,210,255,0.12) 1px, transparent 1px)";
				patEl.style.backgroundSize = "24px 24px";
			} else if (bgConfig.pattern === "dots") {
				patEl.style.backgroundImage = "radial-gradient(circle, rgba(255,255,255,0.18) 1px, transparent 1px)";
				patEl.style.backgroundSize = "18px 18px";
			} else if (bgConfig.pattern === "vignette") {
				patEl.style.background = "radial-gradient(circle at center, transparent 30%, rgba(0,0,0,0.85) 100%)";
			} else if (bgConfig.pattern === "voronoi") {
				patEl.style.background = "radial-gradient(circle at 20% 30%, rgba(0,210,255,0.15) 0%, transparent 40%), radial-gradient(circle at 80% 70%, rgba(255,0,85,0.12) 0%, transparent 40%)";
			}
			this.canvasEl.appendChild(patEl);
		}

		// Procedural tactical vignette
		const vignetteAmount = typeof bgConfig?.vignette === "number" ? bgConfig.vignette : (bgConfig?.vignette ? 35 : 0);
		if (vignetteAmount > 0) {
			const vigEl = document.createElement("div");
			vigEl.className = "studio-canvas-vignette";
			vigEl.style.cssText = `
				position: absolute;
				inset: 0;
				background: radial-gradient(circle at center, transparent ${Math.max(10, 100 - vignetteAmount)}%, rgba(0,0,0,${vignetteAmount / 100}) 100%);
				pointer-events: none;
				z-index: 1;
			`;
			this.canvasEl.appendChild(vigEl);
		}

		// Background overlay tint for text readability
		const overlayEl = document.createElement("div");
		overlayEl.style.cssText = `
			position: absolute;
			inset: 0;
			background: ${this.screen.background?.overlayColor || "rgba(0,0,0,0.4)"};
			opacity: ${this.screen.background?.overlayOpacity ?? 0.4};
			pointer-events: none;
			z-index: 1;
		`;
		this.canvasEl.appendChild(overlayEl);

		// 2. Safe Area Box
		this.safeAreaEl = document.createElement("div");
		this.safeAreaEl.style.cssText = `
			position: absolute;
			top: 5%;
			left: 5%;
			width: 90%;
			height: 90%;
			border: 1px dashed rgba(0, 210, 255, 0.25);
			pointer-events: none;
			z-index: 2;
			display: ${this.showSafeArea ? "block" : "none"};
		`;
		this.canvasEl.appendChild(this.safeAreaEl);

		// 3. Grid Overlay
		this.gridOverlayEl = document.createElement("div");
		this.gridOverlayEl.style.cssText = `
			position: absolute;
			inset: 0;
			background-size: 20px 20px;
			background-image: linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
			pointer-events: none;
			z-index: 3;
			display: ${this.showGrid ? "block" : "none"};
		`;
		this.canvasEl.appendChild(this.gridOverlayEl);

		// 4. Render Death Screen Elements
		const elements = this.screen.elements || [];
		const sorted = [...elements].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
		const previewScale = Math.min(1,
			(this.canvasEl.clientWidth || window.innerWidth) / Math.max(1, window.innerWidth),
			(this.canvasEl.clientHeight || window.innerHeight) / Math.max(1, window.innerHeight));

		sorted.forEach((elem) => {
			if (elem.visible === false) return;

			const node = document.createElement("div");
			node.dataset.elementId = elem.id;
			const isSelected = this.selectedElementIds.has(elem.id);
			const s = elem.style || {};

			node.style.cssText = `
				position: absolute;
				left: ${elem.x}%;
				top: ${elem.y}%;
				width: ${elem.width}%;
				height: ${elem.height}%;
				transform: ${anchorTranslate(elem.anchor)} rotate(${s.rotation || 0}deg) scale(${s.scaleX || 1}, ${s.scaleY || 1});
				transform-origin: ${s.transformOrigin || "center center"};
				mix-blend-mode: ${s.blendMode || "normal"};
				opacity: ${s.opacity ?? 1};
				z-index: ${elem.zIndex || 10};
				box-sizing: border-box;
				cursor: ${this.activeCanvasTool === "hand" ? "grab" : (elem.locked ? "default" : "move")};
			`;
			if (!this.isCanvasAnimationView && canvasMotion?.layers.some(layer => layer.id === elem.id && layer.spatial)) node.style.pointerEvents = "none";

			if (s.backgroundColor) node.style.backgroundColor = s.backgroundColor;
			if (s.gradient) node.style.backgroundImage = s.gradient;
			if (s.borderColor) node.style.borderColor = s.borderColor;
			if (s.borderWidth) node.style.borderWidth = `${Math.max(1, s.borderWidth * previewScale)}px`;
			if (s.borderStyle) node.style.borderStyle = s.borderStyle;
			if (s.borderRadius) node.style.borderRadius = `${s.borderRadius * previewScale}px`;
			if (s.boxShadow) node.style.boxShadow = s.boxShadow;
			if (s.backdropBlur) node.style.backdropFilter = `blur(${s.backdropBlur}px)`;
			if (s.color) node.style.color = s.color;
			if (s.fontSize) node.style.fontSize = `${Math.max(6, s.fontSize * previewScale)}px`;
			if (s.fontWeight) node.style.fontWeight = String(s.fontWeight);
			if (s.fontFamily) node.style.fontFamily = Object.prototype.hasOwnProperty.call(MOTION_FONTS, s.fontFamily) ? MOTION_FONTS[s.fontFamily]! : s.fontFamily;
			if (s.textAlign) node.style.textAlign = s.textAlign;
			if (s.textTransform) node.style.textTransform = s.textTransform;
			if (s.letterSpacing) node.style.letterSpacing = `${s.letterSpacing}px`;
			if (s.padding !== undefined) node.style.padding = typeof s.padding === "number" ? `${s.padding * previewScale}px` : s.padding;
			if (s.lineHeight) node.style.lineHeight = String(s.lineHeight);
			if (s.textShadow) node.style.textShadow = s.textShadow;
			if (s.textStroke) (node.style as any).webkitTextStroke = s.textStroke;
			if (s.filter) node.style.filter = s.filter;

			// Shape Geometries
			if (elem.type === "shape" || s.shapeType) {
				const shape = s.shapeType || "rectangle";
				if (shape === "circle") node.style.borderRadius = "50%";
				else if (shape === "pill") node.style.borderRadius = "9999px";
				else if (shape === "triangle") node.style.clipPath = "polygon(50% 0%, 0% 100%, 100% 100%)";
				else if (shape === "hexagon") node.style.clipPath = "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)";
				else if (shape === "star") node.style.clipPath = "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)";
				else if (shape === "arrow") node.style.clipPath = "polygon(0% 20%, 60% 20%, 60% 0%, 100% 50%, 60% 100%, 60% 80%, 0% 80%)";
				else if (shape === "corner") node.style.clipPath = "polygon(0 0, 100% 0, 100% 25%, 25% 25%, 25% 100%, 0 100%)";
			}

			// viper light: overlays and looping effects play live on the canvas too.
			const canvasAccent = this.screen.accentColor || "#ff3b47";
			if (elem.type === "effect_overlay") applyDeathOverlay(node, elem.content, canvasAccent);
			if (elem.ambient) applyDeathAmbient(node, elem.ambient, canvasAccent);

			if ((elem.type as string) === "precomp") {
				// Component instance: draw its master with the real renderer (static frame) inside the instance box.
				node.style.height = `${elem.height}%`;
				const instance = canvasMotion?.layers?.find((layer) => layer.id === elem.id && layer.type === "precomp");
				if (canvasMotion && instance) this.mountCanvasPrecompPoster(node, canvasMotion, instance);
			} else if (elem.type === "vector") {
				node.style.height = `${elem.height}%`;
				const vectorLayer = canvasMotion?.layers?.find((layer) => layer.id === elem.id && layer.type === "vector");
				if (vectorLayer) {
					node.appendChild(buildMotionVector(vectorLayer).svg);
				}
			} else {
				// Content evaluation
				let rawContent = elem.content || elem.text || "";
				if (!rawContent && elem.type === "title") rawContent = this.screen.title || "HAS MUERTO";
				if (!rawContent && elem.type === "subtitle") rawContent = this.screen.subtitle || "Volviendo al punto de inicio...";
				if (elem.type === "effect_overlay") rawContent = "";
				node.textContent = evaluateDynamicTokens(rawContent, {
					cause: "damage",
					respawnDelay: 0,
					remainingRespawns: 0,
					context: {
						cause: "damage",
						killerName: "Fantasma_99",
						killerWeapon: "Cañón Riel MK-II",
						killerClan: "APEX",
						isHeadshot: true,
					},
				});
			}

			// Direct Element Interaction Events
			node.onmousedown = (e) => {
				if (this.activeCanvasTool === "hand" || this.isPlayingSequence) return;
				e.stopPropagation();
				if (!elem.locked) {
					this.startElementDrag(e, elem);
				}
			};

			node.ondblclick = (e) => {
				e.stopPropagation();
				e.preventDefault();
				if (elem.type === "vector" || elem.type === "spatial") return;
				this.openInlineTextEditor(elem, node);
			};

			node.oncontextmenu = (e) => {
				e.preventDefault();
				e.stopPropagation();
				this.showContextMenu(e.clientX, e.clientY, elem);
			};

			this.canvasEl!.appendChild(node);

			// Render Selection Gizmo if selected
			if (isSelected && this.activeWorkspaceMode !== "test" && !canvasMotion?.layers.some(layer => layer.id === elem.id && layer.spatial)) {
				this.renderElementGizmo(elem);
			}
		});

		const selectedSpatialId = canvasMotion?.layers.find(layer => layer.spatial && this.selectedElementIds.has(layer.id))?.id;
		if (selectedSpatialId && !this.isCanvasAnimationView && this.activeWorkspaceMode !== "test") {
			this.renderSpatialCanvasControls(selectedSpatialId);
		}

		// 4b. Rewards Panel 2D Canvas Preview
		if (this.screen.rewards?.enabled) {
			const rewards = this.screen.rewards;
			const rows = (rewards.rows || []).filter((r) => r.visible !== false);
			const panel = document.createElement("section");
			panel.className = "studio-canvas-rewards-preview";
			panel.setAttribute("aria-label", rewards.title || "Recompensas");
			panel.style.cssText = `
				position: absolute;
				left: 50%;
				bottom: 6%;
				transform: translateX(-50%);
				z-index: 25;
				max-width: 92%;
				width: max-content;
				padding: 12px 18px;
				border-radius: 12px;
				border: 1px solid ${rewards.accentColor || this.screen.accentColor || StudioTokens.colors.accent};
				background: ${rewards.backgroundColor || "rgba(8, 13, 22, 0.88)"};
				color: #fff;
				box-sizing: border-box;
				backdrop-filter: blur(10px);
				pointer-events: none;
				box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
			`;

			const heading = document.createElement("strong");
			heading.textContent = rewards.title || "Recompensas de la partida";
			heading.style.cssText = `display: block; color: ${rewards.accentColor || this.screen.accentColor || StudioTokens.colors.accent}; font-size: 13px; font-weight: 700; margin-bottom: 3px;`;
			const badge = document.createElement("span");
			badge.className = "studio-rewards-demo-pill";
			badge.style.cssText = "font-size:9px;padding:1px 5px;border-radius:3px;background:rgba(255,180,0,0.25);color:#ffcc00;border:1px solid rgba(255,180,0,0.4);font-weight:700;margin-left:6px;";
			badge.textContent = "EJEMPLO";
			heading.appendChild(badge);
			panel.appendChild(heading);

			if (rewards.copy) {
				const copy = document.createElement("div");
				copy.textContent = rewards.copy;
				copy.style.cssText = "font-size: 10px; opacity: 0.75; margin-bottom: 8px;";
				panel.appendChild(copy);
			}

			const list = document.createElement("div");
			const isCol = rewards.layout === "column";
			list.style.cssText = `display: flex; flex-direction: ${isCol ? "column" : "row"}; flex-wrap: wrap; gap: ${isCol ? "6px" : "8px 16px"};`;

			const mockStats: Record<string, string> = {
				xpGained: "+125 XP",
				score: "840",
				killCount: "3",
				placement: "#4",
				timeAlive: "03:42",
				damageDealt: "620",
				damageTaken: "440",
			};

			const displayRows = rows.length > 0 ? rows : [
				{ label: "Experiencia", icon: "✦", dataKey: "xpGained" as const, color: rewards.accentColor || this.screen.accentColor },
				{ label: "Puntuación", icon: "★", dataKey: "score" as const, color: rewards.accentColor || this.screen.accentColor },
			];

			displayRows.forEach((row: any) => {
				const item = document.createElement("div");
				item.style.cssText = `display: flex; align-items: center; gap: 6px; font-size: 11px; color: ${row.color || "#fff"};`;
				const iconEl = document.createElement("span");
				iconEl.textContent = row.icon || "✦";
				const labelEl = document.createElement("span");
				labelEl.textContent = row.label || "Estadística";
				labelEl.style.opacity = "0.85";
				const valueEl = document.createElement("b");
				const previewVal = (row.dataKey && mockStats[row.dataKey]) ? mockStats[row.dataKey] : (row.value || (row.type === "reward" ? "Recompensa" : "100"));
				valueEl.textContent = String(previewVal);
				valueEl.style.color = row.color || rewards.accentColor || this.screen.accentColor || StudioTokens.colors.accent;
				item.append(iconEl, labelEl, valueEl);
				list.appendChild(item);
			});

			panel.appendChild(list);
			this.canvasEl.appendChild(panel);
		}

		// 5. Empty Canvas Discrete Guidance Card
		if (sorted.length === 0 && this.activeWorkspaceMode !== "test" && !this.emptyCanvasGuideDismissed) {
			const emptyGuide = document.createElement("div");
			emptyGuide.className = "studio-empty-canvas-guide";
			emptyGuide.style.cssText = `
				position: absolute;
				left: 50%;
				top: 50%;
				transform: translate(-50%, -50%);
				width: 380px;
				background: rgba(14, 18, 26, 0.90);
				backdrop-filter: blur(14px);
				border: 1px dashed ${StudioTokens.colors.accentBorder};
				border-radius: ${StudioTokens.radii.lg};
				padding: 24px;
				display: flex;
				flex-direction: column;
				align-items: center;
				gap: 16px;
				box-shadow: 0 16px 36px rgba(0,0,0,0.6);
				z-index: 50;
				pointer-events: auto;
			`;

			const guideHeader = document.createElement("div");
			guideHeader.style.cssText = "display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px;";
			guideHeader.innerHTML = `
				<div style="display:flex; align-items:center; justify-content:center; width:38px; height:38px; border-radius:50%; background:${StudioTokens.colors.accentMuted}; border:1px solid ${StudioTokens.colors.accentBorder};">
					${renderStudioIcon("spark", 18, StudioTokens.colors.accent)}
				</div>
				<h3 style="margin:0; font-size:15px; font-weight:700; color:${StudioTokens.colors.textPrimary}; letter-spacing:0.5px;">Lienzo en Blanco</h3>
				<p style="margin:0; font-size:11px; color:${StudioTokens.colors.textMuted}; line-height:1.4;">Comienza agregando un elemento básico o explorando las plantillas de partida.</p>
			`;
			emptyGuide.appendChild(guideHeader);

			const btnGrid = document.createElement("div");
			btnGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%;";

			const makeQuickBtn = (label: string, icon: any, onClick: () => void, highlight = false, elementType?: DeathScreenElementType) => {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.style.cssText = `
					background: ${highlight ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface2};
					border: 1px solid ${highlight ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderNormal};
					color: ${highlight ? StudioTokens.colors.accent : StudioTokens.colors.textPrimary};
					border-radius: ${StudioTokens.radii.md};
					padding: 8px 10px;
					font-size: 11px;
					font-weight: 600;
					cursor: pointer;
					display: flex;
					align-items: center;
					justify-content: center;
					gap: 6px;
					transition: all 0.15s ease;
				`;
				btn.innerHTML = `${renderStudioIcon(icon, 13, highlight ? StudioTokens.colors.accent : StudioTokens.colors.textMuted)} <span>${label}</span>`;
				if (this.applyMotionElementTypeGuard(btn, elementType)) {
					btn.onmouseenter = () => { btn.style.borderColor = StudioTokens.colors.accent; };
					btn.onmouseleave = () => { btn.style.borderColor = highlight ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderNormal; };
					btn.onclick = onClick;
				}
				return btn;
			};

			btnGrid.appendChild(makeQuickBtn("+ Añadir Título", "text", () => {
				this.addElement("title");
				this.updateCanvas();
				this.updatePropertiesPanel();
			}, true, "title"));

			btnGrid.appendChild(makeQuickBtn("+ Añadir Forma", "shapes", () => {
				this.addElement("shape");
				this.updateCanvas();
				this.updatePropertiesPanel();
			}, false, "shape"));

			btnGrid.appendChild(makeQuickBtn("+ Elegir Fondo", "palette", () => {
				this.switchLeftTab("backgrounds");
			}));

			btnGrid.appendChild(makeQuickBtn("+ Usar Plantilla Base", "spark", () => {
				this.switchLeftTab("home");
			}));

			emptyGuide.appendChild(btnGrid);

			const dismissBtn = document.createElement("button");
			dismissBtn.type = "button";
			dismissBtn.textContent = "Descartar sugerencia";
			dismissBtn.style.cssText = `
				background: transparent;
				border: none;
				color: ${StudioTokens.colors.textMuted};
				font-size: 10px;
				cursor: pointer;
				text-decoration: underline;
				padding: 2px 6px;
			`;
			dismissBtn.onclick = () => {
				this.emptyCanvasGuideDismissed = true;
				this.updateCanvas();
			};
			emptyGuide.appendChild(dismissBtn);

			this.canvasEl.appendChild(emptyGuide);
		}

		if (this.isCanvasAnimationView) {
			const v2Motion = this.getV2Motion();
			if (v2Motion) {
				if (!this.canvasPreviewRenderer && !this.canvasPreviewKey) {
					this.rebuildVisibleMotionPreview(v2Motion);
				} else {
					this.attachCanvasAnimationOverlay();
					this.syncCanvasLayerVisibility();
				}
				const preview = this.canvasPreviewRenderer?.preview;
				if (preview) {
					preview.seek(Math.min(this.timelineCurrentTime, preview.duration));
				}
			} else {
				this.exitCanvasAnimationView();
			}
		}

		if (this.canvasDragBadgeText) {
			const dragBadge = document.createElement("div");
			dragBadge.className = "studio-canvas-drag-badge";
			dragBadge.textContent = this.canvasDragBadgeText;
			dragBadge.style.cssText = `
				position: absolute;
				top: 8px;
				left: 8px;
				z-index: 1600;
				pointer-events: none;
				user-select: none;
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				background: rgba(12, 16, 22, 0.88);
				border: 1px solid ${StudioTokens.colors.accentBorder};
				color: ${StudioTokens.colors.textPrimary};
				font-family: ${StudioTokens.typography.fontFamily};
				font-size: 10px;
				font-weight: 600;
				line-height: 1.3;
				letter-spacing: 0.2px;
				max-width: calc(100% - 16px);
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			`;
			this.canvasEl.appendChild(dragBadge);
		}
	}

	private renderElementGizmo(elem: DeathScreenElement) {
		if (!this.canvasEl) return;
		const s = elem.style || {};

		const gizmo = document.createElement("div");
		gizmo.className = "studio-element-gizmo";
		gizmo.style.cssText = `
			position: absolute;
			left: ${elem.x}%;
			top: ${elem.y}%;
			width: ${elem.width}%;
			height: ${elem.height}%;
			transform: ${anchorTranslate(elem.anchor)} rotate(${s.rotation || 0}deg);
			transform-origin: ${s.transformOrigin || "center center"};
			border: 1px solid ${StudioTokens.colors.accent};
			box-shadow: 0 0 6px rgba(0, 210, 255, 0.4);
			pointer-events: none;
			z-index: 1000;
		`;

		// 8 Bounding Box Handles
		const handles = [
			{ h: "nw", x: 0, y: 0, cur: "nwse-resize" },
			{ h: "n", x: 50, y: 0, cur: "ns-resize" },
			{ h: "ne", x: 100, y: 0, cur: "nesw-resize" },
			{ h: "e", x: 100, y: 50, cur: "ew-resize" },
			{ h: "se", x: 100, y: 100, cur: "nwse-resize" },
			{ h: "s", x: 50, y: 100, cur: "ns-resize" },
			{ h: "sw", x: 0, y: 100, cur: "nesw-resize" },
			{ h: "w", x: 0, y: 50, cur: "ew-resize" },
		];

		handles.forEach((hd) => {
			const dot = document.createElement("div");
			dot.style.cssText = `
				position: absolute;
				left: ${hd.x}%;
				top: ${hd.y}%;
				width: 7px;
				height: 7px;
				background: #ffffff;
				border: 1px solid ${StudioTokens.colors.accent};
				border-radius: 1px;
				transform: translate(-50%, -50%);
				pointer-events: auto;
				cursor: ${hd.cur};
			`;
			dot.onmousedown = (e) => {
				e.stopPropagation();
				this.startElementResize(e, elem, hd.h);
			};
			gizmo.appendChild(dot);
		});

		// Rotation Handle & Stem
		const stem = document.createElement("div");
		stem.style.cssText = `
			position: absolute;
			left: 50%;
			top: -18px;
			width: 1px;
			height: 18px;
			background: ${StudioTokens.colors.accent};
			pointer-events: none;
		`;
		const rotHandle = document.createElement("div");
		rotHandle.style.cssText = `
			position: absolute;
			left: 50%;
			top: -22px;
			width: 9px;
			height: 9px;
			background: ${StudioTokens.colors.accent};
			border: 1px solid #ffffff;
			border-radius: 50%;
			transform: translate(-50%, -50%);
			pointer-events: auto;
			cursor: grab;
		`;
		rotHandle.onmousedown = (e) => {
			e.stopPropagation();
			this.startElementRotate(e, elem);
		};
		gizmo.append(stem, rotHandle);

		this.canvasEl.appendChild(gizmo);
	}

	// --- 5. DRAG, RESIZE, ROTATE HANDLERS ---
	private renderSpatialCanvasControls(layerId: string): void {
		if (!this.canvasViewport) return;
		const bar = document.createElement("div");
		bar.setAttribute("aria-label", `Herramientas 3D de ${layerId}`);
		bar.style.cssText = "position:absolute;top:44px;right:10px;z-index:1600;display:flex;gap:4px;padding:5px;border:1px solid #3488a5;border-radius:5px;background:rgba(8,15,24,.9);box-shadow:0 4px 16px #0009";
		for (const [tool, label] of [["move", "Mover XY"], ["rotate", "Rotar Y"], ["scale", "Escalar"]] as const) {
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = label;
			button.setAttribute("aria-label", `Gizmo 3D ${label}`);
			button.setAttribute("aria-pressed", String(this.spatialCanvasTool === tool));
			button.title = `Selecciona ${label.toLowerCase()} y arrastra el objeto 3D`;
			button.style.cssText = `padding:4px 7px;border-radius:3px;border:1px solid ${this.spatialCanvasTool === tool ? "#56d5ff" : "#425367"};background:${this.spatialCanvasTool === tool ? "#15536b" : "#1c2532"};color:#f1f8ff;font:600 10px system-ui;cursor:pointer`;
			button.onclick = event => { event.stopPropagation(); this.spatialCanvasTool = tool; this.updateCanvas(); };
			bar.appendChild(button);
		}
		const frame = document.createElement("button");
		frame.type = "button";
		frame.textContent = "Encuadrar";
		frame.setAttribute("aria-label", "Encuadrar objeto 3D seleccionado");
		frame.style.cssText = "padding:4px 7px;border-radius:3px;border:1px solid #425367;background:#1c2532;color:#f1f8ff;font:600 10px system-ui;cursor:pointer";
		frame.onclick = event => { event.stopPropagation(); this.zoomToSelection(); };
		bar.appendChild(frame);
		this.canvasViewport.appendChild(bar);
		this.spatialCanvasControlsEl = bar;
	}

	private startSpatialCanvasDrag(e: MouseEvent, layerId: string): void {
		const motion = this.getV2Motion();
		const layer = motion?.layers.find(candidate => candidate.id === layerId);
		const scene = this.canvasSpatialScene;
		const start = scene?.pointOnLayerPlane(layerId, e.clientX, e.clientY);
		if (!motion || !layer?.spatial || !scene || this.spatialCanvasTool === "move" && !start) return;
		const initial = structuredClone(layer.spatial);
		let next = structuredClone(initial);
		let moved = false;
		const listeners = new AbortController();
		const preview = (clientX: number, clientY: number) => {
			const round = (value: number) => Math.round(value * 100) / 100;
			if (this.spatialCanvasTool === "move") {
				const point = scene.pointOnLayerPlane(layerId, clientX, clientY);
				if (!point || !start) return;
				next.position = [round(Math.max(-20, Math.min(20, initial.position[0] + point.x - start.x))), round(Math.max(-20, Math.min(20, initial.position[1] + point.y - start.y))), initial.position[2]];
			} else if (this.spatialCanvasTool === "rotate") {
				next.rotation = [...initial.rotation] as [number, number, number];
				next.rotation[1] = round(Math.max(-720, Math.min(720, initial.rotation[1] + (clientX - e.clientX) * .8)));
			} else {
				const factor = Math.max(.05, 1 + (clientX - e.clientX) / 120);
				next.scale = initial.scale.map(value => round(Math.max(.01, Math.min(8, value * factor)))) as [number, number, number];
			}
			const candidate = structuredClone(motion);
			candidate.layers.find(item => item.id === layerId)!.spatial = structuredClone(next);
			scene.updateComposition(candidate);
		};
		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key !== "Escape") return;
			ev.preventDefault();
			listeners.abort();
			scene.updateComposition(motion);
		};
		window.addEventListener("keydown", onKeyDown, { signal: listeners.signal });
		window.addEventListener("mousemove", event => {
			if (Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 3 && !moved) return;
			moved = true;
			preview(event.clientX, event.clientY);
		}, { signal: listeners.signal });
		window.addEventListener("mouseup", () => {
			listeners.abort();
			if (!moved || JSON.stringify(next) === JSON.stringify(initial)) return;
			if (this.autoKeyEnabled && this.timelineCurrentTime > 0) {
				const time = this.timelineCurrentTime;
				if (this.applyV2AutoKeySpatialTransform(layerId, initial, next, this.spatialCanvasTool, time)) this.applyTimelineFrame(time);
				else scene.updateComposition(motion);
				return;
			}
			const applied = this.applyMotionEdit(candidate => { candidate.layers.find(item => item.id === layerId)!.spatial = structuredClone(next); });
			if (applied) { this.updateCanvas(); this.updatePropertiesPanel(); }
			else { scene.updateComposition(motion); this.showStatusMessage("No se pudo guardar la posición espacial."); }
		}, { signal: listeners.signal });
	}

	private applyV2AutoKeySpatialTransform(layerId: string, initial: SpatialMotionLayer, next: SpatialMotionLayer, tool: "move" | "rotate" | "scale", timeMs: number): boolean {
		if (tool === "scale" && initial.scale.some(value => Math.abs(value - initial.scale[0]) > .001)) {
			this.showStatusMessage("Auto-Key de escala requiere una escala uniforme; ajusta los ejes en el Inspector.");
			return false;
		}
		const values: Array<[string, number, number]> = tool === "move"
			? [["spatialX", initial.position[0], next.position[0]], ["spatialY", initial.position[1], next.position[1]]]
			: tool === "rotate" ? [["spatialRotationY", initial.rotation[1], next.rotation[1]]]
				: [["spatialScale", initial.scale[0], next.scale[0]]];
		return this.applyV2AutoKeySpatialValues(layerId, values, timeMs);
	}

	private applyV2AutoKeySpatialProperty(layerId: string, property: string, base: MotionValue, value: MotionValue, timeMs: number): boolean {
		return this.applyV2AutoKeySpatialValues(layerId, [[property, base, value]], timeMs);
	}

	/** Records a validated v2 Auto-Key keyframe for a 2D layer property at the current playhead. */
	private tryV2AutoKey2DProperty(layerId: string, property: string, base: MotionValue, value: MotionValue): boolean {
		if (!this.getV2Motion() || !this.autoKeyEnabled || this.timelineCurrentTime <= 0) return false;
		if (base === value) return true;
		const time = this.timelineCurrentTime;
		if (!this.applyV2AutoKeySpatialProperty(layerId, property, base, value, time)) return false;
		this.applyTimelineFrame(time);
		return true;
	}

	private applyV2AutoKeySpatialValues(layerId: string, values: Array<[string, MotionValue, MotionValue]>, timeMs: number, radialGeometry?: NonNullable<MotionLayer["geometry"]>): boolean {
		const motion = this.getV2Motion();
		if (!motion) return false;
		const roundedTime = Math.round(timeMs);
		let selected: { trackIndex: number; property: string; index: number } | null = null;
		const mutate = (composition: MotionComposition): string | null => {
			if (radialGeometry) {
				const layer = composition.layers.find(candidate => candidate.id === layerId);
				if (!layer || layer.type !== "vector") return "Geometry Lab radial requiere una capa vectorial.";
				layer.geometry = structuredClone(radialGeometry);
			}
			for (const [property, base, value] of values) {
				if (base === value) continue;
				const compatible = (track: MotionTrack) => track.target === layerId && !track.targets && !track.group && !track.segments && !track.shapes && track.effect === undefined && (track.phase ?? "enter") === "enter" && resolveTrackStart(track, composition.labels) < roundedTime;
				let trackIndex = composition.timeline.findIndex(track => compatible(track) && Array.isArray(track.properties[property]));
				if (trackIndex < 0) trackIndex = composition.timeline.findIndex(track => compatible(track) && Object.keys(track.properties).length < MOTION_LIMITS.propertiesPerTrack);
				if (trackIndex < 0) {
					composition.timeline.push({ target: layerId, phase: "enter", at: 0, duration: roundedTime, properties: { [property]: [base, value] }, keyframeTimes: { [property]: [0, roundedTime] }, ease: "outCubic" });
					selected = { trackIndex: composition.timeline.length - 1, property, index: 1 };
					continue;
				}
				const track = composition.timeline[trackIndex]!;
				const offset = roundedTime - resolveTrackStart(track, composition.labels);
				const result = setMotionKeyframe(track, property, offset, base, value);
				if (result.error) return result.error;
				selected = { trackIndex, property, index: result.index };
			}
			return null;
		};
		const preview = structuredClone(motion);
		const error = mutate(preview);
		if (error) { this.showStatusMessage(error); return false; }
		if (!this.applyMotionEdit(candidate => { mutate(candidate); }, null, { rerenderInspector: true })) {
			this.showStatusMessage("No se pudo crear el fotograma espacial.");
			return false;
		}
		if (selected) {
			this.selectedV2Keyframe = selected;
			this.selectedV2KeyframeIndices = new Set([selected.index]);
			this.updateTimelineDock();
		}
		return true;
	}

	private applyV2AutoKeyCamera(property: string, base: number, value: number, timeMs: number): boolean {
		const motion = this.getV2Motion();
		if (!motion?.spatialScene?.camera || !MOTION_PROPERTIES[property]?.on.includes("camera")) return false;
		const time = Math.round(timeMs);
		let selected: { trackIndex: number; property: string; index: number } | null = null;
		const mutate = (composition: MotionComposition): string | null => {
			let index = composition.timeline.findIndex(track => track.target === MOTION_CAMERA_TARGET && (track.phase ?? "enter") === "enter" && resolveTrackStart(track, composition.labels) < time && Array.isArray(track.properties[property]));
			if (index < 0) index = composition.timeline.findIndex(track => track.target === MOTION_CAMERA_TARGET && (track.phase ?? "enter") === "enter" && resolveTrackStart(track, composition.labels) < time);
			if (index < 0) {
				composition.timeline.push({ target: MOTION_CAMERA_TARGET, phase: "enter", at: 0, duration: time, properties: { [property]: [base, value] }, keyframeTimes: { [property]: [0, time] }, ease: "outCubic" });
				selected = { trackIndex: composition.timeline.length - 1, property, index: 1 };
				return null;
			}
			const track = composition.timeline[index]!;
			const result = setMotionNumericKeyframe(track, property, time - resolveTrackStart(track, composition.labels), base, value);
			if (result.error) return result.error;
			selected = { trackIndex: index, property, index: result.index };
			return null;
		};
		const error = mutate(structuredClone(motion));
		if (error) { this.showStatusMessage(error); return false; }
		if (!this.applyMotionEdit(composition => { mutate(composition); }, null, { rerenderInspector: true })) return false;
		if (selected) {
			this.selectedV2Keyframe = selected;
			this.selectedV2KeyframeIndices = new Set([selected.index]);
			this.updateTimelineDock();
		}
		return true;
	}

	private applyV2AutoKeyLighting(property: string, base: MotionValue, value: MotionValue, timeMs: number): boolean {
		const motion = this.getV2Motion();
		if (!motion?.layers.some(layer => layer.spatial) || !MOTION_PROPERTIES[property]?.on.includes("lighting")) return false;
		const time = Math.round(timeMs);
		let selected: { trackIndex: number; property: string; index: number } | null = null;
		const mutate = (composition: MotionComposition): string | null => {
			const compatible = (track: MotionTrack) => track.target === MOTION_LIGHTING_TARGET && (track.phase ?? "enter") === "enter" && resolveTrackStart(track, composition.labels) < time;
			let index = composition.timeline.findIndex(track => compatible(track) && Array.isArray(track.properties[property]));
			if (index < 0) index = composition.timeline.findIndex(track => compatible(track) && Object.keys(track.properties).length < MOTION_LIMITS.propertiesPerTrack);
			if (index < 0) {
				composition.timeline.push({ target: MOTION_LIGHTING_TARGET, phase: "enter", at: 0, duration: time, properties: { [property]: [base, value] }, keyframeTimes: { [property]: [0, time] }, ease: "outCubic" });
				selected = { trackIndex: composition.timeline.length - 1, property, index: 1 };
				return null;
			}
			const track = composition.timeline[index]!;
			const result = setMotionKeyframe(track, property, time - resolveTrackStart(track, composition.labels), base, value);
			if (result.error) return result.error;
			selected = { trackIndex: index, property, index: result.index };
			return null;
		};
		const error = mutate(structuredClone(motion));
		if (error) { this.showStatusMessage(error); return false; }
		if (!this.applyMotionEdit(composition => { mutate(composition); }, null, { rerenderInspector: true })) return false;
		if (selected) {
			this.selectedV2Keyframe = selected;
			this.selectedV2KeyframeIndices = new Set([selected.index]);
			this.updateTimelineDock();
		}
		return true;
	}

	private startElementDrag(e: MouseEvent, elem: DeathScreenElement) {
		if (e.button !== 0 || this.isPlayingSequence) return;
		if (!this.selectedElementIds.has(elem.id)) {
			this.selectElement(elem.id, e.shiftKey || e.ctrlKey);
		}

		const v2Motion = this.getV2Motion();
		const dragTimeMs = this.timelineCurrentTime;
		const startedInAnimationView = Boolean(v2Motion) && (this.isCanvasAnimationView || dragTimeMs > 0);
		const isV2AutoKeyDrag = Boolean(v2Motion) && this.autoKeyEnabled && dragTimeMs > 0;

		if (!isV2AutoKeyDrag) {
			this.recordHistory();
		}
		this.isDragging = true;
		this.dragStartX = e.clientX;
		this.dragStartY = e.clientY;
		let lastClientX = e.clientX;
		let lastClientY = e.clientY;

		this.multiDragStartPositions.clear();
		this.getSelectedElements().forEach((sel) => {
			this.multiDragStartPositions.set(sel.id, { x: sel.x, y: sel.y });
			if (sel.type === "container") {
				this.screen.elements?.forEach((child) => {
					if (child.groupId === sel.id && !this.selectedElementIds.has(child.id)) {
						this.multiDragStartPositions.set(child.id, { x: child.x, y: child.y });
					}
				});
			}
		});

		if (startedInAnimationView) {
			this.exitCanvasAnimationView();
			this.canvasDragBadgeText = isV2AutoKeyDrag
				? `Auto-Key · creando fotograma clave en ${(dragTimeMs / 1000).toFixed(2)} s`
				: "Moviendo la posición base · la animación se aplica encima";
			this.updateCanvas();
		}

		let activeSnapX: number | null = null;
		let activeSnapY: number | null = null;

		const onMove = (ev: MouseEvent) => {
			if (!this.isDragging || !this.canvasEl) return;
			lastClientX = ev.clientX;
			lastClientY = ev.clientY;
			const rect = this.canvasEl.getBoundingClientRect();
			const deltaXPct = ((ev.clientX - this.dragStartX) / rect.width) * 100;
			const deltaYPct = ((ev.clientY - this.dragStartY) / rect.height) * 100;

			let deltaX = deltaXPct;
			let deltaY = deltaYPct;
			activeSnapX = null;
			activeSnapY = null;

			if (this.smartSnappingEnabled && elem) {
				const start = this.multiDragStartPositions.get(elem.id);
				if (start) {
					const candX = start.x + deltaXPct;
					const candY = start.y + deltaYPct;

					const snapTargetsX = [50, 10, 90];
					this.screen.elements?.forEach((other) => {
						if (!this.selectedElementIds.has(other.id) && other.groupId !== elem.id) {
							snapTargetsX.push(other.x, other.x - other.width / 2, other.x + other.width / 2);
						}
					});
					for (const tx of snapTargetsX) {
						if (Math.abs(candX - tx) < 1.4) {
							deltaX = tx - start.x;
							activeSnapX = tx;
							break;
						}
					}

					const snapTargetsY = [50, 10, 90];
					this.screen.elements?.forEach((other) => {
						if (!this.selectedElementIds.has(other.id) && other.groupId !== elem.id) {
							snapTargetsY.push(other.y, other.y - other.height / 2, other.y + other.height / 2);
						}
					});
					for (const ty of snapTargetsY) {
						if (Math.abs(candY - ty) < 1.4) {
							deltaY = ty - start.y;
							activeSnapY = ty;
							break;
						}
					}
				}
			}

			this.multiDragStartPositions.forEach((start, id) => {
				const target = this.screen.elements?.find((item) => item.id === id);
				if (target) {
					target.x = Math.max(0, Math.min(100, Math.round((start.x + deltaX) * 10) / 10));
					target.y = Math.max(0, Math.min(100, Math.round((start.y + deltaY) * 10) / 10));
					if (v2Motion && !isV2AutoKeyDrag) {
						const layer = v2Motion.layers.find((l) => l.id === id);
						if (layer) {
							layer.x = target.x;
							layer.y = target.y;
						}
					}
				}
			});

			this.renderSnapGuides(activeSnapX, activeSnapY);
			this.updateCanvas();
			this.updatePropertiesPanel();
		};

		const onUp = () => {
			this.isDragging = false;
			this.canvasDragBadgeText = null;
			this.clearSnapGuides();
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			window.removeEventListener("keydown", onKeyDown);

			if (isV2AutoKeyDrag) {
				this.multiDragStartPositions.forEach((start, id) => {
					const target = this.screen.elements?.find((item) => item.id === id);
					if (target) {
						target.x = start.x;
						target.y = start.y;
					}
				});
				const zoom = this.zoomLevel || 1;
				const screenDx = lastClientX - this.dragStartX;
				const screenDy = lastClientY - this.dragStartY;
				const dxPx = Math.round(screenDx / zoom);
				const dyPx = Math.round(screenDy / zoom);
				// The same drag as a share of the layer's on-screen size: translate % is relative to the layer box.
				const primaryId = Array.from(this.multiDragStartPositions.keys())[0];
				const primaryNode = primaryId ? this.canvasEl?.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(primaryId)}"]`) : null;
				const box = primaryNode?.getBoundingClientRect();
				const dxPct = box && box.width > 0 ? (screenDx / box.width) * 100 : dxPx;
				const dyPct = box && box.height > 0 ? (screenDy / box.height) * 100 : dyPx;
				if (dxPx !== 0 || dyPx !== 0) {
					this.applyV2AutoKeyTranslation(
						Array.from(this.multiDragStartPositions.keys()),
						dragTimeMs,
						dxPx,
						dyPx,
						dxPct,
						dyPct,
					);
				}
				this.updateAll();
				this.applyTimelineFrame(dragTimeMs);
				return;
			}

			if (this.autoKeyEnabled && !this.getV2Motion()) {
				this.getSelectedElements().forEach((sel) => {
					this.addKeyframe(sel.id, "x", sel.x);
					this.addKeyframe(sel.id, "y", sel.y);
				});
			}

			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateAll();
			if (startedInAnimationView) {
				this.applyTimelineFrame(dragTimeMs);
			}
		};

		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key !== "Escape") return;
			ev.preventDefault();
			this.isDragging = false;
			this.canvasDragBadgeText = null;
			this.clearSnapGuides();
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			window.removeEventListener("keydown", onKeyDown);
			this.multiDragStartPositions.forEach((start, id) => {
				const target = this.screen.elements?.find((item) => item.id === id);
				if (target) {
					target.x = start.x;
					target.y = start.y;
				}
			});
			this.updateAll();
			if (startedInAnimationView) this.applyTimelineFrame(dragTimeMs);
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
		window.addEventListener("keydown", onKeyDown);
	}

	/**
	 * Auto-Key: dxPx/dyPx are design pixels; dxPct/dyPct are the same drag as a percentage of the layer's own size.
	 * New tracks use % (resolution independent, like the library's slides); existing tracks keep their unit.
	 */
	private applyV2AutoKeyTranslation(layerIds: string[], timeMs: number, dxPx: number, dyPx: number, dxPct = dxPx, dyPct = dyPx): boolean {
		const motion = this.getV2Motion();
		if (!motion || layerIds.length === 0 || (dxPx === 0 && dyPx === 0 && dxPct === 0 && dyPct === 0)) return false;

		const parseValue = (value: MotionValue): { n: number; pct: boolean } | null => {
			if (typeof value === "number" && Number.isFinite(value)) return { n: value, pct: false };
			if (typeof value === "string") {
				const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/.exec(value.trim());
				if (match) return { n: Number(match[1]), pct: match[2] === "%" };
			}
			return null;
		};
		const round1 = (n: number) => Math.round(n * 10) / 10;

		const applyAxisKeyframe = (
			props: MotionTrack["properties"],
			timesMap: Record<string, number[]>,
			axis: "translateX" | "translateY",
			deltaPx: number,
			positionMs: number,
			oldDuration: number,
			newDuration: number,
			deltaPct: number,
		): string | null => {
			if (deltaPx === 0 && deltaPct === 0) return null;
			const raw = props[axis];
			if (raw === undefined) {
				const next = `${round1(deltaPct)}%`;
				if (positionMs <= 0) {
					props[axis] = [next, next];
					timesMap[axis] = [0, newDuration];
				} else if (positionMs < newDuration) {
					props[axis] = ["0%", next, next];
					timesMap[axis] = [0, positionMs, newDuration];
				} else {
					props[axis] = ["0%", next];
					timesMap[axis] = [0, newDuration];
				}
				return null;
			}
			if (!Array.isArray(raw) || raw.length < 2) {
				return `La pista de ${axis} no tiene una lista editable de valores.`;
			}
			const nums: number[] = [];
			const units = new Set<boolean>();
			for (const entry of raw) {
				const parsed = parseValue(entry);
				if (parsed === null) {
					return `La pista de ${axis} usa unidades que Auto-Key no sabe editar.`;
				}
				nums.push(parsed.n);
				units.add(parsed.pct);
			}
			if (units.size > 1) return `La pista de ${axis} mezcla píxeles y porcentajes; edítala en el inspector.`;
			const usePct = units.has(true);
			const delta = usePct ? deltaPct : deltaPx;
			const out = (list: number[]): MotionValue[] => list.map((n) => (usePct ? `${round1(n)}%` : Math.round(n)));
			const times = timesMap[axis]?.length === nums.length
				? [...timesMap[axis]!]
				: nums.map((_, index) => Math.round(index * oldDuration / (nums.length - 1)));
			if (times.some((value, index) => index > 0 && value <= times[index - 1]!)) return `La pista de ${axis} es demasiado corta para insertar tiempos distintos.`;
			const exactIndex = times.findIndex((time) => time === positionMs);
			if (exactIndex >= 0) nums[exactIndex] = nums[exactIndex]! + delta;
			else {
				if (nums.length >= MOTION_LIMITS.keyframes) return `Límite de ${MOTION_LIMITS.keyframes} fotogramas clave por propiedad alcanzado en ${axis}.`;
				const right = times.findIndex((time) => time > positionMs);
				const insertAt = right < 0 ? times.length : right;
				const base = insertAt === times.length ? nums[nums.length - 1]!
					: insertAt === 0 ? nums[0]!
					: nums[insertAt - 1]! + (nums[insertAt]! - nums[insertAt - 1]!) * (positionMs - times[insertAt - 1]!) / (times[insertAt]! - times[insertAt - 1]!);
				times.splice(insertAt, 0, positionMs);
				nums.splice(insertAt, 0, base + delta);
			}
			if (times[times.length - 1]! < newDuration) {
				if (nums.length >= MOTION_LIMITS.keyframes) return `Límite de ${MOTION_LIMITS.keyframes} fotogramas clave por propiedad alcanzado en ${axis}.`;
				times.push(newDuration);
				nums.push(nums[nums.length - 1]!);
			}
			timesMap[axis] = times;
			props[axis] = out(nums);
			return null;
		};

		let preconditionError: string | null = null;
		const errSink = typeof document !== "undefined" ? document.createElement("div") : null;
		const roundedTime = Math.max(1, Math.round(timeMs));

		const mutate = (comp: MotionComposition) => {
			if (preconditionError) return;
			for (const layerId of layerIds) {
				if (!comp.layers.some((l) => l.id === layerId)) {
					preconditionError = "Esta capa no forma parte de la composición Viper Motion.";
					return;
				}
				const existingTrack = comp.timeline.find((track) => {
					if (
						track.target !== layerId
						|| track.targets
						|| track.group
						|| track.segments
						|| track.shapes
						|| track.effect !== undefined
					) {
						return false;
					}
					if ((track.phase ?? "enter") !== "enter") return false;
					const props = track.properties;
					if (!props) return false;
					return Array.isArray(props.translateX) || Array.isArray(props.translateY);
				});

				if (!existingTrack) {
					const properties: MotionTrack["properties"] = {};
					if (dxPct !== 0) properties.translateX = ["0%", `${round1(dxPct)}%`];
					if (dyPct !== 0) properties.translateY = ["0%", `${round1(dyPct)}%`];
					comp.timeline.push({
						target: layerId,
						phase: "enter",
						at: 0,
						duration: roundedTime,
						properties,
						keyframeTimes: Object.fromEntries(Object.keys(properties).map((axis) => [axis, [0, roundedTime]])),
						ease: "outCubic",
					});
					continue;
				}

				const trackStart = resolveTrackStart(existingTrack, comp.labels);
				const trackDuration = Math.max(0, existingTrack.duration || 0);
				if (roundedTime < trackStart) {
					const properties: MotionTrack["properties"] = {};
					if (dxPct !== 0) properties.translateX = ["0%", `${round1(dxPct)}%`];
					if (dyPct !== 0) properties.translateY = ["0%", `${round1(dyPct)}%`];
					comp.timeline.push({
						target: layerId,
						phase: "enter",
						at: 0,
						duration: roundedTime,
						properties,
						keyframeTimes: Object.fromEntries(Object.keys(properties).map((axis) => [axis, [0, roundedTime]])),
						ease: "outCubic",
					});
					continue;
				}

				const positionMs = Math.max(0, roundedTime - trackStart);
				const newDuration = Math.max(trackDuration, positionMs);
				const timesMap = existingTrack.keyframeTimes ||= {};
				const errX = applyAxisKeyframe(existingTrack.properties, timesMap, "translateX", dxPx, positionMs, trackDuration, newDuration, dxPct);
				if (errX) {
					preconditionError = errX;
					return;
				}
				const errY = applyAxisKeyframe(existingTrack.properties, timesMap, "translateY", dyPx, positionMs, trackDuration, newDuration, dyPct);
				if (errY) {
					preconditionError = errY;
					return;
				}
				if (newDuration > trackDuration) {
					for (const [property, values] of Object.entries(existingTrack.properties)) {
						if (!Array.isArray(values) || timesMap[property]?.at(-1) === newDuration) continue;
						if (["blur", "brightness", "draw", "scramble", "morph", "motionPath"].includes(property)) { preconditionError = `La pista incluye ${property}; edita ese efecto por separado antes de extender Auto-Key.`; return; }
						if (values.length >= MOTION_LIMITS.keyframes) { preconditionError = `Límite de fotogramas clave en ${property}.`; return; }
						const times = timesMap[property]?.length === values.length ? [...timesMap[property]!] : values.map((_, index) => Math.round(index * trackDuration / (values.length - 1)));
						if (times.some((value, index) => index > 0 && value <= times[index - 1]!)) { preconditionError = `La pista de ${property} es demasiado corta para extenderse.`; return; }
						timesMap[property] = [...times, newDuration];
						values.push(structuredClone(values[values.length - 1]!));
					}
				}
				existingTrack.duration = newDuration;
			}
		};

		// Dry-run precondition check before applyMotionEdit
		const preCheck = structuredClone(motion);
		mutate(preCheck);
		if (preconditionError) {
			this.showStatusMessage(preconditionError);
			return false;
		}

		const applied = this.applyMotionEdit(mutate, errSink);
		if (!applied) {
			const reason = errSink?.textContent?.trim() || "No se pudo expresar el fotograma clave de forma válida.";
			this.showStatusMessage(reason);
			return false;
		}
		return true;
	}

	private startElementResize(e: MouseEvent, elem: DeathScreenElement, handle: string) {
		const v2Motion = this.getV2Motion();
		const resizeTimeMs = this.timelineCurrentTime;
		const isV2AutoKeyResize = Boolean(v2Motion) && this.autoKeyEnabled && resizeTimeMs > 0;
		if (!isV2AutoKeyResize) {
			this.recordHistory();
		}
		this.isResizing = true;
		this.resizeHandle = handle;
		this.dragStartX = e.clientX;
		this.dragStartY = e.clientY;
		this.elementStartPos = { x: elem.x, y: elem.y, width: elem.width, height: elem.height };

		const onMove = (ev: MouseEvent) => {
			if (!this.isResizing || !this.canvasEl) return;
			const rect = this.canvasEl.getBoundingClientRect();
			const deltaXPct = ((ev.clientX - this.dragStartX) / rect.width) * 100;
			const deltaYPct = ((ev.clientY - this.dragStartY) / rect.height) * 100;

			if (handle.includes("e")) elem.width = Math.max(4, this.elementStartPos.width + deltaXPct);
			if (handle.includes("w")) {
				elem.width = Math.max(4, this.elementStartPos.width - deltaXPct);
				elem.x = this.elementStartPos.x + deltaXPct / 2;
			}
			if (handle.includes("s")) elem.height = Math.max(2, this.elementStartPos.height + deltaYPct);
			if (handle.includes("n")) {
				elem.height = Math.max(2, this.elementStartPos.height - deltaYPct);
				elem.y = this.elementStartPos.y + deltaYPct / 2;
			}

			this.updateCanvas();
			this.updatePropertiesPanel();
		};

		const cleanup = () => {
			this.isResizing = false;
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			window.removeEventListener("keydown", onKeyDown);
		};

		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key !== "Escape") return;
			ev.preventDefault();
			cleanup();
			elem.x = this.elementStartPos.x;
			elem.y = this.elementStartPos.y;
			elem.width = this.elementStartPos.width;
			elem.height = this.elementStartPos.height;
			this.updateAll();
		};

		const onUp = () => {
			cleanup();
			if (isV2AutoKeyResize) {
				const scaleX = Math.max(0.05, Math.min(5, Math.round((elem.width / Math.max(0.1, this.elementStartPos.width)) * 100) / 100));
				const scaleY = Math.max(0.05, Math.min(5, Math.round((elem.height / Math.max(0.1, this.elementStartPos.height)) * 100) / 100));
				elem.x = this.elementStartPos.x;
				elem.y = this.elementStartPos.y;
				elem.width = this.elementStartPos.width;
				elem.height = this.elementStartPos.height;
				const pairs: Array<[string, MotionValue, MotionValue]> = [];
				if (Math.abs(scaleX - 1) > 0.005) pairs.push(["scaleX", 1, scaleX]);
				if (Math.abs(scaleY - 1) > 0.005) pairs.push(["scaleY", 1, scaleY]);
				if (pairs.length > 0 && this.applyV2AutoKeySpatialValues(elem.id, pairs, resizeTimeMs)) {
					this.applyTimelineFrame(resizeTimeMs);
				}
				this.updateAll();
				return;
			}
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateAll();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
		window.addEventListener("keydown", onKeyDown);
	}

	private startElementRotate(e: MouseEvent, elem: DeathScreenElement) {
		const v2Motion = this.getV2Motion();
		const rotateTimeMs = this.timelineCurrentTime;
		const isV2AutoKeyRotate = Boolean(v2Motion) && this.autoKeyEnabled && rotateTimeMs > 0;
		const initialRotation = Number(elem.style?.rotation ?? 0);
		if (!isV2AutoKeyRotate) {
			this.recordHistory();
		}
		this.isRotating = true;
		if (!this.canvasEl) return;

		const rect = this.canvasEl.getBoundingClientRect();
		const elemCenterX = rect.left + (elem.x / 100) * rect.width;
		const elemCenterY = rect.top + (elem.y / 100) * rect.height;

		const onMove = (ev: MouseEvent) => {
			if (!this.isRotating) return;
			const rad = Math.atan2(ev.clientY - elemCenterY, ev.clientX - elemCenterX);
			let deg = Math.round((rad * 180) / Math.PI) + 90;
			if (deg < 0) deg += 360;
			if (deg >= 360) deg -= 360;

			if (!elem.style) elem.style = {};
			elem.style.rotation = deg;
			this.updateCanvas();
			this.updatePropertiesPanel();
		};

		const cleanup = () => {
			this.isRotating = false;
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			window.removeEventListener("keydown", onKeyDown);
		};

		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key !== "Escape") return;
			ev.preventDefault();
			cleanup();
			if (!elem.style) elem.style = {};
			elem.style.rotation = initialRotation;
			this.updateAll();
		};

		const onUp = () => {
			cleanup();
			const finalRotation = Number(elem.style?.rotation ?? 0);
			if (isV2AutoKeyRotate) {
				if (!elem.style) elem.style = {};
				elem.style.rotation = initialRotation;
				if (finalRotation !== initialRotation && this.applyV2AutoKeySpatialProperty(elem.id, "rotate", initialRotation, finalRotation, rotateTimeMs)) {
					this.applyTimelineFrame(rotateTimeMs);
				}
				this.updateAll();
				return;
			}
			if (this.autoKeyEnabled && !this.getV2Motion()) {
				this.addKeyframe(elem.id, "rotation", finalRotation);
			}
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateAll();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
		window.addEventListener("keydown", onKeyDown);
	}

	// --- 6. MARQUEE SELECTION & CONTEXT MENU ---
	private startMarqueeSelection(e: MouseEvent) {
		this.isMarqueeSelecting = true;
		this.marqueeStartX = e.clientX;
		this.marqueeStartY = e.clientY;

		this.marqueeEl = document.createElement("div");
		this.marqueeEl.style.cssText = `
			position: fixed;
			left: ${this.marqueeStartX}px;
			top: ${this.marqueeStartY}px;
			width: 0;
			height: 0;
			border: 1px dashed ${StudioTokens.colors.accent};
			background: ${StudioTokens.colors.accentMuted};
			pointer-events: none;
			z-index: 10000;
		`;
		document.body.appendChild(this.marqueeEl);

		const onMove = (ev: MouseEvent) => {
			if (!this.isMarqueeSelecting || !this.marqueeEl) return;
			const curX = ev.clientX;
			const curY = ev.clientY;
			const l = Math.min(this.marqueeStartX, curX);
			const t = Math.min(this.marqueeStartY, curY);
			const w = Math.abs(curX - this.marqueeStartX);
			const h = Math.abs(curY - this.marqueeStartY);

			this.marqueeEl.style.left = `${l}px`;
			this.marqueeEl.style.top = `${t}px`;
			this.marqueeEl.style.width = `${w}px`;
			this.marqueeEl.style.height = `${h}px`;

			if (this.canvasEl) {
				const rect = this.canvasEl.getBoundingClientRect();
				const elems = this.screen.elements || [];
				this.selectedElementIds.clear();

				elems.forEach((el) => {
					const elX = rect.left + (el.x / 100) * rect.width;
					const elY = rect.top + (el.y / 100) * rect.height;
					if (elX >= l && elX <= l + w && elY >= t && elY <= t + h) {
						this.selectedElementIds.add(el.id);
					}
				});
				this.updateCanvas();
			}
		};

		const onUp = () => {
			this.isMarqueeSelecting = false;
			if (this.marqueeEl) {
				this.marqueeEl.remove();
				this.marqueeEl = null;
			}
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
			this.updateLayersList();
			this.updatePropertiesPanel();
			this.updateStatusBar();
		};

		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
	}

	private showContextMenu(x: number, y: number, elem: DeathScreenElement) {
		if (this.contextMenuEl) this.contextMenuEl.remove();

		this.contextMenuEl = document.createElement("div");
		this.contextMenuEl.className = "studio-context-menu";
		this.contextMenuEl.style.cssText = `
			position: fixed;
			left: ${x}px;
			top: ${y}px;
			width: 200px;
			background: ${StudioTokens.colors.surface1};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			border-radius: ${StudioTokens.radii.md};
			box-shadow: ${StudioTokens.shadows.dropdown};
			padding: 4px;
			z-index: 100000;
			display: flex;
			flex-direction: column;
			gap: 2px;
		`;

		const items = [
			{ l: "Duplicar (Ctrl+D)", icon: "copy", action: () => this.duplicateElement(elem.id) },
			{ l: "Agrupar (Ctrl+G)", icon: "group", action: () => this.groupSelectedElements() },
			{ l: "Desagrupar (Ctrl+Shift+G)", icon: "ungroup", action: () => this.ungroupSelectedElements() },
			{ l: "Centrar en el lienzo", icon: "crosshair", action: () => { this.alignSelectedElements("center-h"); this.alignSelectedElements("center-v"); } },
			{ l: "Copiar Elemento", icon: "copy", action: () => (this.clipboardElement = JSON.parse(JSON.stringify(elem))) },
			{ l: elem.locked ? "Desbloquear" : "Bloquear", icon: elem.locked ? "unlock" : "lock", action: () => { elem.locked = !elem.locked; this.updateAll(); } },
			{ l: elem.visible === false ? "Mostrar" : "Ocultar", icon: elem.visible === false ? "eye" : "eye-off", action: () => { elem.visible = !elem.visible; this.updateAll(); } },
			{ l: "Traer al Frente", icon: "arrow-up", action: () => { elem.zIndex = (this.screen.elements?.length || 10) + 1; this.updateAll(); } },
			{ l: "Enviar al Fondo", icon: "arrow-down", action: () => { elem.zIndex = 1; this.updateAll(); } },
			{ l: "Guardar como componente", icon: "component", action: () => this.createCustomComponentFromSelection(elem.name) },
			{ l: "Eliminar", icon: "trash", danger: true, action: () => this.removeElement(elem.id) },
		];

		items.forEach((it) => {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.style.cssText = `
				display: flex;
				align-items: center;
				gap: 8px;
				padding: 6px 10px;
				background: transparent;
				border: none;
				border-radius: ${StudioTokens.radii.sm};
				color: ${it.danger ? StudioTokens.colors.danger : StudioTokens.colors.textPrimary};
				font-size: ${StudioTokens.typography.sizeSm};
				cursor: pointer;
				text-align: left;
			`;
			btn.innerHTML = `${renderStudioIcon(it.icon as any, 13, it.danger ? StudioTokens.colors.danger : "currentColor")} <span>${it.l}</span>`;
			btn.onmouseenter = () => (btn.style.background = StudioTokens.colors.surface3);
			btn.onmouseleave = () => (btn.style.background = "transparent");
			btn.onclick = () => {
				it.action();
				this.contextMenuEl?.remove();
				if (this.contextMenuOutsideHandler) {
					document.removeEventListener("mousedown", this.contextMenuOutsideHandler);
					this.contextMenuOutsideHandler = null;
				}
				this.contextMenuEl = null;
			};
			this.contextMenuEl!.appendChild(btn);
		});

		if (this.contextMenuOutsideHandler) {
			document.removeEventListener("mousedown", this.contextMenuOutsideHandler);
		}
		this.contextMenuOutsideHandler = (ev: MouseEvent) => {
			if (this.contextMenuEl && !this.contextMenuEl.contains(ev.target as Node)) {
				this.contextMenuEl.remove();
				this.contextMenuEl = null;
				document.removeEventListener("mousedown", this.contextMenuOutsideHandler!);
				this.contextMenuOutsideHandler = null;
			}
		};
		document.addEventListener("mousedown", this.contextMenuOutsideHandler);
		document.body.appendChild(this.contextMenuEl);
	}

	// --- 7. RIGHT INSPECTOR PANEL PREMIUM ---
	private createPropertiesPanel(): HTMLElement {
		const isTestMode = this.activeWorkspaceMode === "test";
		const expandedWidth = this.isAdvancedMode ? this.rightPanelWidth : 248;
		const panelWidth = this.isRightPanelCollapsed ? 22 : expandedWidth;

		const wrapper = document.createElement("div");
		wrapper.className = "death-screen-editor-inspector";
		wrapper.style.cssText = `
			width: ${panelWidth}px;
			flex: 0 0 ${panelWidth}px;
			background: ${StudioTokens.colors.surface1};
			border-left: 1px solid ${StudioTokens.colors.borderSubtle};
			display: ${isTestMode ? "none" : "flex"};
			flex-direction: row;
			overflow: hidden;
			z-index: 10;
		`;

		const collapseRightBtn = document.createElement("button");
		collapseRightBtn.type = "button";
		collapseRightBtn.className = "studio-panel-collapse-btn studio-right-collapse-btn";
		const rightToggleLabel = this.isRightPanelCollapsed ? "Mostrar propiedades" : "Ocultar propiedades";
		collapseRightBtn.title = rightToggleLabel;
		collapseRightBtn.setAttribute("aria-label", rightToggleLabel);
		collapseRightBtn.setAttribute("aria-expanded", String(!this.isRightPanelCollapsed));
		if (!this.isRightPanelCollapsed) {
			collapseRightBtn.style.borderRight = `1px solid ${StudioTokens.colors.borderSubtle}`;
		}
		collapseRightBtn.innerHTML = renderStudioIcon(
			"chevron-right",
			13,
			"currentColor",
			this.isRightPanelCollapsed ? "transform: rotate(180deg);" : "",
		);
		collapseRightBtn.onclick = () => {
			this.isRightPanelCollapsed = !this.isRightPanelCollapsed;
			this.saveLayoutPreferences();
			if (this.container) this.render(this.container);
		};

		this.propertiesPanelEl = document.createElement("div");
		this.propertiesPanelEl.className = "death-screen-editor-inspector-body custom-scrollbar";
		this.propertiesPanelEl.style.cssText = `
			flex: 1;
			min-width: 0;
			display: ${this.isRightPanelCollapsed ? "none" : "flex"};
			flex-direction: column;
			overflow-y: auto;
		`;
		this.updatePropertiesPanel();
		wrapper.append(collapseRightBtn, this.propertiesPanelEl);
		return wrapper;
	}

	private updatePropertiesPanel() {
		this.updateTopBarCodeButton();
		if (!this.propertiesPanelEl) return;
		const prevScroll = this.propertiesPanelEl.firstElementChild ? (this.propertiesPanelEl.firstElementChild as HTMLElement).scrollTop : this.inspectorScrollTop;
		this.propertiesPanelEl.innerHTML = "";

		const selectedCount = this.selectedElementIds.size;
		if (!this.isAdvancedMode) {
			if (selectedCount === 1) {
				const elem = this.screen.elements?.find((e) => e.id === this.selectedElementId);
				if (elem) this.renderSimpleElementInspector(elem);
				else this.renderSimpleGlobalInspector();
			} else if (selectedCount > 1) {
				this.renderSimpleMultiSelectInspector();
			} else {
				this.renderSimpleGlobalInspector();
			}
		} else if (selectedCount === 0) {
			this.renderGlobalInspector();
		} else if (selectedCount > 1) {
			this.renderMultiSelectInspector();
		} else {
			const elem = this.screen.elements?.find((e) => e.id === this.selectedElementId);
			if (elem) this.renderElementInspector(elem);
			else this.renderGlobalInspector();
		}
		const v2Motion = this.getV2Motion();
		const selectedV2LayerId = this.getSelectedElements()[0]?.id;
		const selectedV2Layer = selectedV2LayerId ? v2Motion?.layers.find((layer) => layer.id === selectedV2LayerId) : undefined;
		if (this.isAdvancedMode && v2Motion && (selectedV2Layer?.type === "vector" || selectedV2Layer?.type === "spatial")) {
			this.propertiesPanelEl.appendChild(this.renderSpatialLayerInspector(selectedV2Layer.id));
		}
		if (v2Motion && selectedV2Layer && this.getSelectedElements().length === 1) {
			if (selectedV2Layer.type === "effect_overlay") this.propertiesPanelEl.appendChild(this.renderMotionOverlayInspector(selectedV2Layer.id));
			this.propertiesPanelEl.appendChild(this.renderLayerAdaptInspector(selectedV2Layer.id));
			this.propertiesPanelEl.appendChild(this.renderLayerLifeInspector(selectedV2Layer.id));
			if (MOTION_PARTICLE_LAYER_TYPES.has(selectedV2Layer.type)) {
				const layerId = selectedV2Layer.id;
				this.propertiesPanelEl.appendChild(createMotionParticlesPanel({
					emitter: selectedV2Layer.particles,
					onChange: (next) => this.applyMotionEdit((draft) => {
						const target = draft.layers.find((item) => item.id === layerId);
						if (!target) return;
						if (next) target.particles = next; else delete target.particles;
					}, null),
				}));
			}
		}
		if (v2Motion && selectedV2Layer?.type === "precomp" && this.getSelectedElements().length === 1) {
			this.propertiesPanelEl.appendChild(this.renderComponentInstanceInspector(selectedV2Layer.id));
		}
		if (!v2Motion && this.isAdvancedMode && this.activeLeftTab !== "home") {
			const cardWrap = document.createElement("div");
			cardWrap.className = "studio-inspector-v2-upgrade-wrap";
			cardWrap.style.cssText = `flex: 0 0 auto; padding: 10px 10px 0 10px;`;
			cardWrap.appendChild(this.createV2UpgradeCard());
			this.propertiesPanelEl.prepend(cardWrap);
		}
		if (this.isAdvancedMode && v2Motion && this.selectedMotionTrackIndex !== null && v2Motion.timeline[this.selectedMotionTrackIndex]) {
			const trackSection = this.renderMotionTrackInspector(v2Motion, this.selectedMotionTrackIndex);
			const scrollEl = this.propertiesPanelEl.lastElementChild as HTMLElement | null;
			if (scrollEl && scrollEl !== this.propertiesPanelEl.firstElementChild) {
				scrollEl.prepend(trackSection);
			} else {
				this.propertiesPanelEl.prepend(trackSection);
			}
		}
		if (this.propertiesPanelEl.firstElementChild) {
			(this.propertiesPanelEl.firstElementChild as HTMLElement).scrollTop = prevScroll;
		}
		this.updateContextualActionBar();
		this.syncLayerCodePanelFromComposition();
	}

	private renderSimpleInspectorHeader(title: string, kind = "", layerId?: string): HTMLElement {
		const header = document.createElement("div");
		header.style.cssText = `padding:10px 11px;background:${StudioTokens.colors.surface2};border-bottom:1px solid ${StudioTokens.colors.borderSubtle};display:flex;align-items:center;justify-content:space-between;gap:8px;`;
		const titleWrap = document.createElement("div");
		titleWrap.style.cssText = "min-width:0;display:flex;flex-direction:column;gap:2px;";
		const titleEl = document.createElement("strong");
		titleEl.textContent = title;
		titleEl.style.cssText = `overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${StudioTokens.colors.textPrimary};font-size:${StudioTokens.typography.sizeSm};`;
		titleWrap.appendChild(titleEl);
		if (kind) {
			const kindEl = document.createElement("span");
			kindEl.textContent = kind;
			kindEl.style.cssText = `color:${StudioTokens.colors.textMuted};font-size:${StudioTokens.typography.sizeXs};text-transform:capitalize;`;
			titleWrap.appendChild(kindEl);
		}
		header.appendChild(titleWrap);
		const actionsWrap = document.createElement("div");
		actionsWrap.style.cssText = "flex:0 0 auto;display:flex;align-items:center;gap:5px;";
		if (layerId) {
			actionsWrap.appendChild(this.createCodeTriggerButton(layerId, null, "header"));
		}
		const more = document.createElement("button");
		more.type = "button";
		more.title = "Abrir el Inspector completo y las herramientas profesionales";
		more.setAttribute("aria-label", "Más opciones: abrir editor avanzado");
		more.style.cssText = `flex:0 0 auto;background:transparent;border:1px solid ${StudioTokens.colors.borderNormal};border-radius:${StudioTokens.radii.sm};padding:5px 7px;color:${StudioTokens.colors.textSecondary};font-size:10px;cursor:pointer;`;
		more.textContent = "Más opciones";
		more.onclick = () => this.setAdvancedMode(true);
		actionsWrap.appendChild(more);
		header.appendChild(actionsWrap);
		return header;
	}

	private renderSimpleElementInspector(element: DeathScreenElement) {
		if (!this.propertiesPanelEl) return;
		this.propertiesPanelEl.appendChild(this.renderSimpleInspectorHeader(element.name || "Elemento", element.type === "vector" ? "Gráfico vectorial" : element.type, element.id));
		const body = document.createElement("div");
		body.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:11px;display:flex;flex-direction:column;gap:10px;";
		const update = (mutate: () => void) => {
			this.recordHistory();
			mutate();
			this.onSync();
			this.updateCanvas();
			this.updateLayersList();
		};
		const isText = ["title", "subtitle", "text", "badge"].includes(element.type);
		const isShape = element.type === "shape" || Boolean(element.style?.shapeType);

		if (isText) {
			body.appendChild(this.createTextInput("Contenido", element.content || element.text || "", "Escribe el texto…", (value) => update(() => { element.content = value; })));
			const fonts = [
				{ label: "Rajdhani", value: "'Rajdhani', sans-serif" },
				{ label: "Inter", value: "'Inter', sans-serif" },
				{ label: "Orbitron", value: "'Orbitron', sans-serif" },
			];
			body.appendChild(this.createSelectInput("Fuente", element.style?.fontFamily || "'Rajdhani', sans-serif", fonts, (font) => update(() => { element.style = { ...element.style, fontFamily: font }; })));
			const textGrid = document.createElement("div");
			textGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;";
			textGrid.appendChild(this.createNumericInput("Tamaño", element.style?.fontSize ?? 24, 8, 120, (size) => update(() => { element.style = { ...element.style, fontSize: size }; })));
			textGrid.appendChild(this.createColorPickerInput("Color", element.style?.color || "#ffffff", (color) => update(() => { element.style = { ...element.style, color }; })));
			body.appendChild(textGrid);
			body.appendChild(this.createSelectInput("Alineación", element.style?.textAlign || "center", [
				{ label: "Izquierda", value: "left" }, { label: "Centrada", value: "center" }, { label: "Derecha", value: "right" },
			], (align) => update(() => { element.style = { ...element.style, textAlign: align as any }; })));
		} else if (isShape) {
			body.appendChild(this.createSelectInput("Tipo", element.style?.shapeType || "rectangle", [
				{ label: "Rectángulo", value: "rectangle" }, { label: "Círculo", value: "circle" }, { label: "Píldora", value: "pill" }, { label: "Triángulo", value: "triangle" }, { label: "Estrella", value: "star" }, { label: "Hexágono", value: "hexagon" },
			], (shapeType) => update(() => { element.style = { ...element.style, shapeType: shapeType as any }; })));
			body.appendChild(this.createColorPickerInput("Color", element.style?.backgroundColor || "#18232d", (color) => update(() => { element.style = { ...element.style, backgroundColor: color }; })));
			const shapeGrid = document.createElement("div");
			shapeGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;";
			shapeGrid.appendChild(this.createNumericInput("Ancho (%)", element.width, 1, 100, (width) => update(() => { element.width = width; })));
			shapeGrid.appendChild(this.createNumericInput("Alto (%)", element.height, 1, 100, (height) => update(() => { element.height = height; })));
			body.appendChild(shapeGrid);
			body.appendChild(this.createNumericInput("Borde", element.style?.borderWidth ?? 1, 0, 12, (borderWidth) => update(() => { element.style = { ...element.style, borderWidth }; })));
		} else if (element.type === "action_button") {
			body.appendChild(this.createTextInput("Etiqueta", element.content || element.text || "Reaparecer", "Etiqueta", (content) => update(() => { element.content = content; })));
			body.appendChild(this.createSelectInput("Acción", element.action || "respawn", [
				{ label: "Reaparecer", value: "respawn" }, { label: "Observar", value: "spectate" }, { label: "Reiniciar", value: "restart" }, { label: "Volver a la sala", value: "lobby" },
				{ label: "Observar al asesino", value: "spectate_killer" }, { label: "Cambiar equipamiento", value: "switch_loadout" }, { label: "Reportar", value: "report" },
			], (action) => update(() => { element.action = action as any; })));
			body.appendChild(this.createColorPickerInput("Color", element.style?.backgroundColor || this.screen.accentColor || "#00d2ff", (color) => update(() => { element.style = { ...element.style, backgroundColor: color }; })));
			const sizeGrid = document.createElement("div");
			sizeGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px;";
			sizeGrid.appendChild(this.createNumericInput("Ancho (%)", element.width, 8, 100, (width) => update(() => { element.width = width; })));
			sizeGrid.appendChild(this.createNumericInput("Alto (%)", element.height, 4, 40, (height) => update(() => { element.height = height; })));
			body.appendChild(sizeGrid);
		} else if (element.type === "vector") {
			this.renderVectorInspector(element, body);
		} else {
			body.appendChild(this.createTextInput("Contenido", element.content || element.text || "", "Contenido", (content) => update(() => { element.content = content; })));
			body.appendChild(this.createColorPickerInput("Color", element.style?.color || "#ffffff", (color) => update(() => { element.style = { ...element.style, color }; })));
		}

		body.appendChild(this.renderLightSection(element));

		const actions = document.createElement("div");
		actions.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:2px;";
		actions.append(
			this.createSimpleActionButton("Animar", "play", () => this.setActiveLeftTab("animations")),
			this.createSimpleActionButton("Duplicar", "copy", () => this.duplicateElement(element.id)),
		);
		body.appendChild(actions);
		this.propertiesPanelEl.appendChild(body);
	}

	private renderSimpleMultiSelectInspector() {
		if (!this.propertiesPanelEl) return;
		this.propertiesPanelEl.appendChild(this.renderSimpleInspectorHeader(`${this.selectedElementIds.size} elementos seleccionados`));
		const body = document.createElement("div");
		body.style.cssText = "padding:11px;color:" + StudioTokens.colors.textSecondary + ";font-size:11px;line-height:1.5;";
		body.textContent = "La selección múltiple y sus herramientas completas están disponibles en Avanzado.";
		body.appendChild(this.createSimpleActionButton("Abrir selección avanzada", "settings", () => this.setAdvancedMode(true)));
		this.propertiesPanelEl.appendChild(body);
	}

	private renderSimpleGlobalInspector() {
		if (!this.propertiesPanelEl) return;
		this.propertiesPanelEl.appendChild(this.renderSimpleInspectorHeader(`Pantalla de ${(this.motionContext === "loading" ? "Carga" : this.motionContext === "transition" ? "Transición" : "muerte")}`, "Fondo y acento"));
		const body = document.createElement("div");
		body.style.cssText = "flex:1;min-height:0;overflow-y:auto;padding:11px;display:flex;flex-direction:column;gap:10px;";
		body.appendChild(this.createSimpleActionButton("Elegir fondo", "palette", () => this.setActiveLeftTab("backgrounds")));
		body.appendChild(this.createColorPickerInput("Color de acento", this.screen.accentColor || "#00d2ff", (color) => {
			this.recordHistory();
			this.screen.accentColor = color;
			this.onSync();
			this.updateCanvas();
		}));
		const bg = this.screen.background || {};
		if (bg.type === "viper_cubes") {
			body.appendChild(this.createColorPickerInput("Cubos · principal", bg.cubePrimaryColor || "#16d9ff", (color) => {
				this.recordHistory();
				this.screen.background = { ...bg, cubePrimaryColor: color };
				this.syncLegacyCubeEnvironmentControl("primary", color);
				this.onSync();
				this.updateCanvas();
			}));
			body.appendChild(this.createColorPickerInput("Cubos · secundario", bg.cubeSecondaryColor || "#a34dff", (color) => {
				this.recordHistory();
				this.screen.background = { ...bg, cubeSecondaryColor: color };
				this.syncLegacyCubeEnvironmentControl("secondary", color);
				this.onSync();
				this.updateCanvas();
			}));
			body.appendChild(this.createSliderInput("Intensidad", Math.round((bg.cubeIntensity ?? 0.6) * 100), 0, 100, "%", (value) => {
				this.screen.background = { ...bg, cubeIntensity: value / 100 };
				this.syncLegacyCubeEnvironmentControl("intensity", value / 100);
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			body.appendChild(this.createSliderInput("Velocidad", Math.round((bg.cubeSpeed ?? 0.55) * 100), 0, 150, "%", (value) => {
				this.screen.background = { ...bg, cubeSpeed: value / 100 };
				this.syncLegacyCubeEnvironmentControl("speed", value / 100);
				this.onSync();
			}, () => this.recordHistory()));
			body.appendChild(this.createSliderInput("Escala", Math.round((bg.cubeScale ?? 1) * 100), 50, 200, "%", (value) => {
				this.screen.background = { ...bg, cubeScale: value / 100 };
				this.syncLegacyCubeEnvironmentControl("scale", value / 100);
				this.onSync();
				this.updateCanvas();
			}, () => this.recordHistory()));
			body.appendChild(this.createSliderInput("Desenfoque", Math.round(bg.backdropBlur ?? 0), 0, 24, "px", (value) => {
				this.screen.background = { ...bg, backdropBlur: value };
				this.onSync();
			}, () => this.recordHistory()));
		} else {
			body.appendChild(this.createColorPickerInput("Color de fondo", bg.color || this.screen.backgroundColor || "#090b0e", (color) => {
				this.recordHistory();
				this.screen.background = { ...bg, type: "color", color };
				this.screen.backgroundColor = color;
				this.onSync();
				this.updateCanvas();
			}));
		}
		body.appendChild(this.createSliderInput("Oscurecimiento del fondo", Math.round((bg.overlayOpacity ?? 0) * 100), 0, 100, "%", (value) => {
			this.screen.background = { ...bg, overlayOpacity: value / 100 };
			this.onSync();
			this.updateCanvas();
		}, () => this.recordHistory()));
		this.propertiesPanelEl.appendChild(body);
	}

	private renderGlobalInspector() {
		const header = document.createElement("div");
		header.style.cssText = `padding: 10px 12px; background: ${StudioTokens.colors.surface2}; border-bottom: 1px solid ${StudioTokens.colors.borderSubtle}; display: flex; align-items: center; justify-content: space-between;`;
		header.innerHTML = `
			<div style="display:flex; align-items:center; gap:6px;">
				${renderStudioIcon("settings", 14, StudioTokens.colors.accent)}
				<strong style="color:${StudioTokens.colors.textPrimary}; font-size:${StudioTokens.typography.sizeMd};">Ajustes Globales</strong>
			</div>
			<span style="font-size:10px; color:${StudioTokens.colors.textMuted};">Experiencia</span>
		`;
		this.propertiesPanelEl!.appendChild(header);

		const scroll = document.createElement("div");
		scroll.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px;";
		const motion = this.screen.motion as MotionComposition | undefined;
		if (motion?.backgroundPreset === "bg_voxel_cubes") {
			// Showing the panel never writes defaults into the composition: they are stored on the first real edit.
			const scene = motion.backgroundScene ?? structuredClone(CUBE_DEFAULTS);
			const refreshScene = () => { motion.backgroundScene = scene; this.onSync(); this.updateCanvas(); this.applyTimelineFrame(this.timelineCurrentTime); this.updateTimelineDock(); };
			const box = this.createSectionBox("Escena 3D · Cubos VIPER");
			const layout = document.createElement("select");
			for (const [value,label] of [["orbital","Órbita"],["tunnel","Túnel"],["scatter","Dispersión"]]) { const option=document.createElement("option");option.value=value;option.textContent=label;layout.appendChild(option); }
			layout.value=scene.layout;
			layout.onchange=()=>{scene.layout=layout.value as typeof scene.layout;refreshScene();};
			box.appendChild(layout);
			const colors=document.createElement("input");colors.type="text";colors.value=scene.colors.join(", ");colors.title="Colores hexadecimales separados por coma";
			colors.onchange=()=>{const values=colors.value.split(",").map(v=>v.trim());if(values.length<1||values.length>6||values.some(v=>!/^#[0-9a-fA-F]{6}$/.test(v)))return;scene.colors=values;refreshScene();};
			box.appendChild(colors);
			for (const [key,[min,max]] of Object.entries(BACKGROUND_RANGES)) {
				const row=document.createElement("label");row.style.cssText="display:flex;justify-content:space-between;gap:8px;font-size:11px";row.textContent=key;
				const input=document.createElement("input");input.type="number";input.min=String(min);input.max=String(max);input.step=key==="count"?"1":"0.1";input.value=String(scene[key as keyof typeof scene] ?? CUBE_DEFAULTS[key as keyof typeof CUBE_DEFAULTS]);input.style.cssText="width:70px;background:#111;color:white;border:1px solid #444";
				input.onchange=()=>{const value=Number(input.value);if(!Number.isFinite(value)||value<min||value>max||(key==="count"&&!Number.isInteger(value)))return;(scene as unknown as Record<string,unknown>)[key]=value;refreshScene();};
				row.appendChild(input);box.appendChild(row);
			}
			const addTrack=document.createElement("button");addTrack.type="button";addTrack.textContent="Añadir pista del fondo";
			addTrack.onclick=()=>{if((motion.backgroundTimeline?.length||0)>=16)return;const at=Math.min(this.timelineCurrentTime,Math.max(0,motion.durationMs-1000));(motion.backgroundTimeline ||= []).push({property:"formation",at,duration:Math.min(1000,motion.durationMs-at),from:scene.formation??1,to:scene.formation??1});refreshScene();this.updatePropertiesPanel();};
			box.appendChild(addTrack);
			for (const [index,track] of (motion.backgroundTimeline||[]).entries()) {
				const row=document.createElement("div");row.dataset.backgroundTrackIndex=String(index);row.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:4px;border-top:1px solid #444";
				const isAdvanced=Array.isArray(track.values)||typeof track.at!=="number"||track.phase==="ambient"||(track.ease!==undefined&&typeof track.ease!=="string")||typeof track.from!=="number"||typeof track.to!=="number";
				if(isAdvanced){
					const note=document.createElement("span");note.textContent=`${track.property} · Pista avanzada: se edita en JSON`;note.style.cssText="grid-column:1/-1;font-size:11px;color:#94a3b8";row.appendChild(note);
					const remove=document.createElement("button");remove.textContent="Eliminar pista";remove.onclick=()=>{motion.backgroundTimeline?.splice(index,1);refreshScene();this.updatePropertiesPanel();};row.appendChild(remove);box.appendChild(row);continue;
				}
				const property=document.createElement("select");
				for(const key of Object.keys(BACKGROUND_RANGES).filter(key=>key!=="count")){const option=document.createElement("option");option.value=key;option.textContent=key;property.appendChild(option);}property.value=track.property;
				property.onchange=()=>{track.property=property.value as MotionBackgroundProperty;const value=scene[track.property]??CUBE_DEFAULTS[track.property];track.from=value;track.to=value;refreshScene();this.updatePropertiesPanel();};row.appendChild(property);
				for(const key of ["at","duration","from","to"] as const){const input=document.createElement("input");input.type="number";input.value=String(track[key]);input.title=key;input.style.cssText="min-width:0;background:#111;color:white;border:1px solid #444";input.onchange=()=>{const value=Number(input.value);const currentAt=typeof track.at==="number"?track.at:0;const range=key==="from"||key==="to"?BACKGROUND_RANGES[track.property]:key==="at"?[0,motion.durationMs]:[0,motion.durationMs-currentAt];if(!Number.isFinite(value)||value<range[0]||value>range[1]){input.value=String(track[key]);return;}track[key]=value;refreshScene();};row.appendChild(input);}
				const easing=document.createElement("select");easing.title="Curva de movimiento";for(const value of ["linear","inQuad","outQuad","inOutQuad","inCubic","outCubic","inOutCubic","outExpo","outBack"]){const option=document.createElement("option");option.value=value;option.textContent=value;easing.appendChild(option);}easing.value=typeof track.ease==="string"?track.ease:"linear";easing.onchange=()=>{track.ease=easing.value;refreshScene();};row.appendChild(easing);
				const remove=document.createElement("button");remove.textContent="Eliminar pista";remove.onclick=()=>{motion.backgroundTimeline?.splice(index,1);refreshScene();this.updatePropertiesPanel();};row.appendChild(remove);box.appendChild(row);
			}
			scroll.appendChild(box);
		}
		const toggleControl = (label: string, checked: boolean, onChange: (value: boolean) => void) => {
			const wrap = document.createElement("label"); wrap.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:8px;color:${StudioTokens.colors.textSecondary};font-size:${StudioTokens.typography.sizeSm};`;
			const text = document.createElement("span"); text.textContent = label;
			const input = document.createElement("input"); input.type = "checkbox"; input.checked = checked; input.onchange = () => onChange(input.checked);
			wrap.append(text, input); return wrap;
		};

		// --- 1. CONTROLES ESENCIALES (SIMPLES, VISIBLES) ---
		const simpleCard = document.createElement("div");
		simpleCard.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			border-radius: ${StudioTokens.radii.md};
			padding: 12px;
			display: flex;
			flex-direction: column;
			gap: 10px;
		`;

		simpleCard.appendChild(this.createTextInput("Título Global", this.screen.title || "HAS MUERTO", "", (v) => {
			this.recordHistory();
			this.screen.title = v;
			this.onSync();
			this.updateCanvas();
		}));

		simpleCard.appendChild(this.createColorPickerInput("Color de Acento", this.screen.accentColor || "#00d2ff", (c) => {
			this.recordHistory();
			this.screen.accentColor = c;
			this.onSync();
			this.updateCanvas();
		}));

		// Quick Background Launcher
		const launchBgBtn = document.createElement("button");
		launchBgBtn.type = "button";
		launchBgBtn.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			transition: all 0.15s ease;
		`;
		launchBgBtn.innerHTML = `${renderStudioIcon("palette", 14, StudioTokens.colors.accent)} <span>Explorar Galería de Fondos</span>`;
		launchBgBtn.onclick = () => {
			this.backgroundManager.openGalleryModal(this.screen.background || {}, (newBg) => {
				this.recordHistory();
				this.screen.background = newBg;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updateCanvas();
			});
		};
		simpleCard.appendChild(launchBgBtn);

		// Overlay Opacity slider
		const bg = this.screen.background || {};
		const environment = this.screen.environment || (this.screen.environment = { inheritMapLandscape: false, inheritMapLighting: true });
		const environmentCard = this.createCollapsibleSection("Entorno del mapa", true, "palette");
		environmentCard.content.appendChild(toggleControl("Heredar paisaje del mapa", environment.inheritMapLandscape === true, (checked) => {
			this.recordHistory(); environment.inheritMapLandscape = checked;
			this.onSync(); this.updateCanvas();
		}));
		environmentCard.content.appendChild(toggleControl("Heredar iluminación del mapa", environment.inheritMapLighting !== false, (checked) => {
			this.recordHistory(); environment.inheritMapLighting = checked; this.onSync(); this.updateCanvas();
		}));
		environmentCard.content.appendChild(this.createSelectInput("Iluminación de cubos", environment.inheritMapLighting === false ? "custom" : "map", [
			{ label: "Usar valores del mapa", value: "map" }, { label: "Usar ajustes de esta pantalla", value: "custom" },
		], (value) => { this.recordHistory(); environment.inheritMapLighting = value === "map"; this.onSync(); this.updateCanvas(); }));
		scroll.appendChild(environmentCard.box);

		const rewardConfig = this.screen.rewards || (this.screen.rewards = { enabled: false, title: "Recompensas de la partida", copy: "Resumen de recompensas y estadísticas confirmadas.", layout: "row", rows: [] });
		const rewardCard = this.createCollapsibleSection("Panel de recompensas", true, "star");
		const syncRewards = () => { this.hasUnsavedChanges = true; this.onSync(); this.updateCanvas(); };
		rewardCard.content.appendChild(toggleControl("Mostrar panel", rewardConfig.enabled === true, (checked) => { this.recordHistory(); rewardConfig.enabled = checked; syncRewards(); }));
		rewardCard.content.appendChild(this.createTextInput("Título", rewardConfig.title || "Recompensas de la partida", "Título del panel", (value) => { rewardConfig.title = value; syncRewards(); }));
		rewardCard.content.appendChild(this.createTextInput("Descripción", rewardConfig.copy || "", "Texto de apoyo", (value) => { rewardConfig.copy = value; syncRewards(); }));
		rewardCard.content.appendChild(this.createSelectInput("Distribución", rewardConfig.layout || "row", [
			{ label: "Horizontal", value: "row" }, { label: "Vertical", value: "column" },
		], (value) => { this.recordHistory(); rewardConfig.layout = value as "row" | "column"; syncRewards(); }));
		rewardCard.content.appendChild(this.createColorPickerInput("Acento", rewardConfig.accentColor || this.screen.accentColor, (value) => { rewardConfig.accentColor = value; syncRewards(); }));
		rewardCard.content.appendChild(this.createColorPickerInput("Fondo del panel", rewardConfig.backgroundColor || "#080d16", (value) => { rewardConfig.backgroundColor = value; syncRewards(); }));
		const addReward = document.createElement("button"); addReward.type = "button"; addReward.textContent = "+ Añadir estadística";
		addReward.style.cssText = `width:100%;padding:7px;background:${StudioTokens.colors.surface3};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:${StudioTokens.radii.sm};cursor:pointer;`;
		addReward.onclick = () => { this.recordHistory(); rewardConfig.rows = [...(rewardConfig.rows || []), { id: `stat_${Date.now()}`, type: "stat", label: "Experiencia", dataKey: "xpGained", icon: "✦", color: rewardConfig.accentColor || this.screen.accentColor, visible: true, condition: "always" }]; syncRewards(); this.updatePropertiesPanel(); };
		rewardCard.content.appendChild(addReward);
		(rewardConfig.rows || []).forEach((row, index) => {
			const rowBox = document.createElement("div"); rowBox.style.cssText = `display:flex;flex-direction:column;gap:7px;padding:9px;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};`;
			rowBox.appendChild(this.createTextInput("Etiqueta", row.label, "Etiqueta", (value) => { row.label = value; syncRewards(); }));
			rowBox.appendChild(toggleControl("Fila visible", row.visible !== false, (checked) => { row.visible = checked; syncRewards(); }));
			if (row.type === "reward") rowBox.appendChild(this.createTextInput("ID de recompensa", row.claimId || "", "Clave enviada por el juego", (value) => { row.claimId = value; syncRewards(); }));
			rowBox.appendChild(this.createSelectInput("Dato real", row.type === "reward" ? "claim" : (row.dataKey || "xpGained"), [
				{ label: "XP ganada", value: "xpGained" }, { label: "Puntuación", value: "score" }, { label: "Eliminaciones", value: "killCount" },
				{ label: "Posición", value: "placement" }, { label: "Tiempo vivo", value: "timeAlive" }, { label: "Daño hecho", value: "damageDealt" }, { label: "Daño recibido", value: "damageTaken" }, { label: "Recompensa confirmada por el juego", value: "claim" },
			], (value) => { row.type = value === "claim" ? "reward" : "stat"; if (value !== "claim") { row.dataKey = value as any; delete row.claimId; } else { delete row.dataKey; } syncRewards(); this.updatePropertiesPanel(); }));
			rowBox.appendChild(this.createTextInput("Icono", row.icon || "✦", "Emoji / icono", (value) => { row.icon = value; syncRewards(); }));
			rowBox.appendChild(this.createColorPickerInput("Color", row.color || rewardConfig.accentColor || this.screen.accentColor, (value) => { row.color = value; syncRewards(); }));
			rowBox.appendChild(this.createSelectInput("Condición", row.condition || "always", [
				{ label: "Siempre", value: "always" }, { label: "Solo con reaparición", value: "respawn" }, { label: "Solo fin de partida", value: "game_over" }, { label: "Solo si hay asesino", value: "has_killer" },
			], (value) => { row.condition = value as any; syncRewards(); }));
			const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Eliminar fila"; remove.style.cssText = `padding:5px;background:transparent;color:${StudioTokens.colors.danger};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};cursor:pointer;`;
			remove.onclick = () => { this.recordHistory(); rewardConfig.rows = rewardConfig.rows!.filter((_, rowIndex) => rowIndex !== index); syncRewards(); this.updatePropertiesPanel(); };
			rowBox.appendChild(remove); rewardCard.content.appendChild(rowBox);
		});
		scroll.appendChild(rewardCard.box);

		// Screen conditions card
		const screenConditions = (this.screen as any).conditions || ((this.screen as any).conditions = {});
		const screenCondCard = this.createCollapsibleSection("Condiciones de Pantalla", false, "shield");
		const syncScreenCond = () => { this.hasUnsavedChanges = true; this.onSync(); };

		const sCausesLabel = document.createElement("div");
		sCausesLabel.textContent = "Causas de muerte aplicables:";
		sCausesLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-bottom: 4px;`;
		screenCondCard.content.appendChild(sCausesLabel);

		const sCausesWrap = document.createElement("div");
		sCausesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const causesList: DeathCause[] = ["damage", "fall", "logic", "vehicle"];
		const sCausesSet = new Set(screenConditions.causes || []);
		causesList.forEach((cause) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = sCausesSet.size === 0 || sCausesSet.has(cause);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = cause.toUpperCase();
			badge.onclick = () => {
				if (!screenConditions.causes) screenConditions.causes = [];
				const idx = screenConditions.causes.indexOf(cause);
				if (idx >= 0) screenConditions.causes.splice(idx, 1);
				else screenConditions.causes.push(cause);
				if (screenConditions.causes.length === 0) delete screenConditions.causes;
				syncScreenCond();
				this.updatePropertiesPanel();
			};
			sCausesWrap.appendChild(badge);
		});
		screenCondCard.content.appendChild(sCausesWrap);

		const sStatesLabel = document.createElement("div");
		sStatesLabel.textContent = "Estados de partida aplicables:";
		sStatesLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-top: 8px; margin-bottom: 4px;`;
		screenCondCard.content.appendChild(sStatesLabel);

		const sStatesWrap = document.createElement("div");
		sStatesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const sStatesList: Array<"respawn" | "last_life" | "game_over" | "spectator"> = ["respawn", "last_life", "game_over", "spectator"];
		const sStatesSet = new Set(screenConditions.states || []);
		const sStateLabels: Record<string, string> = {
			respawn: "RESPAWN",
			last_life: "ÚLTIMA VIDA",
			game_over: "GAME OVER",
			spectator: "ESPECTADOR",
		};
		sStatesList.forEach((st) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = sStatesSet.size === 0 || sStatesSet.has(st);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = sStateLabels[st] || st.toUpperCase();
			badge.onclick = () => {
				if (!screenConditions.states) screenConditions.states = [];
				const idx = screenConditions.states.indexOf(st);
				if (idx >= 0) screenConditions.states.splice(idx, 1);
				else screenConditions.states.push(st);
				if (screenConditions.states.length === 0) delete screenConditions.states;
				syncScreenCond();
				this.updatePropertiesPanel();
			};
			sStatesWrap.appendChild(badge);
		});
		screenCondCard.content.appendChild(sStatesWrap);

		const sReqLabel = document.createElement("div");
		sReqLabel.textContent = "Datos requeridos:";
		sReqLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-top: 8px; margin-bottom: 4px;`;
		screenCondCard.content.appendChild(sReqLabel);

		const sReqWrap = document.createElement("div");
		sReqWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const sReqList: Array<"killer" | "countdown"> = ["killer", "countdown"];
		const sReqSet = new Set(screenConditions.requireData || []);
		const sReqLabels: Record<string, string> = {
			killer: "REQUIERE ASESINO",
			countdown: "REQUIERE CUENTA ATRÁS",
		};
		sReqList.forEach((rd) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = sReqSet.has(rd);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = sReqLabels[rd] || rd.toUpperCase();
			badge.onclick = () => {
				if (!screenConditions.requireData) screenConditions.requireData = [];
				const idx = screenConditions.requireData.indexOf(rd);
				if (idx >= 0) screenConditions.requireData.splice(idx, 1);
				else screenConditions.requireData.push(rd);
				if (screenConditions.requireData.length === 0) delete screenConditions.requireData;
				syncScreenCond();
				this.updatePropertiesPanel();
			};
			sReqWrap.appendChild(badge);
		});
		screenCondCard.content.appendChild(sReqWrap);
		scroll.appendChild(screenCondCard.box);
		const overlayOp = Math.round((bg.overlayOpacity ?? 0.4) * 100);
		simpleCard.appendChild(this.createSliderInput("Oscurecimiento / Overlay", overlayOp, 0, 100, "%", (v) => {
			if (!this.screen.background) this.screen.background = { type: "color", color: "#090b0e" };
			this.screen.background.overlayOpacity = v / 100;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
		}));

		// Fullscreen preview action
		const prevBtn = document.createElement("button");
		prevBtn.type = "button";
		prevBtn.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.accentMuted};
			color: ${StudioTokens.colors.accent};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		prevBtn.innerHTML = `${renderStudioIcon("maximize", 14, StudioTokens.colors.accent)} <span>Previsualizar Experiencia</span>`;
		prevBtn.onclick = () => {
			if (this.onPreviewFullscreen) this.onPreviewFullscreen("respawn");
		};
		simpleCard.appendChild(prevBtn);

		scroll.appendChild(simpleCard);
		scroll.appendChild(this.createMotionProgrammingPanel());

		// --- 2. SECCIÓN PLEGABLE AVANZADA: FONDOS PROCEDIMENTALES & RENDER ---
		const advFold = this.createCollapsibleSection("Fondo Avanzado & Render", false, "palette");

		const patterns = [
			{ value: "none", label: "Ninguno (Plano / Gradiente)" },
			{ value: "scanlines", label: "Líneas CRT (Scanlines)" },
			{ value: "grid", label: "Grid Táctico Cuadriculado" },
			{ value: "dots", label: "Matriz de Puntos (Dots)" },
			{ value: "vignette", label: "Viñeta Procedimental" },
			{ value: "voronoi", label: "Resplandor Dual (Voronoi)" },
		];
		advFold.content.appendChild(this.createSelectInput("Patrón de Fondo", bg.pattern || "none", patterns, (pat) => {
			if (!this.screen.background) this.screen.background = { type: "color", color: "#090b0e" };
			this.screen.background.pattern = pat as any;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
		}));

		advFold.content.appendChild(this.createSliderInput("Intensidad de Viñeta", typeof bg.vignette === "number" ? bg.vignette : (bg.vignette ? 35 : 0), 0, 100, "%", (vig) => {
			if (!this.screen.background) this.screen.background = { type: "color", color: "#090b0e" };
			this.screen.background.vignette = vig;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
		}));

		advFold.content.appendChild(this.createColorPickerInput("Color de Tinte Overlay", bg.overlayColor || "rgba(0,0,0,0.4)", (oc) => {
			if (!this.screen.background) this.screen.background = { type: "color", color: "#090b0e" };
			this.screen.background.overlayColor = oc;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateCanvas();
		}));

		scroll.appendChild(advFold.box);
		this.propertiesPanelEl!.appendChild(scroll);
	}

	private createMotionProgrammingPanel(): HTMLElement {
		return renderMotionCodePanel({
			context: this.motionContext,
			allowCssWithoutComposition: true,
			read: () => ({
				css: this.screen.customCss || (this.screen.motion as MotionComposition | undefined)?.css || "",
				composition: this.screen.motion as MotionComposition | undefined,
			}),
			apply: (composition, cssValue) => {
				if (composition && !composition.compatibleTypes.includes(this.motionContext)) {
					const label = this.motionContext === "loading"
						? "pantallas de carga"
						: this.motionContext === "transition"
							? "pantallas de transición"
							: "pantallas de muerte";
					return [`La composición no admite ${label}.`];
				}
				this.recordHistory();
				this.screen.customCss = cssValue;
				if (composition) composition.css = cssValue;
				this.screen.motion = composition;
				if (composition) this.timelineTotalDuration = Math.max(100, composition.durationMs);
				if (composition?.backgroundPreset) {
					const preset = StudioBackgroundManager.PRESETS.find((item) => item.id === composition.backgroundPreset);
					if (preset) this.screen.background = normalizeDeathScreenBackground(preset.config, this.screen.backgroundColor);
				}
				if (composition?.layers.length) this.projectElementsFromMotion(composition);
				this.selectedMotionTrackIndex = null;
				this.studioCreatedGroupIds.clear();
				this.hasUnsavedChanges = true;
				this.onSync();
				if (composition?.schemaVersion === 2) {
					this.scheduleHiddenMotionPreviewRebuild(true);
				} else {
					this.disposeHiddenMotionPreview();
					this.exitCanvasAnimationView();
				}
				this.updateCanvas(); this.updateLayersList(); this.updateTimelineDock(); this.updateStatusBar();
			},
			exportPayload: () => {
				const supportedStyle = new Set(["fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform", "letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth", "borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation", "scaleX", "scaleY", "gradient", "filter", "clipPath"]);
				return this.screen.motion || { schemaVersion:1, name:this.screen.title || "Composición nueva", compatibleTypes:["death"], durationMs:3000, layers:(this.screen.elements || []).map((e) => ({ id:e.id,type:e.type,content:e.content,x:e.x,y:e.y,width:e.width,height:e.height,style:Object.fromEntries(Object.entries(e.style || {}).filter(([key]) => supportedStyle.has(key))),action:e.action })), timeline:[], css:this.screen.customCss || "" };
			},
		});
	}

	private renderMultiSelectInspector() {
		const header = document.createElement("div");
		header.style.cssText = `padding: 10px 12px; background: ${StudioTokens.colors.surface2}; border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};`;
		header.innerHTML = `<strong style="color:${StudioTokens.colors.accent}; font-size:${StudioTokens.typography.sizeMd};">Selección Múltiple (${this.selectedElementIds.size})</strong>`;
		this.propertiesPanelEl!.appendChild(header);

		const scroll = document.createElement("div");
		scroll.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px;";

		const groupBtn = document.createElement("button");
		groupBtn.type = "button";
		groupBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: none;
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		groupBtn.innerHTML = `${renderStudioIcon("group", 14, "#090b0e")} <span>Agrupar Elementos (Ctrl+G)</span>`;
		groupBtn.onclick = () => this.groupSelectedElements();
		scroll.appendChild(groupBtn);

		const saveCompBtn = document.createElement("button");
		saveCompBtn.type = "button";
		saveCompBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.accent};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			padding: 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
		`;
		// One concept per composition: Viper Motion compositions reuse with Components (live instances);
		// the legacy prefab library stays for classic screens and for prefabs already saved.
		const saveCompBtnUsesComponents = Boolean(this.getV2Motion());
		saveCompBtn.innerHTML = `${renderStudioIcon("component", 14, StudioTokens.colors.accent)} <span>${saveCompBtnUsesComponents ? "Crear componente" : "Crear Prefab de Selección"}</span>`;
		saveCompBtn.onclick = () => saveCompBtnUsesComponents ? this.createMotionComponentFromSelection() : this.createCustomComponentFromSelection();
		scroll.appendChild(saveCompBtn);

		// Alignment block in multi-select inspector
		const alignSec = this.createSectionBox("Alineación y Distribución");
		const alignGrid = document.createElement("div");
		alignGrid.style.cssText = "display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;";
		[
			{ l: "Izq", fn: () => this.alignSelectedElements("left") },
			{ l: "Centro H", fn: () => this.alignSelectedElements("center-h") },
			{ l: "Der", fn: () => this.alignSelectedElements("right") },
			{ l: "Arriba", fn: () => this.alignSelectedElements("top") },
			{ l: "Centro V", fn: () => this.alignSelectedElements("center-v") },
			{ l: "Abajo", fn: () => this.alignSelectedElements("bottom") },
			{ l: "Dist H", fn: () => this.distributeSelectedElements("h") },
			{ l: "Dist V", fn: () => this.distributeSelectedElements("v") },
		].forEach((a) => {
			const ab = document.createElement("button");
			ab.type = "button";
			ab.textContent = a.l;
			ab.style.cssText = "background:" + StudioTokens.colors.surface2 + "; color:" + StudioTokens.colors.textPrimary + "; border:1px solid " + StudioTokens.colors.borderNormal + "; border-radius:4px; padding:4px; font-size:10px; cursor:pointer;";
			ab.onclick = a.fn;
			alignGrid.appendChild(ab);
		});
		alignSec.appendChild(alignGrid);
		scroll.appendChild(alignSec);

		this.propertiesPanelEl!.appendChild(scroll);
	}

	private renderElementInspector(elem: DeathScreenElement) {
		const header = document.createElement("div");
		header.style.cssText = `padding: 10px 12px; background: ${StudioTokens.colors.surface2}; border-bottom: 1px solid ${StudioTokens.colors.borderSubtle}; display: flex; align-items: center; justify-content: space-between;`;
		const headerRow = document.createElement("div");
		headerRow.style.cssText = "display:flex; align-items:center; gap:6px;";
		const headerName = document.createElement("strong");
		headerName.style.cssText = `color:${StudioTokens.colors.textPrimary}; font-size:${StudioTokens.typography.sizeMd};`;
		headerName.textContent = elem.name || "";
		const headerType = document.createElement("span");
		headerType.style.cssText = `font-size:9px; color:${StudioTokens.colors.accent}; background:${StudioTokens.colors.accentMuted}; padding:1px 4px; border-radius:2px;`;
		headerType.textContent = studioElementTypeLabel(elem.type);
		headerRow.append(headerName, headerType);
		header.appendChild(headerRow);
		header.appendChild(this.createCodeTriggerButton(elem.id, null, "header"));
		this.propertiesPanelEl!.appendChild(header);

		const scroll = document.createElement("div");
		scroll.style.cssText = "flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px;";

		// 1. Layer Name
		scroll.appendChild(this.createTextInput("Nombre Capa", elem.name, "", (v) => {
			this.recordHistory();
			elem.name = v;
			this.onSync();
			this.updateLayersList();
		}));

		// Container / Group Status
		if (elem.type === "container" || elem.groupId) {
			const isContainer = elem.type === "container";
			const childCount = isContainer ? (this.screen.elements?.filter((e) => e.groupId === elem.id).length || 0) : 0;
			const grpCard = document.createElement("div");
			grpCard.style.cssText = `background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: 4px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; font-size: 11px;`;
			grpCard.innerHTML = `<span>${isContainer ? `Grupo con ${childCount} capa(s)` : `Pertenece a grupo`}</span>`;

			const ungrpBtn = document.createElement("button");
			ungrpBtn.type = "button";
			ungrpBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderNormal}; color:${StudioTokens.colors.textPrimary}; padding:3px 8px; border-radius:3px; font-size:10px; cursor:pointer;`;
			ungrpBtn.textContent = "Desagrupar";
			ungrpBtn.onclick = () => this.ungroupSelectedElements();
			grpCard.appendChild(ungrpBtn);
			scroll.appendChild(grpCard);

			const pfFold = this.createCollapsibleSection("Guardar como Prefab Compuesto", false, "component");
			const makePrefabBtn = document.createElement("button");
			makePrefabBtn.type = "button";
			makePrefabBtn.style.cssText = `width:100%; background:${StudioTokens.colors.surface3}; color:${StudioTokens.colors.accent}; border:1px solid ${StudioTokens.colors.accentBorder}; padding:6px; border-radius:4px; font-size:11px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:5px;`;
			makePrefabBtn.innerHTML = `${renderStudioIcon("component", 13, StudioTokens.colors.accent)} <span>Crear Prefab de este Grupo</span>`;
			makePrefabBtn.onclick = () => this.createCustomComponentFromSelection(elem.name);
			pfFold.content.appendChild(makePrefabBtn);
			scroll.appendChild(pfFold.box);
		}

		// --- CASO A: ELEMENTOS DE TEXTO ---
		if (elem.type === "title" || elem.type === "subtitle" || elem.type === "text" || elem.type === "badge") {
			// NIVEL SIMPLE (Arriba, siempre abierto)
			const simpleBox = this.createSectionBox("Ajustes Esenciales");

			// 1. Contenido
			const textInput = document.createElement("textarea");
			textInput.rows = 2;
			textInput.value = elem.content || elem.text || "";
			textInput.placeholder = "Escribe el texto aquí...";
			textInput.style.cssText = `
				width: 100%;
				box-sizing: border-box;
				background: ${StudioTokens.colors.surface1};
				color: ${StudioTokens.colors.textPrimary};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				padding: 6px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: ${StudioTokens.typography.sizeSm};
				resize: vertical;
				outline: none;
			`;
			textInput.oninput = () => {
				this.recordHistory();
				elem.content = textInput.value;
				this.onSync();
				this.updateCanvas();
			};
			simpleBox.appendChild(textInput);

			// 2. Fuente
			const fonts = [
				{ label: "Rajdhani (Militar Táctico)", value: "'Rajdhani', sans-serif" },
				{ label: "Orbitron (Cyberpunk Sci-Fi)", value: "'Orbitron', sans-serif" },
				{ label: "Black Ops One (Combate)", value: "'Black Ops One', cursive" },
				{ label: "Russo One (Pesado / Brutal)", value: "'Russo One', sans-serif" },
				{ label: "JetBrains Mono (Terminal)", value: "'JetBrains Mono', monospace" },
				{ label: "Playfair Display (Cinemático)", value: "'Playfair Display', serif" },
				{ label: "Inter (Moderno Limpio)", value: "'Inter', sans-serif" },
			];
			simpleBox.appendChild(this.createSelectInput("Fuente", elem.style?.fontFamily || "'Rajdhani', sans-serif", fonts, (f) => {
				if (!elem.style) elem.style = {};
				elem.style.fontFamily = f;
				this.onSync();
				this.updateCanvas();
			}));

			// 3. Tamaño y Color en fila
			const tcGrid = document.createElement("div");
			tcGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px;";
			tcGrid.appendChild(this.createNumericInput("Tamaño (px)", elem.style?.fontSize || 24, 8, 120, (v) => {
				if (!elem.style) elem.style = {};
				elem.style.fontSize = v;
				this.onSync();
				this.updateCanvas();
			}));
			tcGrid.appendChild(this.createColorPickerInput("Color", elem.style?.color || "#ffffff", (c) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "color", elem.style?.color || "#ffffff", c)) return;
				if (!elem.style) elem.style = {};
				elem.style.color = c;
				this.onSync();
				this.updateCanvas();
			}));
			simpleBox.appendChild(tcGrid);

			// 4. Posición Rápida (Izquierda, Centro, Derecha)
			const posRow = document.createElement("div");
			posRow.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
			const posLbl = document.createElement("span");
			posLbl.textContent = "Posición Rápida";
			posLbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
			const posBtns = document.createElement("div");
			posBtns.style.cssText = "display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;";
			[
				{ l: "Izquierda", x: 25, al: "left" },
				{ l: "Centro", x: 50, al: "center" },
				{ l: "Derecha", x: 75, al: "right" },
			].forEach((pb) => {
				const b = document.createElement("button");
				b.type = "button";
				b.textContent = pb.l;
				b.style.cssText = `background:${StudioTokens.colors.surface1}; border:1px solid ${StudioTokens.colors.borderSubtle}; color:${StudioTokens.colors.textPrimary}; font-size:10px; padding:4px; border-radius:3px; cursor:pointer;`;
				b.onclick = () => {
					this.recordHistory();
					elem.x = pb.x;
					if (!elem.style) elem.style = {};
					elem.style.textAlign = pb.al as any;
					this.onSync();
					this.updateCanvas();
				};
				posBtns.appendChild(b);
			});
			posRow.append(posLbl, posBtns);
			simpleBox.appendChild(posRow);

			// 5. Animación Rápida con botón Probar
			const animRow = document.createElement("div");
			animRow.style.cssText = "display: flex; flex-direction: column; gap: 4px; border-top: 1px solid " + StudioTokens.colors.borderSubtle + "; padding-top: 6px;";
			const animHeader = document.createElement("div");
			animHeader.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
			const animLbl = document.createElement("span");
			animLbl.textContent = "Animación Rápida";
			animLbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;

			const testAnimBtn = document.createElement("button");
			testAnimBtn.type = "button";
			testAnimBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.accentBorder}; color:${StudioTokens.colors.accent}; font-size:10px; padding:2px 8px; border-radius:3px; cursor:pointer; display:flex; align-items:center; gap:3px;`;
			testAnimBtn.innerHTML = `${renderStudioIcon("play", 10, StudioTokens.colors.accent)} <span>Probar</span>`;
			testAnimBtn.onclick = () => this.playElementQuickPreview(elem.id);
			animHeader.append(animLbl, testAnimBtn);

			const animPresets = [
				{ value: "none", label: "Ninguna" },
				{ value: "fade", label: "Aparecer Suave" },
				{ value: "slide_up", label: "Deslizar Abajo" },
				{ value: "slide_down", label: "Deslizar Arriba" },
				{ value: "pop", label: "Impacto / Pop" },
				{ value: "rotate_in", label: "Giro Cinemático" },
				{ value: "blur_in", label: "Enfoque Progresivo" },
			];
			const animSelect = this.createSelectInput("", elem.animation?.type || "fade", animPresets, (at) => {
				this.recordHistory();
				if (!elem.animation) elem.animation = {};
				elem.animation.type = at as any;
				this.onSync();
				this.playElementQuickPreview(elem.id);
			});
			animRow.append(animHeader, animSelect);
			simpleBox.appendChild(animRow);

			scroll.appendChild(simpleBox);

			// SECCIONES PLEGABLES DE PERSONALIZACIÓN Y AVANZADO
			// 1. Tipografía Adicional
			const typoFold = this.createCollapsibleSection("Personalizar Tipografía", false, "type");
			const wList = [
				{ label: "Light (300)", value: "300" },
				{ label: "Regular (400)", value: "400" },
				{ label: "SemiBold (600)", value: "600" },
				{ label: "Bold (700)", value: "700" },
				{ label: "Black (900)", value: "900" },
			];
			typoFold.content.appendChild(this.createSelectInput("Peso (Weight)", String(elem.style?.fontWeight || "700"), wList, (w) => {
				if (!elem.style) elem.style = {};
				elem.style.fontWeight = w as any;
				this.onSync();
				this.updateCanvas();
			}));

			const transforms = [
				{ label: "Normal", value: "none" },
				{ label: "MAYÚSCULAS", value: "uppercase" },
				{ label: "minúsculas", value: "lowercase" },
				{ label: "Capitalizar", value: "capitalize" },
			];
			typoFold.content.appendChild(this.createSelectInput("Transformación", elem.style?.textTransform || "none", transforms, (t) => {
				if (!elem.style) elem.style = {};
				elem.style.textTransform = t as any;
				this.onSync();
				this.updateCanvas();
			}));

			typoFold.content.appendChild(this.createSliderInput("Interlineado", elem.style?.lineHeight || 1.2, 0.8, 3, "", (lh) => {
				if (!elem.style) elem.style = {};
				elem.style.lineHeight = lh;
				this.onSync();
				this.updateCanvas();
			}));

			typoFold.content.appendChild(this.createSliderInput("Espaciado de Letras", Number(elem.style?.letterSpacing ?? 0), -2, 25, "px", (ls) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "letterSpacing", Number(elem.style?.letterSpacing ?? 0), ls)) return;
				if (!elem.style) elem.style = {};
				elem.style.letterSpacing = ls;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(typoFold.box);

			// 2. Resplandor y Sombra
			const glowFold = this.createCollapsibleSection("Resplandor y Sombra (Glow)", false, "sparkles");
			const glowRow = document.createElement("div");
			glowRow.style.cssText = "display: flex; gap: 8px; align-items: center;";
			const glowColor = document.createElement("input");
			glowColor.type = "color";
			glowColor.value = "#00d2ff";
			glowColor.style.cssText = "width: 30px; height: 26px; border: none; border-radius: 4px; background: transparent; cursor: pointer;";
			const glowBlur = document.createElement("input");
			glowBlur.type = "range";
			glowBlur.min = "0";
			glowBlur.max = "30";
			glowBlur.value = elem.style?.textShadow ? "12" : "0";
			glowBlur.style.cssText = "flex: 1;";

			const updateGlow = () => {
				const b = parseInt(glowBlur.value);
				if (!elem.style) elem.style = {};
				if (b === 0) {
					delete elem.style.textShadow;
				} else {
					elem.style.textShadow = `0 0 ${b}px ${glowColor.value}, 0 0 ${b * 2}px ${glowColor.value}`;
				}
				this.onSync();
				this.updateCanvas();
			};
			glowColor.oninput = updateGlow;
			glowBlur.oninput = updateGlow;
			glowRow.append(glowColor, glowBlur);
			glowFold.content.appendChild(glowRow);
			scroll.appendChild(glowFold.box);

			// 3. Tokens Dinámicos
			const tokFold = this.createCollapsibleSection("Insertar Tokens Dinámicos", false, "help");
			const chipsRow = document.createElement("div");
			chipsRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
			const tokens = [
				{ label: "Asesino", token: "{killer_name}" },
				{ label: "Arma", token: "{killer_weapon}" },
				{ label: "Daño", token: "{damage_dealt}" },
				{ label: "Respawn", token: "{respawn_seconds}" },
				{ label: "Vidas", token: "{lives_remaining}" },
				{ label: "Modo", token: "{game_mode_name}" },
			];
			tokens.forEach((t) => {
				const chip = document.createElement("button");
				chip.type = "button";
				chip.textContent = `+ ${t.label}`;
				chip.title = `Inserta ${t.token}`;
				chip.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.accentBorder}; color:${StudioTokens.colors.accent}; border-radius:9999px; padding:2px 7px; font-size:10px; cursor:pointer;`;
				chip.onclick = () => {
					this.recordHistory();
					const cur = elem.content || elem.text || "";
					const updated = cur ? `${cur} ${t.token}` : t.token;
					elem.content = updated;
					textInput.value = updated;
					this.onSync();
					this.updateCanvas();
				};
				chipsRow.appendChild(chip);
			});
			tokFold.content.appendChild(chipsRow);
			scroll.appendChild(tokFold.box);

			// 4. Transformación Numérica
			this.renderTransformSection(elem, scroll);

			// 5. Efectos y Fusión
			const effFold = this.createCollapsibleSection("Efectos y Fusión (Blend Mode)", false, "sparkles");
			const bmOptions = [
				{ value: "normal", label: "Normal" },
				{ value: "screen", label: "Screen (Trama)" },
				{ value: "multiply", label: "Multiply (Multiplicar)" },
				{ value: "overlay", label: "Overlay (Superponer)" },
				{ value: "difference", label: "Difference (Inversión)" },
			];
			effFold.content.appendChild(this.createSelectInput("Modo de Fusión", elem.style?.blendMode || (elem.style as any)?.mixBlendMode || "normal", bmOptions, (bm) => {
				if (!elem.style) elem.style = {};
				elem.style.blendMode = bm as any;
				(elem.style as any).mixBlendMode = bm;
				this.onSync();
				this.updateCanvas();
			}));
			effFold.content.appendChild(this.createSliderInput("Opacidad", Math.round((elem.style?.opacity ?? 1) * 100), 0, 100, "%", (op) => {
				const nextOpacity = Math.round(op) / 100;
				if (this.tryV2AutoKey2DProperty(elem.id, "opacity", elem.style?.opacity ?? 1, nextOpacity)) return;
				if (!elem.style) elem.style = {};
				elem.style.opacity = nextOpacity;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(effFold.box);

			// 6. Condiciones de Activación
			this.renderConditionsSection(elem, scroll);

			// Botón de salto al Graph Editor
			const openGraphBtn = document.createElement("button");
			openGraphBtn.type = "button";
			openGraphBtn.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				color: ${StudioTokens.colors.textPrimary};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				padding: 7px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
				display: flex;
				align-items: center;
				justify-content: center;
				gap: 6px;
				margin-top: 4px;
			`;
			openGraphBtn.innerHTML = `${renderStudioIcon("bezier", 13, StudioTokens.colors.accent)} <span>Editar Curvas en Graph Editor</span>`;
			openGraphBtn.onclick = () => {
				this.setLayoutPreset("timeline");
				this.setTimelineViewMode("graph");
			};
			scroll.appendChild(openGraphBtn);
		}

		// --- CASO B: FORMAS GEOMÉTRICAS ---
		else if (elem.type === "shape" || elem.style?.shapeType) {
			// NIVEL SIMPLE (Arriba, siempre abierto)
			const simpleShapeBox = this.createSectionBox("Ajustes Esenciales");

			// 1. Geometría
			const geometries = [
				{ label: "Rectángulo", value: "rectangle" },
				{ label: "Círculo", value: "circle" },
				{ label: "Píldora", value: "pill" },
				{ label: "Triángulo", value: "triangle" },
				{ label: "Estrella", value: "star" },
				{ label: "Hexágono", value: "hexagon" },
				{ label: "Flecha", value: "arrow" },
				{ label: "Cantonera", value: "corner" },
			];
			simpleShapeBox.appendChild(this.createSelectInput("Figura Geométrica", elem.style?.shapeType || "rectangle", geometries, (sh) => {
				if (!elem.style) elem.style = {};
				elem.style.shapeType = sh as any;
				this.onSync();
				this.updateCanvas();
			}));

			// 2. Color Fondo
			simpleShapeBox.appendChild(this.createColorPickerInput("Color de Relleno", elem.style?.backgroundColor || "#121826", (c) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "backgroundColor", elem.style?.backgroundColor || "#121826", c)) return;
				if (!elem.style) elem.style = {};
				elem.style.backgroundColor = c;
				delete elem.style.gradient;
				this.onSync();
				this.updateCanvas();
			}));

			// 3. Tamaño Rápido
			const sGrid = document.createElement("div");
			sGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px;";
			sGrid.appendChild(this.createNumericInput("Ancho (%)", elem.width, 1, 100, (w) => { elem.width = w; this.updateCanvas(); }));
			sGrid.appendChild(this.createNumericInput("Alto (%)", elem.height, 1, 100, (h) => { elem.height = h; this.updateCanvas(); }));
			simpleShapeBox.appendChild(sGrid);

			// 4. Borde Rápido
			const bGrid = document.createElement("div");
			bGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px;";
			bGrid.appendChild(this.createNumericInput("Grosor Borde", elem.style?.borderWidth ?? 1, 0, 16, (bw) => {
				if (!elem.style) elem.style = {};
				elem.style.borderWidth = bw;
				this.onSync();
				this.updateCanvas();
			}));
			bGrid.appendChild(this.createColorPickerInput("Color Borde", elem.style?.borderColor || "rgba(0,210,255,0.4)", (bc) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "borderColor", elem.style?.borderColor || "rgba(0,210,255,0.4)", bc)) return;
				if (!elem.style) elem.style = {};
				elem.style.borderColor = bc;
				this.onSync();
				this.updateCanvas();
			}));
			simpleShapeBox.appendChild(bGrid);

			// 5. Rotación
			simpleShapeBox.appendChild(this.createSliderInput("Rotación", elem.style?.rotation || 0, 0, 360, "°", (r) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "rotate", Number(elem.style?.rotation ?? 0), r)) return;
				if (!elem.style) elem.style = {};
				elem.style.rotation = r;
				this.onSync();
				this.updateCanvas();
			}));

			scroll.appendChild(simpleShapeBox);

			// SECCIONES PLEGABLES
			// 1. Relleno con Gradiente
			const gradFold = this.createCollapsibleSection("Relleno con Gradiente", false, "palette");
			let gAngle = 135;
			let gCol1 = "#00d2ff";
			let gCol2 = "#ff0055";

			const applyGrad = () => {
				if (!elem.style) elem.style = {};
				elem.style.gradient = `linear-gradient(${gAngle}deg, ${gCol1} 0%, ${gCol2} 100%)`;
				this.onSync();
				this.updateCanvas();
			};

			gradFold.content.appendChild(this.createSliderInput("Ángulo", gAngle, 0, 360, "°", (a) => { gAngle = a; applyGrad(); }));
			const gradColGrid = document.createElement("div");
			gradColGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 8px;";
			gradColGrid.appendChild(this.createColorPickerInput("Color 1", gCol1, (c) => { gCol1 = c; applyGrad(); }));
			gradColGrid.appendChild(this.createColorPickerInput("Color 2", gCol2, (c) => { gCol2 = c; applyGrad(); }));
			gradFold.content.appendChild(gradColGrid);

			const removeGradBtn = document.createElement("button");
			removeGradBtn.type = "button";
			removeGradBtn.textContent = "Volver a Color Sólido";
			removeGradBtn.style.cssText = `background:${StudioTokens.colors.surface3}; border:1px solid ${StudioTokens.colors.borderSubtle}; color:${StudioTokens.colors.textSecondary}; font-size:10px; padding:4px; border-radius:3px; cursor:pointer;`;
			removeGradBtn.onclick = () => {
				if (elem.style) delete elem.style.gradient;
				this.onSync();
				this.updateCanvas();
			};
			gradFold.content.appendChild(removeGradBtn);
			scroll.appendChild(gradFold.box);

			// 2. Bordes y Radio
			const borderFold = this.createCollapsibleSection("Bordes Avanzados y Radio", false, "crop");
			const bStyles = [
				{ label: "Sólido", value: "solid" },
				{ label: "Punteado (Dashed)", value: "dashed" },
				{ label: "Puntos (Dotted)", value: "dotted" },
				{ label: "Sin Borde", value: "none" },
			];
			borderFold.content.appendChild(this.createSelectInput("Estilo Borde", elem.style?.borderStyle || "solid", bStyles, (bs) => {
				if (!elem.style) elem.style = {};
				elem.style.borderStyle = bs as any;
				this.onSync();
				this.updateCanvas();
			}));
			borderFold.content.appendChild(this.createSliderInput("Radio de Esquinas", elem.style?.borderRadius || 0, 0, 50, "px", (br) => {
				if (!elem.style) elem.style = {};
				elem.style.borderRadius = br;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(borderFold.box);

			// 3. Glassmorphism y Filtros
			const glassFold = this.createCollapsibleSection("Glassmorphism y Opacidad", false, "sparkles");
			glassFold.content.appendChild(this.createSliderInput("Desenfoque (Blur)", elem.style?.backdropBlur || 0, 0, 30, "px", (bl) => {
				if (!elem.style) elem.style = {};
				elem.style.backdropBlur = bl;
				this.onSync();
				this.updateCanvas();
			}));
			glassFold.content.appendChild(this.createSliderInput("Opacidad", Math.round((elem.style?.opacity ?? 1) * 100), 0, 100, "%", (op) => {
				const nextOpacity = Math.round(op) / 100;
				if (this.tryV2AutoKey2DProperty(elem.id, "opacity", elem.style?.opacity ?? 1, nextOpacity)) return;
				if (!elem.style) elem.style = {};
				elem.style.opacity = nextOpacity;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(glassFold.box);

			// 4. Transformación Numérica + condiciones
			this.renderTransformSection(elem, scroll);
			this.renderConditionsSection(elem, scroll);
		}

		// --- CASO C: BOTÓN DE ACCIÓN ---
		else if (elem.type === "action_button") {
			const btnBox = this.createSectionBox("Ajustes del Botón");
			btnBox.appendChild(this.createTextInput("Texto del Botón", elem.content || elem.text || "REAPARECER", "", (v) => {
				this.recordHistory();
				elem.content = v;
				this.onSync();
				this.updateCanvas();
			}));

			const acts = [
				{ value: "respawn", label: "Reaparecer (Respawn)" },
				{ value: "spectate", label: "Modo Observador" },
				{ value: "restart", label: "Reiniciar Partida" },
				{ value: "lobby", label: "Salir al Lobby" },
				{ value: "spectate_killer", label: "Observar al Asesino" },
				{ value: "switch_loadout", label: "Cambiar Equipamiento (señal)" },
				{ value: "report", label: "Reportar (señal)" },
			];
			btnBox.appendChild(this.createSelectInput("Acción al Pulsar", elem.action || "respawn", acts, (a) => {
				this.recordHistory();
				elem.action = a as any;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(btnBox);
			this.renderTransformSection(elem, scroll);
			this.renderConditionsSection(elem, scroll);
		}

		// --- CASO C2: GRÁFICO VECTORIAL ---
		else if (elem.type === "vector") {
			this.renderVectorInspector(elem, scroll);
			this.renderTransformSection(elem, scroll);
			this.renderConditionsSection(elem, scroll);
		}

		// --- CASO D: WIDGETS DE DATOS (contador, barra, tarjeta del asesino, puesto…) ---
		else {
			const box = this.createSectionBox("Ajustes Esenciales");
			if (elem.type !== "progress_bar" && elem.type !== "killer_card" && elem.type !== "image") {
				box.appendChild(this.createTextInput("Texto / plantilla (admite {tokens})", elem.content || "", "", (v) => {
					this.recordHistory();
					elem.content = v;
					this.onSync();
					this.updateCanvas();
				}));
			}
			box.appendChild(this.createColorPickerInput("Color", elem.style?.color || "#ffffff", (c) => {
				if (this.tryV2AutoKey2DProperty(elem.id, "color", elem.style?.color || "#ffffff", c)) return;
				this.recordHistory();
				if (!elem.style) elem.style = {};
				elem.style.color = c;
				this.onSync();
				this.updateCanvas();
			}));
			scroll.appendChild(box);
			this.renderTransformSection(elem, scroll);
			this.renderConditionsSection(elem, scroll);
		}

		const v2MotionForGroup = this.getV2Motion();
		const v2LayerForGroup = v2MotionForGroup?.layers?.find((l) => l.id === elem.id);
		if (v2MotionForGroup && v2LayerForGroup?.group) {
			scroll.appendChild(this.renderLayerGroupChainSection(v2LayerForGroup.group));
		}
		if (v2MotionForGroup && v2LayerForGroup) {
			scroll.appendChild(this.renderLayerMaskAndOrgSection(elem, v2LayerForGroup));
		}

		scroll.appendChild(this.renderLightSection(elem));
		this.propertiesPanelEl!.appendChild(scroll);
	}

	/** Declarative geometric mask & visual organization controls for v2 layers (Entrega 1). */
	private renderLayerMaskAndOrgSection(elem: DeathScreenElement, layer: MotionLayer): HTMLElement {
		const fold = this.createCollapsibleSection("Máscara y Organización", Boolean(layer.mask || layer.folder || layer.colorTag), "layers");
		const errBox = document.createElement("div");
		errBox.style.cssText = `display:none;color:${StudioTokens.colors.danger};font-size:10px;padding:4px 6px;background:${StudioTokens.colors.dangerBg};border-radius:${StudioTokens.radii.sm};`;
		fold.content.appendChild(errBox);

		const commitLayer = (mutate: (target: MotionLayer, comp: MotionComposition) => void) => {
			const ok = this.applyMotionEdit((comp) => {
				const target = comp.layers.find((l) => l.id === elem.id);
				if (target) mutate(target, comp);
			}, errBox, { rerenderInspector: true });
			if (ok) {
				this.updateCanvas();
				this.updateLayersList();
			}
		};

		// Visual organization (distinct from animation `group`)
		fold.content.appendChild(this.createTextInput("Carpeta visual (organización)", layer.folder || "", "Ej. Encabezado", (val) => {
			commitLayer((target) => {
				const trimmed = val.trim().slice(0, 40);
				if (trimmed) target.folder = trimmed;
				else delete target.folder;
			});
		}));

		const tagOptions = [
			{ value: "", label: "Sin etiqueta" },
			...MOTION_LAYER_COLOR_TAGS.map((tag) => ({ value: tag, label: tag.toUpperCase() })),
		];
		fold.content.appendChild(this.createSelectInput("Etiqueta de color", layer.colorTag || "", tagOptions, (tag) => {
			commitLayer((target) => {
				if (tag) target.colorTag = tag as MotionLayerColorTag;
				else delete target.colorTag;
			});
		}));

		const flagsRow = document.createElement("div");
		flagsRow.style.cssText = "display:flex;gap:8px;align-items:center;font-size:11px;";
		const makeCheck = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
			const lbl = document.createElement("label");
			lbl.style.cssText = `display:flex;align-items:center;gap:4px;color:${StudioTokens.colors.textSecondary};cursor:pointer;`;
			const cb = document.createElement("input");
			cb.type = "checkbox";
			cb.checked = checked;
			cb.onchange = () => onChange(cb.checked);
			lbl.append(cb, document.createTextNode(label));
			return lbl;
		};
		flagsRow.append(
			makeCheck("Bloquear", Boolean(layer.locked), (v) => commitLayer((t) => { if (v) t.locked = true; else delete t.locked; })),
			makeCheck("Ocultar", Boolean(layer.hidden), (v) => commitLayer((t) => { if (v) t.hidden = true; else delete t.hidden; })),
		);
		fold.content.appendChild(flagsRow);

		// Declarative geometric mask
		const maskShapeOptions = [
			{ value: "", label: "Sin máscara" },
			{ value: "rect", label: "Rectángulo" },
			{ value: "circle", label: "Círculo" },
			{ value: "ellipse", label: "Elipse" },
			{ value: "polygon", label: "Rombo / Polígono" },
		];
		fold.content.appendChild(this.createSelectInput("Máscara geométrica", layer.mask?.shape || "", maskShapeOptions, (shape) => {
			commitLayer((target) => {
				if (!shape) {
					delete target.mask;
					return;
				}
				const base: MotionLayerMask = {
					shape: shape as MotionLayerMask["shape"],
					invert: target.mask?.invert ?? false,
					offsetX: target.mask?.offsetX ?? 0,
					offsetY: target.mask?.offsetY ?? 0,
					expand: target.mask?.expand ?? 0,
					radius: target.mask?.radius ?? (shape === "rect" ? 0 : 45),
				};
				if (shape === "polygon") {
					base.points = target.mask?.points ?? [[50, 0], [100, 50], [50, 100], [0, 50]];
				}
				target.mask = base;
			});
		}));

		if (layer.mask) {
			const mask = layer.mask;
			fold.content.appendChild(makeCheck("Invertir máscara (recorte)", Boolean(mask.invert), (v) => {
				commitLayer((t) => { if (t.mask) t.mask.invert = v; });
			}));
			const grid = document.createElement("div");
			grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
			grid.appendChild(this.createNumericInput("Desplaz. X (%)", mask.offsetX ?? 0, -100, 100, (v) => commitLayer((t) => { if (t.mask) t.mask.offsetX = v; })));
			grid.appendChild(this.createNumericInput("Desplaz. Y (%)", mask.offsetY ?? 0, -100, 100, (v) => commitLayer((t) => { if (t.mask) t.mask.offsetY = v; })));
			grid.appendChild(this.createNumericInput("Expansión (%)", mask.expand ?? 0, -50, 50, (v) => commitLayer((t) => { if (t.mask) t.mask.expand = v; })));
			grid.appendChild(this.createNumericInput("Radio (%)", mask.radius ?? 45, 0, 100, (v) => commitLayer((t) => { if (t.mask) t.mask.radius = v; })));
			fold.content.appendChild(grid);

			const revealBtn = document.createElement("button");
			revealBtn.type = "button";
			revealBtn.textContent = "Animar revelación de máscara";
			revealBtn.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.accentBorder};color:${StudioTokens.colors.accent};font-size:10px;padding:4px 8px;border-radius:3px;cursor:pointer;margin-top:4px;`;
			revealBtn.onclick = () => {
				const endClip = compileLayerMaskCss(mask);
				const startClip = mask.shape === "circle" ? "circle(0% at 50% 50%)" : "inset(0% 100% 0% 0%)";
				commitLayer((_target, comp) => {
					comp.timeline.push({
						name: `Máscara ${elem.id}`,
						target: elem.id,
						phase: "enter",
						at: 0,
						duration: 700,
						properties: { clipPath: [startClip, endClip] },
						ease: "outCubic",
					});
				});
			};
			fold.content.appendChild(revealBtn);
		}

		return fold.box;
	}

	private renderLayerGroupChainSection(groupId: string): HTMLElement {
		const box = this.createSectionBox("Coreografía de grupo");
		const info = document.createElement("div");
		info.style.cssText = `font-size: 11px; color: ${StudioTokens.colors.textSecondary};`;
		info.textContent = `Grupo: ${groupId}`;

		const errEl = document.createElement("div");
		errEl.setAttribute("role", "alert");
		errEl.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 10px; line-height: 1.35;`;

		const chainBtn = document.createElement("button");
		chainBtn.type = "button";
		chainBtn.className = "studio-chain-animate-btn";
		chainBtn.textContent = "Animar en cadena";
		chainBtn.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.accentMuted};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			color: ${StudioTokens.colors.accent};
			padding: 6px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 600;
			cursor: pointer;
		`;
		chainBtn.onclick = () => {
			this.createChainAnimationTrack(groupId, false, errEl);
		};

		box.append(info, chainBtn, errEl);
		return box;
	}

	/** "Luz y movimiento": looping viper light effect (and overlay look) for one element. */
	private renderLightSection(elem: DeathScreenElement): HTMLElement {
		const box = this.createSectionBox("Luz y movimiento");
		const update = (mutate: () => void) => {
			this.recordHistory();
			mutate();
			this.onSync();
			this.updateCanvas();
			this.updatePropertiesPanel();
		};
		if (elem.type === "effect_overlay") {
			box.appendChild(this.createSelectInput("Superposición", Object.keys(DEATH_OVERLAY_LABELS).find((k) => elem.content?.includes(k)) || "scanlines",
				Object.entries(DEATH_OVERLAY_LABELS).map(([value, label]) => ({ value, label })),
				(value) => update(() => { elem.content = value; })));
		}
		const current = elem.ambient?.type ?? "none";
		box.appendChild(this.createSelectInput("Efecto continuo", current,
			Object.entries(DEATH_AMBIENT_LABELS).map(([value, label]) => ({ value, label })),
			(value) => update(() => {
				if (value === "none") delete elem.ambient;
				else elem.ambient = { ...elem.ambient, type: value as NonNullable<DeathScreenElement["ambient"]>["type"] };
			})));
		if (elem.ambient) {
			const ambient = elem.ambient;
			// Sliders: one undo step per drag, live canvas while dragging.
			const live = (mutate: () => void) => { mutate(); this.onSync(); this.updateCanvas(); };
			const begin = () => this.recordHistory();
			box.appendChild(this.createSliderInput("Velocidad", Math.round((ambient.speed ?? 1) * 100), 25, 400, "%", (v) => live(() => { ambient.speed = v / 100; }), begin));
			box.appendChild(this.createSliderInput("Intensidad", Math.round((ambient.intensity ?? 1) * 100), 0, 150, "%", (v) => live(() => { ambient.intensity = v / 100; }), begin));
			box.appendChild(this.createColorPickerInput("Color de la luz", ambient.color || this.screen.accentColor || "#08d9ff", (c) => update(() => { ambient.color = c; })));
		}
		return box;
	}

	/** Position, size, rotation and pivot, shared by every element kind. Every edit is undoable and saved. */
	private renderTransformSection(elem: DeathScreenElement, scroll: HTMLElement): void {
		const trFold = this.createCollapsibleSection("Transformación Numérica", false, "crop");
		const edit = (apply: () => void) => {
			this.recordHistory();
			apply();
			this.onSync();
			this.updateCanvas();
		};
		const trGrid = document.createElement("div");
		trGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; grid-gap: 8px;";
		trGrid.appendChild(this.createNumericInput("X (%)", elem.x, 0, 100, (v) => edit(() => { elem.x = Math.max(0, Math.min(100, v)); })));
		trGrid.appendChild(this.createNumericInput("Y (%)", elem.y, 0, 100, (v) => edit(() => { elem.y = Math.max(0, Math.min(100, v)); })));
		trGrid.appendChild(this.createNumericInput("Ancho (%)", elem.width, 0.1, 100, (v) => edit(() => { elem.width = Math.max(0.1, Math.min(100, v)); })));
		trGrid.appendChild(this.createNumericInput("Alto (%)", elem.height, 0.1, 100, (v) => edit(() => { elem.height = Math.max(0.1, Math.min(100, v)); })));
		trFold.content.appendChild(trGrid);
		trFold.content.appendChild(this.createSliderInput("Rotación", elem.style?.rotation || 0, -180, 180, "°", (v) => {
			if (this.tryV2AutoKey2DProperty(elem.id, "rotate", Number(elem.style?.rotation ?? 0), v)) return;
			if (!elem.style) elem.style = {};
			elem.style.rotation = v;
			this.onSync();
			this.updateCanvas();
		}, () => this.recordHistory()));
		trFold.content.appendChild(this.createAnchorPointGrid(elem.style?.transformOrigin || "center center", (orig) => edit(() => {
			if (!elem.style) elem.style = {};
			elem.style.transformOrigin = orig;
		})));
		scroll.appendChild(trFold.box);
	}

	/** When an element shows (causes, states, roles, required data), shared by every element kind. */
	private renderConditionsSection(elem: DeathScreenElement, scroll: HTMLElement): void {
		const condFold = this.createCollapsibleSection("Condiciones de Activación", false, "shield");
		const causesLabel = document.createElement("div");
		causesLabel.textContent = "Causas de muerte:";
		causesLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-bottom: 4px;`;
		condFold.content.appendChild(causesLabel);

		const causesWrap = document.createElement("div");
		causesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const causes: DeathCause[] = ["damage", "fall", "logic", "vehicle"];
		const elemCauses = new Set(elem.conditions?.causes || []);
		causes.forEach((cause) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = elemCauses.size === 0 || elemCauses.has(cause);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = cause.toUpperCase();
			badge.onclick = () => {
				if (!elem.conditions) elem.conditions = {};
				if (!elem.conditions.causes) elem.conditions.causes = [];
				const idx = elem.conditions.causes.indexOf(cause);
				if (idx >= 0) elem.conditions.causes.splice(idx, 1);
				else elem.conditions.causes.push(cause);
				if (elem.conditions.causes.length === 0) delete elem.conditions.causes;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updatePropertiesPanel();
			};
			causesWrap.appendChild(badge);
		});
		condFold.content.appendChild(causesWrap);

		const statesLabel = document.createElement("div");
		statesLabel.textContent = "Estados de partida:";
		statesLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-top: 8px; margin-bottom: 4px;`;
		condFold.content.appendChild(statesLabel);

		const statesWrap = document.createElement("div");
		statesWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const statesList: Array<"respawn" | "last_life" | "game_over" | "spectator"> = ["respawn", "last_life", "game_over", "spectator"];
		const elemStates = new Set(elem.conditions?.states || []);
		const stateLabels: Record<string, string> = {
			respawn: "RESPAWN",
			last_life: "ÚLTIMA VIDA",
			game_over: "GAME OVER",
			spectator: "ESPECTADOR",
		};
		statesList.forEach((st) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = elemStates.size === 0 || elemStates.has(st);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = stateLabels[st] || st.toUpperCase();
			badge.onclick = () => {
				if (!elem.conditions) elem.conditions = {};
				if (!elem.conditions.states) elem.conditions.states = [];
				const idx = elem.conditions.states.indexOf(st);
				if (idx >= 0) elem.conditions.states.splice(idx, 1);
				else elem.conditions.states.push(st);
				if (elem.conditions.states.length === 0) delete elem.conditions.states;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updatePropertiesPanel();
			};
			statesWrap.appendChild(badge);
		});
		condFold.content.appendChild(statesWrap);

		const reqLabel = document.createElement("div");
		reqLabel.textContent = "Datos requeridos en contexto:";
		reqLabel.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted}; margin-top: 8px; margin-bottom: 4px;`;
		condFold.content.appendChild(reqLabel);

		const reqWrap = document.createElement("div");
		reqWrap.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
		const reqList: Array<"killer" | "countdown"> = ["killer", "countdown"];
		const elemReq = new Set(elem.conditions?.requireData || []);
		const reqLabels: Record<string, string> = {
			killer: "REQUIERE ASESINO",
			countdown: "REQUIERE CUENTA ATRÁS",
		};
		reqList.forEach((rd) => {
			const badge = document.createElement("button");
			badge.type = "button";
			const isActive = elemReq.has(rd);
			badge.style.cssText = `
				background: ${isActive ? StudioTokens.colors.surface3 : "transparent"};
				border: 1px solid ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${isActive ? StudioTokens.colors.accent : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: 9999px;
				font-size: 10px;
				cursor: pointer;
			`;
			badge.textContent = reqLabels[rd] || rd.toUpperCase();
			badge.onclick = () => {
				if (!elem.conditions) elem.conditions = {};
				if (!elem.conditions.requireData) elem.conditions.requireData = [];
				const idx = elem.conditions.requireData.indexOf(rd);
				if (idx >= 0) elem.conditions.requireData.splice(idx, 1);
				else elem.conditions.requireData.push(rd);
				if (elem.conditions.requireData.length === 0) delete elem.conditions.requireData;
				this.hasUnsavedChanges = true;
				this.onSync();
				this.updatePropertiesPanel();
			};
			reqWrap.appendChild(badge);
		});
		condFold.content.appendChild(reqWrap);
		scroll.appendChild(condFold.box);
	}

	private renderVectorInspector(elem: DeathScreenElement, container: HTMLElement): void {
		const motion = this.getV2Motion();
		const layer = motion?.layers?.find((l) => l.id === elem.id && l.type === "vector");
		if (!motion || !layer) {
			const box = this.createSectionBox("Figuras");
			const note = document.createElement("p");
			note.textContent = "Esta capa vectorial requiere una composición Viper Motion v2.";
			note.style.cssText = `margin:0;font-size:11px;line-height:1.45;color:${StudioTokens.colors.textSecondary};`;
			box.appendChild(note);
			container.appendChild(box);
			return;
		}

		type VectorGradient = {
			id: string;
			kind: "linear" | "radial";
			angle?: number;
			cx?: number;
			cy?: number;
			r?: number;
			stops: [string, number][];
		};

		const shapesBox = this.createSectionBox("Figuras");
		const errBox = document.createElement("div");
		errBox.setAttribute("role", "alert");
		errBox.style.cssText = `display:none;color:${StudioTokens.colors.danger};font-size:10px;line-height:1.35;padding:5px 7px;background:${StudioTokens.colors.dangerBg};border-radius:${StudioTokens.radii.sm};`;
		shapesBox.appendChild(errBox);

		// Creative Vector Lab quick-shape creation & morph compatibility check
		const vlabBar = document.createElement("div");
		vlabBar.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;";
		const vlabKinds: Array<{ kind: VectorPrimitiveKind; label: string }> = [
			{ kind: "polygon", label: "+ Polígono" },
			{ kind: "star", label: "+ Estrella" },
			{ kind: "curve", label: "+ Curva" },
			{ kind: "arc", label: "+ Arco" },
		];
		for (const item of vlabKinds) {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = item.label;
			btn.style.cssText = `background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderNormal};color:${StudioTokens.colors.textPrimary};font-size:10px;padding:3px 6px;border-radius:3px;cursor:pointer;`;
			btn.onclick = () => {
				const existing = layer.shapes || [];
				if (existing.length >= MOTION_LIMITS.shapesPerLayer) {
					errBox.textContent = `Máximo ${MOTION_LIMITS.shapesPerLayer} figuras por capa.`;
					errBox.style.display = "block";
					return;
				}
				const nextId = `${item.kind}_${existing.length + 1}`;
				const shape = createVectorPrimitiveShape(item.kind, nextId);
				this.applyMotionEdit((comp) => {
					const targetLayer = comp.layers.find((l) => l.id === elem.id && l.type === "vector");
					if (targetLayer) targetLayer.shapes = [...(targetLayer.shapes || []), shape];
				}, errBox, { rerenderInspector: true });
				this.updateCanvas();
			};
			vlabBar.appendChild(btn);
		}
		if ((layer.shapes?.length ?? 0) >= 2) {
			const morphBtn = document.createElement("button");
			morphBtn.type = "button";
			morphBtn.textContent = "Comprobar transformación";
			morphBtn.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.accentBorder};color:${StudioTokens.colors.accent};font-size:10px;padding:3px 6px;border-radius:3px;cursor:pointer;`;
			morphBtn.onclick = () => {
				const report = analyzeMorphCompatibility(layer.shapes![0]!, layer.shapes![1]!);
				this.showStatusMessage(
					report.compatible
						? `Transformación compatible (${report.sourceVertexCount} vértices).`
						: `Morph: ${report.warnings[0]}`,
				);
			};
			vlabBar.appendChild(morphBtn);
		}
		shapesBox.appendChild(vlabBar);

		const showErr = (msg: string) => {
			errBox.textContent = msg;
			errBox.style.display = "block";
		};

		const commitVector = (mutate: (targetLayer: MotionLayer, comp: MotionComposition) => void): boolean => {
			const ok = this.applyMotionEdit((comp) => {
				const targetLayer = comp.layers.find((l) => l.id === elem.id && l.type === "vector");
				if (!targetLayer) return;
				mutate(targetLayer, comp);
			}, errBox, { rerenderInspector: true });
			if (ok) {
				this.updateCanvas();
			}
			return ok;
		};

		const inputStyle = `
			width: 100%;
			box-sizing: border-box;
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			outline: none;
		`;

		const createSmallBtn = (label: string, onClick: () => void, active = false): HTMLButtonElement => {
			const b = document.createElement("button");
			b.type = "button";
			b.textContent = label;
			b.style.cssText = `
				background: ${active ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface1};
				border: 1px solid ${active ? StudioTokens.colors.accentBorder : StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.sm};
				padding: 5px 7px;
				font-size: 11px;
				color: ${StudioTokens.colors.textPrimary};
				cursor: pointer;
				text-align: left;
			`;
			b.onclick = onClick;
			return b;
		};

		const createVectorColorRow = (label: string, value: string, onCommit: (color: string) => boolean): HTMLElement => {
			const wrap = document.createElement("div");
			wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
			const lbl = document.createElement("span");
			lbl.textContent = label;
			lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
			const row = document.createElement("div");
			row.style.cssText = "display: flex; align-items: center; gap: 6px;";

			const picker = document.createElement("input");
			picker.type = "color";
			picker.value = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#00d2ff";
			picker.setAttribute("aria-label", label);
			picker.style.cssText = "width: 28px; height: 26px; border: none; padding: 0; background: transparent; cursor: pointer; border-radius: 4px;";

			const textInput = document.createElement("input");
			textInput.type = "text";
			textInput.value = value;
			textInput.setAttribute("aria-label", `${label} (valor)`);
			textInput.style.cssText = `${inputStyle} flex: 1; font-family: ${StudioTokens.typography.fontMono};`;

			picker.oninput = () => { textInput.value = picker.value; };
			picker.onchange = () => {
				if (!onCommit(picker.value)) {
					picker.value = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#00d2ff";
					textInput.value = value;
				}
			};
			textInput.onchange = () => {
				const next = textInput.value.trim();
				if (!onCommit(next)) {
					textInput.value = value;
				}
			};
			row.append(picker, textInput);
			wrap.append(lbl, row);
			return wrap;
		};

		const createVectorSliderRow = (
			label: string,
			value: number,
			min: number,
			max: number,
			step: number,
			unit: string,
			onCommit: (next: number) => boolean,
		): HTMLElement => {
			const wrap = document.createElement("div");
			wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
			const top = document.createElement("div");
			top.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
			const lbl = document.createElement("span");
			lbl.textContent = label;
			lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
			const valSpan = document.createElement("span");
			valSpan.textContent = `${value}${unit}`;
			valSpan.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textMuted}; font-family: ${StudioTokens.typography.fontMono};`;
			top.append(lbl, valSpan);

			const slider = document.createElement("input");
			slider.type = "range";
			slider.min = String(min);
			slider.max = String(max);
			slider.step = String(step);
			slider.value = String(value);
			slider.setAttribute("aria-label", label);
			slider.style.cssText = "width: 100%;";
			slider.oninput = () => { valSpan.textContent = `${slider.value}${unit}`; };
			slider.onchange = () => {
				const parsed = Number(slider.value);
				if (!onCommit(parsed)) {
					slider.value = String(value);
					valSpan.textContent = `${value}${unit}`;
				}
			};
			wrap.append(top, slider);
			return wrap;
		};

		const kindLabels: Record<MotionShape["kind"], string> = {
			rect: "Rectángulo",
			circle: "Círculo",
			ellipse: "Elipse",
			line: "Línea",
			polyline: "Polilínea",
			polygon: "Polígono",
			path: "Trazado",
		};

		const shapes: MotionShape[] = Array.isArray(layer.shapes) ? layer.shapes : [];
		const gradients: VectorGradient[] = Array.isArray(layer.gradients) ? (layer.gradients as VectorGradient[]) : [];

		if (!this.selectedVectorShapeId || !shapes.some((s) => s.id === this.selectedVectorShapeId)) {
			this.selectedVectorShapeId = shapes[0]?.id ?? null;
		}
		const selectedShape = shapes.find((s) => s.id === this.selectedVectorShapeId) ?? null;

		const nextUniqueId = (prefix: string, existing: string[]): string => {
			const used = new Set(existing);
			let n = 1;
			while (used.has(`${prefix}-${n}`)) n++;
			return `${prefix}-${n}`;
		};

		// 1. Lista de figuras
		const listWrap = document.createElement("div");
		listWrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		shapes.forEach((shape) => {
			const isSelected = shape.id === this.selectedVectorShapeId;
			const btn = createSmallBtn(`${kindLabels[shape.kind] || shape.kind} ${shapes.filter((other) => other.kind === shape.kind).indexOf(shape) + 1}`, () => {
				this.selectedVectorShapeId = shape.id;
				this.updatePropertiesPanel();
			}, isSelected);
			btn.setAttribute("aria-pressed", String(isSelected));
			listWrap.appendChild(btn);
		});
		shapesBox.appendChild(listWrap);

		// 2. + Figura
		const addLabel = document.createElement("span");
		addLabel.textContent = "+ Figura";
		addLabel.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary}; font-weight: 600;`;
		shapesBox.appendChild(addLabel);

		const makeStarPoints = (): [number, number][] => {
			const pts: [number, number][] = [];
			for (let i = 0; i < 10; i++) {
				const angle = (-Math.PI / 2) + (i * Math.PI) / 5;
				const radius = i % 2 === 0 ? 42 : 18;
				pts.push([
					Math.round((50 + Math.cos(angle) * radius) * 10) / 10,
					Math.round((50 + Math.sin(angle) * radius) * 10) / 10,
				]);
			}
			return pts;
		};

		const addPresets: Array<{ label: string; build: (id: string) => MotionShape }> = [
			{ label: "Rectángulo", build: (id) => ({ id, kind: "rect", x: 15, y: 20, width: 70, height: 60, rx: 6, ry: 6, fill: "#00d2ff" }) },
			{ label: "Círculo", build: (id) => ({ id, kind: "circle", cx: 50, cy: 50, r: 40, fill: "#00d2ff" }) },
			{ label: "Elipse", build: (id) => ({ id, kind: "ellipse", cx: 50, cy: 50, rx: 42, ry: 26, fill: "#00d2ff" }) },
			{ label: "Línea", build: (id) => ({ id, kind: "line", x1: 10, y1: 50, x2: 90, y2: 50, stroke: "#00d2ff", strokeWidth: 4, strokeLinecap: "round" }) },
			{ label: "Estrella", build: (id) => ({ id, kind: "polygon", points: makeStarPoints(), fill: "#ffd166" }) },
			{ label: "Onda", build: (id) => ({ id, kind: "path", d: "M 5 50 Q 27 20 50 50 T 95 50", fill: "none", stroke: "#00d2ff", strokeWidth: 4, strokeLinecap: "round" }) },
		];

		const presetGrid = document.createElement("div");
		presetGrid.style.cssText = "display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;";
		addPresets.forEach((preset) => {
			const b = createSmallBtn(preset.label, () => {
				if (shapes.length >= MOTION_LIMITS.shapesPerLayer) {
					showErr(`Máximo ${MOTION_LIMITS.shapesPerLayer} figuras por capa.`);
					return;
				}
				const newId = nextUniqueId("figura", shapes.map((s) => s.id));
				const prevSelected = this.selectedVectorShapeId;
				this.selectedVectorShapeId = newId;
				const ok = commitVector((tl) => {
					if (!Array.isArray(tl.shapes)) tl.shapes = [];
					tl.shapes.push(preset.build(newId));
				});
				if (!ok) {
					this.selectedVectorShapeId = prevSelected;
				}
			});
			b.style.textAlign = "center";
			presetGrid.appendChild(b);
		});
		shapesBox.appendChild(presetGrid);

		// 3. Duplicar y Eliminar figura
		const actionRow = document.createElement("div");
		actionRow.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";
		const dupBtn = createSmallBtn("Duplicar", () => {
			if (!selectedShape) return;
			if (shapes.length >= MOTION_LIMITS.shapesPerLayer) {
				showErr(`Máximo ${MOTION_LIMITS.shapesPerLayer} figuras por capa.`);
				return;
			}
			const newId = nextUniqueId("figura", shapes.map((s) => s.id));
			const prevSelected = this.selectedVectorShapeId;
			this.selectedVectorShapeId = newId;
			const ok = commitVector((tl) => {
				const src = tl.shapes?.find((s) => s.id === selectedShape.id);
				if (!src || !tl.shapes) return;
				const clone = structuredClone(src);
				clone.id = newId;
				tl.shapes.push(clone);
			});
			if (!ok) {
				this.selectedVectorShapeId = prevSelected;
			}
		});
		dupBtn.style.textAlign = "center";

		const delBtn = createSmallBtn("Eliminar", () => {
			if (!selectedShape) return;
			if (shapes.length <= 1) {
				showErr("No se puede eliminar la última figura: la capa necesita al menos una.");
				return;
			}
			const idx = shapes.findIndex((s) => s.id === selectedShape.id);
			const nextSelected = shapes[idx > 0 ? idx - 1 : 1]?.id ?? null;
			const prevSelected = this.selectedVectorShapeId;
			this.selectedVectorShapeId = nextSelected;
			const ok = commitVector((tl) => {
				if (!Array.isArray(tl.shapes)) return;
				const removeIdx = tl.shapes.findIndex((s) => s.id === selectedShape.id);
				if (removeIdx >= 0) tl.shapes.splice(removeIdx, 1);
			});
			if (!ok) {
				this.selectedVectorShapeId = prevSelected;
			}
		});
		delBtn.style.textAlign = "center";
		delBtn.style.color = StudioTokens.colors.danger;
		actionRow.append(dupBtn, delBtn);
		shapesBox.appendChild(actionRow);

		// 4. Propiedades de la figura seleccionada
		if (selectedShape) {
			const propCard = document.createElement("div");
			propCard.style.cssText = `background:${StudioTokens.colors.surface1};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};padding:8px;display:flex;flex-direction:column;gap:8px;`;

			const propHead = document.createElement("span");
			propHead.textContent = `Propiedades · ${kindLabels[selectedShape.kind] || selectedShape.kind}`;
			propHead.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.textPrimary};`;
			propCard.appendChild(propHead);

			const mutateSelectedShape = (fn: (shape: MotionShape) => void): boolean => commitVector((tl) => {
				const target = tl.shapes?.find((s) => s.id === selectedShape.id);
				if (target) fn(target);
			});

			const numericKeysByKind: Record<MotionShape["kind"], Array<{ key: string; label: string; min?: number; optional?: boolean }>> = {
				rect: [
					{ key: "x", label: "x" },
					{ key: "y", label: "y" },
					{ key: "width", label: "Ancho", min: 0 },
					{ key: "height", label: "Alto", min: 0 },
					{ key: "rx", label: "Radio X", min: 0, optional: true },
					{ key: "ry", label: "Radio Y", min: 0, optional: true },
				],
				circle: [
					{ key: "cx", label: "Centro X" },
					{ key: "cy", label: "Centro Y" },
					{ key: "r", label: "Radio", min: 0 },
				],
				ellipse: [
					{ key: "cx", label: "Centro X" },
					{ key: "cy", label: "Centro Y" },
					{ key: "rx", label: "Radio X", min: 0 },
					{ key: "ry", label: "Radio Y", min: 0 },
				],
				line: [
					{ key: "x1", label: "Inicio X" },
					{ key: "y1", label: "Inicio Y" },
					{ key: "x2", label: "Fin X" },
					{ key: "y2", label: "Fin Y" },
				],
				polyline: [],
				polygon: [],
				path: [],
			};

			const numSpecs = numericKeysByKind[selectedShape.kind] || [];
			if (numSpecs.length > 0) {
				const geoGrid = document.createElement("div");
				geoGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";
				for (const spec of numSpecs) {
					const field = document.createElement("div");
					field.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
					const lbl = document.createElement("span");
					lbl.textContent = spec.label;
					lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
					const inp = document.createElement("input");
					inp.type = "number";
					inp.step = "any";
					if (spec.min !== undefined) inp.min = String(spec.min);
					inp.setAttribute("aria-label", spec.label);
					const prevVal = selectedShape[spec.key];
					inp.value = typeof prevVal === "number" ? String(prevVal) : "";
					inp.style.cssText = inputStyle;
					inp.onchange = () => {
						const raw = inp.value.trim();
						if (spec.optional && raw === "") {
							const ok = mutateSelectedShape((s) => { delete s[spec.key]; });
							if (!ok) inp.value = typeof prevVal === "number" ? String(prevVal) : "";
							return;
						}
						const parsed = Number(raw);
						if (!Number.isFinite(parsed)) {
							showErr(`${spec.label}: escribe un número válido.`);
							inp.value = typeof prevVal === "number" ? String(prevVal) : "";
							return;
						}
						const ok = mutateSelectedShape((s) => { s[spec.key] = parsed; });
						if (!ok) {
							inp.value = typeof prevVal === "number" ? String(prevVal) : "";
						}
					};
					field.append(lbl, inp);
					geoGrid.appendChild(field);
				}
				propCard.appendChild(geoGrid);
			}

			if (selectedShape.kind === "polygon" || selectedShape.kind === "polyline") {
				const rawPts = Array.isArray(selectedShape.points) ? (selectedShape.points as [number, number][]) : [];
				const formattedPts = rawPts.map((p) => `${p[0]},${p[1]}`).join(" ");
				const ptsWrap = document.createElement("div");
				ptsWrap.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
				const ptsLbl = document.createElement("span");
				ptsLbl.textContent = "Puntos (x,y)";
				ptsLbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
				const ptsInp = document.createElement("input");
				ptsInp.type = "text";
				ptsInp.value = formattedPts;
				ptsInp.placeholder = "50,8 90,90 10,90";
				ptsInp.setAttribute("aria-label", "Puntos");
				ptsInp.style.cssText = `${inputStyle} font-family: ${StudioTokens.typography.fontMono};`;
				ptsInp.onchange = () => {
					const tokens = ptsInp.value.trim().split(/[\s,;]+/).filter(Boolean);
					if (tokens.length < 4 || tokens.length % 2 !== 0) {
						showErr("Puntos inválidos: usa al menos 2 pares x,y separados por espacios.");
						ptsInp.value = formattedPts;
						return;
					}
					const parsed: [number, number][] = [];
					for (let i = 0; i < tokens.length; i += 2) {
						const x = Number(tokens[i]);
						const y = Number(tokens[i + 1]);
						if (!Number.isFinite(x) || !Number.isFinite(y)) {
							showErr("Puntos inválidos: todas las coordenadas deben ser números.");
							ptsInp.value = formattedPts;
							return;
						}
						parsed.push([x, y]);
					}
					const ok = mutateSelectedShape((s) => { s.points = parsed; });
					if (!ok) {
						ptsInp.value = formattedPts;
					}
				};
				ptsWrap.append(ptsLbl, ptsInp);
				propCard.appendChild(ptsWrap);
			}

			if (selectedShape.kind === "path") {
				const prevD = typeof selectedShape.d === "string" ? selectedShape.d : "";
				const dWrap = document.createElement("div");
				dWrap.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
				const dLbl = document.createElement("span");
				dLbl.textContent = "Trazado (d)";
				dLbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
				const dInp = document.createElement("input");
				dInp.type = "text";
				dInp.value = prevD;
				dInp.placeholder = "M 5 50 Q 27 20 50 50 T 95 50";
				dInp.setAttribute("aria-label", "Trazado (d)");
				dInp.style.cssText = `${inputStyle} font-family: ${StudioTokens.typography.fontMono};`;
				dInp.onchange = () => {
					const nextD = dInp.value.trim();
					const ok = mutateSelectedShape((s) => { s.d = nextD; });
					if (!ok) {
						dInp.value = prevD;
					}
				};
				dWrap.append(dLbl, dInp);
				propCard.appendChild(dWrap);
			}

			// Relleno (color, Sin relleno o degradado de la capa)
			const currentFill = typeof selectedShape.fill === "string" ? selectedShape.fill : "";
			const fillMode = currentFill === "none"
				? "none"
				: (currentFill.startsWith("url(#") ? currentFill : "color");
			const fillOptions: Array<{ value: string; label: string }> = [
				{ value: "color", label: "Color" },
				{ value: "none", label: "Sin relleno" },
				...gradients.map((g) => ({ value: `url(#${g.id})`, label: `Degradado: ${g.id}` })),
			];
			propCard.appendChild(this.createSelectInput("Relleno", fillMode, fillOptions, (mode) => {
				mutateSelectedShape((s) => {
					if (mode === "none") {
						s.fill = "none";
					} else if (mode === "color") {
						s.fill = currentFill && currentFill !== "none" && !currentFill.startsWith("url(#") ? currentFill : "#00d2ff";
					} else {
						s.fill = mode;
					}
				});
			}));
			if (fillMode === "color") {
				const fillColor = currentFill && currentFill !== "none" && !currentFill.startsWith("url(#") ? currentFill : "#00d2ff";
				propCard.appendChild(createVectorColorRow("Color de relleno", fillColor, (c) => mutateSelectedShape((s) => { s.fill = c; })));
			}

			// Contorno (ninguno, color o degradado)
			const currentStroke = typeof selectedShape.stroke === "string" ? selectedShape.stroke : "";
			const strokeMode = !currentStroke || currentStroke === "none"
				? "none"
				: (currentStroke.startsWith("url(#") ? currentStroke : "color");
			const strokeOptions: Array<{ value: string; label: string }> = [
				{ value: "none", label: "Ninguno" },
				{ value: "color", label: "Color" },
				...gradients.map((g) => ({ value: `url(#${g.id})`, label: `Degradado: ${g.id}` })),
			];
			propCard.appendChild(this.createSelectInput("Contorno", strokeMode, strokeOptions, (mode) => {
				mutateSelectedShape((s) => {
					if (mode === "none") {
						delete s.stroke;
					} else if (mode === "color") {
						s.stroke = currentStroke && currentStroke !== "none" && !currentStroke.startsWith("url(#") ? currentStroke : "#ffffff";
						if (s.strokeWidth === undefined || s.strokeWidth === 0) s.strokeWidth = 2;
					} else {
						s.stroke = mode;
						if (s.strokeWidth === undefined || s.strokeWidth === 0) s.strokeWidth = 2;
					}
				});
			}));
			if (strokeMode === "color") {
				propCard.appendChild(createVectorColorRow("Color de contorno", currentStroke, (c) => mutateSelectedShape((s) => { s.stroke = c; })));
			}

			// Grosor (0-50)
			const currentStrokeWidth = typeof selectedShape.strokeWidth === "number" ? selectedShape.strokeWidth : 0;
			propCard.appendChild(createVectorSliderRow("Grosor", currentStrokeWidth, 0, 50, 0.5, "px", (v) =>
				mutateSelectedShape((s) => { s.strokeWidth = v; }),
			));

			// Opacidad (0-1)
			const currentOpacity = typeof selectedShape.opacity === "number" ? selectedShape.opacity : 1;
			propCard.appendChild(createVectorSliderRow("Opacidad", currentOpacity, 0, 1, 0.05, "", (v) =>
				mutateSelectedShape((s) => { s.opacity = v; }),
			));

			// Discontinuo ("8 4")
			const prevDash = Array.isArray(selectedShape.dash) ? (selectedShape.dash as number[]).join(" ") : "";
			const dashWrap = document.createElement("div");
			dashWrap.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
			const dashLbl = document.createElement("span");
			dashLbl.textContent = "Discontinuo";
			dashLbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
			const dashInp = document.createElement("input");
			dashInp.type = "text";
			dashInp.value = prevDash;
			dashInp.placeholder = "8 4";
			dashInp.setAttribute("aria-label", "Discontinuo");
			dashInp.style.cssText = `${inputStyle} font-family: ${StudioTokens.typography.fontMono};`;
			dashInp.onchange = () => {
				const raw = dashInp.value.trim();
				if (!raw) {
					const ok = mutateSelectedShape((s) => { delete s.dash; });
					if (!ok) dashInp.value = prevDash;
					return;
				}
				const nums = raw.split(/[\s,]+/).filter(Boolean).map(Number);
				if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
					showErr("Discontinuo: usa números positivos separados por espacio (ej. 8 4).");
					dashInp.value = prevDash;
					return;
				}
				const ok = mutateSelectedShape((s) => { s.dash = nums; });
				if (!ok) dashInp.value = prevDash;
			};
			dashWrap.append(dashLbl, dashInp);
			propCard.appendChild(dashWrap);

			shapesBox.appendChild(propCard);
		}

		container.appendChild(shapesBox);

		// 5. Sección «Degradados»
		const gradBox = this.createSectionBox("Degradados");
		const addGradBtn = createSmallBtn("+ Degradado", () => {
			if (gradients.length >= MOTION_LIMITS.gradientsPerLayer) {
				showErr(`Máximo ${MOTION_LIMITS.gradientsPerLayer} degradados por capa.`);
				return;
			}
			const gid = nextUniqueId("degradado", gradients.map((g) => g.id));
			commitVector((tl) => {
				if (!Array.isArray(tl.gradients)) tl.gradients = [];
				tl.gradients.push({
					id: gid,
					kind: "linear",
					angle: 45,
					stops: [["#00d2ff", 0], ["#ff3b47", 1]],
				});
			});
		});
		addGradBtn.style.textAlign = "center";
		gradBox.appendChild(addGradBtn);

		gradients.forEach((grad, gIdx) => {
			const gCard = document.createElement("div");
			gCard.style.cssText = `background:${StudioTokens.colors.surface1};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:${StudioTokens.radii.sm};padding:7px;display:flex;flex-direction:column;gap:6px;`;

			const gHead = document.createElement("div");
			gHead.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 6px;";
			const gTitle = document.createElement("span");
			gTitle.textContent = grad.id;
			gTitle.style.cssText = `font-size: 11px; font-weight: 600; color: ${StudioTokens.colors.textPrimary};`;
			const gDel = createSmallBtn("Eliminar", () => {
				const refUrl = `url(#${grad.id})`;
				commitVector((tl) => {
					if (Array.isArray(tl.gradients)) {
						tl.gradients = tl.gradients.filter((item: VectorGradient) => item.id !== grad.id);
						if (tl.gradients.length === 0) delete tl.gradients;
					}
					if (Array.isArray(tl.shapes)) {
						for (const s of tl.shapes) {
							if (s.fill === refUrl) s.fill = "#00d2ff";
							if (s.stroke === refUrl) delete s.stroke;
						}
					}
				});
			});
			gDel.style.color = StudioTokens.colors.danger;
			gDel.style.padding = "2px 6px";
			gHead.append(gTitle, gDel);
			gCard.appendChild(gHead);

			if (grad.kind === "linear") {
				const currentAngle = typeof grad.angle === "number" ? grad.angle : 0;
				gCard.appendChild(createVectorSliderRow("Ángulo", currentAngle, 0, 360, 1, "°", (angle) =>
					commitVector((tl) => {
						const target = tl.gradients?.[gIdx] as VectorGradient | undefined;
						if (target) target.angle = angle;
					}),
				));
			}

			const stop0 = Array.isArray(grad.stops) && grad.stops[0] ? grad.stops[0][0] : "#00d2ff";
			const stop1 = Array.isArray(grad.stops) && grad.stops[1] ? grad.stops[1][0] : "#ff3b47";
			gCard.appendChild(createVectorColorRow("Color 1", stop0, (color) =>
				commitVector((tl) => {
					const target = tl.gradients?.[gIdx] as VectorGradient | undefined;
					if (target && Array.isArray(target.stops) && target.stops[0]) {
						target.stops[0][0] = color;
					}
				}),
			));
			gCard.appendChild(createVectorColorRow("Color 2", stop1, (color) =>
				commitVector((tl) => {
					const target = tl.gradients?.[gIdx] as VectorGradient | undefined;
					if (target && Array.isArray(target.stops) && target.stops[1]) {
						target.stops[1][0] = color;
					}
				}),
			));

			gradBox.appendChild(gCard);
		});

		container.appendChild(gradBox);
	}

	private createSectionBox(title: string): HTMLElement {
		const box = document.createElement("div");
		box.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			border-radius: ${StudioTokens.radii.md};
			padding: 10px;
			display: flex;
			flex-direction: column;
			gap: 8px;
		`;
		const h = document.createElement("span");
		h.textContent = title;
		h.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.5px;`;
		box.appendChild(h);
		return box;
	}

	public createCollapsibleSection(title: string, defaultOpen = false, icon?: StudioIconName, sectionKey?: string): { box: HTMLElement; header: HTMLElement; content: HTMLElement } {
		const box = document.createElement("div");
		box.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			border-radius: ${StudioTokens.radii.md};
			overflow: hidden;
			transition: ${StudioTokens.transitions.fast};
		`;

		let isOpen = sectionKey ? (this.expandedSectionKeys.has(sectionKey) ? true : defaultOpen) : defaultOpen;
		if (isOpen && sectionKey) {
			this.expandedSectionKeys.add(sectionKey);
		}

		const header = document.createElement("button");
		header.type = "button";
		header.style.cssText = `
			width: 100%;
			background: transparent;
			border: none;
			padding: 8px 10px;
			display: flex;
			align-items: center;
			justify-content: space-between;
			cursor: pointer;
			color: ${isOpen ? StudioTokens.colors.textPrimary : StudioTokens.colors.textSecondary};
			font-size: ${StudioTokens.typography.sizeXs};
			font-weight: 600;
			text-align: left;
			transition: ${StudioTokens.transitions.fast};
		`;

		const titleWrap = document.createElement("div");
		titleWrap.style.cssText = "display: flex; align-items: center; gap: 6px;";
		if (icon) {
			titleWrap.innerHTML = `${renderStudioIcon(icon, 13, StudioTokens.colors.accent)} <span>${title}</span>`;
		} else {
			titleWrap.innerHTML = `<span>${title}</span>`;
		}

		const chevron = document.createElement("span");
		chevron.innerHTML = renderStudioIcon(isOpen ? "chevron-down" : "chevron-right", 12, StudioTokens.colors.textMuted);

		header.append(titleWrap, chevron);

		const content = document.createElement("div");
		content.style.display = isOpen ? "flex" : "none";
		content.style.cssText = `
			padding: ${isOpen ? "10px" : "0 10px"};
			display: ${isOpen ? "flex" : "none"};
			flex-direction: column;
			gap: 8px;
			border-top: ${isOpen ? `1px solid ${StudioTokens.colors.borderSubtle}` : "none"};
		`;

		header.onclick = () => {
			isOpen = !isOpen;
			if (sectionKey) {
				if (isOpen) this.expandedSectionKeys.add(sectionKey);
				else this.expandedSectionKeys.delete(sectionKey);
			}
			content.style.display = isOpen ? "flex" : "none";
			content.style.padding = isOpen ? "10px" : "0 10px";
			content.style.borderTop = isOpen ? `1px solid ${StudioTokens.colors.borderSubtle}` : "none";
			chevron.innerHTML = renderStudioIcon(isOpen ? "chevron-down" : "chevron-right", 12, StudioTokens.colors.textMuted);
			header.style.color = isOpen ? StudioTokens.colors.textPrimary : StudioTokens.colors.textSecondary;
		};

		box.append(header, content);
		return { box, header, content };
	}

	private createTextInput(label: string, value: string, placeholder: string, onChange: (v: string) => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const lbl = document.createElement("span");
		lbl.textContent = label;
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
		const input = document.createElement("input");
		input.type = "text";
		input.value = value;
		input.placeholder = placeholder;
		input.style.cssText = `
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 5px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			outline: none;
		`;
		input.onchange = () => onChange(input.value);
		wrap.append(lbl, input);
		return wrap;
	}

	private createNumericInput(label: string, value: number, min: number, max: number, onChange: (v: number) => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const lbl = document.createElement("span");
		lbl.textContent = label;
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
		const input = document.createElement("input");
		input.type = "number";
		input.value = String(value);
		input.min = String(min);
		input.max = String(max);
		input.style.cssText = `
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			outline: none;
		`;
		input.onchange = () => onChange(parseFloat(input.value) || 0);
		wrap.append(lbl, input);
		return wrap;
	}

	private createSliderInput(label: string, value: number, min: number, max: number, unit: string, onChange: (v: number) => void, onStart?: () => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const top = document.createElement("div");
		top.style.cssText = "display: flex; justify-content: space-between; align-items: center;";
		const lbl = document.createElement("span");
		lbl.textContent = label;
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
		const valSpan = document.createElement("span");
		valSpan.textContent = `${value}${unit}`;
		valSpan.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textMuted}; font-family: ${StudioTokens.typography.fontMono};`;
		top.append(lbl, valSpan);

		const slider = document.createElement("input");
		slider.type = "range";
		slider.min = String(min);
		slider.max = String(max);
		slider.value = String(value);
		slider.style.cssText = "width: 100%;";
		let interactionStarted = false;
		const beginInteraction = () => {
			if (!interactionStarted) onStart?.();
			interactionStarted = true;
		};
		slider.onpointerdown = beginInteraction;
		slider.onkeydown = beginInteraction;
		slider.oninput = () => {
			beginInteraction();
			const v = parseFloat(slider.value);
			valSpan.textContent = `${v}${unit}`;
			onChange(v);
		};
		slider.onpointerup = () => { interactionStarted = false; };
		slider.onchange = () => { interactionStarted = false; };
		wrap.append(top, slider);
		return wrap;
	}

	private createColorPickerInput(label: string, value: string, onChange: (c: string) => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const lbl = document.createElement("span");
		lbl.textContent = label;
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;

		const row = document.createElement("div");
		row.style.cssText = "display: flex; align-items: center; gap: 6px;";

		const picker = document.createElement("input");
		picker.type = "color";
		picker.value = value.startsWith("#") && value.length === 7 ? value : "#00d2ff";
		picker.style.cssText = "width: 28px; height: 26px; border: none; padding: 0; background: transparent; cursor: pointer; border-radius: 4px;";

		const textInput = document.createElement("input");
		textInput.type = "text";
		textInput.value = value;
		textInput.style.cssText = `
			flex: 1;
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-family: ${StudioTokens.typography.fontMono};
		`;

		picker.oninput = () => {
			textInput.value = picker.value;
			onChange(picker.value);
		};
		textInput.onchange = () => {
			onChange(textInput.value);
		};

		row.append(picker, textInput);
		wrap.append(lbl, row);
		return wrap;
	}

	private createSelectInput(label: string, value: string, options: { value: string; label: string }[], onChange: (v: string) => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const lbl = document.createElement("span");
		lbl.textContent = label;
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;
		const select = document.createElement("select");
		select.style.cssText = `
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 5px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			outline: none;
			cursor: pointer;
		`;
		options.forEach((opt) => {
			const o = document.createElement("option");
			o.value = opt.value;
			o.textContent = opt.label;
			if (opt.value === value) o.selected = true;
			select.appendChild(o);
		});
		select.onchange = () => onChange(select.value);
		wrap.append(lbl, select);
		return wrap;
	}

	private createAnchorPointGrid(currentOrigin = "center center", onChange: (origin: string) => void): HTMLElement {
		const wrap = document.createElement("div");
		wrap.style.cssText = "display: flex; flex-direction: column; gap: 4px;";
		const lbl = document.createElement("span");
		lbl.textContent = "Punto de Anclaje / Pivote";
		lbl.style.cssText = `font-size: ${StudioTokens.typography.sizeXs}; color: ${StudioTokens.colors.textSecondary};`;

		const grid = document.createElement("div");
		grid.style.cssText = "display: grid; grid-template-columns: repeat(3, 26px); grid-gap: 3px;";

		const points = [
			{ id: "top left", icon: "arrow-up", rot: "-45deg" },
			{ id: "top center", icon: "arrow-up", rot: "0deg" },
			{ id: "top right", icon: "arrow-up", rot: "45deg" },
			{ id: "center left", icon: "arrow-left", rot: "0deg" },
			{ id: "center center", icon: "crosshair", rot: "0deg" },
			{ id: "center right", icon: "arrow-right", rot: "0deg" },
			{ id: "bottom left", icon: "arrow-down", rot: "45deg" },
			{ id: "bottom center", icon: "arrow-down", rot: "0deg" },
			{ id: "bottom right", icon: "arrow-down", rot: "-45deg" },
		];

		points.forEach((pt) => {
			const b = document.createElement("button");
			b.type = "button";
			const isA = currentOrigin === pt.id;
			b.style.cssText = `
				width: 26px;
				height: 26px;
				background: ${isA ? StudioTokens.colors.accent : StudioTokens.colors.surface1};
				color: ${isA ? "#090b0e" : StudioTokens.colors.textSecondary};
				border: 1px solid ${isA ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.xs};
				cursor: pointer;
				padding: 0;
				display: flex;
				align-items: center;
				justify-content: center;
			`;
			b.innerHTML = renderStudioIcon(pt.icon as any, 12, isA ? "#090b0e" : "currentColor", `transform: rotate(${pt.rot});`);
			b.onclick = () => onChange(pt.id);
			grid.appendChild(b);
		});

		wrap.append(lbl, grid);
		return wrap;
	}

	// --- 8. BOTTOM TIMELINE DOCK PREMIUM ---
	private createTimelineDock(): HTMLElement {
		this.timelineHeight = this.timelineViewMode === "graph"
			? Math.max(280, this.computeProportionalTimelineHeight())
			: this.computeProportionalTimelineHeight();
		this.timelineDockEl = document.createElement("div");
		this.timelineDockEl.className = "death-screen-editor-timeline-dock";
		this.timelineDockEl.style.cssText = `
			height: ${this.timelineHeight}px;
			background: ${StudioTokens.colors.surface1};
			border-top: 1px solid ${StudioTokens.colors.borderSubtle};
			display: ${this.isTimelineCollapsed ? "none" : "flex"};
			flex-direction: column;
			overflow: hidden;
			z-index: 10;
		`;
		if (this.isAdvancedMode && !this.isTimelineCollapsed) this.updateTimelineDock();
		return this.timelineDockEl;
	}

	private updateTimelineDock() {
		if (!this.timelineDockEl || !this.isAdvancedMode || this.isTimelineCollapsed) return;
		this.timelineHeight = this.timelineViewMode === "graph"
			? Math.max(280, this.computeProportionalTimelineHeight())
			: this.computeProportionalTimelineHeight();
		this.timelineDockEl.style.height = `${this.timelineHeight}px`;
		this.timelineDockEl.innerHTML = "";
		const v2Motion = this.getV2Motion();
		if (v2Motion) {
			this.clampSelectedMotionTrack();
			if (!this.hiddenPreviewRenderer) {
				this.rebuildHiddenMotionPreview(false);
			}
		}

		// Timeline Transport Header
		const header = document.createElement("div");
		header.style.cssText = `
			height: 38px;
			background: ${StudioTokens.colors.surface2};
			border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 0 12px;
		`;

		// Left: Transport Controls (Play, Stop, Rewind, Time, Auto-Key)
		const left = document.createElement("div");
		left.style.cssText = "display: flex; align-items: center; gap: 8px;";

		const playBtn = document.createElement("button");
		playBtn.type = "button";
		playBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: none;
			padding: 4px 10px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
		`;
		playBtn.innerHTML = `${renderStudioIcon(this.isPlayingSequence ? "pause" : "play", 13, "#090b0e")} <span>${this.isPlayingSequence ? "Pausa" : "Play"}</span>`;
		playBtn.onclick = () => {
			if (this.isPlayingSequence) this.pauseTimelineSequence();
			else this.playTimelineSequence();
		};

		const stopBtn = document.createElement("button");
		stopBtn.type = "button";
		stopBtn.style.cssText = `background: ${StudioTokens.colors.surface3}; border: 1px solid ${StudioTokens.colors.borderNormal}; color: ${StudioTokens.colors.textSecondary}; padding: 4px 8px; border-radius: ${StudioTokens.radii.sm}; cursor: pointer; display: flex; align-items: center;`;
		stopBtn.innerHTML = renderStudioIcon("stop", 13);
		stopBtn.setAttribute("aria-label", "Detener y volver al inicio");
		stopBtn.title = "Detener";
		stopBtn.onclick = () => this.stopTimelineSequence();

		const rewindBtn = document.createElement("button");
		rewindBtn.type = "button";
		rewindBtn.title = "Rebobinar al inicio (0.00s)";
		rewindBtn.style.cssText = stopBtn.style.cssText;
		rewindBtn.innerHTML = renderStudioIcon("skip-back", 13);
		rewindBtn.onclick = () => {
			if (this.getV2Motion() && this.isPlayingSequence) {
				this.stopTimelineSequence();
				return;
			}
			this.timelineCurrentTime = 0;
			this.applyTimelineFrame(0);
			this.updateTimelineDock();
		};

		const timeDisplay = document.createElement("span");
		timeDisplay.className = "timeline-time-display";
		timeDisplay.style.cssText = `font-size: ${StudioTokens.typography.sizeSm}; font-family: ${StudioTokens.typography.fontMono}; color: ${StudioTokens.colors.accent};`;
		timeDisplay.textContent = `${(this.timelineCurrentTime / 1000).toFixed(2)}s / ${(this.timelineTotalDuration / 1000).toFixed(2)}s`;

		const autoKeyBtn = document.createElement("button");
		autoKeyBtn.type = "button";
		autoKeyBtn.title = v2Motion
			? "Encendido: arrastrar crea fotogramas de posición y editar un valor del Inspector crea un fotograma de esa propiedad en el cursor."
			: "Apagado: arrastrar mueve la posición base; encendido: arrastrar crea o actualiza fotogramas clave en el tiempo actual.";
		autoKeyBtn.style.cssText = `
			background: ${this.autoKeyEnabled ? StudioTokens.colors.accentMuted : "transparent"};
			border: 1px solid ${this.autoKeyEnabled ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
			color: ${this.autoKeyEnabled ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			padding: 3px 8px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
		`;
		autoKeyBtn.innerHTML = `${renderStudioIcon("keyframe", 12, this.autoKeyEnabled ? StudioTokens.colors.accent : "currentColor")} <span>Auto-Key ${this.autoKeyEnabled ? "ON" : "OFF"}</span>`;
		autoKeyBtn.onclick = () => {
			this.autoKeyEnabled = !this.autoKeyEnabled;
			this.syncCanvasAnimationBadge();
			this.updateTimelineDock();
		};
		const snapBtn = document.createElement("button");
		snapBtn.type = "button";
		snapBtn.setAttribute("aria-pressed", String(this.timelineSnapEnabled));
		snapBtn.title = "Ajustar keyframes a intervalos de 10 ms; mantén Alt mientras arrastras para omitir el ajuste.";
		snapBtn.style.cssText = `background:${this.timelineSnapEnabled ? StudioTokens.colors.accentMuted : "transparent"};border:1px solid ${this.timelineSnapEnabled ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};color:${this.timelineSnapEnabled ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};padding:3px 8px;border-radius:${StudioTokens.radii.sm};font-size:11px;cursor:pointer;`;
		snapBtn.textContent = `Snap 10 ms ${this.timelineSnapEnabled ? "ON" : "OFF"}`;
		snapBtn.onclick = () => { this.timelineSnapEnabled = !this.timelineSnapEnabled; this.updateTimelineDock(); };

		left.append(playBtn, stopBtn, rewindBtn, timeDisplay, autoKeyBtn);
		if (v2Motion) left.appendChild(snapBtn);
		header.appendChild(left);

		// Center: Dope Sheet vs Graph Editor View Mode Toggle
		const center = document.createElement("div");
		center.style.cssText = "display: flex; align-items: center; gap: 4px; background: " + StudioTokens.colors.surface1 + "; padding: 2px; border-radius: " + StudioTokens.radii.sm + "; border: 1px solid " + StudioTokens.colors.borderSubtle + ";";

		const dopesheetBtn = document.createElement("button");
		dopesheetBtn.type = "button";
		const isDope = this.timelineViewMode === "dopesheet";
		dopesheetBtn.style.cssText = `
			background: ${isDope ? StudioTokens.colors.surface3 : "transparent"};
			color: ${isDope ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			border: 1px solid ${isDope ? StudioTokens.colors.accentBorder : "transparent"};
			padding: 3px 10px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: ${isDope ? "600" : "500"};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
		`;
		dopesheetBtn.innerHTML = `${renderStudioIcon("timeline", 12, isDope ? StudioTokens.colors.accent : "currentColor")} <span>Dope Sheet</span>`;
		dopesheetBtn.onclick = () => this.setTimelineViewMode("dopesheet");

		const graphBtn = document.createElement("button");
		graphBtn.type = "button";
		const isGraph = this.timelineViewMode === "graph";
		graphBtn.style.cssText = `
			background: ${isGraph ? StudioTokens.colors.surface3 : "transparent"};
			color: ${isGraph ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
			border: 1px solid ${isGraph ? StudioTokens.colors.accentBorder : "transparent"};
			padding: 3px 10px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: ${isGraph ? "600" : "500"};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 5px;
		`;
		graphBtn.innerHTML = `${renderStudioIcon("bezier", 12, isGraph ? StudioTokens.colors.accent : "currentColor")} <span>Graph Editor</span>`;
		graphBtn.onclick = () => this.setTimelineViewMode("graph");

		center.append(dopesheetBtn, graphBtn);
		if (v2Motion) {
			const windowInfo = this.getTimelineWindow();
			const zoomReadout = document.createElement("span"); zoomReadout.textContent = `${Math.round(this.timelineZoom * 100)}%`; zoomReadout.setAttribute("aria-label", "Zoom temporal");
			zoomReadout.style.cssText = `min-width:36px;text-align:center;font:10px ${StudioTokens.typography.fontMono};color:${StudioTokens.colors.textSecondary};`;
			const control = (label: string, title: string, action: () => void) => {
				const button = document.createElement("button"); button.type = "button"; button.setAttribute("aria-label", label); button.title = title; button.textContent = label.includes("Acercar") ? "+" : label.includes("Alejar") ? "−" : label.includes("anterior") ? "‹" : label.includes("siguiente") ? "›" : label.includes("selección") ? "Sel" : "Fit";
				button.style.cssText = `padding:3px 5px;background:transparent;border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;cursor:pointer;`;
				button.onclick = action; return button;
			};
			const pan = (direction: number) => { this.timelinePanMs = windowInfo.start + direction * windowInfo.duration * .25; this.updateTimelineDock(); };
			const setZoom = (zoom: number) => { this.timelineZoom = Math.max(1, Math.min(8, zoom)); const visible = this.timelineTotalDuration / this.timelineZoom; this.timelinePanMs = this.timelineCurrentTime - visible / 2; this.updateTimelineDock(); };
			const selectedFrames = [...this.selectedV2Keyframes.values()].filter(frame => frame.index > 0 && frame.index < (motionKeyframeTimes(v2Motion.timeline[frame.trackIndex]!, frame.property)?.length ?? 0) - 1);
			const frameSelection = () => {
				if (!selectedFrames.length) return;
				const times = selectedFrames.flatMap(frame => { const track = v2Motion.timeline[frame.trackIndex]!, values = motionKeyframeTimes(track, frame.property)!; return [(this.hiddenPreviewPhases[track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter"]?.start ?? 0) + (resolveTrackStart(track, v2Motion.labels) + values[frame.index]!) / (v2Motion.speed && v2Motion.speed > 0 ? v2Motion.speed : 1)]; });
				const span = Math.max(100, Math.max(...times) - Math.min(...times)); setZoom(Math.min(8, Math.max(1, this.timelineTotalDuration / (span * 1.5))));
				this.timelinePanMs = (Math.min(...times) + Math.max(...times)) / 2 - this.timelineTotalDuration / this.timelineZoom / 2; this.updateTimelineDock();
			};
			center.append(control("Alejar timeline", "Alejar la escala temporal", () => setZoom(this.timelineZoom / 1.5)), zoomReadout,
				control("Acercar timeline", "Acercar la escala temporal alrededor del playhead", () => setZoom(this.timelineZoom * 1.5)),
				control("Desplazar timeline anterior", "Desplazar la ventana temporal hacia atrás", () => pan(-1)),
				control("Desplazar timeline siguiente", "Desplazar la ventana temporal hacia adelante", () => pan(1)),
				control("Encuadrar selección temporal", "Ajustar la vista a los keyframes seleccionados", frameSelection),
				control("Ajustar timeline completo", "Mostrar la composición completa", () => { this.timelineZoom = 1; this.timelinePanMs = 0; this.updateTimelineDock(); }));
		}
		header.appendChild(center);

		// Right: Keyframe (v1) or Motion Track (v2) Operations (Add, Delete, Loop)
		const right = document.createElement("div");
		right.style.cssText = "display: flex; align-items: center; gap: 8px;";

		if (v2Motion) {
			const addAnimBtn = document.createElement("button");
			addAnimBtn.type = "button";
			addAnimBtn.title = "Añadir animación a la capa seleccionada";
			addAnimBtn.style.cssText = `
				background: ${StudioTokens.colors.surface3};
				border: 1px solid ${StudioTokens.colors.accentBorder};
				color: ${StudioTokens.colors.textPrimary};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			const addIcon = document.createElement("span");
			addIcon.innerHTML = renderStudioIcon("plus", 12, StudioTokens.colors.accent);
			const addLbl = document.createElement("span");
			addLbl.textContent = "+ Animación";
			addAnimBtn.append(addIcon, addLbl);
			addAnimBtn.onclick = (e) => {
				e.stopPropagation();
				const targetId = this.getDefaultAnimationTargetLayerId();
				if (targetId) {
					this.openAddAnimationMenu(addAnimBtn, targetId);
				}
			};

			const hasSelectedTrack = this.selectedMotionTrackIndex !== null && Boolean(v2Motion.timeline[this.selectedMotionTrackIndex]);
			const delTrackBtn = document.createElement("button");
			delTrackBtn.type = "button";
			delTrackBtn.title = "Eliminar pista seleccionada";
			delTrackBtn.disabled = !hasSelectedTrack;
			delTrackBtn.style.cssText = `
				background: ${StudioTokens.colors.surface3};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				color: ${hasSelectedTrack ? StudioTokens.colors.danger : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: ${hasSelectedTrack ? "pointer" : "default"};
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			const delIcon = document.createElement("span");
			delIcon.innerHTML = renderStudioIcon("trash", 12);
			const delLbl = document.createElement("span");
			delLbl.textContent = "Borrar";
			delTrackBtn.append(delIcon, delLbl);
			delTrackBtn.onclick = () => this.deleteSelectedMotionTrack();
			const selectedTrackIndices = () => [...(this.selectedMotionTrackIndices.size ? this.selectedMotionTrackIndices : this.selectedMotionTrackIndex === null ? [] : [this.selectedMotionTrackIndex])];
			const retimeBtn = document.createElement("button"); retimeBtn.type = "button"; retimeBtn.textContent = "Estirar tiempo…"; retimeBtn.title = "Escala inicio y duración de las pistas seleccionadas (Shift+clic para seleccionar varias)"; retimeBtn.style.cssText = delTrackBtn.style.cssText;
			retimeBtn.onclick = () => { const raw = window.prompt("Factor de escala (0.25–4)", "1.5"); if (raw === null) return; const factor = Number(raw); const indices = selectedTrackIndices(); const preview = scaleMotionTracks(structuredClone(v2Motion), indices, factor); if (preview) { this.setStatusMessage(preview); return; } this.applyMotionEdit(c => { scaleMotionTracks(c, indices, factor); }, null, { rerenderInspector: true }); };
			const shiftBtn = document.createElement("button"); shiftBtn.type = "button"; shiftBtn.textContent = "Desplazar…"; shiftBtn.title = "Desplaza las pistas seleccionadas en milisegundos"; shiftBtn.style.cssText = delTrackBtn.style.cssText;
			shiftBtn.onclick = () => { const raw = window.prompt("Desplazamiento en ms (positivo o negativo)", "100"); if (raw === null) return; const delta = Number(raw); const indices = selectedTrackIndices(); const preview = shiftMotionTracks(structuredClone(v2Motion), indices, delta); if (preview) { this.setStatusMessage(preview); return; } this.applyMotionEdit(c => { shiftMotionTracks(c, indices, delta); }, null, { rerenderInspector: true }); };

			const loopBtn = document.createElement("button");
			loopBtn.type = "button";
			loopBtn.style.cssText = `
				background: ${this.isLooping ? StudioTokens.colors.surfaceActive : "transparent"};
				border: 1px solid ${this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			loopBtn.innerHTML = `${renderStudioIcon("repeat", 12)} <span>Loop</span>`;
			loopBtn.onclick = () => {
				this.isLooping = !this.isLooping;
				loopBtn.style.borderColor = this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle;
				loopBtn.style.color = this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
			};

			right.append(addAnimBtn, retimeBtn, shiftBtn, delTrackBtn, loopBtn);
		} else {
			const addKfBtn = document.createElement("button");
			addKfBtn.type = "button";
			addKfBtn.title = "Añadir keyframe al playhead actual";
			addKfBtn.style.cssText = `
				background: ${StudioTokens.colors.surface3};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				color: ${StudioTokens.colors.textPrimary};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			addKfBtn.innerHTML = `${renderStudioIcon("plus", 12, StudioTokens.colors.accent)} <span>+ Keyframe</span>`;
			addKfBtn.onclick = () => {
				const sel = this.getSelectedElements()[0] || this.screen.elements?.[0];
				if (sel) {
					this.addKeyframe(sel.id, "opacity", sel.style?.opacity ?? 1);
				}
			};

			const delKfBtn = document.createElement("button");
			delKfBtn.type = "button";
			delKfBtn.title = "Eliminar keyframe seleccionado";
			delKfBtn.style.cssText = `
				background: ${StudioTokens.colors.surface3};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				color: ${this.selectedKeyframeInfo ? StudioTokens.colors.danger : StudioTokens.colors.textMuted};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: ${this.selectedKeyframeInfo ? "pointer" : "default"};
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			delKfBtn.innerHTML = `${renderStudioIcon("trash", 12)} <span>Borrar</span>`;
			delKfBtn.onclick = () => this.deleteSelectedKeyframe();

			const loopBtn = document.createElement("button");
			loopBtn.type = "button";
			loopBtn.style.cssText = `
				background: ${this.isLooping ? StudioTokens.colors.surfaceActive : "transparent"};
				border: 1px solid ${this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle};
				color: ${this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary};
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
				display: flex;
				align-items: center;
				gap: 4px;
			`;
			loopBtn.innerHTML = `${renderStudioIcon("repeat", 12)} <span>Loop</span>`;
			loopBtn.onclick = () => {
				this.isLooping = !this.isLooping;
				loopBtn.style.borderColor = this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.borderSubtle;
				loopBtn.style.color = this.isLooping ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
			};

			right.append(addKfBtn, delKfBtn, loopBtn);
		}
		header.appendChild(right);
		this.timelineDockEl.appendChild(header);

		if (!v2Motion) {
			this.timelineDockEl.appendChild(this.createV2UpgradeBanner());
		}

		// BODY: Render Graph Editor OR Dope Sheet
		if (this.timelineViewMode === "graph") {
			this.renderGraphEditorView();
		} else {
			this.renderDopeSheetView();
		}
		this.syncLayerCodePanelFromComposition();
	}

	private renderGraphEditorView() {
		if (!this.timelineDockEl) return;

		const graphWrap = document.createElement("div");
		graphWrap.style.cssText = `
			flex: 1;
			overflow-y: auto;
			padding: 10px 14px;
			display: flex;
			flex-direction: column;
			gap: 8px;
			background: ${StudioTokens.colors.surfaceBase};
		`;

		// Subheader: Element & Keyframe context indicator
		const subhead = document.createElement("div");
		subhead.style.cssText = "display: flex; align-items: center; justify-content: space-between;";

		const selElem = this.getSelectedElements()[0] || this.screen.elements?.[0];
		const v2Motion = this.getV2Motion();
		const v2Track = this.selectedMotionTrackIndex === null ? undefined : v2Motion?.timeline[this.selectedMotionTrackIndex];
		const v2Target = v2Track?.target ? v2Motion?.layers.find((layer) => layer.id === v2Track.target) : undefined;
		const selected = this.selectedV2Keyframe;
		const segment = v2Track && selected?.trackIndex === this.selectedMotionTrackIndex && selected.index > 0 && motionKeyframeTimes(v2Track, selected.property)
			? { property: selected.property, index: selected.index - 1 } : null;
		const currentEase = segment ? v2Track?.segmentEases?.[segment.property]?.[segment.index] ?? v2Track?.ease : v2Track?.ease;
		if (currentEase && typeof currentEase === "object" && currentEase.name === "cubicBezier" && "points" in currentEase) {
			const points = currentEase.points;
			this.activeCurve = [points[0], points[1], points[2], points[3]];
		} else if (segment) this.activeCurve = [0, 0, 1, 1];
		const leftHead = document.createElement("div");
		leftHead.style.cssText = "display:flex;align-items:center;gap:8px;";
		const label = document.createElement("span"); label.textContent = segment ? `CURVA ${segment.property} · SEGMENTO ${segment.index + 1}:` : "CURVA DE PISTA:"; label.style.cssText = `font-size:11px;color:${StudioTokens.colors.textMuted};`;
		const name = document.createElement("strong"); name.textContent = v2Track ? (v2Track.name || v2Target?.id || "Pista Motion") : (selElem?.name || "Elemento Global"); name.style.cssText = `font-size:12px;color:${StudioTokens.colors.accent};`;
		leftHead.append(label, name);
		if (this.selectedKeyframeInfo && !v2Track) {
			const keyframe = document.createElement("span"); keyframe.textContent = `Keyframe a ${selElem?.keyframes?.[this.selectedKeyframeInfo.keyframeIdx]?.time ?? 0}ms`;
			keyframe.style.cssText = `font-size:10px;background:${StudioTokens.colors.accentMuted};color:${StudioTokens.colors.accent};padding:1px 6px;border-radius:3px;`;
			leftHead.appendChild(keyframe);
		}
		const curveLabel = document.createElement("span"); curveLabel.textContent = currentEase && (typeof currentEase === "string" || currentEase.name !== "cubicBezier")
			? `${typeof currentEase === "string" ? currentEase : currentEase.name} · mover puntos convierte a Bézier`
			: `cubicBezier(${this.activeCurve.join(", ")})`;
		curveLabel.style.cssText = `font-size:11px;color:${StudioTokens.colors.textSecondary};font-family:${StudioTokens.typography.fontMono};`;
		subhead.replaceChildren(leftHead, curveLabel);
		graphWrap.appendChild(subhead);

		// If a keyframe is selected with its own bezierCurve, sync it to graph editor
		if (!v2Track && this.selectedKeyframeInfo && selElem && selElem.keyframes?.[this.selectedKeyframeInfo.keyframeIdx]?.bezierCurve) {
			this.activeCurve = [...selElem.keyframes[this.selectedKeyframeInfo.keyframeIdx].bezierCurve!];
		}

		if (v2Track) {
			const valueProperty = selected?.trackIndex === this.selectedMotionTrackIndex && motionKeyframeTimes(v2Track, selected.property)
				? selected.property : Object.keys(v2Track.properties).find(property => motionKeyframeTimes(v2Track, property));
			if (valueProperty) {
				const phase = v2Track.phase === "ambient" || v2Track.phase === "exit" ? v2Track.phase : "enter";
				const phaseStart = this.hiddenPreviewPhases[phase]?.start ?? 0;
				const speed = v2Motion?.speed && v2Motion.speed > 0 ? v2Motion.speed : 1;
				const trackStart = resolveTrackStart(v2Track, v2Motion?.labels);
				const window = this.getTimelineWindow();
				const valueRange = { start: (window.start - phaseStart) * speed - trackStart, end: (window.start + window.duration - phaseStart) * speed - trackStart };
				graphWrap.appendChild(renderMotionValueGraph(v2Track, valueProperty,
					selected?.trackIndex === this.selectedMotionTrackIndex && selected.property === valueProperty ? selected.index : null,
					index => this.selectV2Keyframe(this.selectedMotionTrackIndex!, valueProperty, index), valueRange));
			}
		}
		if (this.graphEditor) {
			this.graphEditor.setBoundedEasing(Boolean(segment && !/^(?:translate[XYZ]|rotate[XYZ]?|skew[XY]|spatial[XYZ]|spatialRotation[XYZ]|radialRotation|radialInstanceRotation)$/.test(segment.property)));
			this.graphEditor.setCurve(this.activeCurve, false);
			graphWrap.appendChild(this.graphEditor.render());
		}

		this.timelineDockEl.appendChild(graphWrap);
	}

	private getTimelineWindow(): { start: number; duration: number } {
		const total = Math.max(1000, this.timelineTotalDuration);
		const duration = total / Math.max(1, this.timelineZoom);
		const start = Math.max(0, Math.min(total - duration, this.timelinePanMs));
		this.timelinePanMs = start;
		return { start, duration };
	}

	private timelineTimePercent(timeMs: number): number {
		const windowInfo = this.getTimelineWindow();
		return (timeMs - windowInfo.start) / windowInfo.duration * 100;
	}

	private renderDopeSheetView() {
		if (!this.timelineDockEl) return;
		const v2Motion = this.getV2Motion();

		// 1. Time Ruler Bar with scrubbing playhead
		const ruler = document.createElement("div");
		ruler.className = "timeline-time-ruler";
		ruler.style.cssText = `
			height: 24px;
			background: ${StudioTokens.colors.surface1};
			border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
			display: flex;
			position: relative;
			user-select: none;
		`;

		const rulerHeaderSpacer = document.createElement("div");
		rulerHeaderSpacer.style.cssText = `
			width: 200px;
			height: 100%;
			border-right: 1px solid ${StudioTokens.colors.borderSubtle};
			background: ${StudioTokens.colors.surface2};
			display: flex;
			align-items: center;
			padding-left: 10px;
			font-size: 10px;
			font-weight: 600;
			color: ${StudioTokens.colors.textMuted};
		`;
		rulerHeaderSpacer.textContent = "PISTAS / CAPAS";
		ruler.appendChild(rulerHeaderSpacer);

		const rulerTrack = document.createElement("div");
		rulerTrack.style.cssText = "flex: 1; height: 100%; position: relative; cursor: crosshair;";

		const rulerWindow = this.getTimelineWindow();
		const tickStep = rulerWindow.duration > 10000 ? 3000 : rulerWindow.duration > 5000 ? 1000 : rulerWindow.duration > 2500 ? 500 : 100;
		const intervals: number[] = [];
		for (let tick = Math.floor(rulerWindow.start / tickStep) * tickStep; tick <= rulerWindow.start + rulerWindow.duration; tick += tickStep) if (tick >= rulerWindow.start) intervals.push(tick);
		intervals.forEach((t) => {
			const pct = this.timelineTimePercent(t);
			const tick = document.createElement("div");
			tick.style.cssText = `
				position: absolute;
				left: ${pct}%;
				top: 0;
				bottom: 0;
				border-left: 1px solid ${StudioTokens.colors.borderNormal};
				padding-left: 3px;
				font-size: 9px;
				font-family: ${StudioTokens.typography.fontMono};
				color: ${StudioTokens.colors.textMuted};
				pointer-events: none;
			`;
			tick.textContent = `${(t / 1000).toFixed(1)}s`;
			rulerTrack.appendChild(tick);
		});
		if (v2Motion) for (const [name, ms] of Object.entries(v2Motion.labels || {})) {
			const marker = document.createElement("button"); marker.type = "button"; marker.textContent = name; marker.title = `${name} · ${ms} ms (clic derecho para editar)`;
			marker.style.cssText = `position:absolute;left:${this.timelineTimePercent(ms)}%;top:1px;z-index:8;transform:translateX(-50%);border:1px solid #fbbf24;border-radius:3px;background:#422006;color:#fde68a;font:9px ${StudioTokens.typography.fontMono};padding:1px 3px;cursor:ew-resize;white-space:nowrap;`;
			marker.onmousedown = (event) => event.stopPropagation();
			marker.oncontextmenu = (event) => { event.preventDefault(); event.stopPropagation(); const action = window.prompt(`Marca ${name}: escribe otro nombre o deja vacío para borrar`, name); if (action === null) return; if (!action.trim()) { const used = v2Motion.timeline.some(track => typeof track.at === "object" && track.at.label === name) || (v2Motion.backgroundTimeline || []).some(track => typeof track.at === "object" && track.at.label === name); if (used) { this.setStatusMessage(`No se puede borrar «${name}»: una pista la usa.`); return; } this.applyMotionEdit(c => { delete c.labels?.[name]; }, null, { rerenderInspector: true }); } else { const nextLabels = structuredClone(v2Motion.labels || {}); const error = renameMotionLabel(nextLabels, name, action); if (error) { this.setStatusMessage(error); return; } this.applyMotionEdit(c => { c.labels = structuredClone(nextLabels); for (const track of [...c.timeline, ...(c.backgroundTimeline || [])]) if (typeof track.at === "object" && track.at.label === name) track.at.label = action.trim(); }, null, { rerenderInspector: true }); } };
			marker.onpointerdown = (down) => { if (down.button !== 0) return; down.stopPropagation(); const rect = rulerTrack.getBoundingClientRect(); const move = (event: PointerEvent) => { const t = Math.round((rulerWindow.start + Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * rulerWindow.duration) / 25) * 25; marker.style.left = `${this.timelineTimePercent(t)}%`; }; const end = (event: PointerEvent) => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); const t = Math.round((rulerWindow.start + Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * rulerWindow.duration) / 25) * 25; this.applyMotionEdit(c => { if (c.labels) c.labels[name] = t; }); }; window.addEventListener("pointermove", move); window.addEventListener("pointerup", end, { once: true }); };
		rulerTrack.appendChild(marker);
		}
		rulerTrack.ondblclick = (event) => { if (!v2Motion || (event.target as HTMLElement) !== rulerTrack) return; if (Object.keys(v2Motion.labels || {}).length >= MOTION_LIMITS.labels) { this.setStatusMessage(`No se pueden crear más de ${MOTION_LIMITS.labels} marcas.`); return; } const rect = rulerTrack.getBoundingClientRect(); const ms = Math.max(0, Math.min(v2Motion.durationMs, rulerWindow.start + (event.clientX - rect.left) / rect.width * rulerWindow.duration)); this.applyMotionEdit(c => { (c.labels ||= {}); createMotionLabel(c.labels, ms); }, null, { rerenderInspector: true }); };

		// Red Scrubbing Playhead Line
		const playhead = document.createElement("div");
		playhead.className = "timeline-playhead-line";
		const playheadPct = this.timelineTimePercent(this.timelineCurrentTime);
		playhead.style.cssText = `
			position: absolute;
			left: ${playheadPct}%;
			top: 0;
			bottom: -500px;
			width: 2px;
			background: #ff3366;
			z-index: 50;
			pointer-events: none;
		`;
		const playheadHead = document.createElement("div");
		playheadHead.style.cssText = `
			position: absolute;
			top: 0;
			left: -4px;
			width: 10px;
			height: 10px;
			background: #ff3366;
			clip-path: polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%);
		`;
		playhead.appendChild(playheadHead);
		rulerTrack.appendChild(playhead);

		// Ruler Scrub Handler
		let isScrubbing = false;
		const updateScrub = (ev: MouseEvent) => {
			const rect = rulerTrack.getBoundingClientRect();
			const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
			this.timelineCurrentTime = Math.round((rulerWindow.start + pct * rulerWindow.duration) / 25) * 25; // 25ms scrub resolution
			this.applyTimelineFrame(this.timelineCurrentTime);
			playhead.style.left = `${this.timelineTimePercent(this.timelineCurrentTime)}%`;
			const disp = this.timelineDockEl?.querySelector(".timeline-time-display");
			if (disp) disp.textContent = `${(this.timelineCurrentTime / 1000).toFixed(2)}s / ${(this.timelineTotalDuration / 1000).toFixed(2)}s`;
		};

		rulerTrack.addEventListener("mousedown", (e) => {
			isScrubbing = true;
			updateScrub(e);
			const onMove = (ev: MouseEvent) => { if (isScrubbing) updateScrub(ev); };
			const onUp = () => {
				isScrubbing = false;
				window.removeEventListener("mousemove", onMove);
				window.removeEventListener("mouseup", onUp);
			};
			window.addEventListener("mousemove", onMove);
			window.addEventListener("mouseup", onUp);
		});

		ruler.appendChild(rulerTrack);
		this.timelineDockEl.appendChild(ruler);

		// 2. Multitrack List & Ruler Area
		const trackContainer = document.createElement("div");
		trackContainer.className = "custom-scrollbar";
		trackContainer.style.cssText = "flex: 1; overflow-y: auto; overflow-x: hidden; position: relative;";
		trackContainer.addEventListener("pointerdown", (down) => {
			if (down.button !== 0 || !down.shiftKey) return;
			const target = down.target as HTMLElement;
			if (!target.closest(".studio-v2-track-row") || target.closest(".studio-v2-keyframe-marker, .studio-v2-track-bar, button")) return;
			const startX = down.clientX, startY = down.clientY;
			const box = document.createElement("div");
			box.setAttribute("aria-hidden", "true");
			box.style.cssText = "position:fixed;z-index:10000;pointer-events:none;border:1px solid #32d6ff;background:rgba(50,214,255,.12);";
			document.body.appendChild(box);
			const listeners = new AbortController();
			const update = (event: PointerEvent) => {
				const left = Math.min(startX, event.clientX), top = Math.min(startY, event.clientY);
				box.style.left = `${left}px`; box.style.top = `${top}px`;
				box.style.width = `${Math.abs(event.clientX - startX)}px`; box.style.height = `${Math.abs(event.clientY - startY)}px`;
			};
			const finish = (event: PointerEvent) => {
				listeners.abort(); box.remove();
				if (Math.hypot(event.clientX - startX, event.clientY - startY) < 5) return;
				const rect = { left: Math.min(startX, event.clientX), right: Math.max(startX, event.clientX), top: Math.min(startY, event.clientY), bottom: Math.max(startY, event.clientY) };
				const frames = [...trackContainer.querySelectorAll<HTMLElement>(".studio-v2-keyframe-marker")].flatMap(marker => {
					const markerRect = marker.getBoundingClientRect(), x = (markerRect.left + markerRect.right) / 2, y = (markerRect.top + markerRect.bottom) / 2;
					if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return [];
					const { trackIndex, property, keyframeIndex } = marker.dataset;
					return trackIndex !== undefined && property && keyframeIndex !== undefined ? [{ trackIndex: Number(trackIndex), property, index: Number(keyframeIndex) }] : [];
				});
				this.selectedV2Keyframes.clear();
				for (const frame of frames) this.selectedV2Keyframes.set(`${frame.trackIndex}:${frame.property}:${frame.index}`, frame);
				const anchor = frames.at(-1);
				this.selectedV2Keyframe = anchor ? { trackIndex: anchor.trackIndex, property: anchor.property, index: anchor.index } : null;
				this.selectedMotionTrackIndex = anchor?.trackIndex ?? this.selectedMotionTrackIndex;
				this.selectedV2KeyframeIndices = new Set(anchor ? frames.filter(frame => frame.trackIndex === anchor.trackIndex && frame.property === anchor.property).map(frame => frame.index) : []);
				if (anchor) {
					const currentMotion = this.getV2Motion(), track = currentMotion?.timeline[anchor.trackIndex], times = track && motionKeyframeTimes(track, anchor.property);
					if (track && times) { const phase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter", speed = currentMotion?.speed && currentMotion.speed > 0 ? currentMotion.speed : 1; this.applyTimelineFrame((this.hiddenPreviewPhases[phase]?.start ?? 0) + (resolveTrackStart(track, currentMotion?.labels) + times[anchor.index]!) / speed); }
				}
				this.updatePropertiesPanel(); this.updateTimelineDock();
			};
			window.addEventListener("pointermove", update, { signal: listeners.signal });
			window.addEventListener("pointerup", finish, { signal: listeners.signal });
			window.addEventListener("pointercancel", () => { listeners.abort(); box.remove(); }, { signal: listeners.signal });
			down.preventDefault(); down.stopPropagation();
		});
		const motionForTimeline = this.screen.motion as MotionComposition | undefined;
		const backgroundTracks = motionForTimeline?.backgroundTimeline || [];
		const bgAmbientStart = this.getAmbientPhaseStart(motionForTimeline);
		for (const [index, track] of backgroundTracks.entries()) {
			const resolved = resolveBackgroundTrack(track, motionForTimeline?.labels);
			const trackStart = resolved.phase === "ambient" ? bgAmbientStart + resolved.start : resolved.start;
			const row = document.createElement("div");
			row.style.cssText = `display:flex;height:28px;border-bottom:1px solid ${StudioTokens.colors.borderSubtle};background:${StudioTokens.colors.surface2};`;
			const label = document.createElement("button");
			label.type = "button";
			label.textContent = `◆ Fondo · ${track.property}`;
			label.title = "Editar pista del fondo en Ajustes Globales";
			label.style.cssText = `width:200px;text-align:left;padding:0 8px;border:0;border-right:1px solid ${StudioTokens.colors.borderSubtle};background:transparent;color:${StudioTokens.colors.accent};cursor:pointer;font-size:11px;`;
			label.onclick = () => { this.selectElement(null); this.updatePropertiesPanel(); };
			const bar = document.createElement("div");
			bar.style.cssText = "flex:1;position:relative;background:rgba(0,0,0,.2)";
			const segment = document.createElement("div");
			segment.className = "studio-background-track";
			segment.dataset.trackIndex = String(index);
			segment.title = `${track.property}: ${resolved.values.join(" → ")} · ${trackStart}–${trackStart + resolved.duration} ms`;
			const segmentStart = this.timelineTimePercent(trackStart), segmentEnd = this.timelineTimePercent(trackStart + resolved.duration);
			segment.style.cssText = `position:absolute;left:${Math.max(0, segmentStart)}%;width:${Math.max(0, Math.min(100, segmentEnd) - Math.max(0, segmentStart))}%;top:8px;height:12px;border-radius:3px;background:${StudioTokens.colors.accent};opacity:.75;`;
			bar.appendChild(segment);row.append(label,bar);trackContainer.appendChild(row);
		}

		const elems = this.screen.elements || [];
		if (motionForTimeline?.schemaVersion === 2) {
			this.renderV2DopeSheetTracks(trackContainer, motionForTimeline);
			this.timelineDockEl.appendChild(trackContainer);
			return;
		}
		elems.forEach((elem) => {
			const isExpanded = this.expandedTracks.has(elem.id);
			const row = document.createElement("div");
			row.style.cssText = `
				border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
				background: ${this.selectedElementIds.has(elem.id) ? StudioTokens.colors.surface3 : "transparent"};
				display: flex;
				flex-direction: column;
			`;

			// Main Track
			const mainTrack = document.createElement("div");
			mainTrack.style.cssText = "height: 28px; display: flex; align-items: center; position: relative;";

			// Left Label Area
			const tLabel = document.createElement("div");
			tLabel.style.cssText = `
				width: 200px;
				height: 100%;
				padding: 0 8px;
				display: flex;
				align-items: center;
				justify-content: space-between;
				border-right: 1px solid ${StudioTokens.colors.borderSubtle};
				cursor: pointer;
				background: ${StudioTokens.colors.surface2};
			`;
			const labelLeft = document.createElement("div");
			labelLeft.style.cssText = "display:flex; align-items:center; gap:6px; overflow:hidden;";
			const chevronWrap = document.createElement("span");
			chevronWrap.style.cssText = "display:inline-flex; align-items:center; flex-shrink:0;";
			chevronWrap.innerHTML = renderStudioIcon(isExpanded ? "chevron-down" : "chevron-right", 12, StudioTokens.colors.textSecondary);
			const labelName = document.createElement("span");
			labelName.style.cssText = `font-size:${StudioTokens.typography.sizeSm}; font-weight:500; color:${StudioTokens.colors.textPrimary}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`;
			labelName.textContent = elem.name || "";
			labelLeft.append(chevronWrap, labelName);

			const durBadge = document.createElement("div");
			durBadge.style.cssText = `background:rgba(0,210,255,0.12); border:1px solid rgba(0,210,255,0.3); color:${StudioTokens.colors.accent}; padding:1px 5px; border-radius:3px; font-size:10px; font-family:${StudioTokens.typography.fontMono};`;
			durBadge.textContent = `${elem.animation?.duration || 400}ms`;
			tLabel.append(labelLeft, durBadge);
			tLabel.onclick = () => {
				if (this.expandedTracks.has(elem.id)) this.expandedTracks.delete(elem.id);
				else this.expandedTracks.add(elem.id);
				this.updateTimelineDock();
			};

			// Right Track Canvas Bar with Keyframe Diamonds
			const tBar = document.createElement("div");
			tBar.style.cssText = "flex: 1; height: 100%; position: relative; background: rgba(0,0,0,0.2);";

			// Render Keyframe Diamonds ◆
			const kfs = elem.keyframes || [];
			kfs.forEach((kf, idx) => {
				const pct = this.timelineTimePercent(kf.time);
				const isSelectedKf = this.selectedKeyframeInfo?.elemId === elem.id && this.selectedKeyframeInfo?.keyframeIdx === idx;

				const diamond = document.createElement("div");
				diamond.title = `Keyframe ${kf.time}ms - Easing: ${kf.easing || "cubicBezier"}`;
				diamond.style.cssText = `
					position: absolute;
					left: ${pct}%;
					top: 50%;
					transform: translate(-50%, -50%) rotate(45deg);
					width: 10px;
					height: 10px;
					background: ${isSelectedKf ? StudioTokens.colors.accent : "#8a99ad"};
					border: 1.5px solid ${isSelectedKf ? "#ffffff" : StudioTokens.colors.surfaceBase};
					cursor: pointer;
					box-shadow: ${isSelectedKf ? StudioTokens.shadows.accentGlow : "none"};
					z-index: 10;
					transition: transform 0.1s;
				`;

				diamond.onclick = (e) => {
					e.stopPropagation();
					this.selectedKeyframeInfo = { elemId: elem.id, keyframeIdx: idx };
					if (kf.bezierCurve) {
						this.activeCurve = [...kf.bezierCurve];
						if (this.graphEditor) this.graphEditor.setCurve(this.activeCurve, false);
					}
					this.updateTimelineDock();
				};

				diamond.ondblclick = (e) => {
					e.stopPropagation();
					this.selectedKeyframeInfo = { elemId: elem.id, keyframeIdx: idx };
					this.setTimelineViewMode("graph");
				};

				tBar.appendChild(diamond);
			});

			mainTrack.append(tLabel, tBar);
			row.appendChild(mainTrack);

			// Sub-tracks (Opacity, Pos X, Pos Y, Scale, Rotation)
			if (isExpanded) {
				const props = [
					{ k: "opacity", l: "Opacidad", icon: "eye" },
					{ k: "x", l: "Posición X", icon: "arrow-left" },
					{ k: "y", l: "Posición Y", icon: "arrow-up" },
					{ k: "scale", l: "Escala", icon: "maximize" },
					{ k: "rotation", l: "Rotación", icon: "rotate" },
				];

				props.forEach((p) => {
					const sub = document.createElement("div");
					sub.style.cssText = `
						height: 22px;
						display: flex;
						align-items: center;
						background: ${StudioTokens.colors.surface1};
						border-top: 1px solid rgba(255,255,255,0.02);
					`;

					const subLbl = document.createElement("div");
					subLbl.style.cssText = `
						width: 200px;
						height: 100%;
						padding-left: 28px;
						display: flex;
						align-items: center;
						gap: 6px;
						border-right: 1px solid ${StudioTokens.colors.borderSubtle};
					`;
					subLbl.innerHTML = `
						${renderStudioIcon(p.icon as any, 10, StudioTokens.colors.textMuted)}
						<span style="font-size:10px; color:${StudioTokens.colors.textSecondary};">${p.l}</span>
					`;

					const subBar = document.createElement("div");
					subBar.style.cssText = "flex: 1; height: 100%; position: relative;";

					// Check if any keyframe defines this property
					kfs.forEach((kf, idx) => {
						if ((kf as any)[p.k] !== undefined) {
							const pct = this.timelineTimePercent(kf.time);
							const isSelectedKf = this.selectedKeyframeInfo?.elemId === elem.id && this.selectedKeyframeInfo?.keyframeIdx === idx;

							const subDiamond = document.createElement("div");
							subDiamond.style.cssText = `
								position: absolute;
								left: ${pct}%;
								top: 50%;
								transform: translate(-50%, -50%) rotate(45deg);
								width: 8px;
								height: 8px;
								background: ${isSelectedKf ? StudioTokens.colors.accent : "#718096"};
								border: 1px solid ${StudioTokens.colors.surfaceBase};
								cursor: pointer;
							`;
							subDiamond.onclick = (e) => {
								e.stopPropagation();
								this.selectedKeyframeInfo = { elemId: elem.id, keyframeIdx: idx };
								this.updateTimelineDock();
							};
							subBar.appendChild(subDiamond);
						}
					});

					sub.append(subLbl, subBar);
					row.appendChild(sub);
				});
			}

			trackContainer.appendChild(row);
		});

		this.timelineDockEl.appendChild(trackContainer);
	}

	// --- VIPER MOTION V2 TIMELINE, HIDDEN PREVIEW & MENU ---
	/** Layers the contract lets split into letters, words or lines (same list as the validator). */
	private static readonly INSPECTOR_TEXT_LAYER_TYPES: ReadonlySet<string> = TEXT_LAYER_TYPES;

	private getV2Motion(): MotionComposition | null {
		const motion = this.screen.motion as MotionComposition | undefined;
		return motion?.schemaVersion === 2 ? motion : null;
	}

	private normalizeStudioGroupId(groupId: string): string {
		let normalized = groupId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
		if (!/^[a-z]/.test(normalized)) normalized = `g-${normalized}`;
		return normalized.slice(0, 64);
	}

	private clampSelectedMotionTrack(): void {
		const motion = this.getV2Motion();
		if (!motion || this.selectedMotionTrackIndex === null) {
			this.selectedMotionTrackIndex = null;
			return;
		}
		if (this.selectedMotionTrackIndex < 0 || this.selectedMotionTrackIndex >= motion.timeline.length) {
			this.selectedMotionTrackIndex = null;
		}
	}

	private getSampleMotionVariables(): Record<string, string> {
		if (this.motionContext !== "death" && this.sampleVariables) {
			return { ...this.sampleVariables };
		}
		return {
			title: this.screen.title || "HAS MUERTO",
			message: this.screen.message || this.screen.subtitle || "Volviendo al punto de inicio...",
			accentColor: this.screen.accentColor || "#00d2ff",
			cause: "damage",
			details: "Impacto directo",
			killer_name: "Fantasma_99",
			killer_weapon: "Cañón Riel MK-II",
			killer_clan: "APEX",
			headshot: "true",
			countdown: "3",
			remaining_lives: "2",
			game_mode: this.mode.name || "Combate",
		};
	}

	private getAmbientPhaseStart(motion?: MotionComposition): number {
		if (!motion) return 0;
		if (motion.schemaVersion === 2 && this.hiddenPreviewRenderer?.preview) {
			return this.hiddenPreviewPhases.ambient.start;
		}
		return getMotionPhaseDuration(splitMotionTimeline(motion.timeline || []).enter, motion.labels);
	}

	private getCanvasAnimationBadgeText(): string {
		return this.autoKeyEnabled
			? "Auto-Key activo · arrastrar crea fotogramas clave"
			: "Vista de animación · arrastra para mover la posición base (activa Auto-Key para animar)";
	}

	private syncCanvasAnimationBadge(): void {
		if (this.canvasPreviewBadgeEl) {
			this.canvasPreviewBadgeEl.textContent = this.getCanvasAnimationBadgeText();
		}
	}

	private ensureCanvasPreviewContainer(): HTMLElement {
		if (!this.canvasPreviewContainerEl) {
			const container = document.createElement("div");
			container.className = "studio-canvas-animation-overlay";
			container.style.cssText = "position: absolute; inset: 0; z-index: 1500; pointer-events: none; overflow: hidden;";

			const badge = document.createElement("div");
			badge.className = "studio-canvas-animation-badge";
			badge.textContent = this.getCanvasAnimationBadgeText();
			badge.style.cssText = `
				position: absolute;
				top: 8px;
				left: 8px;
				z-index: 2;
				pointer-events: none;
				user-select: none;
				padding: 3px 8px;
				border-radius: ${StudioTokens.radii.sm};
				background: rgba(12, 16, 22, 0.84);
				border: 1px solid ${StudioTokens.colors.accentBorder};
				color: ${StudioTokens.colors.textSecondary};
				font-family: ${StudioTokens.typography.fontFamily};
				font-size: 10px;
				font-weight: 600;
				line-height: 1.3;
				letter-spacing: 0.2px;
				max-width: calc(100% - 16px);
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			`;
			container.appendChild(badge);
			this.canvasPreviewContainerEl = container;
			this.canvasPreviewBadgeEl = badge;
		} else {
			this.syncCanvasAnimationBadge();
		}
		return this.canvasPreviewContainerEl;
	}

	private attachCanvasAnimationOverlay(): void {
		if (!this.canvasEl || !this.canvasPreviewContainerEl) return;
		this.syncCanvasAnimationBadge();
		if (this.canvasEl.lastElementChild !== this.canvasPreviewContainerEl) {
			this.canvasEl.appendChild(this.canvasPreviewContainerEl);
		}
	}

	private syncCanvasLayerVisibility(): void {
		if (!this.canvasEl) return;
		const hidden = this.isCanvasAnimationView;
		for (const child of Array.from(this.canvasEl.children)) {
			if (child === this.canvasPreviewContainerEl) continue;
			const el = child as HTMLElement;
			if (el.hasAttribute?.("data-element-id") || el.classList?.contains("studio-element-gizmo")) {
				el.style.visibility = hidden ? "hidden" : "";
			}
		}
	}

	/** Same scale as the static canvas (see previewScale in the element renderer). */
	private fitCanvasPreviewStage(): void {
		const stage = this.canvasPreviewStageEl;
		if (!stage || !this.canvasEl || typeof window === "undefined") return;
		const cw = this.canvasEl.clientWidth || window.innerWidth;
		const ch = this.canvasEl.clientHeight || window.innerHeight;
		const scale = Math.max(0.05, Math.min(1, cw / Math.max(1, window.innerWidth), ch / Math.max(1, window.innerHeight)));
		stage.style.width = `${cw / scale}px`;
		stage.style.height = `${ch / scale}px`;
		stage.style.transform = `scale(${scale})`;
	}

	private disposeCanvasMotionPreviewRendererOnly(): void {
		if (this.canvasPreviewRenderer) {
			try {
				this.canvasPreviewRenderer.dispose();
			} catch {
				/* ignore dispose errors */
			}
			this.canvasPreviewRenderer = null;
		}
		this.canvasPreviewStageEl?.remove();
		this.canvasPreviewStageEl = null;
		this.canvasPreviewKey = "";
	}

	private disposeCanvasMotionPreview(): void {
		this.disposeCanvasMotionPreviewRendererOnly();
		if (this.canvasPreviewContainerEl) {
			this.canvasPreviewContainerEl.remove();
			this.canvasPreviewContainerEl = null;
		}
		this.canvasPreviewBadgeEl = null;
	}

	private exitCanvasAnimationView(): void {
		const wasActive = this.isCanvasAnimationView || this.canvasPreviewRenderer !== null || this.canvasPreviewContainerEl !== null;
		this.isCanvasAnimationView = false;
		if (this.spatialCanvasControlsEl) this.spatialCanvasControlsEl.style.display = "";
		this.disposeCanvasMotionPreview();
		if (wasActive) {
			this.syncCanvasLayerVisibility();
		}
	}

	private enterCanvasAnimationView(motion: MotionComposition): void {
		this.isCanvasAnimationView = true;
		if (this.spatialCanvasControlsEl) this.spatialCanvasControlsEl.style.display = "none";
		this.rebuildVisibleMotionPreview(motion);
	}

	private rebuildVisibleMotionPreview(motion: MotionComposition, precomputedKey?: string): void {
		if (typeof document === "undefined" || !this.canvasEl) return;
		const key = precomputedKey ?? JSON.stringify(motion);
		if (key === this.canvasPreviewKey && (this.canvasPreviewRenderer || this.canvasPreviewContainerEl)) {
			this.attachCanvasAnimationOverlay();
			this.syncCanvasLayerVisibility();
			return;
		}
		this.disposeCanvasMotionPreviewRendererOnly();
		const container = this.ensureCanvasPreviewContainer();
		this.attachCanvasAnimationOverlay();
		try {
			const renderer = createMotionRenderer(motion, {
				context: this.motionContext,
				mode: "preview",
				variables: this.getSampleMotionVariables(),
				reducedMotion: false,
				// Seek-driven by the Studio clock: its sound follows that clock (syncTimelineAudio).
				playAudio: false,
			});
			// The renderer draws at game size (px fonts, borders); a stage scales it like the static canvas does.
			const stage = document.createElement("div");
			stage.className = "studio-canvas-animation-stage";
			stage.style.cssText = "position:absolute; left:0; top:0; transform-origin:0 0; pointer-events:none;";
			stage.appendChild(renderer.element);
			this.canvasPreviewStageEl?.remove();
			this.canvasPreviewStageEl = stage;
			if (this.canvasPreviewBadgeEl && this.canvasPreviewBadgeEl.parentElement === container) {
				container.insertBefore(stage, this.canvasPreviewBadgeEl);
			} else {
				container.appendChild(stage);
			}
			this.fitCanvasPreviewStage();
			renderer.start();
			this.canvasPreviewRenderer = renderer;
			this.canvasPreviewKey = key;
		} catch {
			this.canvasPreviewRenderer = null;
			this.canvasPreviewKey = key;
		}
		this.syncCanvasLayerVisibility();
	}

	private disposeHiddenMotionPreview(): void {
		if (this.hiddenPreviewTimer !== null) {
			clearTimeout(this.hiddenPreviewTimer);
			this.hiddenPreviewTimer = null;
		}
		if (this.hiddenPreviewRenderer) {
			try {
				this.hiddenPreviewRenderer.dispose();
			} catch {
				/* ignore dispose errors */
			}
			this.hiddenPreviewRenderer = null;
		}
		if (this.hiddenPreviewHostEl) {
			this.hiddenPreviewHostEl.remove();
			this.hiddenPreviewHostEl = null;
		}
		this.hiddenPreviewKey = "";
	}

	private scheduleHiddenMotionPreviewRebuild(immediate = false): void {
		if (typeof document === "undefined") return;
		const motion = this.getV2Motion();
		if (!motion) {
			this.disposeHiddenMotionPreview();
			this.exitCanvasAnimationView();
			return;
		}
		const key = JSON.stringify(motion);
		if (
			!immediate
			&& key === this.hiddenPreviewKey
			&& this.hiddenPreviewRenderer
			&& (!this.isCanvasAnimationView || (this.canvasPreviewRenderer && key === this.canvasPreviewKey))
		) return;
		if (this.hiddenPreviewTimer !== null) {
			clearTimeout(this.hiddenPreviewTimer);
			this.hiddenPreviewTimer = null;
		}
		if (immediate) {
			this.rebuildHiddenMotionPreview(true);
		} else {
			this.hiddenPreviewTimer = setTimeout(() => {
				this.hiddenPreviewTimer = null;
				this.rebuildHiddenMotionPreview(true);
			}, 150);
		}
	}

	private rebuildHiddenMotionPreview(rerenderDock = true): void {
		if (this.hiddenPreviewTimer !== null) {
			clearTimeout(this.hiddenPreviewTimer);
			this.hiddenPreviewTimer = null;
		}
		const motion = this.getV2Motion();
		this.disposeHiddenMotionPreview();
		if (!motion || typeof document === "undefined" || !document.body) {
			this.exitCanvasAnimationView();
			return;
		}

		const host = document.createElement("div");
		host.style.cssText = "position:fixed; left:-10000px; width:1280px; height:720px; visibility:hidden; pointer-events:none;";
		host.setAttribute("aria-hidden", "true");
		document.body.appendChild(host);
		this.hiddenPreviewHostEl = host;

		try {
			const renderer = createMotionRenderer(motion, {
				context: this.motionContext,
				mode: "preview",
				variables: this.getSampleMotionVariables(),
				reducedMotion: false,
				// Seek-driven by the Studio clock: its sound follows that clock (syncTimelineAudio).
				playAudio: false,
			});
			host.appendChild(renderer.element);
			renderer.start();
			this.hiddenPreviewRenderer = renderer;
			const preview = renderer.preview;
			if (preview) {
				this.hiddenPreviewPhases = {
					enter: { ...preview.phases.enter },
					ambient: { ...preview.phases.ambient },
					exit: { ...preview.phases.exit },
				};
				this.hiddenPreviewDuration = Math.max(1000, preview.duration);
			} else {
				this.hiddenPreviewPhases = {
					enter: { start: 0, end: 0 },
					ambient: { start: 0, end: 0 },
					exit: { start: 0, end: 0 },
				};
				this.hiddenPreviewDuration = Math.max(1000, motion.durationMs || 3000);
			}
			this.timelineTotalDuration = this.hiddenPreviewDuration;
			this.hiddenPreviewKey = JSON.stringify(motion);
		} catch {
			this.hiddenPreviewHostEl?.remove();
			this.hiddenPreviewHostEl = null;
			this.hiddenPreviewRenderer = null;
			this.hiddenPreviewDuration = Math.max(1000, motion.durationMs || 3000);
			this.timelineTotalDuration = this.hiddenPreviewDuration;
			this.hiddenPreviewKey = JSON.stringify(motion);
		}

		if (this.canvasCubeScene) {
			this.canvasCubeScene.play(motion.backgroundTimeline || [], false, {
				labels: motion.labels,
				ambientStart: this.getAmbientPhaseStart(motion),
			});
			this.canvasCubeScene.seek(this.timelineCurrentTime, !this.isPlayingSequence);
		}

		if (this.isCanvasAnimationView) {
			this.rebuildVisibleMotionPreview(motion, this.hiddenPreviewKey);
			const preview = this.canvasPreviewRenderer?.preview;
			if (preview) {
				preview.seek(Math.min(this.timelineCurrentTime, preview.duration));
			}
		}

		if (rerenderDock && this.timelineDockEl && this.isAdvancedMode && !this.isTimelineCollapsed) {
			this.updateTimelineDock();
		}
	}

	public selectMotionTrack(index: number | null): void {
		const motion = this.getV2Motion();
		if (!motion || index === null || index < 0 || index >= motion.timeline.length) {
			this.selectedMotionTrackIndex = null;
			this.selectedMotionTrackIndices.clear();
			this.updatePropertiesPanel();
			this.updateTimelineDock();
			return;
		}
		this.selectedMotionTrackIndex = index;
		this.selectedMotionTrackIndices = new Set([index]);
		if (this.selectedV2Keyframe?.trackIndex !== index) {
			this.selectedV2Keyframe = null;
			this.selectedV2KeyframeIndices.clear();
			this.selectedV2Keyframes.clear();
		}
		const track = motion.timeline[index]!;
		if (track.target && this.screen.elements?.some((e) => e.id === track.target)) {
			this.selectedElementIds.clear();
			this.selectedElementIds.add(track.target);
		}
		this.updateLayersList();
		this.updateCanvas();
		this.updatePropertiesPanel();
		this.updateTimelineDock();
		this.updateStatusBar();
	}

	private selectV2Keyframe(trackIndex: number, property: string, index: number, additive = false): void {
		const motion = this.getV2Motion();
		const track = motion?.timeline[trackIndex];
		const times = track && motionKeyframeTimes(track, property);
		if (!motion || !track || !times || index < 0 || index >= times.length) return;
		if (additive && this.selectedV2Keyframes.size > 0) this.selectedMotionTrackIndex = trackIndex;
		else this.selectMotionTrack(trackIndex);
		const key = `${trackIndex}:${property}:${index}`;
		if (!additive) {
			this.selectedV2KeyframeIndices.clear();
			this.selectedV2Keyframes.clear();
		}
		if (additive && this.selectedV2Keyframes.has(key) && this.selectedV2Keyframes.size > 1) this.selectedV2Keyframes.delete(key);
		else this.selectedV2Keyframes.set(key, { trackIndex, property, index });
		this.selectedV2KeyframeIndices = new Set([...this.selectedV2Keyframes.values()].filter(frame => frame.property === property).map(frame => frame.index));
		this.selectedV2Keyframe = { trackIndex, property, index };
		const phase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		const speed = motion.speed && motion.speed > 0 ? motion.speed : 1;
		this.applyTimelineFrame((this.hiddenPreviewPhases[phase]?.start ?? 0) + (resolveTrackStart(track, motion.labels) + times[index]!) / speed);
		this.updatePropertiesPanel();
		this.updateTimelineDock();
	}

	/**
	 * Rebuilds the Studio's elements (canvas, layer list, inspector) from the composition's layers, keeping
	 * Studio-only element data. The composition is what the game plays, so it wins over stale elements.
	 */
	private projectElementsFromMotion(composition: MotionComposition): void {
		const existingById = new Map((this.screen.elements || []).map((item) => [item.id, item]));
		this.screen.elements = composition.layers.map((layer) => {
			const prev = existingById.get(layer.id);
			if (prev) {
				return {
					...prev,
					type: layer.type as DeathScreenElementType,
					x: layer.x ?? prev.x,
					y: layer.y ?? prev.y,
					width: layer.width ?? prev.width,
					height: layer.height ?? prev.height,
					content: layer.content ?? prev.content,
					action: layer.action !== undefined ? (layer.action as DeathActionButtonType) : prev.action,
					style: {
						...(prev.style || {}),
						...(layer.style || {}),
					} as DeathScreenElement["style"],
				};
			}
			return {
				id: layer.id,
				name: layer.id,
				type: layer.type as DeathScreenElementType,
				x: layer.x ?? 50,
				y: layer.y ?? 50,
				width: layer.width ?? 40,
				height: layer.height ?? 10,
				visible: true,
				content: layer.content || "",
				action: layer.action as DeathActionButtonType | undefined,
				style: (layer.style || {}) as DeathScreenElement["style"],
			};
		});
		for (const track of composition.timeline) {
			if (!track.target || track.targets || track.group || track.segments || track.shapes || !track.properties || typeof track.properties !== "object") continue;
			const entries = Object.entries(track.properties).filter(([, value]) => Array.isArray(value) && value.length >= 2);
			if (!entries.length) continue;
			const element = this.screen.elements.find((item) => item.id === track.target);
			if (element) {
				const frames = element.keyframes || (element.keyframes = []);
				for (const [time, isEnd] of [[resolveTrackStart(track, composition.labels), false], [resolveTrackStart(track, composition.labels) + track.duration, true]] as const) {
					let frame = frames.find((item) => item.time === time);
					if (!frame) { frame = { time }; frames.push(frame); }
					Object.assign(frame, Object.fromEntries(entries.map(([key, value]) => [key, (value as unknown[])[isEnd ? (value as unknown[]).length - 1 : 0]])));
				}
				frames.sort((a, b) => a.time - b.time);
			}
		}
	}

	/** Still frame (composed, after the entrance) as a transparent PNG at the stage's aspect ratio. */
	private async exportMotionFrame(): Promise<void> {
		const motion = this.getV2Motion();
		if (!motion) return;
		const stage = this.canvasEl?.getBoundingClientRect();
		const aspect = stage && stage.width > 0 && stage.height > 0 ? stage.width / stage.height : 16 / 9;
		const width = 1920;
		const height = Math.round(width / aspect);
		this.setStatusMessage("Generando imagen…");
		try {
			const blob = await renderMotionFramePng(motion, { context: this.motionContext, width, height, variables: this.sampleVariables });
			downloadBlob(blob, motionExportFileName(motion.name, "png"));
			this.setStatusMessage(`Imagen exportada (${width}×${height}, fondo transparente).`);
		} catch (error) {
			console.warn("[Studio] Exportar PNG:", error);
			this.setStatusMessage("No se pudo exportar la imagen.");
		}
	}

	private exportingVideo = false;

	private async exportMotionVideo(initialFormat: "webm" | "png" = "webm"): Promise<void> {
		const motion = this.getV2Motion(); if (!motion || this.exportingVideo) return;
		const backdrop = document.createElement("div"); backdrop.className = "studio-v2-confirm-backdrop";
		backdrop.style.cssText = "position:fixed;inset:0;z-index:1000020;background:rgba(4,7,12,.72);display:flex;align-items:center;justify-content:center;padding:16px;";
		const dialog = document.createElement("div"); dialog.className = "studio-v2-confirm-dialog"; dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true");
		dialog.style.cssText = `width:min(440px,100%);background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.accentBorder};border-radius:${StudioTokens.radii.md};padding:16px;display:flex;flex-direction:column;gap:10px;color:${StudioTokens.colors.textPrimary};box-shadow:0 18px 48px rgba(0,0,0,.55);`;
		const title = document.createElement("h3"); title.textContent = "Exportar animación"; title.style.cssText = "margin:0;font-size:14px";
		const select = (label: string, items: [string,string][]) => { const row = document.createElement("label"); row.textContent = label; row.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-size:12px"; const el = document.createElement("select"); el.style.cssText = `background:${StudioTokens.colors.surface3};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:5px;`; for (const [value,text] of items) { const o = document.createElement("option"); o.value=value; o.textContent=text; el.append(o); } row.append(el); dialog.append(row); return el; };
		const format = select("Formato", [["webm","WebM"],["png","Secuencia PNG (ZIP)"]]);
		format.value = initialFormat;
		const resolution = select("Resolución", [["1280x720","1280 × 720"],["1920x1080","1920 × 1080"],["1080x1080","1080 × 1080"],["1080x1920","1080 × 1920"]]);
		const fps = select("Fotogramas por segundo", [["24","24 fps"],["30","30 fps"],["60","60 fps"]]);
		const quality = select("Calidad", [["draft","Borrador"],["standard","Estándar"],["high","Alta"]]);
		const progress = document.createElement("progress"); progress.max=1; progress.value=0; progress.style.width="100%";
		const actions = document.createElement("div"); actions.style.cssText="display:flex;justify-content:flex-end;gap:8px";
		const makeButton = (label: string, primary=false) => { const b=document.createElement("button"); b.type="button"; b.textContent=label; b.style.cssText=`background:${primary?StudioTokens.colors.accent:StudioTokens.colors.surface3};color:${primary?"#090b0e":StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:6px 12px;border-radius:${StudioTokens.radii.sm};cursor:pointer;font-size:11px;font-weight:700;`; return b; };
		const cancel=makeButton("Cancelar"), run=makeButton("Exportar",true); actions.append(cancel,run); dialog.append(title,progress,actions); backdrop.append(dialog); document.body.append(backdrop);
		const abort = new AbortController(); let running=false;
		cancel.onclick=()=>{ if(running){abort.abort();this.setStatusMessage("Exportación cancelada.");} backdrop.remove(); };
		backdrop.addEventListener("mousedown",e=>{if(e.target===backdrop)cancel.click();});
		run.onclick=async()=>{ if(running)return; running=true;this.exportingVideo=true;run.disabled=true;
			const [width,height]=resolution.value.split("x").map(Number);
			const common={context:this.motionContext,width,height,variables:this.sampleVariables,fps:Number(fps.value),signal:abort.signal,quality:quality.value as "draft"|"standard"|"high",onProgress:(ratio:number)=>{progress.value=ratio;this.setStatusMessage(`Exportando… ${Math.round(ratio*100)}%`);}};
			try { if(format.value==="png"){const blob=await renderMotionFrameSequenceZip(motion,common);downloadBlob(blob,motionExportFileName(motion.name,"zip"));this.setStatusMessage("Secuencia PNG exportada en ZIP.");}
			else {let sound=false;const blob=await renderMotionVideoWebm(motion,{...common,loadAudio:id=>getAssetFileBlob(id).then(file=>file.arrayBuffer()),onAudio:included=>{sound=included;}});downloadBlob(blob,motionExportFileName(motion.name,"webm"));this.setStatusMessage(`Vídeo exportado (${width}×${height}, ${fps.value} fps, ${sound?"con sonido":"sin sonido"}).`);} backdrop.remove();
			} catch(error){this.setStatusMessage(error instanceof Error?error.message:"No se pudo exportar Motion.");run.disabled=false;running=false;} finally{this.exportingVideo=false;}
		};
		run.focus();
	}

	private async runMotionVideoExport(): Promise<void> {
		const motion = this.getV2Motion();
		if (!motion || this.exportingVideo) return;
		this.exportingVideo = true;
		let withSound = false;
		this.setStatusMessage("Preparando vídeo…");
		try {
			const blob = await renderMotionVideoWebm(motion, {
				context: this.motionContext, width: 1280, height: 720, variables: this.sampleVariables,
				onProgress: (ratio) => this.setStatusMessage(`Generando vídeo… ${Math.round(ratio * 100)}%`),
				loadAudio: (assetId) => getAssetFileBlob(assetId).then((file) => file.arrayBuffer()),
				onAudio: (included) => { withSound = included; },
			});
			downloadBlob(blob, motionExportFileName(motion.name, "webm"));
			this.setStatusMessage(`Vídeo exportado (WebM 1280×720, ${withSound ? "con sonido" : "sin sonido"}).`);
		} catch (error) {
			console.warn("[Studio] Exportar vídeo:", error);
			this.setStatusMessage(error instanceof Error && /WebM|animación/.test(error.message) ? error.message : "No se pudo exportar el vídeo.");
		} finally {
			this.exportingVideo = false;
		}
	}

	/** Saves this death composition to the preset library (private); the death gallery then offers it in every map. */
	private async saveDeathToLibrary(): Promise<void> {
		const motion = this.getV2Motion();
		if (!motion) return;
		const checked = validateMotionJson(motion, { context: "death" });
		if (!checked.composition) { this.setStatusMessage(`No se guardó: ${checked.errors[0] ?? "composición no válida"}`); return; }
		this.setStatusMessage("Guardando en la biblioteca…");
		try {
			const saved = await saveDeathPreset(checked.composition.name || "Pantalla de muerte", checked.composition);
			this.setStatusMessage(`«${saved.name}» guardada en tu biblioteca. Aparece en la galería de plantillas de muerte.`);
		} catch (error) {
			this.setStatusMessage(`No se guardó en la biblioteca: ${error instanceof Error ? error.message : "error del servidor"}`);
		}
	}

	private exportMotionJson(): void {
		const motion = this.getV2Motion();
		if (!motion) return;
		const checked = validateMotionJson(motion, { context: this.motionContext });
		if (!checked.composition) { this.setStatusMessage(`No se exportó: ${checked.errors[0] ?? "composición no válida"}`); return; }
		downloadBlob(new Blob([JSON.stringify(checked.composition, null, 2)], { type: "application/json" }), motionExportFileName(motion.name, "json"));
		this.setStatusMessage("Motion JSON exportado.");
	}

	private canvasPrecompRenderers: MotionRenderer[] = [];

	private mountCanvasPrecompPoster(node: HTMLElement, composition: MotionComposition, instance: MotionLayer): void {
		try {
			const renderer = createMotionRenderer({
				schemaVersion: 2,
				name: instance.id,
				compatibleTypes: [this.motionContext],
				durationMs: 1000,
				identity: composition.identity,
				precomps: composition.precomps,
				layers: [{ ...instance, x: 50, y: 50, width: 100, height: 100 }],
				timeline: [],
			} as MotionComposition, { context: this.motionContext, mode: "poster", variables: this.sampleVariables });
			renderer.element.style.cssText += ";position:absolute;inset:0;pointer-events:none;background:transparent;";
			node.style.position = node.style.position || "relative";
			node.appendChild(renderer.element);
			renderer.start();
			this.canvasPrecompRenderers.push(renderer);
		} catch (err) {
			node.textContent = "Componente";
			console.warn("[Studio] No se pudo dibujar el componente:", err);
		}
	}

	/** True when the Studio's elements are not a view of the composition and were projected from it. */
	private reconcileElementsWithMotion(): boolean {
		const motion = this.getV2Motion();
		if (!motion?.layers?.length) return false;
		const elementIds = new Set((this.screen.elements || []).map((element) => element.id));
		const layerIds = motion.layers.map((layer) => layer.id);
		const sameSet = layerIds.length === elementIds.size && layerIds.every((id) => elementIds.has(id));
		if (sameSet) return false;
		const describes = elementsDescribeMotionLayers(this.screen.elements || [], motion.layers);
		// Stale elements (no shared id) or a layer-set change made on the composition (components, detach):
		// both mean the composition is ahead of the elements.
		if (!describes || layerIds.some((id) => !elementIds.has(id)) || this.pendingLayerSetChange) {
			this.projectElementsFromMotion(motion);
			return true;
		}
		return false;
	}

	private pendingLayerSetChange = false;

	private applyMotionEdit(
		mutate: (composition: MotionComposition) => void,
		errorTarget?: HTMLElement | null,
		options: { rerenderInspector?: boolean; skipHistory?: boolean } = {},
	): boolean {
		const motion = this.getV2Motion();
		if (!motion) return false;
		const candidate = structuredClone(motion);
		mutate(candidate);
		const checked = validateMotionJson(candidate, { context: this.motionContext });
		if (!checked.composition) {
			const message = checked.errors[0] || "El cambio no cumple el contrato de Viper Motion.";
			if (errorTarget) {
				errorTarget.textContent = message;
				errorTarget.style.display = "block";
			} else {
				this.setStatusMessage(`No se aplicó: ${message}`);
			}
			return false;
		}
		if (errorTarget) {
			errorTarget.textContent = "";
			errorTarget.style.display = "none";
		}
		if (!options.skipHistory) {
			this.recordHistory();
		}
		const layerIdsBefore = motion.layers.map((layer) => layer.id).join("|");
		mutate(motion);
		this.hasUnsavedChanges = true;
		// Edits that add or remove layers on the composition (components, detach) must reach the elements first,
		// or onSync() would rebuild the layers from the old elements and undo them.
		if (motion.layers.map((layer) => layer.id).join("|") !== layerIdsBefore) {
			this.pendingLayerSetChange = true;
			this.reconcileElementsWithMotion();
			this.pendingLayerSetChange = false;
		}
		this.onSync();
		this.scheduleHiddenMotionPreviewRebuild();
		this.updateTimelineDock();
		if (options.rerenderInspector) {
			this.updatePropertiesPanel();
		}
		if (!this.isApplyingFromCodePanel) {
			this.syncLayerCodePanelFromComposition();
		}
		return true;
	}

	public deleteSelectedMotionTrack(): void {
		const motion = this.getV2Motion();
		const idx = this.selectedMotionTrackIndex;
		if (!motion || idx === null || idx < 0 || idx >= motion.timeline.length) return;
		const applied = this.applyMotionEdit((comp) => {
			comp.timeline.splice(idx, 1);
		});
		if (applied) {
			this.selectedMotionTrackIndex = null;
			this.updatePropertiesPanel();
			this.updateTimelineDock();
		}
	}

	private createCodeTriggerButton(
		layerId: string,
		trackIndex: number | null,
		variant: "bar" | "header" | "track",
	): HTMLButtonElement {
		const isV2 = Boolean(this.getV2Motion());
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "studio-layer-code-btn";
		btn.textContent = "Código";
		btn.disabled = false;
		btn.title = isV2
			? "Ver y editar el código Motion JSON de esta capa"
			: "Activa Viper Motion para ver y editar el código Motion JSON de esta capa";
		btn.setAttribute("aria-label", "Abrir código de la capa");
		const padding = variant === "bar" ? "4px 7px" : variant === "track" ? "2px 6px" : "4px 7px";
		const fontSize = variant === "bar" ? "11px" : variant === "track" ? "9px" : "10px";
		btn.style.cssText = `
			flex: 0 0 auto;
			background: ${StudioTokens.colors.surface3};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			color: ${StudioTokens.colors.accent};
			padding: ${padding};
			border-radius: ${StudioTokens.radii.sm};
			font-size: ${fontSize};
			font-weight: 600;
			font-family: ${StudioTokens.typography.fontMono};
			cursor: pointer;
			opacity: 1;
		`;
		btn.onclick = () => {
			if (this.getV2Motion()) {
				this.openLayerCodePanel(layerId, trackIndex);
				return;
			}
			this.openViperMotionConfirmDialog("editar el código de esta capa", () => {
				this.openLayerCodePanel(layerId, trackIndex);
			});
		};
		return btn;
	}

	private findAnimTrackTextRange(jsonText: string, relTrackIndex: number): { start: number; end: number } | null {
		if (relTrackIndex < 0) return null;
		const keyIdx = jsonText.indexOf('"animaciones"');
		if (keyIdx < 0) return null;
		const arrStart = jsonText.indexOf("[", keyIdx);
		if (arrStart < 0) return null;

		let inString = false;
		let escaped = false;
		let depth = 0;
		let currentTrack = -1;
		let trackStart = -1;

		for (let i = arrStart + 1; i < jsonText.length; i++) {
			const ch = jsonText[i]!;
			if (inString) {
				if (escaped) {
					escaped = false;
				} else if (ch === "\\") {
					escaped = true;
				} else if (ch === '"') {
					inString = false;
				}
				continue;
			}
			if (ch === '"') {
				inString = true;
				continue;
			}
			if (ch === "{") {
				if (depth === 0) {
					currentTrack++;
					trackStart = i;
				}
				depth++;
			} else if (ch === "}") {
				depth--;
				if (depth === 0 && currentTrack === relTrackIndex && trackStart >= 0) {
					return { start: trackStart, end: i + 1 };
				}
			} else if (ch === "]" && depth === 0) {
				break;
			}
		}
		return null;
	}

	private copyMergedLayerToElement(prevLayer: MotionLayer | undefined, mergedLayer: MotionLayer): void {
		const elem = (this.screen.elements || []).find((item) => item.id === mergedLayer.id);
		if (!elem) return;
		if (typeof mergedLayer.x === "number") elem.x = mergedLayer.x;
		if (typeof mergedLayer.y === "number") elem.y = mergedLayer.y;
		if (typeof mergedLayer.width === "number") elem.width = mergedLayer.width;
		if (typeof mergedLayer.height === "number") elem.height = mergedLayer.height;
		if (mergedLayer.content !== undefined) elem.content = mergedLayer.content;
		if (mergedLayer.action !== undefined) {
			elem.action = mergedLayer.action as DeathActionButtonType;
		} else if (prevLayer?.action !== undefined) {
			delete elem.action;
		}
		const nextStyle: Record<string, unknown> = { ...(elem.style || {}) };
		if (prevLayer?.style) {
			for (const key of Object.keys(prevLayer.style)) {
				if (!mergedLayer.style || !Object.prototype.hasOwnProperty.call(mergedLayer.style, key)) {
					delete nextStyle[key];
				}
			}
		}
		if (mergedLayer.style) {
			for (const [key, value] of Object.entries(mergedLayer.style)) {
				nextStyle[key] = value;
			}
		}
		elem.style = nextStyle as DeathScreenElement["style"];
	}

	private buildAnimeViewText(motion: MotionComposition, layerId: string, trackRelIndex: number | null): string {
		const layerTracks = (motion.timeline || []).filter((track) => isTrackForLayer(track, layerId));
		if (trackRelIndex !== null && layerTracks[trackRelIndex]) {
			return animeEquivalent(motion, layerTracks[trackRelIndex]!);
		}
		if (this.selectedMotionTrackIndex !== null) {
			const selectedTrack = motion.timeline[this.selectedMotionTrackIndex];
			if (selectedTrack && isTrackForLayer(selectedTrack, layerId)) {
				return animeEquivalent(motion, selectedTrack);
			}
		}
		return animeEquivalentForLayer(motion, layerId);
	}

	private setLayerCodePanelStatus(message: string, kind: "ok" | "error" | "info"): void {
		const state = this.layerCodePanelState;
		if (!state) return;
		state.statusEl.textContent = message;
		state.statusEl.style.color = kind === "error"
			? StudioTokens.colors.danger
			: kind === "ok"
				? StudioTokens.colors.success
				: StudioTokens.colors.textSecondary;
	}

	private applyLayerCodePanelText(rawText: string): boolean {
		const state = this.layerCodePanelState;
		const motion = this.getV2Motion();
		if (!state || !motion) return false;

		let parsed: unknown;
		try {
			parsed = JSON.parse(rawText);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.setLayerCodePanelStatus(`JSON inválido: ${msg}`, "error");
			return false;
		}

		const merged = mergeLayerFragment(motion, state.layerId, parsed, { context: this.motionContext });
		if (!merged.composition || merged.errors.length > 0) {
			this.setLayerCodePanelStatus(merged.errors.join("\n"), "error");
			return false;
		}

		const nextComposition = merged.composition;
		let nextSelectedTrackIndex: number | null = null;
		if (this.selectedMotionTrackIndex !== null) {
			const prevSelected = motion.timeline[this.selectedMotionTrackIndex];
			if (prevSelected && isTrackForLayer(prevSelected, state.layerId)) {
				let relIdx = 0;
				for (let i = 0; i < this.selectedMotionTrackIndex; i++) {
					if (isTrackForLayer(motion.timeline[i]!, state.layerId)) relIdx++;
				}
				const newLayerIndices: number[] = [];
				nextComposition.timeline.forEach((t, idx) => {
					if (isTrackForLayer(t, state.layerId)) newLayerIndices.push(idx);
				});
				nextSelectedTrackIndex = relIdx < newLayerIndices.length ? newLayerIndices[relIdx]! : null;
			} else if (prevSelected) {
				let otherOrder = 0;
				for (let i = 0; i < this.selectedMotionTrackIndex; i++) {
					if (!isTrackForLayer(motion.timeline[i]!, state.layerId)) otherOrder++;
				}
				let seen = 0;
				for (let i = 0; i < nextComposition.timeline.length; i++) {
					if (!isTrackForLayer(nextComposition.timeline[i]!, state.layerId)) {
						if (seen === otherOrder) {
							nextSelectedTrackIndex = i;
							break;
						}
						seen++;
					}
				}
			}
		}

		this.isApplyingFromCodePanel = true;
		let applied = false;
		try {
			applied = this.applyMotionEdit(
				(comp) => {
					const prevLayer = comp.layers.find((l) => l.id === state.layerId);
					const nextLayer = nextComposition.layers.find((l) => l.id === state.layerId);
					comp.layers = structuredClone(nextComposition.layers);
					comp.timeline = structuredClone(nextComposition.timeline);
					if (comp === motion && nextLayer) {
						this.copyMergedLayerToElement(prevLayer, nextLayer);
					}
				},
				null,
				{
					rerenderInspector: false,
					skipHistory: state.sessionHistoryRecorded,
				},
			);
			if (applied) {
				state.sessionHistoryRecorded = true;
				this.selectedMotionTrackIndex = nextSelectedTrackIndex;
				const updatedMotion = this.getV2Motion();
				if (updatedMotion) {
					state.animePre.textContent = this.buildAnimeViewText(updatedMotion, state.layerId, state.trackRelIndex);
				}
				this.updateCanvas();
				this.updateLayersList();
				this.updatePropertiesPanel();
				this.updateTimelineDock();
				this.setLayerCodePanelStatus("Válido · cambios aplicados al lienzo.", "ok");
			} else {
				this.setLayerCodePanelStatus("No se pudo aplicar el cambio porque la composición resultante no es válida.", "error");
			}
		} finally {
			this.isApplyingFromCodePanel = false;
		}
		return applied;
	}

	private syncLayerCodePanelFromComposition(): void {
		const state = this.layerCodePanelState;
		if (!state || this.isApplyingFromCodePanel) return;

		const motion = this.getV2Motion();
		if (!motion || !motion.layers.some((l) => l.id === state.layerId)) {
			this.closeLayerCodePanel();
			return;
		}

		const elem = (this.screen.elements || []).find((item) => item.id === state.layerId);
		state.titleEl.textContent = `Código de «${elem?.name || state.layerId}»`;
		state.animePre.textContent = this.buildAnimeViewText(motion, state.layerId, state.trackRelIndex);

		if (typeof document !== "undefined" && document.activeElement === state.textarea) {
			return;
		}

		const fragment = buildLayerFragment(motion, state.layerId);
		if (!fragment) {
			this.closeLayerCodePanel();
			return;
		}

		const nextJson = JSON.stringify(fragment, null, 2);
		if (nextJson !== state.textarea.value) {
			state.textarea.value = nextJson;
			highlightJsonInto(state.highlightPre, nextJson);
			this.setLayerCodePanelStatus("Sincronizado con el lienzo.", "ok");
		}
	}

	public closeLayerCodePanel(): void {
		const state = this.layerCodePanelState;
		if (!state) return;
		const motionNow = this.getV2Motion();
		const appliedFragment = motionNow ? buildLayerFragment(motionNow, state.layerId) : null;
		const appliedText = appliedFragment ? JSON.stringify(appliedFragment, null, 2) : "";
		if (state.textarea.value !== appliedText) this.layerCodeDrafts.set(state.layerId, state.textarea.value);
		else this.layerCodeDrafts.delete(state.layerId);
		if (state.debounceTimer !== null) {
			clearTimeout(state.debounceTimer);
		}
		window.removeEventListener("keydown", state.keyHandler, true);
		state.rootEl.remove();
		this.layerCodePanelState = null;
	}

	public openLayerCodePanel(layerId: string, trackIndex: number | null = null): void {
		const motion = this.getV2Motion();
		if (!motion) return;
		const fragment = buildLayerFragment(motion, layerId);
		if (!fragment) return;

		this.closeLayerCodePanel();

		let trackRelIndex: number | null = null;
		if (trackIndex !== null && motion.timeline[trackIndex] && isTrackForLayer(motion.timeline[trackIndex]!, layerId)) {
			let rel = 0;
			for (let i = 0; i < trackIndex; i++) {
				if (isTrackForLayer(motion.timeline[i]!, layerId)) rel++;
			}
			trackRelIndex = rel;
		}

		const initialText = JSON.stringify(fragment, null, 2);
		const elem = (this.screen.elements || []).find((item) => item.id === layerId);
		const dockedHost = this.studioDock?.isOpen("code") && this.codeWindowEl?.isConnected ? this.codeWindowEl : null;
		const mountHost = dockedHost || this.studioOverlayEl || this.container || document.body;
		const isOverlayMounted = Boolean(this.studioOverlayEl || this.container);

		const panel = document.createElement("aside");
		panel.className = "studio-layer-code-panel";
		panel.setAttribute("role", "dialog");
		panel.setAttribute("aria-label", `Código de «${elem?.name || layerId}»`);
		panel.style.cssText = `
			position: ${isOverlayMounted ? "absolute" : "fixed"};
			top: 48px;
			right: 12px;
			bottom: 12px;
			width: min(540px, calc(100% - 24px));
			background: ${StudioTokens.colors.surface1};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			border-radius: ${StudioTokens.radii.lg};
			box-shadow: 0 18px 48px rgba(0, 0, 0, 0.72);
			display: flex;
			flex-direction: column;
			z-index: 1200;
			overflow: hidden;
		`;

		// Header
		const header = document.createElement("div");
		header.style.cssText = `
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			padding: 10px 12px;
			background: ${StudioTokens.colors.surface2};
			border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
		`;
		const titleEl = document.createElement("strong");
		titleEl.textContent = `Código de «${elem?.name || layerId}»`;
		titleEl.style.cssText = `
			color: ${StudioTokens.colors.textPrimary};
			font-size: ${StudioTokens.typography.sizeMd};
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		`;
		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.textContent = "Cerrar";
		closeBtn.setAttribute("aria-label", "Cerrar panel de código");
		closeBtn.style.cssText = `
			flex: 0 0 auto;
			background: ${StudioTokens.colors.surface3};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			color: ${StudioTokens.colors.textPrimary};
			padding: 4px 9px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			cursor: pointer;
		`;
		closeBtn.onclick = () => this.closeLayerCodePanel();
		header.append(titleEl, closeBtn);
		panel.appendChild(header);

		// Toolbar (tabs + actions)
		const toolbar = document.createElement("div");
		toolbar.style.cssText = `
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: 6px;
			padding: 8px 12px;
			background: ${StudioTokens.colors.surface1};
			border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
		`;

		const tabGroup = document.createElement("div");
		tabGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";

		const makeToolBtn = (label: string): HTMLButtonElement => {
			const b = document.createElement("button");
			b.type = "button";
			b.textContent = label;
			b.style.cssText = `
				background: ${StudioTokens.colors.surface2};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				color: ${StudioTokens.colors.textPrimary};
				padding: 4px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				cursor: pointer;
			`;
			return b;
		};

		const jsonTabBtn = makeToolBtn("Motion JSON");
		const animeTabBtn = makeToolBtn("Anime.js");
		tabGroup.append(jsonTabBtn, animeTabBtn);

		const actionGroup = document.createElement("div");
		actionGroup.style.cssText = "display: flex; align-items: center; gap: 5px;";
		const formatBtn = makeToolBtn("Formatear");
		const copyBtn = makeToolBtn("Copiar");
		const restoreBtn = makeToolBtn("Restaurar");
		actionGroup.append(formatBtn, copyBtn, restoreBtn);

		toolbar.append(tabGroup, actionGroup);
		panel.appendChild(toolbar);

		// Editor area (JSON overlay)
		const sharedCodeCss = `
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			margin: 0;
			padding: 12px;
			border: 0;
			box-sizing: border-box;
			font: 12px/1.55 ${StudioTokens.typography.fontMono};
			tab-size: 2;
			white-space: pre;
			word-wrap: normal;
			letter-spacing: 0;
			overflow: auto;
		`;

		const jsonWrap = document.createElement("div");
		jsonWrap.style.cssText = `
			position: relative;
			flex: 1;
			min-height: 0;
			background: ${StudioTokens.colors.surfaceBase};
			overflow: hidden;
		`;

		const highlightPre = document.createElement("pre");
		highlightPre.setAttribute("aria-hidden", "true");
		highlightPre.style.cssText = `
			${sharedCodeCss}
			color: ${StudioTokens.colors.textPrimary};
			pointer-events: none;
			overflow: hidden;
		`;

		const textarea = document.createElement("textarea");
		textarea.setAttribute("aria-label", `Editor JSON de ${elem?.name || layerId}`);
		textarea.spellcheck = false;
		textarea.value = initialText;
		textarea.style.cssText = `
			${sharedCodeCss}
			background: transparent;
			color: transparent;
			caret-color: ${StudioTokens.colors.textPrimary};
			resize: none;
			outline: none;
		`;

		highlightJsonInto(highlightPre, initialText);
		jsonWrap.append(highlightPre, textarea);
		panel.appendChild(jsonWrap);

		// Read-only Anime.js view
		const animeWrap = document.createElement("div");
		animeWrap.style.cssText = `
			display: none;
			flex: 1;
			min-height: 0;
			background: ${StudioTokens.colors.surfaceBase};
			overflow: auto;
			padding: 12px;
			box-sizing: border-box;
		`;
		const animePre = document.createElement("pre");
		animePre.textContent = this.buildAnimeViewText(motion, layerId, trackRelIndex);
		animePre.style.cssText = `
			margin: 0;
			font: 12px/1.55 ${StudioTokens.typography.fontMono};
			color: ${StudioTokens.colors.textPrimary};
			white-space: pre-wrap;
			word-break: break-word;
		`;
		animeWrap.appendChild(animePre);
		panel.appendChild(animeWrap);

		// Status bar
		const statusEl = document.createElement("div");
		statusEl.setAttribute("role", "status");
		statusEl.textContent = "Válido · edita el fragmento para ver cambios al instante.";
		statusEl.style.cssText = `
			padding: 8px 12px;
			background: ${StudioTokens.colors.surface2};
			border-top: 1px solid ${StudioTokens.colors.borderSubtle};
			color: ${StudioTokens.colors.success};
			font-size: 11px;
			font-family: ${StudioTokens.typography.fontMono};
			white-space: pre-wrap;
			max-height: 110px;
			overflow-y: auto;
		`;
		panel.appendChild(statusEl);

		const syncScroll = () => {
			highlightPre.scrollTop = textarea.scrollTop;
			highlightPre.scrollLeft = textarea.scrollLeft;
		};
		textarea.addEventListener("scroll", syncScroll);

		const setActiveTab = (tab: "json" | "anime") => {
			if (!this.layerCodePanelState) return;
			this.layerCodePanelState.activeTab = tab;
			const isJson = tab === "json";
			jsonWrap.style.display = isJson ? "block" : "none";
			animeWrap.style.display = isJson ? "none" : "block";
			formatBtn.style.display = isJson ? "" : "none";
			restoreBtn.style.display = isJson ? "" : "none";
			jsonTabBtn.style.borderColor = isJson ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal;
			jsonTabBtn.style.color = isJson ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
			animeTabBtn.style.borderColor = !isJson ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal;
			animeTabBtn.style.color = !isJson ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
			if (!isJson) {
				const currentMotion = this.getV2Motion();
				if (currentMotion) {
					animePre.textContent = this.buildAnimeViewText(currentMotion, layerId, trackRelIndex);
				}
			}
		};

		jsonTabBtn.onclick = () => setActiveTab("json");
		animeTabBtn.onclick = () => setActiveTab("anime");

		textarea.addEventListener("input", () => {
			this.scheduleDraftSave();
			highlightJsonInto(highlightPre, textarea.value);
			syncScroll();
			const state = this.layerCodePanelState;
			if (!state) return;
			if (state.debounceTimer !== null) {
				clearTimeout(state.debounceTimer);
			}
			state.debounceTimer = setTimeout(() => {
				if (!this.layerCodePanelState) return;
				this.layerCodePanelState.debounceTimer = null;
				this.applyLayerCodePanelText(textarea.value);
			}, 350);
		});

		formatBtn.onclick = () => {
			try {
				const parsed = JSON.parse(textarea.value);
				const formatted = JSON.stringify(parsed, null, 2);
				textarea.value = formatted;
				highlightJsonInto(highlightPre, formatted);
				syncScroll();
				this.applyLayerCodePanelText(formatted);
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				this.setLayerCodePanelStatus(`JSON inválido: ${msg}`, "error");
			}
		};

		copyBtn.onclick = () => {
			const state = this.layerCodePanelState;
			if (!state) return;
			const toCopy = state.activeTab === "anime" ? (animePre.textContent || "") : textarea.value;
			if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
				navigator.clipboard.writeText(toCopy).then(
					() => this.setLayerCodePanelStatus("Copiado al portapapeles.", "info"),
					() => this.setLayerCodePanelStatus("No se pudo copiar al portapapeles.", "error"),
				);
			} else {
				this.setLayerCodePanelStatus("Portapapeles no disponible en este entorno.", "info");
			}
		};

		restoreBtn.onclick = () => {
			const state = this.layerCodePanelState;
			if (!state) return;
			if (state.debounceTimer !== null) {
				clearTimeout(state.debounceTimer);
				state.debounceTimer = null;
			}
			textarea.value = state.initialText;
			highlightJsonInto(highlightPre, state.initialText);
			syncScroll();
			this.applyLayerCodePanelText(state.initialText);
		};

		const keyHandler = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				this.closeLayerCodePanel();
			}
		};
		window.addEventListener("keydown", keyHandler, true);

		this.layerCodePanelState = {
			layerId,
			initialText,
			trackRelIndex,
			activeTab: "json",
			sessionHistoryRecorded: false,
			debounceTimer: null,
			rootEl: panel,
			titleEl,
			textarea,
			highlightPre,
			animePre,
			jsonWrap,
			animeWrap,
			statusEl,
			jsonTabBtn,
			animeTabBtn,
			formatBtn,
			restoreBtn,
			keyHandler,
		};

		setActiveTab("json");
		if (dockedHost) {
			// Inside the Code window: a region that fills the window, not a floating dialog.
			panel.setAttribute("role", "region");
			panel.style.cssText += "position: relative; inset: auto; top: auto; right: auto; bottom: auto; width: 100%; height: 100%; border: none; border-radius: 0; box-shadow: none; z-index: auto;";
			closeBtn.style.display = "none";
			window.removeEventListener("keydown", keyHandler, true);
			dockedHost.replaceChildren(panel);
		} else {
			mountHost.appendChild(panel);
		}
		const draft = this.layerCodeDrafts.get(layerId);
		if (draft !== undefined && draft !== initialText) {
			textarea.value = draft;
			textarea.dispatchEvent(new Event("input"));
		}

		if (trackRelIndex !== null) {
			const range = this.findAnimTrackTextRange(initialText, trackRelIndex);
			if (range) {
				textarea.focus();
				textarea.setSelectionRange(range.start, range.end);
				const linesBefore = initialText.slice(0, range.start).split("\n").length - 1;
				textarea.scrollTop = Math.max(0, linesBefore * 18.6 - 48);
				syncScroll();
			}
		}
	}

	private getDefaultAnimationTargetLayerId(): string | null {
		const motion = this.getV2Motion();
		if (!motion) return null;
		const validIds = new Set((motion.layers || []).map((l) => l.id));
		for (const id of this.selectedElementIds) {
			if (validIds.has(id)) return id;
		}
		const firstElem = (this.screen.elements || []).find((e) => validIds.has(e.id));
		return firstElem?.id ?? motion.layers?.[0]?.id ?? null;
	}

	private ensureLayerSplitForSegments(
		composition: MotionComposition,
		layerIds: readonly string[],
		segments: "chars" | "words" | "lines",
	): void {
		const available: Record<string, readonly string[]> = {
			chars: ["chars", "words"],
			words: ["words"],
			lines: ["lines", "words"],
		};
		for (const layerId of layerIds) {
			const layer = composition.layers.find((item) => item.id === layerId);
			if (!layer) continue;
			if (available[layer.split?.by ?? ""]?.includes(segments)) continue;
			const nextSplit: NonNullable<MotionLayer["split"]> = { by: segments };
			if (layer.split?.mask !== undefined) nextSplit.mask = layer.split.mask;
			if (layer.split?.clone !== undefined) nextSplit.clone = layer.split.clone;
			layer.split = nextSplit;
		}
	}

	private formatMotionTrackLabel(track: MotionTrack): string {
		let base = "";
		if (typeof track.name === "string" && track.name.trim()) {
			base = track.name.trim();
		} else if (track.effect) {
			base = MOTION_EFFECTS[track.effect]?.label || track.effect;
		} else {
			const keys = Object.keys(track.properties || {});
			base = keys.length ? keys.join(", ") : "Pista";
		}
		if (track.segments === "chars") base += " · letras";
		else if (track.segments === "words") base += " · palabras";
		else if (track.segments === "lines") base += " · líneas";
		if (track.shapes !== undefined) base += " · formas";
		return base;
	}

	private formatMultiLayerTargetSummary(track: MotionTrack): string {
		if (track.group) return `grupo ${track.group}`;
		const targets = track.targets || [];
		if (targets.length === 0) return "varias capas";
		const preview = targets.slice(0, 3).join(", ");
		const suffix = targets.length > 3 ? "…" : "";
		return `${targets.length} ${targets.length === 1 ? "capa" : "capas"}: ${preview}${suffix}`;
	}

	private getPhaseUiMeta(phase: MotionTrackPhase): { label: string; color: string; bg: string } {
		if (phase === "ambient") {
			return { label: "Ambiente", color: StudioTokens.colors.success, bg: StudioTokens.colors.successBg };
		}
		if (phase === "exit") {
			return { label: "Salida", color: "#f97316", bg: "rgba(249, 115, 22, 0.16)" };
		}
		return { label: "Entrada", color: StudioTokens.colors.accent, bg: StudioTokens.colors.accentMuted };
	}

	private renderV2DopeSheetTracks(trackContainer: HTMLElement, motion: MotionComposition): void {
		const totalDuration = Math.max(1000, this.timelineTotalDuration);
		const timelineWindow = this.getTimelineWindow();
		const timeToPercent = (time: number) => (time - timelineWindow.start) / timelineWindow.duration * 100;
		const percentToTime = (percent: number) => timelineWindow.start + percent / 100 * timelineWindow.duration;
		const speed = typeof motion.speed === "number" && Number.isFinite(motion.speed) && motion.speed > 0 ? motion.speed : 1;
		const renderTrackRow = (track: MotionTrack, trackIndex: number, destinationSummary?: string) => {
			const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
			const phaseMeta = this.getPhaseUiMeta(phase);
			const phaseStart = this.hiddenPreviewPhases[phase]?.start ?? 0;
			const startMs = phaseStart + resolveTrackStart(track, motion.labels) / speed;
			// La barra muestra la duración de un segmento (el escalonado no se suma al ancho).
			const durationMs = Math.max(0, track.duration || 0) / speed;
			const labelText = this.formatMotionTrackLabel(track);
			const isSelected = this.selectedMotionTrackIndex === trackIndex || this.selectedMotionTrackIndices.has(trackIndex);
			const ariaDesc = `Pista ${labelText}${destinationSummary ? ` (${destinationSummary})` : ""}, ${phaseMeta.label}, ${Math.round(startMs)} a ${Math.round(startMs + durationMs)} ms`;

			const row = document.createElement("div");
			row.className = "studio-v2-track-row";
			row.dataset.motionTrackIndex = String(trackIndex);
			row.style.cssText = `
				display: flex;
				min-height: 28px;
				border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
				background: ${isSelected ? StudioTokens.colors.surfaceActive : StudioTokens.colors.surface1};
			`;

			const leftBtn = document.createElement("button");
			leftBtn.type = "button";
			leftBtn.setAttribute("aria-label", ariaDesc);
			leftBtn.setAttribute("aria-pressed", String(isSelected));
			leftBtn.style.cssText = `
				width: 200px;
				flex: 0 0 200px;
				padding: 3px 8px 3px 16px;
				border: 0;
				border-right: 1px solid ${StudioTokens.colors.borderSubtle};
				border-left: 3px solid ${isSelected ? phaseMeta.color : "transparent"};
				outline: ${isSelected ? `1px solid ${phaseMeta.color}` : "none"};
				outline-offset: -1px;
				background: ${isSelected ? StudioTokens.colors.surfaceActive : "transparent"};
				color: ${StudioTokens.colors.textPrimary};
				cursor: pointer;
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 6px;
				text-align: left;
				overflow: hidden;
			`;

			const textCol = document.createElement("span");
			textCol.style.cssText = "min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; overflow: hidden;";

			const mainLbl = document.createElement("span");
			mainLbl.textContent = labelText;
			mainLbl.style.cssText = `font-size: 10px; font-weight: ${isSelected ? "700" : "500"}; color: ${StudioTokens.colors.textPrimary}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
			textCol.appendChild(mainLbl);

			if (destinationSummary) {
				const subLbl = document.createElement("span");
				subLbl.textContent = destinationSummary;
				subLbl.style.cssText = `font-size: 9px; color: ${StudioTokens.colors.textSecondary}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
				textCol.appendChild(subLbl);
			}

			const phaseChip = document.createElement("span");
			phaseChip.textContent = phaseMeta.label;
			phaseChip.style.cssText = `
				flex-shrink: 0;
				font-size: 9px;
				font-weight: 700;
				color: ${phaseMeta.color};
				background: ${phaseMeta.bg};
				border: 1px solid ${phaseMeta.color};
				border-radius: 3px;
				padding: 1px 4px;
				line-height: 1.2;
			`;

			leftBtn.append(textCol, phaseChip);
			leftBtn.onclick = (event) => {
				if (event.shiftKey) {
					if (this.selectedMotionTrackIndices.has(trackIndex)) this.selectedMotionTrackIndices.delete(trackIndex); else this.selectedMotionTrackIndices.add(trackIndex);
					this.selectedMotionTrackIndex = trackIndex; this.updateTimelineDock();
				} else { this.selectedMotionTrackIndices = new Set([trackIndex]); this.selectMotionTrack(trackIndex); }
			};

			const lane = document.createElement("div");
			lane.style.cssText = "flex: 1; position: relative; background: rgba(0, 0, 0, 0.22); min-height: 28px;";

			const leftPct = Math.max(0, Math.min(100, timeToPercent(startMs)));
			const rightPct = Math.max(0, Math.min(100, timeToPercent(startMs + durationMs)));
			const widthPct = Math.max(0, rightPct - leftPct);

			const barBtn = document.createElement("button");
			barBtn.type = "button";
			barBtn.className = "studio-v2-track-bar";
			barBtn.setAttribute("aria-label", ariaDesc);
			barBtn.setAttribute("aria-pressed", String(isSelected));
			barBtn.title = `${labelText} · ${phaseMeta.label} (${Math.round(startMs)}–${Math.round(startMs + durationMs)} ms)`;
			barBtn.style.cssText = `
				position: absolute;
				left: ${leftPct}%;
				width: ${widthPct}%;
				top: 5px;
				height: 18px;
				padding: 0 5px;
				border-radius: 4px;
				background: ${phaseMeta.color};
				color: #090b0e;
				border: ${isSelected ? "2px solid #ffffff" : "1px solid rgba(9, 11, 14, 0.45)"};
				box-shadow: ${isSelected ? "0 0 0 1px rgba(255,255,255,0.6), 0 0 10px rgba(0,210,255,0.35)" : "none"};
				cursor: pointer;
				font-size: 9px;
				font-weight: 700;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
				text-align: left;
			`;
			barBtn.textContent = labelText;
			barBtn.onclick = (event) => {
				if (event.shiftKey) {
					if (this.selectedMotionTrackIndices.has(trackIndex)) this.selectedMotionTrackIndices.delete(trackIndex); else this.selectedMotionTrackIndices.add(trackIndex);
					this.selectedMotionTrackIndex = trackIndex; this.updateTimelineDock();
				} else { this.selectedMotionTrackIndices = new Set([trackIndex]); this.selectMotionTrack(trackIndex); }
			};

			lane.appendChild(barBtn);
			for (const [property, values] of Object.entries(track.properties ?? {})) {
				if (!Array.isArray(values)) continue;
				const times = motionKeyframeTimes(track, property);
				if (!times) continue;
				for (const [index, offset] of times.entries()) {
				const frameMs = startMs + offset / speed;
				const framePct = timeToPercent(frameMs);
				const marker = document.createElement("button");
				marker.type = "button";
				marker.className = "studio-v2-keyframe-marker";
				marker.dataset.trackIndex = String(trackIndex); marker.dataset.property = property; marker.dataset.keyframeIndex = String(index);
				marker.setAttribute("aria-label", `Fotograma ${property} ${Math.round(offset)} ms de pista`);
				marker.title = `${property} · pista ${Math.round(offset)} ms · composición ${Math.round(frameMs)} ms`;
				const selected = this.selectedV2Keyframes.has(`${trackIndex}:${property}:${index}`)
					|| (this.selectedV2Keyframes.size === 0 && this.selectedV2Keyframe?.trackIndex === trackIndex && this.selectedV2Keyframe.property === property && this.selectedV2KeyframeIndices.has(index));
				marker.setAttribute("aria-pressed", String(selected));
				marker.style.cssText = `position:absolute;left:${Math.max(0, Math.min(100, framePct))}%;top:10px;width:9px;height:9px;padding:0;transform:translate(-50%,-50%) rotate(45deg);border:${selected ? "2px solid #fff" : "1px solid #fff"};background:${selected ? "#fff" : phaseMeta.color};z-index:2;cursor:pointer;display:${framePct < 0 || framePct > 100 ? "none" : "block"};`;
				marker.onclick = (event) => { if (index === 0 || index === times.length - 1) this.selectV2Keyframe(trackIndex, property, index, event.shiftKey); };
				if (index > 0 && index < times.length - 1) {
					marker.style.cursor = "ew-resize";
					marker.onpointerdown = (down) => {
						if (down.button !== 0) return;
						const startX = down.clientX;
						const laneRect = lane.getBoundingClientRect();
						const listeners = new AbortController();
						const move = (event: PointerEvent) => {
							const frame = Math.max(0, Math.min(totalDuration, percentToTime((event.clientX - laneRect.left) / laneRect.width * 100)));
							if (marker.isConnected) marker.style.left = `${timeToPercent(frame)}%`;
						};
						const finish = (event: PointerEvent) => {
							listeners.abort();
							if (Math.abs(event.clientX - startX) < 3) { this.selectV2Keyframe(trackIndex, property, index, event.shiftKey); return; }
							const frame = Math.max(0, Math.min(totalDuration, percentToTime((event.clientX - laneRect.left) / laneRect.width * 100)));
							const nextOffset = Math.round((frame - startMs) * speed);
							const groupedFrames = this.selectedV2Keyframes.has(`${trackIndex}:${property}:${index}`)
								? [...this.selectedV2Keyframes.values()].filter(frame => { const frameTrack = motion.timeline[frame.trackIndex]; const frameTimes = frameTrack && motionKeyframeTimes(frameTrack, frame.property); return Boolean(frameTimes && frame.index > 0 && frame.index < frameTimes.length - 1); })
								: this.selectedV2Keyframe?.trackIndex === trackIndex && this.selectedV2Keyframe.property === property && this.selectedV2KeyframeIndices.has(index)
									? [...this.selectedV2KeyframeIndices].filter(selectedIndex => selectedIndex > 0 && selectedIndex < times.length - 1).map(selectedIndex => ({ trackIndex, property, index: selectedIndex }))
									: [{ trackIndex, property, index }];
							const groups = [...new Set(groupedFrames.map(frame => `${frame.trackIndex}:${frame.property}`))].map(groupKey => {
								const [groupTrack, ...propertyParts] = groupKey.split(":"); const groupProperty = propertyParts.join(":");
								return { trackIndex: Number(groupTrack), property: groupProperty, indices: groupedFrames.filter(frame => frame.trackIndex === Number(groupTrack) && frame.property === groupProperty).map(frame => frame.index) };
							});
							const delta = nextOffset - offset;
							const preview = shiftMotionKeyframesAcrossTracks(structuredClone(motion), groups, delta);
							this.selectedMotionTrackIndex = trackIndex;
							this.selectedV2Keyframe = { trackIndex, property, index };
							this.selectedV2KeyframeIndices = new Set(groupedFrames.filter(frame => frame.property === property).map(frame => frame.index));
							this.selectedV2Keyframes = new Map(groupedFrames.map(frame => [`${frame.trackIndex}:${frame.property}:${frame.index}`, frame]));
							const snappedOffset = this.timelineSnapEnabled && !event.altKey ? Math.round(nextOffset / 10) * 10 : nextOffset;
							const snappedDelta = snappedOffset - offset;
							const snappedPreview = shiftMotionKeyframesAcrossTracks(structuredClone(motion), groups, snappedDelta);
							if (!preview.error && !snappedPreview.error && snappedDelta !== 0) this.applyMotionEdit((c) => { shiftMotionKeyframesAcrossTracks(c, groups, snappedDelta); }, null, { rerenderInspector: true });
							this.applyTimelineFrame(preview.error || snappedPreview.error ? frameMs : startMs + snappedOffset / speed);
							this.updatePropertiesPanel();
							this.updateTimelineDock();
						};
						window.addEventListener("pointermove", move, { signal: listeners.signal });
						window.addEventListener("pointerup", finish, { signal: listeners.signal });
						window.addEventListener("pointercancel", () => listeners.abort(), { signal: listeners.signal });
						down.preventDefault();
					};
				}
				lane.appendChild(marker);
				}
			}
			if (isSelected) {
				const addKey = document.createElement("button");
				addKey.type = "button";
				addKey.textContent = "+";
				addKey.setAttribute("aria-label", "Añadir fotograma en cursor desde timeline");
				addKey.title = "Añadir un fotograma de la propiedad seleccionada en el cursor";
				addKey.style.cssText = `position:absolute;right:3px;top:3px;z-index:3;background:${StudioTokens.colors.surface3};border:1px solid ${phaseMeta.color};border-radius:3px;color:${phaseMeta.color};cursor:pointer;`;
				addKey.onclick = () => {
					const property = this.selectedV2Keyframe?.trackIndex === trackIndex ? this.selectedV2Keyframe.property
						: Object.keys(track.properties).find(key => motionKeyframeTimes(track, key));
					if (!property) { this.showStatusMessage("Esta pista no tiene una propiedad con fotogramas editables."); return; }
					const offset = this.motionTrackCursorOffset(track, motion);
					const preview = insertMotionKeyframe(structuredClone(track), property, offset);
					if (preview.error) { this.showStatusMessage(preview.error); return; }
					if (this.applyMotionEdit((c) => { insertMotionKeyframe(c.timeline[trackIndex]!, property, offset); }, null, { rerenderInspector: true })) {
						this.selectedV2Keyframe = { trackIndex, property, index: preview.index };
						this.selectedV2KeyframeIndices = new Set([preview.index]);
						this.updateTimelineDock();
					}
				};
				lane.appendChild(addKey);
			}
			row.append(leftBtn, lane);
			trackContainer.appendChild(row);
		};

		// Camera tracks use the same timeline and keyframe editor as layer tracks.
		motion.timeline.forEach((track, index) => {
			if (track.target === MOTION_CAMERA_TARGET && motion.spatialScene?.camera) renderTrackRow(track, index, "Cámara creativa");
			if (track.target === MOTION_LIGHTING_TARGET && motion.layers.some(layer => layer.spatial)) renderTrackRow(track, index, "Iluminación de escena");
		});

		// 1. Multi-layer tracks ("Varias capas")
		const multiTracks: Array<{ track: MotionTrack; index: number }> = [];
		motion.timeline.forEach((track, index) => {
			if ((Array.isArray(track.targets) && track.targets.length > 0) || Boolean(track.group)) {
				multiTracks.push({ track, index });
			}
		});
		if (multiTracks.length > 0) {
			const groupHeader = document.createElement("div");
			groupHeader.style.cssText = `
				display: flex;
				height: 24px;
				border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
				background: ${StudioTokens.colors.surface2};
			`;
			const headerLeft = document.createElement("div");
			headerLeft.style.cssText = `
				width: 200px;
				flex: 0 0 200px;
				padding: 0 8px;
				display: flex;
				align-items: center;
				border-right: 1px solid ${StudioTokens.colors.borderSubtle};
				font-size: 10px;
				font-weight: 700;
				color: ${StudioTokens.colors.accent};
				letter-spacing: 0.3px;
			`;
			headerLeft.textContent = "Varias capas";
			const headerRight = document.createElement("div");
			headerRight.style.cssText = "flex: 1; background: rgba(0, 0, 0, 0.14);";
			groupHeader.append(headerLeft, headerRight);
			trackContainer.appendChild(groupHeader);

			for (const entry of multiTracks) {
				renderTrackRow(entry.track, entry.index, this.formatMultiLayerTargetSummary(entry.track));
			}
		}

		// 2. Per-layer rows in this.screen.elements order
		const validLayerIds = new Set((motion.layers || []).map((l) => l.id));
		const elems = this.screen.elements || [];
		const studioGroupFrameIds = this.getStudioGroupFrameIds(elems);
		elems.forEach((elem) => {
			if (elem.type === "container" && studioGroupFrameIds.has(elem.id)) return;
			const isLayerSelected = this.selectedElementIds.has(elem.id);
			const layerRow = document.createElement("div");
			layerRow.className = "studio-v2-layer-row";
			layerRow.dataset.layerId = elem.id;
			layerRow.style.cssText = `
				display: flex;
				height: 28px;
				border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
				background: ${isLayerSelected ? StudioTokens.colors.surface3 : StudioTokens.colors.surface2};
			`;

			const layerLeft = document.createElement("div");
			layerLeft.style.cssText = `
				width: 200px;
				flex: 0 0 200px;
				padding: 0 6px 0 8px;
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 4px;
				border-right: 1px solid ${StudioTokens.colors.borderSubtle};
				overflow: hidden;
			`;

			const nameBtn = document.createElement("button");
			nameBtn.type = "button";
			nameBtn.textContent = elem.name || elem.id;
			nameBtn.title = elem.name || elem.id;
			nameBtn.style.cssText = `
				flex: 1;
				min-width: 0;
				background: transparent;
				border: 0;
				padding: 0;
				text-align: left;
				font-size: ${StudioTokens.typography.sizeSm};
				font-weight: 600;
				color: ${StudioTokens.colors.textPrimary};
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
				cursor: pointer;
			`;
			nameBtn.onclick = () => this.selectElement(elem.id);

			const addBtn = document.createElement("button");
			addBtn.type = "button";
			addBtn.textContent = "+ Animación";
			addBtn.setAttribute("aria-label", `Añadir animación a ${elem.name || elem.id}`);
			addBtn.disabled = !validLayerIds.has(elem.id);
			addBtn.style.cssText = `
				flex-shrink: 0;
				background: ${StudioTokens.colors.surface3};
				border: 1px solid ${StudioTokens.colors.accentBorder};
				color: ${StudioTokens.colors.accent};
				font-size: 9px;
				font-weight: 600;
				padding: 2px 5px;
				border-radius: 3px;
				cursor: pointer;
			`;
			addBtn.onclick = (e) => {
				e.stopPropagation();
				this.openAddAnimationMenu(addBtn, elem.id);
			};

			layerLeft.append(nameBtn, addBtn);

			const layerLane = document.createElement("div");
			layerLane.style.cssText = "flex: 1; background: rgba(0, 0, 0, 0.14);";

			layerRow.append(layerLeft, layerLane);
			trackContainer.appendChild(layerRow);

			// Child rows: tracks whose single target is this layer
			motion.timeline.forEach((track, trackIndex) => {
				if (track.target === elem.id && !track.targets && !track.group) {
					renderTrackRow(track, trackIndex);
				}
			});
		});
	}

	private motionTrackCursorOffset(track: MotionTrack, motion: MotionComposition): number {
		const phase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		const speed = motion.speed && motion.speed > 0 ? motion.speed : 1;
		return Math.round((this.timelineCurrentTime - (this.hiddenPreviewPhases[phase]?.start ?? 0)) * speed - resolveTrackStart(track, motion.labels));
	}

	private closeAddAnimationMenu(options: { restoreFocus?: boolean } = {}): void {
		if (this.addAnimationPreviewTimer !== null) {
			clearTimeout(this.addAnimationPreviewTimer);
			this.addAnimationPreviewTimer = null;
		}
		const restorePreview = this.addAnimationMenuRestorePreview;
		this.addAnimationMenuRestorePreview = null;
		if (restorePreview) {
			restorePreview();
		}
		if (this.addAnimationMenuOutsideHandler && typeof document !== "undefined") {
			document.removeEventListener("mousedown", this.addAnimationMenuOutsideHandler);
			this.addAnimationMenuOutsideHandler = null;
		}
		if (this.addAnimationMenuKeyHandler && typeof window !== "undefined") {
			window.removeEventListener("keydown", this.addAnimationMenuKeyHandler, true);
			this.addAnimationMenuKeyHandler = null;
		}
		if (this.addAnimationMenuEl) {
			this.addAnimationMenuEl.remove();
			this.addAnimationMenuEl = null;
		}
		const anchorToRestore = this.addAnimationMenuAnchorEl;
		this.addAnimationMenuAnchorEl = null;
		if (options.restoreFocus && anchorToRestore && anchorToRestore.isConnected) {
			anchorToRestore.focus();
		}
	}

	private openAddAnimationMenu(
		anchorEl: HTMLElement,
		layerId: string,
		menuOptions: { initialPhase?: MotionTrackPhase; initialAt?: MotionTrack["at"] } = {},
	): void {
		this.closeAddAnimationMenu();
		const motion = this.getV2Motion();
		if (!motion || typeof document === "undefined") return;
		const layer = motion.layers.find((l) => l.id === layerId);
		if (!layer) return;

		const isTextLayer = DeathScreenEditor.INSPECTOR_TEXT_LAYER_TYPES.has(layer.type);
		const isVectorLayer = layer.type === "vector";
		const initialAt: MotionTrack["at"] = menuOptions.initialAt !== undefined ? structuredClone(menuOptions.initialAt) : 0;
		const wasInAnimationView = this.isCanvasAnimationView;
		const isReducedMotion = typeof window !== "undefined"
			&& typeof window.matchMedia === "function"
			&& window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		this.addAnimationMenuAnchorEl = anchorEl;
		this.addAnimationPreviewActive = false;

		let activePreviewKey: string | null = null;
		const restorePreviewState = () => {
			activePreviewKey = null;
			if (this.addAnimationPreviewTimer !== null) {
				clearTimeout(this.addAnimationPreviewTimer);
				this.addAnimationPreviewTimer = null;
			}
			if (!this.addAnimationPreviewActive) return;
			this.addAnimationPreviewActive = false;
			if (wasInAnimationView) {
				const current = this.getV2Motion();
				if (current) {
					this.enterCanvasAnimationView(current);
				} else {
					this.exitCanvasAnimationView();
				}
			} else {
				this.exitCanvasAnimationView();
			}
		};
		this.addAnimationMenuRestorePreview = restorePreviewState;

		const menu = document.createElement("div");
		menu.className = "studio-add-animation-menu";
		menu.setAttribute("role", "dialog");
		menu.setAttribute("aria-label", "Biblioteca de efectos");
		menu.tabIndex = -1;
		menu.style.cssText = `
			position: fixed;
			width: 360px;
			max-width: calc(100vw - 16px);
			max-height: 460px;
			overflow-y: auto;
			background: ${StudioTokens.colors.surface1};
			border: 1px solid ${StudioTokens.colors.borderStrong};
			border-radius: ${StudioTokens.radii.md};
			box-shadow: ${StudioTokens.shadows.dropdown};
			padding: 10px;
			z-index: 1000010;
			display: flex;
			flex-direction: column;
			gap: 8px;
			font-family: ${StudioTokens.typography.fontFamily};
			box-sizing: border-box;
		`;

		const hintEl = document.createElement("div");
		hintEl.textContent = isReducedMotion
			? "Vista previa animada desactivada por reducción de movimiento. Clic para aplicarlo."
			: "Pasa el ratón para verlo en tu capa. Clic para aplicarlo.";
		hintEl.style.cssText = `
			font-size: 11px;
			line-height: 1.35;
			color: ${StudioTokens.colors.textSecondary};
		`;
		menu.appendChild(hintEl);

		const errBox = document.createElement("div");
		errBox.setAttribute("role", "alert");
		errBox.style.cssText = `display:none;color:${StudioTokens.colors.danger};font-size:10px;line-height:1.35;padding:5px 7px;background:${StudioTokens.colors.dangerBg};border-radius:4px;`;

		const commitNewTrack = (build: (comp: MotionComposition) => void) => {
			let createdIndex = -1;
			const ok = this.applyMotionEdit((comp) => {
				build(comp);
				createdIndex = comp.timeline.length - 1;
			}, errBox);
			if (ok && createdIndex >= 0) {
				this.closeAddAnimationMenu();
				this.selectMotionTrack(createdIndex);
			}
		};

		type CompatibleEffectEntry = {
			id: string;
			spec: (typeof MOTION_EFFECTS)[string];
			segmentOnly: boolean;
			shapeOnly: boolean;
			isMorph: boolean;
			targetBadge: "Letras" | "Capa" | "Figuras";
		};

		const compatibleEffects: CompatibleEffectEntry[] = [];
		for (const [id, spec] of Object.entries(MOTION_EFFECTS)) {
			const compatible = spec.on.includes("layer")
				|| (isTextLayer && spec.on.includes("segment"))
				|| (isVectorLayer && spec.on.includes("shape"));
			if (!compatible) continue;
			const segmentOnly = !spec.on.includes("layer") && spec.on.includes("segment");
			const shapeOnly = !spec.on.includes("layer") && spec.on.includes("shape");
			const isMorph = id === "morph" || (shapeOnly && Object.prototype.hasOwnProperty.call(spec.options || {}, "to"));
			const targetBadge: "Letras" | "Capa" | "Figuras" = segmentOnly ? "Letras" : shapeOnly ? "Figuras" : "Capa";
			compatibleEffects.push({ id, spec, segmentOnly, shapeOnly, isMorph, targetBadge });
		}

		const buildEffectMutation = (
			entry: CompatibleEffectEntry,
			chosenPhase: MotionTrackPhase,
		): { ok: true; mutate: (comp: MotionComposition) => void } | { ok: false; reason: string } => {
			let morphSourceId: string | null = null;
			let morphTargetId: string | null = null;
			if (entry.isMorph) {
				const morphableKinds = new Set(["path", "polygon", "polyline"]);
				const morphableShapes = (layer.shapes || []).filter((s) => morphableKinds.has(s.kind));
				if (morphableShapes.length < 2) {
					return { ok: false, reason: "Transformar necesita dos figuras de tipo trazado, polígono o estrella" };
				}
				const preferredSource = morphableShapes.find((s) => s.id === this.selectedVectorShapeId) ?? morphableShapes[0]!;
				const targetShape = morphableShapes.find((s) => s.id !== preferredSource.id)!;
				morphSourceId = preferredSource.id;
				morphTargetId = targetShape.id;
			}

			const trackPhase: MotionTrackPhase = entry.spec.phases.includes(chosenPhase)
				? chosenPhase
				: entry.spec.phases[0]!;

			return {
				ok: true,
				mutate: (comp: MotionComposition) => {
					const options: Record<string, unknown> = {};
					if (entry.isMorph && morphTargetId) {
						options.to = morphTargetId;
					}
					const track = {
						target: layerId,
						phase: trackPhase,
						at: structuredClone(initialAt),
						duration: 600,
						effect: entry.id,
						options,
						...(entry.segmentOnly ? { segments: "chars" as const } : {}),
						...(entry.shapeOnly ? { shapes: entry.isMorph && morphSourceId ? [morphSourceId] : "*" as const } : {}),
					} as unknown as MotionTrack;
					if (entry.segmentOnly) {
						this.ensureLayerSplitForSegments(comp, [layerId], "chars");
					}
					comp.timeline.push(track);
				},
			};
		};

		const phases: ReadonlyArray<{ id: MotionTrackPhase; label: string }> = [
			{ id: "enter", label: "Entrada" },
			{ id: "ambient", label: "En pantalla" },
			{ id: "exit", label: "Salida" },
		];

		const firstPhaseWithEffects = phases.find((p) =>
			compatibleEffects.some((entry) => entry.spec.phases.includes(p.id)),
		)?.id ?? "enter";
		let activePhase: MotionTrackPhase = menuOptions.initialPhase && phases.some((p) => p.id === menuOptions.initialPhase)
			? menuOptions.initialPhase
			: firstPhaseWithEffects;

		const tabBar = document.createElement("div");
		tabBar.setAttribute("role", "tablist");
		tabBar.setAttribute("aria-label", "Momento del efecto");
		tabBar.style.cssText = "display: flex; gap: 5px;";

		const tabButtons = new Map<MotionTrackPhase, HTMLButtonElement>();
		const cardsGrid = document.createElement("div");
		cardsGrid.style.cssText = "display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;";

		let currentCards: HTMLButtonElement[] = [];

		const schedulePreview = (cardKey: string, mutate: (comp: MotionComposition) => void, cardEl: HTMLButtonElement) => {
			if (isReducedMotion) return;
			activePreviewKey = cardKey;
			if (this.addAnimationPreviewTimer !== null) {
				clearTimeout(this.addAnimationPreviewTimer);
			}
			this.addAnimationPreviewTimer = setTimeout(() => {
				this.addAnimationPreviewTimer = null;
				if (this.addAnimationMenuEl !== menu || activePreviewKey !== cardKey) return;
				const currentMotion = this.getV2Motion();
				if (!currentMotion) return;
				const candidate = structuredClone(currentMotion);
				mutate(candidate);
				const checked = validateMotionJson(candidate, { context: this.motionContext });
				if (!checked.composition) {
					cardEl.title = checked.errors[0] || "Este efecto no es válido en esta capa.";
					cardEl.style.opacity = "0.48";
					cardEl.setAttribute("aria-disabled", "true");
					return;
				}
				this.addAnimationPreviewActive = true;
				this.enterCanvasAnimationView(checked.composition);
			}, 120);
		};

		const cancelPreview = (cardKey: string) => {
			if (activePreviewKey !== cardKey) return;
			restorePreviewState();
		};

		const renderPhaseCards = () => {
			restorePreviewState();
			errBox.textContent = "";
			errBox.style.display = "none";
			cardsGrid.replaceChildren();
			currentCards = [];

			for (const [phaseId, btn] of tabButtons.entries()) {
				const selected = phaseId === activePhase;
				btn.setAttribute("aria-selected", String(selected));
				btn.tabIndex = selected ? 0 : -1;
				btn.style.background = selected ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface2;
				btn.style.borderColor = selected ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal;
				btn.style.color = selected ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
				btn.style.fontWeight = selected ? "700" : "500";
			}

			const phaseEntries = compatibleEffects.filter((entry) => entry.spec.phases.includes(activePhase));
			if (phaseEntries.length === 0) {
				const empty = document.createElement("div");
				empty.textContent = "No hay efectos compatibles en esta fase.";
				empty.style.cssText = `grid-column: 1 / -1; font-size: 11px; color: ${StudioTokens.colors.textMuted}; padding: 10px 4px; text-align: center;`;
				cardsGrid.appendChild(empty);
				return;
			}

			const baseMotion = this.getV2Motion();

			phaseEntries.forEach((entry, cardIdx) => {
				const built = buildEffectMutation(entry, activePhase);
				let invalidReason: string | null = built.ok === false ? built.reason : null;
				if (built.ok && baseMotion) {
					const candidate = structuredClone(baseMotion);
					built.mutate(candidate);
					const checked = validateMotionJson(candidate, { context: this.motionContext });
					if (!checked.composition) {
						invalidReason = checked.errors[0] || "Este efecto no cumple el contrato de Viper Motion.";
					}
				}

				const card = document.createElement("button");
				card.type = "button";
				card.className = "studio-effect-card";
				card.dataset.effectId = entry.id;
				const cardKey = `${activePhase}:${entry.id}`;
				const isInvalid = invalidReason !== null;
				if (invalidReason !== null) {
					card.title = invalidReason;
					card.setAttribute("aria-disabled", "true");
				}
				card.style.cssText = `
					text-align: left;
					background: ${StudioTokens.colors.surface2};
					border: 1px solid ${StudioTokens.colors.borderNormal};
					border-radius: ${StudioTokens.radii.sm};
					padding: 7px 8px;
					display: flex;
					flex-direction: column;
					gap: 4px;
					cursor: ${isInvalid ? "not-allowed" : "pointer"};
					opacity: ${isInvalid ? "0.48" : "1"};
					min-width: 0;
					transition: border-color 120ms ease, background 120ms ease;
				`;

				const topRow = document.createElement("span");
				topRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 4px; width: 100%;";

				const nameEl = document.createElement("span");
				nameEl.textContent = entry.spec.label;
				nameEl.style.cssText = `font-size: 11px; font-weight: 700; color: ${StudioTokens.colors.textPrimary}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;

				const badgeEl = document.createElement("span");
				badgeEl.textContent = entry.targetBadge;
				badgeEl.style.cssText = `
					flex-shrink: 0;
					font-size: 9px;
					font-weight: 600;
					padding: 1px 5px;
					border-radius: 999px;
					background: ${StudioTokens.colors.surface3};
					color: ${StudioTokens.colors.textSecondary};
				`;

				topRow.append(nameEl, badgeEl);

				const descEl = document.createElement("span");
				descEl.textContent = entry.spec.description;
				descEl.style.cssText = `
					font-size: 10px;
					line-height: 1.35;
					color: ${StudioTokens.colors.textSecondary};
					display: -webkit-box;
					-webkit-line-clamp: 2;
					-webkit-box-orient: vertical;
					overflow: hidden;
				`;

				card.append(topRow, descEl);

				const setHighlight = (active: boolean) => {
					if (isInvalid) return;
					card.style.background = active ? StudioTokens.colors.surface3 : StudioTokens.colors.surface2;
					card.style.borderColor = active ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal;
				};

				card.addEventListener("mouseenter", () => {
					setHighlight(true);
					if (!isInvalid && built.ok) {
						schedulePreview(cardKey, built.mutate, card);
					}
				});
				card.addEventListener("mouseleave", () => {
					setHighlight(false);
					cancelPreview(cardKey);
				});
				card.addEventListener("focus", () => {
					setHighlight(true);
					if (!isInvalid && built.ok) {
						schedulePreview(cardKey, built.mutate, card);
					}
				});
				card.addEventListener("blur", () => {
					setHighlight(false);
					cancelPreview(cardKey);
				});
				card.addEventListener("keydown", (ev: KeyboardEvent) => {
					let nextIdx = -1;
					if (ev.key === "ArrowRight") nextIdx = (cardIdx + 1) % currentCards.length;
					else if (ev.key === "ArrowLeft") nextIdx = (cardIdx - 1 + currentCards.length) % currentCards.length;
					else if (ev.key === "ArrowDown") nextIdx = cardIdx + 2 < currentCards.length ? cardIdx + 2 : cardIdx % 2;
					else if (ev.key === "ArrowUp") nextIdx = cardIdx - 2 >= 0 ? cardIdx - 2 : cardIdx;
					else if (ev.key === "Home") nextIdx = 0;
					else if (ev.key === "End") nextIdx = currentCards.length - 1;
					if (nextIdx >= 0 && currentCards[nextIdx]) {
						ev.preventDefault();
						currentCards[nextIdx]!.focus();
					}
				});
				card.onclick = () => {
					if (isInvalid || !built.ok) {
						errBox.textContent = invalidReason || "Este efecto no se puede aplicar en esta capa.";
						errBox.style.display = "block";
						return;
					}
					commitNewTrack(built.mutate);
				};

				currentCards.push(card);
				cardsGrid.appendChild(card);
			});
		};

		phases.forEach((p, idx) => {
			const tabBtn = document.createElement("button");
			tabBtn.type = "button";
			tabBtn.setAttribute("role", "tab");
			tabBtn.textContent = p.label;
			tabBtn.style.cssText = `
				flex: 1;
				padding: 5px 8px;
				font-size: 11px;
				border-radius: ${StudioTokens.radii.sm};
				border: 1px solid ${StudioTokens.colors.borderNormal};
				background: ${StudioTokens.colors.surface2};
				color: ${StudioTokens.colors.textSecondary};
				cursor: pointer;
			`;
			tabBtn.onclick = () => {
				if (activePhase === p.id) return;
				activePhase = p.id;
				renderPhaseCards();
			};
			tabBtn.addEventListener("keydown", (ev: KeyboardEvent) => {
				if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
					ev.preventDefault();
					const nextIdx = (idx + (ev.key === "ArrowRight" ? 1 : -1) + phases.length) % phases.length;
					const nextPhase = phases[nextIdx]!.id;
					activePhase = nextPhase;
					renderPhaseCards();
					tabButtons.get(nextPhase)?.focus();
				} else if (ev.key === "ArrowDown" && currentCards[0]) {
					ev.preventDefault();
					currentCards[0].focus();
				}
			});
			tabButtons.set(p.id, tabBtn);
			tabBar.appendChild(tabBtn);
		});

		menu.append(tabBar, cardsGrid);
		renderPhaseCards();

		// Group 2: Properties
		const propsTitle = document.createElement("div");
		propsTitle.textContent = "Propiedades";
		propsTitle.style.cssText = `font-size: 10px; font-weight: 700; color: ${StudioTokens.colors.accent}; padding: 4px 2px 0; letter-spacing: 0.4px; border-top: 1px solid ${StudioTokens.colors.borderSubtle};`;
		menu.appendChild(propsTitle);

		const propsRow = document.createElement("div");
		propsRow.style.cssText = "display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px;";
		const propPresets: Array<{ label: string; properties: MotionTrack["properties"] }> = [
			{ label: "Aparecer", properties: { opacity: [0, 1] } },
			{ label: "Deslizar", properties: { translateY: [40, 0], opacity: [0, 1] } },
			{ label: "Escalar", properties: { scale: [0.6, 1] } },
			{ label: "Girar", properties: { rotate: [-10, 0] } },
			{ label: "Voltear 3D", properties: { rotateY: [90, 0], opacity: [0, 1] } },
		];
		for (const preset of propPresets) {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = preset.label;
			btn.style.cssText = `
				width: 100%;
				text-align: left;
				background: transparent;
				border: 1px solid ${StudioTokens.colors.borderSubtle};
				border-radius: ${StudioTokens.radii.sm};
				padding: 5px 8px;
				font-size: 11px;
				color: ${StudioTokens.colors.textPrimary};
				cursor: pointer;
			`;
			const propKey = `prop:${preset.label}`;
			const mutatePreset = (comp: MotionComposition) => {
				comp.timeline.push({
					target: layerId,
					phase: "enter",
					at: structuredClone(initialAt),
					duration: 600,
					properties: structuredClone(preset.properties),
					ease: "outCubic",
				});
			};
			btn.addEventListener("mouseenter", () => {
				btn.style.background = StudioTokens.colors.surface3;
				schedulePreview(propKey, mutatePreset, btn);
			});
			btn.addEventListener("mouseleave", () => {
				btn.style.background = "transparent";
				cancelPreview(propKey);
			});
			btn.addEventListener("focus", () => {
				btn.style.background = StudioTokens.colors.surface3;
				schedulePreview(propKey, mutatePreset, btn);
			});
			btn.addEventListener("blur", () => {
				btn.style.background = "transparent";
				cancelPreview(propKey);
			});
			btn.onclick = () => {
				commitNewTrack(mutatePreset);
			};
			propsRow.appendChild(btn);
		}
		menu.appendChild(propsRow);

		menu.appendChild(errBox);
		document.body.appendChild(menu);
		this.addAnimationMenuEl = menu;

		const anchorRect = anchorEl.getBoundingClientRect();
		const menuRect = menu.getBoundingClientRect();
		const left = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, anchorRect.left));
		const spaceBelow = window.innerHeight - anchorRect.bottom - 8;
		const top = spaceBelow >= menuRect.height
			? anchorRect.bottom + 4
			: Math.max(8, anchorRect.top - menuRect.height - 4);
		menu.style.left = `${left}px`;
		menu.style.top = `${top}px`;

		tabButtons.get(activePhase)?.focus();

		this.addAnimationMenuOutsideHandler = (ev: MouseEvent) => {
			if (this.addAnimationMenuEl && !this.addAnimationMenuEl.contains(ev.target as Node) && ev.target !== anchorEl) {
				this.closeAddAnimationMenu();
			}
		};
		this.addAnimationMenuKeyHandler = (ev: KeyboardEvent) => {
			if (ev.key === "Escape") {
				ev.preventDefault();
				ev.stopPropagation();
				this.closeAddAnimationMenu({ restoreFocus: true });
			}
		};
		document.addEventListener("mousedown", this.addAnimationMenuOutsideHandler);
		window.addEventListener("keydown", this.addAnimationMenuKeyHandler, true);
	}

	private closeRepeatLayerPopover(options: { restoreFocus?: boolean } = {}): void {
		if (this.repeatLayerPopoverOutsideHandler && typeof document !== "undefined") {
			document.removeEventListener("mousedown", this.repeatLayerPopoverOutsideHandler);
			this.repeatLayerPopoverOutsideHandler = null;
		}
		if (this.repeatLayerPopoverKeyHandler && typeof window !== "undefined") {
			window.removeEventListener("keydown", this.repeatLayerPopoverKeyHandler, true);
			this.repeatLayerPopoverKeyHandler = null;
		}
		if (this.repeatLayerPopoverEl) {
			this.repeatLayerPopoverEl.remove();
			this.repeatLayerPopoverEl = null;
		}
		const anchorToRestore = this.repeatLayerPopoverAnchorEl;
		this.repeatLayerPopoverAnchorEl = null;
		if (options.restoreFocus && anchorToRestore && anchorToRestore.isConnected) {
			anchorToRestore.focus();
		}
	}

	private createChainAnimationTrack(
		groupId: string,
		useAutoGrid: boolean,
		errorTarget?: HTMLElement | null,
	): boolean {
		const stagger: MotionStagger = useAutoGrid
			? { each: 70, from: "center", grid: "auto" }
			: { each: 70, from: "center" };
		let createdIndex = -1;
		const ok = this.applyMotionEdit((comp) => {
			comp.timeline.push({
				group: groupId,
				phase: "enter",
				at: 0,
				duration: 500,
				properties: {
					opacity: [0, 1],
					scale: [0.4, 1],
				},
				ease: "outCubic",
				stagger,
			});
			createdIndex = comp.timeline.length - 1;
		}, errorTarget);
		if (ok && createdIndex >= 0) {
			this.selectMotionTrack(createdIndex);
		}
		return ok;
	}

	private openRepeatLayerPopover(anchorEl: HTMLElement, elemId: string): void {
		this.closeRepeatLayerPopover();
		const motion = this.getV2Motion();
		if (!motion || typeof document === "undefined") return;
		const srcElem = this.screen.elements?.find((e) => e.id === elemId);
		const srcLayer = motion.layers.find((l) => l.id === elemId);
		if (!srcElem || !srcLayer) return;

		this.repeatLayerPopoverAnchorEl = anchorEl;
		const maxTotal = Math.min(24, 1 + Math.max(0, MOTION_LIMITS.layers - motion.layers.length));
		const defaultCopies = Math.min(8, Math.max(2, maxTotal));

		const popover = document.createElement("div");
		popover.className = "studio-repeat-layer-popover";
		popover.setAttribute("role", "dialog");
		popover.setAttribute("aria-label", "Repetir capa");
		popover.tabIndex = -1;
		popover.style.cssText = `
			position: fixed;
			width: 260px;
			max-width: calc(100vw - 16px);
			max-height: calc(100vh - 16px);
			overflow-y: auto;
			overscroll-behavior: contain;
			background: ${StudioTokens.colors.surface1};
			border: 1px solid ${StudioTokens.colors.borderStrong};
			border-radius: ${StudioTokens.radii.md};
			box-shadow: ${StudioTokens.shadows.dropdown};
			padding: 10px;
			z-index: 1000015;
			display: flex;
			flex-direction: column;
			gap: 8px;
			font-family: ${StudioTokens.typography.fontFamily};
			color: ${StudioTokens.colors.textPrimary};
			box-sizing: border-box;
		`;

		const inputStyle = `
			width: 100%;
			box-sizing: border-box;
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			outline: none;
		`;

		const makeField = (labelText: string, control: HTMLElement): { wrap: HTMLElement; labelEl: HTMLElement } => {
			const wrap = document.createElement("div");
			wrap.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
			const labelEl = document.createElement("span");
			labelEl.textContent = labelText;
			labelEl.style.cssText = `font-size: 10px; font-weight: 600; color: ${StudioTokens.colors.textSecondary};`;
			wrap.append(labelEl, control);
			return { wrap, labelEl };
		};

		const title = document.createElement("strong");
		title.textContent = "Repetir capa";
		title.style.cssText = `font-size: 12px; color: ${StudioTokens.colors.accent};`;
		popover.appendChild(title);

		const layoutSel = document.createElement("select");
		layoutSel.setAttribute("aria-label", "Disposición");
		layoutSel.style.cssText = inputStyle;
		for (const [val, label] of [
			["circle", "Círculo (copias editables)"],
			["radial-generator", "Geometry Lab · radial enlazado"],
			["ellipse", "Elipse (proporción de pantalla)"],
			["grid", "Rejilla"],
			["line", "Línea"],
		] as const) {
			const opt = document.createElement("option");
			opt.value = val;
			opt.textContent = label;
			layoutSel.appendChild(opt);
		}
		popover.appendChild(makeField("Disposición", layoutSel).wrap);

		const copiesInput = document.createElement("input");
		copiesInput.type = "number";
		copiesInput.min = "2";
		copiesInput.max = "64";
		copiesInput.step = "1";
		copiesInput.value = String(srcLayer.geometry?.count ?? defaultCopies);
		copiesInput.setAttribute("aria-label", "Copias");
		copiesInput.style.cssText = inputStyle;
		popover.appendChild(makeField(`Copias (máx. ${Math.max(2, maxTotal)})`, copiesInput).wrap);

		const spacingInput = document.createElement("input");
		spacingInput.type = "number";
		spacingInput.min = "0";
		spacingInput.max = "5000";
		spacingInput.step = "1";
		spacingInput.value = String(srcLayer.geometry?.radius ?? 25);
		spacingInput.setAttribute("aria-label", "Radio (%)");
		spacingInput.style.cssText = inputStyle;
		const spacingField = makeField("Radio (%)", spacingInput);
		popover.appendChild(spacingField.wrap);

		const startAngleInput = document.createElement("input");
		startAngleInput.type = "number"; startAngleInput.min = "-360"; startAngleInput.max = "360"; startAngleInput.value = String(srcLayer.geometry?.startAngle ?? -90); startAngleInput.setAttribute("aria-label", "Ángulo inicial"); startAngleInput.style.cssText = inputStyle;
		const spanInput = document.createElement("input");
		spanInput.type = "number"; spanInput.min = "0.1"; spanInput.max = "360"; spanInput.value = String(srcLayer.geometry?.angleSpan ?? 360); spanInput.setAttribute("aria-label", "Extensión angular"); spanInput.style.cssText = inputStyle;
		const scaleEndInput = document.createElement("input");
		scaleEndInput.type = "number"; scaleEndInput.min = "0.01"; scaleEndInput.max = "5"; scaleEndInput.step = "0.05"; scaleEndInput.value = String(srcLayer.geometry?.scaleEnd ?? 1); scaleEndInput.setAttribute("aria-label", "Escala progresiva final"); scaleEndInput.style.cssText = inputStyle;
		const scaleStartInput = document.createElement("input");
		scaleStartInput.type = "number"; scaleStartInput.min = "0.01"; scaleStartInput.max = "5"; scaleStartInput.step = "0.05"; scaleStartInput.value = String(srcLayer.geometry?.scaleStart ?? 1); scaleStartInput.setAttribute("aria-label", "Escala inicial"); scaleStartInput.style.cssText = inputStyle;
		const rotationEndInput = document.createElement("input");
		rotationEndInput.type = "number"; rotationEndInput.min = "-720"; rotationEndInput.max = "720"; rotationEndInput.value = String(srcLayer.geometry?.rotationEnd ?? 0); rotationEndInput.setAttribute("aria-label", "Rotación progresiva final"); rotationEndInput.style.cssText = inputStyle;
		const phaseInput = document.createElement("input");
		phaseInput.type = "number"; phaseInput.min = "0"; phaseInput.max = "360"; phaseInput.value = String(srcLayer.geometry?.phase ?? 0); phaseInput.setAttribute("aria-label", "Desfase colectivo (°)"); phaseInput.style.cssText = inputStyle;
		const radialFields = document.createElement("div"); radialFields.style.cssText = "display:none;flex-direction:column;gap:6px";
		for (const [label, input] of [["Ángulo inicial (°)", startAngleInput], ["Extensión (°)", spanInput], ["Escala inicial", scaleStartInput], ["Escala progresiva final", scaleEndInput], ["Rotación progresiva (°)", rotationEndInput], ["Desfase colectivo (°)", phaseInput]] as const) radialFields.appendChild(makeField(label, input).wrap);
		popover.appendChild(radialFields);
		const orientSelect = document.createElement("select");
		orientSelect.setAttribute("aria-label", "Orientación de instancias");
		orientSelect.style.cssText = inputStyle;
		for (const [value, label] of [["fixed", "Fija"], ["radial", "Radial"], ["tangent", "Tangencial"]] as const) {
			const option = document.createElement("option"); option.value = value; option.textContent = label; orientSelect.appendChild(option);
		}
		orientSelect.value = srcLayer.geometry?.orientation ?? "fixed";
		const orientWrap = makeField("Orientación", orientSelect).wrap;
		popover.appendChild(orientWrap);

		layoutSel.onchange = () => {
			const radial = layoutSel.value === "radial-generator";
			const isCircle = layoutSel.value === "circle" || layoutSel.value === "ellipse" || radial;
			spacingField.labelEl.textContent = radial ? "Radio (unidades SVG)" : isCircle ? "Radio (%)" : "Espaciado (%)";
			spacingInput.setAttribute("aria-label", radial ? "Radio (unidades SVG)" : isCircle ? "Radio (%)" : "Espaciado (%)");
			spacingInput.max = radial ? "5000" : "50";
			spacingInput.value = radial ? String(srcLayer.geometry?.radius ?? 25) : isCircle ? "25" : "8";
			orientWrap.style.display = isCircle ? "flex" : "none";
			radialFields.style.display = radial ? "flex" : "none";
			copiesInput.max = radial ? "64" : String(Math.max(2, maxTotal));
			createBtn.textContent = radial ? (srcLayer.geometry ? "Actualizar estructura" : "Crear estructura") : "Crear";
			popover.style.height = radial ? "min(650px, calc(100vh - 16px))" : "auto";
			positionPopover();
			chainBtn.style.display = "none";
		};

		const errBox = document.createElement("div");
		errBox.setAttribute("role", "alert");
		errBox.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 10px; line-height: 1.35; padding: 4px 6px; background: ${StudioTokens.colors.dangerBg}; border-radius: 4px;`;
		popover.appendChild(errBox);

		const statusBox = document.createElement("div");
		statusBox.style.cssText = `display: none; color: ${StudioTokens.colors.success}; font-size: 10px; line-height: 1.35;`;
		popover.appendChild(statusBox);

		const actionsRow = document.createElement("div");
		actionsRow.style.cssText = "display: flex; gap: 6px; justify-content: flex-end; margin-top: 2px;";

		const createBtn = document.createElement("button");
		createBtn.type = "button";
		createBtn.textContent = "Crear";
		createBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: 0;
			border-radius: ${StudioTokens.radii.sm};
			padding: 5px 12px;
			font-size: 11px;
			font-weight: 700;
			cursor: pointer;
		`;

		const chainBtn = document.createElement("button");
		chainBtn.type = "button";
		chainBtn.textContent = "Animar en cadena";
		chainBtn.style.cssText = `
			display: none;
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: 0;
			border-radius: ${StudioTokens.radii.sm};
			padding: 5px 10px;
			font-size: 11px;
			font-weight: 700;
			cursor: pointer;
		`;

		let createdGroupId: string | null = null;
		let createdWasGrid = false;

		if (maxTotal < 2 && srcLayer.type !== "vector") {
			createBtn.disabled = true;
			createBtn.style.opacity = "0.45";
			createBtn.style.cursor = "not-allowed";
			errBox.textContent = `Se alcanzó el límite de ${MOTION_LIMITS.layers} capas.`;
			errBox.style.display = "block";
		}

		const round2 = (n: number) => Math.round(n * 100) / 100;
		const clampCoord = (n: number) => Math.max(0, Math.min(100, round2(n)));

		createBtn.onclick = () => {
			errBox.textContent = "";
			errBox.style.display = "none";
			const currentMotion = this.getV2Motion();
			const liveSrc = this.screen.elements?.find((e) => e.id === elemId);
			if (!currentMotion || !liveSrc) {
				errBox.textContent = "La capa seleccionada ya no existe.";
				errBox.style.display = "block";
				return;
			}
			const layout = layoutSel.value as "circle" | "ellipse" | "grid" | "line" | "radial-generator";
			const rawCopies = Math.round(Number(copiesInput.value));
			if (layout === "radial-generator") {
				const target = currentMotion.layers.find((layer) => layer.id === elemId);
				if (!target || target.type !== "vector") { errBox.textContent = "Geometry Lab requiere una capa vectorial con figuras base."; errBox.style.display = "block"; return; }
				const radius = Number(spacingInput.value), startAngle = Number(startAngleInput.value), angleSpan = Number(spanInput.value), scaleStart = Number(scaleStartInput.value), scaleEnd = Number(scaleEndInput.value), rotationEnd = Number(rotationEndInput.value), phase = Number(phaseInput.value);
				if (!Number.isInteger(rawCopies) || rawCopies < 2 || rawCopies > 64 || !Number.isFinite(radius) || radius < 0 || radius > 5000 || !Number.isFinite(startAngle) || startAngle < -360 || startAngle > 360 || !Number.isFinite(angleSpan) || angleSpan < 0.1 || angleSpan > 360 || !Number.isFinite(scaleStart) || scaleStart < 0.01 || scaleStart > 5 || !Number.isFinite(scaleEnd) || scaleEnd < 0.01 || scaleEnd > 5 || !Number.isFinite(rotationEnd) || rotationEnd < -720 || rotationEnd > 720 || !Number.isFinite(phase) || phase < 0 || phase > 360) { errBox.textContent = "Revisa cantidad, radio, ángulos, escala, rotación y desfase dentro de sus rangos."; errBox.style.display = "block"; return; }
				if (!Array.isArray(target.shapes) || target.shapes.length === 0) { errBox.textContent = "Añade al menos una figura vectorial base."; errBox.style.display = "block"; return; }
				const nextGeometry = { kind: "radial" as const, count: rawCopies, radius, startAngle, angleSpan, orientation: orientSelect.value as "fixed" | "radial" | "tangent", scaleStart, scaleEnd, rotationStart: 0, rotationEnd, phase };
				const baseGeometry = target.geometry;
				if (baseGeometry && this.autoKeyEnabled && this.timelineCurrentTime > 0) {
					const values: Array<[string, MotionValue, MotionValue]> = [];
					if (radius !== baseGeometry.radius) values.push(["radialRadius", baseGeometry.radius, radius]);
					const basePhase = baseGeometry.phase ?? 0;
					if (phase !== basePhase) values.push(["radialPhase", basePhase, phase]);
					if (values.length) {
						const basePreservingGeometry = { ...nextGeometry, radius: baseGeometry.radius, phase: basePhase };
						if (!this.applyV2AutoKeySpatialValues(elemId, values, this.timelineCurrentTime, basePreservingGeometry)) {
							errBox.textContent = "No se pudo crear el fotograma radial. Revisa la pista y el tiempo seleccionado."; errBox.style.display = "block"; return;
						}
						statusBox.textContent = "Radio y desfase animados con Auto-Key; los demás parámetros se guardaron como base."; statusBox.style.display = "block"; createBtn.textContent = "Actualizar estructura"; return;
					}
				}
				this.recordHistory();
				target.geometry = nextGeometry;
				this.hasUnsavedChanges = true; this.onSync(); this.scheduleHiddenMotionPreviewRebuild(); this.updateAll();
				statusBox.textContent = `Estructura radial enlazada: ${rawCopies} instancias de ${target.shapes.length} figura(s) base.`; statusBox.style.display = "block"; createBtn.textContent = "Actualizar estructura";
				return;
			}
			const availableMax = Math.min(24, 1 + Math.max(0, MOTION_LIMITS.layers - currentMotion.layers.length));
			if (!Number.isFinite(rawCopies) || rawCopies < 2 || rawCopies > 24) {
				errBox.textContent = "Indica entre 2 y 24 copias.";
				errBox.style.display = "block";
				return;
			}
			if (rawCopies > availableMax) {
				errBox.textContent = `Solo caben ${availableMax} capas en total (máx. ${MOTION_LIMITS.layers}).`;
				errBox.style.display = "block";
				return;
			}
			const rawDist = Number(spacingInput.value);
			const distance = Number.isFinite(rawDist) ? Math.max(0, Math.min(50, rawDist)) : (layout === "circle" || layout === "ellipse" ? 25 : 8);
			const orientToCenter = (layout === "circle" || layout === "ellipse") && orientSelect.value === "radial";

			const sanitizedBase = elemId.toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/^-+|-+$/g, "") || "capa";
			const groupId = `rep-${sanitizedBase}`.slice(0, 64);

			const cx = liveSrc.x;
			const cy = liveSrc.y;
			const cols = Math.max(1, Math.ceil(Math.sqrt(rawCopies)));
			const placements: Array<{ x: number; y: number; rotation?: number }> = [];
			for (let i = 0; i < rawCopies; i++) {
				if (layout === "circle" || layout === "ellipse") {
					// x/y are % of a 16:9 screen: a true circle needs a taller radius in % of height.
					// «Elipse» keeps the old behaviour (same % on both axes) for existing designs.
					const angle = (2 * Math.PI * i) / rawCopies - Math.PI / 2;
					const yRadius = layout === "circle" ? distance * (16 / 9) : distance;
					const x = clampCoord(cx + distance * Math.cos(angle));
					const y = clampCoord(cy + yRadius * Math.sin(angle));
					const rotation = orientToCenter
						? Math.round((Math.atan2((cy - y) * 9, (cx - x) * 16) * 180) / Math.PI)
						: undefined;
					placements.push({ x, y, rotation });
				} else if (layout === "grid") {
					const col = i % cols;
					const row = Math.floor(i / cols);
					placements.push({
						x: clampCoord(cx + col * distance),
						y: clampCoord(cy + row * distance),
					});
				} else {
					placements.push({
						x: clampCoord(cx + i * distance),
						y: clampCoord(cy),
					});
				}
			}

			const usedIds = new Set<string>([
				...(this.screen.elements || []).map((e) => e.id),
				...currentMotion.layers.map((l) => l.id),
			]);
			const stamp = Date.now();
			const cloneIds: string[] = [];
			for (let i = 1; i < rawCopies; i++) {
				let candidateId = `elem_${stamp}_${i}`;
				let bump = 1;
				while (usedIds.has(candidateId)) {
					candidateId = `elem_${stamp}_${i}_${bump++}`;
				}
				usedIds.add(candidateId);
				cloneIds.push(candidateId);
			}

			// Validate candidate v2 composition before recording history or mutating
			const candidate = structuredClone(currentMotion);
			const candSrcLayer = candidate.layers.find((l) => l.id === elemId);
			if (!candSrcLayer) {
				errBox.textContent = "La capa no está en la composición Viper Motion.";
				errBox.style.display = "block";
				return;
			}
			const firstPos = placements[0]!;
			candSrcLayer.x = firstPos.x;
			candSrcLayer.y = firstPos.y;
			candSrcLayer.group = groupId;
			if (firstPos.rotation !== undefined) {
				if (!candSrcLayer.style) candSrcLayer.style = {};
				candSrcLayer.style.rotation = firstPos.rotation;
			}
			for (let i = 1; i < rawCopies; i++) {
				const pos = placements[i]!;
				const clonedLayer = structuredClone(candSrcLayer);
				clonedLayer.id = cloneIds[i - 1]!;
				clonedLayer.x = pos.x;
				clonedLayer.y = pos.y;
				clonedLayer.group = groupId;
				if (pos.rotation !== undefined) {
					if (!clonedLayer.style) clonedLayer.style = {};
					clonedLayer.style.rotation = pos.rotation;
				}
				candidate.layers.push(clonedLayer);
			}

			const checked = validateMotionJson(candidate, { context: this.motionContext });
			if (!checked.composition) {
				errBox.textContent = checked.errors[0] || "La repetición no cumple el contrato de Viper Motion.";
				errBox.style.display = "block";
				return;
			}

			// Single history step for the entire repetition
			this.recordHistory();

			liveSrc.x = firstPos.x;
			liveSrc.y = firstPos.y;
			liveSrc.groupId = groupId;
			if (firstPos.rotation !== undefined) {
				if (!liveSrc.style) liveSrc.style = {};
				liveSrc.style.rotation = firstPos.rotation;
			}
			const liveSrcLayer = currentMotion.layers.find((l) => l.id === elemId);
			if (liveSrcLayer) {
				liveSrcLayer.x = firstPos.x;
				liveSrcLayer.y = firstPos.y;
				liveSrcLayer.group = groupId;
				if (firstPos.rotation !== undefined) {
					if (!liveSrcLayer.style) liveSrcLayer.style = {};
					liveSrcLayer.style.rotation = firstPos.rotation;
				}
			}

			for (let i = 1; i < rawCopies; i++) {
				const pos = placements[i]!;
				const cloneId = cloneIds[i - 1]!;
				const cloneElem = this.duplicateElement(elemId, { id: cloneId, skipHistory: true, skipSync: true });
				if (!cloneElem) continue;
				cloneElem.name = `${liveSrc.name} (${i + 1})`;
				cloneElem.x = pos.x;
				cloneElem.y = pos.y;
				cloneElem.groupId = groupId;
				if (pos.rotation !== undefined) {
					if (!cloneElem.style) cloneElem.style = {};
					cloneElem.style.rotation = pos.rotation;
				}
				const cloneLayer = currentMotion.layers.find((l) => l.id === cloneId);
				if (cloneLayer) {
					cloneLayer.x = pos.x;
					cloneLayer.y = pos.y;
					cloneLayer.group = groupId;
					if (pos.rotation !== undefined) {
						if (!cloneLayer.style) cloneLayer.style = {};
						cloneLayer.style.rotation = pos.rotation;
					}
				}
			}

			this.selectedElementIds.clear();
			this.selectedElementIds.add(elemId);
			this.hasUnsavedChanges = true;
			this.onSync();
			this.scheduleHiddenMotionPreviewRebuild();
			this.updateAll();

			createdGroupId = groupId;
			createdWasGrid = layout === "grid";
			statusBox.textContent = `Creadas ${rawCopies} capas en el grupo ${groupId}.`;
			statusBox.style.display = "block";
			createBtn.style.display = "none";
			chainBtn.style.display = "inline-flex";
			chainBtn.focus();
		};

		chainBtn.onclick = () => {
			if (!createdGroupId) return;
			const ok = this.createChainAnimationTrack(createdGroupId, createdWasGrid, errBox);
			if (ok) {
				this.closeRepeatLayerPopover();
			}
		};

		actionsRow.append(createBtn, chainBtn);
		popover.appendChild(actionsRow);
		document.body.appendChild(popover);
		this.repeatLayerPopoverEl = popover;

		function positionPopover(): void {
			const anchorRect = anchorEl.getBoundingClientRect();
			const popRect = popover.getBoundingClientRect();
			const left = Math.max(8, Math.min(window.innerWidth - popRect.width - 8, anchorRect.left));
			const spaceAbove = anchorRect.top - 8;
			const preferredTop = spaceAbove >= popRect.height ? anchorRect.top - popRect.height - 6 : anchorRect.bottom + 6;
			const top = Math.max(8, Math.min(window.innerHeight - popRect.height - 8, preferredTop));
			popover.style.left = `${left}px`;
			popover.style.top = `${top}px`;
		}
		positionPopover();

		layoutSel.focus();

		this.repeatLayerPopoverOutsideHandler = (ev: MouseEvent) => {
			if (this.repeatLayerPopoverEl && !this.repeatLayerPopoverEl.contains(ev.target as Node) && ev.target !== anchorEl) {
				this.closeRepeatLayerPopover();
			}
		};
		this.repeatLayerPopoverKeyHandler = (ev: KeyboardEvent) => {
			if (ev.key === "Escape") {
				ev.preventDefault();
				ev.stopPropagation();
				this.closeRepeatLayerPopover({ restoreFocus: true });
			}
		};
		document.addEventListener("mousedown", this.repeatLayerPopoverOutsideHandler);
		window.addEventListener("keydown", this.repeatLayerPopoverKeyHandler, true);
	}

	private buildV2LayersFromCurrentElements(): MotionLayer[] {
		const supportedStyle = new Set([
			"fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform",
			"letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth",
			"borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation",
			"scaleX", "scaleY", "gradient", "filter", "clipPath",
			"fontStyle", "perspective", "mixBlendMode", "zIndex",
		]);
		const validActions = new Set(["respawn", "spectate", "restart", "lobby"]);
		const allElements = this.screen.elements || [];
		const studioGroupFrameIds = this.getStudioGroupFrameIds(allElements);
		return allElements
			.filter((element) => !(element.type === "container" && studioGroupFrameIds.has(element.id)))
			.map((element) => {
				const style: Record<string, string | number> = {};
				for (const [key, rawValue] of Object.entries(element.style || {})) {
					if (!supportedStyle.has(key)) continue;
					if (typeof rawValue !== "string" && typeof rawValue !== "number") continue;
					if (key === "fontFamily" && typeof rawValue === "string") {
						style[key] = Object.prototype.hasOwnProperty.call(MOTION_FONTS, rawValue) || /^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(rawValue)
							? rawValue
							: closestMotionFont(rawValue);
					} else {
						style[key] = rawValue;
					}
				}
				const layer: MotionLayer = {
					id: element.id,
					type: element.type,
					content: element.content,
					x: element.x,
					y: element.y,
					width: element.width,
					height: element.height,
					style,
				};
				if (element.action && validActions.has(element.action)) {
					layer.action = element.action;
				}
				if (element.groupId) {
					layer.group = this.normalizeStudioGroupId(element.groupId);
				}
				return layer;
			});
	}

	private translateClassicAnimationProperties(type: string): NonNullable<MotionTrack["properties"]> {
		switch (type) {
			case "fade":
				return { opacity: [0, 1] };
			case "fade_out":
				return { opacity: [1, 0] };
			case "slide_up":
				return { translateY: [40, 0], opacity: [0, 1] };
			case "slide_down":
				return { translateY: [-40, 0], opacity: [0, 1] };
			case "slide_left":
				return { translateX: [40, 0], opacity: [0, 1] };
			case "slide_right":
				return { translateX: [-40, 0], opacity: [0, 1] };
			case "scale":
			case "scale_up":
			case "scale_down":
			case "zoom":
			case "zoom_in":
			case "pop":
				return { scale: [0.6, 1], opacity: [0, 1] };
			case "rotate_in":
				return { rotate: [-12, 0], opacity: [0, 1] };
			case "blur_in":
			default:
				return { opacity: [0, 1] };
		}
	}

	private buildClassicEnterTracks(layers: MotionLayer[]): MotionTrack[] {
		const layerIds = new Set(layers.map((layer) => layer.id));
		const defaultDuration = typeof this.screen.animations?.duration === "number" && Number.isFinite(this.screen.animations.duration)
			? this.screen.animations.duration
			: 400;
		const tracks: MotionTrack[] = [];
		for (const elem of this.screen.elements || []) {
			if (!layerIds.has(elem.id)) continue;
			const animType = elem.animation?.type;
			if (!animType || animType === "none") continue;
			const rawDelay = typeof elem.animation?.delay === "number" && Number.isFinite(elem.animation.delay)
				? elem.animation.delay
				: 0;
			const rawDuration = typeof elem.animation?.duration === "number" && Number.isFinite(elem.animation.duration)
				? elem.animation.duration
				: defaultDuration;
			tracks.push({
				target: elem.id,
				phase: "enter",
				at: Math.max(0, Math.round(rawDelay)),
				duration: Math.max(50, Math.round(rawDuration)),
				properties: this.translateClassicAnimationProperties(animType),
				ease: "outCubic",
			});
		}
		return tracks;
	}

	private activateViperMotion(): { ok: boolean; error?: string } {
		if (this.getV2Motion()) {
			return { ok: true };
		}
		const current = this.screen.motion as MotionComposition | undefined;
		if (current) {
			const upgraded = upgradeMotionComposition(current, { context: this.motionContext });
			if (!upgraded.composition) {
				return { ok: false, error: upgraded.errors[0] || "No se pudo convertir la composición a Viper Motion v2." };
			}
			const checked = validateMotionJson(upgraded.composition, { context: this.motionContext });
			if (!checked.composition) {
				return { ok: false, error: checked.errors[0] || "La composición convertida no es válida." };
			}
			this.recordHistory();
			this.screen.motion = upgraded.composition;
			this.selectedMotionTrackIndex = null;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.scheduleHiddenMotionPreviewRebuild(true);
			this.updateAll();
			return { ok: true };
		}

		const layers = this.buildV2LayersFromCurrentElements();
		const timeline = this.buildClassicEnterTracks(layers);
		const maxTrackEnd = timeline.reduce((max, track) => Math.max(max, (typeof track.at === "number" ? track.at : 0) + track.duration), 0);
		const candidate: MotionComposition = {
			schemaVersion: 2,
			name: "Mi composición",
			compatibleTypes: [this.motionContext],
			durationMs: Math.max(6000, maxTrackEnd),
			layers,
			timeline,
		};
		const checked = validateMotionJson(candidate, { context: this.motionContext });
		if (!checked.composition) {
			return { ok: false, error: checked.errors[0] || "No se pudo crear una composición Viper Motion válida con las capas actuales." };
		}
		this.recordHistory();
		this.screen.motion = candidate;
		this.selectedMotionTrackIndex = null;
		this.hasUnsavedChanges = true;
		this.onSync();
		this.scheduleHiddenMotionPreviewRebuild(true);
		this.updateAll();
		return { ok: true };
	}

	private createV2UpgradeCard(): HTMLElement {
		const card = document.createElement("div");
		card.className = "studio-v2-upgrade-card";
		card.style.cssText = `
			display: flex;
			flex-direction: column;
			gap: 8px;
			padding: 10px 11px;
			background: ${StudioTokens.colors.accentMuted};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			border-radius: ${StudioTokens.radii.md};
			font-size: 11px;
			line-height: 1.45;
			color: ${StudioTokens.colors.textPrimary};
		`;

		const msg = document.createElement("p");
		msg.style.cssText = "margin: 0;";
		msg.textContent = DeathScreenEditor.VIPER_MOTION_UPGRADE_COPY;
		card.appendChild(msg);

		const errEl = document.createElement("div");
		errEl.setAttribute("role", "alert");
		errEl.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 10px;`;
		card.appendChild(errEl);

		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "studio-v2-upgrade-btn";
		btn.textContent = "Activar animaciones avanzadas";
		btn.style.cssText = `
			align-self: flex-start;
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: 0;
			padding: 6px 11px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 700;
			cursor: pointer;
		`;
		btn.onclick = () => {
			errEl.textContent = "";
			errEl.style.display = "none";
			const result = this.activateViperMotion();
			if (!result.ok) {
				errEl.textContent = result.error || "No se pudieron activar las animaciones avanzadas.";
				errEl.style.display = "block";
			}
		};
		card.appendChild(btn);
		return card;
	}

	private closeViperMotionConfirmDialog(restoreFocusEl?: HTMLElement | null): void {
		if (this.v2ConfirmDialogKeyHandler) {
			window.removeEventListener("keydown", this.v2ConfirmDialogKeyHandler, true);
			this.v2ConfirmDialogKeyHandler = null;
		}
		if (this.v2ConfirmDialogEl) {
			this.v2ConfirmDialogEl.remove();
			this.v2ConfirmDialogEl = null;
		}
		if (restoreFocusEl && restoreFocusEl.isConnected) {
			restoreFocusEl.focus();
		}
	}

	private openViperMotionConfirmDialog(actionLabel: string, onConfirmed: () => void): void {
		this.closeViperMotionConfirmDialog();
		const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

		const backdrop = document.createElement("div");
		backdrop.className = "studio-v2-confirm-backdrop";
		backdrop.style.cssText = `
			position: fixed;
			inset: 0;
			z-index: 1000020;
			background: rgba(4, 7, 12, 0.72);
			display: flex;
			align-items: center;
			justify-content: center;
			padding: 16px;
		`;

		const dialog = document.createElement("div");
		dialog.className = "studio-v2-confirm-dialog";
		dialog.setAttribute("role", "dialog");
		dialog.setAttribute("aria-modal", "true");
		dialog.setAttribute("aria-labelledby", "studio-v2-confirm-title");
		dialog.setAttribute("aria-describedby", "studio-v2-confirm-desc");
		dialog.style.cssText = `
			width: min(420px, 100%);
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			border-radius: ${StudioTokens.radii.md};
			padding: 16px;
			display: flex;
			flex-direction: column;
			gap: 10px;
			color: ${StudioTokens.colors.textPrimary};
			box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
		`;

		const title = document.createElement("h3");
		title.id = "studio-v2-confirm-title";
		title.textContent = "Activar animaciones avanzadas";
		title.style.cssText = `margin: 0; font-size: 14px; font-weight: 700; color: ${StudioTokens.colors.textPrimary};`;

		const desc = document.createElement("p");
		desc.id = "studio-v2-confirm-desc";
		desc.textContent = `${DeathScreenEditor.VIPER_MOTION_UPGRADE_COPY}. Se activarán para ${actionLabel}.`;
		desc.style.cssText = `margin: 0; font-size: 12px; line-height: 1.5; color: ${StudioTokens.colors.textSecondary};`;

		const errEl = document.createElement("div");
		errEl.setAttribute("role", "alert");
		errEl.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 11px;`;

		const actions = document.createElement("div");
		actions.style.cssText = "display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px;";

		const cancelBtn = document.createElement("button");
		cancelBtn.type = "button";
		cancelBtn.textContent = "Cancelar";
		cancelBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 6px 12px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 600;
			cursor: pointer;
		`;
		cancelBtn.onclick = () => this.closeViperMotionConfirmDialog(previouslyFocused);

		const confirmBtn = document.createElement("button");
		confirmBtn.type = "button";
		confirmBtn.textContent = "Activar y continuar";
		confirmBtn.style.cssText = `
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: 0;
			padding: 6px 12px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 700;
			cursor: pointer;
		`;
		confirmBtn.onclick = () => {
			errEl.textContent = "";
			errEl.style.display = "none";
			const result = this.activateViperMotion();
			if (!result.ok) {
				errEl.textContent = result.error || "No se pudieron activar las animaciones avanzadas.";
				errEl.style.display = "block";
				return;
			}
			this.closeViperMotionConfirmDialog();
			onConfirmed();
		};

		actions.append(cancelBtn, confirmBtn);
		dialog.append(title, desc, errEl, actions);
		backdrop.appendChild(dialog);

		backdrop.addEventListener("mousedown", (ev) => {
			if (ev.target === backdrop) {
				this.closeViperMotionConfirmDialog(previouslyFocused);
			}
		});

		const focusables = [cancelBtn, confirmBtn];
		this.v2ConfirmDialogKeyHandler = (ev: KeyboardEvent) => {
			if (ev.key === "Escape") {
				ev.preventDefault();
				ev.stopPropagation();
				this.closeViperMotionConfirmDialog(previouslyFocused);
				return;
			}
			if (ev.key === "Tab") {
				const currentIdx = focusables.indexOf(document.activeElement as HTMLButtonElement);
				ev.preventDefault();
				const nextIdx = ev.shiftKey
					? (currentIdx <= 0 ? focusables.length - 1 : currentIdx - 1)
					: (currentIdx < 0 || currentIdx >= focusables.length - 1 ? 0 : currentIdx + 1);
				focusables[nextIdx]?.focus();
			}
		};

		document.body.appendChild(backdrop);
		this.v2ConfirmDialogEl = backdrop;
		window.addEventListener("keydown", this.v2ConfirmDialogKeyHandler, true);
		confirmBtn.focus();
	}

	private createV2UpgradeBanner(): HTMLElement {
		const banner = document.createElement("div");
		banner.className = "studio-v2-upgrade-banner";
		banner.style.cssText = `
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 6px 12px;
			background: ${StudioTokens.colors.accentMuted};
			border-bottom: 1px solid ${StudioTokens.colors.accentBorder};
			font-size: 11px;
			color: ${StudioTokens.colors.textPrimary};
		`;

		const leftCol = document.createElement("div");
		leftCol.style.cssText = "display: flex; flex-direction: column; gap: 2px; min-width: 0;";

		const msg = document.createElement("span");
		msg.textContent = DeathScreenEditor.VIPER_MOTION_UPGRADE_COPY;
		leftCol.appendChild(msg);

		const errEl = document.createElement("div");
		errEl.setAttribute("role", "alert");
		errEl.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 10px;`;
		leftCol.appendChild(errEl);

		const upgradeBtn = document.createElement("button");
		upgradeBtn.type = "button";
		upgradeBtn.textContent = "Activar animaciones avanzadas";
		upgradeBtn.style.cssText = `
			flex-shrink: 0;
			background: ${StudioTokens.colors.accent};
			color: #090b0e;
			border: 0;
			padding: 4px 10px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			font-weight: 700;
			cursor: pointer;
		`;
		upgradeBtn.onclick = () => {
			errEl.textContent = "";
			errEl.style.display = "none";
			const result = this.activateViperMotion();
			if (!result.ok) {
				errEl.textContent = result.error || "No se pudieron activar las animaciones avanzadas.";
				errEl.style.display = "block";
			}
		};

		banner.append(leftCol, upgradeBtn);
		return banner;
	}

	private getDefaultPropertyValues(propKey: string): MotionValue[] {
		const defaults: Record<string, MotionValue[]> = {
			opacity: [0, 1],
			translateX: [40, 0],
			translateY: [40, 0],
			translateZ: [-40, 0],
			scale: [0.8, 1],
			scaleX: [0.8, 1],
			scaleY: [0.8, 1],
			rotate: [-10, 0],
			rotateX: [-15, 0],
			rotateY: [-15, 0],
			rotateZ: [-10, 0],
			skewX: [-10, 0],
			skewY: [-10, 0],
			color: ["#ffffff", "#00d2ff"],
			backgroundColor: ["#0f1217", "#00d2ff"],
			borderColor: ["#283141", "#00d2ff"],
			fill: ["#ffffff", "#00d2ff"],
			stroke: ["#ffffff", "#00d2ff"],
			letterSpacing: [0, 4],
			blur: [8, 0],
			brightness: [0.5, 1],
			clipPath: ["inset(0% 100% 0% 0%)", "inset(0% 0% 0% 0%)"],
			scramble: [1, 0],
			strokeWidth: [1, 4],
			strokeDashoffset: [100, 0],
			radialRadius: [0, 48],
			radialRotation: [0, 360],
			radialOrientation: [0, 360],
			radialScale: [0.5, 1],
			radialPhase: [0, 360],
			spatialX: [0, 3], spatialY: [0, 1], spatialZ: [0, -3],
			spatialRotationX: [0, 360], spatialRotationY: [0, 360], spatialRotationZ: [0, 360],
			spatialScale: [0.6, 1], spatialRadius: [1, 3], spatialInstanceRotation: [0, 360], spatialInstanceScale: [0.6, 1], spatialInstanceOffset: [0, 1],
			draw: ["0 0", "0 1"],
		};
		if (defaults[propKey]) return structuredClone(defaults[propKey]!);
		const spec = MOTION_PROPERTIES[propKey];
		if (spec?.kind === "color") return ["#ffffff", "#00d2ff"];
		if (spec?.kind === "number" || spec?.kind === "length") {
			return [spec.min ?? 0, spec.max !== undefined ? Math.min(1, spec.max) : 1];
		}
		return [0, 1];
	}

	private collectPreservedTrackItems(track: MotionTrack): string[] {
		const preserved: string[] = [];
		if (track.shapes !== undefined) preserved.push("shapes");
		if (Array.isArray(track.targets) && track.targets.length > 0) preserved.push("targets");
		if (track.group !== undefined) preserved.push("group");
		if (track.editable !== undefined) preserved.push("editable");
		if (track.properties && typeof track.properties === "object") {
			let hasSpread = false;
			for (const [key, val] of Object.entries(track.properties)) {
				if (!Array.isArray(val)) {
					preserved.push(key);
				} else if (val.some((item) => typeof item === "object" && item !== null)) {
					hasSpread = true;
				}
			}
			if (hasSpread) preserved.push("valores spread");
		}
		if (track.stagger && typeof track.stagger === "object") {
			const editableStaggerKeys = new Set(["each", "from", "reversed", "pattern", "axis"]);
			for (const key of Object.keys(track.stagger)) {
				if (key === "grid" && track.stagger.grid === "auto") continue;
				if (!editableStaggerKeys.has(key)) {
					preserved.push(`stagger.${key}`);
				}
			}
			if (typeof track.stagger.from === "number") {
				preserved.push("stagger.from (índice)");
			}
		}
		if (track.ease && typeof track.ease === "object") {
			if (track.ease.name === "spring" && "duration" in track.ease && track.ease.duration !== undefined) {
				preserved.push("ease.duration");
			} else if (track.ease.name !== "spring" && track.ease.name !== "cubicBezier" && track.ease.name !== "steps") {
				preserved.push(`ease (${track.ease.name})`);
			}
		}
		return preserved;
	}

	private renderMotionTrackInspector(motion: MotionComposition, trackIndex: number): HTMLElement {
		const track = motion.timeline[trackIndex]!;
		const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		const targetKind: "layer" | "segment" | "shape" | "camera" | "lighting" = track.target === MOTION_CAMERA_TARGET && motion.spatialScene?.camera ? "camera" : track.target === MOTION_LIGHTING_TARGET ? "lighting" : track.segments ? "segment" : track.shapes !== undefined ? "shape" : "layer";
		const groups = motionGroups(motion);
		const targetIds = trackLayerIds(track, groups);
		const targetLayers = targetIds
			.map((id) => motion.layers.find((l) => l.id === id))
			.filter((l): l is MotionLayer => Boolean(l));

		const section = document.createElement("section");
		section.className = "studio-v2-track-inspector";
		section.setAttribute("aria-label", "Animación");
		section.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.accentBorder};
			border-radius: ${StudioTokens.radii.md};
			padding: 10px;
			display: flex;
			flex-direction: column;
			gap: 9px;
		`;

		const inputStyle = `
			width: 100%;
			box-sizing: border-box;
			background: ${StudioTokens.colors.surface1};
			color: ${StudioTokens.colors.textPrimary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 11px;
			outline: none;
		`;

		const makeErr = (): HTMLElement => {
			const el = document.createElement("div");
			el.setAttribute("role", "alert");
			el.style.cssText = `display: none; color: ${StudioTokens.colors.danger}; font-size: 10px; line-height: 1.35; margin-top: 2px;`;
			return el;
		};

		const makeField = (labelText: string, control: HTMLElement, errEl?: HTMLElement): HTMLElement => {
			const wrap = document.createElement("div");
			wrap.style.cssText = "display: flex; flex-direction: column; gap: 3px;";
			const lbl = document.createElement("span");
			lbl.textContent = labelText;
			lbl.style.cssText = `font-size: 10px; font-weight: 600; color: ${StudioTokens.colors.textSecondary};`;
			wrap.append(lbl, control);
			if (errEl) wrap.appendChild(errEl);
			return wrap;
		};

		// Section Heading
		const headingRow = document.createElement("div");
		headingRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 6px;";
		const heading = document.createElement("strong");
		heading.textContent = "Animación";
		heading.style.cssText = `font-size: 12px; color: ${StudioTokens.colors.accent}; letter-spacing: 0.3px;`;
		const headingRight = document.createElement("div");
		headingRight.style.cssText = "display: flex; align-items: center; gap: 5px; min-width: 0;";
		const targetBadge = document.createElement("span");
		const targetElem = track.target ? this.screen.elements?.find((e) => e.id === track.target) : undefined;
		targetBadge.textContent = targetKind === "camera" ? "Cámara creativa" : targetKind === "lighting" ? "Iluminación de escena" : track.target ? (targetElem?.name || studioElementTypeLabel(targetElem?.type)) : this.formatMultiLayerTargetSummary(track);
		if (track.target) targetBadge.title = `Capa: ${track.target}`;
		targetBadge.style.cssText = `font-size: 9px; color: ${StudioTokens.colors.textSecondary}; background: ${StudioTokens.colors.surface1}; border: 1px solid ${StudioTokens.colors.borderSubtle}; padding: 1px 6px; border-radius: 3px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
		headingRight.appendChild(targetBadge);
		const codeLayerId = track.target || targetIds[0] || null;
		if (codeLayerId && targetKind !== "camera" && targetKind !== "lighting") {
			headingRight.appendChild(this.createCodeTriggerButton(codeLayerId, trackIndex, "track"));
		}
		headingRow.append(heading, headingRight);
		section.appendChild(headingRow);

		// 1. Nombre
		const nameErr = makeErr();
		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.maxLength = 60;
		nameInput.value = track.name || "";
		nameInput.placeholder = "Nombre opcional (máx. 60)";
		nameInput.setAttribute("aria-label", "Nombre");
		nameInput.style.cssText = inputStyle;
		nameInput.onchange = () => {
			const val = nameInput.value.trim();
			this.applyMotionEdit((c) => {
				const t = c.timeline[trackIndex]!;
				if (val) t.name = val;
				else delete t.name;
			}, nameErr);
		};
		section.appendChild(makeField("Nombre", nameInput, nameErr));

		// 2. Fase
		const phaseErr = makeErr();
		const phaseSel = document.createElement("select");
		phaseSel.setAttribute("aria-label", "Fase");
		phaseSel.style.cssText = inputStyle;
		for (const [val, text] of [["enter", "Entrada"], ["ambient", "Ambiente"], ["exit", "Salida"]] as const) {
			const opt = document.createElement("option");
			opt.value = val;
			opt.textContent = text;
			if (phase === val) opt.selected = true;
			phaseSel.appendChild(opt);
		}
		phaseSel.onchange = () => {
			const nextPhase = phaseSel.value as MotionTrackPhase;
			this.applyMotionEdit((c) => {
				const t = c.timeline[trackIndex]!;
				t.phase = nextPhase;
				if (nextPhase === "ambient") delete t.loop;
			}, phaseErr, { rerenderInspector: true });
		};
		section.appendChild(makeField("Fase", phaseSel, phaseErr));

		// 3. Empieza (tiempo o etiqueta + crear etiqueta aquí)
		const atErr = makeErr();
		const atWrap = document.createElement("div");
		atWrap.style.cssText = "display: flex; flex-direction: column; gap: 5px;";
		const labelEntries = Object.entries(motion.labels || {});
		const isLabelAt = typeof track.at === "object" && track.at !== null;

		const atModeSel = document.createElement("select");
		atModeSel.setAttribute("aria-label", "Tipo de inicio");
		atModeSel.style.cssText = inputStyle;
		for (const [val, text] of [["time", "Tiempo (ms)"], ["label", "Etiqueta"]] as const) {
			const opt = document.createElement("option");
			opt.value = val;
			opt.textContent = text;
			if ((isLabelAt ? "label" : "time") === val) opt.selected = true;
			atModeSel.appendChild(opt);
		}
		atWrap.appendChild(atModeSel);

		const atDetailBox = document.createElement("div");
		atDetailBox.style.cssText = "display: flex; gap: 6px; align-items: center;";

		const renderAtDetail = (mode: "time" | "label") => {
			atDetailBox.innerHTML = "";
			if (mode === "time") {
				const atNum = document.createElement("input");
				atNum.type = "number";
				atNum.min = "0";
				atNum.step = "50";
				atNum.setAttribute("aria-label", "Empieza (ms)");
				atNum.value = String(typeof track.at === "number" ? track.at : resolveTrackStart(track, motion.labels));
				atNum.style.cssText = inputStyle;
				atNum.onchange = () => {
					const val = Number(atNum.value);
					this.applyMotionEdit((c) => {
						c.timeline[trackIndex]!.at = val;
					}, atErr);
				};
				atDetailBox.appendChild(atNum);
			} else if (labelEntries.length === 0) {
				const hint = document.createElement("span");
				hint.textContent = "Sin etiquetas aún. Usa «Crear etiqueta aquí».";
				hint.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textMuted};`;
				atDetailBox.appendChild(hint);
			} else {
				const lblSel = document.createElement("select");
				lblSel.setAttribute("aria-label", "Etiqueta");
				lblSel.style.cssText = `${inputStyle} flex: 1;`;
				const currentLbl = isLabelAt ? (track.at as { label: string; offset?: number }).label : labelEntries[0]![0];
				for (const [lblName, lblMs] of labelEntries) {
					const opt = document.createElement("option");
					opt.value = lblName;
					opt.textContent = `${lblName} (${lblMs} ms)`;
					if (lblName === currentLbl) opt.selected = true;
					lblSel.appendChild(opt);
				}
				const offNum = document.createElement("input");
				offNum.type = "number";
				offNum.step = "50";
				offNum.title = "Desplazamiento en ms";
				offNum.setAttribute("aria-label", "Desplazamiento (ms)");
				offNum.value = String(isLabelAt ? ((track.at as { label: string; offset?: number }).offset ?? 0) : 0);
				offNum.style.cssText = `${inputStyle} width: 78px; flex-shrink: 0;`;

				const commitLabelAt = () => {
					const labelName = lblSel.value;
					const offset = Number(offNum.value);
					this.applyMotionEdit((c) => {
						c.timeline[trackIndex]!.at = offset ? { label: labelName, offset } : { label: labelName };
					}, atErr);
				};
				lblSel.onchange = commitLabelAt;
				offNum.onchange = commitLabelAt;
				atDetailBox.append(lblSel, offNum);
			}
		};
		renderAtDetail(isLabelAt ? "label" : "time");
		atModeSel.onchange = () => {
			if (atModeSel.value === "time") {
				const resolved = resolveTrackStart(track, motion.labels);
				this.applyMotionEdit((c) => {
					c.timeline[trackIndex]!.at = resolved;
				}, atErr, { rerenderInspector: true });
			} else if (labelEntries.length > 0) {
				const firstLabel = labelEntries[0]![0];
				this.applyMotionEdit((c) => {
					c.timeline[trackIndex]!.at = { label: firstLabel, offset: 0 };
				}, atErr, { rerenderInspector: true });
			} else {
				renderAtDetail("label");
			}
		};
		atWrap.appendChild(atDetailBox);

		// "Crear etiqueta aquí" inline form
		const createLabelBtn = document.createElement("button");
		createLabelBtn.type = "button";
		createLabelBtn.textContent = "Crear etiqueta aquí";
		createLabelBtn.style.cssText = `
			align-self: flex-start;
			background: ${StudioTokens.colors.surface3};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			color: ${StudioTokens.colors.accent};
			font-size: 10px;
			font-weight: 600;
			padding: 3px 7px;
			border-radius: ${StudioTokens.radii.sm};
			cursor: pointer;
		`;
		const labelCreatorBox = document.createElement("div");
		labelCreatorBox.style.cssText = "display: none; gap: 4px; align-items: center;";
		const newLabelInput = document.createElement("input");
		newLabelInput.type = "text";
		newLabelInput.placeholder = "ej. golpe_1";
		newLabelInput.setAttribute("aria-label", "Nombre de la nueva etiqueta");
		newLabelInput.style.cssText = `${inputStyle} flex: 1;`;
		const saveLabelBtn = document.createElement("button");
		saveLabelBtn.type = "button";
		saveLabelBtn.textContent = "Guardar";
		saveLabelBtn.style.cssText = `background:${StudioTokens.colors.accent};color:#090b0e;border:0;padding:4px 7px;border-radius:3px;font-size:10px;font-weight:700;cursor:pointer;`;
		const cancelLabelBtn = document.createElement("button");
		cancelLabelBtn.type = "button";
		cancelLabelBtn.textContent = "Cancelar";
		cancelLabelBtn.style.cssText = `background:${StudioTokens.colors.surface3};color:${StudioTokens.colors.textSecondary};border:1px solid ${StudioTokens.colors.borderNormal};padding:4px 6px;border-radius:3px;font-size:10px;cursor:pointer;`;
		labelCreatorBox.append(newLabelInput, saveLabelBtn, cancelLabelBtn);

		const submitNewLabel = () => {
			const name = newLabelInput.value.trim();
			const currentMs = resolveTrackStart(track, motion.labels);
			const ok = this.applyMotionEdit((c) => {
				(c.labels ||= {})[name] = currentMs;
			}, atErr, { rerenderInspector: true });
			if (ok) {
				labelCreatorBox.style.display = "none";
				newLabelInput.value = "";
			}
		};
		createLabelBtn.onclick = () => {
			labelCreatorBox.style.display = "flex";
			newLabelInput.focus();
		};
		saveLabelBtn.onclick = submitNewLabel;
		cancelLabelBtn.onclick = () => {
			labelCreatorBox.style.display = "none";
			newLabelInput.value = "";
			atErr.style.display = "none";
		};
		newLabelInput.onkeydown = (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				submitNewLabel();
			} else if (e.key === "Escape") {
				e.preventDefault();
				cancelLabelBtn.click();
			}
		};

		atWrap.append(createLabelBtn, labelCreatorBox);
		section.appendChild(makeField("Empieza", atWrap, atErr));

		// 4. Duración (ms)
		const durErr = makeErr();
		const durInput = document.createElement("input");
		durInput.type = "number";
		durInput.min = "0";
		durInput.max = String(MOTION_LIMITS.durationMs);
		durInput.step = "50";
		durInput.value = String(track.duration);
		durInput.setAttribute("aria-label", "Duración (ms)");
		durInput.style.cssText = inputStyle;
		durInput.onchange = () => {
			const val = Number(durInput.value);
			const preview = resizeMotionTrack(structuredClone(track), val);
			if (preview.error) { durErr.textContent = preview.error; durErr.style.display = "block"; return; }
			this.applyMotionEdit((c) => { resizeMotionTrack(c.timeline[trackIndex]!, val); }, durErr, { rerenderInspector: true });
		};
		section.appendChild(makeField("Duración (ms)", durInput, durErr));

		// 5. Curva (MOTION_EASE_NAMES + Rebote spring, Bézier, Pasos)
		const easeErr = makeErr();
		const easeWrap = document.createElement("div");
		easeWrap.style.cssText = "display: flex; flex-direction: column; gap: 5px;";
		const currentEase = track.ease;
		let easeMode = "linear";
		if (typeof currentEase === "string") {
			easeMode = currentEase;
		} else if (currentEase && typeof currentEase === "object") {
			if (currentEase.name === "spring") easeMode = "__spring__";
			else if (currentEase.name === "cubicBezier") easeMode = "__cubicBezier__";
			else if (currentEase.name === "steps") easeMode = "__steps__";
			else easeMode = "__structured_other__";
		}

		const easeSel = document.createElement("select");
		easeSel.setAttribute("aria-label", "Curva");
		easeSel.style.cssText = inputStyle;

		const namedGroup = document.createElement("optgroup");
		namedGroup.label = "Curvas";
		for (const name of MOTION_EASE_NAMES) {
			const opt = document.createElement("option");
			opt.value = name;
			opt.textContent = studioEaseLabel(name);
			if (easeMode === name) opt.selected = true;
			namedGroup.appendChild(opt);
		}
		easeSel.appendChild(namedGroup);

		const structGroup = document.createElement("optgroup");
		structGroup.label = "Estructuradas";
		for (const [val, text] of [["__spring__", "Rebote (spring)"], ["__cubicBezier__", "Bézier"], ["__steps__", "Pasos"]] as const) {
			const opt = document.createElement("option");
			opt.value = val;
			opt.textContent = text;
			if (easeMode === val) opt.selected = true;
			structGroup.appendChild(opt);
		}
		if (easeMode === "__structured_other__" && currentEase && typeof currentEase === "object") {
			const opt = document.createElement("option");
			opt.value = "__structured_other__";
			opt.textContent = `${currentEase.name} (estructurada)`;
			opt.selected = true;
			structGroup.appendChild(opt);
		}
		easeSel.appendChild(structGroup);

		easeSel.onchange = () => {
			const picked = easeSel.value;
			if (picked === "__structured_other__") return;
			let nextEase: MotionEase;
			if (picked === "__spring__") nextEase = { name: "spring", bounce: 0.3 };
			else if (picked === "__cubicBezier__") nextEase = { name: "cubicBezier", points: [0.25, 0.1, 0.25, 1] };
			else if (picked === "__steps__") nextEase = { name: "steps", count: 4 };
			else nextEase = picked;
			this.applyMotionEdit((c) => {
				c.timeline[trackIndex]!.ease = nextEase;
			}, easeErr, { rerenderInspector: true });
		};
		easeWrap.appendChild(easeSel);

		if (currentEase && typeof currentEase === "object" && currentEase.name === "spring") {
			const bounceRow = document.createElement("div");
			bounceRow.style.cssText = "display: flex; align-items: center; gap: 6px;";
			const bLbl = document.createElement("span");
			bLbl.textContent = "Rebote (bounce)";
			bLbl.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textSecondary}; flex-shrink: 0;`;
			const bNum = document.createElement("input");
			bNum.type = "number";
			bNum.min = "0";
			bNum.max = "1";
			bNum.step = "0.05";
			bNum.setAttribute("aria-label", "Rebote (bounce)");
			bNum.value = String("bounce" in currentEase && currentEase.bounce !== undefined ? currentEase.bounce : 0.3);
			bNum.style.cssText = inputStyle;
			bNum.onchange = () => {
				const val = Number(bNum.value);
				this.applyMotionEdit((c) => {
					const prev = c.timeline[trackIndex]!.ease;
					const prevDur = prev && typeof prev === "object" && prev.name === "spring" && "duration" in prev ? prev.duration : undefined;
					c.timeline[trackIndex]!.ease = prevDur !== undefined
						? { name: "spring", bounce: val, duration: prevDur }
						: { name: "spring", bounce: val };
				}, easeErr);
			};
			bounceRow.append(bLbl, bNum);
			easeWrap.appendChild(bounceRow);
		} else if (currentEase && typeof currentEase === "object" && currentEase.name === "cubicBezier" && "points" in currentEase) {
			const bezGrid = document.createElement("div");
			bezGrid.style.cssText = "display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;";
			const pts = currentEase.points;
			const ptInputs: HTMLInputElement[] = [];
			(["x1", "y1", "x2", "y2"] as const).forEach((axis, i) => {
				const inp = document.createElement("input");
				inp.type = "number";
				inp.step = "0.05";
				inp.title = axis;
				inp.setAttribute("aria-label", `Bézier ${axis}`);
				inp.value = String(pts[i] ?? 0);
				inp.style.cssText = inputStyle;
				ptInputs.push(inp);
				bezGrid.appendChild(inp);
			});
			const commitBezier = () => {
				const nextPts: [number, number, number, number] = [
					Number(ptInputs[0]!.value),
					Number(ptInputs[1]!.value),
					Number(ptInputs[2]!.value),
					Number(ptInputs[3]!.value),
				];
				this.applyMotionEdit((c) => {
					c.timeline[trackIndex]!.ease = { name: "cubicBezier", points: nextPts };
				}, easeErr);
			};
			ptInputs.forEach((inp) => { inp.onchange = commitBezier; });
			easeWrap.appendChild(bezGrid);
		} else if (currentEase && typeof currentEase === "object" && currentEase.name === "steps" && "count" in currentEase) {
			const stepsRow = document.createElement("div");
			stepsRow.style.cssText = "display: flex; align-items: center; gap: 6px;";
			const sLbl = document.createElement("span");
			sLbl.textContent = "Pasos (steps)";
			sLbl.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textSecondary}; flex-shrink: 0;`;
			const sNum = document.createElement("input");
			sNum.type = "number";
			sNum.min = "1";
			sNum.max = "60";
			sNum.step = "1";
			sNum.setAttribute("aria-label", "Pasos (steps)");
			sNum.value = String(currentEase.count);
			sNum.style.cssText = inputStyle;
			sNum.onchange = () => {
				const val = Number(sNum.value);
				this.applyMotionEdit((c) => {
					c.timeline[trackIndex]!.ease = { name: "steps", count: val };
				}, easeErr);
			};
			stepsRow.append(sLbl, sNum);
			easeWrap.appendChild(stepsRow);
		}
		section.appendChild(makeField("Curva", easeWrap, easeErr));

		// 6. Repetir y alternar
		const repeatErr = makeErr();
		const repeatRow = document.createElement("div");
		repeatRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 8px;";

		const loopWrap = document.createElement("div");
		loopWrap.style.cssText = "display: flex; align-items: center; gap: 6px; flex: 1;";
		const loopLbl = document.createElement("span");
		loopLbl.textContent = "Repetir";
		loopLbl.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textSecondary};`;
		loopWrap.appendChild(loopLbl);
		if (phase === "ambient") {
			const alwaysTag = document.createElement("span");
			alwaysTag.textContent = "siempre";
			alwaysTag.style.cssText = `font-size: 10px; font-weight: 700; color: ${StudioTokens.colors.success}; background: ${StudioTokens.colors.successBg}; border: 1px solid ${StudioTokens.colors.success}; padding: 2px 6px; border-radius: 3px;`;
			loopWrap.appendChild(alwaysTag);
		} else {
			const loopInput = document.createElement("input");
			loopInput.type = "number";
			loopInput.min = "0";
			loopInput.max = String(MOTION_LIMITS.loops);
			loopInput.step = "1";
			loopInput.setAttribute("aria-label", "Repetir");
			loopInput.value = String(track.loop ?? 0);
			loopInput.style.cssText = `${inputStyle} width: 64px;`;
			loopInput.onchange = () => {
				const val = Number(loopInput.value);
				this.applyMotionEdit((c) => {
					const t = c.timeline[trackIndex]!;
					if (val === 0) delete t.loop;
					else t.loop = val;
				}, repeatErr);
			};
			loopWrap.appendChild(loopInput);
		}

		const altLabel = document.createElement("label");
		altLabel.style.cssText = `display: flex; align-items: center; gap: 5px; font-size: 10px; color: ${StudioTokens.colors.textPrimary}; cursor: pointer;`;
		const altChk = document.createElement("input");
		altChk.type = "checkbox";
		altChk.checked = phase === "ambient" ? track.alternate !== false : track.alternate === true;
		altChk.onchange = () => {
			this.applyMotionEdit((c) => {
				const t = c.timeline[trackIndex]!;
				if (phase === "ambient") {
					t.alternate = altChk.checked;
				} else if (altChk.checked) {
					t.alternate = true;
				} else {
					delete t.alternate;
				}
			}, repeatErr);
		};
		const altText = document.createElement("span");
		altText.textContent = "Alternar";
		altLabel.append(altChk, altText);

		repeatRow.append(loopWrap, altLabel);
		const repeatWrap = document.createElement("div");
		repeatWrap.style.cssText = "display: flex; flex-direction: column; gap: 2px;";
		repeatWrap.append(repeatRow, repeatErr);
		section.appendChild(repeatWrap);

		// 7. Partir el texto (solo si capa de texto)
		const isTextTarget = targetLayers.length > 0
			&& targetLayers.every((l) => DeathScreenEditor.INSPECTOR_TEXT_LAYER_TYPES.has(l.type))
			&& track.shapes === undefined;
		if (isTextTarget) {
			const segErr = makeErr();
			const segSel = document.createElement("select");
			segSel.setAttribute("aria-label", "Partir el texto");
			segSel.style.cssText = inputStyle;
			for (const [val, text] of [["", "Sin partir"], ["chars", "Letras"], ["words", "Palabras"], ["lines", "Líneas"]] as const) {
				const opt = document.createElement("option");
				opt.value = val;
				opt.textContent = text;
				if ((track.segments ?? "") === val) opt.selected = true;
				segSel.appendChild(opt);
			}
			segSel.onchange = () => {
				const nextSeg = segSel.value as "" | "chars" | "words" | "lines";
				this.applyMotionEdit((c) => {
					const t = c.timeline[trackIndex]!;
					if (!nextSeg) {
						delete t.segments;
					} else {
						t.segments = nextSeg;
						const ids = trackLayerIds(t, motionGroups(c));
						this.ensureLayerSplitForSegments(c, ids, nextSeg);
					}
				}, segErr, { rerenderInspector: true });
			};
			section.appendChild(makeField("Partir el texto", segSel, segErr));
		}

		// 7b. Figuras (si la pista tiene shapes)
		if (track.shapes !== undefined) {
			const shapeErr = makeErr();
			const shapeSel = document.createElement("select");
			shapeSel.setAttribute("aria-label", "Figuras");
			shapeSel.style.cssText = inputStyle;

			const vectorShapes = targetLayers.flatMap((l) => (l.type === "vector" && Array.isArray(l.shapes) ? l.shapes : []));
			const currentShapeVal = track.shapes === "*"
				? "*"
				: (Array.isArray(track.shapes) && track.shapes.length === 1 ? track.shapes[0]! : "__multi__");

			const allOpt = document.createElement("option");
			allOpt.value = "*";
			allOpt.textContent = "Todas";
			if (currentShapeVal === "*") allOpt.selected = true;
			shapeSel.appendChild(allOpt);

			if (currentShapeVal === "__multi__") {
				const multiOpt = document.createElement("option");
				multiOpt.value = "__multi__";
				multiOpt.textContent = Array.isArray(track.shapes) ? track.shapes.join(", ") : "Varias";
				multiOpt.selected = true;
				shapeSel.appendChild(multiOpt);
			}

			const seenIds = new Set<string>();
			for (const s of vectorShapes) {
				if (seenIds.has(s.id)) continue;
				seenIds.add(s.id);
				const opt = document.createElement("option");
				opt.value = s.id;
				opt.textContent = s.id;
				if (currentShapeVal === s.id) opt.selected = true;
				shapeSel.appendChild(opt);
			}
			if (currentShapeVal !== "*" && currentShapeVal !== "__multi__" && !seenIds.has(currentShapeVal)) {
				const opt = document.createElement("option");
				opt.value = currentShapeVal;
				opt.textContent = currentShapeVal;
				opt.selected = true;
				shapeSel.appendChild(opt);
			}

			shapeSel.onchange = () => {
				const picked = shapeSel.value;
				if (picked === "__multi__") return;
				this.applyMotionEdit((c) => {
					const t = c.timeline[trackIndex]!;
					t.shapes = picked === "*" ? "*" : [picked];
				}, shapeErr, { rerenderInspector: true });
			};
			section.appendChild(makeField("Figuras", shapeSel, shapeErr));
		}

		// 8. Escalonado (visible si hay segments o varias capas)
		// An effect that has its own stagger options (each / from) overrides the track's stagger when it expands:
		// showing both would offer a control that does nothing, so the effect's form is the only one shown.
		const effectOwnsStagger = Boolean(track.effect && MOTION_EFFECTS[track.effect] && ("each" in MOTION_EFFECTS[track.effect]!.options || "from" in MOTION_EFFECTS[track.effect]!.options));
		const showStagger = !effectOwnsStagger && Boolean(track.segments || (Array.isArray(track.targets) && track.targets.length > 1) || track.group);
		if (showStagger) {
			const stagErr = makeErr();
			const stagBox = document.createElement("div");
			stagBox.style.cssText = `background: ${StudioTokens.colors.surface1}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: ${StudioTokens.radii.sm}; padding: 7px; display: flex; flex-direction: column; gap: 6px;`;

			const stagRow = document.createElement("div");
			stagRow.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";

			const eachInput = document.createElement("input");
			eachInput.type = "number";
			eachInput.min = "0";
			eachInput.max = "1000";
			eachInput.step = "5";
			eachInput.setAttribute("aria-label", "Escalonado cada (ms)");
			eachInput.value = String(track.stagger?.each ?? 0);
			eachInput.style.cssText = inputStyle;

			const fromSel = document.createElement("select");
			fromSel.setAttribute("aria-label", "Escalonado desde");
			fromSel.style.cssText = inputStyle;
			const currentFrom = track.stagger?.from ?? "first";
			for (const [val, text] of [
				["first", "Primero"],
				["last", "Último"],
				["center", "Centro"],
				["edges", "Extremos"],
				["random", "Aleatorio"],
			] as const) {
				const opt = document.createElement("option");
				opt.value = val;
				opt.textContent = text;
				if (currentFrom === val) opt.selected = true;
				fromSel.appendChild(opt);
			}
			if (typeof currentFrom === "number") {
				const opt = document.createElement("option");
				opt.value = "__num__";
				opt.textContent = `Índice ${currentFrom}`;
				opt.selected = true;
				fromSel.appendChild(opt);
			}

			stagRow.append(makeField("Cada (ms)", eachInput), makeField("Desde", fromSel));

			const patternSel = document.createElement("select");
			patternSel.setAttribute("aria-label", "Patrón de escalonado");
			patternSel.style.cssText = inputStyle;
			const currentPattern = track.stagger?.pattern ?? "";
			for (const [val, text] of [
				["", "Ninguno"],
				["alternate", "Alterno"],
				["wave", "Ola"],
			] as const) {
				const opt = document.createElement("option");
				opt.value = val;
				opt.textContent = text;
				if (currentPattern === val) opt.selected = true;
				patternSel.appendChild(opt);
			}

			const checksRow = document.createElement("div");
			checksRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 10px;";

			const gridLbl = document.createElement("label");
			gridLbl.style.cssText = `display: flex; align-items: center; gap: 5px; font-size: 10px; color: ${StudioTokens.colors.textPrimary}; cursor: pointer;`;
			const gridChk = document.createElement("input");
			gridChk.type = "checkbox";
			gridChk.setAttribute("aria-label", "Rejilla automática");
			gridChk.checked = track.stagger?.grid === "auto";
			const gridText = document.createElement("span");
			gridText.textContent = "Rejilla automática";
			gridLbl.append(gridChk, gridText);

			const revLbl = document.createElement("label");
			revLbl.style.cssText = `display: flex; align-items: center; gap: 5px; font-size: 10px; color: ${StudioTokens.colors.textPrimary}; cursor: pointer;`;
			const revChk = document.createElement("input");
			revChk.type = "checkbox";
			revChk.setAttribute("aria-label", "Invertir");
			revChk.checked = Boolean(track.stagger?.reversed);
			const revText = document.createElement("span");
			revText.textContent = "Invertir";
			revLbl.append(revChk, revText);

			checksRow.append(gridLbl, revLbl);

			const updateStagger = (patch: (stagger: MotionStagger) => void, rerenderInspector = false) => {
				this.applyMotionEdit((c) => {
					const t = c.timeline[trackIndex]!;
					const next: MotionStagger = t.stagger ? structuredClone(t.stagger) : {};
					patch(next);
					t.stagger = next;
				}, stagErr, { rerenderInspector });
			};

			eachInput.onchange = () => {
				const val = Number(eachInput.value);
				updateStagger((s) => { s.each = val; });
			};
			fromSel.onchange = () => {
				if (fromSel.value === "__num__") return;
				const val = fromSel.value as Exclude<MotionStagger["from"], number | undefined>;
				updateStagger((s) => { s.from = val; });
			};
			patternSel.onchange = () => {
				const val = patternSel.value;
				updateStagger((s) => {
					if (val === "alternate" || val === "wave") s.pattern = val;
					else delete s.pattern;
				});
			};
			gridChk.onchange = () => {
				updateStagger((s) => {
					if (gridChk.checked) {
						s.grid = "auto";
					} else {
						delete s.grid;
						delete s.axis;
					}
				}, true);
			};
			revChk.onchange = () => {
				updateStagger((s) => {
					if (revChk.checked) s.reversed = true;
					else delete s.reversed;
				});
			};

			stagBox.append(stagRow, makeField("Patrón", patternSel), checksRow);

			if (track.stagger?.grid !== undefined) {
				const axisSel = document.createElement("select");
				axisSel.setAttribute("aria-label", "Eje de escalonado");
				axisSel.style.cssText = inputStyle;
				const currentAxis = track.stagger?.axis ?? "";
				for (const [val, text] of [
					["", "Ambos"],
					["x", "X"],
					["y", "Y"],
				] as const) {
					const opt = document.createElement("option");
					opt.value = val;
					opt.textContent = text;
					if (currentAxis === val) opt.selected = true;
					axisSel.appendChild(opt);
				}
				axisSel.onchange = () => {
					const val = axisSel.value;
					updateStagger((s) => {
						if (val === "x" || val === "y") s.axis = val;
						else delete s.axis;
					});
				};
				stagBox.appendChild(makeField("Eje", axisSel));
			}

			section.appendChild(makeField("Escalonado", stagBox, stagErr));
		}

		// 9. Efecto (si tiene effect) O Propiedades (si no tiene effect)
		if (track.effect !== undefined) {
			const effErr = makeErr();
			const effWrap = document.createElement("div");
			effWrap.style.cssText = "display: flex; flex-direction: column; gap: 7px;";

			const effSel = document.createElement("select");
			effSel.setAttribute("aria-label", "Efecto");
			effSel.style.cssText = inputStyle;
			const compatibleEffects = Object.entries(MOTION_EFFECTS).filter(
				([, spec]) => targetKind !== "camera" && targetKind !== "lighting" && spec.phases.includes(phase) && spec.on.includes(targetKind),
			);
			const listedIds = new Set(compatibleEffects.map(([id]) => id));
			if (track.effect && !listedIds.has(track.effect)) {
				const fallbackSpec = MOTION_EFFECTS[track.effect];
				const opt = document.createElement("option");
				opt.value = track.effect;
				opt.textContent = fallbackSpec ? fallbackSpec.label : track.effect;
				opt.selected = true;
				effSel.appendChild(opt);
			}
			for (const [id, spec] of compatibleEffects) {
				const opt = document.createElement("option");
				opt.value = id;
				opt.textContent = spec.label;
				if (track.effect === id) opt.selected = true;
				effSel.appendChild(opt);
			}
			effSel.onchange = () => {
				const nextId = effSel.value;
				const nextSpec = MOTION_EFFECTS[nextId];
				if (!nextSpec) return;
				this.applyMotionEdit((c) => {
					const t = c.timeline[trackIndex]!;
					const prevOpts = t.options || {};
					const nextOpts: Record<string, unknown> = {};
					for (const [k, optSpec] of Object.entries(nextSpec.options)) {
						nextOpts[k] = Object.prototype.hasOwnProperty.call(prevOpts, k) ? prevOpts[k] : optSpec.default;
					}
					t.effect = nextId;
					t.options = nextOpts;
					delete (t as Partial<MotionTrack>).properties;
				}, effErr, { rerenderInspector: true });
			};
			effWrap.appendChild(makeField("Efecto", effSel, effErr));

			const currentSpec = MOTION_EFFECTS[track.effect];
			if (currentSpec && Object.keys(currentSpec.options).length > 0) {
				const optsBox = document.createElement("div");
				optsBox.style.cssText = `background: ${StudioTokens.colors.surface1}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: ${StudioTokens.radii.sm}; padding: 7px; display: flex; flex-direction: column; gap: 7px;`;
				const vectorShapeIds = targetLayers.flatMap((l) => (l.type === "vector" && Array.isArray(l.shapes) ? l.shapes.map((s) => s.id) : []));

				for (const [optKey, optSpec] of Object.entries(currentSpec.options)) {
					const optErr = makeErr();
					const currentVal = Object.prototype.hasOwnProperty.call(track.options ?? {}, optKey)
						? track.options![optKey]
						: optSpec.default;

					if (optSpec.type === "number") {
						const min = optSpec.min ?? 0;
						const max = optSpec.max ?? 100;
						const step = (max - min) <= 2 ? "0.01" : "1";
						const numRow = document.createElement("div");
						numRow.style.cssText = "display: flex; align-items: center; gap: 6px;";

						const range = document.createElement("input");
						range.type = "range";
						range.min = String(min);
						range.max = String(max);
						range.step = step;
						range.value = String(currentVal);
						range.setAttribute("aria-label", `${optSpec.label} (barra)`);
						range.style.cssText = "flex: 1;";

						const num = document.createElement("input");
						num.type = "number";
						num.min = String(min);
						num.max = String(max);
						num.step = step;
						num.value = String(currentVal);
						num.setAttribute("aria-label", optSpec.label);
						num.style.cssText = `${inputStyle} width: 68px; flex-shrink: 0;`;

						const commitNumber = (rawVal: string) => {
							const parsed = Number(rawVal);
							this.applyMotionEdit((c) => {
								const t = c.timeline[trackIndex]!;
								t.options = { ...(t.options || {}), [optKey]: parsed };
							}, optErr);
						};

						range.oninput = () => { num.value = range.value; };
						range.onchange = () => commitNumber(range.value);
						num.onchange = () => {
							range.value = num.value;
							commitNumber(num.value);
						};

						numRow.append(range, num);
						optsBox.appendChild(makeField(optSpec.label, numRow, optErr));
					} else if (optSpec.type === "choice") {
						const sel = document.createElement("select");
						sel.setAttribute("aria-label", optSpec.label);
						sel.style.cssText = inputStyle;
						const choices = optSpec.choices && optSpec.choices.length > 0 ? [...optSpec.choices] : [...new Set(vectorShapeIds)];
						if (typeof currentVal === "string" && currentVal && !choices.includes(currentVal)) {
							choices.unshift(currentVal);
						}
						for (const ch of choices) {
							const opt = document.createElement("option");
							opt.value = ch;
							opt.textContent = ch;
							if (String(currentVal) === ch) opt.selected = true;
							sel.appendChild(opt);
						}
						sel.onchange = () => {
							const val = sel.value;
							this.applyMotionEdit((c) => {
								const t = c.timeline[trackIndex]!;
								t.options = { ...(t.options || {}), [optKey]: val };
							}, optErr);
						};
						optsBox.appendChild(makeField(optSpec.label, sel, optErr));
					} else if (optSpec.type === "boolean") {
						const chkWrap = document.createElement("div");
						chkWrap.style.cssText = "display: flex; flex-direction: column; gap: 2px;";
						const lbl = document.createElement("label");
						lbl.style.cssText = `display: flex; align-items: center; gap: 6px; font-size: 11px; color: ${StudioTokens.colors.textPrimary}; cursor: pointer;`;
						const chk = document.createElement("input");
						chk.type = "checkbox";
						chk.checked = Boolean(currentVal);
						chk.onchange = () => {
							const checked = chk.checked;
							this.applyMotionEdit((c) => {
								const t = c.timeline[trackIndex]!;
								t.options = { ...(t.options || {}), [optKey]: checked };
							}, optErr);
						};
						const txt = document.createElement("span");
						txt.textContent = optSpec.label;
						lbl.append(chk, txt);
						chkWrap.append(lbl, optErr);
						optsBox.appendChild(chkWrap);
					}
				}
				effWrap.appendChild(optsBox);
			}
			section.appendChild(effWrap);
		} else {
			// Propiedades (no effect)
			const propsSection = document.createElement("div");
			propsSection.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
			const propsTitle = document.createElement("span");
			propsTitle.textContent = "Propiedades";
			propsTitle.style.cssText = `font-size: 10px; font-weight: 700; color: ${StudioTokens.colors.accent}; letter-spacing: 0.3px;`;
			propsSection.appendChild(propsTitle);

			const propEntries = Object.entries(track.properties || {});
			const totalProps = propEntries.length;
			for (const [propKey, propVal] of propEntries) {
				if (!Array.isArray(propVal)) continue;
				const spec = MOTION_PROPERTIES[propKey];
				const propErr = makeErr();
				const propCard = document.createElement("div");
				propCard.style.cssText = `background: ${StudioTokens.colors.surface1}; border: 1px solid ${StudioTokens.colors.borderSubtle}; border-radius: ${StudioTokens.radii.sm}; padding: 6px; display: flex; flex-direction: column; gap: 5px;`;

				const propHead = document.createElement("div");
				propHead.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 4px;";
				const propName = document.createElement("span");
				propName.textContent = spec ? `${propKey} (${spec.label})` : propKey;
				propName.style.cssText = `font-size: 10px; font-weight: 600; color: ${StudioTokens.colors.textPrimary}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
				propHead.appendChild(propName);

				if (totalProps > 1) {
					const rmPropBtn = document.createElement("button");
					rmPropBtn.type = "button";
					rmPropBtn.textContent = "×";
					rmPropBtn.title = `Quitar ${propKey}`;
					rmPropBtn.setAttribute("aria-label", `Quitar propiedad ${propKey}`);
					rmPropBtn.style.cssText = `background: transparent; border: 0; color: ${StudioTokens.colors.danger}; cursor: pointer; font-size: 12px; padding: 0 3px;`;
					rmPropBtn.onclick = () => {
						this.applyMotionEdit((c) => {
							delete c.timeline[trackIndex]!.properties[propKey];
							if (c.timeline[trackIndex]!.keyframeTimes) {
								delete c.timeline[trackIndex]!.keyframeTimes![propKey];
								if (!Object.keys(c.timeline[trackIndex]!.keyframeTimes!).length) delete c.timeline[trackIndex]!.keyframeTimes;
							}
							if (c.timeline[trackIndex]!.segmentEases) {
								delete c.timeline[trackIndex]!.segmentEases![propKey];
								if (!Object.keys(c.timeline[trackIndex]!.segmentEases!).length) delete c.timeline[trackIndex]!.segmentEases;
							}
						}, propErr, { rerenderInspector: true });
					};
					propHead.appendChild(rmPropBtn);
				}
				propCard.appendChild(propHead);

				const valsGrid = document.createElement("div");
				valsGrid.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px; align-items: center;";
				const isNumericKind = spec?.kind === "number" || spec?.kind === "scramble";
				const exactTimes = motionKeyframeTimes(track, propKey);

				propVal.forEach((val, valIdx) => {
					if (typeof val === "object" && val !== null) {
						const chip = document.createElement("span");
						const sp = (val as { spread?: [number, number] }).spread;
						chip.textContent = Array.isArray(sp) ? `spread [${sp[0]}, ${sp[1]}]` : "objeto";
						chip.style.cssText = `font-size: 10px; color: ${StudioTokens.colors.textSecondary}; background: ${StudioTokens.colors.surface2}; border: 1px solid ${StudioTokens.colors.borderNormal}; padding: 3px 6px; border-radius: 3px;`;
						valsGrid.appendChild(chip);
						return;
					}
					const inp = document.createElement("input");
					inp.type = isNumericKind ? "number" : "text";
					if (isNumericKind) {
						if (spec?.min !== undefined) inp.min = String(spec.min);
						if (spec?.max !== undefined) inp.max = String(spec.max);
						inp.step = spec?.max !== undefined && spec.max <= 5 ? "0.05" : "1";
					}
					inp.value = String(val);
					inp.setAttribute("aria-label", `${propKey} valor ${valIdx + 1}`);
					inp.style.cssText = `${inputStyle} width: ${isNumericKind ? "62px" : "86px"};`;
					inp.onchange = () => {
						const raw = inp.value.trim();
						let parsed: number | string;
						if (isNumericKind) {
							parsed = Number(raw);
						} else if (spec?.kind === "length" && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) {
							parsed = Number(raw);
						} else {
							parsed = raw;
						}
						if (this.autoKeyEnabled && exactTimes) {
							const offset = this.motionTrackCursorOffset(track, motion);
							const preview = insertMotionKeyframe(structuredClone(track), propKey, offset, parsed);
							if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
							if (this.applyMotionEdit((c) => { insertMotionKeyframe(c.timeline[trackIndex]!, propKey, offset, parsed); }, propErr, { rerenderInspector: true })) {
								this.selectedV2Keyframe = { trackIndex, property: propKey, index: preview.index };
								this.updateTimelineDock();
							}
							return;
						}
						this.applyMotionEdit((c) => {
							const arr = c.timeline[trackIndex]!.properties[propKey];
							if (Array.isArray(arr)) arr[valIdx] = parsed;
						}, propErr);
					};
					valsGrid.appendChild(inp);
					if (exactTimes) {
						const timeInput = document.createElement("input");
						timeInput.type = "number";
						timeInput.min = "0";
						timeInput.max = String(track.duration);
						timeInput.step = "1";
						timeInput.value = String(exactTimes[valIdx]);
						timeInput.disabled = valIdx === 0 || valIdx === propVal.length - 1;
						timeInput.setAttribute("aria-label", `${propKey} fotograma ${valIdx + 1} tiempo en ms`);
						timeInput.title = "Tiempo relativo al comienzo de la pista, en milisegundos";
						timeInput.style.cssText = `${inputStyle} width: 58px;`;
						timeInput.onchange = () => {
							const offset = Number(timeInput.value);
							const preview = moveMotionKeyframe(structuredClone(track), propKey, valIdx, offset);
							if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
							if (this.applyMotionEdit((c) => { moveMotionKeyframe(c.timeline[trackIndex]!, propKey, valIdx, offset); }, propErr, { rerenderInspector: true })) {
								this.selectedV2Keyframe = { trackIndex, property: propKey, index: valIdx };
								this.updateTimelineDock();
							}
						};
						valsGrid.appendChild(timeInput);
					}
				});
				propCard.appendChild(valsGrid);

				const valActions = document.createElement("div");
				valActions.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px;";
				const addValBtn = document.createElement("button");
				addValBtn.type = "button";
				addValBtn.textContent = exactTimes ? "+ fotograma en cursor" : "+ valor";
				addValBtn.disabled = propVal.length >= MOTION_LIMITS.keyframes;
				addValBtn.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.borderNormal};color:${addValBtn.disabled ? StudioTokens.colors.textDisabled : StudioTokens.colors.accent};font-size:10px;padding:2px 6px;border-radius:3px;cursor:${addValBtn.disabled ? "default" : "pointer"};`;
				addValBtn.onclick = () => {
					if (exactTimes) {
						const offset = this.motionTrackCursorOffset(track, motion);
						const preview = insertMotionKeyframe(structuredClone(track), propKey, offset);
						if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
						if (this.applyMotionEdit((c) => { insertMotionKeyframe(c.timeline[trackIndex]!, propKey, offset); }, propErr, { rerenderInspector: true })) {
							this.selectedV2Keyframe = { trackIndex, property: propKey, index: preview.index };
							this.selectedV2KeyframeIndices = new Set([preview.index]);
							this.updateTimelineDock();
						}
						return;
					}
					this.applyMotionEdit((c) => {
						const arr = c.timeline[trackIndex]!.properties[propKey];
						if (Array.isArray(arr) && arr.length < MOTION_LIMITS.keyframes) {
							arr.push(structuredClone(arr[arr.length - 1]!));
						}
					}, propErr, { rerenderInspector: true });
				};

				const rmValBtn = document.createElement("button");
				rmValBtn.type = "button";
				rmValBtn.textContent = exactTimes ? "− fotograma seleccionado" : "− valor";
				rmValBtn.disabled = propVal.length <= 2;
				rmValBtn.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.borderNormal};color:${rmValBtn.disabled ? StudioTokens.colors.textDisabled : StudioTokens.colors.textSecondary};font-size:10px;padding:2px 6px;border-radius:3px;cursor:${rmValBtn.disabled ? "default" : "pointer"};`;
				rmValBtn.onclick = () => {
					if (exactTimes) {
						const selection = this.selectedV2Keyframe;
						const index = selection?.trackIndex === trackIndex && selection.property === propKey ? selection.index : -1;
						const preview = deleteMotionKeyframe(structuredClone(track), propKey, index);
						if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
						if (this.applyMotionEdit((c) => { deleteMotionKeyframe(c.timeline[trackIndex]!, propKey, index); }, propErr, { rerenderInspector: true })) {
							this.selectedV2Keyframe = null;
							this.selectedV2KeyframeIndices.clear();
							this.updateTimelineDock();
						}
						return;
					}
					this.applyMotionEdit((c) => {
						const arr = c.timeline[trackIndex]!.properties[propKey];
						if (Array.isArray(arr) && arr.length > 2) {
							arr.pop();
						}
					}, propErr, { rerenderInspector: true });
				};

				valActions.append(addValBtn, rmValBtn);
				if (exactTimes) {
					const navButton = (label: string, direction: -1 | 1) => {
						const button = document.createElement("button");
						button.type = "button";
						button.textContent = label;
						button.setAttribute("aria-label", `${propKey} ${label}`);
						button.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.borderNormal};color:${StudioTokens.colors.textSecondary};font-size:10px;padding:2px 6px;border-radius:3px;cursor:pointer;`;
						button.onclick = () => {
							const selected = this.selectedV2Keyframe;
							const current = selected?.trackIndex === trackIndex && selected.property === propKey ? selected.index : direction > 0 ? -1 : exactTimes.length;
							this.selectV2Keyframe(trackIndex, propKey, Math.max(0, Math.min(exactTimes.length - 1, current + direction)));
						};
						return button;
					};
					const duplicate = document.createElement("button");
					duplicate.type = "button";
					duplicate.textContent = "Duplicar";
					duplicate.setAttribute("aria-label", `${propKey} duplicar fotograma`);
					duplicate.title = "Duplica el valor seleccionado en el cursor; si coincide, lo sitúa entre dos fotogramas";
					duplicate.style.cssText = `background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.borderNormal};color:${StudioTokens.colors.accent};font-size:10px;padding:2px 6px;border-radius:3px;cursor:pointer;`;
					duplicate.onclick = () => {
						const selected = this.selectedV2Keyframe;
						if (selected?.trackIndex !== trackIndex || selected.property !== propKey) { propErr.textContent = "Selecciona un fotograma de esta propiedad."; propErr.style.display = "block"; return; }
						const sourceIndex = selected.index;
						let offset = this.motionTrackCursorOffset(track, motion);
						if (offset === exactTimes[sourceIndex] || offset <= 0 || offset >= track.duration || exactTimes.includes(offset)) {
							const left = sourceIndex < exactTimes.length - 1 ? exactTimes[sourceIndex]! : exactTimes[sourceIndex - 1]!;
							const right = sourceIndex < exactTimes.length - 1 ? exactTimes[sourceIndex + 1]! : exactTimes[sourceIndex]!;
							offset = Math.floor((left + right) / 2);
						}
						const preview = insertMotionKeyframe(structuredClone(track), propKey, offset, propVal[sourceIndex]);
						if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
						if (this.applyMotionEdit((c) => { insertMotionKeyframe(c.timeline[trackIndex]!, propKey, offset, propVal[sourceIndex]); }, propErr, { rerenderInspector: true })) {
							this.selectedV2Keyframe = { trackIndex, property: propKey, index: preview.index };
							this.selectedV2KeyframeIndices = new Set([preview.index]);
							this.updateTimelineDock();
						}
					};
					const copy = document.createElement("button");
					copy.type = "button";
					copy.textContent = "Copiar";
					copy.setAttribute("aria-label", `${propKey} copiar fotograma`);
					copy.title = "Copia el valor y la curva de entrada del fotograma seleccionado";
					copy.style.cssText = duplicate.style.cssText;
					copy.onclick = () => {
						const selected = this.selectedV2Keyframe;
						if (selected?.trackIndex !== trackIndex || selected.property !== propKey) { propErr.textContent = "Selecciona un fotograma de esta propiedad."; propErr.style.display = "block"; return; }
						this.copiedV2Keyframe = copyMotionKeyframe(track, propKey, selected.index);
						if (this.copiedV2Keyframe) {
							this.showStatusMessage(`Fotograma ${propKey} copiado. Sitúa el cursor y pega en una propiedad compatible.`);
							this.updatePropertiesPanel();
						}
					};
					const paste = document.createElement("button");
					paste.type = "button";
					paste.textContent = "Pegar en cursor";
					paste.setAttribute("aria-label", `${propKey} pegar fotograma en cursor`);
					paste.title = "Inserta el valor y su curva en el tiempo actual; no reemplaza fotogramas existentes";
					paste.disabled = !this.copiedV2Keyframe;
					paste.style.cssText = `${duplicate.style.cssText}${paste.disabled ? "opacity:.5;cursor:default;" : ""}`;
					paste.onclick = () => {
						const copied = this.copiedV2Keyframe;
						if (!copied) return;
						const offset = this.motionTrackCursorOffset(track, motion);
						const preview = pasteMotionKeyframe(structuredClone(track), propKey, offset, copied);
						if (preview.error) { propErr.textContent = preview.error; propErr.style.display = "block"; return; }
						if (this.applyMotionEdit((c) => { pasteMotionKeyframe(c.timeline[trackIndex]!, propKey, offset, copied); }, propErr, { rerenderInspector: true })) {
							this.selectedV2Keyframe = { trackIndex, property: propKey, index: preview.index };
							this.selectedV2KeyframeIndices = new Set([preview.index]);
							this.updateTimelineDock();
						}
					};
					valActions.append(navButton("Anterior", -1), navButton("Siguiente", 1), duplicate, copy, paste);
				}
				propCard.append(valActions, propErr);
				propsSection.appendChild(propCard);
			}

			// Añadir propiedad (closed list of MOTION_PROPERTIES valid for targetKind)
			const addPropErr = makeErr();
			const existingKeys = new Set(Object.keys(track.properties || {}));
			const isRadialTrack = Boolean(track.target && this.getV2Motion()?.layers.some((layer) => layer.id === track.target && layer.geometry?.kind === "radial"));
			const isSpatialTrack = targetLayers.some((layer) => Boolean(layer.spatial));
			const availableProps = Object.entries(MOTION_PROPERTIES).filter(
				([key, spec]) => spec.on.includes(targetKind) && (!key.startsWith("radial") || isRadialTrack) && (!key.startsWith("spatial") || isSpatialTrack) && spec.kind !== "morph" && spec.kind !== "motionPath" && !existingKeys.has(key),
			);
			if (availableProps.length > 0) {
				const addPropSel = document.createElement("select");
				addPropSel.setAttribute("aria-label", "Añadir propiedad");
				addPropSel.style.cssText = inputStyle;
				const placeholderOpt = document.createElement("option");
				placeholderOpt.value = "";
				placeholderOpt.textContent = "Añadir propiedad…";
				addPropSel.appendChild(placeholderOpt);
				for (const [key, spec] of availableProps) {
					const opt = document.createElement("option");
					opt.value = key;
					opt.textContent = `${key} · ${spec.label}`;
					addPropSel.appendChild(opt);
				}
				addPropSel.onchange = () => {
					const picked = addPropSel.value;
					if (!picked) return;
					const defaults = this.getDefaultPropertyValues(picked);
					const ok = this.applyMotionEdit((c) => {
						c.timeline[trackIndex]!.properties[picked] = defaults;
					}, addPropErr, { rerenderInspector: true });
					if (!ok) addPropSel.value = "";
				};
				propsSection.appendChild(makeField("Añadir propiedad", addPropSel, addPropErr));
			}
			section.appendChild(propsSection);
		}

		// 10. Se conserva (solo lectura)
		const preservedItems = this.collectPreservedTrackItems(track);
		if (preservedItems.length > 0) {
			const preservedNote = document.createElement("div");
			preservedNote.className = "studio-v2-track-preserved";
			preservedNote.style.cssText = `
				background: ${StudioTokens.colors.surface1};
				border: 1px dashed ${StudioTokens.colors.borderNormal};
				border-radius: ${StudioTokens.radii.sm};
				padding: 6px 8px;
				font-size: 10px;
				line-height: 1.4;
				color: ${StudioTokens.colors.textSecondary};
			`;
			preservedNote.textContent = `Esta pista también tiene: ${preservedItems.join(", ")}. Se conserva tal cual; se edita en Motion JSON.`;
			section.appendChild(preservedNote);
		}

		// 10b. Combinar otro efecto en la misma capa y momento
		const combineLayerId = track.target || targetLayers[0]?.id || null;
		if (combineLayerId) {
			const combineBtn = document.createElement("button");
			combineBtn.type = "button";
			combineBtn.className = "studio-v2-combine-effect-btn";
			combineBtn.textContent = "+ Combinar otro efecto";
			combineBtn.style.cssText = `
				width: 100%;
				background: ${StudioTokens.colors.accentMuted};
				border: 1px solid ${StudioTokens.colors.accentBorder};
				color: ${StudioTokens.colors.accent};
				padding: 6px 8px;
				border-radius: ${StudioTokens.radii.sm};
				font-size: 11px;
				font-weight: 600;
				cursor: pointer;
			`;
			combineBtn.onclick = (e) => {
				e.stopPropagation();
				this.openAddAnimationMenu(combineBtn, combineLayerId, {
					initialPhase: phase,
					initialAt: track.at !== undefined ? structuredClone(track.at) : 0,
				});
			};
			section.appendChild(combineBtn);
		}

		if (!track.segments && track.shapes === undefined && targetLayers.some(layer => layer.type === "vector" && layer.spatial)) {
			const spatialBtn = document.createElement("button");
			spatialBtn.type = "button";
			spatialBtn.textContent = "Abrir Spatial Studio";
			spatialBtn.setAttribute("aria-label", "Abrir Spatial Studio para la capa seleccionada");
			spatialBtn.style.cssText = `width:100%;background:${StudioTokens.colors.surface3};border:1px solid ${StudioTokens.colors.accentBorder};color:${StudioTokens.colors.textPrimary};padding:7px 8px;border-radius:${StudioTokens.radii.sm};font-size:11px;font-weight:600;cursor:pointer;`;
			spatialBtn.onclick = () => { void this.openSpatialMotionStudio(track.target || targetLayers[0]!.id); };
			section.appendChild(spatialBtn);
		}

		// 11. Duplicar y Eliminar animación
		const actionErr = makeErr();
		const actionRow = document.createElement("div");
		actionRow.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 2px;";

		const dupBtn = document.createElement("button");
		dupBtn.type = "button";
		dupBtn.textContent = "Duplicar animación";
		dupBtn.style.cssText = `
			background: ${StudioTokens.colors.surface3};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			color: ${StudioTokens.colors.textPrimary};
			padding: 5px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 10px;
			font-weight: 600;
			cursor: pointer;
		`;
		dupBtn.onclick = () => {
			let nextIdx = -1;
			const ok = this.applyMotionEdit((c) => {
				const clone = structuredClone(c.timeline[trackIndex]!);
				c.timeline.splice(trackIndex + 1, 0, clone);
				nextIdx = trackIndex + 1;
			}, actionErr);
			if (ok && nextIdx >= 0) {
				this.selectMotionTrack(nextIdx);
			}
		};

		const delBtn = document.createElement("button");
		delBtn.type = "button";
		delBtn.textContent = "Eliminar animación";
		delBtn.style.cssText = `
			background: ${StudioTokens.colors.dangerBg};
			border: 1px solid rgba(244, 63, 94, 0.35);
			color: ${StudioTokens.colors.danger};
			padding: 5px 6px;
			border-radius: ${StudioTokens.radii.sm};
			font-size: 10px;
			font-weight: 600;
			cursor: pointer;
		`;
		delBtn.onclick = () => {
			const ok = this.applyMotionEdit((c) => {
				c.timeline.splice(trackIndex, 1);
			}, actionErr);
			if (ok) {
				this.selectedMotionTrackIndex = null;
				this.updatePropertiesPanel();
				this.updateTimelineDock();
			}
		};

		actionRow.append(dupBtn, delBtn);
		section.append(actionRow, actionErr);
		return section;
	}

	private defaultSpatialMotionConfig(count = 24): SpatialMotionLayer {
		return {
			primitive: "box", dimensions: [0.52, 0.22, 0.34], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
			instances: { count: Math.min(MOTION_LIMITS.spatialInstancesPerLayer, Math.max(1, count)), radius: 2.45, distribution: "ring", staggerMs: 28, seed: 17 },
			material: "titanium", lighting: "cool",
		};
	}

	private renderMotionOverlayInspector(layerId: string): HTMLElement {
		const section = document.createElement("section");
		section.setAttribute("aria-label", "Superposición de luz");
		section.style.cssText = `margin:10px;padding:9px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.accentBorder};border-radius:8px;display:flex;flex-direction:column;gap:7px;`;
		const title = document.createElement("strong"); title.textContent = "Superposición de luz"; title.style.cssText = `font-size:12px;color:${StudioTokens.colors.accent};`;
		const label = document.createElement("label"); label.textContent = "Efecto"; label.style.cssText = "display:flex;flex-direction:column;gap:4px;font-size:10px;";
		const select = document.createElement("select"); select.setAttribute("aria-label", "Superposición de luz");
		const layer = this.getV2Motion()?.layers.find(item => item.id === layerId);
		const current = layer?.content && MOTION_OVERLAY_KINDS.find(kind => layer.content === kind || layer.content?.includes(kind)) || MOTION_OVERLAY_KINDS[0];
		for (const kind of MOTION_OVERLAY_KINDS) { const option = document.createElement("option"); option.value = kind; option.textContent = MOTION_OVERLAY_LABELS[kind]; select.appendChild(option); }
		select.value = current;
		select.style.cssText = `background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:5px;border-radius:4px;`;
		select.onchange = () => { if (this.applyMotionEdit(comp => { const target = comp.layers.find(item => item.id === layerId); if (target) target.content = select.value; })) this.updateCanvas(); };
		label.appendChild(select);
		const colorLabel = document.createElement("label"); colorLabel.textContent = "Color opcional"; colorLabel.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px;";
		const color = document.createElement("input"); color.type = "color"; color.setAttribute("aria-label", "Color de la superposición"); color.value = typeof layer?.style?.color === "string" && /^#[0-9a-f]{6}$/i.test(layer.style.color) ? layer.style.color : "#ffffff";
		color.onchange = () => { if (this.applyMotionEdit(comp => { const target = comp.layers.find(item => item.id === layerId); if (target) (target.style ||= {}).color = color.value; })) this.updateCanvas(); };
		const clear = document.createElement("button"); clear.type = "button"; clear.textContent = "Quitar color"; clear.onclick = () => { if (this.applyMotionEdit(comp => { const target = comp.layers.find(item => item.id === layerId); if (target?.style) delete target.style.color; })) this.updateCanvas(); };
		colorLabel.append(color, clear);
		section.append(title, label, colorLabel);
		return section;
	}

	private renderSpatialLayerInspector(layerId: string): HTMLElement {
		const section = document.createElement("section");
		section.setAttribute("aria-label", "Spatial Motion · parámetros de geometría");
		section.style.cssText = `margin:10px;padding:9px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.accentBorder};border-radius:8px;display:flex;flex-direction:column;gap:7px;`;
		const heading = document.createElement("strong"); heading.textContent = "Spatial Motion"; heading.style.cssText = `font-size:12px;color:${StudioTokens.colors.accent};`;
		section.appendChild(heading);
		const composition = this.getV2Motion();
		const layer = composition?.layers.find((candidate) => candidate.id === layerId);
		if (!composition || !layer || (layer.type !== "vector" && layer.type !== "spatial")) return section;
		if (!layer.spatial) {
			const explain = document.createElement("p"); explain.textContent = "Convierte esta capa vectorial en una pieza 3D editable y procedural."; explain.style.cssText = `margin:0;font-size:10px;line-height:1.4;color:${StudioTokens.colors.textSecondary};`;
			const create = document.createElement("button"); create.type = "button"; create.textContent = "Crear geometría 3D";
			create.onclick = () => {
				const initial = this.defaultSpatialMotionConfig(layer.geometry?.kind === "radial" ? layer.geometry.count : 24);
				if (this.applyMotionEdit((draft) => { const selected = draft.layers.find((candidate) => candidate.id === layerId); if (selected) selected.spatial = initial; })) this.updatePropertiesPanel();
			};
			section.append(explain, create);
			return section;
		}
		let draft = structuredClone(layer.spatial);
		const error = document.createElement("div"); error.setAttribute("role", "alert"); error.style.cssText = `color:${StudioTokens.colors.danger};font-size:10px;min-height:12px;`;
		const fields = document.createElement("div"); fields.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		const labelStyle = `display:flex;flex-direction:column;gap:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;`;
		const previewCanvas = () => {
			const current = this.getV2Motion();
			if (!current || !this.canvasSpatialScene) return;
			const next = { ...current, layers: current.layers.map(candidate => candidate.id === layerId ? { ...candidate, spatial: structuredClone(draft) } : candidate) };
			this.canvasSpatialScene.updateComposition(next);
		};
		const commit = () => {
			const applied = this.applyMotionEdit((comp) => { const selected = comp.layers.find((candidate) => candidate.id === layerId); if (selected) selected.spatial = structuredClone(draft); }, error);
			if (applied) { error.textContent = ""; this.spatialPreviewUpdateConfig?.(draft); this.updateCanvas(); }
			return applied;
		};
		const select = <T extends string>(label: string, values: readonly T[], get: () => T, set: (value: T) => void, labels?: Partial<Record<T, string>>) => {
			const wrap = document.createElement("label"); wrap.textContent = label; wrap.style.cssText = labelStyle;
			const input = document.createElement("select"); input.setAttribute("aria-label", label); input.style.cssText = `background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:5px;border-radius:4px;`;
			for (const value of values) { const option = document.createElement("option"); option.value = value; option.textContent = labels?.[value] ?? value; input.appendChild(option); }
			input.value = get(); input.onchange = () => { set(input.value as T); commit(); if (label === "Material" || label === "Padre espacial") this.updatePropertiesPanel(); }; wrap.appendChild(input); fields.appendChild(wrap);
		};
		type SpatialAutoKey = { property: string; read: (config: SpatialMotionLayer) => number; write: (config: SpatialMotionLayer, value: number) => void; canRead?: (config: SpatialMotionLayer) => boolean };
		const number = (label: string, min: number, max: number, step: number, get: () => number, set: (value: number) => void, autoKey?: SpatialAutoKey) => {
			const wrap = document.createElement("label"); wrap.textContent = label; wrap.style.cssText = labelStyle;
			const row = document.createElement("span"); row.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) 54px;gap:4px;align-items:center;";
			const range = document.createElement("input"); range.type = "range"; range.min = String(min); range.max = String(max); range.step = String(step); range.value = String(get()); range.setAttribute("aria-label", `${label} slider`);
			const numeric = document.createElement("input"); numeric.type = "number"; numeric.min = String(min); numeric.max = String(max); numeric.step = String(step); numeric.value = String(get()); numeric.setAttribute("aria-label", label); numeric.style.cssText = `width:54px;box-sizing:border-box;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:4px;border-radius:4px;font-size:10px;`;
			const update = (raw: string, save: boolean) => {
				const value = Number(raw); if (!Number.isFinite(value)) return;
				const clamped = Math.min(max, Math.max(min, step >= 1 ? Math.round(value) : value));
				set(clamped); range.value = numeric.value = String(clamped); previewCanvas(); this.spatialPreviewUpdateConfig?.(draft);
				if (!save) return;
				if (autoKey && this.autoKeyEnabled && this.timelineCurrentTime > 0) {
					const baseConfig = this.getV2Motion()?.layers.find(candidate => candidate.id === layerId)?.spatial;
					if (baseConfig && autoKey.canRead && !autoKey.canRead(baseConfig)) {
						autoKey.write(draft, autoKey.read(baseConfig));
						this.showStatusMessage("Auto-Key de escala requiere una escala uniforme; ajusta los ejes en el Inspector.");
						this.spatialPreviewUpdateConfig?.(draft);
						range.value = numeric.value = String(get());
						return;
					}
					const base = baseConfig ? autoKey.read(baseConfig) : get();
					if (base !== clamped) {
						autoKey.write(draft, base);
						if (this.applyV2AutoKeySpatialProperty(layerId, autoKey.property, base, clamped, this.timelineCurrentTime)) {
							this.applyTimelineFrame(this.timelineCurrentTime);
							return;
						}
						autoKey.write(draft, base);
						this.spatialPreviewUpdateConfig?.(draft);
						range.value = numeric.value = String(base);
						return;
					}
				}
				commit();
			};
			range.oninput = () => update(range.value, false); range.onchange = () => commit(); numeric.oninput = () => update(numeric.value, false); numeric.onchange = () => update(numeric.value, true);
			row.append(range, numeric); wrap.appendChild(row); fields.appendChild(wrap);
		};
		const headingSmall = (title: string) => { const node = document.createElement("span"); node.textContent = title; node.style.cssText = `grid-column:1/-1;color:${StudioTokens.colors.textSecondary};font-size:10px;font-weight:700;margin-top:4px;`; fields.appendChild(node); };
		headingSmall("Extruir capa vectorial");
		const vectorLayers = composition.layers.filter(candidate => candidate.type === "vector" && candidate.id !== layerId);
		const extrudeSelect = document.createElement("select"); extrudeSelect.setAttribute("aria-label", "Capa vectorial para extruir");
		for (const [id, label] of [["", "Ninguna"], ...vectorLayers.map(candidate => [candidate.id, candidate.id] as [string, string])]) { const option = document.createElement("option"); option.value = id; option.textContent = label; extrudeSelect.appendChild(option); }
		extrudeSelect.value = draft.extrude?.vectorLayerId ?? "";
		extrudeSelect.onchange = () => { draft.extrude = extrudeSelect.value ? { vectorLayerId: extrudeSelect.value, depth: draft.extrude?.depth ?? 0.5, bevel: draft.extrude?.bevel ?? 0, size: draft.extrude?.size ?? 4 } : undefined; commit(); };
		const extrudeLabel = document.createElement("label"); extrudeLabel.textContent = "Capa vectorial"; extrudeLabel.style.cssText = labelStyle; extrudeLabel.appendChild(extrudeSelect); fields.appendChild(extrudeLabel);
		if (draft.extrude) {
			number("Profundidad", 0.02, 4, 0.02, () => draft.extrude!.depth, value => { draft.extrude!.depth = value; });
			number("Bisel", 0, 0.3, 0.01, () => draft.extrude!.bevel ?? 0, value => { draft.extrude!.bevel = value; });
			number("Tamaño", 0.5, 20, 0.1, () => draft.extrude!.size ?? 4, value => { draft.extrude!.size = value; });
		}
		headingSmall("Modelo 3D");
		const modelSelectWrap = document.createElement("label"); modelSelectWrap.textContent = "Recurso MODEL"; modelSelectWrap.style.cssText = labelStyle;
		const modelSelect = document.createElement("select"); modelSelect.setAttribute("aria-label", "Modelo 3D"); modelSelect.style.cssText = `background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:5px;border-radius:4px;`;
		const noneOption = document.createElement("option"); noneOption.value = ""; noneOption.textContent = "Ninguno (primitiva)"; modelSelect.appendChild(noneOption);
		if (draft.model) { const existing = document.createElement("option"); existing.value = draft.model.assetId; existing.textContent = `Modelo actual (${draft.model.assetId})`; modelSelect.appendChild(existing); }
		modelSelect.value = draft.model?.assetId ?? "";
		const assetLoad = document.createElement("option"); assetLoad.disabled = true; assetLoad.textContent = "Cargando biblioteca…"; modelSelect.appendChild(assetLoad);
		modelSelectWrap.appendChild(modelSelect); fields.appendChild(modelSelectWrap);
		const modelNotice = document.createElement("span"); modelNotice.textContent = "Al elegir un modelo, las instancias se fijan en 1. Máximo 4 modelos GLB por composición."; modelNotice.style.cssText = `grid-column:1/-1;font-size:10px;line-height:1.35;color:${StudioTokens.colors.textSecondary};`; fields.appendChild(modelNotice);
		void listAssets("all", "MODEL").then(assets => {
			assetLoad.remove();
			for (const asset of assets) {
				const labelText = `${asset.name}${asset.visibility === "PUBLIC" ? " · Público" : " · Propio"}`;
				const currentOption = [...modelSelect.options].find(option => option.value === asset.id);
				if (currentOption) { currentOption.textContent = labelText; continue; }
				const option = document.createElement("option"); option.value = asset.id; option.textContent = labelText; modelSelect.appendChild(option);
			}
		}).catch(() => { assetLoad.textContent = "No se pudo cargar la biblioteca"; });
		modelSelect.onchange = () => {
			if (!modelSelect.value) { draft = applySpatialModel(draft, null); commit(); this.updatePropertiesPanel(); return; }
			const modelCount = composition.layers.filter(candidate => candidate.id !== layerId && candidate.spatial?.model).length;
			if (modelCount >= 4) { error.textContent = "Esta composición ya tiene 4 modelos GLB; quita uno antes de añadir otro."; modelSelect.value = draft.model?.assetId ?? ""; return; }
			draft = applySpatialModel(draft, { assetId: modelSelect.value, height: draft.model?.height ?? 2 });
			if (commit()) this.updatePropertiesPanel();
		};
		if (draft.model) {
			number("Altura del modelo", 0.1, 10, 0.1, () => draft.model?.height ?? 2, value => { if (draft.model) draft.model.height = value; });
			const animationWrap = document.createElement("label"); animationWrap.textContent = "Animación GLB"; animationWrap.style.cssText = labelStyle;
			const animationSelect = document.createElement("select"); animationSelect.setAttribute("aria-label", "Animación GLB"); animationSelect.style.cssText = modelSelect.style.cssText;
			const noAnimation = document.createElement("option"); noAnimation.value = ""; noAnimation.textContent = "Sin animación"; animationSelect.appendChild(noAnimation);
			if (draft.model.animation) { const selected = document.createElement("option"); selected.value = draft.model.animation; selected.textContent = draft.model.animation; animationSelect.appendChild(selected); }
			animationSelect.value = draft.model.animation ?? ""; animationWrap.appendChild(animationSelect); fields.appendChild(animationWrap);
			void readSpatialModelClipNames(draft.model.assetId).then(names => {
				if (!animationSelect.isConnected || this.getV2Motion()?.layers.find(candidate => candidate.id === layerId)?.spatial?.model?.assetId !== draft.model?.assetId) return;
				const oldValue = animationSelect.value;
				for (const name of names) { if ([...animationSelect.options].some(option => option.value === name)) continue; const option = document.createElement("option"); option.value = name; option.textContent = name; animationSelect.appendChild(option); }
				animationSelect.value = names.includes(oldValue) ? oldValue : "";
				if (oldValue && !names.includes(oldValue)) { draft.model!.animation = undefined; commit(); }
			}).catch(() => { const option = document.createElement("option"); option.disabled = true; option.textContent = "No se pudieron leer los clips del GLB"; animationSelect.appendChild(option); });
			animationSelect.onchange = () => { if (!draft.model) return; if (animationSelect.value) draft.model.animation = animationSelect.value; else delete draft.model.animation; commit(); };
		}
		select("Primitiva", ["box", "sphere", "torus", "cylinder", "cone", "icosahedron", "octahedron", "dodecahedron", "capsule", "plane", "ring", "torusKnot"], () => draft.primitive, (value) => { draft.primitive = value; }, { box: "Caja", sphere: "Esfera", torus: "Toro", cylinder: "Cilindro", cone: "Cono", icosahedron: "Icosaedro", octahedron: "Octaedro", dodecahedron: "Dodecaedro", capsule: "Cápsula", plane: "Plano", ring: "Anillo", torusKnot: "Nudo toroidal" });
		const spatialLayers = composition.layers.filter(candidate => candidate.spatial);
		const spatialById = new Map(spatialLayers.map(candidate => [candidate.id, candidate]));
		const descendantDepth = (id: string): number => Math.max(0, ...spatialLayers.filter(candidate => candidate.spatial?.parent === id).map(candidate => 1 + descendantDepth(candidate.id)));
		const parentDepth = (id: string): number => {
			let depth = 0, ancestor = spatialById.get(id)?.spatial?.parent;
			const seen = new Set<string>([id]);
			while (ancestor && !seen.has(ancestor)) { seen.add(ancestor); depth++; ancestor = spatialById.get(ancestor)?.spatial?.parent; }
			return depth;
		};
		const spatialParentIds = spatialLayers.filter(candidate => {
			if (!candidate.spatial || candidate.id === layerId) return false;
			let ancestor: string | undefined = candidate.spatial.parent;
			const seen = new Set<string>();
			while (ancestor && !seen.has(ancestor)) {
				if (ancestor === layerId) return false;
				seen.add(ancestor);
				ancestor = composition.layers.find(item => item.id === ancestor)?.spatial?.parent;
			}
			return parentDepth(candidate.id) + 1 + descendantDepth(layerId) <= MOTION_SPATIAL_MAX_DEPTH;
		}).map(candidate => candidate.id);
		select("Padre espacial", ["ninguno", ...spatialParentIds], () => draft.parent ?? "ninguno", value => { if (value === "ninguno") delete draft.parent; else draft.parent = value; });
		headingSmall("Pivote local · origen de rotación y escala");
		for (const [index, axis] of ["X", "Y", "Z"].entries()) number(`Pivote ${axis}`, -20, 20, 0.1, () => draft.pivot?.[index] ?? 0, value => { (draft.pivot ||= [0, 0, 0])[index] = value; });
		select("Material", ["titanium", "ceramic", "cyan", "amber"], () => draft.material, (value) => { draft.material = value; });
		headingSmall("Apariencia del material");
		const presetAppearance = {
			titanium: { color: "#9cc9d6", emissive: "#183d4a", metalness: 0.72, roughness: 0.28 },
			ceramic: { color: "#e6e4dc", emissive: "#18222a", metalness: 0.12, roughness: 0.3 },
			cyan: { color: "#36dff2", emissive: "#0b6178", metalness: 0.55, roughness: 0.22 },
			amber: { color: "#ffa35c", emissive: "#71350e", metalness: 0.45, roughness: 0.26 },
		}[draft.material];
		const materialColor = (label: string, key: "color" | "emissive", fallback: string) => {
			const wrap = document.createElement("label"); wrap.textContent = label; wrap.style.cssText = labelStyle;
			const input = document.createElement("input"); input.type = "color"; input.value = draft.materialOptions?.[key] ?? fallback; input.setAttribute("aria-label", label);
			input.onchange = () => {
				if (key === "color" && this.autoKeyEnabled && this.timelineCurrentTime > 0) {
					const baseConfig = this.getV2Motion()?.layers.find(candidate => candidate.id === layerId)?.spatial;
					const base = baseConfig?.materialOptions?.color ?? fallback;
					(draft.materialOptions ||= {}).color = base;
					if (this.applyV2AutoKeySpatialProperty(layerId, "spatialMaterialColor", base, input.value, this.timelineCurrentTime)) {
						this.applyTimelineFrame(this.timelineCurrentTime);
						return;
					}
					input.value = base;
					return;
				}
				(draft.materialOptions ||= {})[key] = input.value;
				commit();
			};
			wrap.append(input); fields.append(wrap);
		};
		materialColor("Color", "color", presetAppearance.color);
		materialColor("Emisión", "emissive", presetAppearance.emissive);
		for (const [label, key, max, step, defaultValue] of [["Metal", "metalness", 1, 0.01, presetAppearance.metalness], ["Rugosidad", "roughness", 1, 0.01, presetAppearance.roughness], ["Brillo emitido", "emissiveIntensity", 3, 0.05, 1], ["Opacidad", "opacity", 1, 0.01, 1]] as const) {
			const property = { metalness: "spatialMetalness", roughness: "spatialRoughness", emissiveIntensity: "spatialEmissiveIntensity", opacity: "spatialMaterialOpacity" }[key];
			number(label, 0, max, step, () => draft.materialOptions?.[key] ?? defaultValue, value => { (draft.materialOptions ||= {})[key] = value; }, {
				property,
				read: config => config.materialOptions?.[key] ?? defaultValue,
				write: (config, value) => { (config.materialOptions ||= {})[key] = value; },
			});
		}
		headingSmall("Escena completa · cámara e iluminación");
		let sceneDraft = structuredClone(composition.spatialScene ?? { camera: { position: [0, 3.5, 14] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 42 }, lighting: layer.spatial.lighting });
		sceneDraft.camera ??= { position: [0, 3.5, 14], target: [0, 0, 0], fov: 42 };
		const commitScene = () => { if (this.applyMotionEdit(comp => { comp.spatialScene = structuredClone(sceneDraft); }, error)) this.updateCanvas(); };
		const rigDefaults = () => {
			const palette = { studio: ["#9eb5c9", "#e0efff", "#ffbd8a"], cool: ["#82a6cc", "#71e9ff", "#417aff"], warm: ["#c9a184", "#ffd4a3", "#ff754c"] }[sceneDraft.lighting ?? "studio"];
			return { ambientIntensity: 1.15, keyIntensity: 2.8, fillIntensity: 14, keyPosition: [4, 7, 5] as [number, number, number], fillPosition: [-4, 1, -2] as [number, number, number], ambientColor: palette[0]!, keyColor: palette[1]!, fillColor: palette[2]!, ...sceneDraft.lightingRig };
		};
		const lightWrap = document.createElement("label"); lightWrap.textContent = "Iluminación global"; lightWrap.style.cssText = labelStyle;
		const lightSelect = document.createElement("select"); lightSelect.setAttribute("aria-label", "Iluminación global");
		for (const value of ["studio", "cool", "warm"] as const) { const option = document.createElement("option"); option.value = value; option.textContent = value; lightSelect.append(option); }
		lightSelect.value = sceneDraft.lighting ?? "studio"; lightSelect.onchange = () => { sceneDraft.lighting = lightSelect.value as "studio" | "cool" | "warm"; commitScene(); };
		lightWrap.append(lightSelect); fields.append(lightWrap);
		const sceneNumber = (label: string, min: number, max: number, step: number, property: string, read: () => number, write: (value: number) => void) => {
			const wrap = document.createElement("label"); wrap.textContent = label; wrap.style.cssText = labelStyle;
			const input = document.createElement("input"); input.type = "number"; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(read()); input.setAttribute("aria-label", label);
			input.style.cssText = `width:100%;box-sizing:border-box;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:4px;border-radius:4px;font-size:10px;`;
			input.onchange = () => {
				const value = Number(input.value); if (!Number.isFinite(value)) return;
				const bounded = Math.min(max, Math.max(min, value));
				if (this.autoKeyEnabled && this.timelineCurrentTime > 0 && bounded !== read()) {
					const keyed = property.startsWith("scene") ? this.applyV2AutoKeyLighting(property, read(), bounded, this.timelineCurrentTime) : this.applyV2AutoKeyCamera(property, read(), bounded, this.timelineCurrentTime);
					if (keyed) this.applyTimelineFrame(this.timelineCurrentTime);
					else input.value = String(read());
				} else { write(bounded); input.value = String(read()); commitScene(); }
			};
			wrap.append(input); fields.append(wrap);
		};
		for (const [index, axis] of ["X", "Y", "Z"].entries()) sceneNumber(`Cámara ${axis}`, -30, 30, 0.1, `cameraPosition${axis}`, () => sceneDraft.camera!.position[index]!, value => { sceneDraft.camera!.position[index] = value; });
		for (const [index, axis] of ["X", "Y", "Z"].entries()) sceneNumber(`Objetivo ${axis}`, -30, 30, 0.1, `cameraTarget${axis}`, () => sceneDraft.camera!.target[index]!, value => { sceneDraft.camera!.target[index] = value; });
		sceneNumber("Campo de visión", 20, 90, 1, "cameraFov", () => sceneDraft.camera!.fov, value => { sceneDraft.camera!.fov = value; });
		headingSmall("Luces · intensidad, posición y color");
		for (const [label, prop, min, max, step] of [["Luz ambiente · intensidad", "sceneAmbientIntensity", 0, 4, .05], ["Luz principal · intensidad", "sceneKeyIntensity", 0, 8, .05], ["Luz de relleno · intensidad", "sceneFillIntensity", 0, 40, .1]] as const) {
			const rigProp = prop === "sceneAmbientIntensity" ? "ambientIntensity" : prop === "sceneKeyIntensity" ? "keyIntensity" : "fillIntensity";
			sceneNumber(label, min, max, step, prop, () => rigDefaults()[rigProp], value => { const rig = sceneDraft.lightingRig ||= {}; rig[rigProp] = value; });
		}
		for (const [kind, label] of [["key", "Luz principal"], ["fill", "Luz de relleno"]] as const) for (const [index, axis] of ["X", "Y", "Z"].entries()) {
			const field = kind === "key" ? "keyPosition" : "fillPosition";
			const property = `scene${kind === "key" ? "Key" : "Fill"}Position${axis}`;
			sceneNumber(`${label} · ${axis}`, -20, 20, .1, property, () => rigDefaults()[field][index]!, value => { (sceneDraft.lightingRig ||= {})[field] = [...rigDefaults()[field]] as [number, number, number]; sceneDraft.lightingRig[field]![index] = value; });
		}
		for (const [kind, label] of [["ambient", "Luz ambiente"], ["key", "Luz principal"], ["fill", "Luz de relleno"]] as const) {
			const field = `${kind}Color` as "ambientColor" | "keyColor" | "fillColor";
			const property = `scene${kind === "ambient" ? "Ambient" : kind === "key" ? "Key" : "Fill"}Color`;
			const wrap = document.createElement("label"); wrap.textContent = `${label} · color`; wrap.style.cssText = labelStyle;
			const input = document.createElement("input"); input.type = "color"; input.value = rigDefaults()[field]; input.setAttribute("aria-label", `${label} · color`); input.style.cssText = "width:100%;height:26px;background:transparent;border:0;padding:0;";
			input.onchange = () => {
				const base = rigDefaults()[field];
				if (this.autoKeyEnabled && this.timelineCurrentTime > 0 && input.value !== base) {
					if (this.applyV2AutoKeyLighting(property, base, input.value, this.timelineCurrentTime)) this.applyTimelineFrame(this.timelineCurrentTime);
					else input.value = base;
				} else { (sceneDraft.lightingRig ||= {})[field] = input.value; commitScene(); }
			};
			wrap.append(input); fields.append(wrap);
		}
		headingSmall("Dimensiones");
		for (const [i, axis] of ["X", "Y", "Z"].entries()) number(`Tamaño ${axis}`, 0.05, 5, 0.01, () => draft.dimensions[i]!, (value) => { draft.dimensions[i] = value; });
		headingSmall("Transformación · posición / rotación / escala");
		for (const [i, axis] of ["X", "Y", "Z"].entries()) number(`Posición ${axis}`, -20, 20, 0.1, () => draft.position[i]!, (value) => { draft.position[i] = value; }, {
			property: `spatial${axis}`, read: config => config.position[i]!, write: (config, value) => { config.position[i] = value; },
		});
		for (const [i, axis] of ["X", "Y", "Z"].entries()) number(`Rotación ${axis}°`, -720, 720, 1, () => draft.rotation[i]!, (value) => { draft.rotation[i] = value; }, {
			property: `spatialRotation${axis}`, read: config => config.rotation[i]!, write: (config, value) => { config.rotation[i] = value; },
		});
		for (const [i, axis] of ["X", "Y", "Z"].entries()) number(`Escala ${axis}`, 0.01, 8, 0.05, () => draft.scale[i]!, (value) => { draft.scale[i] = value; }, {
			property: "spatialScale",
			read: config => config.scale[0],
			write: (config, value) => { config.scale = [value, value, value]; },
			canRead: config => config.scale.every(value => Math.abs(value - config.scale[0]) <= .001),
		});
		headingSmall("Instancias · hasta 64 por pieza; 256 en total");
		select("Distribución", ["ring", "helix", "line", "grid", "spiral", "sphere", "scatter", "path"], () => draft.instances.distribution, (value) => { draft.instances.distribution = value; if (value === "path" && !draft.instances.path) draft.instances.path = [[-4, 0, 0], [4, 0, 0]]; });
		const paletteHeading = document.createElement("strong"); paletteHeading.textContent = "Paleta por instancia"; paletteHeading.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`; fields.append(paletteHeading);
		const palette = draft.instances.palette ?? { colors: ["#ffffff", "#40cfff"], mode: "cycle" as const };
		const paletteMode = document.createElement("select"); paletteMode.setAttribute("aria-label", "Modo de paleta");
		for (const mode of ["cycle", "gradient", "random"] as const) { const option = document.createElement("option"); option.value = mode; option.textContent = mode === "cycle" ? "Ciclo" : mode === "gradient" ? "Gradiente" : "Aleatorio"; paletteMode.append(option); }
		paletteMode.value = palette.mode; paletteMode.onchange = () => { draft.instances.palette = { ...palette, mode: paletteMode.value as typeof palette.mode }; commit(); }; fields.append(paletteMode);
		const colorsRow = document.createElement("div"); colorsRow.style.cssText = "display:flex;gap:3px;align-items:center";
		const drawPalette = () => { colorsRow.replaceChildren(); (draft.instances.palette ?? palette).colors.forEach((color, index) => { const input = document.createElement("input"); input.type = "color"; input.value = color; input.setAttribute("aria-label", `Color de paleta ${index + 1}`); input.onchange = () => { const current = draft.instances.palette ?? structuredClone(palette); current.colors[index] = input.value; draft.instances.palette = current; commit(); }; colorsRow.append(input); });
			const add = document.createElement("button"); add.type = "button"; add.textContent = "+"; add.setAttribute("aria-label", "Añadir color"); add.disabled = (draft.instances.palette ?? palette).colors.length >= 6; add.onclick = () => { const current = draft.instances.palette ?? structuredClone(palette); current.colors.push("#ffffff"); draft.instances.palette = current; commit(); drawPalette(); };
			const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "−"; remove.setAttribute("aria-label", "Quitar color"); remove.disabled = (draft.instances.palette ?? palette).colors.length <= 2; remove.onclick = () => { const current = draft.instances.palette ?? structuredClone(palette); current.colors.pop(); draft.instances.palette = current; commit(); drawPalette(); }; colorsRow.append(add, remove); };
		drawPalette(); fields.append(colorsRow);
		const paletteNote = document.createElement("small"); paletteNote.textContent = "El color multiplica el material; funciona mejor con un material claro. No afecta a capas con modelo."; paletteNote.style.cssText = `color:${StudioTokens.colors.textSecondary};font-size:9px;`; fields.append(paletteNote);
		if (draft.instances.distribution === "path") {
			const pathTitle = document.createElement("strong"); pathTitle.textContent = "Trayectoria · puntos XYZ"; pathTitle.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`; fields.append(pathTitle);
			const presets: Record<string, [number, number, number][]> = {
				S: [[-5, 3, 0], [-3, 0, 0], [0, -3, 0], [3, 0, 0], [5, 3, 0]],
				Ola: [[-5, 0, 0], [-3, 2, 0], [-1, -2, 0], [1, 2, 0], [3, -2, 0], [5, 0, 0]],
				"Espiral plana": [[0, 0, 0], [1, 1, 0], [0, 3, 0], [-3, 3, 0], [-4, -1, 0], [2, -4, 0]],
			};
			const points = draft.instances.path ?? [[-4, 0, 0], [4, 0, 0]] as [number, number, number][];
			const pathRows = document.createElement("div"); pathRows.style.cssText = "display:flex;flex-direction:column;gap:3px;";
			const redrawPath = () => { pathRows.replaceChildren(); points.forEach((point, index) => { const row = document.createElement("div"); row.style.cssText = "display:grid;grid-template-columns:24px repeat(3,1fr);gap:3px;align-items:center"; const label = document.createElement("span"); label.textContent = String(index + 1); row.append(label); (["x", "y", "z"] as const).forEach((axis, i) => { const input = document.createElement("input"); input.type = "number"; input.min = "-50"; input.max = "50"; input.step = "0.1"; input.value = String(point[i]); input.setAttribute("aria-label", `Punto ${index + 1} ${axis}`); input.onchange = () => { point[i] = Math.max(-50, Math.min(50, Number(input.value))); draft.instances.path = structuredClone(points); commit(); }; row.append(input); }); const del = document.createElement("button"); del.type = "button"; del.textContent = "×"; del.disabled = points.length <= 2; del.setAttribute("aria-label", `Quitar punto ${index + 1}`); del.onclick = () => { points.splice(index, 1); draft.instances.path = structuredClone(points); redrawPath(); commit(); }; row.append(del); pathRows.append(row); }); };
			redrawPath(); fields.append(pathRows);
			const pathActions = document.createElement("div"); pathActions.style.cssText = "display:flex;gap:4px;flex-wrap:wrap";
			const addPoint = document.createElement("button"); addPoint.type = "button"; addPoint.textContent = "Añadir punto"; addPoint.disabled = points.length >= 16; addPoint.onclick = () => { const last = points[points.length - 1]!; points.push([last[0] + 1, last[1], last[2]]); draft.instances.path = structuredClone(points); redrawPath(); commit(); }; pathActions.append(addPoint);
			for (const [name, preset] of Object.entries(presets)) { const button = document.createElement("button"); button.type = "button"; button.textContent = name; button.onclick = () => { points.splice(0, points.length, ...structuredClone(preset)); draft.instances.path = structuredClone(points); redrawPath(); commit(); }; pathActions.append(button); }
			fields.append(pathActions);
		}
		number("Cantidad", 1, draft.model ? 1 : MOTION_LIMITS.spatialInstancesPerLayer, 1, () => draft.instances.count, (value) => { draft.instances.count = value; });
		number("Radio", 0, 20, 0.1, () => draft.instances.radius, (value) => { draft.instances.radius = value; }, {
			property: "spatialRadius", read: config => config.instances.radius, write: (config, value) => { config.instances.radius = value; },
		});
		number("Columnas", 1, 32, 1, () => draft.instances.columns ?? Math.ceil(Math.sqrt(draft.instances.count)), (value) => { draft.instances.columns = value; });
		number("Espaciado", 0.05, 20, 0.05, () => draft.instances.spacing ?? 1, (value) => { draft.instances.spacing = value; });
		number("Variación de escala", 0, 1, 0.05, () => draft.instances.variation?.scale ?? 0, (value) => { draft.instances.variation = { ...draft.instances.variation, scale: value }; });
		number("Variación de rotación · °", 0, 180, 1, () => draft.instances.variation?.rotation ?? 0, (value) => { draft.instances.variation = { ...draft.instances.variation, rotation: value }; });
		number("Variación de posición", 0, 5, 0.1, () => draft.instances.variation?.offset ?? 0, (value) => { draft.instances.variation = { ...draft.instances.variation, offset: value }; });
		number("Desfase · ms", 0, 200, 1, () => draft.instances.staggerMs, (value) => { draft.instances.staggerMs = value; });
		number("Semilla", 0, 2 ** 31 - 1, 1, () => draft.instances.seed, (value) => { draft.instances.seed = value; });
		const actions = document.createElement("div"); actions.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
		const preview = document.createElement("button"); preview.type = "button"; preview.textContent = "Previsualizar 3D"; preview.onclick = () => { void this.openSpatialMotionStudio(layerId); };
		const reset = document.createElement("button"); reset.type = "button"; reset.textContent = "Restablecer"; reset.onclick = () => {
			draft = this.defaultSpatialMotionConfig();
			if (this.applyMotionEdit((comp) => { const selected = comp.layers.find((candidate) => candidate.id === layerId); if (selected) selected.spatial = structuredClone(draft); }, error, { rerenderInspector: true })) { this.spatialPreviewUpdateConfig?.(draft); this.updateCanvas(); }
		};
		actions.append(preview, reset);
		section.append(fields, error, actions);
		return section;
	}

	private async openSpatialMotionStudio(layerId: string): Promise<void> {
		let composition = this.getV2Motion();
		let layer = composition?.layers.find((candidate) => candidate.id === layerId);
		if (!composition || !layer || (layer.type !== "vector" && layer.type !== "spatial") || !layer.spatial) return;
		this.closeSpatialMotionPreview();
		const dialog = document.createElement("dialog");
		dialog.setAttribute("aria-label", "Vista previa espacial de Viper Motion");
		dialog.style.cssText = `width:min(1120px,96vw);max-height:94vh;padding:14px;background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.accentBorder};border-radius:${StudioTokens.radii.lg};box-shadow:0 24px 80px rgba(0,0,0,.62);`;
		const header = document.createElement("div");
		header.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;";
		const title = document.createElement("strong"); title.textContent = `Vista previa 3D · ${layerId}`;
		const close = document.createElement("button"); close.type = "button"; close.textContent = "Cerrar"; close.style.cssText = "padding:6px 10px;cursor:pointer;";
		header.append(title, close);
		const body = document.createElement("div"); body.style.cssText = "display:flex;flex-direction:column;gap:10px;min-height:390px;max-height:76vh;";
		const host = document.createElement("div");
		host.setAttribute("aria-label", "Vista previa espacial aislada");
		host.style.cssText = "min-height:360px;overflow:hidden;border:1px solid rgba(79,217,237,.25);border-radius:10px;background:#050a10;";
		const note = document.createElement("p"); note.textContent = "Edita los parámetros en el Inspector. Esta cámara solo afecta a la vista del editor; la escena y los controles del juego quedan aislados."; note.style.cssText = `margin:0;color:${StudioTokens.colors.textSecondary};font-size:10px;line-height:1.4;`;
		const transport = document.createElement("div"); transport.style.cssText = "display:grid;grid-template-columns:auto auto 1fr;align-items:center;gap:6px;";
		const playPause = document.createElement("button"); playPause.type = "button"; playPause.textContent = "Pausar";
		const restart = document.createElement("button"); restart.type = "button"; restart.textContent = "Reiniciar";
		const scrub = document.createElement("input"); scrub.type = "range"; scrub.min = "0"; scrub.value = "0"; scrub.setAttribute("aria-label", "Tiempo de Spatial Motion");
		transport.append(playPause, restart, scrub);
		let updatePreviewCamera: (azimuth: number, elevation: number) => void = () => {};
		let cameraAzimuth = 0, cameraElevation = 28;
		const viewControls = document.createElement("div"); viewControls.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:640px;";
		const cameraControl = (label: string, min: number, max: number, read: () => number, write: (value: number) => void) => {
			const wrap = document.createElement("label"); wrap.textContent = `${label} · cámara del editor`; wrap.style.cssText = `display:flex;flex-direction:column;gap:3px;color:${StudioTokens.colors.textSecondary};font-size:10px;`;
			const range = document.createElement("input"); range.type = "range"; range.min = String(min); range.max = String(max); range.step = "1"; range.value = String(read()); range.setAttribute("aria-label", `${label} de vista`);
			range.oninput = () => { write(Number(range.value)); updatePreviewCamera(cameraAzimuth, cameraElevation); };
			wrap.appendChild(range); viewControls.appendChild(wrap);
		};
		cameraControl("Azimut", -180, 180, () => cameraAzimuth, (value) => { cameraAzimuth = value; });
		cameraControl("Elevación", -60, 60, () => cameraElevation, (value) => { cameraElevation = value; });
		body.append(note, transport, viewControls, host);
		dialog.append(header, body);
		document.body.appendChild(dialog);
		this.spatialPreviewDialog = dialog;
		close.onclick = () => dialog.close();
		dialog.addEventListener("close", () => {
			this.spatialPreviewRenderer?.dispose();
			this.spatialPreviewRenderer = null;
			this.spatialPreviewUpdateConfig = null;
			dialog.remove();
			if (this.spatialPreviewDialog === dialog) this.spatialPreviewDialog = null;
		}, { once: true });
		dialog.showModal();
		try {
			const { attachSpatialMotionPrototype } = await import("./studio/SpatialMotionPrototype");
			if (dialog !== this.spatialPreviewDialog || !dialog.open) return;
			const latestMotion = this.getV2Motion();
			if (!latestMotion) return;
			const renderer = createMotionRenderer(latestMotion, {
				context: this.motionContext, mode: "preview", variables: this.getSampleMotionVariables(), reducedMotion: false,
				playAudio: true,
				previewTimelineExtension: (timeline, liveComposition, phases) => {
					const liveLayer = liveComposition.layers.find((candidate) => candidate.id === layerId);
					const liveConfig = liveLayer?.spatial ?? this.defaultSpatialMotionConfig();
					const spatialTracks = liveComposition.timeline.filter((track) => track.target === layerId || track.targets?.includes(layerId));
					const extension = attachSpatialMotionPrototype(host, timeline, { config: liveConfig, layerId, composition: liveComposition, tracks: spatialTracks, phases });
					this.spatialPreviewUpdateConfig = extension.updateConfig ?? null;
					updatePreviewCamera = extension.updateCamera ?? (() => {});
					return extension;
				},
			});
			renderer.element.style.visibility = "hidden";
			this.spatialPreviewRenderer = renderer;
			dialog.appendChild(renderer.element);
			renderer.start();
			const preview = renderer.preview;
			if (preview) {
				scrub.max = String(preview.duration);
				playPause.onclick = () => { if (preview.playing) preview.pause(); else preview.play(); };
				restart.onclick = () => preview.restart();
				scrub.oninput = () => preview.seek(Number(scrub.value));
				preview.onUpdate((time, playing) => { scrub.value = String(time); playPause.textContent = playing ? "Pausar" : "Reproducir"; });
			}
		} catch (error) {
			note.textContent = `WebGL no disponible. Puedes seguir editando y guardar la composición: ${error instanceof Error ? error.message : "falló la inicialización"}`;
		}
	}

	private closeSpatialMotionPreview(): void {
		if (this.spatialPreviewDialog?.open) this.spatialPreviewDialog.close();
		else {
			this.spatialPreviewRenderer?.dispose();
			this.spatialPreviewRenderer = null;
			this.spatialPreviewDialog?.remove();
			this.spatialPreviewDialog = null;
		}
	}

	public addKeyframe(elemId: string, property: string, value: any) {
		if (this.getV2Motion()) return;
		const elem = this.screen.elements?.find((e) => e.id === elemId);
		if (!elem) return;
		if (!elem.keyframes) elem.keyframes = [];

		const time = this.timelineCurrentTime;
		const existing = elem.keyframes.find((k) => k.time === time);
		const curve = this.graphEditor ? this.graphEditor.getCurve() : this.activeCurve;

		if (existing) {
			(existing as any)[property] = value;
			if (!existing.bezierCurve) existing.bezierCurve = [...curve];
		} else {
			const kf: DeathScreenKeyframe = {
				time,
				easing: "cubicBezier",
				bezierCurve: [...curve],
			};
			(kf as any)[property] = value;
			elem.keyframes.push(kf);
			elem.keyframes.sort((a, b) => a.time - b.time);
		}
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateTimelineDock();
	}

	public deleteSelectedKeyframe() {
		if (this.getV2Motion()) {
			this.deleteSelectedMotionTrack();
			return;
		}
		if (!this.selectedKeyframeInfo) return;
		const elem = this.screen.elements?.find((e) => e.id === this.selectedKeyframeInfo?.elemId);
		if (elem && elem.keyframes) {
			elem.keyframes.splice(this.selectedKeyframeInfo.keyframeIdx, 1);
			this.selectedKeyframeInfo = null;
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateTimelineDock();
		}
	}

	/**
	 * Sound of the Studio timeline. The canvas preview is seeked by the Studio's own clock, so the cues follow that
	 * clock through the shared scheduler (MotionAudioCues.connectPreview): Play from the start sounds, scrubbing and
	 * pausing silence it. Rebuilt only when the cues change.
	 */
	private timelineAudio: { key: string; cues: MotionAudioCues; emit: (time: number, playing: boolean) => void; disconnect: () => void } | null = null;

	private syncTimelineAudio(motion: MotionComposition, time: number, phases: Record<MotionTrackPhase, { start: number }>): void {
		const key = JSON.stringify(motion.audio ?? []);
		if (this.timelineAudio?.key !== key) {
			this.disposeTimelineAudio();
			if (!motion.audio?.length) return;
			const cues = new MotionAudioCues(motion.audio, (assetId) => getAssetFileBlob(assetId).then((blob) => URL.createObjectURL(blob)));
			let listener: ((time: number, playing: boolean) => void) | null = null;
			const disconnect = cues.connectPreview({ phases, onUpdate: (next) => { listener = next; return () => { listener = null; }; } });
			this.timelineAudio = { key, cues, emit: (t, playing) => listener?.(t, playing), disconnect };
		}
		this.timelineAudio?.emit(time, this.isPlayingSequence);
	}

	private disposeTimelineAudio(): void {
		this.timelineAudio?.disconnect();
		this.timelineAudio?.cues.dispose();
		this.timelineAudio = null;
	}

	public applyTimelineFrame(time: number) {
		this.timelineCurrentTime = time;
		this.canvasCubeScene?.seek(time, !this.isPlayingSequence);
		const v2Motion = this.getV2Motion();
		if (v2Motion) {
			if (time > 0 || this.isPlayingSequence) {
				if (!this.isCanvasAnimationView) {
					this.enterCanvasAnimationView(v2Motion);
				} else if (!this.isPlayingSequence && this.hiddenPreviewTimer === null) {
					const key = JSON.stringify(v2Motion);
					if (key !== this.canvasPreviewKey) {
						this.rebuildVisibleMotionPreview(v2Motion, key);
					}
				}
				const preview = this.canvasPreviewRenderer?.preview;
				if (preview) {
					preview.seek(Math.min(time, preview.duration));
					this.syncTimelineAudio(v2Motion, time, preview.phases);
				}
			} else {
				this.timelineAudio?.emit(time, false);
				this.exitCanvasAnimationView();
			}
			return;
		}
		if (this.isCanvasAnimationView || this.canvasPreviewRenderer) {
			this.exitCanvasAnimationView();
		}
		const elems = this.screen.elements || [];
		elems.forEach((elem) => {
			const dom = this.canvasEl?.querySelector(`[data-element-id="${elem.id}"]`) as HTMLElement;
			if (!dom) return;

			if (!elem.keyframes || elem.keyframes.length === 0) return;

			const kfs = [...elem.keyframes].sort((a, b) => a.time - b.time);
			let targetOpacity = elem.style?.opacity ?? 1;
			let targetX = elem.x;
			let targetY = elem.y;
			let targetScale = elem.style?.scaleX ?? 1;
			let targetRot = elem.style?.rotation ?? 0;

			if (time <= kfs[0].time) {
				const k0 = kfs[0];
				if (k0.opacity !== undefined) targetOpacity = k0.opacity;
				if (k0.x !== undefined) targetX = k0.x;
				if (k0.y !== undefined) targetY = k0.y;
				if (k0.scale !== undefined) targetScale = k0.scale;
				if (k0.rotation !== undefined) targetRot = k0.rotation;
			} else if (time >= kfs[kfs.length - 1].time) {
				const kLast = kfs[kfs.length - 1];
				if (kLast.opacity !== undefined) targetOpacity = kLast.opacity;
				if (kLast.x !== undefined) targetX = kLast.x;
				if (kLast.y !== undefined) targetY = kLast.y;
				if (kLast.scale !== undefined) targetScale = kLast.scale;
				if (kLast.rotation !== undefined) targetRot = kLast.rotation;
			} else {
				let kA = kfs[0];
				let kB = kfs[kfs.length - 1];
				for (let i = 0; i < kfs.length - 1; i++) {
					if (time >= kfs[i].time && time <= kfs[i + 1].time) {
						kA = kfs[i];
						kB = kfs[i + 1];
						break;
					}
				}
				const segDuration = Math.max(1, kB.time - kA.time);
				const u = (time - kA.time) / segDuration;

				// Calculate progress using Bézier curve
				let p = u;
				if (this.graphEditor) {
					if (kB.bezierCurve) {
						const tempGraph = new StudioGraphEditor({ curve: kB.bezierCurve });
						p = tempGraph.evaluate(u);
					} else {
						p = this.graphEditor.evaluate(u);
					}
				}

				const aOp = kA.opacity ?? elem.style?.opacity ?? 1;
				const bOp = kB.opacity ?? elem.style?.opacity ?? 1;
				targetOpacity = aOp + (bOp - aOp) * p;

				const aX = kA.x ?? elem.x;
				const bX = kB.x ?? elem.x;
				targetX = aX + (bX - aX) * p;

				const aY = kA.y ?? elem.y;
				const bY = kB.y ?? elem.y;
				targetY = aY + (bY - aY) * p;

				const aSc = kA.scale ?? elem.style?.scaleX ?? 1;
				const bSc = kB.scale ?? elem.style?.scaleX ?? 1;
				targetScale = aSc + (bSc - aSc) * p;

				const aRot = kA.rotation ?? elem.style?.rotation ?? 0;
				const bRot = kB.rotation ?? elem.style?.rotation ?? 0;
				targetRot = aRot + (bRot - aRot) * p;
			}

			dom.style.opacity = String(targetOpacity);
			dom.style.left = `${targetX}%`;
			dom.style.top = `${targetY}%`;
			dom.style.transform = `translate(-50%, -50%) rotate(${targetRot}deg) scale(${targetScale})`;
		});
	}

	public playTimelineSequence() {
		this.isPlayingSequence = true;
		if (this.timelineCurrentTime >= this.timelineTotalDuration) this.timelineCurrentTime = 0;
		this.applyTimelineFrame(this.timelineCurrentTime);
		this.updateTimelineDock();

		const step = 33; // ~30 fps update
		if (this.timelineTimerId) clearInterval(this.timelineTimerId);

		this.timelineTimerId = window.setInterval(() => {
			this.timelineCurrentTime += step * this.playbackSpeed;
			if (this.timelineCurrentTime >= this.timelineTotalDuration) {
				if (this.isLooping) {
					this.timelineCurrentTime = 0;
				} else if (this.getV2Motion()) {
					this.timelineCurrentTime = this.timelineTotalDuration;
					this.pauseTimelineSequence();
					return;
				} else {
					this.stopTimelineSequence();
					return;
				}
			}
			this.applyTimelineFrame(this.timelineCurrentTime);
			const disp = this.timelineDockEl?.querySelector(".timeline-time-display");
			if (disp) {
				disp.textContent = `${(this.timelineCurrentTime / 1000).toFixed(2)}s / ${(this.timelineTotalDuration / 1000).toFixed(2)}s`;
			}
			const playhead = this.timelineDockEl?.querySelector(".timeline-playhead-line") as HTMLElement;
			if (playhead) {
				const visible = this.getTimelineWindow();
				if (this.timelineCurrentTime > visible.start + visible.duration) this.timelinePanMs = this.timelineCurrentTime - visible.duration * .85;
				else if (this.timelineCurrentTime < visible.start) this.timelinePanMs = this.timelineCurrentTime - visible.duration * .15;
				playhead.style.left = `${this.timelineTimePercent(this.timelineCurrentTime)}%`;
			}
		}, step);
	}

	public pauseTimelineSequence() {
		this.isPlayingSequence = false;
		if (this.timelineTimerId) clearInterval(this.timelineTimerId);
		this.timelineTimerId = null;
		this.applyTimelineFrame(this.timelineCurrentTime);
		this.updateTimelineDock();
	}

	public stopTimelineSequence() {
		this.isPlayingSequence = false;
		if (this.timelineTimerId) {
			clearInterval(this.timelineTimerId);
			this.timelineTimerId = null;
		}
		this.timelineCurrentTime = 0;
		this.applyTimelineFrame(0);
		this.updateCanvas();
		this.updateTimelineDock();
	}
	// --- 9. BOTTOM STATUS BAR PREMIUM ---
	private createStatusBar(): HTMLElement {
		this.statusBarEl = document.createElement("div");
		this.statusBarEl.className = "studio-status-bar";
		this.statusBarEl.style.cssText = `
			height: 24px;
			background: ${StudioTokens.colors.surface1};
			border-top: 1px solid ${StudioTokens.colors.borderSubtle};
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 0 12px;
			font-size: ${StudioTokens.typography.sizeXs};
			color: ${StudioTokens.colors.textMuted};
			user-select: none;
			z-index: 30;
		`;
		this.updateStatusBar();
		return this.statusBarEl;
	}

	private setStatusMessage(message: string, durationMs = 6000) {
		this.statusMessage = message;
		if (this.statusMessageTimer !== null) {
			clearTimeout(this.statusMessageTimer);
		}
		this.statusMessageTimer = setTimeout(() => {
			this.statusMessageTimer = null;
			this.statusMessage = null;
			if (this.statusBarEl?.isConnected) {
				this.updateStatusBar();
			}
		}, durationMs);
		this.updateStatusBar();
	}

	private updateStatusBar() {
		if (!this.statusBarEl) return;
		const selCount = this.selectedElementIds.size;
		const selName = selCount === 1 ? (this.getSelectedElements()[0]?.name || "") : `${selCount} elementos`;

		this.statusBarEl.textContent = "";

		const leftGroup = document.createElement("div");
		leftGroup.style.cssText = "display:flex; align-items:center; gap:12px; min-width:0; overflow:hidden;";

		const makeItem = (prefix: string, value: string, valueColor: string) => {
			const span = document.createElement("span");
			span.style.cssText = "white-space:nowrap;";
			span.append(prefix);
			const strong = document.createElement("strong");
			strong.style.color = valueColor;
			strong.textContent = value;
			span.appendChild(strong);
			return span;
		};

		leftGroup.append(
			makeItem("MODO: ", this.activeWorkspaceMode.toUpperCase(), StudioTokens.colors.accent),
			makeItem("HERRAMIENTA: ", this.activeCanvasTool === "select" ? "SELECCIÓN" : "MANO / PAN", "#fff"),
			makeItem("SELECCIONADO: ", selCount > 0 ? selName : "Ninguno", "#fff"),
		);

		if (this.statusMessage) {
			const notice = document.createElement("span");
			notice.setAttribute("role", "status");
			notice.style.cssText = `color:${StudioTokens.colors.warning}; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`;
			notice.textContent = this.statusMessage;
			notice.title = this.statusMessage;
			leftGroup.appendChild(notice);
		}

		const rightGroup = document.createElement("div");
		rightGroup.style.cssText = "display:flex; align-items:center; gap:12px; flex-shrink:0;";
		for (const text of [
			`ZOOM: ${Math.round(this.zoomLevel * 100)}%`,
			`DISPOSITIVO: ${this.previewDevice.toUpperCase()}`,
			`CAPAS: ${this.screen.elements?.length || 0}`,
		]) {
			const span = document.createElement("span");
			span.textContent = text;
			rightGroup.appendChild(span);
		}

		this.statusBarEl.append(leftGroup, rightGroup);
	}

	public updateSaveIndicator() {
		// The embedded and the expanded studio each have an indicator: update all of them.
		const indicators = Array.from(this.container?.querySelectorAll?.(".studio-save-indicator") ?? []);
		const pendingCode = Object.keys(this.collectCodeDrafts()).length > 0;
		for (const ind of indicators) {
			const status: { label: string; color: string; icon: StudioIconName; title: string } = this.isSaving
				? { label: "Guardando…", color: StudioTokens.colors.accent, icon: "save", title: "Guardando…" }
				: this.saveState === "error"
					? { label: "Error al guardar", color: StudioTokens.colors.danger, icon: "help", title: this.saveError || "Error al guardar" }
					: this.hasUnsavedChanges
						? { label: "Cambios sin guardar", color: StudioTokens.colors.warning, icon: "circle", title: "Cambios sin guardar" }
						: pendingCode
							? { label: "Código sin aplicar", color: StudioTokens.colors.warning, icon: "circle", title: "La composición aplicada se conserva; el código pendiente solo está en el borrador local." }
						: {
							label: this.savedVersion !== null ? "Guardado" : "Sin cambios pendientes",
							color: StudioTokens.colors.success,
							icon: "check",
							title: this.savedVersion !== null ? `Guardado en mapa v${this.savedVersion}` : "Sin cambios pendientes en esta sesión",
						};
			ind.textContent = "";
			const iconSpan = document.createElement("span");
			iconSpan.style.cssText = "display:inline-flex; align-items:center; flex-shrink:0;";
			iconSpan.innerHTML = renderStudioIcon(status.icon, 12, status.color);
			const textSpan = document.createElement("span");
			textSpan.textContent = status.label;
			ind.append(iconSpan, textSpan);
			ind.setAttribute("role", "status");
			(ind as HTMLElement).style.color = status.color;
			(ind as HTMLElement).title = status.title;
		}
		this.updateSaveButtons();
	}

	private updateSaveButtons() {
		if (!this.container) return;
		const saving = this.isSaving;
		this.container.querySelectorAll<HTMLButtonElement>(".studio-save-map-btn").forEach((button) => {
			button.disabled = saving;
			button.setAttribute("aria-busy", String(saving));
			const inTopBar = button.closest(".studio-top-bar") !== null;
			const compact = button.closest(".studio-quick-save") !== null;
			const label = this.isSaving ? "Guardando…"
				: this.saveState === "error" ? (inTopBar ? "Reintentar" : "Reintentar guardado")
					: inTopBar ? "Guardar" : "Guardar en mapa";
			const color = this.saveState === "error" ? StudioTokens.colors.danger : "#090b0e";
			const iconName: StudioIconName = this.isSaving
				? "save"
				: this.saveState === "saved" && this.savedVersion !== null
					? "check"
					: this.saveState === "error"
						? "help"
						: "save";
			button.textContent = "";
			const iconSpan = document.createElement("span");
			iconSpan.style.cssText = "display:inline-flex; align-items:center; flex-shrink:0;";
			iconSpan.innerHTML = renderStudioIcon(iconName, compact ? 14 : 13, color);
			const labelSpan = document.createElement("span");
			labelSpan.textContent = label;
			button.append(iconSpan, labelSpan);
		});
	}

	private async saveToMap() {
		await this.store.save();
	}

	/** Hides the studio, plays the experience in the world, brings the studio back when it ends. */
	public testExperience(): void {
		if (!this.onTestExperience) return;
		const overlay = this.isStudioExpanded ? this.studioOverlayEl : null;
		if (overlay) overlay.style.display = "none";
		let restored = false;
		this.onTestExperience(this.mode, () => {
			if (restored) return;
			restored = true;
			if (overlay && this.isStudioExpanded) overlay.style.display = "flex";
		});
	}

	// --- ELEMENT OPERATIONS ---
	public addElement(type: DeathScreenElementType, name?: string, shapeType?: DeathScreenShapeType): DeathScreenElement {
		this.recordHistory();
		if (!this.screen.elements) this.screen.elements = [];
		const isText = ["title", "subtitle", "text", "badge"].includes(type);
		const isActionButton = type === "action_button";
		const isShape = type === "shape";

		const baseElem: DeathScreenElement = {
			id: `elem_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
			name: name || `Nuevo ${type}`,
			type,
			x: 50,
			y: type === "title" ? 36 : (type === "subtitle" ? 46 : (isActionButton ? 76 : 57)),
			width: type === "radial_timer" ? 9 : type === "killer_card" ? 30 : type === "placement" ? 16 : type === "title" ? 64 : (type === "container" ? 50 : (isActionButton ? 34 : (isShape ? 18 : 42))),
			height: type === "radial_timer" ? 9 : type === "killer_card" ? 10 : type === "placement" ? 14 : type === "title" ? 12 : (type === "container" ? 25 : (isActionButton ? 9 : (isShape ? 18 : 8))),
			zIndex: this.screen.elements.length + 1,
			style: {
				fontFamily: isText ? "'Rajdhani', sans-serif" : undefined,
				fontSize: type === "title" ? 32 : (isActionButton ? 16 : 15),
				fontWeight: type === "title" || isActionButton ? "700" : "400",
				color: "#ffffff",
				textAlign: "center",
				shapeType,
				backgroundColor: isActionButton ? (this.screen.accentColor || "#00d2ff") : (type === "container" ? "rgba(20,25,35,0.85)" : (isShape ? "rgba(24,35,45,0.9)" : "transparent")),
				borderColor: isActionButton ? (this.screen.accentColor || "#00d2ff") : "rgba(0,210,255,0.45)",
				borderWidth: isActionButton || isShape ? 1 : 0,
				borderStyle: "solid",
				borderRadius: type === "badge" || shapeType === "pill" ? 9999 : 4,
			},
			content: type === "radial_timer" ? "{countdown}" : type === "placement" ? "PUESTO FINAL" : type === "title" ? (this.motionContext === "loading" ? "CARGANDO" : this.motionContext === "transition" ? "{map_name}" : "HAS CAÍDO") : (type === "subtitle" ? "Reiniciando..." : (isActionButton ? "Reaparecer" : (type === "text" ? "Has sido eliminado" : ""))),
			action: isActionButton ? "respawn" : undefined,
			animation: {
				type: "fade",
				duration: 600,
				delay: 0,
				easing: "easeOutCubic",
				intensity: 0.75,
			},
		};

		this.screen.elements.push(baseElem);
		this.selectedElementIds.clear();
		this.selectedElementIds.add(baseElem.id);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
		return baseElem;
	}

	public duplicateElement(
		elemId: string,
		options?: { id?: string; skipHistory?: boolean; skipSync?: boolean },
	): DeathScreenElement | null {
		const src = this.screen.elements?.find((e) => e.id === elemId);
		if (!src) return null;
		if (!options?.skipHistory) {
			this.recordHistory();
		}
		const clone: DeathScreenElement = JSON.parse(JSON.stringify(src));
		const existingIds = new Set((this.screen.elements || []).map((e) => e.id));
		let nextId = options?.id || `elem_${Date.now()}`;
		let bump = 1;
		while (existingIds.has(nextId)) {
			nextId = `${options?.id || `elem_${Date.now()}`}_${bump++}`;
		}
		clone.id = nextId;
		clone.name = `${src.name} (Copia)`;
		clone.x = Math.min(95, clone.x + 3);
		clone.y = Math.min(95, clone.y + 3);
		clone.zIndex = (this.screen.elements?.length || 0) + 1;
		this.screen.elements?.push(clone);

		const motion = this.getV2Motion();
		if (motion) {
			const srcLayer = motion.layers.find((l) => l.id === elemId);
			if (srcLayer) {
				const clonedLayer = structuredClone(srcLayer);
				clonedLayer.id = clone.id;
				clonedLayer.x = clone.x;
				clonedLayer.y = clone.y;
				motion.layers.push(clonedLayer);
			}
		}

		if (!options?.skipSync) {
			this.selectedElementIds.clear();
			this.selectedElementIds.add(clone.id);
			this.hasUnsavedChanges = true;
			this.onSync();
			this.updateAll();
		}
		return clone;
	}

	public moveLayer(elemId: string, direction: number) {
		if (!this.screen.elements) return;
		const idx = this.screen.elements.findIndex((e) => e.id === elemId);
		if (idx === -1) return;
		const targetIdx = idx + direction;
		if (targetIdx < 0 || targetIdx >= this.screen.elements.length) return;

		this.recordHistory();
		const [moved] = this.screen.elements.splice(idx, 1);
		this.screen.elements.splice(targetIdx, 0, moved);

		// Update z-indexes accordingly
		this.screen.elements.forEach((el, i) => {
			el.zIndex = i + 1;
		});

		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
	}

	public duplicateSelectedElements() {
		const selected = this.getSelectedElements();
		if (selected.length === 0) return;
		if (selected.length === 1) {
			this.duplicateElement(selected[0].id);
			return;
		}

		this.recordHistory();
		const clones = selected.map((source, index) => {
			const clone: DeathScreenElement = JSON.parse(JSON.stringify(source));
			clone.id = `elem_${Date.now()}_${index}_${Math.floor(Math.random() * 100000)}`;
			clone.name = `${source.name} (Copia)`;
			clone.x = Math.min(95, clone.x + 3);
			clone.y = Math.min(95, clone.y + 3);
			clone.zIndex = (this.screen.elements?.length || 0) + index + 1;
			return clone;
		});
		this.screen.elements?.push(...clones);
		this.selectedElementIds = new Set(clones.map((clone) => clone.id));
		this.onSync();
		this.updateAll();
	}

	private static readonly MOTION_LAYER_TYPE_SET: ReadonlySet<string> = new Set(MOTION_LAYER_TYPES);

	public isElementTypeAllowedInMotion(type: DeathScreenElementType | string): boolean {
		if ((this.screen.motion as MotionComposition | undefined)?.schemaVersion !== 2) return true;
		return DeathScreenEditor.MOTION_LAYER_TYPE_SET.has(type);
	}

	private applyMotionElementTypeGuard(button: HTMLButtonElement, type?: DeathScreenElementType | string): boolean {
		if (!type || this.isElementTypeAllowedInMotion(type)) return true;
		button.disabled = true;
		button.setAttribute("aria-disabled", "true");
		button.title = "No disponible en composiciones Viper Motion";
		button.style.opacity = "0.45";
		button.style.cursor = "not-allowed";
		return false;
	}

	private createStartBlankCard(): HTMLElement {
		const card = document.createElement("div");
		card.className = "studio-start-blank-card";
		card.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderSubtle};
			border-radius: ${StudioTokens.radii.md};
			padding: 10px;
			display: flex;
			flex-direction: column;
			gap: 6px;
		`;

		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "studio-start-blank-btn";
		btn.style.cssText = `
			width: 100%;
			background: ${StudioTokens.colors.surface3};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			border-radius: ${StudioTokens.radii.sm};
			padding: 8px 10px;
			color: ${StudioTokens.colors.textPrimary};
			font-size: ${StudioTokens.typography.sizeSm};
			font-weight: 600;
			cursor: pointer;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			transition: ${StudioTokens.transitions.fast};
		`;
		const iconSpan = document.createElement("span");
		iconSpan.style.cssText = "display:inline-flex; align-items:center;";
		iconSpan.innerHTML = renderStudioIcon("spark", 13, StudioTokens.colors.accent);
		const labelSpan = document.createElement("span");
		labelSpan.textContent = "Empezar en blanco";
		btn.append(iconSpan, labelSpan);
		btn.onmouseenter = () => { btn.style.borderColor = StudioTokens.colors.accent; };
		btn.onmouseleave = () => { btn.style.borderColor = StudioTokens.colors.borderNormal; };
		btn.onclick = () => {
			const layerCount = this.screen.elements?.length || 0;
			if (layerCount > 1 && typeof window !== "undefined" && typeof window.confirm === "function") {
				if (!window.confirm("Se vaciará el lienzo actual. Puedes deshacerlo con Ctrl+Z.")) {
					return;
				}
			}
			this.startBlankComposition();
		};

		const desc = document.createElement("p");
		desc.style.cssText = `margin: 0; font-size: 10px; color: ${StudioTokens.colors.textSecondary}; line-height: 1.4;`;
		desc.textContent = "Vacía el lienzo y crea tu propia composición. Se puede deshacer con Ctrl+Z.";

		card.append(btn, desc);
		return card;
	}

	public startBlankComposition(): void {
		this.recordHistory();
		const prevMotion = this.screen.motion as MotionComposition | undefined;
		if (this.motionContext === "death") {
			const accent = this.screen.accentColor || "#00d2ff";
			const respawn: DeathScreenElement = {
				id: "btn_respawn",
				name: "Reaparecer",
				type: "action_button",
				x: 50,
				y: 86,
				width: 24,
				height: 7,
				zIndex: 1,
				content: "Reaparecer",
				action: "respawn",
				style: {
					fontFamily: "rajdhani",
					fontSize: 16,
					fontWeight: "700",
					color: "#ffffff",
					textAlign: "center",
					backgroundColor: accent,
					borderColor: accent,
					borderWidth: 1,
					borderStyle: "solid",
					borderRadius: 4,
				},
			};
			this.screen.elements = [respawn];
		} else {
			this.screen.elements = [];
		}
		this.selectedElementIds.clear();
		this.studioCreatedGroupIds.clear();

		const nextMotion: MotionComposition = {
			schemaVersion: 2,
			name: "Mi composición",
			compatibleTypes: [this.motionContext],
			durationMs: 6000,
			layers: [],
			timeline: [],
		};
		let keptBg = false;
		if (prevMotion && (prevMotion.backgroundScene !== undefined || prevMotion.backgroundTimeline !== undefined)) {
			if (prevMotion.backgroundScene !== undefined) {
				nextMotion.backgroundScene = structuredClone(prevMotion.backgroundScene);
				keptBg = true;
			}
			if (prevMotion.backgroundTimeline !== undefined) {
				nextMotion.backgroundTimeline = structuredClone(prevMotion.backgroundTimeline);
				keptBg = true;
			}
		}

		this.screen.motion = nextMotion;
		this.screen.customCss = "";
		this.hasUnsavedChanges = true;
		this.onSync();

		const validation = validateMotionJson(this.screen.motion, { context: this.motionContext });
		if (!validation.composition && keptBg) {
			delete nextMotion.backgroundScene;
			delete nextMotion.backgroundTimeline;
			this.onSync();
		}

		this.selectedMotionTrackIndex = null;
		this.scheduleHiddenMotionPreviewRebuild();
		this.updateAll();
	}

	private pruneV2TracksForDeletedElements(deletedIds: ReadonlySet<string>): number {
		if ((this.screen.motion as MotionComposition | undefined)?.schemaVersion !== 2) return 0;
		const composition = this.screen.motion as MotionComposition;
		const remainingElementIds = new Set((this.screen.elements || []).map((el) => el.id));
		const remainingGroups = new Set<string>();
		for (const layer of composition.layers || []) {
			if (!deletedIds.has(layer.id) && remainingElementIds.has(layer.id) && layer.group) {
				remainingGroups.add(layer.group);
			}
		}

		const oldTracks = composition.timeline || [];
		const nextTracks: MotionTrack[] = [];
		let removedCount = 0;
		const prevSelectedIndex = this.selectedMotionTrackIndex;
		let nextSelectedIndex: number | null = null;

		oldTracks.forEach((track, idx) => {
			if (track.target !== undefined) {
				if (deletedIds.has(track.target)) {
					removedCount++;
					return;
				}
				if (prevSelectedIndex === idx) nextSelectedIndex = nextTracks.length;
				nextTracks.push(track);
				return;
			}
			if (Array.isArray(track.targets)) {
				const remainingTargets = track.targets.filter((id) => !deletedIds.has(id));
				if (remainingTargets.length === 0) {
					removedCount++;
					return;
				}
				if (remainingTargets.length === 1) {
					const converted: MotionTrack = { ...track, target: remainingTargets[0] };
					delete converted.targets;
					if (prevSelectedIndex === idx) nextSelectedIndex = nextTracks.length;
					nextTracks.push(converted);
					return;
				}
				const updated: MotionTrack = { ...track, targets: remainingTargets };
				if (prevSelectedIndex === idx) nextSelectedIndex = nextTracks.length;
				nextTracks.push(updated);
				return;
			}
			if (track.group !== undefined) {
				if (!remainingGroups.has(track.group)) {
					removedCount++;
					return;
				}
				if (prevSelectedIndex === idx) nextSelectedIndex = nextTracks.length;
				nextTracks.push(track);
				return;
			}
			if (prevSelectedIndex === idx) nextSelectedIndex = nextTracks.length;
			nextTracks.push(track);
		});

		composition.timeline = nextTracks;
		if (prevSelectedIndex !== null) {
			this.selectedMotionTrackIndex = nextSelectedIndex;
		}
		return removedCount;
	}

	public removeElement(elemId: string) {
		if (!this.screen.elements?.some((element) => element.id === elemId)) return;
		this.recordHistory();
		this.screen.elements = this.screen.elements.filter((e) => e.id !== elemId);
		this.selectedElementIds.delete(elemId);
		const removedTracks = this.pruneV2TracksForDeletedElements(new Set([elemId]));
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
		if (removedTracks > 0) {
			this.setStatusMessage(`Se quitaron ${removedTracks} animaciones de las capas borradas. Ctrl+Z las recupera.`);
		}
	}

	public deleteSelectedElements() {
		const elements = this.screen.elements;
		if (!elements?.length) return;
		const ids = new Set(elements.filter((element) => this.selectedElementIds.has(element.id)).map((element) => element.id));
		if (ids.size === 0) return;
		this.recordHistory();
		this.screen.elements = this.screen.elements.filter((element) => !ids.has(element.id));
		this.selectedElementIds.clear();
		const removedTracks = this.pruneV2TracksForDeletedElements(ids);
		this.hasUnsavedChanges = true;
		this.onSync();
		this.updateAll();
		if (removedTracks > 0) {
			this.setStatusMessage(`Se quitaron ${removedTracks} animaciones de las capas borradas. Ctrl+Z las recupera.`);
		}
	}

	public showStatusMessage(message: string): void {
		this.setStatusMessage(message);
	}

	private resolveCommandPopoverAnchor(): HTMLElement | null {
		return (
			this.container?.querySelector<HTMLElement>(".studio-topbar-palette-btn")
			?? this.topBarMoreBtnEl
			?? this.studioOverlayEl
			?? (typeof document !== "undefined" ? document.getElementById("viper-studio-fullscreen-overlay") : null)
			?? this.container
		);
	}

	public getCommandHost(): StudioCommandHost {
		return {
			context: this.motionContext,
			isAdvanced: () => this.isAdvancedMode,
			hasV2Motion: () => !!this.getV2Motion(),
			selectedLayerId: () => this.getSelectedElements()[0]?.id ?? null,
			addLayer: (type, name, shape) => {
				if (type === "shape" && shape) {
					this.insertShape(shape as DeathScreenShapeType);
					return;
				}
				this.addElement(type as DeathScreenElementType, name);
			},
			undo: () => this.undo(),
			redo: () => this.redo(),
			canUndo: () => (typeof this.store.canUndo === "boolean" ? this.store.canUndo : true),
			canRedo: () => (typeof this.store.canRedo === "boolean" ? this.store.canRedo : true),
			duplicateSelected: () => {
				const id = this.getSelectedElements()[0]?.id;
				if (id) this.duplicateElement(id);
			},
			deleteSelected: () => this.deleteSelectedElements(),
			setWorkspace: (mode) => this.setWorkspaceMode(mode),
			openLayerCode: () => {
				const id = this.getSelectedElements()[0]?.id;
				if (id) this.openLayerCodePanel(id);
			},
			openEffects: () => {
				const id = this.getSelectedElements()[0]?.id;
				if (!id) return;
				const anchor = this.resolveCommandPopoverAnchor();
				if (anchor) this.openAddAnimationMenu(anchor, id);
			},
			openRepeat: () => {
				const id = this.getSelectedElements()[0]?.id;
				if (!id) return;
				const anchor = this.resolveCommandPopoverAnchor();
				if (anchor) this.openRepeatLayerPopover(anchor, id);
			},
			openSpatial: () => {
				const id = this.getSelectedElements()[0]?.id;
				const layer = id ? this.getV2Motion()?.layers.find((candidate) => candidate.id === id) : undefined;
				if (layer?.type === "vector") {
					if (!layer.spatial && this.applyMotionEdit((draft) => { const selected = draft.layers.find((candidate) => candidate.id === layer.id); if (selected) selected.spatial = this.defaultSpatialMotionConfig(); })) this.updatePropertiesPanel();
					void this.openSpatialMotionStudio(layer.id);
				}
			},
			play: () => this.playTimelineSequence(),
			pause: () => this.pauseTimelineSequence(),
			preview: () => {
				this.onPreviewFullscreen?.("respawn");
			},
			save: () => {
				if (this.motionContext === "death") {
					void this.saveToMap();
				}
			},
			setLayoutPreset: (preset) => this.setLayoutPreset(preset),
			dock: this.studioDock && this.useDockLayout()
				? {
					isWindowOpen: (id) => this.studioDock?.isOpen(id) ?? false,
					toggleWindow: (id) => this.studioDock?.toggle(id),
					recoverWindows: () => this.studioDock?.recoverWindows() ?? 0,
					activeWorkspace: () => this.studioDock?.activeWorkspace ?? "",
					useWorkspace: (id) => this.studioDock?.setWorkspace(id) ?? false,
					resetWorkspace: () => this.studioDock?.resetWorkspace(),
					recompose: () => {
						this.studioDock?.recompose();
						this.recalculateCanvasFit();
						this.showStatusMessage("Ventanas recompuestas");
					},
					openWindowsMenu: () => this.openWindowsMenu(),
				}
				: null,
			togglePanel: (which) => {
				if (this.studioDock && this.useDockLayout()) {
					this.studioDock.toggle(which === "left" ? "tools" : which === "right" ? "inspector" : "timeline");
					return;
				}
				if (which === "left") {
					this.isLeftPanelCollapsed = !this.isLeftPanelCollapsed;
				} else if (which === "right") {
					this.isRightPanelCollapsed = !this.isRightPanelCollapsed;
				} else if (which === "timeline") {
					this.isTimelineCollapsed = !this.isTimelineCollapsed;
				}
				this.saveLayoutPreferences();
				if (this.container) this.render(this.container);
			},
			setLeftTab: (tab) => this.setActiveLeftTab(tab),
			copyCompositionJson: () => {
				const motion = this.getV2Motion();
				if (!motion) return;
				if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
					void navigator.clipboard.writeText(JSON.stringify(motion, null, 2));
					this.showStatusMessage("Composición Motion JSON copiada al portapapeles.");
				}
			},
			copyAIContext: async (): Promise<boolean> => {
				try {
					if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
						throw new Error("Clipboard unavailable");
					}
					await navigator.clipboard.writeText(this.getAIContext());
					this.showStatusMessage("Contexto copiado. Pégalo en tu IA.");
					return true;
				} catch {
					this.showStatusMessage("No se pudo copiar: abre la paleta y vuelve a intentarlo");
					return false;
				}
			},
		};
	}

	public getAIContext(): string {
		const motion = this.getV2Motion();
		const validationErrors = motion
			? validateMotionJson(motion, { context: this.motionContext }).errors
			: [];
		const commands = this.describeCommands().map((entry) => ({
			id: String(entry.id ?? ""),
			title: String(entry.title ?? ""),
			available: Boolean(entry.available),
			reason: typeof entry.reason === "string" ? entry.reason : null,
		}));
		return buildStudioAIContext({
			context: this.motionContext,
			advanced: this.isAdvancedMode,
			workspace: this.activeWorkspaceMode,
			panels: {
				left: !this.isLeftPanelCollapsed,
				right: !this.isRightPanelCollapsed,
				timeline: !this.isTimelineCollapsed,
				leftTab: this.activeLeftTab,
			},
			playback: {
				playing: this.isPlayingSequence,
				timeMs: this.timelineCurrentTime,
				durationMs: motion ? motion.durationMs : null,
			},
			unsavedChanges: this.hasUnsavedChanges,
			selection: this.getSelectedElements().map((el) => el.id),
			selectedTrackIndex: this.selectedMotionTrackIndex,
			composition: motion,
			validationErrors,
			commands,
		});
	}

	public getStudioCommands(): StudioCommand[] {
		if (!this.studioCommands) {
			this.studioCommands = createStudioCommands();
		}
		return this.studioCommands;
	}

	public describeCommands(): Array<Record<string, unknown>> {
		return describeStudioCommands(this.getStudioCommands(), this.getCommandHost());
	}

	public openCommandPalette(): void {
		if (this.commandPaletteHandle) {
			this.commandPaletteHandle.close();
			return;
		}
		const root =
			this.studioOverlayEl
			?? this.container
			?? (typeof document !== "undefined" ? document.body : null);
		if (!root) return;
		this.commandPaletteHandle = openStudioCommandPalette(
			root,
			this.getStudioCommands(),
			this.getCommandHost(),
			() => {
				this.commandPaletteHandle = null;
			},
		);
	}

	public updateAll() {
		this.updateLayersList();
		this.updateCanvas();
		this.updatePropertiesPanel();
		this.updateTimelineDock();
		this.updateSaveIndicator();
		this.updateTopBarCodeButton();
		this.updateStatusBar();
		this.updateValidationWindow();
		this.scheduleFieldLabels();
		// A full Studio re-render replaces its children: keep an unanswered draft offer visible.
		if (this.draftBannerEl && !this.draftBannerEl.isConnected && this.studioOverlayEl && this.isStudioExpanded) this.studioOverlayEl.appendChild(this.draftBannerEl);
	}

	private fieldLabelsFrame = 0;

	/** Screen-reader names for fields that only have a visual label (one pass per frame). */
	private scheduleFieldLabels(): void {
		if (this.fieldLabelsFrame || typeof requestAnimationFrame === "undefined") return;
		this.fieldLabelsFrame = requestAnimationFrame(() => {
			this.fieldLabelsFrame = 0;
			const root = this.studioOverlayEl ?? this.container;
			if (root) labelUnnamedFields(root);
		});
	}

	// --- DRAFTS (local autosave, never published) ---

	private draftBase: { modeId: string; signature: string; version: number | null } | null = null;
	private draftTimer: ReturnType<typeof setTimeout> | null = null;
	private draftFlushHandler: (() => void) | null = null;
	private draftBannerEl: HTMLElement | null = null;
	private draftOffered = false;
	private lastSaveStateForDraft: string | null = null;

	private draftScreen(): StudioDraftScreen {
		const screen = this.screen;
		return { elements: screen.elements ?? [], motion: screen.motion ?? null, customCss: screen.customCss ?? "" };
	}

	/** Account + map + composition (screen type and its id). */
	private currentDraftKey(): string {
		let account = "anonimo";
		try {
			account = getStoredAuth()?.user.id ?? "anonimo";
		} catch {
			/* storage unavailable */
		}
		const map = typeof location !== "undefined" ? (location.pathname.match(/\/editor\/([^/?#]+)/)?.[1] ?? location.pathname) : "-";
		return draftKey(account, decodeURIComponent(map), `${this.motionContext}:${this.mode.id}`);
	}

	private collectCodeDrafts(): Record<string, string> {
		const out: Record<string, string> = Object.fromEntries(this.layerCodeDrafts);
		const st = this.layerCodePanelState;
		const motion = this.getV2Motion();
		if (st && motion) {
			const applied = buildLayerFragment(motion, st.layerId);
			const appliedText = applied ? JSON.stringify(applied, null, 2) : "";
			if (st.textarea.value !== appliedText) out[st.layerId] = st.textarea.value;
			else delete out[st.layerId];
		}
		return out;
	}

	private onStoreChangedForDraft(): void {
		const state = this.store.saveState;
		const justSaved = state === "saved" && this.lastSaveStateForDraft === "saving";
		this.lastSaveStateForDraft = state;
		if (justSaved) {
			// Only applied changes reached the map. Keep any unapplied code recoverable.
			if (this.draftTimer) clearTimeout(this.draftTimer);
			this.draftTimer = null;
			this.draftBase = { modeId: this.mode.id, signature: screenSignature(this.draftScreen()), version: this.store.savedVersion };
			if (Object.keys(this.collectCodeDrafts()).length > 0) this.flushDraft();
			else clearDraft(this.currentDraftKey());
			return;
		}
		if (this.hasUnsavedChanges) this.scheduleDraftSave();
	}

	private scheduleDraftSave(): void {
		if (this.draftTimer) clearTimeout(this.draftTimer);
		this.draftTimer = setTimeout(() => {
			this.draftTimer = null;
			this.flushDraft();
		}, 800);
	}

	/** Writes the draft now if there is something pending. Never touches the map. */
	private flushDraft(): void {
		if (this.draftTimer) {
			clearTimeout(this.draftTimer);
			this.draftTimer = null;
		}
		const codeDrafts = this.collectCodeDrafts();
		if (!this.hasUnsavedChanges && Object.keys(codeDrafts).length === 0) return;
		if (!this.draftBase || this.draftBase.modeId !== this.mode.id) {
			this.draftBase = { modeId: this.mode.id, signature: screenSignature(this.draftScreen()), version: this.store.savedVersion };
		}
		const draft: StudioDraft = {
			version: 1,
			savedAt: Date.now(),
			baseVersion: this.draftBase.version,
			baseSignature: this.draftBase.signature,
			screen: structuredClone(this.draftScreen()),
			codeDrafts,
		};
		if (!writeDraft(this.currentDraftKey(), draft)) this.showStatusMessage("No se pudo guardar el borrador completo (demasiado grande o almacenamiento no disponible). Conserva una copia del código antes de salir.");
	}

	/** On opening the Studio: offers a draft left by an earlier session (reload, crash, closed tab). */
	private offerDraftRecovery(): void {
		if (this.draftOffered || this.hasUnsavedChanges) return;
		this.draftOffered = true;
		const key = this.currentDraftKey();
		const draft = readDraft(key);
		if (!draft) return;
		const current = this.draftScreen();
		if (!draftDiffers(draft, current)) {
			clearDraft(key);
			return;
		}
		const conflict = draftConflict(draft, current, this.store.savedVersion);
		this.showDraftBanner(key, draft, conflict === "newer-version");
	}

	private showDraftBanner(key: string, draft: StudioDraft, newerVersion: boolean): void {
		const host = this.studioOverlayEl;
		if (!host) return;
		this.draftBannerEl?.remove();
		const bar = document.createElement("div");
		bar.className = "studio-draft-banner";
		bar.setAttribute("role", "region");
		bar.setAttribute("aria-label", "Borrador sin guardar");
		bar.style.cssText = `position:absolute;left:50%;top:52px;transform:translateX(-50%);z-index:1000;display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:min(760px,94vw);padding:10px 14px;border-radius:8px;background:${StudioTokens.colors.surface2};border:1px solid ${newerVersion ? StudioTokens.colors.warning : StudioTokens.colors.accentBorder};color:${StudioTokens.colors.textPrimary};font-size:12px;box-shadow:0 8px 28px rgba(0,0,0,.45);`;
		const msg = document.createElement("span");
		const when = new Date(draft.savedAt).toLocaleString();
		const code = Object.keys(draft.codeDrafts).length;
		msg.textContent = `Hay un borrador sin guardar del ${when}${code ? ` (con código sin aplicar en ${code} capa${code === 1 ? "" : "s"})` : ""}.`
			+ (newerVersion ? " Ojo: la pantalla del mapa cambió después (hay una versión más reciente). Recuperar la sustituye en el editor; Ctrl+Z la devuelve." : " Recuperarlo no guarda nada en el mapa.");
		msg.style.flex = "1 1 320px";
		const mk = (label: string, primary: boolean, onClick: () => void) => {
			const b = document.createElement("button");
			b.type = "button";
			b.textContent = label;
			b.style.cssText = `padding:6px 12px;min-height:28px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid ${StudioTokens.colors.accentBorder};background:${primary ? StudioTokens.colors.accent : "transparent"};color:${primary ? "#06090f" : StudioTokens.colors.textPrimary};`;
			b.onclick = onClick;
			return b;
		};
		const close = () => {
			bar.remove();
			if (this.draftBannerEl === bar) this.draftBannerEl = null;
		};
		bar.append(
			msg,
			mk("Recuperar borrador", true, () => {
				close();
				this.recoverDraft(draft);
			}),
			mk("Descartar", false, () => {
				close();
				clearDraft(key);
				this.showStatusMessage("Borrador descartado.");
			}),
		);
		host.appendChild(bar);
		this.draftBannerEl = bar;
		(bar.querySelector("button") as HTMLButtonElement | null)?.focus();
	}

	/** Puts the draft back in the editor as an undoable change. Saving to the map stays manual. */
	private recoverDraft(draft: StudioDraft): void {
		this.recordHistory();
		const screen = this.screen;
		screen.elements = structuredClone(draft.screen.elements) as DeathScreenElement[];
		(screen as { motion?: unknown }).motion = structuredClone(draft.screen.motion) ?? undefined;
		screen.customCss = draft.screen.customCss || undefined;
		this.layerCodeDrafts.clear();
		for (const [layerId, text] of Object.entries(draft.codeDrafts)) this.layerCodeDrafts.set(layerId, text);
		this.hasUnsavedChanges = true;
		this.scheduleHiddenMotionPreviewRebuild();
		this.onSync();
		this.updateAll();
		this.syncCodeWindowToSelection?.();
		this.showStatusMessage("Borrador recuperado. Guarda en el mapa cuando quieras conservarlo.");
	}

	// --- AGENTS (WebMCP) ---

	/** Short fingerprint of what an agent could overwrite: elements, motion and CSS. */
	private computeAgentRevision(): string {
		const text = JSON.stringify([this.screen.elements ?? [], this.screen.motion ?? null, this.screen.customCss ?? ""]);
		let h = 5381;
		for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
		return `r${(h >>> 0).toString(36)}-${text.length.toString(36)}`;
	}

	/** Validated, undoable path shared by agents: the same merge as the Code window. */
	private applyAgentLayerFragment(layerId: string, fragment: unknown, skipHistory = false): { ok: boolean; errors: string[] } {
		const motion = this.getV2Motion();
		if (!motion) return { ok: false, errors: ["Esta pantalla no usa Viper Motion."] };
		const merged = mergeLayerFragment(motion, layerId, fragment, { context: this.motionContext });
		if (!merged.composition || merged.errors.length > 0) return { ok: false, errors: merged.errors.length ? merged.errors : ["El cambio no cumple el contrato."] };
		const next = merged.composition;
		const errBox = typeof document !== "undefined" ? document.createElement("div") : null;
		const applied = this.applyMotionEdit((comp) => {
			const prevLayer = comp.layers.find((l) => l.id === layerId);
			const nextLayer = next.layers.find((l) => l.id === layerId);
			comp.layers = structuredClone(next.layers);
			comp.timeline = structuredClone(next.timeline);
			if (comp === motion && nextLayer) this.copyMergedLayerToElement(prevLayer, nextLayer);
		}, errBox, { rerenderInspector: true, skipHistory });
		if (!applied) return { ok: false, errors: [errBox?.textContent || "El cambio no cumple el contrato."] };
		this.updateLayersList();
		this.updateCanvas();
		this.updateValidationWindow();
		return { ok: true, errors: [] };
	}

	public getAgentBridge(): StudioAgentBridge {
		return {
			revision: () => this.computeAgentRevision(),
			context: () => {
				const motion = this.getV2Motion();
				const validation = motion ? validateMotionJson(motion, { context: this.motionContext }) : null;
				return {
					screen: this.motionContext,
					revision: this.computeAgentRevision(),
					viperMotion: Boolean(motion),
					layers: (this.screen.elements ?? []).map((e) => ({
						id: e.id,
						type: e.type,
						name: e.name,
						x: e.x,
						y: e.y,
						width: e.width,
						height: e.height,
						text: typeof e.content === "string" ? e.content.slice(0, 120) : undefined,
						animations: motion ? motion.timeline.filter((t) => isTrackForLayer(t, e.id)).length : 0,
					})),
					tracks: motion?.timeline.length ?? 0,
					selection: [...this.selectedElementIds],
					timeMs: this.timelineCurrentTime,
					durationMs: this.timelineTotalDuration,
					valid: validation ? Boolean(validation.composition) : null,
					errors: validation ? validation.errors.slice(0, 5) : [],
					workspace: this.studioDock?.activeWorkspace ?? null,
					windows: this.studioDock?.openWindows() ?? [],
					unsavedChanges: this.hasUnsavedChanges,
				};
			},
			composition: () => {
				const motion = this.getV2Motion();
				return motion ? structuredClone(motion) : null;
			},
			validate: () => {
				const motion = this.getV2Motion();
				if (!motion) return { valid: false, errors: ["Esta pantalla no usa Viper Motion."], notes: [] };
				const r = validateMotionJson(motion, { context: this.motionContext }) as unknown as { composition?: unknown; errors?: string[]; notes?: string[]; budget?: Record<string, number> };
				return { valid: Boolean(r.composition), errors: r.errors ?? [], notes: r.notes ?? [], budget: r.budget };
			},
			listEffects: () => Object.entries(MOTION_EFFECTS).map(([id, spec]) => ({
				id,
				label: String((spec as { label?: string }).label ?? id),
				on: [...((spec as unknown as { on?: string[] }).on ?? [])],
				phases: [...((spec as unknown as { phases?: string[] }).phases ?? [])],
				options: Object.keys((spec as { options?: Record<string, unknown> }).options ?? {}),
			})),
			addLayer: (kind, opts) => {
				// Agents only edit Viper Motion screens: every change goes through contract validation.
				if (!this.getV2Motion()) return { ok: false, error: "Esta pantalla usa el formato clásico. Actívala como Viper Motion para que un agente pueda editarla." };
				try {
					const elem = kind === "shape"
						? this.insertShape((opts.shape ?? "rectangle") as DeathScreenShapeType)
						: this.addElement(kind as DeathScreenElementType);
					if (kind !== "shape" && opts.text !== undefined) {
						const fragment = buildLayerFragment(this.getV2Motion()!, elem.id) as unknown as Record<string, unknown> | null;
						const capa = fragment?.capa as Record<string, unknown> | undefined;
						let result: { ok: boolean; errors: string[] } = { ok: false, errors: ["No se pudo preparar la capa."] };
						if (fragment && capa) {
							capa.content = opts.text;
							result = this.applyAgentLayerFragment(elem.id, fragment, true);
						}
						if (!result.ok) {
							// Creation and content are one operation: roll the new layer back.
							this.undo();
							return { ok: false, error: result.errors.join(" · ") };
						}
					}
					this.selectElement(elem.id);
					return { ok: true, layerId: elem.id };
				} catch (err) {
					return { ok: false, error: err instanceof Error ? err.message : "No se pudo añadir la capa." };
				}
			},
			getLayerFragment: (layerId) => {
				const motion = this.getV2Motion();
				if (!motion) return null;
				return (buildLayerFragment(motion, layerId) as unknown as Record<string, unknown> | null) ?? null;
			},
			applyLayerFragment: (layerId, fragment) => this.applyAgentLayerFragment(layerId, fragment),
			deleteLayer: (layerId) => {
				if (!(this.screen.elements ?? []).some((e) => e.id === layerId)) return false;
				this.removeElement(layerId);
				return true;
			},
			select: (layerId) => {
				if (layerId !== null && !(this.screen.elements ?? []).some((e) => e.id === layerId)) return false;
				this.selectElement(layerId);
				return true;
			},
			play: () => this.playTimelineSequence(),
			pause: () => this.pauseTimelineSequence(),
			seek: (ms) => {
				this.timelineCurrentTime = Math.max(0, Math.min(this.timelineTotalDuration || ms, Math.round(ms)));
				this.applyTimelineFrame(this.timelineCurrentTime);
				this.updateTimelineDock();
			},
			undo: () => this.undo(),
			redo: () => this.redo(),
			openWindow: (windowId) => {
				if (!this.studioDock || !this.useDockLayout()) return false;
				this.studioDock.open(windowId as StudioWindowId);
				return true;
			},
			useWorkspace: (workspaceId) => (this.studioDock && this.useDockLayout() ? this.studioDock.setWorkspace(workspaceId) : false),
			exportComposition: () => {
				const motion = this.getV2Motion();
				return { composition: motion ? structuredClone(motion) : null, css: this.screen.customCss || motion?.css || "" };
			},
			confirm: (request, signal) => {
				const host = this.studioOverlayEl || this.container || (typeof document !== "undefined" ? document.body : null);
				if (!host || !this.isStudioExpanded) return Promise.resolve(false);
				return askAgentApproval(host, request, signal);
			},
			onActivity: (entry) => {
				this.agentActivity.push(entry);
				if (this.agentActivity.length > 50) this.agentActivity.shift();
				this.showStatusMessage(`Agente: ${entry.ok ? "" : "✕ "}${entry.summary}`);
				this.updateAgentButton();
			},
		};
	}

	/** Publishes the Studio tools while the Studio is open (only if the person enabled agents). */
	private startAgentTools(): void {
		if (!this.webmcp) {
			this.webmcp = new StudioWebMCP(this.getAgentBridge());
			this.webmcp.onChange(() => this.updateAgentButton());
		}
		void this.webmcp.start();
	}

	private stopAgentTools(): void {
		this.closeAgentPopover?.();
		this.webmcp?.stop();
	}

	private createAgentButton(): HTMLElement {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "studio-topbar-agent-btn";
		btn.setAttribute("aria-haspopup", "dialog");
		btn.setAttribute("aria-expanded", "false");
		btn.style.cssText = `
			background: ${StudioTokens.colors.surface2};
			color: ${StudioTokens.colors.textSecondary};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			padding: 4px 9px;
			border-radius: ${StudioTokens.radii.sm};
			cursor: pointer;
			display: flex;
			align-items: center;
			gap: 6px;
			font-size: 12px;
			font-weight: 600;
		`;
		const dot = document.createElement("span");
		dot.className = "studio-agent-dot";
		dot.setAttribute("aria-hidden", "true");
		dot.style.cssText = "width:8px; height:8px; border-radius:50%; background:#475569;";
		const lbl = document.createElement("span");
		lbl.className = "studio-topbar-btn-label studio-agent-label";
		btn.append(dot, lbl);
		btn.onclick = () => {
			if (this.closeAgentPopover) {
				this.closeAgentPopover();
				return;
			}
			if (!this.webmcp) this.startAgentTools();
			this.closeAgentPopover = openAgentPopover({
				anchor: btn,
				mountIn: this.studioOverlayEl || document.body,
				webmcp: this.webmcp!,
				activity: () => this.agentActivity,
				onClose: () => {
					this.closeAgentPopover = null;
				},
			});
		};
		this.agentButtonEl = btn;
		queueMicrotask(() => this.updateAgentButton());
		return btn;
	}

	private updateAgentButton(): void {
		const btn = this.agentButtonEl;
		if (!btn) return;
		const mode = this.webmcp?.mode ?? "off";
		const live = Boolean(this.webmcp?.registered.length);
		const label = `Agente: ${agentModeLabel(mode)}`;
		btn.title = `${label}${live ? ` · ${this.webmcp!.registered.length} herramientas publicadas` : ""}`;
		btn.setAttribute("aria-label", `${label}. Permisos de agentes (WebMCP)`);
		const lbl = btn.querySelector(".studio-agent-label");
		if (lbl) lbl.textContent = mode === "off" ? "Agente" : agentModeLabel(mode);
		const dot = btn.querySelector(".studio-agent-dot") as HTMLElement | null;
		if (dot) dot.style.background = mode === "off" ? "#475569" : live ? (mode === "consulta" ? "#22c55e" : "#00d2ff") : "#f59e0b";
	}

	// --- WINDOWS (Dockview) ---

	/** The window system is used by the advanced Studio in fullscreen; the simple mode keeps its layout. */
	private useDockLayout(): boolean {
		return this.isStudioExpanded && this.isAdvancedMode && typeof document !== "undefined";
	}

	private renderDockedWorkspace(shell: HTMLElement): void {
		if (!this.studioDock) {
			this.studioDock = new StudioDock({
				buildWindow: (id) => this.buildStudioWindow(id),
				onWindowResized: (id) => {
					if (id === "canvas") this.recalculateCanvasFit();
				},
				onLayoutChanged: () => this.updateStatusBar(),
				onWindowsMounted: () => {
					this.updateAll();
					this.recalculateCanvasFit();
				},
				onPersistFailed: () => this.showStatusMessage("No se pudo guardar la disposición de ventanas (almacenamiento lleno o bloqueado). Tu trabajo no se ve afectado."),
			});
			// Only when the window system is first built: later, the person's own workspace choices stand.
			try {
				const level = localStorage.getItem("viper.studio.level");
				if (level === "creativo" || level === "profesional") {
					if (levelFor(true, this.studioDock.activeWorkspace) !== level) this.studioDock.setWorkspace(level === "creativo" ? "esencial" : "profesional");
				}
			} catch { /* Ignore unavailable storage. */ }
		}
		shell.appendChild(this.studioDock.root);
		shell.appendChild(this.createStatusBar());
		this.container!.appendChild(shell);
		this.studioDock.refreshAll();
		requestAnimationFrame(() => {
			this.recalculateCanvasFit();
			if (!this.resizeHandler) {
				this.resizeHandler = () => this.recalculateCanvasFit();
				window.addEventListener("resize", this.resizeHandler, { passive: true });
			}
		});
		this.updateAll();
	}

	/** Opens the «Ventanas» menu (windows, workspaces, recovery). Toggles if already open. */
	public openWindowsMenu(anchor?: HTMLElement): void {
		if (this.closeWindowsMenu) {
			this.closeWindowsMenu();
			return;
		}
		const dock = this.studioDock;
		if (!dock || !this.useDockLayout()) return;
		const target = anchor ?? (this.container?.querySelector(".studio-topbar-windows-btn") as HTMLElement | null);
		if (!target) return;
		this.closeWindowsMenu = openStudioWindowsMenu({
			anchor: target,
			mountIn: this.studioOverlayEl || document.body,
			dock,
			notify: (msg) => this.showStatusMessage(msg),
			onClose: () => {
				this.closeWindowsMenu = null;
			},
		});
	}

	/** Builds the real Studio element shown in a window. The same builders as the fixed layout. */
	private buildStudioWindow(id: StudioWindowId): HTMLElement {
		switch (id) {
			case "canvas": {
				const col = document.createElement("div");
				col.className = "death-screen-editor-center-column";
				col.style.cssText = "display:flex; flex-direction:column; overflow:hidden; background:#07090c; position:relative;";
				col.appendChild(this.createCanvasColumn());
				return col;
			}
			case "tools":
				return this.createLeftPanel();
			case "inspector":
				return this.createPropertiesPanel();
			case "timeline":
				return this.createTimelineDock();
			case "code": {
				const host = document.createElement("div");
				host.style.cssText = `display:flex; flex-direction:column; overflow:auto; background:${StudioTokens.colors.surface1};`;
				this.codeWindowEl = host;
				queueMicrotask(() => this.fillCodeWindow());
				return host;
			}
			case "validation":
			default: {
				const host = document.createElement("div");
				host.setAttribute("role", "status");
				host.style.cssText = `display:flex; flex-direction:column; overflow:auto; padding:10px 12px; gap:6px; background:${StudioTokens.colors.surface1}; font-size:${StudioTokens.typography.sizeSm}; color:${StudioTokens.colors.textSecondary};`;
				this.validationWindowEl = host;
				queueMicrotask(() => this.updateValidationWindow());
				return host;
			}
		}
	}

	/** Code window: the selected layer's code, or the whole composition (Motion JSON and CSS) when nothing is selected. */
	private fillCodeWindow(): void {
		const host = this.codeWindowEl;
		if (!host || !host.isConnected) return;
		const selected = this.getSelectedElements()[0];
		if (selected && this.getV2Motion()) {
			this.openLayerCodePanel(selected.id);
			if (this.layerCodePanelState?.rootEl.parentElement === host) return;
		}
		this.closeLayerCodePanel();
		const wrap = document.createElement("div");
		wrap.style.cssText = "padding:10px 12px; display:flex; flex-direction:column; gap:8px;";
		const hint = document.createElement("p");
		hint.style.cssText = `margin:0; color:${StudioTokens.colors.textSecondary}; font-size:${StudioTokens.typography.sizeSm};`;
		hint.textContent = this.getV2Motion()
			? "Selecciona una capa para editar su código. Aquí abajo está la composición completa (Motion JSON y CSS)."
			: "Composición completa (Motion JSON y CSS). Pega una composición para activar Viper Motion.";
		wrap.append(hint, this.createMotionProgrammingPanel());
		const details = wrap.querySelector("details");
		if (details) (details as HTMLDetailsElement).open = true;
		host.replaceChildren(wrap);
	}

	/** Keeps the Code window on the selected layer (unapplied text is kept as a per-layer draft). */
	private syncCodeWindowToSelection(): void {
		if (!this.studioDock?.isOpen("code") || !this.codeWindowEl?.isConnected) return;
		const selected = this.getSelectedElements()[0]?.id ?? null;
		const current = this.layerCodePanelState?.rootEl.parentElement === this.codeWindowEl ? this.layerCodePanelState.layerId : null;
		if (selected === current) return;
		this.fillCodeWindow();
	}

	private updateValidationWindow(): void {
		const host = this.validationWindowEl;
		if (!host || !host.isConnected) return;
		const motion = this.getV2Motion();
		host.replaceChildren();
		const title = document.createElement("strong");
		title.style.cssText = `color:${StudioTokens.colors.textPrimary}; font-size:${StudioTokens.typography.sizeMd};`;
		if (!motion) {
			title.textContent = "Sin composición Viper Motion";
			const p = document.createElement("p");
			p.style.margin = "0";
			p.textContent = "Esta pantalla usa el formato clásico. Activa Viper Motion para validar contra el contrato.";
			host.append(title, p);
			return;
		}
		const result = validateMotionJson(motion, { context: this.motionContext }) as unknown as { errors?: string[]; notes?: string[]; budget?: Record<string, number> };
		const errors = result.errors ?? [];
		title.textContent = errors.length ? `${errors.length} error${errors.length === 1 ? "" : "es"} de validación` : "Composición válida";
		title.style.color = errors.length ? StudioTokens.colors.danger : StudioTokens.colors.success;
		host.appendChild(title);
		const budget = result.budget;
		if (budget) {
			const b = document.createElement("p");
			b.style.margin = "0";
			// What runs at once is what costs: show it next to what is declared, as a plain line (no extra panel).
			const atOnce = budget.peakVisibleLayers !== undefined ? ` (${budget.peakVisibleLayers}/${MOTION_LIMITS.visibleLayers} a la vez)` : "";
			const tracksAtOnce = budget.peakActiveTracks !== undefined ? ` (${budget.peakActiveTracks}/${MOTION_LIMITS.activeTracks} a la vez)` : "";
			b.textContent = `Capas ${budget.layers ?? "?"}/${MOTION_LIMITS.layers}${atOnce} · pistas ${budget.tracks ?? "?"}/${MOTION_LIMITS.tracks}${tracksAtOnce} · segmentos ${budget.segments ?? "?"} · figuras ${budget.shapes ?? "?"}`;
			host.appendChild(b);
		}
		const list = document.createElement("ul");
		list.style.cssText = "margin:0; padding-left:18px; display:flex; flex-direction:column; gap:3px;";
		for (const err of errors.slice(0, 40)) {
			const li = document.createElement("li");
			li.style.color = StudioTokens.colors.danger;
			li.textContent = err;
			list.appendChild(li);
		}
		for (const note of (result.notes ?? []).slice(0, 10)) {
			const li = document.createElement("li");
			li.style.color = StudioTokens.colors.warning;
			li.textContent = note;
			list.appendChild(li);
		}
		if (list.childElementCount) host.appendChild(list);
	}
}
