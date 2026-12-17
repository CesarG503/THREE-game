import type {
	DeathScreenConfig,
	DeathScreenElement,
	ExperienceModeProfile,
} from "../../types/experienceMode.types";
import { normalizeDeathScreenBackground } from "../../types/experienceMode.types";
import { StudioTokens } from "../studio/StudioTokens";
import { renderStudioIcon } from "../studio/StudioIcons";
import { StudioBackgroundManager } from "../studio/StudioBackgroundManager";
import {
	createMotionRenderer,
	type MotionRenderer,
} from "../studio/MotionCompositionRenderer";
import type {
	MotionPhaseName,
	MotionPreviewController,
} from "../studio/MotionTimeline";
import {
	MOTION_CONTEXT_VARIABLES,
	MOTION_FONTS,
	MOTION_LAYER_METADATA_KEYS,
	MOTION_LIMITS,
	VOLATILE_VARIABLES,
	closestMotionFont,
	expandMotionTimeline,
	motionGroups,
	resolveTrackStart,
	staggerUpperBound,
	trackLayerIds,
	upgradeMotionComposition,
	validateMotionJson,
	type MotionBackgroundScene,
	type MotionBackgroundTrack,
	type MotionComposition,
	type MotionLayer,
	type MotionTrack,
	type MotionTrackPhase,
} from "../studio/ViperMotion";
import { buildDeathThumbnailComposition, elementsDescribeMotionLayers } from "./ScreenCards";

export interface MotionQuickEditorSaveResult {
	version: number;
	hasPendingChanges?: boolean;
}

export interface MotionQuickEditorHandoff {
	draft: DeathScreenConfig;
	baseline: DeathScreenConfig;
	dirty: boolean;
}

export interface MotionQuickEditorOptions {
	mode: ExperienceModeProfile;
	variables: Record<string, string>;
	templateMotion?: MotionComposition | null;
	returnFocusTo?: HTMLElement | null;
	onSaveAndApply: (updatedDeathScreen: DeathScreenConfig) => Promise<MotionQuickEditorSaveResult>;
	onOpenAdvancedStudio: (handoff: MotionQuickEditorHandoff) => void;
	onTestInGame: (draftMode: ExperienceModeProfile, onDone: () => void) => void;
	onResolveTemplateDefaults?: (current: DeathScreenConfig) => DeathScreenConfig | null;
	onClose?: () => void;
	/** Estado al que vuelve «Cancelar» cuando Personalizar se reabre al volver del Studio. */
	baseline?: DeathScreenConfig;
	/** Se llama solo cuando el usuario descarta (Cancelar, X, clic fuera, Escape) y existe baseline. */
	onDiscard?: () => void;
}

export interface MotionQuickEditorHandle {
	close(): void;
}

type BackgroundPresetChoice = "" | "bg_3d_vignette" | "bg_proc_competitivo" | "bg_voxel_cubes";
type TitleEnterChoice = "template" | "rise" | "revelar" | "descifrar" | "reconstruir" | "cascada" | "barrido";
type TitleAmbientChoice = "quieto" | "ola" | "pulso" | "flotar";
type TitleExitChoice = "template" | "fragmentar" | "barrido";

const TITLE_ANIM_NAME_PREFIX = "Animación del título";

const TITLE_ENTER_OPTIONS: ReadonlyArray<{ value: TitleEnterChoice; label: string }> = [
	{ value: "template", label: "La de la plantilla" },
	{ value: "rise", label: "Letras que suben" },
	{ value: "revelar", label: "Palabras que aparecen" },
	{ value: "descifrar", label: "Descifrar" },
	{ value: "reconstruir", label: "Reconstruir" },
	{ value: "cascada", label: "Cascada" },
	{ value: "barrido", label: "Barrido" },
];

const TITLE_AMBIENT_OPTIONS: ReadonlyArray<{ value: TitleAmbientChoice; label: string }> = [
	{ value: "quieto", label: "Quieto" },
	{ value: "ola", label: "Ola" },
	{ value: "pulso", label: "Pulso" },
	{ value: "flotar", label: "Flotar" },
];

const TITLE_EXIT_OPTIONS: ReadonlyArray<{ value: TitleExitChoice; label: string }> = [
	{ value: "template", label: "La de la plantilla" },
	{ value: "fragmentar", label: "Se rompe en pedazos" },
	{ value: "barrido", label: "Barrido" },
];

const TEXT_EDITABLE_TYPES = new Set(["title", "subtitle", "text", "badge", "action_button"]);
const FONT_APPLY_ALL_TYPES = new Set(["title", "subtitle", "text", "badge", "action_button", "respawn_countdown"]);
const VALID_MOTION_ACTIONS = new Set(["respawn", "spectate", "restart", "lobby"]);

const SUPPORTED_V1_STYLE_KEYS = new Set([
	"fontSize", "fontWeight", "fontFamily", "color", "textAlign", "textTransform",
	"letterSpacing", "lineHeight", "backgroundColor", "borderColor", "borderWidth",
	"borderRadius", "opacity", "padding", "boxShadow", "textShadow", "rotation",
	"scaleX", "scaleY", "gradient", "filter", "clipPath",
]);
const SUPPORTED_V2_STYLE_KEYS = new Set([
	...SUPPORTED_V1_STYLE_KEYS,
	"fontStyle", "perspective", "mixBlendMode", "zIndex", "transformOrigin",
]);

const FONT_OPTIONS: ReadonlyArray<{ key: string; label: string }> = [
	{ key: "rajdhani", label: "Rajdhani" },
	{ key: "inter", label: "Inter" },
	{ key: "mono", label: "Mono" },
	{ key: "serif", label: "Serif" },
	{ key: "display", label: "Display" },
	{ key: "rounded", label: "Redondeada" },
];

const BACKGROUND_OPTIONS: ReadonlyArray<{ value: BackgroundPresetChoice; label: string }> = [
	{ value: "", label: "Ninguno" },
	{ value: "bg_3d_vignette", label: "Viñeta 3D" },
	{ value: "bg_proc_competitivo", label: "Competitivo" },
	{ value: "bg_voxel_cubes", label: "Cubos 3D" },
];

const ACCENT_SWATCHES: ReadonlyArray<{ hex: string; name: string }> = [
	{ hex: "#00d2ff", name: "Cian" },
	{ hex: "#ff7a1a", name: "Naranja" },
	{ hex: "#ff3b47", name: "Rojo" },
	{ hex: "#f5c542", name: "Dorado" },
	{ hex: "#10b981", name: "Verde" },
	{ hex: "#a855f7", name: "Violeta" },
	{ hex: "#f8fafc", name: "Blanco" },
];

const PRIMARY_DEATH_VARIABLES: readonly string[] = [
	"killer_name",
	"killer_weapon",
	"cause",
	"countdown",
	"remaining_lives",
	"details",
	"game_mode",
	"score",
];


function prefersReducedMotion(): boolean {
	return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeHex6(color: unknown): string | null {
	if (typeof color !== "string") return null;
	const trimmed = color.trim();
	const match = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
	if (!match) return null;
	const raw = match[1]!.toLowerCase();
	if (raw.length === 3 || raw.length === 4) {
		return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
	}
	return `#${raw.slice(0, 6)}`;
}

function hexToRgb(hex6: string): [number, number, number] {
	return [
		parseInt(hex6.slice(1, 3), 16),
		parseInt(hex6.slice(3, 5), 16),
		parseInt(hex6.slice(5, 7), 16),
	];
}

function rgbToHex(r: number, g: number, b: number): string {
	const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
	return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixHex(baseHex: string, targetHex: string, ratio: number): string {
	const [r1, g1, b1] = hexToRgb(baseHex);
	const [r2, g2, b2] = hexToRgb(targetHex);
	return rgbToHex(
		r1 + (r2 - r1) * ratio,
		g1 + (g2 - g1) * ratio,
		b1 + (b2 - b1) * ratio,
	);
}

function isNeutralHex(hex6: string): boolean {
	const [r, g, b] = hexToRgb(hex6);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	if (max - min < 22) return true;
	if (max < 45) return true;
	if (min > 225) return true;
	return false;
}

function buildCubePalette(accentHex: string, count: number): string[] {
	const palette = [
		accentHex,
		mixHex(accentHex, "#101624", 0.52),
		mixHex(accentHex, "#ffffff", 0.52),
		mixHex(accentHex, "#1b2438", 0.35),
		mixHex(accentHex, "#ffffff", 0.3),
		mixHex(accentHex, "#0c101b", 0.65),
	];
	return palette.slice(0, Math.max(1, Math.min(6, count)));
}

function replaceColorInString(text: string, sourceHexes: readonly string[], nextHex: string): string {
	let out = text;
	const [nr, ng, nb] = hexToRgb(nextHex);
	for (const src of sourceHexes) {
		if (src === nextHex) continue;
		const hexPattern = new RegExp(`${escapeRegExp(src)}([0-9a-f]{2})?\\b`, "gi");
		out = out.replace(hexPattern, (_m, alpha?: string) => (alpha ? `${nextHex}${alpha}` : nextHex));
		const [sr, sg, sb] = hexToRgb(src);
		const rgbPattern = new RegExp(`rgba?\\(\\s*${sr}\\s*,\\s*${sg}\\s*,\\s*${sb}(\\s*,\\s*[^)]+)?\\)`, "gi");
		out = out.replace(rgbPattern, (_m, alphaPart?: string) =>
			alphaPart ? `rgba(${nr}, ${ng}, ${nb}${alphaPart})` : `rgb(${nr}, ${ng}, ${nb})`,
		);
	}
	return out;
}

function detectDominantElementAccent(elements: readonly DeathScreenElement[]): string | null {
	const scores = new Map<string, number>();
	const styleKeys = ["color", "backgroundColor", "borderColor", "boxShadow", "textShadow", "gradient"] as const;
	for (const el of elements) {
		const style = el.style as Record<string, unknown> | undefined;
		if (!style) continue;
		const baseWeight = el.type === "action_button" || el.type === "panel" || el.type === "respawn_countdown" ? 3 : 1;
		for (const key of styleKeys) {
			const val = style[key];
			if (typeof val !== "string") continue;
			for (const match of val.matchAll(/#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/gi)) {
				const hex6 = normalizeHex6(match[0]);
				if (!hex6 || isNeutralHex(hex6)) continue;
				scores.set(hex6, (scores.get(hex6) ?? 0) + baseWeight);
			}
		}
	}
	let best: string | null = null;
	let bestScore = 0;
	for (const [hex, score] of scores.entries()) {
		if (score > bestScore) {
			best = hex;
			bestScore = score;
		}
	}
	return best;
}

function stringContainsAnyHex(text: string | undefined, hexes: readonly string[]): boolean {
	if (!text) return false;
	const lower = text.toLowerCase();
	return hexes.some((h) => lower.includes(h));
}

function applyAccentColorToDraft(
	draft: DeathScreenConfig,
	previousAccent: string,
	nextAccentRaw: string,
	trackedUiAccent: string | null,
): string {
	const nextHex = normalizeHex6(nextAccentRaw) ?? "#00d2ff";
	const prevHex = normalizeHex6(previousAccent);
	const sources = new Set<string>();
	if (prevHex) sources.add(prevHex);
	if (trackedUiAccent) sources.add(trackedUiAccent);

	const motion = draft.motion as MotionComposition | undefined;
	const elements = draft.elements || [];
	const sourceList = [...sources];

	let foundInUi = stringContainsAnyHex(draft.customCss, sourceList) || stringContainsAnyHex(motion?.css, sourceList);
	if (!foundInUi) {
		for (const el of elements) {
			const style = el.style as Record<string, unknown> | undefined;
			if (!style) continue;
			for (const v of Object.values(style)) {
				if (typeof v === "string" && stringContainsAnyHex(v, sourceList)) {
					foundInUi = true;
					break;
				}
			}
			if (foundInUi) break;
		}
	}
	if (!foundInUi) {
		const dominant = detectDominantElementAccent(elements);
		if (dominant) sources.add(dominant);
	}

	const allSources = [...sources];
	const styleKeysToUpdate = ["color", "backgroundColor", "borderColor", "boxShadow", "textShadow", "gradient"];

	for (const el of elements) {
		const style = el.style as Record<string, unknown> | undefined;
		if (!style) continue;
		for (const key of styleKeysToUpdate) {
			const val = style[key];
			if (typeof val === "string") {
				style[key] = replaceColorInString(val, allSources, nextHex);
			}
		}
	}

	if (typeof draft.customCss === "string" && draft.customCss.length > 0) {
		draft.customCss = replaceColorInString(draft.customCss, allSources, nextHex);
	}

	if (motion && typeof motion === "object") {
		if (typeof motion.css === "string" && motion.css.length > 0) {
			motion.css = replaceColorInString(motion.css, allSources, nextHex);
		}
		if (motion.backgroundScene && Array.isArray(motion.backgroundScene.colors) && motion.backgroundScene.colors.length > 0) {
			motion.backgroundScene.colors = buildCubePalette(nextHex, motion.backgroundScene.colors.length);
		}
		if (motion.params) {
			for (const [key, param] of Object.entries(motion.params)) {
				if (param.type !== "color") continue;
				const paramHex = normalizeHex6(param.value);
				if ((paramHex && sources.has(paramHex)) || key === "accent" || key === "primary") {
					param.value = nextHex;
				}
			}
		}
	}

	if (draft.background?.cubePrimaryColor) {
		draft.background.cubePrimaryColor = nextHex;
	}
	draft.accentColor = nextHex;
	return nextHex;
}

/** Rebuilds `motion.layers` from `draft.elements` while preserving v2 layer metadata and valid v2 font keys.
 * Leaves the composition untouched when the elements are not a view of it. */
export function syncMotionLayersFromElements(
	motion: MotionComposition,
	elements: readonly DeathScreenElement[],
	customCss?: string,
): MotionComposition {
	// Never rebuild a composition from elements that are not its view (see elementsDescribeMotionLayers).
	if (!elementsDescribeMotionLayers(elements, motion.layers)) return motion;
	const v2 = motion.schemaVersion === 2;
	const allowedStyles = v2 ? SUPPORTED_V2_STYLE_KEYS : SUPPORTED_V1_STYLE_KEYS;
	const prevById = new Map<string, MotionLayer>();
	for (const layer of motion.layers || []) {
		prevById.set(layer.id, layer);
	}

	const studioGroupFrameIds = new Set<string>();
	for (const element of elements) {
		if (element.groupId && element.groupId !== element.id) {
			studioGroupFrameIds.add(element.groupId);
		}
	}
	const sourceElements = v2
		? elements.filter((element) => !(element.type === "container" && studioGroupFrameIds.has(element.id)))
		: elements;

	motion.layers = sourceElements.map((element) => {
		const prev = prevById.get(element.id);
		const style: Record<string, string | number> = {};
		for (const [rawKey, rawValue] of Object.entries(element.style || {})) {
			const key = v2 && rawKey === "blendMode" ? "mixBlendMode" : rawKey;
			if (!allowedStyles.has(key)) continue;
			if (typeof rawValue !== "string" && typeof rawValue !== "number") continue;
			if (key === "fontFamily" && typeof rawValue === "string" && v2) {
				if (Object.prototype.hasOwnProperty.call(MOTION_FONTS, rawValue) || /^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(rawValue)) {
					style[key] = rawValue;
				} else {
					style[key] = closestMotionFont(rawValue);
				}
			} else {
				style[key] = rawValue;
			}
		}

		const nextLayer: MotionLayer = {
			id: element.id,
			type: element.type,
			content: element.content ?? "",
			x: element.x,
			y: element.y,
			width: element.width,
			height: element.height,
			style,
		};
		if (element.action && VALID_MOTION_ACTIONS.has(element.action)) {
			nextLayer.action = element.action;
		}
		if (prev) {
			for (const key of MOTION_LAYER_METADATA_KEYS) {
				if (prev[key] !== undefined) {
					(nextLayer as unknown as Record<string, unknown>)[key] = structuredClone(prev[key]);
				}
			}
		}
		if (v2 && element.groupId) {
			let normalized = element.groupId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
			if (!/^[a-z]/.test(normalized)) normalized = `g-${normalized}`;
			nextLayer.group = normalized.slice(0, 64);
		}
		return nextLayer;
	});

	if (customCss !== undefined) {
		if (customCss.trim().length > 0) motion.css = customCss;
		else delete motion.css;
	}
	return motion;
}

function syncButtonsWithElements(draft: DeathScreenConfig): void {
	const actionEls = (draft.elements || []).filter((el) => el.type === "action_button");
	if (actionEls.length === 0) return;
	const prevById = new Map((draft.buttons || []).map((b) => [b.id, b]));
	draft.buttons = actionEls.map((el, idx) => {
		const prev = prevById.get(el.id) ?? draft.buttons?.[idx];
		return {
			id: el.id || prev?.id || `btn_${idx}`,
			label: (el.content ?? "").trim() || prev?.label || "Aceptar",
			action: el.action || prev?.action || "respawn",
			isPrimary: el.isPrimary !== undefined ? Boolean(el.isPrimary) : Boolean(prev?.isPrimary),
		};
	});
}

function resolveBackgroundChoice(draft: DeathScreenConfig): BackgroundPresetChoice {
	const motion = draft.motion as Partial<MotionComposition> | undefined;
	if (motion?.backgroundPreset === "bg_3d_vignette") return "bg_3d_vignette";
	if (motion?.backgroundPreset === "bg_proc_competitivo") return "bg_proc_competitivo";
	if (motion?.backgroundPreset === "bg_voxel_cubes") return "bg_voxel_cubes";
	if (motion) return "";
	if (draft.background?.animation?.enabled && draft.background.animation.type === "voxel_cubes") {
		return "bg_voxel_cubes";
	}
	if (draft.background?.type === "color" && (draft.background.color === "transparent" || draft.background.overlayOpacity === 0)) {
		return "";
	}
	return "bg_3d_vignette";
}

function createDefaultCubeScene(accentHex: string): MotionBackgroundScene {
	return {
		layout: "orbital",
		count: 14,
		colors: buildCubePalette(accentHex, 3),
		size: 52,
		spread: 1.15,
		depth: 900,
		perspective: 900,
		positionX: 0,
		positionY: 0,
		positionZ: -200,
		formation: 1,
		speed: 0.9,
		intensity: 0.72,
		orbit: 0.75,
		cameraX: 6,
		cameraY: -12,
		rotation: 0,
		glow: 0.55,
	};
}

function formatSeconds(ms: number): string {
	return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}

function resolveCurrentPhase(controller: MotionPreviewController, time: number): MotionPhaseName {
	const { enter, exit } = controller.phases;
	if (time < enter.end) return "enter";
	if (time < exit.start) return "ambient";
	return "exit";
}

function findVolatileVariables(content: string | undefined): string[] {
	if (!content) return [];
	const found: string[] = [];
	for (const match of content.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
		const token = match[1]!;
		if (VOLATILE_VARIABLES.has(token) && !found.includes(token)) {
			found.push(token);
		}
	}
	return found;
}

function getTrackPhase(track: MotionTrack): MotionTrackPhase {
	return track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
}

function isSoleTargetTrack(track: MotionTrack, layerId: string): boolean {
	return track.target === layerId && !track.targets && !track.group;
}

function isTitleAnimTrack(track: MotionTrack): boolean {
	return typeof track.name === "string" && track.name.startsWith(TITLE_ANIM_NAME_PREFIX);
}

function stripLayerFromTrack(
	track: MotionTrack,
	layerId: string,
	groups: Map<string, string[]>,
): MotionTrack | null {
	const ids = trackLayerIds(track, groups);
	if (!ids.includes(layerId)) return track;
	const remaining = ids.filter((id) => id !== layerId);
	if (!remaining.length) return null;
	const copy = structuredClone(track);
	delete copy.target;
	delete copy.group;
	copy.targets = remaining;
	return copy;
}

function estimateSegmentCount(content: string | undefined, kind: "chars" | "words" | "lines"): number {
	const text = content ?? "";
	if (kind === "chars") {
		const filled = text.replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "x".repeat(MOTION_LIMITS.variableLength));
		return Array.from(filled.replace(/\s+/g, "")).length;
	}
	if (kind === "words") {
		const vars = text.match(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)?.length ?? 0;
		return Math.max(1, text.trim().split(/\s+/).filter(Boolean).length + vars * 2);
	}
	return 12;
}

function buildTitleEnterTrack(choice: Exclude<TitleEnterChoice, "template">, titleId: string, at: number): MotionTrack {
	if (choice === "rise") {
		return {
			name: `${TITLE_ANIM_NAME_PREFIX} · Entrada`,
			target: titleId,
			segments: "chars",
			phase: "enter",
			at,
			duration: 700,
			properties: {
				translateY: ["110%", "0%"],
				opacity: [0, 1],
			},
			ease: "outExpo",
			stagger: { each: 35, from: "first" },
		};
	}
	const specs: Record<
		Exclude<TitleEnterChoice, "template" | "rise">,
		{ effect: string; segments: "chars" | "words"; options: Record<string, unknown> }
	> = {
		revelar: { effect: "revelar", segments: "words", options: { direction: "up", distance: 40, each: 60, from: "first" } },
		descifrar: { effect: "descifrar", segments: "chars", options: { each: 25 } },
		reconstruir: { effect: "reconstruir", segments: "chars", options: { scatter: 220, spin: 180, each: 18, seed: 7 } },
		cascada: { effect: "cascada", segments: "chars", options: { height: 120, each: 40 } },
		barrido: { effect: "barrido", segments: "words", options: { direction: "right", each: 55 } },
	};
	const spec = specs[choice];
	return {
		name: `${TITLE_ANIM_NAME_PREFIX} · Entrada`,
		effect: spec.effect,
		target: titleId,
		segments: spec.segments,
		phase: "enter",
		at,
		duration: 700,
		options: spec.options,
		editable: true,
	} as unknown as MotionTrack;
}

function buildTitleAmbientTrack(choice: Exclude<TitleAmbientChoice, "quieto">, titleId: string): MotionTrack {
	if (choice === "ola") {
		return {
			name: `${TITLE_ANIM_NAME_PREFIX} · Ambiente`,
			effect: "ola",
			target: titleId,
			segments: "words",
			phase: "ambient",
			at: 0,
			duration: 1800,
			options: { amplitude: 10, each: 80 },
			editable: true,
		} as unknown as MotionTrack;
	}
	if (choice === "pulso") {
		return {
			name: `${TITLE_ANIM_NAME_PREFIX} · Ambiente`,
			effect: "pulso",
			target: titleId,
			phase: "ambient",
			at: 0,
			duration: 1800,
			options: { amount: 0.06 },
			editable: true,
		} as unknown as MotionTrack;
	}
	return {
		name: `${TITLE_ANIM_NAME_PREFIX} · Ambiente`,
		effect: "flotar",
		target: titleId,
		phase: "ambient",
		at: 0,
		duration: 1800,
		options: { amplitude: 8, tilt: 2 },
		editable: true,
	} as unknown as MotionTrack;
}

function buildTitleExitTrack(choice: Exclude<TitleExitChoice, "template">, titleId: string, at: number): MotionTrack {
	if (choice === "fragmentar") {
		return {
			name: `${TITLE_ANIM_NAME_PREFIX} · Salida`,
			effect: "fragmentar",
			target: titleId,
			segments: "chars",
			phase: "exit",
			at,
			duration: 600,
			options: { scatter: 320, spin: 240, each: 12, seed: 3 },
			editable: true,
		} as unknown as MotionTrack;
	}
	return {
		name: `${TITLE_ANIM_NAME_PREFIX} · Salida`,
		effect: "barrido",
		target: titleId,
		segments: "words",
		phase: "exit",
		at,
		duration: 600,
		options: { direction: "right", each: 45 },
		editable: true,
	} as unknown as MotionTrack;
}

function ensureMotionDurationCoversTimeline(
	motion: MotionComposition,
	liveTitleId: string | null,
	liveTitleContent: string | undefined,
	minDuration: number,
): void {
	let maxTrackEnd = minDuration;
	const groups = motionGroups(motion);
	const expandedAll = expandMotionTimeline(motion.timeline || []);
	for (const track of expandedAll) {
		const start = resolveTrackStart(track, motion.labels);
		const ids = trackLayerIds(track, groups);
		let count = Math.max(1, ids.length);
		if (track.segments) {
			count = ids.reduce((sum, id) => {
				const content = liveTitleId && id === liveTitleId
					? liveTitleContent
					: motion.layers.find((layer) => layer.id === id)?.content;
				return sum + estimateSegmentCount(content, track.segments!);
			}, 0);
		}
		const maxDelay = staggerUpperBound(track.stagger, count);
		const cycles = getTrackPhase(track) === "ambient" ? 1 : (track.loop ?? 0) + 1;
		const end = start + maxDelay + track.duration * cycles;
		if (Number.isFinite(end) && end > maxTrackEnd) maxTrackEnd = end;
	}
	motion.durationMs = Math.min(MOTION_LIMITS.durationMs, Math.ceil(maxTrackEnd));
	if (typeof motion.speed === "number" && motion.durationMs / motion.speed > MOTION_LIMITS.durationMs) {
		motion.speed = Math.min(2, Math.ceil((motion.durationMs / MOTION_LIMITS.durationMs) * 20) / 20);
	}
}

function detectTitleAnimChoices(motion: MotionComposition | undefined): {
	enter: TitleEnterChoice;
	ambient: TitleAmbientChoice;
	exit: TitleExitChoice;
} {
	const result: { enter: TitleEnterChoice; ambient: TitleAmbientChoice; exit: TitleExitChoice } = {
		enter: "template",
		ambient: "quieto",
		exit: "template",
	};
	if (!motion) return result;
	const titleLayer = (motion.layers || []).find((layer) => layer.type === "title");
	if (!titleLayer) return result;
	const groups = motionGroups(motion);
	const titleTracks = (motion.timeline || []).filter((track) => isSoleTargetTrack(track, titleLayer.id));
	const anyTitleTracks = (motion.timeline || []).filter((track) => trackLayerIds(track, groups).includes(titleLayer.id));

	const enterTrack = titleTracks.find((track) => getTrackPhase(track) === "enter" && isTitleAnimTrack(track));
	if (enterTrack) {
		if (
			enterTrack.effect === "revelar" ||
			enterTrack.effect === "descifrar" ||
			enterTrack.effect === "reconstruir" ||
			enterTrack.effect === "cascada" ||
			enterTrack.effect === "barrido"
		) {
			result.enter = enterTrack.effect;
		} else if (enterTrack.segments === "chars" && enterTrack.properties?.translateY) {
			result.enter = "rise";
		}
	}

	const ambientTrack =
		titleTracks.find((track) => getTrackPhase(track) === "ambient") ??
		anyTitleTracks.find((track) => getTrackPhase(track) === "ambient");
	if (ambientTrack && (ambientTrack.effect === "ola" || ambientTrack.effect === "pulso" || ambientTrack.effect === "flotar")) {
		result.ambient = ambientTrack.effect;
	}

	const exitTrack = titleTracks.find((track) => getTrackPhase(track) === "exit" && isTitleAnimTrack(track));
	if (exitTrack && (exitTrack.effect === "fragmentar" || exitTrack.effect === "barrido")) {
		result.exit = exitTrack.effect;
	}

	return result;
}

interface TextFieldBinding {
	element: DeathScreenElement;
	input: HTMLInputElement;
	label: string;
}

/**
 * Beginner-friendly modal editor for customizing a mode's death screen without opening the advanced Studio.
 * Works on a deep clone of `mode.deathScreen` and only commits when the creator clicks "Guardar y aplicar".
 */
export function openMotionQuickEditor(options: MotionQuickEditorOptions): MotionQuickEditorHandle {
	const returnFocus = options.returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
	let activeBaseline: DeathScreenConfig | undefined = options.baseline ? structuredClone(options.baseline) : undefined;
	let savedSnapshot: DeathScreenConfig | null = null;
	const initialSnapshot: DeathScreenConfig = structuredClone(options.baseline ?? options.mode.deathScreen);
	let draft: DeathScreenConfig = structuredClone(options.mode.deathScreen);
	let dirty = options.baseline !== undefined
		? JSON.stringify(options.mode.deathScreen) !== JSON.stringify(options.baseline)
		: false;
	let draftRevision = 0;
	let closed = false;
	let isSaving = false;
	let inGamePreviewActive = false;
	let trackedUiAccent: string | null = null;
	let applyFontToAll = false;
	let showAllVariables = false;

	const initialMotion = draft.motion as MotionComposition | undefined;
	const validatedTemplateMotion = options.templateMotion
		? (validateMotionJson(options.templateMotion, { context: "death" }).composition ?? null)
		: null;
	const hasKnownTemplate = Boolean(validatedTemplateMotion);
	const captureMotionOriginals = (motion: MotionComposition | undefined) => {
		const base = motion ? (upgradeMotionComposition(motion, { context: "death" }).composition ?? motion) : undefined;
		const layers = structuredClone(base?.layers ?? []);
		return {
			timeline: structuredClone(base?.timeline ?? []),
			layers,
			groups: motionGroups({ layers }),
			labels: base?.labels ? structuredClone(base.labels) : undefined,
			durationMs: typeof base?.durationMs === "number" ? base.durationMs : 2500,
		};
	};
	let stashedCubeScene: MotionBackgroundScene | undefined = initialMotion?.backgroundScene
		? structuredClone(initialMotion.backgroundScene)
		: undefined;
	let stashedCubeTimeline: MotionBackgroundTrack[] | undefined = initialMotion?.backgroundTimeline
		? structuredClone(initialMotion.backgroundTimeline)
		: undefined;
	let initialOriginals = captureMotionOriginals(validatedTemplateMotion ?? initialMotion);
	let originalTimelineSnapshot: MotionTrack[] = initialOriginals.timeline;
	let originalLayersSnapshot: MotionLayer[] = initialOriginals.layers;
	let originalGroupsSnapshot: Map<string, string[]> = initialOriginals.groups;
	let originalLabelsSnapshot: Record<string, number> | undefined = initialOriginals.labels;
	let originalDurationSnapshot: number = initialOriginals.durationMs;
	let titleAnimChoices = detectTitleAnimChoices(initialMotion);
	let refreshTitleAnimAvailability: (() => void) | null = null;

	const reducedMotion = prefersReducedMotion();

	// ─── Modal Overlay & Shell ───────────────────────────────────────────────

	const overlay = document.createElement("div");
	overlay.className = "viper-motion-quick-editor-modal";
	overlay.setAttribute("role", "dialog");
	overlay.setAttribute("aria-modal", "true");
	overlay.setAttribute("aria-label", "Personalizar pantalla de muerte");
	overlay.style.cssText = `
		position:fixed;inset:0;z-index:10045;
		background:rgba(4,7,12,0.84);backdrop-filter:blur(6px);
		display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;
		font-family:${StudioTokens.typography.fontFamily};color:${StudioTokens.colors.textPrimary};
	`;

	const styleEl = document.createElement("style");
	styleEl.textContent = `
		.viper-motion-quick-editor-modal button:focus-visible,
		.viper-motion-quick-editor-modal input:focus-visible,
		.viper-motion-quick-editor-modal select:focus-visible,
		.viper-motion-quick-editor-modal summary:focus-visible,
		.viper-motion-quick-editor-modal [tabindex]:focus-visible {
			outline: 2px solid #00d2ff !important;
			outline-offset: 2px !important;
		}
		.viper-mqe-btn:not(:disabled):hover {
			filter: brightness(1.12);
		}
		.viper-mqe-chip:not(:disabled):hover {
			border-color: #00d2ff !important;
			color: #f1f5f9 !important;
		}
		.viper-mqe-swatch:hover {
			transform: scale(1.1);
		}
		.viper-mqe-stage-wrap:fullscreen {
			background: #05070b !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			padding: 0 !important;
			border: none !important;
			border-radius: 0 !important;
		}
		.viper-mqe-stage-wrap:fullscreen .viper-mqe-stage-box {
			width: min(100vw, calc(100vh * 16 / 9)) !important;
			max-height: 100vh !important;
			border-radius: 0 !important;
		}
		.viper-mqe-fs-exit {
			display: none;
		}
		.viper-mqe-stage-wrap:fullscreen .viper-mqe-fs-exit {
			display: inline-flex;
		}
		.viper-mqe-details > summary {
			list-style: none;
			cursor: pointer;
			user-select: none;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			padding: 8px 10px;
			border-radius: 6px;
			background: ${StudioTokens.colors.surface2};
			border: 1px solid ${StudioTokens.colors.borderNormal};
			font-size: 12px;
			font-weight: 600;
			color: ${StudioTokens.colors.textSecondary};
		}
		.viper-mqe-details > summary::-webkit-details-marker {
			display: none;
		}
		.viper-mqe-details[open] .viper-mqe-chevron {
			transform: rotate(90deg);
		}
		.viper-mqe-chevron {
			transition: transform 0.14s ease;
			display: inline-flex;
		}
		@media (max-width: 700px) {
			.viper-motion-quick-editor-modal { padding: 8px !important; }
			.viper-mqe-dialog { width: 100% !important; height: calc(100dvh - 16px) !important; }
			.viper-mqe-body { flex-direction: column !important; }
			.viper-mqe-preview-col {
				order: 0; flex: 0 0 240px !important; width: 100% !important;
				padding: 8px !important; gap: 6px !important;
				border-bottom: 1px solid ${StudioTokens.colors.borderSubtle};
			}
			.viper-mqe-stage-wrap { padding: 4px !important; }
			.viper-mqe-sidebar {
				order: 1; flex: 1 1 auto !important; width: 100% !important;
				border-right: 0 !important; padding: 10px 12px !important;
			}
			.viper-mqe-footer { flex-wrap: wrap; gap: 8px !important; padding: 8px 12px !important; }
			.viper-mqe-status { display: none !important; }
			.viper-mqe-footer-actions { width: 100%; justify-content: space-between; gap: 6px !important; }
			.viper-mqe-footer-actions > button { white-space: nowrap; padding: 8px !important; }
		}
	`;
	overlay.appendChild(styleEl);

	const dialog = document.createElement("div");
	dialog.className = "viper-mqe-dialog";
	dialog.style.cssText = `
		width:min(1120px, 96vw);height:min(720px, 92vh);
		display:flex;flex-direction:column;overflow:hidden;
		background:${StudioTokens.colors.surface1};
		border:1px solid ${StudioTokens.colors.borderNormal};
		border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.78);
	`;

	// ─── Header ──────────────────────────────────────────────────────────────

	const header = document.createElement("header");
	header.style.cssText = `
		display:flex;align-items:center;justify-content:space-between;gap:12px;
		padding:12px 18px;background:${StudioTokens.colors.surface2};
		border-bottom:1px solid ${StudioTokens.colors.borderSubtle};flex-shrink:0;
	`;

	const titleWrap = document.createElement("div");
	titleWrap.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;";
	const heading = document.createElement("h2");
	heading.textContent = "Personalizar pantalla de muerte";
	heading.style.cssText = "margin:0;font-size:15px;font-weight:700;color:#f1f5f9;";
	const subtitleEl = document.createElement("span");
	const templateTitle = (draft.motion as Partial<MotionComposition> | undefined)?.name || draft.title || "Pantalla de muerte";
	subtitleEl.textContent = `Modo: ${options.mode.name} · ${templateTitle}`;
	subtitleEl.style.cssText = `font-size:11.5px;color:${StudioTokens.colors.textSecondary};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
	titleWrap.append(heading, subtitleEl);

	const closeXBtn = document.createElement("button");
	closeXBtn.type = "button";
	closeXBtn.className = "viper-mqe-btn";
	closeXBtn.setAttribute("aria-label", "Cerrar personalización");
	closeXBtn.title = "Cerrar (Esc)";
	closeXBtn.innerHTML = renderStudioIcon("x", 16);
	closeXBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;
		border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};cursor:pointer;flex-shrink:0;
	`;
	header.append(titleWrap, closeXBtn);

	// ─── Main Split Body ─────────────────────────────────────────────────────

	const body = document.createElement("div");
	body.className = "viper-mqe-body";
	body.style.cssText = "display:flex;flex:1;min-height:0;overflow:hidden;";

	// Left Sidebar (Controls ~360px)
	const sidebar = document.createElement("aside");
	sidebar.className = "viper-mqe-sidebar";
	sidebar.setAttribute("aria-label", "Controles de personalización");
	sidebar.style.cssText = `
		width:360px;flex:0 0 360px;min-height:0;overflow-y:auto;
		padding:14px 16px;box-sizing:border-box;
		border-right:1px solid ${StudioTokens.colors.borderSubtle};
		background:${StudioTokens.colors.surface1};
		display:flex;flex-direction:column;gap:14px;
	`;

	// Right Stage Column
	const previewCol = document.createElement("section");
	previewCol.className = "viper-mqe-preview-col";
	previewCol.setAttribute("aria-label", "Vista previa de la pantalla de muerte");
	previewCol.style.cssText = `
		flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;
		justify-content:center;gap:12px;padding:16px 18px;box-sizing:border-box;
		background:${StudioTokens.colors.surfaceBase};overflow:hidden;
	`;

	// Stage Wrapper (Fullscreen target)
	const stageWrap = document.createElement("div");
	stageWrap.className = "viper-mqe-stage-wrap";
	stageWrap.style.cssText = `
		position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;
		background:#05070b;border:1px solid ${StudioTokens.colors.borderNormal};
		border-radius:10px;padding:10px;box-sizing:border-box;overflow:hidden;
	`;

	const stageBox = document.createElement("div");
	stageBox.className = "viper-mqe-stage-box";
	stageBox.style.cssText = `
		position:relative;width:100%;max-height:100%;aspect-ratio:16 / 9;
		border-radius:6px;overflow:hidden;background:#090b0e;
		box-shadow:0 12px 36px rgba(0,0,0,0.65);
	`;

	const stageViewport = document.createElement("div");
	stageViewport.className = "viper-mqe-stage-viewport";
	stageViewport.style.cssText = `
		position:absolute;top:0;left:0;width:1920px;height:1080px;
		transform-origin:top left;pointer-events:none;overflow:hidden;
	`;

	const stageErrorBox = document.createElement("div");
	stageErrorBox.style.cssText = `
		display:none;position:absolute;inset:0;align-items:center;justify-content:center;
		padding:20px;text-align:center;background:rgba(9,11,14,0.92);
		color:${StudioTokens.colors.warning};font-size:12.5px;line-height:1.45;
	`;

	stageBox.append(stageViewport, stageErrorBox);

	const fsExitBtn = document.createElement("button");
	fsExitBtn.type = "button";
	fsExitBtn.className = "viper-mqe-fs-exit viper-mqe-btn";
	fsExitBtn.setAttribute("aria-label", "Salir de pantalla completa");
	fsExitBtn.innerHTML = `${renderStudioIcon("minimize", 14)} <span>Salir</span>`;
	fsExitBtn.style.cssText = `
		position:absolute;top:16px;right:16px;z-index:20;align-items:center;gap:6px;
		padding:7px 12px;border-radius:7px;border:1px solid rgba(255,255,255,0.28);
		background:rgba(9,11,14,0.84);color:#f1f5f9;font-size:12px;font-weight:700;cursor:pointer;
	`;
	fsExitBtn.onclick = () => {
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
	};

	stageWrap.append(stageBox, fsExitBtn);

	// Reduced motion notice (only shown when prefers-reduced-motion is active)
	const reducedNotice = document.createElement("div");
	reducedNotice.className = "viper-mqe-reduced-notice";
	reducedNotice.textContent = "Movimiento reducido activo en tu sistema: la vista previa muestra el fotograma estático.";
	reducedNotice.style.cssText = `
		display:${reducedMotion ? "block" : "none"};
		font-size:11.5px;color:${StudioTokens.colors.textSecondary};
		background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderNormal};
		border-radius:6px;padding:6px 10px;
	`;

	// Transport Bar
	const transport = document.createElement("div");
	transport.className = "viper-mqe-transport";
	transport.style.cssText = `
		display:flex;flex-direction:column;gap:8px;padding:10px 12px;flex-shrink:0;
		background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderNormal};
		border-radius:8px;
	`;

	const transportTopRow = document.createElement("div");
	transportTopRow.style.cssText = "display:flex;align-items:center;gap:8px;";

	const playPauseBtn = document.createElement("button");
	playPauseBtn.type = "button";
	playPauseBtn.className = "viper-mqe-btn";
	playPauseBtn.dataset.control = "play-pause";
	playPauseBtn.setAttribute("aria-label", "Pausar vista previa");
	playPauseBtn.title = "Reproducir / Pausar";
	playPauseBtn.disabled = reducedMotion;
	playPauseBtn.innerHTML = renderStudioIcon("pause", 14, "#06090f");
	playPauseBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;width:32px;height:30px;
		border-radius:6px;border:none;background:${StudioTokens.colors.accent};color:#06090f;
		cursor:${reducedMotion ? "not-allowed" : "pointer"};opacity:${reducedMotion ? "0.45" : "1"};flex-shrink:0;
	`;

	const restartBtn = document.createElement("button");
	restartBtn.type = "button";
	restartBtn.className = "viper-mqe-btn";
	restartBtn.dataset.control = "restart";
	restartBtn.setAttribute("aria-label", "Reiniciar vista previa");
	restartBtn.title = "Reiniciar desde el principio";
	restartBtn.disabled = reducedMotion;
	restartBtn.innerHTML = renderStudioIcon("rotate-ccw", 14);
	restartBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;width:32px;height:30px;
		border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
		cursor:${reducedMotion ? "not-allowed" : "pointer"};opacity:${reducedMotion ? "0.45" : "1"};flex-shrink:0;
	`;

	const scrubber = document.createElement("input");
	scrubber.type = "range";
	scrubber.dataset.control = "scrubber";
	scrubber.min = "0";
	scrubber.max = "1000";
	scrubber.step = "10";
	scrubber.value = "0";
	scrubber.disabled = reducedMotion;
	scrubber.setAttribute("aria-label", "Tiempo de la vista previa");
	scrubber.style.cssText = `flex:1;min-width:80px;cursor:${reducedMotion ? "not-allowed" : "pointer"};accent-color:${StudioTokens.colors.accent};`;

	const timeLabel = document.createElement("span");
	timeLabel.dataset.control = "time";
	timeLabel.textContent = "0.0 s / 0.0 s";
	timeLabel.style.cssText = `
		font-family:${StudioTokens.typography.fontMono};font-size:11.5px;
		color:${StudioTokens.colors.textSecondary};min-width:86px;text-align:right;white-space:nowrap;
	`;

	const fullscreenBtn = document.createElement("button");
	fullscreenBtn.type = "button";
	fullscreenBtn.className = "viper-mqe-btn";
	fullscreenBtn.dataset.control = "fullscreen";
	fullscreenBtn.setAttribute("aria-label", "Ver vista previa en pantalla completa");
	fullscreenBtn.title = "Pantalla completa";
	fullscreenBtn.innerHTML = renderStudioIcon("maximize", 14);
	fullscreenBtn.style.cssText = `
		display:inline-flex;align-items:center;justify-content:center;width:32px;height:30px;
		border-radius:6px;border:1px solid ${StudioTokens.colors.borderNormal};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
		cursor:pointer;flex-shrink:0;
	`;

	transportTopRow.append(playPauseBtn, restartBtn, scrubber, timeLabel, fullscreenBtn);

	const transportBottomRow = document.createElement("div");
	transportBottomRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;";

	const phaseGroup = document.createElement("div");
	phaseGroup.setAttribute("role", "group");
	phaseGroup.setAttribute("aria-label", "Fases de animación");
	phaseGroup.style.cssText = "display:inline-flex;align-items:center;gap:6px;";

	const phaseDefs: ReadonlyArray<{ phase: MotionPhaseName; label: string }> = [
		{ phase: "enter", label: "Entrada" },
		{ phase: "ambient", label: "Ambiente" },
		{ phase: "exit", label: "Salida" },
	];
	const phaseButtons = new Map<MotionPhaseName, HTMLButtonElement>();
	for (const def of phaseDefs) {
		const chip = document.createElement("button");
		chip.type = "button";
		chip.className = "viper-mqe-chip";
		chip.dataset.phase = def.phase;
		chip.textContent = def.label;
		chip.disabled = reducedMotion;
		chip.setAttribute("aria-pressed", def.phase === "enter" ? "true" : "false");
		chip.style.cssText = `
			padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:600;
			border:1px solid ${StudioTokens.colors.borderNormal};
			background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textSecondary};
			cursor:${reducedMotion ? "not-allowed" : "pointer"};opacity:${reducedMotion ? "0.45" : "1"};
			transition:${StudioTokens.transitions.fast};
		`;
		phaseButtons.set(def.phase, chip);
		phaseGroup.appendChild(chip);
	}

	const testInGameBtn = document.createElement("button");
	testInGameBtn.type = "button";
	testInGameBtn.className = "viper-mqe-btn";
	testInGameBtn.dataset.control = "test-in-game";
	testInGameBtn.innerHTML = `${renderStudioIcon("monitor", 13, "#ffffff")} <span>Probar en el juego</span>`;
	testInGameBtn.style.cssText = `
		display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:6px;
		border:none;background:#2a9d8f;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;
	`;

	transportBottomRow.append(phaseGroup, testInGameBtn);
	transport.append(transportTopRow, transportBottomRow);
	previewCol.append(stageWrap, reducedNotice, transport);

	body.append(sidebar, previewCol);

	// ─── Footer ──────────────────────────────────────────────────────────────

	const footer = document.createElement("footer");
	footer.className = "viper-mqe-footer";
	footer.style.cssText = `
		display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
		padding:12px 18px;background:${StudioTokens.colors.surface2};
		border-top:1px solid ${StudioTokens.colors.borderSubtle};flex-shrink:0;
	`;

	const statusEl = document.createElement("div");
	statusEl.className = "viper-mqe-status";
	statusEl.setAttribute("role", "status");
	statusEl.setAttribute("aria-live", "polite");
	statusEl.style.cssText = `font-size:12px;font-weight:600;color:${StudioTokens.colors.textSecondary};min-height:18px;flex:1;min-width:160px;`;

	const footerActions = document.createElement("div");
	footerActions.className = "viper-mqe-footer-actions";
	footerActions.style.cssText = "display:flex;align-items:center;gap:10px;flex-shrink:0;";

	const openStudioBtn = document.createElement("button");
	openStudioBtn.type = "button";
	openStudioBtn.className = "viper-mqe-btn";
	openStudioBtn.dataset.action = "open-studio";
	openStudioBtn.title = "Abrir el editor profesional con todos tus cambios. Puedes volver aquí sin perder nada.";
	openStudioBtn.setAttribute(
		"aria-label",
		"Abrir el editor profesional con todos tus cambios. Puedes volver aquí sin perder nada.",
	);
	openStudioBtn.innerHTML = `${renderStudioIcon("sliders", 14, StudioTokens.colors.accent)} <span>Studio avanzado</span>`;
	openStudioBtn.style.cssText = `
		display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:6px;
		border:1px solid ${StudioTokens.colors.accentBorder};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
		font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;
	`;

	const cancelBtn = document.createElement("button");
	cancelBtn.type = "button";
	cancelBtn.className = "viper-mqe-btn";
	cancelBtn.dataset.action = "cancel";
	cancelBtn.textContent = "Cancelar";
	cancelBtn.style.cssText = `
		padding:8px 16px;border-radius:6px;border:1px solid ${StudioTokens.colors.borderStrong};
		background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
		font-size:12.5px;font-weight:600;cursor:pointer;
	`;

	const saveBtn = document.createElement("button");
	saveBtn.type = "button";
	saveBtn.className = "viper-mqe-btn";
	saveBtn.dataset.action = "save";
	saveBtn.innerHTML = `${renderStudioIcon("check", 14, "#06090f")} <span>Guardar y aplicar</span>`;
	saveBtn.style.cssText = `
		display:inline-flex;align-items:center;gap:6px;padding:8px 18px;border-radius:6px;
		border:none;background:${StudioTokens.colors.accent};color:#06090f;
		font-size:12.5px;font-weight:800;cursor:pointer;
	`;

	footerActions.append(openStudioBtn, cancelBtn, saveBtn);
	footer.append(statusEl, footerActions);

	dialog.append(header, body, footer);
	overlay.appendChild(dialog);

	// ─── Status Helper ───────────────────────────────────────────────────────

	const setStatus = (text: string, tone: "muted" | "warning" | "busy" | "success" | "error") => {
		statusEl.textContent = text;
		statusEl.dataset.tone = tone;
		statusEl.style.color =
			tone === "success" ? StudioTokens.colors.success
				: tone === "error" ? StudioTokens.colors.danger
					: tone === "warning" ? StudioTokens.colors.warning
						: tone === "busy" ? StudioTokens.colors.accent
							: StudioTokens.colors.textSecondary;
	};

	const markDirty = () => {
		draftRevision += 1;
		dirty = true;
		cancelBtn.textContent = "Cancelar";
		if (!isSaving) {
			setStatus("Cambios sin guardar", "warning");
		}
		schedulePreviewRebuild();
	};

	// ─── Preview Lifecycle ───────────────────────────────────────────────────

	let activeRenderer: MotionRenderer | null = null;
	let unsubscribePreview: (() => void) | null = null;
	let previewDebounceTimer: ReturnType<typeof setTimeout> | null = null;
	let isScrubbing = false;
	let savedPreviewTime = 0;
	let savedPreviewPlaying = true;
	// The preview loops like a video until the creator pauses it, so every edit is seen moving.
	let userPaused = false;
	let loopTimer: ReturnType<typeof setTimeout> | null = null;
	const clearLoopTimer = () => { if (loopTimer !== null) { clearTimeout(loopTimer); loopTimer = null; } };
	let resizeObserver: ResizeObserver | null = null;
	let scaleRafId = 0;

	const updateStageScale = () => {
		const width = stageBox.clientWidth || stageBox.getBoundingClientRect().width;
		if (width > 0) {
			stageViewport.style.transform = `scale(${width / 1920})`;
		}
	};

	const updateTransportUi = (controller: MotionPreviewController | null, time: number, playing: boolean) => {
		const duration = controller?.duration ?? 0;
		if (!isScrubbing) {
			scrubber.max = String(Math.max(1, Math.round(duration)));
			scrubber.value = String(Math.min(Math.round(duration), Math.max(0, Math.round(time))));
		}
		timeLabel.textContent = `${formatSeconds(time)} / ${formatSeconds(duration)}`;
		playPauseBtn.innerHTML = renderStudioIcon(playing ? "pause" : "play", 14, "#06090f");
		playPauseBtn.setAttribute("aria-label", playing ? "Pausar vista previa" : "Reproducir vista previa");

		const activePhase = controller ? resolveCurrentPhase(controller, time) : "enter";
		for (const [phase, btn] of phaseButtons.entries()) {
			const isActive = phase === activePhase;
			btn.setAttribute("aria-pressed", isActive ? "true" : "false");
			btn.style.borderColor = isActive ? StudioTokens.colors.accent : StudioTokens.colors.borderNormal;
			btn.style.background = isActive ? StudioTokens.colors.accentMuted : StudioTokens.colors.surface1;
			btn.style.color = isActive ? StudioTokens.colors.accent : StudioTokens.colors.textSecondary;
		}
	};

	const buildPreviewComposition = (): { composition: MotionComposition | null; error?: string } => {
		const rawMotion = draft.motion as MotionComposition | undefined;
		if (rawMotion && typeof rawMotion === "object") {
			const clone = structuredClone(rawMotion);
			if (Array.isArray(draft.elements) && draft.elements.length > 0) {
				syncMotionLayersFromElements(clone, draft.elements, draft.customCss);
			}
			const checked = validateMotionJson(clone, { context: "death" });
			if (checked.composition) return { composition: checked.composition };
			return { composition: null, error: checked.errors[0] || "La composición no es válida." };
		}
		const fallback = buildDeathThumbnailComposition(draft);
		if (fallback) return { composition: fallback };
		return { composition: null, error: "No se pudo generar la vista previa de esta pantalla." };
	};

	const disposePreview = () => {
		if (activeRenderer?.preview) {
			savedPreviewTime = activeRenderer.preview.time;
			savedPreviewPlaying = activeRenderer.preview.playing;
		}
		clearLoopTimer();
		unsubscribePreview?.();
		unsubscribePreview = null;
		activeRenderer?.dispose();
		activeRenderer = null;
		stageViewport.replaceChildren();
	};

	const rebuildPreview = (initial = false) => {
		if (closed) return;
		if (!initial && activeRenderer?.preview) {
			savedPreviewTime = activeRenderer.preview.time;
			savedPreviewPlaying = activeRenderer.preview.playing;
		}
		disposePreview();

		const { composition, error } = buildPreviewComposition();
		if (!composition) {
			stageErrorBox.textContent = error || "No se pudo mostrar la vista previa.";
			stageErrorBox.style.display = "flex";
			updateTransportUi(null, 0, false);
			return;
		}

		stageErrorBox.style.display = "none";
		try {
			const renderer = createMotionRenderer(composition, {
				context: "death",
				mode: reducedMotion ? "poster" : "preview",
				reducedMotion,
				variables: options.variables,
			});
			stageViewport.replaceChildren(renderer.element);
			renderer.start();
			activeRenderer = renderer;
			updateStageScale();

			const controller = renderer.preview;
			if (controller) {
				const targetTime = initial ? 0 : Math.min(savedPreviewTime, controller.duration);
				controller.seek(targetTime);
				unsubscribePreview = controller.onUpdate((time, playing) => {
					savedPreviewTime = time;
					savedPreviewPlaying = playing;
					updateTransportUi(controller, time, playing);
					if (!playing && !userPaused && !isScrubbing && time >= controller.duration - 1 && loopTimer === null) {
						loopTimer = setTimeout(() => {
							loopTimer = null;
							if (!userPaused && activeRenderer?.preview === controller) controller.restart();
						}, 900);
					}
				});
				if (initial || !userPaused) {
					controller.play();
				}
				updateTransportUi(controller, controller.time, controller.playing);
			} else {
				updateTransportUi(null, 0, false);
			}
		} catch (err) {
			stageErrorBox.textContent = err instanceof Error ? err.message : "Error al renderizar la vista previa.";
			stageErrorBox.style.display = "flex";
			updateTransportUi(null, 0, false);
		}
	};

	const schedulePreviewRebuild = () => {
		if (previewDebounceTimer !== null) clearTimeout(previewDebounceTimer);
		previewDebounceTimer = setTimeout(() => {
			previewDebounceTimer = null;
			rebuildPreview(false);
		}, 150);
	};

	// Transport Interactions
	playPauseBtn.onclick = () => {
		const ctrl = activeRenderer?.preview;
		if (!ctrl) return;
		clearLoopTimer();
		if (ctrl.playing) { userPaused = true; ctrl.pause(); }
		else { userPaused = false; ctrl.play(); }
	};

	restartBtn.onclick = () => {
		clearLoopTimer();
		userPaused = false;
		activeRenderer?.preview?.restart();
	};

	scrubber.oninput = () => {
		const ctrl = activeRenderer?.preview;
		if (!ctrl) return;
		isScrubbing = true;
		const ms = Number(scrubber.value);
		ctrl.seek(ms);
		updateTransportUi(ctrl, ms, ctrl.playing);
	};
	scrubber.onchange = () => {
		isScrubbing = false;
	};
	scrubber.onpointerup = () => {
		isScrubbing = false;
	};

	for (const [phase, chip] of phaseButtons.entries()) {
		chip.onclick = () => {
			const ctrl = activeRenderer?.preview;
			if (!ctrl) return;
			clearLoopTimer();
			userPaused = false;
			ctrl.playPhase(phase);
			updateTransportUi(ctrl, ctrl.time, ctrl.playing);
		};
	}

	fullscreenBtn.onclick = () => {
		if (document.fullscreenElement) {
			void document.exitFullscreen().catch(() => {});
		} else if (typeof stageWrap.requestFullscreen === "function") {
			void stageWrap.requestFullscreen().catch(() => {});
		}
	};

	const onFullscreenChange = () => {
		const isFs = document.fullscreenElement === stageWrap;
		fullscreenBtn.innerHTML = renderStudioIcon(isFs ? "minimize" : "maximize", 14);
		fullscreenBtn.setAttribute("aria-label", isFs ? "Salir de pantalla completa" : "Ver vista previa en pantalla completa");
		requestAnimationFrame(updateStageScale);
	};
	document.addEventListener("fullscreenchange", onFullscreenChange);

	testInGameBtn.onclick = () => {
		const ctrl = activeRenderer?.preview;
		const wasPlaying = Boolean(ctrl?.playing);
		if (wasPlaying) ctrl?.pause();

		const draftMode: ExperienceModeProfile = structuredClone(options.mode);
		draftMode.deathScreen = structuredClone(draft);
		if (draftMode.deathScreen.motion && Array.isArray(draftMode.deathScreen.elements)) {
			syncMotionLayersFromElements(
				draftMode.deathScreen.motion as MotionComposition,
				draftMode.deathScreen.elements,
				draftMode.deathScreen.customCss,
			);
		}
		syncButtonsWithElements(draftMode.deathScreen);

		inGamePreviewActive = true;
		overlay.style.visibility = "hidden";
		options.onTestInGame(draftMode, () => {
			inGamePreviewActive = false;
			if (!closed) {
				overlay.style.visibility = "visible";
				if (wasPlaying) activeRenderer?.preview?.play();
				if (testInGameBtn.isConnected) testInGameBtn.focus();
			}
		});
	};

	// ─── Left Sidebar Controls Builder ───────────────────────────────────────

	let focusedTextInput: HTMLInputElement | null = null;
	let textBindings: TextFieldBinding[] = [];
	let firstFocusableControl: HTMLElement | null = null;

	const ensureV2MotionForControls = (): { motion: MotionComposition | null; error?: string } => {
		const rawMotion = draft.motion as MotionComposition | undefined;
		if (!rawMotion || typeof rawMotion !== "object") {
			return { motion: null, error: "Esta plantilla no incluye pistas de movimiento." };
		}
		const synced = structuredClone(rawMotion);
		if (Array.isArray(draft.elements) && draft.elements.length > 0) {
			syncMotionLayersFromElements(synced, draft.elements, draft.customCss);
		}
		const upgraded = upgradeMotionComposition(synced, { context: "death" });
		if (!upgraded.composition) {
			return {
				motion: null,
				error: upgraded.errors[0] || "Esta composición no admite ajustes de intensidad y velocidad.",
			};
		}
		return { motion: upgraded.composition };
	};

	const commitUpgradeToV2 = (): MotionComposition | null => {
		const res = ensureV2MotionForControls();
		if (!res.motion) return null;
		draft.motion = res.motion;
		// Keep element fontFamily normalized to v2 MOTION_FONTS keys so sync() preserves validity.
		for (const el of draft.elements || []) {
			if (el.style && typeof el.style.fontFamily === "string") {
				const f = el.style.fontFamily;
				if (!Object.prototype.hasOwnProperty.call(MOTION_FONTS, f) && !/^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(f)) {
					el.style.fontFamily = closestMotionFont(f);
				}
			}
		}
		return res.motion;
	};

	const makeSectionCard = (titleText: string): { card: HTMLElement; bodyEl: HTMLElement } => {
		const card = document.createElement("section");
		card.style.cssText = `
			display:flex;flex-direction:column;gap:8px;padding:11px 12px;border-radius:8px;
			background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};
		`;
		const title = document.createElement("h3");
		title.textContent = titleText;
		title.style.cssText = `margin:0;font-size:11px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:${StudioTokens.colors.accent};`;
		const bodyEl = document.createElement("div");
		bodyEl.style.cssText = "display:flex;flex-direction:column;gap:8px;";
		card.append(title, bodyEl);
		return { card, bodyEl };
	};

	const resolveTextFieldLabel = (
		el: DeathScreenElement,
		motionLayersById: Map<string, MotionLayer>,
		counters: Map<string, number>,
		totals: Map<string, number>,
	): string => {
		const editableLabel = motionLayersById.get(el.id)?.editable?.label?.trim();
		if (editableLabel) return editableLabel;
		const nextIndex = (counters.get(el.type) ?? 0) + 1;
		counters.set(el.type, nextIndex);
		const total = totals.get(el.type) ?? 1;
		if (el.type === "title") return total > 1 ? `Título ${nextIndex}` : "Título";
		if (el.type === "subtitle") return total > 1 ? `Subtítulo ${nextIndex}` : "Subtítulo";
		if (el.type === "badge") return total > 1 ? `Etiqueta ${nextIndex}` : "Etiqueta";
		if (el.type === "action_button") return total > 1 ? `Botón ${nextIndex}` : "Botón";
		return `Texto ${nextIndex}`;
	};

	const renderSidebarControls = () => {
		sidebar.replaceChildren();
		textBindings = [];
		focusedTextInput = null;
		firstFocusableControl = null;
		refreshTitleAnimAvailability = null;

		const motion = draft.motion as MotionComposition | undefined;
		const motionLayersById = new Map<string, MotionLayer>();
		for (const layer of motion?.layers || []) {
			motionLayersById.set(layer.id, layer);
		}

		// 1. Textos
		const rawElements = (draft.elements || []).filter(
			(el) => el.visible !== false && TEXT_EDITABLE_TYPES.has(el.type),
		);
		// Put title and subtitle first so beginners immediately see and focus the headline.
		const typeRank = (t: string) => (t === "title" ? 0 : t === "subtitle" ? 1 : t === "action_button" ? 3 : 2);
		const textElements = [...rawElements].sort((a, b) => typeRank(a.type) - typeRank(b.type));

		if (textElements.length > 0) {
			const { card, bodyEl } = makeSectionCard("Textos");
			const totals = new Map<string, number>();
			for (const el of textElements) totals.set(el.type, (totals.get(el.type) ?? 0) + 1);
			const counters = new Map<string, number>();

			for (const el of textElements) {
				const friendlyLabel = resolveTextFieldLabel(el, motionLayersById, counters, totals);
				const fieldWrap = document.createElement("label");
				fieldWrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
				const labelSpan = document.createElement("span");
				labelSpan.textContent = friendlyLabel;
				labelSpan.style.cssText = `font-size:11.5px;font-weight:600;color:${StudioTokens.colors.textSecondary};`;

				const input = document.createElement("input");
				input.type = "text";
				input.value = el.content ?? el.text ?? "";
				input.maxLength = MOTION_LIMITS.contentLength;
				input.dataset.layerId = el.id;
				input.dataset.layerType = el.type;
				input.setAttribute("aria-label", friendlyLabel);
				input.style.cssText = `
					width:100%;box-sizing:border-box;padding:7px 9px;border-radius:6px;
					border:1px solid ${StudioTokens.colors.borderNormal};
					background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
					font-size:12.5px;font-family:inherit;
				`;
				input.onfocus = () => {
					focusedTextInput = input;
				};
				input.oninput = () => {
					el.content = input.value;
					if (el.type === "title") {
						draft.title = input.value;
						refreshTitleAnimAvailability?.();
						const m = draft.motion as MotionComposition | undefined;
						if (m?.schemaVersion === 2 && m.layers?.some((l) => l.id === el.id && l.split)) {
							ensureMotionDurationCoversTimeline(m, el.id, input.value, originalDurationSnapshot);
						}
					} else if (el.type === "subtitle") draft.subtitle = input.value;
					else if (el.type === "action_button") syncButtonsWithElements(draft);
					markDirty();
				};

				if (!firstFocusableControl) firstFocusableControl = input;
				if (!focusedTextInput) focusedTextInput = input;
				textBindings.push({ element: el, input, label: friendlyLabel });

				fieldWrap.append(labelSpan, input);
				bodyEl.appendChild(fieldWrap);
			}

			// Variable insertion chips from MOTION_CONTEXT_VARIABLES.death
			const allDeathVars = [...MOTION_CONTEXT_VARIABLES.death];
			const orderedVars = [
				...PRIMARY_DEATH_VARIABLES.filter((v) => MOTION_CONTEXT_VARIABLES.death.has(v)),
				...allDeathVars.filter((v) => !PRIMARY_DEATH_VARIABLES.includes(v)),
			];

			const varsHeader = document.createElement("div");
			varsHeader.style.cssText = `font-size:11px;color:${StudioTokens.colors.textMuted};margin-top:2px;`;
			varsHeader.textContent = "Insertar variable en el campo activo:";

			const varsWrap = document.createElement("div");
			varsWrap.className = "viper-mqe-variables";
			varsWrap.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;";

			const renderVariableChips = () => {
				varsWrap.replaceChildren();
				const visibleVars = showAllVariables ? orderedVars : orderedVars.slice(0, PRIMARY_DEATH_VARIABLES.length);
				for (const varName of visibleVars) {
					const token = `{${varName}}`;
					const chip = document.createElement("button");
					chip.type = "button";
					chip.className = "viper-mqe-chip";
					chip.dataset.variable = varName;
					chip.textContent = token;
					chip.title = `Insertar ${token}`;
					chip.style.cssText = `
						padding:3px 7px;border-radius:999px;font-size:10.5px;font-weight:600;
						font-family:${StudioTokens.typography.fontMono};
						border:1px solid ${StudioTokens.colors.borderNormal};
						background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textSecondary};
						cursor:pointer;
					`;
					chip.onmousedown = (e) => e.preventDefault();
					chip.onclick = () => {
						const target = focusedTextInput ?? textBindings[0]?.input;
						if (!target) return;
						const start = target.selectionStart ?? target.value.length;
						const end = target.selectionEnd ?? target.value.length;
						const nextVal = `${target.value.slice(0, start)}${token}${target.value.slice(end)}`;
						target.value = nextVal.slice(0, MOTION_LIMITS.contentLength);
						const caret = Math.min(target.value.length, start + token.length);
						target.focus();
						target.setSelectionRange(caret, caret);
						target.dispatchEvent(new Event("input", { bubbles: true }));
					};
					varsWrap.appendChild(chip);
				}

				if (orderedVars.length > PRIMARY_DEATH_VARIABLES.length) {
					const moreBtn = document.createElement("button");
					moreBtn.type = "button";
					moreBtn.className = "viper-mqe-chip";
					moreBtn.textContent = showAllVariables ? "Menos" : `+${orderedVars.length - PRIMARY_DEATH_VARIABLES.length} más`;
					moreBtn.style.cssText = `
						padding:3px 8px;border-radius:999px;font-size:10.5px;font-weight:700;
						border:1px dashed ${StudioTokens.colors.borderStrong};
						background:transparent;color:${StudioTokens.colors.accent};cursor:pointer;
					`;
					moreBtn.onclick = () => {
						showAllVariables = !showAllVariables;
						renderVariableChips();
					};
					varsWrap.appendChild(moreBtn);
				}
			};
			renderVariableChips();

			bodyEl.append(varsHeader, varsWrap);
			sidebar.appendChild(card);
		}

		// 2. Paleta (Color de acento y colores de la plantilla)
		{
			const { card, bodyEl } = makeSectionCard("Paleta");
			const accentParam =
				motion?.params?.accent?.type === "color"
					? motion.params.accent
					: motion?.params?.primary?.type === "color"
						? motion.params.primary
						: undefined;
			const accentLabelText =
				typeof accentParam?.label === "string" && accentParam.label.trim()
					? accentParam.label.trim()
					: "Color de acento";
			const currentHex = normalizeHex6(accentParam?.value) ?? normalizeHex6(draft.accentColor) ?? "#00d2ff";

			const pickerRow = document.createElement("div");
			pickerRow.style.cssText = "display:flex;align-items:center;gap:10px;";

			const colorInput = document.createElement("input");
			colorInput.type = "color";
			colorInput.value = currentHex;
			colorInput.dataset.control = "accent-color";
			colorInput.setAttribute("aria-label", accentLabelText);
			colorInput.style.cssText = `
				width:44px;height:32px;padding:2px;border-radius:6px;cursor:pointer;
				border:1px solid ${StudioTokens.colors.borderStrong};background:${StudioTokens.colors.surface1};
			`;

			const hexLabel = document.createElement("span");
			hexLabel.textContent = currentHex.toUpperCase();
			hexLabel.style.cssText = `font-family:${StudioTokens.typography.fontMono};font-size:12px;color:${StudioTokens.colors.textPrimary};font-weight:600;`;

			const accentCaption = document.createElement("span");
			accentCaption.textContent = accentLabelText;
			accentCaption.style.cssText = `font-size:11.5px;color:${StudioTokens.colors.textSecondary};margin-left:auto;`;

			const applyAccent = (nextHexRaw: string) => {
				const prev = draft.accentColor || "#00d2ff";
				const applied = applyAccentColorToDraft(draft, prev, nextHexRaw, trackedUiAccent);
				trackedUiAccent = applied;
				colorInput.value = applied;
				hexLabel.textContent = applied.toUpperCase();
				markDirty();
			};

			colorInput.oninput = () => applyAccent(colorInput.value);
			if (!firstFocusableControl) firstFocusableControl = colorInput;

			pickerRow.append(colorInput, hexLabel, accentCaption);

			const swatchesRow = document.createElement("div");
			swatchesRow.style.cssText = "display:flex;align-items:center;gap:7px;flex-wrap:wrap;";
			for (const swatch of ACCENT_SWATCHES) {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = "viper-mqe-swatch";
				btn.dataset.accentSwatch = swatch.hex;
				btn.setAttribute("aria-label", `Acento ${swatch.name}`);
				btn.title = `${swatch.name} (${swatch.hex})`;
				btn.style.cssText = `
					width:24px;height:24px;border-radius:999px;cursor:pointer;
					background:${swatch.hex};border:2px solid rgba(255,255,255,0.22);
					transition:transform 0.12s ease;padding:0;
				`;
				btn.onclick = () => applyAccent(swatch.hex);
				swatchesRow.appendChild(btn);
			}

			bodyEl.append(pickerRow, swatchesRow);

			const extraColorParams = Object.entries(motion?.params ?? {})
				.filter(([key, param]) => key !== "accent" && key !== "primary" && param?.type === "color")
				.slice(0, 6);

			if (extraColorParams.length > 0) {
				const templateColorsBox = document.createElement("div");
				templateColorsBox.className = "viper-mqe-template-colors";
				templateColorsBox.style.cssText = `
					display:flex;flex-direction:column;gap:7px;margin-top:4px;padding-top:10px;
					border-top:1px solid ${StudioTokens.colors.borderSubtle};
				`;

				const templateColorsHeading = document.createElement("div");
				templateColorsHeading.textContent = "Colores de la plantilla";
				templateColorsHeading.style.cssText = `font-size:11.5px;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
				templateColorsBox.appendChild(templateColorsHeading);

				for (const [paramKey, param] of extraColorParams) {
					const normalizedHex = normalizeHex6(param.value);
					const paramLabelText =
						typeof param.label === "string" && param.label.trim()
							? param.label.trim()
							: paramKey;

					const row = document.createElement("div");
					row.style.cssText = "display:flex;align-items:center;gap:10px;";

					const paramInput = document.createElement("input");
					paramInput.type = "color";
					paramInput.dataset.control = "param-color";
					paramInput.dataset.param = paramKey;
					paramInput.setAttribute("aria-label", paramLabelText);
					if (normalizedHex) {
						paramInput.value = normalizedHex;
					} else {
						paramInput.value = "#000000";
						paramInput.disabled = true;
					}
					paramInput.style.cssText = `
						width:36px;height:28px;padding:2px;border-radius:6px;flex-shrink:0;
						border:1px solid ${StudioTokens.colors.borderStrong};background:${StudioTokens.colors.surface1};
						cursor:${normalizedHex ? "pointer" : "not-allowed"};
						opacity:${normalizedHex ? "1" : "0.45"};
					`;

					const paramName = document.createElement("span");
					paramName.textContent = paramLabelText;
					paramName.style.cssText = `
						flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
						font-size:11.5px;color:${StudioTokens.colors.textSecondary};
					`;

					const paramHex = document.createElement("span");
					paramHex.textContent = normalizedHex ? normalizedHex.toUpperCase() : String(param.value ?? "—");
					paramHex.style.cssText = `
						font-family:${StudioTokens.typography.fontMono};font-size:11.5px;font-weight:600;flex-shrink:0;
						color:${normalizedHex ? StudioTokens.colors.textPrimary : StudioTokens.colors.textMuted};
					`;

					const applyParamColor = () => {
						if (paramInput.disabled) return;
						const nextVal = paramInput.value.trim();
						if (!/^#[0-9a-f]{6}$/i.test(nextVal)) return;
						const liveMotion = draft.motion as MotionComposition | undefined;
						const liveParam = liveMotion?.params?.[paramKey];
						if (!liveParam || liveParam.type !== "color") return;
						const nextLower = nextVal.toLowerCase();
						if (typeof liveParam.value === "string" && liveParam.value.toLowerCase() === nextLower) {
							paramHex.textContent = nextLower.toUpperCase();
							return;
						}
						liveParam.value = nextLower;
						paramHex.textContent = nextLower.toUpperCase();
						markDirty();
					};

					paramInput.oninput = applyParamColor;
					paramInput.onchange = applyParamColor;

					row.append(paramInput, paramName, paramHex);
					templateColorsBox.appendChild(row);
				}

				bodyEl.appendChild(templateColorsBox);
			}

			sidebar.appendChild(card);
		}

		// 3. Tipografía
		const titleLayers = (draft.elements || []).filter((el) => el.type === "title");
		const anyTextLayers = (draft.elements || []).filter((el) => FONT_APPLY_ALL_TYPES.has(el.type));
		if (anyTextLayers.length > 0) {
			const { card, bodyEl } = makeSectionCard("Tipografía");

			const currentFontRaw = titleLayers[0]?.style?.fontFamily ?? anyTextLayers[0]?.style?.fontFamily;
			const currentFontKey = typeof currentFontRaw === "string" && currentFontRaw.trim()
				? closestMotionFont(currentFontRaw)
				: "rajdhani";

			const fontSelect = document.createElement("select");
			fontSelect.dataset.control = "font-family";
			fontSelect.setAttribute("aria-label", "Tipografía del título");
			fontSelect.style.cssText = `
				width:100%;padding:7px 9px;border-radius:6px;
				border:1px solid ${StudioTokens.colors.borderNormal};
				background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
				font-size:12.5px;cursor:pointer;
			`;
			for (const optDef of FONT_OPTIONS) {
				const opt = document.createElement("option");
				opt.value = optDef.key;
				opt.textContent = optDef.label;
				if (optDef.key === currentFontKey) opt.selected = true;
				fontSelect.appendChild(opt);
			}

			const applySelectedFont = () => {
				const fontKey = fontSelect.value;
				const targets = applyFontToAll || titleLayers.length === 0 ? anyTextLayers : titleLayers;
				for (const el of targets) {
					el.style ||= {};
					el.style.fontFamily = fontKey;
				}
				markDirty();
			};
			fontSelect.onchange = applySelectedFont;

			const allRow = document.createElement("label");
			allRow.style.cssText = `display:flex;align-items:center;gap:7px;font-size:11.5px;color:${StudioTokens.colors.textSecondary};cursor:pointer;`;
			const allCb = document.createElement("input");
			allCb.type = "checkbox";
			allCb.checked = applyFontToAll;
			allCb.dataset.control = "font-apply-all";
			allCb.onchange = () => {
				applyFontToAll = allCb.checked;
				if (applyFontToAll) applySelectedFont();
			};
			allRow.append(allCb, document.createTextNode("Aplicar a todos los textos"));

			bodyEl.append(fontSelect, allRow);
			sidebar.appendChild(card);
		}

		// 4. Fondo
		{
			const { card, bodyEl } = makeSectionCard("Fondo");
			const currentBgChoice = resolveBackgroundChoice(draft);

			const bgSelect = document.createElement("select");
			bgSelect.dataset.control = "background-preset";
			bgSelect.setAttribute("aria-label", "Fondo de pantalla de muerte");
			bgSelect.style.cssText = `
				width:100%;padding:7px 9px;border-radius:6px;
				border:1px solid ${StudioTokens.colors.borderNormal};
				background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
				font-size:12.5px;cursor:pointer;
			`;
			for (const optDef of BACKGROUND_OPTIONS) {
				const opt = document.createElement("option");
				opt.value = optDef.value;
				opt.textContent = optDef.label;
				if (optDef.value === currentBgChoice) opt.selected = true;
				bgSelect.appendChild(opt);
			}

			bgSelect.onchange = () => {
				const choice = bgSelect.value as BackgroundPresetChoice;
				const m = draft.motion as MotionComposition | undefined;
				if (m && typeof m === "object") {
					if (m.backgroundPreset === "bg_voxel_cubes") {
						if (m.backgroundScene) stashedCubeScene = structuredClone(m.backgroundScene);
						if (m.backgroundTimeline) stashedCubeTimeline = structuredClone(m.backgroundTimeline);
					}
					if (!choice) {
						delete m.backgroundPreset;
						delete m.backgroundScene;
						delete m.backgroundTimeline;
					} else {
						m.backgroundPreset = choice;
						if (choice === "bg_voxel_cubes") {
							m.backgroundScene = stashedCubeScene
								? structuredClone(stashedCubeScene)
								: createDefaultCubeScene(normalizeHex6(draft.accentColor) ?? "#00d2ff");
							if (stashedCubeTimeline) m.backgroundTimeline = structuredClone(stashedCubeTimeline);
						} else {
							delete m.backgroundScene;
							delete m.backgroundTimeline;
						}
					}
				}

				if (!choice) {
					draft.backgroundImage = "";
					draft.background = normalizeDeathScreenBackground(
						{ type: "color", color: "transparent", imageUrl: "", overlayOpacity: 0, backdropBlur: 0, animation: { enabled: false, type: "none" } },
						"transparent",
					);
				} else {
					const preset = StudioBackgroundManager.PRESETS.find((p) => p.id === choice);
					if (preset) {
						draft.backgroundImage = "";
						draft.background = normalizeDeathScreenBackground({ ...preset.config, imageUrl: "" }, draft.backgroundColor);
					}
				}
				markDirty();
			};

			bodyEl.appendChild(bgSelect);
			sidebar.appendChild(card);
		}

		// 5. Movimiento (Intensidad & Velocidad)
		if (draft.motion && typeof draft.motion === "object") {
			const { card, bodyEl } = makeSectionCard("Movimiento");
			const upgradeCheck = ensureV2MotionForControls();

			if (!upgradeCheck.motion) {
				const reason = document.createElement("p");
				reason.className = "viper-mqe-motion-unavailable";
				reason.textContent = `Intensidad, velocidad y animación del título no disponibles: ${upgradeCheck.error}`;
				reason.style.cssText = `margin:0;font-size:11.5px;line-height:1.4;color:${StudioTokens.colors.textSecondary};`;
				bodyEl.appendChild(reason);
			} else {
				const currentMotion = draft.motion as MotionComposition;
				const curIntensity = typeof currentMotion.intensity === "number" ? currentMotion.intensity : 1;
				const durationMs = typeof upgradeCheck.motion.durationMs === "number" ? upgradeCheck.motion.durationMs : 2500;
				const minValidSpeed = Math.max(0.5, Math.ceil((durationMs / MOTION_LIMITS.durationMs) * 20) / 20);
				const curSpeed = Math.max(minValidSpeed, typeof currentMotion.speed === "number" ? currentMotion.speed : 1);

				// Intensity slider (0 - 1.5)
				const intWrap = document.createElement("div");
				intWrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
				const intHeader = document.createElement("div");
				intHeader.style.cssText = `display:flex;justify-content:space-between;font-size:11.5px;color:${StudioTokens.colors.textSecondary};`;
				const intTitle = document.createElement("span");
				intTitle.textContent = "Intensidad";
				const intVal = document.createElement("span");
				intVal.textContent = curIntensity.toFixed(2);
				intVal.style.cssText = `font-family:${StudioTokens.typography.fontMono};color:${StudioTokens.colors.accent};font-weight:700;`;
				intHeader.append(intTitle, intVal);

				const intSlider = document.createElement("input");
				intSlider.type = "range";
				intSlider.dataset.control = "motion-intensity";
				intSlider.setAttribute("aria-label", "Intensidad del movimiento");
				intSlider.min = "0";
				intSlider.max = "1.5";
				intSlider.step = "0.05";
				intSlider.value = String(curIntensity);
				intSlider.style.cssText = `width:100%;cursor:pointer;accent-color:${StudioTokens.colors.accent};`;
				intSlider.oninput = () => {
					const val = Number(intSlider.value);
					intVal.textContent = val.toFixed(2);
					const v2 = commitUpgradeToV2();
					if (v2) {
						v2.intensity = val;
						markDirty();
					}
				};
				intWrap.append(intHeader, intSlider);

				// Speed slider (0.5 - 2, respecting contract 30s real-duration ceiling)
				const spdWrap = document.createElement("div");
				spdWrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
				const spdHeader = document.createElement("div");
				spdHeader.style.cssText = `display:flex;justify-content:space-between;font-size:11.5px;color:${StudioTokens.colors.textSecondary};`;
				const spdTitle = document.createElement("span");
				spdTitle.textContent = "Velocidad";
				const spdVal = document.createElement("span");
				spdVal.textContent = `${curSpeed.toFixed(2)}×`;
				spdVal.style.cssText = `font-family:${StudioTokens.typography.fontMono};color:${StudioTokens.colors.accent};font-weight:700;`;
				spdHeader.append(spdTitle, spdVal);

				const spdSlider = document.createElement("input");
				spdSlider.type = "range";
				spdSlider.dataset.control = "motion-speed";
				spdSlider.setAttribute("aria-label", "Velocidad del movimiento");
				spdSlider.min = String(minValidSpeed);
				spdSlider.max = "2";
				spdSlider.step = "0.05";
				spdSlider.value = String(curSpeed);
				spdSlider.style.cssText = `width:100%;cursor:pointer;accent-color:${StudioTokens.colors.accent};`;
				spdSlider.oninput = () => {
					const val = Math.max(minValidSpeed, Number(spdSlider.value));
					spdVal.textContent = `${val.toFixed(2)}×`;
					const v2 = commitUpgradeToV2();
					if (v2) {
						v2.speed = val;
						markDirty();
					}
				};
				spdWrap.append(spdHeader, spdSlider);

				bodyEl.append(intWrap, spdWrap);

				// Sub-section: Animación del título
				const titleAnimBox = document.createElement("div");
				titleAnimBox.className = "viper-mqe-title-anim";
				titleAnimBox.style.cssText = `
					display:flex;flex-direction:column;gap:8px;margin-top:4px;padding-top:10px;
					border-top:1px solid ${StudioTokens.colors.borderSubtle};
				`;

				const titleAnimHeading = document.createElement("div");
				titleAnimHeading.textContent = "Animación del título";
				titleAnimHeading.style.cssText = `font-size:11.5px;font-weight:700;color:${StudioTokens.colors.textPrimary};`;
				titleAnimBox.appendChild(titleAnimHeading);

				const makeAnimSelect = <T extends string>(
					labelText: string,
					controlName: string,
					ariaLabel: string,
					opts: ReadonlyArray<{ value: T; label: string }>,
					selected: T,
				): { wrap: HTMLLabelElement; select: HTMLSelectElement } => {
					const wrap = document.createElement("label");
					wrap.style.cssText = "display:flex;flex-direction:column;gap:4px;";
					const lbl = document.createElement("span");
					lbl.textContent = labelText;
					lbl.style.cssText = `font-size:11px;font-weight:600;color:${StudioTokens.colors.textSecondary};`;
					const sel = document.createElement("select");
					sel.dataset.control = controlName;
					sel.setAttribute("aria-label", ariaLabel);
					sel.style.cssText = `
						width:100%;padding:6px 8px;border-radius:6px;
						border:1px solid ${StudioTokens.colors.borderNormal};
						background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};
						font-size:12px;cursor:pointer;
					`;
					for (const optDef of opts) {
						const opt = document.createElement("option");
						opt.value = optDef.value;
						opt.textContent = optDef.label;
						if (optDef.value === selected) opt.selected = true;
						sel.appendChild(opt);
					}
					wrap.append(lbl, sel);
					return { wrap, select: sel };
				};

				const templateChoiceLabel = hasKnownTemplate ? "La de la plantilla" : "Como estaba";
				const enterOptions = TITLE_ENTER_OPTIONS.map((opt) =>
					opt.value === "template" ? { ...opt, label: templateChoiceLabel } : opt,
				);
				const exitOptions = TITLE_EXIT_OPTIONS.map((opt) =>
					opt.value === "template" ? { ...opt, label: templateChoiceLabel } : opt,
				);
				const enterField = makeAnimSelect("Entrada", "title-anim-enter", "Entrada del título", enterOptions, titleAnimChoices.enter);
				const ambientField = makeAnimSelect("Mientras está en pantalla", "title-anim-ambient", "Animación del título mientras está en pantalla", TITLE_AMBIENT_OPTIONS, titleAnimChoices.ambient);
				const exitField = makeAnimSelect("Salida", "title-anim-exit", "Salida del título", exitOptions, titleAnimChoices.exit);

				const titleAnimReason = document.createElement("p");
				titleAnimReason.className = "viper-mqe-title-anim-unavailable";
				titleAnimReason.style.cssText = `display:none;margin:0;font-size:11px;line-height:1.35;color:${StudioTokens.colors.warning};`;

				const getLiveTitleLayer = (): { id: string; content: string } | null => {
					const motionLayers = (draft.motion as MotionComposition | undefined)?.layers || [];
					const motionTitle = motionLayers.find((layer) => layer.type === "title");
					const elemTitle = (draft.elements || []).find((el) => el.type === "title");
					if (!motionTitle && !elemTitle) return null;
					const id = motionTitle?.id ?? elemTitle!.id;
					const content = elemTitle?.content ?? motionTitle?.content ?? "";
					return { id, content };
				};

				const buildCandidateBaseV2 = (): MotionComposition | null => {
					const rawMotion = draft.motion as MotionComposition | undefined;
					if (!rawMotion || typeof rawMotion !== "object") return null;
					const synced = structuredClone(rawMotion);
					if (Array.isArray(draft.elements) && draft.elements.length > 0) {
						syncMotionLayersFromElements(synced, draft.elements, draft.customCss);
					}
					const upgraded = upgradeMotionComposition(synced, { context: "death" });
					if (upgraded.composition) return upgraded.composition;
					return synced.schemaVersion === 2 ? synced : null;
				};

				const formatTitleAnimValidationError = (errors: readonly string[], titleContent: string, titleSplitBy?: string): string => {
					if (
						titleSplitBy === "chars" &&
						(estimateSegmentCount(titleContent, "chars") > MOTION_LIMITS.segmentsPerLayer ||
							errors.some((e) => e.includes("segmentos") || e.includes(String(MOTION_LIMITS.segmentsPerLayer))))
					) {
						return `El titular tiene demasiadas letras para animarlo letra a letra (máximo ${MOTION_LIMITS.segmentsPerLayer}). Elige una animación por palabras o acorta el titular.`;
					}
					return errors[0] || "Esa animación no es válida para el titular actual.";
				};

				const applyTitleAnimChoice = (
					changedPhase: MotionTrackPhase,
					nextChoices: { enter: TitleEnterChoice; ambient: TitleAmbientChoice; exit: TitleExitChoice },
				): boolean => {
					const titleInfo = getLiveTitleLayer();
					if (!titleInfo) return false;
					if (findVolatileVariables(titleInfo.content).length > 0) return false;

					const candidate = buildCandidateBaseV2();
					if (!candidate) return false;
					const titleLayer = candidate.layers.find((layer) => layer.type === "title");
					if (!titleLayer) return false;
					const titleId = titleLayer.id;
					const origTitleLayer =
						originalLayersSnapshot.find((layer) => layer.id === titleId && layer.type === "title") ??
						originalLayersSnapshot.find((layer) => layer.type === "title");
					const origTitleId = origTitleLayer?.id ?? titleId;
					const origSplit = origTitleLayer?.split;
					const candidateGroups = motionGroups(candidate);
					const candidateLayerIds = new Set(candidate.layers.map((layer) => layer.id));

					const earliestStartForPhase = (phase: MotionTrackPhase): number => {
						const origTracks = originalTimelineSnapshot.filter(
							(track) => getTrackPhase(track) === phase && trackLayerIds(track, originalGroupsSnapshot).includes(origTitleId),
						);
						if (!origTracks.length) return 0;
						return Math.min(...origTracks.map((track) => resolveTrackStart(track, originalLabelsSnapshot ?? candidate.labels)));
					};

					const remapTrackAt = (track: MotionTrack): void => {
						if (
							track.at &&
							typeof track.at === "object" &&
							!(candidate.labels && Object.prototype.hasOwnProperty.call(candidate.labels, track.at.label))
						) {
							track.at = resolveTrackStart(track, originalLabelsSnapshot);
						}
					};

					// Strip the title from tracks of the changed phase (rewriting shared targets/group tracks without the title).
					const nextTimeline: MotionTrack[] = [];
					for (const track of candidate.timeline || []) {
						if (getTrackPhase(track) !== changedPhase) {
							nextTimeline.push(track);
							continue;
						}
						const stripped = stripLayerFromTrack(track, titleId, candidateGroups);
						if (stripped) nextTimeline.push(stripped);
					}

					const restoreOriginalPhase = (phase: "enter" | "exit"): void => {
						const origPhaseTracks = originalTimelineSnapshot.filter(
							(track) => getTrackPhase(track) === phase && trackLayerIds(track, originalGroupsSnapshot).includes(origTitleId),
						);
						for (const origTrack of origPhaseTracks) {
							const origIds = trackLayerIds(origTrack, originalGroupsSnapshot);
							const cloned = structuredClone(origTrack);
							remapTrackAt(cloned);
							if (origIds.length <= 1) {
								delete cloned.targets;
								delete cloned.group;
								cloned.target = titleId;
								nextTimeline.push(cloned);
								continue;
							}
							// Shared original track: replace its stripped remnant if present, otherwise target only the title.
							const strippedRemnant = stripLayerFromTrack(cloned, origTitleId, originalGroupsSnapshot);
							const otherIds = origIds.filter((id) => id !== origTitleId);
							const allOthersExist = otherIds.every((id) => candidateLayerIds.has(id));
							const remnantSig = strippedRemnant ? JSON.stringify(strippedRemnant) : null;
							const remnantIdx = remnantSig
								? nextTimeline.findIndex((t) => getTrackPhase(t) === phase && JSON.stringify(t) === remnantSig)
								: -1;
							if (remnantIdx !== -1 && allOthersExist) {
								const mappedIds = origIds.map((id) => (id === origTitleId ? titleId : id));
								const groupMembers = cloned.group ? candidateGroups.get(cloned.group) : undefined;
								const groupMatches = Boolean(
									groupMembers &&
									groupMembers.length === mappedIds.length &&
									mappedIds.every((id) => groupMembers.includes(id)),
								);
								if (!groupMatches) {
									delete cloned.target;
									delete cloned.group;
									cloned.targets = mappedIds;
								}
								nextTimeline.splice(remnantIdx, 1, cloned);
							} else {
								delete cloned.targets;
								delete cloned.group;
								cloned.target = titleId;
								nextTimeline.push(cloned);
							}
						}
					};

					if (changedPhase === "enter") {
						if (nextChoices.enter === "template") {
							restoreOriginalPhase("enter");
						} else {
							nextTimeline.push(buildTitleEnterTrack(nextChoices.enter, titleId, earliestStartForPhase("enter")));
						}
					} else if (changedPhase === "ambient") {
						if (nextChoices.ambient !== "quieto") {
							nextTimeline.push(buildTitleAmbientTrack(nextChoices.ambient, titleId));
						}
					} else {
						if (nextChoices.exit === "template") {
							restoreOriginalPhase("exit");
						} else {
							nextTimeline.push(buildTitleExitTrack(nextChoices.exit, titleId, earliestStartForPhase("exit")));
						}
					}

					// Compute required split for the title layer from all active tracks targeting the title.
					const activeTitleTracks = nextTimeline.filter((track) => trackLayerIds(track, candidateGroups).includes(titleId));
					// A kept template track may have been switched from lines to words while another phase needed chars.
					// Once no phase needs chars, give it back its lines so the template plays as designed.
					if (origSplit?.by === "lines" && !expandMotionTimeline(activeTitleTracks).some((track) => track.segments === "chars")) {
						const originalLineTrackNames = new Set(
							originalTimelineSnapshot
								.filter((track) => track.segments === "lines" && trackLayerIds(track, originalGroupsSnapshot).includes(origTitleId))
								.map((track) => track.name),
						);
						for (const track of activeTitleTracks) {
							if (isSoleTargetTrack(track, titleId) && track.segments === "words" && originalLineTrackNames.has(track.name)) track.segments = "lines";
						}
					}
					const expandedTitleTracks = expandMotionTimeline(activeTitleTracks);
					const usesChars = expandedTitleTracks.some((track) => track.segments === "chars");
					const usesWords = expandedTitleTracks.some((track) => track.segments === "words");
					const usesLines = expandedTitleTracks.some((track) => track.segments === "lines");
					const allBackToDefaultNoSplit =
						nextChoices.enter === "template" &&
						nextChoices.exit === "template" &&
						!usesChars &&
						!usesWords &&
						!usesLines;

					if (allBackToDefaultNoSplit) {
						if (origSplit) titleLayer.split = structuredClone(origSplit);
						else delete titleLayer.split;
					} else if (usesChars) {
						const needsMask = nextChoices.enter === "rise" || origSplit?.mask === true;
						if (origSplit?.by === "chars") {
							titleLayer.split = needsMask ? { ...structuredClone(origSplit), mask: true } : structuredClone(origSplit);
						} else {
							titleLayer.split = needsMask ? { by: "chars", mask: true } : { by: "chars" };
						}
						// split.by "chars" provides chars & words, not lines: adapt any kept sole-target line track so validation succeeds.
						for (const track of activeTitleTracks) {
							if (isSoleTargetTrack(track, titleId) && track.segments === "lines") track.segments = "words";
						}
					} else if (usesLines) {
						titleLayer.split = origSplit?.by === "lines" ? structuredClone(origSplit) : { by: "lines", mask: true };
					} else if (usesWords) {
						if (origSplit?.by === "words") {
							titleLayer.split = structuredClone(origSplit);
						} else {
							titleLayer.split = origSplit?.mask ? { by: "words", mask: true } : { by: "words" };
						}
					} else {
						delete titleLayer.split;
					}

					candidate.timeline = nextTimeline;

					// Ensure durationMs accommodates all tracks (including stagger upper bounds) within contract limits.
					ensureMotionDurationCoversTimeline(candidate, titleId, titleInfo.content, originalDurationSnapshot);

					// Validate before applying to the draft so an invalid choice never blocks subsequent changes.
					const checked = validateMotionJson(candidate, { context: "death" });
					if (!checked.composition) {
						titleAnimReason.textContent = formatTitleAnimValidationError(checked.errors, titleInfo.content, titleLayer.split?.by);
						titleAnimReason.style.display = "block";
						return false;
					}

					draft.motion = checked.composition;
					for (const el of draft.elements || []) {
						if (el.style && typeof el.style.fontFamily === "string") {
							const f = el.style.fontFamily;
							if (!Object.prototype.hasOwnProperty.call(MOTION_FONTS, f) && !/^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(f)) {
								el.style.fontFamily = closestMotionFont(f);
							}
						}
					}
					titleAnimChoices = nextChoices;
					titleAnimReason.textContent = "";
					titleAnimReason.style.display = "none";
					markDirty();
					return true;
				};

				const updateTitleAnimAvailability = () => {
					const titleInfo = getLiveTitleLayer();
					let disableMsg = "";
					if (!titleInfo) {
						disableMsg = "No disponible: esta plantilla no tiene capa de título.";
					} else {
						const volatiles = findVolatileVariables(titleInfo.content);
						if (volatiles.length > 0) {
							const list = volatiles.map((v) => `{${v}}`).join(", ");
							disableMsg = `Desactivado porque el título usa ${list}, que cambia varias veces por segundo.`;
							// If a volatile variable was typed into a currently split title, strip split/segment tracks so the preview remains valid.
							const m = draft.motion as MotionComposition | undefined;
							const titleLayer = m?.layers?.find((layer) => layer.id === titleInfo.id);
							if (m && titleLayer?.split) {
								delete titleLayer.split;
								const mGroups = motionGroups(m);
								m.timeline = (m.timeline || []).flatMap((track) => {
									if (!(track.segments || track.effect === "descifrar")) return [track];
									const stripped = stripLayerFromTrack(track, titleInfo.id, mGroups);
									return stripped ? [stripped] : [];
								});
								titleAnimChoices = { enter: "template", ambient: "quieto", exit: "template" };
								enterField.select.value = "template";
								ambientField.select.value = "quieto";
								exitField.select.value = "template";
							}
						}
					}

					const isDisabled = Boolean(disableMsg);
					for (const sel of [enterField.select, ambientField.select, exitField.select]) {
						sel.disabled = isDisabled;
						sel.style.opacity = isDisabled ? "0.48" : "1";
						sel.style.cursor = isDisabled ? "not-allowed" : "pointer";
					}
					titleAnimReason.textContent = disableMsg;
					titleAnimReason.style.display = isDisabled ? "block" : "none";
				};

				enterField.select.onchange = () => {
					const nextEnter = enterField.select.value as TitleEnterChoice;
					if (!applyTitleAnimChoice("enter", { ...titleAnimChoices, enter: nextEnter })) {
						enterField.select.value = titleAnimChoices.enter;
					}
				};
				ambientField.select.onchange = () => {
					const nextAmbient = ambientField.select.value as TitleAmbientChoice;
					if (!applyTitleAnimChoice("ambient", { ...titleAnimChoices, ambient: nextAmbient })) {
						ambientField.select.value = titleAnimChoices.ambient;
					}
				};
				exitField.select.onchange = () => {
					const nextExit = exitField.select.value as TitleExitChoice;
					if (!applyTitleAnimChoice("exit", { ...titleAnimChoices, exit: nextExit })) {
						exitField.select.value = titleAnimChoices.exit;
					}
				};

				refreshTitleAnimAvailability = updateTitleAnimAvailability;
				updateTitleAnimAvailability();

				titleAnimBox.append(enterField.wrap, ambientField.wrap, exitField.wrap, titleAnimReason);
				bodyEl.appendChild(titleAnimBox);
			}
			sidebar.appendChild(card);
		}

		// 6. Más opciones (<details> closed by default)
		{
			const details = document.createElement("details");
			details.className = "viper-mqe-details";
			details.open = false;

			const summary = document.createElement("summary");
			const summaryLeft = document.createElement("span");
			summaryLeft.textContent = "Más opciones";
			const chevron = document.createElement("span");
			chevron.className = "viper-mqe-chevron";
			chevron.innerHTML = renderStudioIcon("chevron-right", 14, StudioTokens.colors.textSecondary);
			summary.append(summaryLeft, chevron);

			const moreBody = document.createElement("div");
			moreBody.style.cssText = "display:flex;flex-direction:column;gap:8px;padding:10px 2px 2px;";

			const resetTplBtn = document.createElement("button");
			resetTplBtn.type = "button";
			resetTplBtn.className = "viper-mqe-btn";
			resetTplBtn.dataset.action = "reset-template";
			resetTplBtn.innerHTML = `${renderStudioIcon("rotate-ccw", 13)} <span>Restablecer plantilla</span>`;
			resetTplBtn.style.cssText = `
				display:flex;align-items:center;justify-content:center;gap:7px;width:100%;
				padding:7px 10px;border-radius:6px;cursor:pointer;
				border:1px solid ${StudioTokens.colors.borderNormal};
				background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textSecondary};
				font-size:12px;font-weight:600;
			`;
			resetTplBtn.onclick = () => {
				const defaults = options.onResolveTemplateDefaults?.(draft);
				draft = structuredClone(defaults ?? initialSnapshot);
				trackedUiAccent = null;
				const nextMotion = draft.motion as MotionComposition | undefined;
				stashedCubeScene = nextMotion?.backgroundScene ? structuredClone(nextMotion.backgroundScene) : undefined;
				stashedCubeTimeline = nextMotion?.backgroundTimeline ? structuredClone(nextMotion.backgroundTimeline) : undefined;
				initialOriginals = captureMotionOriginals(validatedTemplateMotion ?? nextMotion);
				originalTimelineSnapshot = initialOriginals.timeline;
				originalLayersSnapshot = initialOriginals.layers;
				originalGroupsSnapshot = initialOriginals.groups;
				originalLabelsSnapshot = initialOriginals.labels;
				originalDurationSnapshot = initialOriginals.durationMs;
				titleAnimChoices = detectTitleAnimChoices(nextMotion);
				renderSidebarControls();
				markDirty();
			};

			moreBody.append(resetTplBtn);
			details.append(summary, moreBody);
			sidebar.appendChild(details);
		}
	};

	// ─── Save & Cancel Flow ──────────────────────────────────────────────────

	const triggerSave = async () => {
		if (isSaving || closed) return;
		isSaving = true;
		const savedRevision = draftRevision;
		saveBtn.disabled = true;
		saveBtn.style.opacity = "0.65";
		saveBtn.style.cursor = "wait";
		setStatus("Guardando…", "busy");

		const commitCopy = structuredClone(draft);
		if (commitCopy.motion && Array.isArray(commitCopy.elements)) {
			syncMotionLayersFromElements(
				commitCopy.motion as MotionComposition,
				commitCopy.elements,
				commitCopy.customCss,
			);
		}
		syncButtonsWithElements(commitCopy);

		try {
			const res = await options.onSaveAndApply(commitCopy);
			if (closed) return;
			activeBaseline = undefined;
			savedSnapshot = structuredClone(commitCopy);
			dirty = Boolean(res.hasPendingChanges) || draftRevision !== savedRevision;
			cancelBtn.textContent = dirty ? "Cancelar" : "Cerrar";
			if (dirty) {
				setStatus(`Guardado v${res.version} · hay cambios nuevos sin guardar`, "warning");
			} else {
				setStatus(`Guardado en el mapa · v${res.version}`, "success");
			}
		} catch (err) {
			if (closed) return;
			const msg = err instanceof Error ? err.message : "No se pudo guardar en el mapa.";
			setStatus(msg, "error");
		} finally {
			isSaving = false;
			if (!closed) {
				saveBtn.disabled = false;
				saveBtn.style.opacity = "1";
				saveBtn.style.cursor = "pointer";
			}
		}
	};

	const requestCancel = (confirmIfDirty: boolean) => {
		if (isSaving) return;
		if (activeBaseline !== undefined) {
			if (dirty) {
				if (!confirm("¿Descartar todos los cambios, también los que hiciste en el Studio?")) {
					return;
				}
			}
			closeInternal(true);
			options.onDiscard?.();
			return;
		}
		if (confirmIfDirty && dirty) {
			if (!confirm("Tienes cambios sin guardar. ¿Descartarlos y cerrar?")) {
				return;
			}
		}
		closeInternal(true);
	};

	openStudioBtn.onclick = () => {
		if (isSaving || closed) return;
		const ctrl = activeRenderer?.preview;
		if (ctrl?.playing) ctrl.pause();

		const copy = structuredClone(draft);
		if (copy.motion && Array.isArray(copy.elements)) {
			syncMotionLayersFromElements(
				copy.motion as MotionComposition,
				copy.elements,
				copy.customCss,
			);
		}
		syncButtonsWithElements(copy);

		const handoff: MotionQuickEditorHandoff = {
			draft: copy,
			baseline: structuredClone(activeBaseline ?? savedSnapshot ?? initialSnapshot),
			dirty,
		};
		closeInternal(false);
		options.onOpenAdvancedStudio(handoff);
	};

	saveBtn.onclick = () => void triggerSave();
	cancelBtn.onclick = () => requestCancel(false);
	closeXBtn.onclick = () => requestCancel(true);
	overlay.onclick = (e) => {
		if (e.target === overlay) requestCancel(true);
	};

	// ─── Keyboard Isolation & Focus Trap ─────────────────────────────────────

	const focusableInModal = (): HTMLElement[] =>
		Array.from(
			overlay.querySelectorAll<HTMLElement>(
				"button:not([disabled]), input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])",
			),
		).filter((el) => el.offsetParent !== null);

	const stopBubbleToGame = (e: KeyboardEvent) => {
		if (!inGamePreviewActive) e.stopPropagation();
	};
	overlay.addEventListener("keydown", stopBubbleToGame);
	overlay.addEventListener("keyup", stopBubbleToGame);
	overlay.addEventListener("keypress", stopBubbleToGame);

	const onWindowKeyDown = (e: KeyboardEvent) => {
		if (closed || inGamePreviewActive) return;

		if (e.key === "Escape") {
			if (document.fullscreenElement === stageWrap) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			requestCancel(true);
			return;
		}

		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
			e.preventDefault();
			e.stopImmediatePropagation();
			void triggerSave();
			return;
		}

		if (e.key === "Tab") {
			const items = focusableInModal();
			if (!items.length) return;
			const first = items[0]!;
			const last = items[items.length - 1]!;
			const active = document.activeElement as HTMLElement | null;
			const inside = Boolean(active && overlay.contains(active));
			if (!inside || (e.shiftKey && active === first) || (!e.shiftKey && active === last)) {
				e.preventDefault();
				(e.shiftKey ? last : first).focus();
			}
		}
	};

	const closeInternal = (restoreFocus: boolean) => {
		if (closed) return;
		closed = true;
		if (previewDebounceTimer !== null) {
			clearTimeout(previewDebounceTimer);
			previewDebounceTimer = null;
		}
		if (scaleRafId && typeof cancelAnimationFrame === "function") {
			cancelAnimationFrame(scaleRafId);
		}
		resizeObserver?.disconnect();
		resizeObserver = null;
		document.removeEventListener("fullscreenchange", onFullscreenChange);
		window.removeEventListener("keydown", onWindowKeyDown, true);
		if (document.fullscreenElement === stageWrap) {
			void document.exitFullscreen().catch(() => {});
		}
		disposePreview();
		overlay.remove();
		if (restoreFocus && returnFocus?.isConnected) {
			returnFocus.focus();
		}
		options.onClose?.();
	};

	// ─── Mount & Initialize ──────────────────────────────────────────────────

	renderSidebarControls();
	setStatus(
		dirty ? "Cambios sin guardar" : "Personaliza y guarda para aplicar al mapa.",
		dirty ? "warning" : "muted",
	);
	document.body.appendChild(overlay);
	window.addEventListener("keydown", onWindowKeyDown, true);

	if (typeof ResizeObserver !== "undefined") {
		resizeObserver = new ResizeObserver(() => updateStageScale());
		resizeObserver.observe(stageBox);
	}
	scaleRafId = typeof requestAnimationFrame === "function" ? requestAnimationFrame(updateStageScale) : 0;

	rebuildPreview(true);

	requestAnimationFrame(() => {
		if (!closed) {
			(firstFocusableControl ?? closeXBtn).focus();
		}
	});

	return {
		close: () => closeInternal(true),
	};
}
