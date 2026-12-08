/**
 * Built-in ScreenExperience templates (loading & transition presets).
 *
 * Plain v1 ScreenExperience JSON presets referenced as `"template:<name>"` in
 * `gameConfig.screens` so maps can use loading/transition screens without
 * requiring database presets.
 */

import {
	SCREEN_EXPERIENCE_VERSION,
	normalizeScreenExperience,
	type ScreenExperience,
	type ScreenPhase,
	type ScreenPresetKind,
	type ScreenTrack,
	type ScreenTrackKeyframe,
	type ScreenTrackLane,
} from "../../types/screenExperience.types";
import type { MotionComposition } from "../studio/ViperMotion";
import senalDespliegue from "../studio/presets/screens/senal-despliegue.json";
import obturadorTactico from "../studio/presets/screens/obturador-tactico.json";

export const SCREEN_TEMPLATE_PREFIX = "template:" as const;

export type ScreenTemplateId = "fade_to_black" | "loading_progress" | "light_wipe" | "motion_signal" | "motion_shutter";

export interface ScreenTemplateDefinition {
	id: ScreenTemplateId;
	presetId: `${typeof SCREEN_TEMPLATE_PREFIX}${ScreenTemplateId}`;
	name: string;
	shortName: string;
	description: string;
	kind: ScreenPresetKind;
	accent: string;
	thumbnail: string;
}

export const SCREEN_TEMPLATES: readonly ScreenTemplateDefinition[] = [
	{
		id: "fade_to_black",
		presetId: "template:fade_to_black",
		name: "Fundido a negro",
		shortName: "FADE / NEGRO",
		description: "Transición limpia con fundido suave a negro.",
		kind: "TRANSITION",
		accent: "#00d2ff",
		thumbnail: "linear-gradient(180deg, #090b10 0%, #020305 100%)",
	},
	{
		id: "loading_progress",
		presetId: "template:loading_progress",
		name: "Carga con barra de progreso",
		shortName: "CARGA / PROGRESO",
		description: "Pantalla de carga con título del mapa, barra de progreso real y marco táctico.",
		kind: "LOADING",
		accent: "#08d9ff",
		thumbnail: "radial-gradient(ellipse at 50% 25%, rgba(8,217,255,.28), transparent 55%), linear-gradient(160deg, #071222, #050811 70%)",
	},
	{
		id: "light_wipe",
		presetId: "template:light_wipe",
		name: "Barrido de transición",
		shortName: "BARRIDO / LUZ",
		description: "Barrido diagonal de haces de luz VIPER con destello rápido.",
		kind: "TRANSITION",
		accent: "#08d9ff",
		thumbnail: "linear-gradient(115deg, #060a14 36%, rgba(8,217,255,.65) 48%, #ffffff 50%, rgba(139,92,246,.65) 52%, #060a14 64%)",
	},
	{
		id: "motion_signal",
		presetId: "template:motion_signal",
		name: "Señal de despliegue",
		shortName: "CARGA / VIPER MOTION",
		description: "Composición Viper Motion: retícula, nombre del mapa, progreso real y etapa de carga.",
		kind: "LOADING",
		accent: "#08d9ff",
		thumbnail: "radial-gradient(ellipse at 50% 46%, rgba(8,217,255,.32), transparent 52%), repeating-linear-gradient(0deg, rgba(8,217,255,.08) 0 1px, transparent 1px 10px), linear-gradient(160deg, #071019, #050812)",
	},
	{
		id: "motion_shutter",
		presetId: "template:motion_shutter",
		name: "Obturador táctico",
		shortName: "TRANSICIÓN / VIPER MOTION",
		description: "Composición Viper Motion: dos compuertas cubren el cambio de mapa y se abren sobre el nuevo.",
		kind: "TRANSITION",
		accent: "#08d9ff",
		thumbnail: "linear-gradient(180deg, #03060b 0%, #0c1a2b 47%, #08d9ff 48.5%, #ffffff 50%, #08d9ff 51.5%, #0c1a2b 53%, #03060b 100%)",
	},
];

const TEMPLATE_ALIASES: Record<string, ScreenTemplateId> = {
	fade_to_black: "fade_to_black",
	fundido_a_negro: "fade_to_black",
	fundido: "fade_to_black",
	loading_progress: "loading_progress",
	carga_progreso: "loading_progress",
	carga_con_barra: "loading_progress",
	light_wipe: "light_wipe",
	barrido_transicion: "light_wipe",
	barrido: "light_wipe",
	motion_signal: "motion_signal",
	senal_despliegue: "motion_signal",
	motion_shutter: "motion_shutter",
	obturador_tactico: "motion_shutter",
	obturador: "motion_shutter",
};

function makeTrack(
	id: string,
	moduleId: string,
	lane: ScreenTrackLane,
	name: string,
	startTime: number,
	duration: number,
	params: Record<string, unknown> = {},
	keyframes: ScreenTrackKeyframe[] = [],
): ScreenTrack {
	return {
		id,
		name,
		moduleId,
		lane,
		enabled: true,
		startTime,
		duration,
		params,
		keyframes,
	};
}

function makePhase(
	id: string,
	name: string,
	durationMs: number,
	tracks: ScreenTrack[],
): ScreenPhase {
	return {
		id,
		name,
		advance: { kind: "time", durationMs },
		tracks,
	};
}

const TEMPLATE_BUILDERS: Record<ScreenTemplateId, () => ScreenExperience> = {
	fade_to_black: () => ({
		version: SCREEN_EXPERIENCE_VERSION,
		kind: "TRANSITION",
		minDurationMs: 450,
		progressBinding: {
			enabled: false,
			mode: "none",
		},
		assets: {},
		basic: {
			tone: "dramatic",
			palette: { accent: "#00d2ff", background: "#05070c" },
			title: "",
			subtitle: "",
		},
		phases: [
			makePhase("fade_main", "Fundido a negro", 450, [
				makeTrack(
					"t1_screen_fade",
					"screen_fade",
					"hud",
					"Fundido",
					0,
					450,
					{ color: "#05070c", autoReverseOnIn: true },
					[
						{ time: 0, property: "opacity", value: 0, easing: "easeOutCubic" },
						{ time: 450, property: "opacity", value: 1, easing: "easeOutCubic" },
					],
				),
			]),
		],
	}),

	loading_progress: () => ({
		version: SCREEN_EXPERIENCE_VERSION,
		kind: "LOADING",
		minDurationMs: 650,
		progressBinding: {
			enabled: true,
			mode: "bar",
			labelTemplate: "Cargando... {percent}%",
			showPercent: true,
			showStage: true,
		},
		assets: {},
		basic: {
			tone: "tactical",
			palette: { accent: "#08d9ff", background: "#070b14" },
			title: "{map_name}",
			subtitle: "Preparando experiencia...",
		},
		phases: [
			makePhase("loading_intro", "Carga del mapa", 900, [
				makeTrack(
					"t1_screen_fade",
					"screen_fade",
					"hud",
					"Entrada de carga",
					0,
					260,
					{ color: "#070b14" },
					[
						{ time: 0, property: "opacity", value: 0, easing: "easeOutCubic" },
						{ time: 260, property: "opacity", value: 1, easing: "easeOutCubic" },
					],
				),
				makeTrack(
					"t2_hud_visor",
					"hud_visor_frame",
					"hud",
					"Marco visor",
					0,
					900,
					{ color: "#08d9ff" },
				),
			]),
		],
	}),

	light_wipe: () => ({
		version: SCREEN_EXPERIENCE_VERSION,
		kind: "TRANSITION",
		minDurationMs: 600,
		progressBinding: {
			enabled: false,
			mode: "none",
		},
		assets: {},
		basic: {
			tone: "dramatic",
			palette: { accent: "#08d9ff", background: "transparent" },
			title: "",
			subtitle: "",
		},
		phases: [
			makePhase("wipe_main", "Barrido de luz", 650, [
				makeTrack(
					"t1_light_wipe",
					"tr_light_wipe",
					"hud",
					"Barrido VIPER",
					0,
					650,
					{
						color: "#08d9ff",
						accent: "#8b5cf6",
						angle: -18,
						bands: 3,
						direction: "left_to_right",
						flash: 0.35,
						width: 65,
					},
				),
			]),
		],
	}),
	motion_signal: () =>
		motionTemplate("LOADING", senalDespliegue as unknown as MotionComposition, 1800, "Preparando experiencia..."),
	motion_shutter: () => motionTemplate("TRANSITION", obturadorTactico as unknown as MotionComposition, 900, ""),
};

/** Viper Motion templates: the composition is the presentation; a timed phase keeps the screen lifecycle. */
function motionTemplate(
	kind: ScreenPresetKind,
	motion: MotionComposition,
	minDurationMs: number,
	fallbackSubtitle: string,
): ScreenExperience {
	return {
		version: SCREEN_EXPERIENCE_VERSION,
		kind,
		minDurationMs,
		progressBinding:
			kind === "LOADING"
				? {
						enabled: true,
						mode: "bar",
						labelTemplate: "Sincronizando {percent}%",
						showPercent: true,
						showStage: true,
					}
				: { enabled: false, mode: "none" },
		assets: {},
		basic: {
			tone: "tactical",
			palette: { accent: "#08d9ff", background: "#070b14" },
			title: "{map_name}",
			subtitle: fallbackSubtitle,
		},
		phases: [makePhase("motion_main", "Viper Motion", minDurationMs, [])],
		motion: JSON.parse(JSON.stringify(motion)) as MotionComposition,
	};
}

/** Returns true when a preset id references a built-in `"template:<name>"` preset. */
export function isScreenTemplateId(presetId: string | null | undefined): boolean {
	return typeof presetId === "string" && presetId.trim().toLowerCase().startsWith(SCREEN_TEMPLATE_PREFIX);
}

/** Extracts the template name after `"template:"`, or null if not a template reference. */
export function getScreenTemplateName(presetId: string | null | undefined): string | null {
	if (typeof presetId !== "string" || !isScreenTemplateId(presetId)) return null;
	const name = presetId.trim().slice(SCREEN_TEMPLATE_PREFIX.length).trim().toLowerCase();
	return name || null;
}

/** Resolves a template id (`"fade_to_black"` or `"template:fade_to_black"`) to a normalized ScreenExperience, or null if unknown. */
export function createScreenTemplate(idOrPresetId: string | null | undefined): ScreenExperience | null {
	if (typeof idOrPresetId !== "string") return null;
	const raw = isScreenTemplateId(idOrPresetId)
		? getScreenTemplateName(idOrPresetId)
		: idOrPresetId.trim().toLowerCase();
	if (!raw) return null;
	const canonical = TEMPLATE_ALIASES[raw];
	if (!canonical) return null;
	return normalizeScreenExperience(TEMPLATE_BUILDERS[canonical]());
}
