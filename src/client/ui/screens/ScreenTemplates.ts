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
import telarCoordenadas from "../studio/presets/screens/telar-coordenadas.json";
import reactor from "../studio/presets/screens/reactor.json";
import herbarioImpulso from "../studio/presets/screens/herbario-impulso.json";
import atlasOrbita from "../studio/presets/screens/atlas-orbita.json";
import cortinaNeon from "../studio/presets/screens/cortina-neon.json";
import viboraConstelacion from "../studio/presets/screens/vibora-constelacion.json";
import viboraCompuerta from "../studio/presets/screens/vibora-compuerta.json";
import lanzamientoEstelar from "../studio/presets/screens/lanzamiento-estelar.json";
import colisionPlanetaria from "../studio/presets/screens/colision-planetaria.json";

export const SCREEN_TEMPLATE_PREFIX = "template:" as const;

export type ScreenTemplateId =
	| "fade_to_black"
	| "loading_progress"
	| "light_wipe"
	| "motion_signal"
	| "motion_shutter"
	| "motion_telar"
	| "motion_reactor"
	| "motion_herbario"
	| "motion_atlas"
	| "motion_cortina"
	| "motion_vibora_carga"
	| "motion_vibora_compuerta"
	| "motion_rocket_launch"
	| "motion_planet_collision";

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
		id: "motion_rocket_launch",
		presetId: "template:motion_rocket_launch",
		name: "Lanzamiento estelar",
		shortName: "CARGA / COHETE",
		description: "Cohete animado, estela de plasma y campo de estrellas; el indicador sigue el progreso real del mapa.",
		kind: "LOADING",
		accent: "#c8ff4b",
		thumbnail: "radial-gradient(ellipse at 50% 58%,rgba(255,157,69,.52),transparent 23%),repeating-radial-gradient(circle at 50% 50%,rgba(200,255,75,.28) 0 1px,transparent 1px 28px),linear-gradient(160deg,#09182b,#030711)",
	},
	{
		id: "motion_planet_collision",
		presetId: "template:motion_planet_collision",
		name: "Colisión planetaria",
		shortName: "TRANSICIÓN / COLISIÓN",
		description: "Dos mundos 3D convergen, chocan y dispersan fragmentos bajo una lluvia de estrellas.",
		kind: "TRANSITION",
		accent: "#70ddff",
		thumbnail: "radial-gradient(circle at 38% 50%,#3cb8ed 0 12%,transparent 13%),radial-gradient(circle at 62% 50%,#ffad57 0 10%,transparent 11%),linear-gradient(120deg,#050914,#162239 55%,#040813)",
	},
	// Destacadas: las mejores composiciones Viper Motion hasta la 1.0, primero en la galería.
	{
		id: "motion_vibora_carga",
		presetId: "template:motion_vibora_carga",
		name: "Señal víbora · Constelación de salto",
		shortName: "CARGA / VIPER MOTION",
		description: "Rejilla de puntos en ola, dial que gira y trazos que se dibujan, con progreso real.",
		kind: "LOADING",
		accent: "#c8ff4b",
		thumbnail: "repeating-radial-gradient(circle at 75% 50%, rgba(200,255,75,.35) 0 2px, transparent 2px 14px), linear-gradient(160deg, #0b0d0c, #070807)",
	},
	{
		id: "motion_vibora_compuerta",
		presetId: "template:motion_vibora_compuerta",
		name: "Señal víbora · Compuerta de mapas",
		shortName: "TRANSICIÓN / VIPER MOTION",
		description: "Retícula, dial y ruta curva que llevan de un mapa al siguiente.",
		kind: "TRANSITION",
		accent: "#c8ff4b",
		thumbnail: "repeating-radial-gradient(circle at 75% 50%, rgba(200,255,75,.35) 0 2px, transparent 2px 14px), linear-gradient(160deg, #0b0d0c, #070807)",
	},
	{
		id: "motion_telar",
		presetId: "template:motion_telar",
		name: "Telar de coordenadas",
		shortName: "CARGA / VIPER MOTION",
		description: "Retícula ondulada, nombre del mapa y progreso real sobre azul petróleo.",
		kind: "LOADING",
		accent: "#e3ac52",
		thumbnail: "repeating-linear-gradient(0deg, rgba(227,172,82,.25) 0 1px, transparent 1px 12px), repeating-linear-gradient(90deg, rgba(243,233,212,.18) 0 1px, transparent 1px 12px), linear-gradient(160deg, #142e37, #0d2027)",
	},
	{
		id: "motion_reactor",
		presetId: "template:motion_reactor",
		name: "Reactor",
		shortName: "CARGA / VIPER MOTION",
		description: "Núcleo de energía, porcentaje real y nombre del mapa.",
		kind: "LOADING",
		accent: "#08d9ff",
		thumbnail: "radial-gradient(circle at 50% 50%, rgba(8,217,255,.55), rgba(8,217,255,.08) 30%, transparent 55%), linear-gradient(160deg, #061019, #03060b)",
	},
	{
		id: "motion_herbario",
		presetId: "template:motion_herbario",
		name: "Herbario del impulso",
		shortName: "TRANSICIÓN / VIPER MOTION",
		description: "Papel claro, coronas de hojas y origen y destino del viaje.",
		kind: "TRANSITION",
		accent: "#b85c38",
		thumbnail: "radial-gradient(circle at 22% 50%, rgba(184,92,56,.55) 0 9%, transparent 10%), radial-gradient(circle at 78% 50%, rgba(36,61,50,.55) 0 9%, transparent 10%), linear-gradient(160deg, #edeedb, #dfe0c8)",
	},
	{
		id: "motion_atlas",
		presetId: "template:motion_atlas",
		name: "Atlas de la última órbita",
		shortName: "TRANSICIÓN / VIPER MOTION",
		description: "Atlas nocturno con estelas de líneas y el destino del cambio de mapa.",
		kind: "TRANSITION",
		accent: "#d49a7e",
		thumbnail: "radial-gradient(ellipse at 22% 50%, transparent 0 28%, rgba(212,154,126,.6) 29% 30%, transparent 31%), radial-gradient(ellipse at 78% 50%, transparent 0 28%, rgba(212,154,126,.6) 29% 30%, transparent 31%), linear-gradient(160deg, #17223d, #0e1528)",
	},
	{
		id: "motion_cortina",
		presetId: "template:motion_cortina",
		name: "Cortina de neón",
		shortName: "TRANSICIÓN / VIPER MOTION",
		description: "Cortinas de neón que cubren y descubren el mapa.",
		kind: "TRANSITION",
		accent: "#ff2d55",
		thumbnail: "repeating-linear-gradient(90deg, rgba(255,45,85,.6) 0 3px, transparent 3px 22px), linear-gradient(160deg, #14060a, #050304)",
	},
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
	motion_telar: "motion_telar",
	telar_de_coordenadas: "motion_telar",
	motion_reactor: "motion_reactor",
	reactor: "motion_reactor",
	motion_herbario: "motion_herbario",
	herbario_del_impulso: "motion_herbario",
	motion_atlas: "motion_atlas",
	atlas_de_la_ultima_orbita: "motion_atlas",
	motion_cortina: "motion_cortina",
	cortina_de_neon: "motion_cortina",
	motion_vibora_carga: "motion_vibora_carga",
	motion_vibora_compuerta: "motion_vibora_compuerta",
	motion_rocket_launch: "motion_rocket_launch",
	lanzamiento_estelar: "motion_rocket_launch",
	motion_planet_collision: "motion_planet_collision",
	colision_planetaria: "motion_planet_collision",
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
	motion_telar: () =>
		motionTemplate("LOADING", telarCoordenadas as unknown as MotionComposition, 1800, "Preparando experiencia..."),
	motion_reactor: () => motionTemplate("LOADING", reactor as unknown as MotionComposition, 1800, "Preparando experiencia..."),
	motion_herbario: () => motionTemplate("TRANSITION", herbarioImpulso as unknown as MotionComposition, 900, ""),
	motion_atlas: () => motionTemplate("TRANSITION", atlasOrbita as unknown as MotionComposition, 900, ""),
	motion_cortina: () => motionTemplate("TRANSITION", cortinaNeon as unknown as MotionComposition, 600, ""),
	motion_vibora_carga: () =>
		motionTemplate("LOADING", viboraConstelacion as unknown as MotionComposition, 1800, "Preparando experiencia..."),
	motion_vibora_compuerta: () => motionTemplate("TRANSITION", viboraCompuerta as unknown as MotionComposition, 900, ""),
	motion_rocket_launch: () => motionTemplate("LOADING", lanzamientoEstelar as unknown as MotionComposition, 1800, "Preparando el despegue..."),
	motion_planet_collision: () => motionTemplate("TRANSITION", colisionPlanetaria as unknown as MotionComposition, 1500, ""),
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
