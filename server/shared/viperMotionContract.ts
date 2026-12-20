/**
 * Viper Motion — the one declarative contract shared by the client (editor, Studio, runtime) and the
 * server (save / publish). Pure module: no DOM, no Node APIs, no Anime.js. Both sides import it, so a
 * composition that one side accepts the other accepts too.
 *
 * Every composition is untrusted data (creators, shared presets, external AIs). Nothing from it reaches
 * Anime.js, the DOM or CSS as-is: the runtime builds every option from what this module validated.
 * Every error says where (path), why, and how to fix it.
 *
 * Design: docs/viper-motion/CONTRATO_V2.md · Schema (generated): docs/viper-motion/motion.schema.json
 */
import postcss from "postcss";

// ─── Contexts, phases, limits ────────────────────────────────────────────────────────────────────

export type MotionRuntimeContext = "death" | "loading" | "transition" | "hud";
export const MOTION_RUNTIME_CONTEXTS: readonly MotionRuntimeContext[] = ["death", "loading", "transition", "hud"];
export type MotionTrackPhase = "enter" | "ambient" | "exit";
export const MOTION_TRACK_PHASES: readonly MotionTrackPhase[] = ["enter", "ambient", "exit"];
export const MOTION_TYPES = ["death", "loading", "transition", "hud", "victory", "defeat", "spectator", "intro", "countdown"] as const;

/** Budgets. Unchanged from v1 where v1 had one; the new ones are initial values measured in block 8. */
export const MOTION_LIMITS = {
	// Declared layers/tracks may exceed what runs at once: `visibleLayers` and `activeTracks` cap the instant
	// (layer `life`, track intervals). Old compositions without life keep the old effective caps (32 / 64).
	cssBytes: 8192, jsonBytes: 49152, layers: 48, tracks: 96, visibleLayers: 32, activeTracks: 64, durationMs: 30000,
	depth: 10, listLength: 256, stringLength: 2000, contentLength: 500,
	propertiesPerTrack: 8, keyframes: 12, targetsPerTrack: 200, animatedTargets: 1500,
	segmentsPerLayer: 160, segments: 400, variableLength: 32,
	shapesPerLayer: 48, shapes: 96, generatedShapeInstances: 256, radialInstancesPerLayer: 64, spatialInstancesPerLayer: 64, spatialInstances: 256, spatialModels: 4, pathCommands: 300, pathChars: 2000, polygonPoints: 64,
	morphTracks: 8, motionPathTracks: 8, gradientsPerLayer: 8, gradientStops: 8, patternsPerLayer: 4,
	ambientTracks: 24, loops: 5, params: 16, labels: 16, effects: 24, blurLayers: 6, blurPx: 16,
	cssDeclarations: 128, cssKeyframes: 16, cssIterations: 5,
	precomps: 8, precompLayers: 16, precompMaxDepth: 3, expandedLayers: 64,
	dataBindings: 24, states: 12, stateTransitions: 32,
	particlesPerLayer: 300, particles: 600,
} as const;

export const MOTION_LAYER_TYPES = ["title", "subtitle", "panel", "divider", "image", "respawn_countdown", "remaining_lives", "killer_info", "stats", "action_button", "text", "shape", "badge", "container", "progress_bar", "killfeed", "effect_overlay", "vector", "spatial", "precomp"] as const;
/** Light overlays an effect_overlay layer can show (its content), shared with the death screen. */
export const MOTION_OVERLAY_KINDS = ["scanlines", "vignette", "light_streaks", "grid", "flash", "heartbeat"] as const;
export const DEATH_ONLY_LAYER_TYPES: ReadonlySet<string> = new Set(["respawn_countdown", "remaining_lives", "killer_info", "killfeed", "stats", "action_button"]);
export const TEXT_LAYER_TYPES: ReadonlySet<string> = new Set(["title", "subtitle", "text", "badge"]);
/** Layers whose content is plain text the game fills in: they can be split too (buttons stay whole, they are controls). */
export const SPLIT_LAYER_TYPES: ReadonlySet<string> = new Set([...TEXT_LAYER_TYPES, "killer_info", "stats", "remaining_lives", "respawn_countdown", "killfeed"]);
export const MOTION_ACTIONS = ["respawn", "spectate", "restart", "lobby"] as const;
export const MOTION_BACKGROUND_PRESETS = ["bg_3d_vignette", "bg_proc_competitivo", "bg_voxel_cubes"] as const;

const DEATH_VARIABLES = ["killer_name", "killer_weapon", "cause", "details", "remaining_lives", "countdown", "title", "message", "accentColor", "damage_dealt", "damage_taken", "distance", "placement", "time_alive", "role", "game_mode", "score", "victim_name", "killer_clan", "headshot", "kill_count", "match_time", "xp_gained"];
export const MOTION_CONTEXT_VARIABLES: Record<MotionRuntimeContext, ReadonlySet<string>> = {
	death: new Set(DEATH_VARIABLES),
	loading: new Set(["map_name", "mode", "percent", "stage", "progress_label"]),
	transition: new Set(["map_name", "from_map", "to_map", "mode"]),
	hud: new Set(["map_name", "mode", "player_name", "health", "max_health", "last_signal", "time_remaining", "phase"]),
};
/** Variables that change several times per second: a layer split into segments cannot use them. */
export const VOLATILE_VARIABLES: ReadonlySet<string> = new Set(["countdown", "percent", "stage", "progress_label", "health", "last_signal", "time_remaining", "phase"]);

export type MotionBackgroundProperty = "size" | "spread" | "depth" | "perspective" | "positionX" | "positionY" | "positionZ" | "formation" | "speed" | "intensity" | "orbit" | "cameraX" | "cameraY" | "rotation" | "glow";
export const BACKGROUND_RANGES: Record<MotionBackgroundProperty | "count", [number, number]> = {
	count: [1, 20], size: [8, 100], spread: [0.1, 2.5], depth: [0, 1200], perspective: [350, 1800], positionX: [-50, 50], positionY: [-50, 50],
	positionZ: [-900, 900], formation: [0, 1], speed: [0, 3], intensity: [0, 1], orbit: [0, 2], cameraX: [-45, 45], cameraY: [-45, 45], rotation: [-360, 360], glow: [0, 1],
};

/** Self-hosted (Rajdhani, Inter) or system font stacks; a composition never loads a font from the network. */
export const MOTION_FONTS: Record<string, string> = {
	rajdhani: "Rajdhani, Inter, system-ui, sans-serif",
	inter: "Inter, system-ui, sans-serif",
	mono: "ui-monospace, 'Cascadia Mono', Consolas, monospace",
	serif: "Georgia, 'Times New Roman', serif",
	display: "Impact, 'Arial Black', sans-serif",
	rounded: "'Segoe UI', 'Arial Rounded MT Bold', system-ui, sans-serif",
};

// ─── Easing ──────────────────────────────────────────────────────────────────────────────────────

const EASE_FAMILIES = ["Quad", "Cubic", "Quart", "Quint", "Sine", "Expo", "Circ", "Back", "Elastic", "Bounce"];
export const MOTION_EASE_NAMES: readonly string[] = ["linear", ...EASE_FAMILIES.flatMap((f) => ["in", "out", "inOut", "outIn"].map((d) => `${d}${f}`))];
const EASE_NAME_SET = new Set(MOTION_EASE_NAMES);

export type MotionEase =
	| string
	| { name: string; overshoot?: number; amplitude?: number; period?: number }
	| { name: "spring"; bounce?: number; duration?: number }
	| { name: "cubicBezier"; points: [number, number, number, number] }
	| { name: "steps"; count: number };

// ─── Properties ──────────────────────────────────────────────────────────────────────────────────

export const MOTION_CAMERA_TARGET = "scene_camera";
export const MOTION_LIGHTING_TARGET = "scene_lighting";
export type MotionTargetKind = "layer" | "segment" | "shape" | "camera" | "lighting";
type PropKind = "number" | "length" | "color" | "draw" | "morph" | "motionPath" | "clip" | "scramble";
interface PropSpec { kind: PropKind; min?: number; max?: number; on: readonly MotionTargetKind[]; label: string; }
const ALL: readonly MotionTargetKind[] = ["layer", "segment", "shape"];
const BOX: readonly MotionTargetKind[] = ["layer", "segment"];

/** Everything a track may animate. Anything else is rejected with the list below. */
export const MOTION_PROPERTIES: Record<string, PropSpec> = {
	opacity: { kind: "number", min: 0, max: 1, on: ALL, label: "opacidad 0–1" },
	translateX: { kind: "length", min: -1000, max: 1000, on: ALL, label: "px (±1000), % (±200), cqw/cqh (±200)" },
	translateY: { kind: "length", min: -1000, max: 1000, on: ALL, label: "px (±1000), % (±200), cqw/cqh (±200)" },
	translateZ: { kind: "length", min: -1000, max: 1000, on: BOX, label: "px (±1000)" },
	scale: { kind: "number", min: 0, max: 5, on: ALL, label: "0–5" },
	scaleX: { kind: "number", min: -5, max: 5, on: ALL, label: "−5–5" },
	scaleY: { kind: "number", min: -5, max: 5, on: ALL, label: "−5–5" },
	rotate: { kind: "number", min: -720, max: 720, on: ALL, label: "grados (±720)" },
	rotateX: { kind: "number", min: -720, max: 720, on: BOX, label: "grados (±720)" },
	rotateY: { kind: "number", min: -720, max: 720, on: BOX, label: "grados (±720)" },
	rotateZ: { kind: "number", min: -720, max: 720, on: BOX, label: "grados (±720)" },
	skewX: { kind: "number", min: -80, max: 80, on: ALL, label: "grados (±80)" },
	skewY: { kind: "number", min: -80, max: 80, on: ALL, label: "grados (±80)" },
	color: { kind: "color", on: BOX, label: "color" },
	backgroundColor: { kind: "color", on: BOX, label: "color" },
	borderColor: { kind: "color", on: BOX, label: "color" },
	letterSpacing: { kind: "number", min: -20, max: 100, on: BOX, label: "px (−20–100)" },
	blur: { kind: "number", min: 0, max: MOTION_LIMITS.blurPx, on: BOX, label: `px (0–${MOTION_LIMITS.blurPx})` },
	brightness: { kind: "number", min: 0, max: 2.5, on: BOX, label: "0–2.5" },
	clipPath: { kind: "clip", on: BOX, label: "inset(), circle(), ellipse() o polygon() en %" },
	scramble: { kind: "scramble", min: 0, max: 1, on: ["segment"], label: "1 (descifrando) → 0 (texto real)" },
	fill: { kind: "color", on: ["shape"], label: "color" },
	stroke: { kind: "color", on: ["shape"], label: "color" },
	strokeWidth: { kind: "number", min: 0, max: 50, on: ["shape"], label: "0–50" },
	strokeDashoffset: { kind: "number", min: -10000, max: 10000, on: ["shape"], label: "±10000" },
	radialRadius: { kind: "number", min: 0, max: 5000, on: ["layer"], label: "radio del generador radial (0–5000)" },
	radialRotation: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación colectiva del generador (±720°)" },
	radialOrientation: { kind: "number", min: 0, max: 360, on: ["layer"], label: "orientación fija → radial (0–360°)" },
	radialScale: { kind: "number", min: 0.01, max: 5, on: ["layer"], label: "escala colectiva del generador (0.01–5)" },
	radialPhase: { kind: "number", min: 0, max: 360, on: ["layer"], label: "desfase colectivo del generador (0–360°)" },
	radialInstanceRotation: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación individual de cada instancia (±720°)" },
	radialInstanceScale: { kind: "number", min: 0, max: 5, on: ["layer"], label: "escala individual de cada instancia (0–5)" },
	radialInstanceOffset: { kind: "number", min: -500, max: 500, on: ["layer"], label: "desplazamiento radial individual (±500)" },
	spatialX: { kind: "number", min: -20, max: 20, on: ["layer"], label: "posición espacial X (±20)" },
	spatialY: { kind: "number", min: -20, max: 20, on: ["layer"], label: "posición espacial Y (±20)" },
	spatialZ: { kind: "number", min: -20, max: 20, on: ["layer"], label: "profundidad espacial Z (±20)" },
	spatialRotationX: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación espacial X (±720°)" },
	spatialRotationY: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación espacial Y (±720°)" },
	spatialRotationZ: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación espacial Z (±720°)" },
	spatialScale: { kind: "number", min: 0.01, max: 8, on: ["layer"], label: "escala espacial (0.01–8)" },
	spatialRadius: { kind: "number", min: 0, max: 20, on: ["layer"], label: "radio de distribución espacial (0–20)" },
	spatialInstanceRotation: { kind: "number", min: -720, max: 720, on: ["layer"], label: "rotación de instancias (±720°)" },
	spatialInstanceScale: { kind: "number", min: 0, max: 5, on: ["layer"], label: "escala de instancias (0–5)" },
	spatialInstanceOffset: { kind: "number", min: -20, max: 20, on: ["layer"], label: "desfase de instancias (±20)" },
	spatialMaterialColor: { kind: "color", on: ["layer"], label: "color del material espacial (#rrggbb)" },
	spatialMetalness: { kind: "number", min: 0, max: 1, on: ["layer"], label: "metalness espacial (0–1)" },
	spatialRoughness: { kind: "number", min: 0, max: 1, on: ["layer"], label: "rugosidad espacial (0–1)" },
	spatialEmissiveIntensity: { kind: "number", min: 0, max: 3, on: ["layer"], label: "intensidad emisiva espacial (0–3)" },
	spatialMaterialOpacity: { kind: "number", min: 0, max: 1, on: ["layer"], label: "opacidad del material espacial (0–1)" },
	sceneAmbientIntensity: { kind: "number", min: 0, max: 4, on: ["lighting"], label: "intensidad de luz ambiente (0–4)" },
	sceneKeyIntensity: { kind: "number", min: 0, max: 8, on: ["lighting"], label: "intensidad de luz principal (0–8)" },
	sceneFillIntensity: { kind: "number", min: 0, max: 40, on: ["lighting"], label: "intensidad de luz de relleno (0–40)" },
	sceneKeyPositionX: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición X de luz principal (±20)" },
	sceneKeyPositionY: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición Y de luz principal (±20)" },
	sceneKeyPositionZ: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición Z de luz principal (±20)" },
	sceneFillPositionX: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición X de luz de relleno (±20)" },
	sceneFillPositionY: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición Y de luz de relleno (±20)" },
	sceneFillPositionZ: { kind: "number", min: -20, max: 20, on: ["lighting"], label: "posición Z de luz de relleno (±20)" },
	sceneAmbientColor: { kind: "color", on: ["lighting"], label: "color de luz ambiente (#rrggbb)" },
	sceneKeyColor: { kind: "color", on: ["lighting"], label: "color de luz principal (#rrggbb)" },
	sceneFillColor: { kind: "color", on: ["lighting"], label: "color de luz de relleno (#rrggbb)" },
	cameraPositionX: { kind: "number", min: -30, max: 30, on: ["camera"], label: "posición de cámara X (±30)" },
	cameraPositionY: { kind: "number", min: -30, max: 30, on: ["camera"], label: "posición de cámara Y (±30)" },
	cameraPositionZ: { kind: "number", min: -30, max: 30, on: ["camera"], label: "posición de cámara Z (±30)" },
	cameraTargetX: { kind: "number", min: -30, max: 30, on: ["camera"], label: "objetivo de cámara X (±30)" },
	cameraTargetY: { kind: "number", min: -30, max: 30, on: ["camera"], label: "objetivo de cámara Y (±30)" },
	cameraTargetZ: { kind: "number", min: -30, max: 30, on: ["camera"], label: "objetivo de cámara Z (±30)" },
	cameraFov: { kind: "number", min: 20, max: 90, on: ["camera"], label: "campo de visión de cámara (20–90°)" },
	draw: { kind: "draw", on: ["shape"], label: "\"inicio fin\" entre 0 y 1, p. ej. \"0 1\"" },
	morph: { kind: "morph", on: ["shape"], label: "{ \"to\": \"idDeFigura\" }" },
	motionPath: { kind: "motionPath", on: ["shape"], label: "{ \"shape\": \"idDeTrazado\" }" },
};
const TRANSFORM_PROPERTIES = new Set(["translateX", "translateY", "translateZ", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "rotateZ", "skewX", "skewY"]);
const FLASH_PROPERTIES = new Set(["opacity", "brightness", "backgroundColor"]);

// ─── Types (runtime view; validated input) ───────────────────────────────────────────────────────

export type MotionValue = number | string | { spread: [number, number]; from?: string; seed?: number };
export interface MotionStagger { each?: number; start?: number; from?: "first" | "last" | "center" | "edges" | "random" | number; grid?: [number, number] | "auto"; axis?: "x" | "y"; reversed?: boolean; pattern?: "alternate" | "wave"; wave?: { amplitude: number; frequency: number }; ease?: string; seed?: number; }
export interface MotionTrack {
	name?: string;
	target?: string; targets?: string[]; group?: string;
	segments?: "chars" | "words" | "lines"; shapes?: string[] | "*";
	at: number | { label: string; offset?: number };
	duration: number;
	properties: Record<string, MotionValue[] | { to: string } | { shape: string }>;
	/** Optional exact millisecond offsets for array-valued properties; absent arrays remain evenly spaced. */
	keyframeTimes?: Record<string, number[]>;
	/** Segment eases: one entry for each transition between consecutive values of the same property. */
	segmentEases?: Record<string, Array<MotionEase | null>>;
	ease?: MotionEase; phase?: MotionTrackPhase; alternate?: boolean; loop?: number; stagger?: MotionStagger;
	effect?: string; options?: Record<string, unknown>; editable?: boolean;
}
export const MOTION_LAYER_COLOR_TAGS = ["cyan", "amber", "rose", "emerald", "violet", "slate"] as const;
export type MotionLayerColorTag = typeof MOTION_LAYER_COLOR_TAGS[number];

export interface MotionLayerMask {
	shape: "rect" | "circle" | "ellipse" | "polygon";
	invert?: boolean;
	offsetX?: number;
	offsetY?: number;
	expand?: number;
	radius?: number;
	radiusY?: number;
	points?: Array<[number, number]>;
}

export const MOTION_INTERACTIVE_EVENTS = [
	"logic_signal",
	"phase_change",
	"countdown_tick",
	"damage_taken",
	"health_critical",
	"resource_gained",
	"objective_complete",
	"victory",
	"defeat",
	"zone_enter",
] as const;
export type MotionInteractiveEvent = typeof MOTION_INTERACTIVE_EVENTS[number];

export const MOTION_AUTHORIZED_DATA_KEYS = [
	"health",
	"max_health",
	"health_ratio",
	"shield",
	"resources",
	"team",
	"time_remaining",
	"score",
	"phase",
	"map_name",
	"progress",
	"player_name",
] as const;
export type MotionAuthorizedDataKey = typeof MOTION_AUTHORIZED_DATA_KEYS[number];

export const MOTION_BINDING_PROPERTIES = ["text", "opacity", "scaleX", "scaleY", "widthPct", "color", "backgroundColor"] as const;
export type MotionBindingProperty = typeof MOTION_BINDING_PROPERTIES[number];

export interface MotionDataBinding {
	id: string;
	source: MotionAuthorizedDataKey;
	targetLayerId: string;
	property: MotionBindingProperty;
	inMin?: number;
	inMax?: number;
	outMin?: number;
	outMax?: number;
	smoothing?: number;
	fallback?: string | number;
	format?: string;
	lowColor?: string;
	highColor?: string;
	threshold?: number;
}

export interface MotionAudioCue {
	id: string;
	assetId: string;
	phase: MotionTrackPhase;
	at?: number;
	volume?: number;
	fadeInMs?: number;
	fadeOutMs?: number;
	trimStartMs?: number;
	durationMs?: number;
	loop?: boolean;
}

export interface MotionStateCondition {
	dataKey: MotionAuthorizedDataKey;
	op: "<" | "<=" | ">" | ">=" | "==" | "!=";
	value: number | string;
}

export interface MotionStateDefinition {
	label?: string;
	layerStyles?: Record<string, Record<string, string | number>>;
	trackLabel?: string;
}

export interface MotionStateTransition {
	from: string;
	to: string;
	onEvent: MotionInteractiveEvent;
	signalName?: string;
	condition?: MotionStateCondition;
	priority?: number;
}

export interface MotionStateMachine {
	initial: string;
	states: Record<string, MotionStateDefinition>;
	transitions: MotionStateTransition[];
}

export interface MotionTrackMatte {
	sourceLayerId: string;
	mode: "alpha" | "alphaInverted";
}

export interface MotionPrecomp {
	name: string;
	version?: number;
	params?: Record<string, MotionParam>;
	layers: MotionLayer[];
	timeline?: MotionTrack[];
}

export interface MotionCreativeIdentity {
	name?: string;
	primary?: string;
	secondary?: string;
	background?: string;
	warning?: string;
	success?: string;
	fontDisplay?: string;
	fontBody?: string;
	radius?: number;
	motionTempo?: "snappy" | "mechanical" | "cinematic" | "calm";
	motionIntensity?: number;
}

export interface MotionShape { id: string; kind: "rect" | "circle" | "ellipse" | "line" | "polyline" | "polygon" | "path"; [key: string]: unknown; }
/**
 * Side a layer is pinned to on screens wider than 16:9. Horizontal positions keep their 16:9 design meaning:
 * they are measured from that side in units of the centred 16:9 "safe stage", so HUD corners hug the corners on
 * ultrawide screens and centred art stays centred. Vertical positions stay screen percentages.
 */
export const MOTION_ANCHORS = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"] as const;
export type MotionAnchor = typeof MOTION_ANCHORS[number];

/** Creative particles: a bounded, seeded 2D emitter drawn inside its layer (separate from the world's particles). */
export const MOTION_PARTICLE_SHAPES = ["dot", "square", "spark"] as const;
export const MOTION_PARTICLE_ORIGINS = ["center", "top", "bottom", "area"] as const;
export const MOTION_PARTICLE_LAYER_TYPES: ReadonlySet<string> = new Set(["shape", "container", "effect_overlay", "vector", "panel"]);
export interface MotionParticleEmitter {
	/** Same seed, same particles: the effect is reproducible in the Studio, the game and exports. */
	seed: number;
	/** Phase whose start is time 0 for the emitter (default enter). */
	phase?: "enter" | "ambient";
	/** Particles released at once at startMs. */
	burst?: number;
	/** Particles per second from startMs, during durationMs (ambient without durationMs: while the screen lasts). */
	rate?: number;
	startMs?: number;
	durationMs?: number;
	lifeMs: number;
	/** Speed range in % of the layer height per second. */
	speed: [number, number];
	/** Direction in degrees: 0 up, 90 right, 180 down. */
	angle?: number;
	/** Cone width in degrees around angle (360: every direction). */
	spread?: number;
	/** % of the layer height per second², positive pulls down. */
	gravity?: number;
	/** Size range in px. */
	size: [number, number];
	colors: string[];
	shape?: typeof MOTION_PARTICLE_SHAPES[number];
	origin?: typeof MOTION_PARTICLE_ORIGINS[number];
	/** Fade out over the particle's life (default true). */
	fade?: boolean;
}

/** Most particles an emitter can show at once (burst plus rate × life). */
export function particleEmitterPeak(e: Pick<MotionParticleEmitter, "burst" | "rate" | "lifeMs">): number {
	return Math.ceil((e.burst ?? 0) + (e.rate ?? 0) * e.lifeMs / 1000);
}

export interface MotionLayer {
	/** Pin to a screen edge (v2). Without it the layer uses plain screen percentages (legacy behaviour). */
	anchor?: MotionAnchor;
	/** Keep the 16:9 design proportions of the box on any screen (v2): circles stay circles. */
	keepAspect?: boolean;
	id: string; type: string; content?: string; assetId?: string; alt?: string; fit?: "contain" | "cover";
	x?: number; y?: number; width?: number; height?: number; style?: Record<string, string | number>; action?: string;
	group?: string; editable?: { label: string }; split?: { by: "chars" | "words" | "lines"; mask?: boolean; clone?: false | "top" | "bottom" | "left" | "right" };
	/** Visual organization metadata (distinct from animation `group`). */
	folder?: string; colorTag?: MotionLayerColorTag; locked?: boolean; hidden?: boolean;
	/** Declarative bounded geometric mask compiled to safe CSS clip-path. */
	mask?: MotionLayerMask;
	/** Declarative DOM/SVG track matte referencing another layer in the same composition. */
	trackMatte?: MotionTrackMatte;
	/** Reusable precomposition / component instance reference (when type === "precomp"). */
	precompId?: string;
	paramOverrides?: Record<string, string | number>;
	viewBox?: [number, number, number, number]; shapes?: MotionShape[]; gradients?: any[]; patterns?: any[];
	/** Non-destructive, bounded radial instances derived from this vector's master shapes. */
	geometry?: { kind: "radial"; count: number; radius: number; startAngle?: number; angleSpan?: number; orientation?: "fixed" | "radial" | "tangent"; scaleStart?: number; scaleEnd?: number; rotationStart?: number; rotationEnd?: number; phase?: number };
	/** Finite, declarative 3D preview data; no Three objects, callbacks, URLs, or user shaders. */
	spatial?: SpatialMotionLayer;
	/** Creative particles drawn inside the layer (v2, non-text layers). */
	particles?: MotionParticleEmitter;
	/** When the layer exists on the composition clock (ms, v2): hidden before `start` and after `end`. */
	life?: MotionLayerLife;
}
export interface MotionLayerLife { start?: number; end?: number }
export interface SpatialMotionLayer {
	primitive: "box" | "sphere" | "torus" | "cylinder" | "cone" | "icosahedron" | "octahedron" | "dodecahedron" | "capsule" | "plane" | "ring" | "torusKnot";
	dimensions: [number, number, number];
	position: [number, number, number];
	rotation: [number, number, number];
	scale: [number, number, number];
	instances: { count: number; radius: number; distribution: "ring" | "helix" | "line" | "grid" | "spiral" | "sphere" | "scatter" | "path"; path?: Array<[number, number, number]>; palette?: { colors: string[]; mode: "cycle" | "gradient" | "random" }; staggerMs: number; seed: number; columns?: number; spacing?: number; variation?: { scale?: number; rotation?: number; offset?: number } };
	material: "titanium" | "ceramic" | "cyan" | "amber";
	lighting: "studio" | "cool" | "warm";
	materialOptions?: { color?: string; metalness?: number; roughness?: number; emissive?: string; emissiveIntensity?: number; opacity?: number };
	/** Local transformation origin, relative to this layer's parent when present. */
	pivot?: [number, number, number];
	/** Spatial layer id whose transform drives this layer's anchor. */
	parent?: string;
	/**
	 * A GLB model (a MODEL asset) drawn in place of the primitive, which stays as the invisible picking volume.
	 * Normalized to `height` units tall; `animation` is one of its clips, sampled from the composition clock
	 * (the same instant always shows the same pose). Materials are the model's own.
	 */
	model?: { assetId: string; height?: number; animation?: string };
	extrude?: { vectorLayerId: string; depth: number; bevel?: number; size?: number };
}
export const MOTION_SPATIAL_MAX_DEPTH = 8;
export interface SpatialMotionScene {
	/** The single 3D canvas is drawn just above this 2D layer (back by default): 2D → 3D → 2D, still one renderer. */
	above?: string;
	camera?: { position: [number, number, number]; target: [number, number, number]; fov: number };
	lighting?: "studio" | "cool" | "warm";
	lightingRig?: {
		ambientIntensity?: number; keyIntensity?: number; fillIntensity?: number;
		keyPosition?: [number, number, number]; fillPosition?: [number, number, number];
		ambientColor?: string; keyColor?: string; fillColor?: string;
	};
}
export interface MotionBackgroundScene {
	layout: "orbital" | "tunnel" | "scatter"; count: number; colors: string[];
	size: number; spread: number; depth: number; perspective: number; positionX: number; positionY: number; positionZ?: number; formation?: number;
	speed: number; intensity: number; orbit: number; cameraX: number; cameraY: number; rotation: number; glow: number;
}
export interface MotionBackgroundTrack {
	property: MotionBackgroundProperty;
	at: number | { label: string; offset?: number };
	duration: number;
	from?: number;
	to?: number;
	values?: number[];
	ease?: MotionEase;
	phase?: "enter" | "ambient";
	alternate?: boolean;
}
export interface ResolvedBackgroundTrack {
	start: number;
	duration: number;
	values: number[];
	phase: "enter" | "ambient";
	alternate: boolean;
	ease: MotionEase | undefined;
}
export interface MotionParam { type: "color" | "font" | "number"; label: string; value: string | number; min?: number; max?: number; step?: number; }
export interface MotionComposition {
	schemaVersion: 1 | 2;
	name: string; description?: string; author?: string;
	compatibleTypes: string[]; durationMs: number;
	speed?: number; intensity?: number;
	params?: Record<string, MotionParam>; labels?: Record<string, number>;
	/** Shared visual identity tokens published as scoped --vm-id-* CSS variables. */
	identity?: MotionCreativeIdentity;
	/** Reusable declarative precompositions & component masters (acyclic, depth & budget bounded). */
	precomps?: Record<string, MotionPrecomp>;
	/** Declarative read-only bindings from authorized gameplay data to visual layer properties. */
	bindings?: MotionDataBinding[];
	/** Library-backed sound cues synchronized to the three composition phases. */
	audio?: MotionAudioCue[];
	/** Bounded deterministic presentation state machine (no user JavaScript, no gameplay authority). */
	stateMachine?: MotionStateMachine;
	backgroundPreset?: typeof MOTION_BACKGROUND_PRESETS[number]; backgroundScene?: MotionBackgroundScene; backgroundTimeline?: MotionBackgroundTrack[];
	spatialScene?: SpatialMotionScene;
	layers: MotionLayer[]; timeline: MotionTrack[]; css?: string;
}
export interface MotionBudget { layers: number; tracks: number; expandedTracks: number; segments: number; shapes: number; animatedTargets: number; ambientTracks: number; peakVisibleLayers?: number; peakActiveTracks?: number; }

/** Highest number of [start, end) intervals open at one instant (sweep line). */
function peakOverlap(intervals: Array<[number, number]>): number {
	const events: Array<[number, number]> = [];
	for (const [a, b] of intervals) if (b > a) events.push([a, 1], [b, -1]);
	events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
	let open = 0, peak = 0;
	for (const [, d] of events) { open += d; if (open > peak) peak = open; }
	return peak;
}
export interface MotionValidation { composition?: MotionComposition; errors: string[]; notes: string[]; budget?: MotionBudget; }

// ─── Small helpers ───────────────────────────────────────────────────────────────────────────────

const SAFE_ID = /^[a-z][a-z0-9_-]{0,63}$/;
const LABEL_ID = /^[a-z][a-z0-9_]{0,31}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/** Colors the contract accepts (also for component color params). */
const COLOR_REF = /^var\(--vm-(id-)?([a-z][a-z0-9_-]*)\)$/;
const IDENTITY_COLOR_KEYS: ReadonlySet<string> = new Set(["primary", "secondary", "background", "warning", "success"]);
/**
 * A typed colour reference: `var(--vm-<param>)` to a colour parameter or `var(--vm-id-<token>)` to an identity
 * colour. Canvas particles and 3D materials cannot read CSS variables, so the runtime resolves these to the
 * parameter's literal value; changing «Acento» then reaches every element bound to it. Anything else → null.
 */
export function resolveMotionColorRef(value: unknown, composition: { params?: Record<string, MotionParam>; identity?: MotionCreativeIdentity }): string | null {
	const m = typeof value === "string" ? COLOR_REF.exec(value) : null;
	if (!m) return null;
	const resolved = m[1] ? (IDENTITY_COLOR_KEYS.has(m[2]!) ? (composition.identity as Record<string, unknown> | undefined)?.[m[2]!] : undefined) : (composition.params?.[m[2]!]?.type === "color" ? composition.params[m[2]!]!.value : undefined);
	return typeof resolved === "string" && SAFE_COLOR.test(resolved) ? resolved : null;
}
/** Copy with colour references of particles, 3D materials and 3D lights replaced by their literal values. */
export function resolveMotionColorRefs<T extends MotionComposition>(composition: T): T {
	const lit = (value: string | undefined) => (value === undefined ? undefined : resolveMotionColorRef(value, composition) ?? value);
	const layers = composition.layers.map((layer) => {
		if (!layer.particles && !layer.spatial?.materialOptions) return layer;
		const next = { ...layer };
		if (layer.particles) next.particles = { ...layer.particles, colors: layer.particles.colors.map((c) => lit(c)!) };
		const mo = layer.spatial?.materialOptions;
		if (layer.spatial && mo) next.spatial = { ...layer.spatial, materialOptions: { ...mo, ...(mo.color !== undefined ? { color: lit(mo.color) } : {}), ...(mo.emissive !== undefined ? { emissive: lit(mo.emissive) } : {}) } };
		return next;
	});
	const rig = composition.spatialScene?.lightingRig;
	const spatialScene = rig ? { ...composition.spatialScene, lightingRig: { ...rig, ...(rig.ambientColor ? { ambientColor: lit(rig.ambientColor) } : {}), ...(rig.keyColor ? { keyColor: lit(rig.keyColor) } : {}), ...(rig.fillColor ? { fillColor: lit(rig.fillColor) } : {}) } } : composition.spatialScene;
	return { ...composition, layers, ...(spatialScene ? { spatialScene } : {}) };
}
export const SAFE_COLOR = /^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+|\d{1,3}%)\s*)?\)|transparent)$/;
const PARAM_VAR = /^var\(--vm-([a-z][a-z0-9_-]{0,63})\)$/;
const LENGTH = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%|cqw|cqh)$/;
const UNIT_RANGE: Record<string, number> = { px: 1000, "%": 200, cqw: 200, cqh: 200 };
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown, min = -Infinity, max = Infinity): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v: unknown, min: number, max: number): v is number => isNum(v, min, max) && Number.isInteger(v);
const short = (v: unknown) => JSON.stringify(v)?.slice(0, 48) ?? String(v);
const own = (o: Record<string, any>, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function unknownKeys(obj: Record<string, any>, allowed: readonly string[], at: string, errors: string[]) {
	for (const key of Object.keys(obj)) if (!allowed.includes(key)) errors.push(`${at}.${key}: clave desconocida. Claves válidas: ${allowed.join(", ")}.`);
}

/** Deterministic PRNG (mulberry32): the same seed gives the same numbers on every machine. */
export function seededRandom(seed: number): () => number {
	let a = (seed >>> 0) || 1;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// ─── Stagger and value spreads (pure, shared by runtime and tests) ──────────────────────────────

/**
 * A rebounding ease (Back, Elastic, spring, bezier outside 0–1) on a bounded property is safe when the
 * worst excursion still lands inside the property's range. Back is measured from its own formula;
 * the others use a conservative 50 % of the interval. Same rule for whole tracks and single segments.
 */
function overshootStaysInRange(key: string, from: unknown, to: unknown, ease: unknown): boolean {
	const spec = MOTION_PROPERTIES[key];
	if (!spec || spec.kind !== "number" || typeof from !== "number" || typeof to !== "number" || !Number.isFinite(spec.min) || !Number.isFinite(spec.max)) return false;
	const name = typeof ease === "string" ? ease : isObj(ease) ? String((ease as { name?: unknown }).name) : "";
	let excursion = 0.5;
	if (/Back$/.test(name)) {
		const s = isObj(ease) && isNum((ease as { overshoot?: unknown }).overshoot) ? Number((ease as { overshoot: number }).overshoot) : 1.70158;
		const outBack = (t: number) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
		let peak = 1, dip = 0;
		for (let i = 0; i <= 200; i++) { const v = outBack(i / 200); peak = Math.max(peak, v); dip = Math.min(dip, 1 - outBack(1 - i / 200)); }
		excursion = Math.max(peak - 1, -dip);
	}
	// out*: past the end; in*: before the start; inOut*, spring-less bezier: both sides.
	const extra = (to - from) * excursion;
	const points = [from, to];
	if (/^out|^spring$/.test(name) || /^inOut|^outIn|cubicBezier/.test(name)) points.push(to + extra);
	if (/^in(?!Out)|^inOut|^outIn|cubicBezier/.test(name)) points.push(from - extra);
	return Math.min(...points) >= spec.min! && Math.max(...points) <= spec.max!;
}

/** Non-overshooting eases for distributing delays (exact on client and server, unlike Back/Elastic/spring). */
const POWERS: Record<string, (t: number) => number> = {
	Quad: (t) => t * t, Cubic: (t) => t ** 3, Quart: (t) => t ** 4, Quint: (t) => t ** 5,
	Sine: (t) => 1 - Math.cos((t * Math.PI) / 2), Expo: (t) => (t === 0 ? 0 : 2 ** (10 * t - 10)), Circ: (t) => 1 - Math.sqrt(1 - t * t),
};
export const STAGGER_EASES: Record<string, (t: number) => number> = { linear: (t) => t };
for (const [family, fn] of Object.entries(POWERS)) {
	STAGGER_EASES[`in${family}`] = fn;
	STAGGER_EASES[`out${family}`] = (t) => 1 - fn(1 - t);
	STAGGER_EASES[`inOut${family}`] = (t) => (t < 0.5 ? fn(2 * t) / 2 : 1 - fn(2 * (1 - t)) / 2);
}

/** Distance of each index from the origin of the distribution (first, last, center, edges, random, index, grid). */
function distances(count: number, from: MotionStagger["from"] = "first", grid?: [number, number], axis?: "x" | "y", seed = 1): { dist: number[]; max: number } {
	if (count <= 1) return { dist: [0], max: 0 };
	let dist: number[];
	if (from === "random") {
		const rand = seededRandom(seed);
		const order = Array.from({ length: count }, (_, i) => i);
		for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
		dist = []; order.forEach((index, rank) => { dist[index] = rank; });
	} else if (grid) {
		const [cols, rows] = grid;
		const fx = from === "last" ? cols - 1 : from === "center" ? (cols - 1) / 2 : typeof from === "number" ? from % cols : 0;
		const fy = from === "last" ? rows - 1 : from === "center" ? (rows - 1) / 2 : typeof from === "number" ? Math.floor(from / cols) : 0;
		dist = Array.from({ length: count }, (_, i) => {
			const x = i % cols, y = Math.floor(i / cols);
			if (from === "edges") return Math.min(x, cols - 1 - x, y, rows - 1 - y);
			const dx = fx - x, dy = fy - y;
			return axis === "x" ? Math.abs(dx) : axis === "y" ? Math.abs(dy) : Math.sqrt(dx * dx + dy * dy);
		});
	} else {
		const last = count - 1;
		const origin = from === "last" ? last : from === "center" ? last / 2 : typeof from === "number" ? Math.min(Math.max(0, from), last) : 0;
		dist = Array.from({ length: count }, (_, i) => (from === "edges" ? Math.min(i, last - i) : Math.abs(i - origin)));
	}
	return { dist, max: Math.max(0, ...dist) };
}

/**
 * Delays (ms) for `count` targets: start + ease(distance / max) × max × each. Same on client and server (no
 * Math.random). The upper bound is always start + (count − 1) × each (or the wave amplitude), whatever the grid;
 * the runtime clamps to it, so the validator's end time holds even when the real layout differs.
 */
export function computeStaggerDelays(stagger: MotionStagger | undefined, count: number, grid?: [number, number]): number[] {
	if (!stagger || count <= 0) return Array.from({ length: Math.max(0, count) }, () => 0);
	const each = stagger.each ?? 0;
	const start = stagger.start ?? 0;
	const bound = staggerUpperBound(stagger, count);
	if (stagger.pattern === "alternate") {
		const half = Math.ceil(count / 2);
		return Array.from({ length: count }, (_, i) => Math.min(bound, Math.round(start + ((i % 2) * half + Math.floor(i / 2)) * each)));
	}
	if (stagger.pattern === "wave") {
		const wave = stagger.wave ?? { amplitude: each * 4, frequency: 1 };
		return Array.from({ length: count }, (_, i) => Math.min(bound, Math.round(start + wave.amplitude * (0.5 - 0.5 * Math.cos((i / Math.max(1, count - 1)) * Math.PI * 2 * wave.frequency)))));
	}
	const g = stagger.grid === "auto" ? grid : stagger.grid;
	const { dist, max } = distances(count, stagger.from, g, stagger.axis, stagger.seed ?? 1);
	const ease = (typeof stagger.ease === "string" && STAGGER_EASES[stagger.ease]) || STAGGER_EASES.linear!;
	return dist.map((d) => {
		let w = max ? d / max : 0;
		if (stagger.reversed) w = 1 - w;
		return Math.min(bound, Math.round(start + ease(w) * max * each));
	});
}

/** Largest delay a stagger can produce for `count` targets, independent of the real layout. */
export function staggerUpperBound(stagger: MotionStagger | undefined, count: number): number {
	if (!stagger || count <= 1) return stagger?.start ?? 0;
	const start = stagger.start ?? 0;
	const each = stagger.each ?? 0;
	if (stagger.pattern === "wave") return Math.round(start + (stagger.wave?.amplitude ?? each * 4));
	return Math.round(start + (count - 1) * each);
}

/** The value of a `{ spread: [a, b] }` keyframe for target `index` of `count`. */
export function resolveSpreadValue(value: MotionValue, index: number, count: number): number | string {
	if (!isObj(value)) return value as number | string;
	const [a, b] = value.spread;
	const { dist, max } = distances(count, (value.from as MotionStagger["from"]) ?? "first", undefined, undefined, value.seed ?? 1);
	return a + (b - a) * (max ? (dist[index] ?? 0) / max : 0);
}

// ─── SVG path data ───────────────────────────────────────────────────────────────────────────────

const PATH_TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([\s,]+)|(.)/g;
const PATH_ARITY: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Parses path data with a fixed grammar: commands and numbers only. Anything else is an error. */
export function parseMotionPath(d: unknown): { ok: true; commands: number; points: number } | { ok: false; reason: string } {
	if (typeof d !== "string" || !d.trim()) return { ok: false, reason: "usa un texto con comandos de trazado (M, L, C, Q, A, Z…)" };
	if (d.length > MOTION_LIMITS.pathChars) return { ok: false, reason: `supera ${MOTION_LIMITS.pathChars} caracteres; simplifica el trazado` };
	let commands = 0, numbers = 0, current = "", pending = 0;
	for (const m of d.matchAll(PATH_TOKEN)) {
		if (m[4]) return { ok: false, reason: `carácter no permitido "${m[4]}"; solo comandos MLHVCSQTAZ y números` };
		if (m[1]) {
			if (!commands && m[1].toLowerCase() !== "m") return { ok: false, reason: "debe empezar con M" };
			if (current && pending % (PATH_ARITY[current] || 1) !== 0) return { ok: false, reason: `el comando ${current.toUpperCase()} tiene un número de valores incorrecto` };
			current = m[1].toLowerCase(); pending = 0; commands++;
		} else if (m[2]) {
			const n = Number(m[2]);
			if (!Number.isFinite(n) || Math.abs(n) > 10000) return { ok: false, reason: "usa números entre −10000 y 10000" };
			if (!current || current === "z") return { ok: false, reason: "hay números sin comando" };
			numbers++; pending++;
		}
	}
	if (current && current !== "z" && pending % PATH_ARITY[current]! !== 0) return { ok: false, reason: `el comando ${current.toUpperCase()} tiene un número de valores incorrecto` };
	if (commands > MOTION_LIMITS.pathCommands) return { ok: false, reason: `tiene ${commands} comandos; el máximo es ${MOTION_LIMITS.pathCommands}` };
	return { ok: true, commands, points: Math.ceil(numbers / 2) };
}

// ─── Effects (families of reusable motion, expanded into ordinary tracks) ───────────────────────

interface EffectSpec {
	label: string; description: string; on: readonly ("layer" | "segment" | "shape")[]; phases: readonly MotionTrackPhase[];
	options: Record<string, { type: "number" | "choice" | "boolean"; min?: number; max?: number; choices?: readonly string[]; default: number | string | boolean; label: string }>;
	expand(base: Omit<MotionTrack, "properties" | "effect" | "options">, o: Record<string, any>): MotionTrack[];
}
const dirVector = (dir: string, d: number): Record<string, MotionValue[]> =>
	dir === "down" ? { translateY: [-d, 0] } : dir === "left" ? { translateX: [d, 0] } : dir === "right" ? { translateX: [-d, 0] } : { translateY: [d, 0] };

/** The curated library. Each family only writes properties, easing and stagger a creator could write by hand. */
export const MOTION_EFFECTS: Record<string, EffectSpec> = {
	revelar: {
		label: "Revelar", description: "Aparece deslizándose desde una dirección.", on: ["layer", "segment"], phases: ["enter"],
		options: { direction: { type: "choice", choices: ["up", "down", "left", "right"], default: "up", label: "Dirección" }, distance: { type: "number", min: 0, max: 200, default: 40, label: "Distancia (px)" }, each: { type: "number", min: 0, max: 200, default: 30, label: "Escalonado (ms)" }, from: { type: "choice", choices: ["first", "last", "center", "edges", "random"], default: "first", label: "Desde" } },
		expand: (b, o) => [{ ...b, properties: { opacity: [0, 1], ...dirVector(o.direction, o.distance) }, ease: "outCubic", stagger: { each: o.each, from: o.from } }],
	},
	reconstruir: {
		label: "Reconstruir", description: "Las piezas llegan dispersas y se ordenan.", on: ["segment", "layer", "shape"], phases: ["enter"],
		options: { scatter: { type: "number", min: 0, max: 600, default: 220, label: "Dispersión (px)" }, spin: { type: "number", min: 0, max: 720, default: 180, label: "Giro (°)" }, each: { type: "number", min: 0, max: 120, default: 18, label: "Escalonado (ms)" }, seed: { type: "number", min: 0, max: 9999, default: 7, label: "Variación" } },
		expand: (b, o) => [{ ...b, properties: { opacity: [0, 1], translateX: [{ spread: [-o.scatter, o.scatter], from: "random", seed: o.seed }, 0], translateY: [{ spread: [-o.scatter * 0.6, o.scatter * 0.6], from: "random", seed: o.seed + 1 }, 0], rotate: [{ spread: [-o.spin, o.spin], from: "random", seed: o.seed + 2 }, 0] }, ease: { name: "spring", bounce: 0.25, duration: Math.min(3000, Math.max(100, b.duration)) }, stagger: { each: o.each, from: "random", seed: o.seed } }],
	},
	fragmentar: {
		label: "Fragmentar", description: "Las piezas salen despedidas y se desvanecen.", on: ["segment", "layer", "shape"], phases: ["exit", "enter"],
		options: { scatter: { type: "number", min: 0, max: 800, default: 320, label: "Dispersión (px)" }, spin: { type: "number", min: 0, max: 720, default: 240, label: "Giro (°)" }, each: { type: "number", min: 0, max: 120, default: 12, label: "Escalonado (ms)" }, seed: { type: "number", min: 0, max: 9999, default: 3, label: "Variación" } },
		expand: (b, o) => [{ ...b, properties: { opacity: [1, 0], translateX: [0, { spread: [-o.scatter, o.scatter], from: "random", seed: o.seed }], translateY: [0, { spread: [-o.scatter * 0.5, o.scatter], from: "random", seed: o.seed + 1 }], rotate: [0, { spread: [-o.spin, o.spin], from: "random", seed: o.seed + 2 }] }, ease: "inCubic", stagger: { each: o.each, from: "center" } }],
	},
	ola: {
		label: "Ola", description: "Una onda recorre las piezas sin parar.", on: ["segment", "layer", "shape"], phases: ["ambient"],
		options: { amplitude: { type: "number", min: 1, max: 60, default: 10, label: "Altura (px)" }, each: { type: "number", min: 10, max: 200, default: 60, label: "Separación (ms)" } },
		expand: (b, o) => [{ ...b, properties: { translateY: [0, -o.amplitude, 0] }, ease: "inOutSine", stagger: { each: o.each, from: "first" } }],
	},
	flotar: {
		label: "Flotar", description: "Movimiento suave de ida y vuelta.", on: ["layer", "segment", "shape"], phases: ["ambient"],
		options: { amplitude: { type: "number", min: 1, max: 40, default: 8, label: "Recorrido (px)" }, tilt: { type: "number", min: 0, max: 10, default: 2, label: "Inclinación (°)" } },
		expand: (b, o) => [{ ...b, properties: { translateY: [0, -o.amplitude], rotate: [-o.tilt, o.tilt] }, ease: "inOutSine", alternate: true }],
	},
	barrido: {
		label: "Barrido", description: "Una cortina descubre la pieza.", on: ["layer", "segment"], phases: ["enter", "exit"],
		options: { direction: { type: "choice", choices: ["right", "left", "up", "down"], default: "right", label: "Hacia" }, each: { type: "number", min: 0, max: 200, default: 0, label: "Escalonado (ms)" } },
		expand: (b, o) => {
			const hidden = o.direction === "left" ? "inset(0% 0% 0% 100%)" : o.direction === "up" ? "inset(100% 0% 0% 0%)" : o.direction === "down" ? "inset(0% 0% 100% 0%)" : "inset(0% 100% 0% 0%)";
			const shown = "inset(0% 0% 0% 0%)";
			return [{ ...b, properties: { clipPath: b.phase === "exit" ? [shown, hidden] : [hidden, shown] }, ease: "inOutQuart", stagger: { each: o.each } }];
		},
	},
	dibujar: {
		label: "Dibujar", description: "El trazo se dibuja de principio a fin.", on: ["shape"], phases: ["enter", "exit"],
		options: { each: { type: "number", min: 0, max: 400, default: 80, label: "Escalonado (ms)" }, reverse: { type: "boolean", default: false, label: "Desde el final" } },
		expand: (b, o) => [{ ...b, properties: { draw: b.phase === "exit" ? ["0 1", "1 1"] : o.reverse ? ["1 1", "0 1"] : ["0 0", "0 1"] }, ease: "inOutSine", stagger: { each: o.each } }],
	},
	cascada: {
		label: "Cascada", description: "Las piezas caen una tras otra y rebotan.", on: ["segment", "layer", "shape"], phases: ["enter"],
		options: { height: { type: "number", min: 10, max: 400, default: 120, label: "Altura (px)" }, each: { type: "number", min: 0, max: 200, default: 45, label: "Escalonado (ms)" } },
		expand: (b, o) => [{ ...b, properties: { translateY: [-o.height, 0], opacity: [0, 1] }, ease: "outBounce", stagger: { each: o.each, from: "first" } }],
	},
	orbitar: {
		label: "Orbitar", description: "Giro continuo alrededor de su centro.", on: ["layer", "shape", "segment"], phases: ["ambient"],
		options: { turns: { type: "number", min: 0.05, max: 1, default: 1, label: "Vueltas por ciclo" }, direction: { type: "choice", choices: ["cw", "ccw"], default: "cw", label: "Sentido" } },
		expand: (b, o) => [{ ...b, properties: { rotate: [0, (o.direction === "ccw" ? -360 : 360) * o.turns] }, ease: "linear" }],
	},
	pulso: {
		label: "Pulso", description: "Crece y vuelve, como un latido.", on: ["layer", "shape", "segment"], phases: ["ambient"],
		options: { amount: { type: "number", min: 0.01, max: 0.5, default: 0.06, label: "Intensidad" } },
		expand: (b, o) => [{ ...b, properties: { scale: [1, 1 + o.amount] }, ease: "inOutSine", alternate: true }],
	},
	descifrar: {
		label: "Descifrar", description: "Las letras aparecen como un código que se resuelve.", on: ["segment"], phases: ["enter"],
		options: { each: { type: "number", min: 0, max: 120, default: 25, label: "Escalonado (ms)" } },
		expand: (b, o) => [{ ...b, segments: "chars", properties: { scramble: [1, 0], opacity: [0.4, 1] }, ease: "linear", stagger: { each: o.each } }],
	},
	transformar: {
		label: "Transformar", description: "Una figura se convierte en otra.", on: ["shape"], phases: ["enter", "ambient", "exit"],
		options: { to: { type: "choice", choices: [], default: "", label: "Figura destino" } },
		expand: (b, o) => [{ ...b, properties: { morph: { to: String(o.to) } }, ease: "inOutCubic", ...(b.phase === "ambient" ? { alternate: true } : {}) }],
	},
	brillo: {
		label: "Brillo", description: "La capa respira con más luz, sin cambiar sus colores.", on: ["layer", "segment"], phases: ["ambient"],
		options: { intensidad: { type: "number", min: 0.01, max: 0.5, default: 0.15, label: "Intensidad" } },
		expand: (b, o) => [{ ...b, properties: { brightness: [1, 1 + o.intensidad], scale: [1, 1 + o.intensidad * 0.08] }, ease: "inOutSine", alternate: true }],
	},
	interferencia: {
		label: "Interferencia", description: "Pequeños saltos horizontales deterministas.", on: ["layer", "segment", "shape"], phases: ["enter", "exit"],
		options: {
			desplazamiento: { type: "number", min: 1, max: 40, default: 8, label: "Desplazamiento (px)" },
			semilla: { type: "number", min: 0, max: 9999, default: 17, label: "Semilla" },
		},
		expand: (b, o) => [{ ...b, properties: { translateX: [0, { spread: [-o.desplazamiento, o.desplazamiento], from: "random", seed: o.semilla }, 0], opacity: [1, 0.65, 1] }, ease: "linear", stagger: { each: 12, from: "random", seed: o.semilla } }],
	},
	disolver: {
		label: "Disolver", description: "Se desvanece mientras se desenfoca.", on: ["layer", "segment"], phases: ["exit"],
		options: { desenfoque: { type: "number", min: 0, max: 16, default: 8, label: "Desenfoque (px)" } },
		expand: (b, o) => [{ ...b, properties: { blur: [0, o.desenfoque], opacity: [1, 0] }, ease: "inCubic" }],
	},
	correccion_color: {
		label: "Ajuste de exposición", description: "Sube o baja la exposición (brillo) de la capa.", on: ["layer", "segment"], phases: ["enter", "ambient", "exit"],
		options: { brillo: { type: "number", min: 0, max: 2.5, default: 1.2, label: "Brillo final" } },
		expand: (b, o) => [{ ...b, properties: { brightness: b.phase === "exit" ? [o.brillo, 1] : [1, o.brillo] }, ease: b.phase === "ambient" ? "inOutSine" : "outCubic", ...(b.phase === "ambient" ? { alternate: true } : {}) }],
	},
};

// ─── CSS (PostCSS parse; allowlists; scoping) ────────────────────────────────────────────────────

const CSS_SELECTOR = /^(?:\[data-element-id="[a-z][a-z0-9_-]{0,63}"\](?: \.vm-(?:char|word|line))?|\[data-shape-id="[a-z][a-z0-9_-]{0,63}"\]|\.vm-(?:char|word|line)|\.viper-death-bg(?:-image|-overlay)?)(?:::(?:before|after))?$/;
const CSS_PROPERTY = /^(?:--vm-[a-z0-9_-]+|color|background|background-color|background-image|font-family|font-size|font-weight|font-style|letter-spacing|line-height|text-align|text-transform|text-decoration|width|height|left|right|top|bottom|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow|opacity|transform|transform-origin|perspective|clip-path|mask-image|filter|mix-blend-mode|animation|animation-name|animation-duration|animation-delay|animation-timing-function|animation-direction|animation-fill-mode|content)$/;
/** Functions and tokens that can load resources, run code, read the page or escape the scope. */
/** !important overrides the engine's own responsive rules; it is accepted only where it cannot hide or move anything. */
const CSS_IMPORTANT_OK = /^(?:transform-origin|perspective|mix-blend-mode|text-decoration|color|background|background-color|background-image|font-family|font-size|font-weight|font-style|letter-spacing|line-height|text-align|text-transform|text-decoration|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow)$/;
const CSS_FORBIDDEN = /(?:url\s*\(|image-set\s*\(|-webkit-image-set\s*\(|cross-fade\s*\(|element\s*\(|image\s*\(|src\s*\(|paint\s*\(|env\s*\(|attr\s*\(|expression\s*\(|@import|javascript:|data:|position\s*:|var\s*\(\s*--(?!vm-)|\\|\/\*|<|>)/i;
const CSS_ANIMATION_KEYS = /^(animation|animation-name)$/;
const CSS_FLASH_PROPS = new Set(["opacity", "filter", "background", "background-color", "background-image", "color"]);
const UNIT_MAX: Record<string, number> = { px: 4000, "%": 1000, em: 50, rem: 50, vw: 200, vh: 200, vmin: 200, vmax: 200, cqw: 200, cqh: 200, cqi: 200, cqb: 200, deg: 3600, turn: 10, s: 30, ms: 30000 };

/** Every number with a unit stays within a sane magnitude (a 100000000px box or a 100000px blur is rejected). */
/** A single inline style value is safe to apply: a finite number, or a short string with no url(), image functions, scripts, escapes or markup (the rule the contract applies to composition styles). */
export function isSafeMotionStyleValue(value: unknown): boolean {
	if (typeof value === "number") return Number.isFinite(value);
	if (typeof value === "boolean") return true;
	// The engine's own font tokens (var(--viper-font-…)) are read-only theme values older death templates use.
	return typeof value === "string" && value.length <= 200 && !CSS_FORBIDDEN.test(value.replace(/var\(\s*--viper-font-[a-z-]{1,24}\s*\)/g, "x"));
}

/** Only platform-managed images (same-origin /api/assets/<id>/file, relative engine paths, or raster data URIs); blocks external http(s)://, //host and SVG data URIs. */
export function isPlatformImageUrl(value: unknown): boolean {
	if (typeof value !== "string") return false;
	const trimmed = value.trim();
	if (!trimmed) return false;
	return (
		/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(trimmed) ||
		/^assets\//i.test(trimmed) ||
		/^\/(?![/\\])/.test(trimmed) ||
		/^\.\//.test(trimmed)
	);
}

export function cssMagnitudeOk(value: string): boolean {
	for (const m of value.matchAll(/(-?\d*\.?\d+)(px|%|em|rem|vw|vh|vmin|vmax|cqw|cqh|cqi|cqb|deg|turn|ms|s)\b/gi)) {
		const max = UNIT_MAX[m[2]!.toLowerCase()];
		if (max !== undefined && Math.abs(Number(m[1])) > max) return false;
	}
	for (const m of value.matchAll(/(?<![\w.#-])(-?\d*\.?\d+)(?![\w%.])/g)) if (Math.abs(Number(m[1])) > 10000) return false;
	return (topLevel(value).match(/,/g)?.length ?? 0) <= 24;
}



function cssBlurOk(value: string): boolean {
	for (const m of value.matchAll(/blur\(\s*(-?\d*\.?\d+)(px|em|rem)?\s*\)/gi)) {
		const n = Number(m[1]) * (m[2] && m[2] !== "px" ? 16 : 1);
		if (!(n >= 0 && n <= MOTION_LIMITS.blurPx)) return false;
	}
	return true;
}

/** Parses the parts of an animation shorthand: names, duration, iteration count. */
function animationParts(value: string): Array<{ names: string[]; duration: number; iterations: number }> {
	return value.split(",").map((part) => {
		const tokens = part.trim().split(/\s+/);
		const times = tokens.filter((t) => /^\d*\.?\d+(?:ms|s)$/i.test(t)).map((t) => parseFloat(t) * (/ms$/i.test(t) ? 1 : 1000));
		const counts = tokens.filter((t) => /^\d*\.?\d+$/.test(t)).map(Number);
		return { names: tokens.filter((t) => /^vm-[a-z0-9_-]+$/.test(t)), duration: times[0] ?? 0, iterations: counts[0] ?? 1 };
	});
}

const SHADOW_PROPS = /^(?:box-shadow|text-shadow|filter)$/;
/** The value with every parenthesised group removed (commas inside rgba() do not separate list items). */
function topLevel(value: string): string {
	let out = "", depth = 0;
	for (const ch of value) { if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1); else if (!depth) out += ch; }
	return out;
}
function shadowOk(prop: string, value: string): boolean {
	if (!SHADOW_PROPS.test(prop)) return true;
	if (prop !== "filter" && (topLevel(value).match(/,/g)?.length ?? 0) > 3) return false;
	for (const m of value.matchAll(/(-?\d*\.?\d+)px/gi)) if (Math.abs(Number(m[1])) > 200) return false;
	return true;
}
function transformOk(prop: string, value: string): boolean {
	if (prop !== "transform") return true;
	if (/matrix/i.test(value)) return false;
	for (const m of value.matchAll(/scale(?:3d|X|Y|Z)?\(([^)]*)\)/gi)) if (m[1]!.split(/[\s,]+/).filter((n) => /^-?\d*\.?\d+$/.test(n)).some((n) => Math.abs(Number(n)) > 10)) return false;
	return true;
}

export interface MotionCssCheck { css: string; errors: string[]; keyframes: Map<string, Set<string>>; animatedLayers: Map<string, Set<string>>; layerProps: Map<string, Set<string>>; blurRules: number; }

/** Validates and scopes composition CSS. `scope` is `#id` of the composition root. */
export function validateMotionCss(css: string, scope = "#viper-death-screen"): MotionCssCheck {
	const errors: string[] = [];
	const keyframes = new Map<string, Set<string>>();
	const animatedLayers = new Map<string, Set<string>>();
	const layerProps = new Map<string, Set<string>>();
	const fail = (list: string[]) => ({ css: "", errors: list, keyframes, animatedLayers, layerProps, blurRules: 0 });
	const animationDecls: Array<{ value: string; prop: string }> = [];
	const safeScope = typeof scope === "string" && /^#[a-z][a-z0-9_-]{0,63}$/.test(scope) ? scope : "#viper-death-screen";
	if (typeof css !== "string") return fail(["css: usa un texto CSS."]);
	if (new TextEncoder().encode(css).length > MOTION_LIMITS.cssBytes) return fail([`css: supera ${MOTION_LIMITS.cssBytes / 1024} KiB. Quita reglas que no uses.`]);
	// Whole-text rules first: escapes and comments can disguise any token from the checks below.
	if (css.includes("\\")) return fail(["css: no se admiten escapes con \\ (pueden disfrazar url(), infinite y otras funciones). Escribe los valores tal cual."]);
	if (css.includes("/*")) return fail(["css: no se admiten comentarios /* */ en el CSS de una composición."]);
	if (/[<>]/.test(css)) return fail(["css: no se admiten los caracteres < ni > (selectores de hijo o etiquetas)."]);
	let root: postcss.Root;
	try { root = postcss.parse(css); } catch (error) { return fail([`css: no se puede leer (${String((error as Error)?.message ?? error).slice(0, 120)}).`]); }
	let declarations = 0, atRules = 0, blurRules = 0;
	root.walk((node) => {
		if (node.type === "comment") errors.push("css: no se admiten comentarios.");
		else if (node.type === "atrule") {
			const rule = node as postcss.AtRule;
			atRules++;
			if (rule.parent?.type !== "root" || rule.name !== "keyframes" || !/^vm-[a-z0-9_-]{1,48}$/.test(rule.params)) errors.push(`css: la regla @${rule.name} ${rule.params.slice(0, 40)} no está permitida. Solo @keyframes con nombre vm-…, fuera de otras reglas.`);
			else {
				const props = new Set<string>();
				rule.walkDecls((d) => { props.add(d.prop); });
				keyframes.set(rule.params, props);
			}
		} else if (node.type === "rule") {
			const rule = node as postcss.Rule;
			if (rule.parent?.type === "atrule") {
				if (!rule.selectors.every((s) => /^(?:from|to|(?:100|[1-9]?\d)%)$/.test(s.trim()))) errors.push(`css: fotograma "${rule.selector.slice(0, 40)}" no válido. Usa from, to o porcentajes.`);
			} else if (rule.parent?.type !== "root") {
				errors.push(`css: no se admiten reglas anidadas ("${rule.selector.slice(0, 40)}"). Escribe cada regla por separado.`);
			} else if (!rule.selectors.every((s) => CSS_SELECTOR.test(s.trim()))) {
				errors.push(`css: el selector "${rule.selector.slice(0, 60)}" no está permitido. Usa [data-element-id="capa"], [data-element-id="capa"] .vm-char|.vm-word|.vm-line, [data-shape-id="figura"] o .viper-death-bg.`);
			}
		} else if (node.type === "decl") {
			const decl = node as postcss.Declaration;
			declarations++;
			if (decl.parent?.type !== "rule") { errors.push(`css: ${decl.prop} está fuera de una regla.`); return; }
			if (decl.important && !CSS_IMPORTANT_OK.test(decl.prop)) errors.push(`css: ${decl.prop} usa !important. Solo se admite en propiedades de apariencia (color, fondo, borde, sombras, tipografía); el motor necesita poder mostrar siempre la información y las acciones.`);
			if (!CSS_PROPERTY.test(decl.prop)) errors.push(`css: la propiedad "${decl.prop.slice(0, 40)}" no está permitida en composiciones.`);
			else if (decl.value.length > 500 || CSS_FORBIDDEN.test(decl.value) || CSS_FORBIDDEN.test(decl.prop)) errors.push(`css: el valor de ${decl.prop} no está permitido (url(), image-set(), attr(), env(), !important, variables ajenas o más de 500 caracteres).`);
			else if (!cssMagnitudeOk(decl.value)) errors.push(`css: ${decl.prop} usa valores desmesurados (más de 4000px, 1000%, 50em, 200vw/cqw, 30 s o listas muy largas).`);
			else if (!shadowOk(decl.prop, decl.value)) errors.push(`css: ${decl.prop} usa sombras de más de 200px o más de 4 sombras.`);
			else if (!transformOk(decl.prop, decl.value)) errors.push(`css: transform no admite matrix() ni escalas mayores de 10.`);
			else if (/\binfinite\b/i.test(decl.value)) errors.push(`css: ${decl.prop} usa "infinite". Las repeticiones continuas se hacen con pistas de fase "ambient".`);
			else if (decl.prop === "animation" && animationParts(decl.value).some((p) => p.iterations > MOTION_LIMITS.cssIterations)) errors.push(`css: animation repite más de ${MOTION_LIMITS.cssIterations} veces. Usa una pista "ambient" para movimiento continuo.`);
			else if (decl.prop === "filter" && !cssBlurOk(decl.value)) errors.push(`css: filter usa un blur() mayor de ${MOTION_LIMITS.blurPx}px.`);
			if (decl.prop === "filter" && /blur\(\s*(?!0(?:px)?\s*\))/i.test(decl.value)) blurRules++;
			if (/^animation/.test(decl.prop)) animationDecls.push({ value: decl.value, prop: decl.prop });
			const rule = decl.parent as postcss.Rule;
			if (rule.parent?.type === "root") {
				for (const sel of rule.selectors) {
					const layer = /^\[data-element-id="([a-z][a-z0-9_-]{0,63})"\]/.exec(sel.trim())?.[1];
					if (!layer) continue;
					const props = layerProps.get(layer) ?? new Set<string>();
					props.add(decl.prop); layerProps.set(layer, props);
					if (CSS_ANIMATION_KEYS.test(decl.prop) && /^\[data-element-id="[a-z][a-z0-9_-]{0,63}"\](?:::(?:before|after))?$/.test(sel.trim())) for (const name of decl.value.match(/\bvm-[a-z0-9_-]+\b/g) ?? []) {
						const set = animatedLayers.get(layer) ?? new Set<string>();
						set.add(name); animatedLayers.set(layer, set);
					}
				}
			}
		}
	});
	// Flashing: opacity, filter or colors repeated with cycles under 333 ms (more than 3 per second).
	const flashy = (names: string[]) => (names.length ? names : [...keyframes.keys()]).some((n) => [...(keyframes.get(n) ?? [])].some((p) => CSS_FLASH_PROPS.has(p)));
	for (const decl of animationDecls) {
		if (decl.prop === "animation") {
			if (animationParts(decl.value).some((p) => p.iterations > 1 && p.duration < 333 && flashy(p.names))) errors.push("css: animation repite opacidad, filtro o color con ciclos de menos de 333 ms; parpadearía más de 3 veces por segundo.");
		} else if (decl.prop === "animation-duration" && flashy([]) && animationParts(decl.value).some((p) => p.duration < 333)) {
			errors.push("css: animation-duration de menos de 333 ms con fotogramas de opacidad, filtro o color; podría parpadear más de 3 veces por segundo.");
		}
	}
	if (animationDecls.length > 24) errors.push(`css: ${animationDecls.length} declaraciones de animación; el máximo es 24.`);
	if (declarations > MOTION_LIMITS.cssDeclarations) errors.push(`css: ${declarations} declaraciones; el máximo es ${MOTION_LIMITS.cssDeclarations}.`);
	if (atRules > MOTION_LIMITS.cssKeyframes) errors.push(`css: ${atRules} reglas @keyframes; el máximo es ${MOTION_LIMITS.cssKeyframes}.`);
	if (blurRules > MOTION_LIMITS.blurLayers) errors.push(`css: ${blurRules} reglas con blur(); el máximo es ${MOTION_LIMITS.blurLayers} (el desenfoque es costoso).`);
	if (errors.length) return fail(errors);
	const renamed = new Map<string, string>();
	root.walkAtRules("keyframes", (rule) => { const name = rule.params; rule.params = `${safeScope.slice(1)}-${name}`; renamed.set(name, rule.params); });
	root.walkDecls(CSS_ANIMATION_KEYS, (decl) => { decl.value = decl.value.replace(/\bvm-[a-z0-9_-]+\b/g, (name) => renamed.get(name) ?? name); });
	root.walkRules((rule) => { if (rule.parent?.type === "root") rule.selectors = rule.selectors.map((s) => `${safeScope} ${s.trim()}`); });
	return { css: root.toString(), errors: [], keyframes, animatedLayers, layerProps, blurRules };
}

/**
 * Engine rule for reduced motion: composition CSS animations stop (the contract's own selectors only;
 * the engine's built-in HUD keeps its behaviour). Appended after the composition CSS.
 */
export function reducedMotionCss(scope = "#viper-death-screen"): string {
	const s = /^#[a-z][a-z0-9_-]{0,63}$/.test(scope) ? scope : "#viper-death-screen";
	const targets = ["[data-element-id]", "[data-element-id] *", "[data-shape-id]", ".viper-death-bg", ".viper-death-bg-image", ".viper-death-bg-overlay"];
	const list = targets.flatMap((t) => [`${s} ${t}`, `${s} ${t}::before`, `${s} ${t}::after`]).join(", ");
	return `${list} { animation: none !important; transition: none !important; }`;
}

/** CSS property names touched by a track property (to detect CSS and Anime.js animating the same thing). */
function cssNamesFor(property: string): string[] {
	if (TRANSFORM_PROPERTIES.has(property)) return ["transform"];
	if (property === "blur" || property === "brightness") return ["filter"];
	return [property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)];
}

// ─── Structure guard (depth, sizes, forbidden keys, non-JSON values) ────────────────────────────

function guardStructure(value: unknown, at: string, depth: number, errors: string[]): void {
	if (errors.length > 40) return;
	if (depth > MOTION_LIMITS.depth) { errors.push(`${at}: estructura demasiado profunda (más de ${MOTION_LIMITS.depth} niveles).`); return; }
	if (typeof value === "string") { if (value.length > MOTION_LIMITS.stringLength) errors.push(`${at}: texto de más de ${MOTION_LIMITS.stringLength} caracteres.`); return; }
	if (value === undefined) return;
	if (value === null || typeof value === "number" || typeof value === "boolean") {
		if (typeof value === "number" && !Number.isFinite(value)) errors.push(`${at}: usa un número finito.`);
		return;
	}
	if (Array.isArray(value)) {
		if (value.length > MOTION_LIMITS.listLength) { errors.push(`${at}: lista de más de ${MOTION_LIMITS.listLength} elementos.`); return; }
		value.forEach((v, i) => guardStructure(v, `${at}[${i}]`, depth + 1, errors));
		return;
	}
	if (typeof value === "object") {
		const proto = Object.getPrototypeOf(value);
		if (proto !== Object.prototype && proto !== null) { errors.push(`${at}: solo se admiten datos JSON.`); return; }
		for (const key of Object.keys(value as object)) {
			if (FORBIDDEN_KEYS.has(key)) { errors.push(`${at}.${key}: clave reservada no permitida.`); continue; }
			guardStructure((value as any)[key], `${at}.${key}`, depth + 1, errors);
		}
		return;
	}
	errors.push(`${at}: solo se admiten datos JSON (sin funciones ni valores especiales).`);
}

// ─── Legacy (v1) compatibility ───────────────────────────────────────────────────────────────────

const V1_ROOT_KEYS = ["schemaVersion", "name", "compatibleTypes", "durationMs", "backgroundPreset", "backgroundScene", "backgroundTimeline", "layers", "timeline", "css"];

/**
 * Compatibility for compositions saved before the current rules (schemaVersion 1, early cube scenes):
 * missing positionX/positionY → 0 (centred, as drawn then); more than 20 cubes → 20 (current limit).
 * The input is never modified: the adapted copy is what plays, and `notes` tell the creator what changed.
 */
export function adaptLegacyMotionComposition(raw: any): { composition: any; notes: string[] } {
	const scene = raw?.backgroundScene;
	if (!scene || typeof scene !== "object" || Array.isArray(scene)) return { composition: raw, notes: [] };
	const missing = (["positionX", "positionY"] as const).filter((key) => scene[key] === undefined);
	const tooMany = Number.isInteger(scene.count) && scene.count > BACKGROUND_RANGES.count[1];
	if (!missing.length && !tooMany) return { composition: raw, notes: [] };
	const composition = JSON.parse(JSON.stringify(raw));
	const notes: string[] = [];
	for (const key of missing) composition.backgroundScene[key] = 0;
	if (missing.length) notes.push(`Composición antigua: ${missing.join(" y ")} ${missing.length > 1 ? "se completaron" : "se completó"} con 0 (centrado), como se mostraba antes.`);
	if (tooMany) {
		composition.backgroundScene.count = BACKGROUND_RANGES.count[1];
		notes.push(`Composición antigua con ${scene.count} cubos: se reproducen ${BACKGROUND_RANGES.count[1]}, el límite actual. El original sigue intacto en el historial; guardar aplica el cambio.`);
	}
	return { composition, notes };
}

// ─── Value checks ────────────────────────────────────────────────────────────────────────────────

function colorOk(value: unknown, colorParams: ReadonlySet<string>): boolean {
	if (typeof value !== "string" || value.length > 64) return false;
	const param = PARAM_VAR.exec(value)?.[1];
	return param ? colorParams.has(param) : SAFE_COLOR.test(value);
}

const CLIP_FN = /^(inset|circle|ellipse|polygon)\((.*)\)$/;
function clipShape(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 300) return null;
	const m = CLIP_FN.exec(value.trim());
	if (!m) return null;
	const body = m[2]!.trim();
	const pct = String.raw`-?\d+(?:\.\d+)?%`;
	if (m[1] === "inset" && new RegExp(`^${pct}(?:\\s+${pct}){0,3}$`).test(body)) return `inset:${body.split(/\s+/).length}`;
	if (m[1] === "circle" && new RegExp(`^${pct}(?:\\s+at\\s+${pct}\\s+${pct})?$`).test(body)) return `circle:${body.includes("at")}`;
	if (m[1] === "ellipse" && new RegExp(`^${pct}\\s+${pct}(?:\\s+at\\s+${pct}\\s+${pct})?$`).test(body)) return `ellipse:${body.includes("at")}`;
	if (m[1] === "polygon") {
		const points = body.split(",").map((p) => p.trim());
		if (points.length >= 3 && points.length <= 12 && points.every((p) => new RegExp(`^${pct}\\s+${pct}$`).test(p))) return `polygon:${points.length}`;
	}
	return null;
}

function scalarOk(spec: PropSpec, value: unknown, colorParams: ReadonlySet<string>): boolean {
	switch (spec.kind) {
		case "number": case "scramble": return isNum(value, spec.min, spec.max);
		case "length": {
			if (isNum(value, spec.min, spec.max)) return true;
			const m = typeof value === "string" ? LENGTH.exec(value) : null;
			return !!m && Math.abs(Number(m[1])) <= UNIT_RANGE[m[2]!]!;
		}
		case "color": return colorOk(value, colorParams);
		case "draw": return typeof value === "string" && /^(?:0|1|0?\.\d+)\s+(?:0|1|0?\.\d+)$/.test(value.trim());
		case "clip": return clipShape(value) !== null;
		default: return false;
	}
}

function easeErrors(ease: unknown, at: string): string[] {
	if (typeof ease === "string") return EASE_NAME_SET.has(ease) ? [] : [`${at}: "${ease.slice(0, 40)}" no existe. Usa linear, outCubic, inOutSine, outBack, outElastic, outBounce… o un objeto { "name": "spring", "bounce": 0.3 }.`];
	if (!isObj(ease) || typeof ease.name !== "string") return [`${at}: usa un nombre ("outCubic") o un objeto { "name": … }.`];
	const errors: string[] = [];
	const allowed = (keys: string[]) => unknownKeys(ease, ["name", ...keys], at, errors);
	if (ease.name === "spring") {
		allowed(["bounce", "duration"]);
		if (ease.bounce !== undefined && !isNum(ease.bounce, -0.5, 0.9)) errors.push(`${at}.bounce: usa un número entre −0.5 y 0.9.`);
		if (ease.duration !== undefined && !isNum(ease.duration, 100, 3000)) errors.push(`${at}.duration: usa entre 100 y 3000 ms.`);
	} else if (ease.name === "cubicBezier") {
		allowed(["points"]);
		const p = ease.points;
		if (!Array.isArray(p) || p.length !== 4 || !isNum(p[0], 0, 1) || !isNum(p[2], 0, 1) || !isNum(p[1], -2, 3) || !isNum(p[3], -2, 3)) errors.push(`${at}.points: usa [x1, y1, x2, y2] con x entre 0 y 1 e y entre −2 y 3.`);
	} else if (ease.name === "steps") {
		allowed(["count"]);
		if (!isInt(ease.count, 1, 60)) errors.push(`${at}.count: usa un entero de 1 a 60.`);
	} else if (EASE_NAME_SET.has(ease.name) && /Back$/.test(ease.name)) {
		allowed(["overshoot"]);
		if (ease.overshoot !== undefined && !isNum(ease.overshoot, 0, 4)) errors.push(`${at}.overshoot: usa entre 0 y 4.`);
	} else if (EASE_NAME_SET.has(ease.name) && /Elastic$/.test(ease.name)) {
		allowed(["amplitude", "period"]);
		if (ease.amplitude !== undefined && !isNum(ease.amplitude, 1, 3)) errors.push(`${at}.amplitude: usa entre 1 y 3.`);
		if (ease.period !== undefined && !isNum(ease.period, 0.1, 2)) errors.push(`${at}.period: usa entre 0.1 y 2.`);
	} else if (EASE_NAME_SET.has(ease.name)) {
		allowed([]);
	} else errors.push(`${at}.name: "${String(ease.name).slice(0, 40)}" no existe. Usa spring, cubicBezier, steps o un nombre como outBack.`);
	return errors;
}

function staggerErrors(stagger: unknown, at: string): string[] {
	if (!isObj(stagger)) return [`${at}: usa un objeto como { "each": 30, "from": "center" }.`];
	const errors: string[] = [];
	unknownKeys(stagger, ["each", "start", "from", "grid", "axis", "reversed", "pattern", "wave", "ease", "seed"], at, errors);
	// The whole spread must still fit in durationMs (checked with the track end), so a slow per-chapter cadence is safe.
	if (stagger.each !== undefined && !isNum(stagger.each, 0, 6000)) errors.push(`${at}.each: usa entre 0 y 6000 ms.`);
	if (stagger.start !== undefined && !isNum(stagger.start, 0, 10000)) errors.push(`${at}.start: usa entre 0 y 10000 ms.`);
	if (stagger.from !== undefined && !(["first", "last", "center", "edges", "random"].includes(stagger.from) || isInt(stagger.from, 0, 1000))) errors.push(`${at}.from: "${short(stagger.from)}" no existe. Usa first, last, center, edges, random o un índice.`);
	if (stagger.grid !== undefined && stagger.grid !== "auto" && !(Array.isArray(stagger.grid) && stagger.grid.length === 2 && isInt(stagger.grid[0], 1, 200) && isInt(stagger.grid[1], 1, 200))) errors.push(`${at}.grid: usa [columnas, filas] o "auto".`);
	if (stagger.axis !== undefined && !["x", "y"].includes(stagger.axis)) errors.push(`${at}.axis: usa x o y.`);
	if (stagger.reversed !== undefined && typeof stagger.reversed !== "boolean") errors.push(`${at}.reversed: usa true o false.`);
	if (stagger.pattern !== undefined && !["alternate", "wave"].includes(stagger.pattern)) errors.push(`${at}.pattern: usa alternate o wave.`);
	if (stagger.wave !== undefined) {
		if (!isObj(stagger.wave) || !isNum(stagger.wave.amplitude, 0, 1000) || !isNum(stagger.wave.frequency, 0.1, 8) || Object.keys(stagger.wave).some((k) => k !== "amplitude" && k !== "frequency")) errors.push(`${at}.wave: usa { "amplitude": 0–1000, "frequency": 0.1–8 }.`);
	}
	if (stagger.seed !== undefined && !isInt(stagger.seed, 0, 2 ** 31 - 1)) errors.push(`${at}.seed: usa un entero positivo.`);
	if (stagger.ease !== undefined && (typeof stagger.ease !== "string" || !own(STAGGER_EASES, stagger.ease))) errors.push(`${at}.ease: para repartir retrasos usa linear o in/out/inOut de Quad, Cubic, Quart, Quint, Sine, Expo o Circ (sin rebote).`);
	return errors;
}

// ─── Composition validation ──────────────────────────────────────────────────────────────────────

const V2_ROOT_KEYS = [...V1_ROOT_KEYS, "description", "author", "speed", "intensity", "params", "labels", "identity", "precomps", "bindings", "audio", "stateMachine", "spatialScene"];
const V1_LAYER_KEYS = ["id", "type", "content", "assetId", "alt", "fit", "x", "y", "width", "height", "style", "action"];
const V2_LAYER_KEYS = [...V1_LAYER_KEYS, "anchor", "keepAspect", "group", "editable", "split", "folder", "colorTag", "locked", "hidden", "mask", "trackMatte", "precompId", "paramOverrides", "viewBox", "shapes", "gradients", "patterns", "geometry", "spatial", "particles", "life"];
const V1_TRACK_KEYS = ["target", "at", "duration", "properties", "ease", "phase", "alternate"];
const V2_TRACK_KEYS = [...V1_TRACK_KEYS, "name", "targets", "group", "segments", "shapes", "loop", "stagger", "effect", "options", "editable", "keyframeTimes", "segmentEases"];
const V1_BG_TRACK_KEYS = ["property", "at", "duration", "from", "to", "ease"];
const V2_BG_TRACK_KEYS = [...V1_BG_TRACK_KEYS, "values", "phase", "alternate"];
const V1_PROPERTIES = new Set(["opacity", "translateX", "translateY", "scale", "rotate", "color", "backgroundColor"]);
const V1_EASES = new Set(["linear", "inQuad", "outQuad", "inOutQuad", "inCubic", "outCubic", "inOutCubic", "outExpo", "outBack", "inOutSine"]);
const STYLE_KEYS = /^(?:fontSize|fontWeight|fontFamily|fontStyle|color|textAlign|textTransform|letterSpacing|lineHeight|backgroundColor|borderColor|borderWidth|borderRadius|opacity|padding|boxShadow|textShadow|rotation|scaleX|scaleY|gradient|filter|clipPath|perspective|mixBlendMode|zIndex|transformOrigin)$/;
const TRANSFORM_ORIGIN_VALUE = /^(?:left|center|right|top|bottom|-?\d{1,3}(?:\.\d{1,2})?%)(?:\s+(?:left|center|right|top|bottom|-?\d{1,3}(?:\.\d{1,2})?%))?$/;
const STYLE_RANGES: Record<string, [number, number]> = { fontSize: [1, 600], fontWeight: [100, 900], letterSpacing: [-20, 100], lineHeight: [0, 10], borderWidth: [0, 50], borderRadius: [0, 2000], opacity: [0, 1], padding: [0, 400], rotation: [-360, 360], scaleX: [-5, 5], scaleY: [-5, 5], perspective: [100, 4000], zIndex: [0, 100] };
const SHAPE_KEYS: Record<string, string[]> = {
	rect: ["x", "y", "width", "height", "rx", "ry"], circle: ["cx", "cy", "r"], ellipse: ["cx", "cy", "rx", "ry"],
	line: ["x1", "y1", "x2", "y2"], polyline: ["points"], polygon: ["points"], path: ["d"],
};
const SHAPE_COMMON = ["id", "kind", "fill", "stroke", "strokeWidth", "opacity", "strokeLinecap", "strokeLinejoin", "dash"];
const MORPHABLE = new Set(["path", "polygon", "polyline"]);

interface LayerInfo { layer: MotionLayer; shapes: Map<string, MotionShape>; segments: number; split?: string; }

/** Estimated grapheme count of a template once variables are filled (each variable at its maximum length). */
function estimatedLength(template: string): number {
	const filled = template.replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "x".repeat(MOTION_LIMITS.variableLength));
	return Array.from(filled.replace(/\s+/g, "")).length;
}

function segmentCount(info: LayerInfo, kind: string): number {
	const text = info.layer.content ?? "";
	if (kind === "chars") return estimatedLength(text);
	if (kind === "words") return Math.max(1, text.trim().split(/\s+/).length + (text.match(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)?.length ?? 0) * 2);
	return 12;
}

export function expandMotionTrack(track: MotionTrack): { tracks: MotionTrack[]; errors: string[] } {
	if (track.effect === undefined) return { tracks: [track], errors: [] };
	const spec = typeof track.effect === "string" && own(MOTION_EFFECTS, track.effect) ? MOTION_EFFECTS[track.effect] : undefined;
	if (!spec) return { tracks: [], errors: [`effect: "${String(track.effect).slice(0, 40)}" no existe. Familias: ${Object.keys(MOTION_EFFECTS).join(", ")}.`] };
	const errors: string[] = [];
	const options: Record<string, any> = {};
	const raw = track.options ?? {};
	if (!isObj(raw)) return { tracks: [], errors: ["options: usa un objeto con las opciones del efecto."] };
	for (const key of Object.keys(raw)) if (!own(spec.options, key)) errors.push(`options.${key}: opción desconocida para ${track.effect}. Opciones: ${Object.keys(spec.options).join(", ") || "ninguna"}.`);
	for (const [key, opt] of Object.entries(spec.options)) {
		const v = own(raw, key) ? (raw as any)[key] : opt.default;
		if (opt.type === "number" && !isNum(v, opt.min, opt.max)) errors.push(`options.${key}: usa un número entre ${opt.min} y ${opt.max}.`);
		else if (opt.type === "boolean" && typeof v !== "boolean") errors.push(`options.${key}: usa true o false.`);
		else if (opt.type === "choice" && opt.choices!.length && !opt.choices!.includes(v)) errors.push(`options.${key}: usa ${opt.choices!.join(", ")}.`);
		else if (opt.type === "choice" && !opt.choices!.length && (typeof v !== "string" || !SAFE_ID.test(v))) errors.push(`options.${key}: usa el id de una figura.`);
		options[key] = v;
	}
	const phase = track.phase ?? "enter";
	if (!spec.phases.includes(phase)) errors.push(`phase: ${track.effect} funciona en ${spec.phases.join(", ")}.`);
	if (errors.length) return { tracks: [], errors };
	const { effect: _e, options: _o, editable: _ed, ...base } = track as any;
	return { tracks: spec.expand({ ...base, phase }, options), errors: [] };
}

export interface MotionValidateOptions { context?: MotionRuntimeContext; }

/**
 * The composition the runtime plays: a deep JSON copy (later changes to the input cannot reach it). A v1 copy
 * drops the v2-only keys (speed, params, groups…) so that old content is never read with new meanings;
 * other keys a v1 composition carried are kept, as before.
 */
function canonicalCopy(raw: any, v2: boolean): MotionComposition {
	const copy = JSON.parse(JSON.stringify(raw));
	if (v2) return copy;
	const drop = (obj: any, v2Keys: readonly string[], v1Keys: readonly string[]) => { if (isObj(obj)) for (const k of v2Keys) if (!v1Keys.includes(k)) delete obj[k]; };
	drop(copy, V2_ROOT_KEYS, V1_ROOT_KEYS);
	for (const layer of copy.layers ?? []) drop(layer, V2_LAYER_KEYS, V1_LAYER_KEYS);
	for (const track of copy.timeline ?? []) drop(track, V2_TRACK_KEYS, V1_TRACK_KEYS);
	for (const track of copy.backgroundTimeline ?? []) drop(track, V2_BG_TRACK_KEYS, V1_BG_TRACK_KEYS);
	return copy;
}

/** Validates any composition (v1 or v2). Never mutates the input; returns the validated (adapted) copy. */
/** Closest font of the closed list for a free CSS font stack written in a v1 composition. */
export function closestMotionFont(stack: string): string {
	const f = stack.toLowerCase();
	if (Object.prototype.hasOwnProperty.call(MOTION_FONTS, f)) return f;
	if (/mono|consolas|courier|cascadia/.test(f)) return "mono";
	if (/rajdhani/.test(f)) return "rajdhani";
	if (/impact|arial black|bebas|anton/.test(f)) return "display";
	if (/rounded|nunito|segoe/.test(f)) return "rounded";
	if (/serif/.test(f) && !/sans-serif/.test(f) || /georgia|times|garamond/.test(f)) return "serif";
	return "inter";
}

/**
 * Turns a valid v1 composition into v2 so the simple editor can use speed, intensity and params.
 * Free font stacks become the closest font of the closed list; keys v1 tolerated but ignored are dropped.
 * Returns null composition (with the errors) when the composition cannot be expressed in v2.
 */
export function upgradeMotionComposition(input: unknown, options: MotionValidateOptions = {}): MotionValidation {
	const first = validateMotionComposition(input, options);
	if (!first.composition) return first;
	if (first.composition.schemaVersion === 2) return first;
	const copy = JSON.parse(JSON.stringify(first.composition)) as Record<string, any>;
	copy.schemaVersion = 2;
	const keep = (obj: Record<string, any>, keys: string[]) => { for (const k of Object.keys(obj)) if (!keys.includes(k)) delete obj[k]; };
	keep(copy, V2_ROOT_KEYS);
	for (const layer of copy.layers ?? []) {
		keep(layer, V2_LAYER_KEYS);
		if (layer.style && typeof layer.style.fontFamily === "string") layer.style.fontFamily = closestMotionFont(layer.style.fontFamily);
	}
	for (const track of copy.timeline ?? []) keep(track, V2_TRACK_KEYS);
	for (const track of copy.backgroundTimeline ?? []) keep(track, V2_BG_TRACK_KEYS);
	const second = validateMotionComposition(copy, options);
	return second.composition ? { ...second, notes: [...first.notes, ...second.notes, "Convertida al formato v2 para el editor sencillo."] } : second;
}

/** Upper bound of a layer `life` instant (playback ms). */
export const MOTION_LIFE_MAX_MS = 60000;
function validateLayerLife(life: any, durationMs: number, at: string, errors: string[]): void {
	if (!isObj(life) || Object.keys(life).some((k) => k !== "start" && k !== "end") || (life.start === undefined && life.end === undefined)) {
		errors.push(`${at}: usa { "start": ms, "end": ms } (al menos uno) para decidir cuándo existe la capa.`);
		return;
	}
	// `life` is on the playback clock the timeline shows (entrance, loop and exit), which can run past durationMs:
	// bounded by the absolute ceiling, not by the composition's own length.
	void durationMs;
	const max = MOTION_LIFE_MAX_MS;
	for (const key of ["start", "end"] as const) if (life[key] !== undefined && !isInt(life[key], 0, max)) errors.push(`${at}.${key}: usa un entero de 0 a ${max} ms del reloj de reproducción.`);
	if (isNum(life.start) && isNum(life.end) && life.end <= life.start) errors.push(`${at}.end: debe ser mayor que start.`);
}

export function validateMotionComposition(input: unknown, options: MotionValidateOptions = {}): MotionValidation {
	const errors: string[] = [];
	let raw: any;
	try { raw = typeof input === "string" ? JSON.parse(input) : input; } catch { return { errors: ["JSON inválido: revisa comas, comillas y llaves."], notes: [] }; }
	if (!isObj(raw)) return { errors: ["La composición debe ser un objeto { … }."], notes: [] };
	guardStructure(raw, "composición", 0, errors);
	if (errors.length) return { errors, notes: [] };
	const adapted = adaptLegacyMotionComposition(raw);
	raw = adapted.composition;
	const notes = [...adapted.notes];
	const v2 = raw.schemaVersion === 2;
	if (raw.schemaVersion !== 1 && raw.schemaVersion !== 2) errors.push("schemaVersion: usa 2 (o 1 para composiciones antiguas).");
	if (new TextEncoder().encode(JSON.stringify(raw)).length > MOTION_LIMITS.jsonBytes) errors.push(`composición: el JSON supera ${MOTION_LIMITS.jsonBytes / 1024} KiB. Quita capas, pistas o CSS que no uses.`);
	if (v2) unknownKeys(raw, V2_ROOT_KEYS, "composición", errors);
	else {
		const extra = Object.keys(raw).filter((k) => !V1_ROOT_KEYS.includes(k));
		if (extra.length) notes.push(`Composición v1: se ignoran claves que no usa el reproductor (${extra.join(", ")}).`);
	}
	if (typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 80) errors.push("name: escribe un nombre de 1 a 80 caracteres.");
	if (raw.description !== undefined && (typeof raw.description !== "string" || raw.description.length > 280)) errors.push("description: texto de hasta 280 caracteres.");
	if (raw.author !== undefined && (typeof raw.author !== "string" || raw.author.length > 80)) errors.push("author: texto de hasta 80 caracteres.");
	if (!Array.isArray(raw.compatibleTypes) || !raw.compatibleTypes.length || !raw.compatibleTypes.every((t: unknown) => (MOTION_TYPES as readonly unknown[]).includes(t))) errors.push(`compatibleTypes: usa una lista con al menos uno de: ${MOTION_TYPES.join(", ")}.`);
	if (options.context && (!Array.isArray(raw.compatibleTypes) || !raw.compatibleTypes.includes(options.context))) errors.push(`La composición no es compatible con ${options.context}. Añade "${options.context}" a compatibleTypes si debe reproducirse en esta pantalla.`);
	const declared: MotionRuntimeContext[] = Array.isArray(raw.compatibleTypes) ? [...new Set(raw.compatibleTypes.filter((t: unknown): t is MotionRuntimeContext => (MOTION_RUNTIME_CONTEXTS as readonly unknown[]).includes(t)))] as MotionRuntimeContext[] : [];
	// Playback context is strict; without one (import/save) "death" keeps its rules and variables must exist in a declared context.
	const variableContexts: MotionRuntimeContext[] = options.context ? [options.context] : declared;
	const nonDeath = options.context ? options.context !== "death" : declared.length > 0 && !declared.includes("death");
	if (!isNum(raw.durationMs, 0, MOTION_LIMITS.durationMs)) errors.push(`durationMs: usa un número entre 0 y ${MOTION_LIMITS.durationMs} (milisegundos).`);
	const durationMs = isNum(raw.durationMs) ? raw.durationMs : 0;
	if (raw.speed !== undefined && !isNum(raw.speed, 0.25, 2)) errors.push("speed: usa entre 0.25 y 2 (1 = normal).");
	const speed = isNum(raw.speed, 0.25, 2) ? raw.speed : 1;
	const intensity = isNum(raw.intensity, 0, 1.5) ? raw.intensity : 1;
	if (durationMs / speed > MOTION_LIMITS.durationMs) errors.push(`speed: a velocidad ${speed} la composición dura ${Math.round(durationMs / speed)} ms; el máximo real es ${MOTION_LIMITS.durationMs} ms. Acorta durationMs o sube la velocidad.`);
	if (raw.intensity !== undefined && !isNum(raw.intensity, 0, 1.5)) errors.push("intensity: usa entre 0 y 1.5 (1 = como se diseñó).");
	// The 3D scene is drawn under every 2D layer unless `above` says otherwise: a full-screen opaque 2D background hides it.
	if (Array.isArray(raw.layers) && raw.layers.some((l: any) => isObj(l) && l.spatial) && !(isObj(raw.spatialScene) && raw.spatialScene.above !== undefined)) {
		const cover = raw.layers.find((l: any) => isObj(l) && !l.spatial && !l.hidden && isNum(l.width) && isNum(l.height) && l.width >= 95 && l.height >= 95
			&& isObj(l.style) && (l.style.backgroundColor || l.style.gradient || l.style.background) && !(isNum(l.style.opacity) && l.style.opacity < 1));
		if (cover) notes.push(`La escena 3D queda detrás de la capa «${String(cover.id).slice(0, 40)}», que cubre toda la pantalla: usa spatialScene.above: "${String(cover.id).slice(0, 40)}" para dibujarla encima.`);
	}
	if (raw.spatialScene !== undefined) {
		const spatialScene = raw.spatialScene;
		if (!isObj(spatialScene)) errors.push("spatialScene: usa un objeto de cámara e iluminación.");
		else {
			unknownKeys(spatialScene, ["above", "camera", "lighting", "lightingRig"], "spatialScene", errors);
			if (spatialScene.above !== undefined) {
				const target = Array.isArray(raw.layers) ? raw.layers.find((l: any) => isObj(l) && l.id === spatialScene.above) : undefined;
				if (!target || target.spatial || target.precompId) errors.push("spatialScene.above: usa el id de una capa 2D de la composición; la escena 3D se dibuja justo encima de ella.");
			}
			if (spatialScene.lighting !== undefined && !["studio", "cool", "warm"].includes(spatialScene.lighting)) errors.push("spatialScene.lighting: usa studio, cool o warm.");
			if (spatialScene.lightingRig !== undefined) {
				const rig = spatialScene.lightingRig;
				if (!isObj(rig)) errors.push("spatialScene.lightingRig: usa valores acotados de luz ambiente, principal y relleno.");
				else {
					unknownKeys(rig, ["ambientIntensity", "keyIntensity", "fillIntensity", "keyPosition", "fillPosition", "ambientColor", "keyColor", "fillColor"], "spatialScene.lightingRig", errors);
					for (const [key, max] of [["ambientIntensity", 4], ["keyIntensity", 8], ["fillIntensity", 40]] as const) if (rig[key] !== undefined && !isNum(rig[key], 0, max)) errors.push("spatialScene.lightingRig." + key + ": valor fuera de rango.");
					for (const key of ["keyPosition", "fillPosition"] as const) if (rig[key] !== undefined && (!Array.isArray(rig[key]) || rig[key].length !== 3 || rig[key].some((n: unknown) => !isNum(n, -20, 20)))) errors.push("spatialScene.lightingRig." + key + ": usa tres números entre -20 y 20.");
					for (const key of ["ambientColor", "keyColor", "fillColor"] as const) if (rig[key] !== undefined && !isHex6OrRef(rig[key], raw)) errors.push("spatialScene.lightingRig." + key + ": usa #rrggbb.");
				}
			}
			if (spatialScene.camera !== undefined) {
				const camera = spatialScene.camera;
				if (!isObj(camera)) errors.push("spatialScene.camera: usa position, target y fov.");
				else {
					unknownKeys(camera, ["position", "target", "fov"], "spatialScene.camera", errors);
					for (const key of ["position", "target"] as const) if (!Array.isArray(camera[key]) || camera[key].length !== 3 || camera[key].some((n: unknown) => !isNum(n, -30, 30))) errors.push(`spatialScene.camera.${key}: usa tres números entre -30 y 30.`);
					if (!isNum(camera.fov, 20, 90)) errors.push("spatialScene.camera.fov: usa 20–90 grados.");
					if (Array.isArray(camera.position) && Array.isArray(camera.target) && camera.position.length === 3 && camera.target.length === 3 && camera.position.every((n: unknown) => isNum(n)) && camera.target.every((n: unknown) => isNum(n)) && Math.hypot(...camera.position.map((n: number, i: number) => n - camera.target[i])) < 0.1) errors.push("spatialScene.camera: posición y objetivo deben estar separados al menos 0.1 unidades.");
				}
			}
		}
	}

	// Params (simple level): colors, fonts and numbers published as --vm-<id>.
	const colorParams = new Set<string>();
	const paramIds = new Set<string>();
	if (raw.params !== undefined) {
		if (!isObj(raw.params) || Object.keys(raw.params).length > MOTION_LIMITS.params) errors.push(`params: usa un objeto con hasta ${MOTION_LIMITS.params} parámetros.`);
		else for (const [id, p] of Object.entries<any>(raw.params)) {
			const at = `params.${id}`;
			if (!SAFE_ID.test(id)) { errors.push(`${at}: el id usa minúsculas, números, - o _, empezando por una letra.`); continue; }
			if (Object.values(MOTION_CONTEXT_VARIABLES).some((s) => s.has(id))) errors.push(`${at}: "${id}" ya es una variable del juego; elige otro nombre.`);
			if (!isObj(p)) { errors.push(`${at}: usa { "type": "color", "label": "…", "value": … }.`); continue; }
			unknownKeys(p, ["type", "label", "value", "min", "max", "step"], at, errors);
			if (typeof p.label !== "string" || !p.label.trim() || p.label.length > 40) errors.push(`${at}.label: texto de 1 a 40 caracteres.`);
			if (p.type === "color") { if (typeof p.value !== "string" || !SAFE_COLOR.test(p.value)) errors.push(`${at}.value: usa un color #rrggbb, rgb() o rgba().`); else colorParams.add(id); }
			else if (p.type === "font") { if (!own(MOTION_FONTS, String(p.value))) errors.push(`${at}.value: usa una fuente de la lista: ${Object.keys(MOTION_FONTS).join(", ")}.`); }
			else if (p.type === "number") {
				if (!isNum(p.min, -10000, 10000) || !isNum(p.max, -10000, 10000) || p.min >= p.max) errors.push(`${at}: min y max son números con min < max.`);
				else if (!isNum(p.value, p.min, p.max)) errors.push(`${at}.value: usa un número entre ${p.min} y ${p.max}.`);
				if (p.step !== undefined && !isNum(p.step, 0.0001, 10000)) errors.push(`${at}.step: usa un número positivo.`);
			} else errors.push(`${at}.type: usa color, font o number.`);
			paramIds.add(id);
		}
	}

	// Labels.
	const labels: Record<string, number> = {};
	if (raw.labels !== undefined) {
		if (!isObj(raw.labels) || Object.keys(raw.labels).length > MOTION_LIMITS.labels) errors.push(`labels: usa un objeto con hasta ${MOTION_LIMITS.labels} etiquetas { "golpe": 400 }.`);
		else for (const [name, ms] of Object.entries(raw.labels)) {
			if (!LABEL_ID.test(name)) errors.push(`labels.${name}: usa minúsculas, números o _ (empezando por letra).`);
			else if (!isNum(ms, 0, durationMs)) errors.push(`labels.${name}: usa un tiempo entre 0 y durationMs (${durationMs}).`);
			else labels[name] = ms as number;
		}
	}

	// Creative Identity tokens (v2).
	const identityTokens = new Set<string>();
	if (raw.identity !== undefined) {
		const idObj = raw.identity;
		if (!isObj(idObj)) errors.push("identity: usa un objeto de identidad visual compartida.");
		else {
			unknownKeys(idObj, ["name", "primary", "secondary", "background", "warning", "success", "fontDisplay", "fontBody", "radius", "motionTempo", "motionIntensity"], "identity", errors);
			if (idObj.name !== undefined && (typeof idObj.name !== "string" || !idObj.name.trim() || idObj.name.length > 60)) errors.push("identity.name: texto de 1 a 60 caracteres.");
			for (const ck of ["primary", "secondary", "background", "warning", "success"] as const) {
				if (idObj[ck] !== undefined) {
					if (typeof idObj[ck] !== "string" || !SAFE_COLOR.test(idObj[ck])) errors.push(`identity.${ck}: usa un color válido (#rrggbb o rgba()).`);
					else identityTokens.add(ck);
				}
			}
			for (const fk of ["fontDisplay", "fontBody"] as const) {
				if (idObj[fk] !== undefined) {
					if (typeof idObj[fk] !== "string" || !own(MOTION_FONTS, idObj[fk])) errors.push(`identity.${fk}: usa una fuente autorizada (${Object.keys(MOTION_FONTS).join(", ")}).`);
					else identityTokens.add(fk === "fontDisplay" ? "font-display" : "font-body");
				}
			}
			if (idObj.radius !== undefined) {
				if (!isNum(idObj.radius, 0, 64)) errors.push("identity.radius: usa 0–64 px.");
				else identityTokens.add("radius");
			}
			if (idObj.motionTempo !== undefined && !["snappy", "mechanical", "cinematic", "calm"].includes(idObj.motionTempo)) errors.push("identity.motionTempo: usa snappy, mechanical, cinematic o calm.");
			if (idObj.motionIntensity !== undefined && !isNum(idObj.motionIntensity, 0, 1.5)) errors.push("identity.motionIntensity: usa 0–1.5.");
		}
	}

	// Precompositions / reusable component masters (v2).
	const precompDefs = new Map<string, MotionPrecomp>();
	if (raw.precomps !== undefined) {
		if (!isObj(raw.precomps) || Object.keys(raw.precomps).length > MOTION_LIMITS.precomps) errors.push(`precomps: hasta ${MOTION_LIMITS.precomps} precomposiciones.`);
		else for (const [pid, pc] of Object.entries(raw.precomps)) {
			const pat = `precomps.${pid}`;
			if (!SAFE_ID.test(pid)) { errors.push(`${pat}: id en minúsculas, números, - o _.`); continue; }
			if (!isObj(pc)) { errors.push(`${pat}: objeto { name, layers, ... }.`); continue; }
			unknownKeys(pc, ["name", "version", "params", "layers", "timeline"], pat, errors);
			if (typeof pc.name !== "string" || !pc.name.trim() || pc.name.length > 60) errors.push(`${pat}.name: texto de 1 a 60 caracteres.`);
			if (pc.version !== undefined && !isInt(pc.version, 1, 999)) errors.push(`${pat}.version: entero positivo.`);
			if (!Array.isArray(pc.layers) || pc.layers.length < 1 || pc.layers.length > MOTION_LIMITS.precompLayers) errors.push(`${pat}.layers: de 1 a ${MOTION_LIMITS.precompLayers} capas.`);
			if (pc.timeline !== undefined && (!Array.isArray(pc.timeline) || pc.timeline.length > 24)) errors.push(`${pat}.timeline: hasta 24 pistas.`);
			precompDefs.set(pid, pc as MotionPrecomp);
		}
	}

	// Background.
	if (raw.backgroundPreset !== undefined && !(MOTION_BACKGROUND_PRESETS as readonly unknown[]).includes(raw.backgroundPreset)) errors.push(`backgroundPreset: usa ${MOTION_BACKGROUND_PRESETS.join(", ")}.`);
	let cubeCount = 0;
	if (raw.backgroundScene !== undefined) {
		const s = raw.backgroundScene;
		if (!isObj(s) || !["orbital", "tunnel", "scatter"].includes(s.layout) || !Array.isArray(s.colors) || s.colors.length < 1 || s.colors.length > 6 || s.colors.some((c: unknown) => typeof c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(c)) || Object.entries(BACKGROUND_RANGES).some(([k, [min, max]]) => (s[k] === undefined && (k === "positionZ" || k === "formation")) ? false : !isNum(s[k], min, max)) || !Number.isInteger(s.count)) errors.push("backgroundScene: revisa layout (orbital, tunnel o scatter), colors (1 a 6 colores #rrggbb) y que cada valor esté en su rango.");
		else { cubeCount = s.count; if (v2) unknownKeys(s, ["layout", "colors", ...Object.keys(BACKGROUND_RANGES)], "backgroundScene", errors); }
		if (raw.backgroundPreset !== "bg_voxel_cubes") errors.push("backgroundScene: requiere \"backgroundPreset\": \"bg_voxel_cubes\".");
	}
	if (raw.backgroundTimeline !== undefined) {
		if (!raw.backgroundScene || !Array.isArray(raw.backgroundTimeline) || raw.backgroundTimeline.length > 16) errors.push("backgroundTimeline: hasta 16 pistas y requiere backgroundScene.");
		else {
			let bgAmbient = 0;
			raw.backgroundTimeline.forEach((t: any, i: number) => {
				const at = `backgroundTimeline[${i}]`;
				const range = isObj(t) && typeof t.property === "string" && own(BACKGROUND_RANGES, t.property) ? BACKGROUND_RANGES[t.property as MotionBackgroundProperty] : undefined;
				if (!isObj(t) || !range || t.property === "count") { errors.push(`${at}.property: usa una propiedad del fondo (no count): ${Object.keys(BACKGROUND_RANGES).filter((k) => k !== "count").join(", ")}.`); return; }
				if (v2) unknownKeys(t, V2_BG_TRACK_KEYS, at, errors);
				let phase: "enter" | "ambient" = "enter";
				if (t.phase !== undefined) {
					if (!v2) errors.push(`${at}.phase: requiere schemaVersion 2.`);
					else if (t.phase === "exit") errors.push(`${at}.phase: el fondo aún no tiene fase de salida: anima la salida en las capas.`);
					else if (t.phase === "enter" || t.phase === "ambient") phase = t.phase;
					else errors.push(`${at}.phase: usa enter o ambient.`);
				}
				if (phase === "ambient") bgAmbient++;
				if (t.alternate !== undefined) {
					if (!v2) errors.push(`${at}.alternate: requiere schemaVersion 2.`);
					else if (typeof t.alternate !== "boolean") errors.push(`${at}.alternate: usa true o false.`);
					else if (phase !== "ambient") errors.push(`${at}.alternate: solo se admite en pistas con phase "ambient".`);
				}
				let start: number | null = null;
				if (isObj(t.at)) {
					if (!v2) errors.push(`${at}.at: las etiquetas requieren schemaVersion 2.`);
					else if (!own(labels, t.at.label) || (t.at.offset !== undefined && !isNum(t.at.offset, -30000, 30000)) || Object.keys(t.at).some((k) => k !== "label" && k !== "offset")) errors.push(`${at}.at: usa { "label": "nombre", "offset": ms } con una etiqueta de labels.`);
					else start = labels[t.at.label]! + (t.at.offset ?? 0);
				} else if (isNum(t.at, 0)) start = t.at;
				else errors.push(`${at}.at: milisegundos (0 o más) o { "label": … }.`);
				if (start !== null && start < 0) errors.push(`${at}.at: la etiqueta con su offset queda antes de 0 ms.`);
				if (!isNum(t.duration, 0, MOTION_LIMITS.durationMs)) errors.push(`${at}.duration: milisegundos entre 0 y ${MOTION_LIMITS.durationMs}.`);
				else if (start !== null && start >= 0 && start + t.duration > durationMs) errors.push(`${at}: termina en ${Math.round(start + t.duration)} ms, después de durationMs (${durationMs}). Acorta la pista o alarga la composición.`);
				const hasFromTo = t.from !== undefined || t.to !== undefined;
				const hasValues = t.values !== undefined;
				if (!v2) {
					if (hasValues) errors.push(`${at}.values: requiere schemaVersion 2.`);
					if (!isNum(t.from, range[0], range[1]) || !isNum(t.to, range[0], range[1])) errors.push(`${at}: from y to entre ${range[0]} y ${range[1]}.`);
				} else if ((hasFromTo && hasValues) || (!hasFromTo && !hasValues)) {
					errors.push(`${at}: usa from y to, o values, no las dos.`);
				} else if (hasValues) {
					if (!Array.isArray(t.values) || t.values.length < 2 || t.values.length > MOTION_LIMITS.keyframes || !t.values.every((v: unknown) => isNum(v, range[0], range[1]))) {
						errors.push(`${at}.values: usa de 2 a ${MOTION_LIMITS.keyframes} números entre ${range[0]} y ${range[1]}.`);
					}
				} else if (!isNum(t.from, range[0], range[1]) || !isNum(t.to, range[0], range[1])) {
					errors.push(`${at}: from y to entre ${range[0]} y ${range[1]}.`);
				}
				if (t.ease !== undefined) errors.push(...(v2 ? easeErrors(t.ease, `${at}.ease`) : V1_EASES.has(t.ease) ? [] : [`${at}.ease: usa un nombre de curva como ${[...V1_EASES].slice(0, 6).join(", ")}.`]));
			});
			if (bgAmbient > 8) errors.push(`backgroundTimeline: ${bgAmbient} pistas en ambient; el máximo es 8.`);
		}
	}

	// Layers.
	const infos = new Map<string, LayerInfo>();
	const groups = new Map<string, string[]>();
	let spatialModels = 0;
	let totalShapes = 0, totalGeneratedShapeInstances = 0, totalSpatialInstances = 0, totalSegments = 0, staticBlur = 0, totalParticles = 0;
	if (!Array.isArray(raw.layers) || raw.layers.length > MOTION_LIMITS.layers) errors.push(`layers: usa una lista de hasta ${MOTION_LIMITS.layers} capas.`);
	(Array.isArray(raw.layers) ? raw.layers : []).forEach((layer: any, index: number) => {
		const okId = isObj(layer) && SAFE_ID.test(layer.id);
		const at = okId ? `layers.${layer.id}` : `layers[${index}]`;
		if (!isObj(layer)) { errors.push(`${at}: cada capa es un objeto { id, type, … }.`); return; }
		if (v2) unknownKeys(layer, V2_LAYER_KEYS, at, errors);
		if (!okId) errors.push(`layers[${index}].id: usa minúsculas, números, - o _, empezando por una letra.`);
		else if (layer.id === MOTION_CAMERA_TARGET && raw.spatialScene?.camera) errors.push(`${at}.id: ${MOTION_CAMERA_TARGET} queda reservado para la cámara creativa de esta composición.`);
		else if (layer.id === MOTION_LIGHTING_TARGET && layer.spatial) errors.push(`${at}.id: ${MOTION_LIGHTING_TARGET} queda reservado para la iluminación de esta composición.`);
		else if (infos.has(layer.id)) errors.push(`layers[${index}].id: "${layer.id}" está repetido; cada capa necesita un id distinto.`);
		if (!(MOTION_LAYER_TYPES as readonly unknown[]).includes(layer.type) || (!v2 && (layer.type === "vector" || layer.type === "spatial" || layer.type === "precomp"))) errors.push(`${at}.type: "${String(layer.type).slice(0, 40)}" no existe. Tipos: ${MOTION_LAYER_TYPES.filter((t) => v2 || (t !== "vector" && t !== "spatial" && t !== "precomp")).join(", ")}.`);
		if (nonDeath && (DEATH_ONLY_LAYER_TYPES.has(layer.type) || layer.action !== undefined)) errors.push(`${at}: La capa ${layer.id} solo funciona en pantallas de muerte. Quítala o añade "death" a compatibleTypes.`);
		if (layer.type === "effect_overlay" && typeof layer.content === "string" && layer.content.trim() && !MOTION_OVERLAY_KINDS.some((kind) => layer.content!.includes(kind))) notes.push(`${at}: la superposición "${layer.content.slice(0, 30)}" no existe; usa ${MOTION_OVERLAY_KINDS.join(", ")}.`);
		// Outside death screens only text layers draw their content (the renderer ignores it on panels and shapes).
		if (nonDeath && typeof layer.content === "string" && layer.content.trim() && !TEXT_LAYER_TYPES.has(layer.type) && !DEATH_ONLY_LAYER_TYPES.has(layer.type) && layer.type !== "image" && layer.type !== "effect_overlay") notes.push(`${at}: el texto de la capa ${layer.type} "${layer.id}" no se muestra fuera de las pantallas de muerte; usa una capa title, subtitle, text o badge.`);
		if (layer.content !== undefined && (typeof layer.content !== "string" || layer.content.length > MOTION_LIMITS.contentLength)) errors.push(`${at}.content: texto de hasta ${MOTION_LIMITS.contentLength} caracteres.`);
		if (layer.assetId !== undefined && (layer.type !== "image" || typeof layer.assetId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(layer.assetId))) errors.push(`${at}.assetId: usa el identificador de una imagen de la biblioteca.`);
		if (layer.alt !== undefined && (typeof layer.alt !== "string" || layer.alt.length > 500)) errors.push(`${at}.alt: texto alternativo de hasta 500 caracteres.`);
		if (layer.fit !== undefined && !["contain", "cover"].includes(layer.fit)) errors.push(`${at}.fit: usa contain o cover.`);
		if (layer.anchor !== undefined && !(MOTION_ANCHORS as readonly unknown[]).includes(layer.anchor)) errors.push(`${at}.anchor: usa ${MOTION_ANCHORS.join(", ")}.`);
		if (layer.keepAspect !== undefined && typeof layer.keepAspect !== "boolean") errors.push(`${at}.keepAspect: usa true o false.`);
		if (layer.particles !== undefined) totalParticles += validateParticleEmitter(layer, `${at}.particles`, errors, raw);
		if (layer.life !== undefined) validateLayerLife(layer.life, durationMs, `${at}.life`, errors);
		if (variableContexts.length && typeof layer.content === "string") {
			for (const m of layer.content.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
				const token = m[1]!;
				if (!variableContexts.some((ctx) => MOTION_CONTEXT_VARIABLES[ctx].has(token))) {
					const available = [...new Set(variableContexts.flatMap((ctx) => [...MOTION_CONTEXT_VARIABLES[ctx]]))].map((n) => `{${n}}`).join(", ");
					errors.push(`${at}.content: Variable {${token}} no disponible en ${variableContexts.join(", ")}. Disponibles: ${available || "ninguna"}.`);
				}
			}
		}
		for (const key of ["x", "y", "width", "height"]) if (layer[key] !== undefined && !isNum(layer[key], 0, 100)) errors.push(`${at}.${key}: usa un porcentaje entre 0 y 100 (x e y son el centro de la capa).`);
		if (layer.action !== undefined && !(MOTION_ACTIONS as readonly unknown[]).includes(layer.action)) errors.push(`${at}.action: usa ${MOTION_ACTIONS.join(", ")}.`);
		if (layer.style !== undefined) {
			if (!isObj(layer.style)) errors.push(`${at}.style: usa un objeto { "color": "#fff", … }.`);
			else for (const [key, value] of Object.entries(layer.style)) {
				if (!STYLE_KEYS.test(key) || (!v2 && /^(?:fontStyle|perspective|mixBlendMode|zIndex|transformOrigin)$/.test(key))) errors.push(`${at}.style.${key}: propiedad de estilo no admitida; usa el CSS de la composición para otras.`);
				else if (key === "transformOrigin" && (typeof value !== "string" || !TRANSFORM_ORIGIN_VALUE.test(value.trim()))) errors.push(`${at}.style.transformOrigin: usa palabras clave (left/center/right/top/bottom) o porcentajes (p. ej. "50% 50%").`);
				else if ((typeof value !== "string" && typeof value !== "number") || String(value).length > 200 || CSS_FORBIDDEN.test(String(value)) || (typeof value === "string" && /var\(--vm-/.test(value) && [...value.matchAll(/var\(--vm-([a-z][a-z0-9_-]*)\)/g)].some((m) => { const token = m[1]!; if (token.startsWith("id-")) return !identityTokens.has(token.slice(3)); return !paramIds.has(token); }))) errors.push(`${at}.style.${key}: usa un texto o número de hasta 200 caracteres, sin url(), escapes ni variables que no sean parámetros (var(--vm-…)) o tokens de identidad (var(--vm-id-…)).`);
				else if (key === "fontFamily" && typeof value === "string" && !own(MOTION_FONTS, value) && !/^var\(--vm-[a-z][a-z0-9_-]*\)$/.test(value) && v2) errors.push(`${at}.style.fontFamily: usa una fuente de la lista (${Object.keys(MOTION_FONTS).join(", ")}) o un parámetro de tipo font.`);
				else if (key === "filter" && !cssBlurOk(String(value))) errors.push(`${at}.style.filter: blur() hasta ${MOTION_LIMITS.blurPx}px.`);
				else if ((key === "boxShadow" || key === "textShadow" || key === "filter") && !shadowOk(key === "filter" ? "filter" : "box-shadow", String(value))) errors.push(`${at}.style.${key}: sombras de hasta 200px y como mucho 4.`);
				if (key === "filter" && /blur\(\s*(?!0(?:px)?\s*\))/i.test(String(value))) staticBlur++;
				if (key === "zIndex" && !isInt(value, 0, 100)) errors.push(`${at}.style.zIndex: usa un entero de 0 a 100.`);
				else if (typeof value === "number" && !isNum(value, STYLE_RANGES[key]?.[0] ?? -4000, STYLE_RANGES[key]?.[1] ?? 4000)) errors.push(`${at}.style.${key}: usa un valor entre ${STYLE_RANGES[key]?.[0] ?? -4000} y ${STYLE_RANGES[key]?.[1] ?? 4000}.`);
				else if (typeof value === "string" && !cssMagnitudeOk(value)) errors.push(`${at}.style.${key}: valores desmesurados (más de 4000px, 1000%, 200cqw…).`);
			}
		}
		const info: LayerInfo = { layer: layer as MotionLayer, shapes: new Map(), segments: 0 };
		if (layer.spatial !== undefined) {
			const sp = layer.spatial;
			if (layer.type !== "vector" && layer.type !== "spatial") errors.push(`${at}.spatial: solo se permite en una capa vectorial o espacial.`);
			if (!isObj(sp)) errors.push(`${at}.spatial: usa una configuración espacial declarativa y acotada.`);
			else {
				unknownKeys(sp, ["primitive", "dimensions", "position", "rotation", "scale", "instances", "material", "lighting", "materialOptions", "pivot", "parent", "model", "extrude"], `${at}.spatial`, errors);
				if (sp.extrude !== undefined) {
					if (!isObj(sp.extrude)) errors.push(`${at}.spatial.extrude: define vectorLayerId, depth y, opcionalmente, bevel y size.`);
					else {
						unknownKeys(sp.extrude, ["vectorLayerId", "depth", "bevel", "size"], `${at}.spatial.extrude`, errors);
						if (typeof sp.extrude.vectorLayerId !== "string" || !SAFE_ID.test(sp.extrude.vectorLayerId)) errors.push(`${at}.spatial.extrude.vectorLayerId: usa el id de una capa vectorial de esta composición.`);
						if (!isNum(sp.extrude.depth, 0.02, 4)) errors.push(`${at}.spatial.extrude.depth: usa 0.02–4 unidades.`);
						if (sp.extrude.bevel !== undefined && !isNum(sp.extrude.bevel, 0, 0.3)) errors.push(`${at}.spatial.extrude.bevel: usa 0–0.3 unidades.`);
						if (sp.extrude.size !== undefined && !isNum(sp.extrude.size, 0.5, 20)) errors.push(`${at}.spatial.extrude.size: usa 0.5–20 unidades.`);
					}
					if (sp.model !== undefined) errors.push(`${at}.spatial.extrude: no se puede combinar con model.`);
				}
				if (sp.model !== undefined) {
					spatialModels++;
					if (!isObj(sp.model)) errors.push(`${at}.spatial.model: usa { "assetId": "…" } con un modelo GLB de tus recursos.`);
					else {
						unknownKeys(sp.model, ["assetId", "height", "animation"], `${at}.spatial.model`, errors);
						if (typeof sp.model.assetId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(sp.model.assetId)) errors.push(`${at}.spatial.model.assetId: usa el id de un recurso de modelo.`);
						if (sp.model.height !== undefined && !isNum(sp.model.height, 0.1, 10)) errors.push(`${at}.spatial.model.height: usa 0.1–10 unidades.`);
						if (sp.model.animation !== undefined && (typeof sp.model.animation !== "string" || !sp.model.animation.trim() || sp.model.animation.length > 64)) errors.push(`${at}.spatial.model.animation: escribe el nombre de una animación del modelo (hasta 64 caracteres).`);
					}
					if (isObj(sp.instances) && sp.instances.count !== 1) errors.push(`${at}.spatial.model: un modelo se dibuja una sola vez; usa instances.count 1 (duplica la capa para más copias).`);
				}
				if (!["box", "sphere", "torus", "cylinder", "cone", "icosahedron", "octahedron", "dodecahedron", "capsule", "plane", "ring", "torusKnot"].includes(sp.primitive)) errors.push(`${at}.spatial.primitive: usa box, sphere, torus, cylinder, cone, icosahedron, octahedron, dodecahedron, capsule, plane, ring o torusKnot.`);
				for (const key of ["dimensions", "position", "rotation", "scale"] as const) {
					const vector = sp[key];
					const range: [number, number] = key === "dimensions" ? [0.05, 5] : key === "position" ? [-20, 20] : key === "rotation" ? [-720, 720] : [0.01, 8];
					if (!Array.isArray(vector) || vector.length !== 3 || vector.some((n: unknown) => !isNum(n, range[0], range[1]))) errors.push(`${at}.spatial.${key}: usa 3 números finitos entre ${range[0]} y ${range[1]}.`);
				}
				if (sp.pivot !== undefined && (!Array.isArray(sp.pivot) || sp.pivot.length !== 3 || sp.pivot.some((n: unknown) => !isNum(n, -20, 20)))) errors.push(`${at}.spatial.pivot: usa tres números entre -20 y 20 unidades locales.`);
				if (sp.parent !== undefined && (typeof sp.parent !== "string" || !SAFE_ID.test(sp.parent) || sp.parent === layer.id)) errors.push(`${at}.spatial.parent: usa el id de otra capa espacial; no puede apuntar a sí misma.`);
				if (!isObj(sp.instances)) errors.push(`${at}.spatial.instances: define count, radius, distribution, staggerMs y seed.`);
				else {
					unknownKeys(sp.instances, ["count", "radius", "distribution", "staggerMs", "seed", "columns", "spacing", "variation", "palette", "path"], `${at}.spatial.instances`, errors);
					if (!isInt(sp.instances.count, 1, MOTION_LIMITS.spatialInstancesPerLayer)) errors.push(`${at}.spatial.instances.count: usa 1–${MOTION_LIMITS.spatialInstancesPerLayer}.`);
					else totalSpatialInstances += sp.instances.count;
					if (!isNum(sp.instances.radius, 0, 20)) errors.push(`${at}.spatial.instances.radius: usa 0–20 unidades.`);
					if (!["ring", "helix", "line", "grid", "spiral", "sphere", "scatter", "path"].includes(sp.instances.distribution)) errors.push(`${at}.spatial.instances.distribution: distribución no válida.`);
					if (sp.instances.distribution === "path" && sp.instances.path === undefined) errors.push(`${at}.spatial.instances.path: añade entre 2 y 16 puntos para distribuir sobre la trayectoria.`);
					if (sp.instances.path !== undefined && (!Array.isArray(sp.instances.path) || sp.instances.path.length < 2 || sp.instances.path.length > 16 || sp.instances.path.some((p: unknown) => !Array.isArray(p) || p.length !== 3 || p.some((n: unknown) => !isNum(n, -50, 50))))) errors.push(`${at}.spatial.instances.path: usa entre 2 y 16 puntos [x, y, z], con coordenadas entre -50 y 50.`);
					if (sp.instances.palette !== undefined) {
						const p = sp.instances.palette;
						if (!isObj(p)) errors.push(`${at}.spatial.instances.palette: define colors y mode.`);
						else { unknownKeys(p, ["colors", "mode"], `${at}.spatial.instances.palette`, errors);
							if (!Array.isArray(p.colors) || p.colors.length < 2 || p.colors.length > 6 || p.colors.some((c: unknown) => typeof c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(c))) errors.push(`${at}.spatial.instances.palette.colors: usa entre 2 y 6 colores #rrggbb.`);
							if (!["cycle", "gradient", "random"].includes(p.mode)) errors.push(`${at}.spatial.instances.palette.mode: usa cycle, gradient o random.`);
						}
					}
					if (sp.instances.columns !== undefined && !isInt(sp.instances.columns, 1, 32)) errors.push(`${at}.spatial.instances.columns: usa 1–32.`);
					if (sp.instances.spacing !== undefined && !isNum(sp.instances.spacing, 0.05, 20)) errors.push(`${at}.spatial.instances.spacing: usa 0.05–20 unidades.`);
					if (sp.instances.variation !== undefined) {
						if (!isObj(sp.instances.variation)) errors.push(`${at}.spatial.instances.variation: usa un objeto de variación.`);
						else {
							unknownKeys(sp.instances.variation, ["scale", "rotation", "offset"], `${at}.spatial.instances.variation`, errors);
							if (sp.instances.variation.scale !== undefined && !isNum(sp.instances.variation.scale, 0, 1)) errors.push(`${at}.spatial.instances.variation.scale: usa 0–1.`);
							if (sp.instances.variation.rotation !== undefined && !isNum(sp.instances.variation.rotation, 0, 180)) errors.push(`${at}.spatial.instances.variation.rotation: usa 0–180 grados.`);
							if (sp.instances.variation.offset !== undefined && !isNum(sp.instances.variation.offset, 0, 5)) errors.push(`${at}.spatial.instances.variation.offset: usa 0–5 unidades.`);
						}
					}
					if (!isInt(sp.instances.staggerMs, 0, 200)) errors.push(`${at}.spatial.instances.staggerMs: usa 0–200 ms.`);
					if (!isInt(sp.instances.seed, 0, 2 ** 31 - 1)) errors.push(`${at}.spatial.instances.seed: usa una semilla entera reproducible.`);
				}
				if (!["titanium", "ceramic", "cyan", "amber"].includes(sp.material)) errors.push(`${at}.spatial.material: elige un material autorizado de la lista.`);
				if (sp.materialOptions !== undefined) {
					if (!isObj(sp.materialOptions)) errors.push(`${at}.spatial.materialOptions: usa un objeto de apariencia.`);
					else {
						unknownKeys(sp.materialOptions, ["color", "metalness", "roughness", "emissive", "emissiveIntensity", "opacity"], `${at}.spatial.materialOptions`, errors);
						for (const key of ["color", "emissive"] as const) if (sp.materialOptions[key] !== undefined && !isHex6OrRef(sp.materialOptions[key], raw)) errors.push(`${at}.spatial.materialOptions.${key}: usa #rrggbb o var(--vm-parámetro) de un color #rrggbb.`);
						for (const key of ["metalness", "roughness", "opacity"] as const) if (sp.materialOptions[key] !== undefined && !isNum(sp.materialOptions[key], 0, 1)) errors.push(`${at}.spatial.materialOptions.${key}: usa 0–1.`);
						if (sp.materialOptions.emissiveIntensity !== undefined && !isNum(sp.materialOptions.emissiveIntensity, 0, 3)) errors.push(`${at}.spatial.materialOptions.emissiveIntensity: usa 0–3.`);
					}
				}
				if (!["studio", "cool", "warm"].includes(sp.lighting)) errors.push(`${at}.spatial.lighting: elige una iluminación autorizada de la lista.`);
			}
		}
		if (layer.group !== undefined) {
			if (typeof layer.group !== "string" || !SAFE_ID.test(layer.group)) errors.push(`${at}.group: usa un nombre en minúsculas.`);
			else if (okId) groups.set(layer.group, [...(groups.get(layer.group) ?? []), layer.id]);
		}
		if (layer.folder !== undefined && (typeof layer.folder !== "string" || !layer.folder.trim() || layer.folder.length > 40)) errors.push(`${at}.folder: nombre de carpeta de 1 a 40 caracteres.`);
		if (layer.colorTag !== undefined && !(MOTION_LAYER_COLOR_TAGS as readonly unknown[]).includes(layer.colorTag)) errors.push(`${at}.colorTag: usa ${MOTION_LAYER_COLOR_TAGS.join(", ")}.`);
		if (layer.locked !== undefined && typeof layer.locked !== "boolean") errors.push(`${at}.locked: usa true o false.`);
		if (layer.hidden !== undefined && typeof layer.hidden !== "boolean") errors.push(`${at}.hidden: usa true o false.`);
		if (layer.trackMatte !== undefined) {
			const tm = layer.trackMatte;
			if (!isObj(tm)) errors.push(`${at}.trackMatte: usa { sourceLayerId, mode }.`);
			else {
				unknownKeys(tm, ["sourceLayerId", "mode"], `${at}.trackMatte`, errors);
				if (typeof tm.sourceLayerId !== "string" || !SAFE_ID.test(tm.sourceLayerId) || tm.sourceLayerId === layer.id) errors.push(`${at}.trackMatte.sourceLayerId: referencia a otra capa distinta de la misma composición.`);
				if (!["alpha", "alphaInverted"].includes(tm.mode)) errors.push(`${at}.trackMatte.mode: usa alpha o alphaInverted.`);
			}
		}
		if (layer.type === "precomp") {
			if (typeof layer.precompId !== "string" || !precompDefs.has(layer.precompId)) errors.push(`${at}.precompId: debe apuntar a una precomposición declarada en precomps.`);
		} else if (layer.precompId !== undefined || layer.paramOverrides !== undefined) {
			errors.push(`${at}: precompId y paramOverrides solo aplican a capas con type "precomp".`);
		}
		if (layer.paramOverrides !== undefined) {
			if (!isObj(layer.paramOverrides) || Object.keys(layer.paramOverrides).length > MOTION_LIMITS.params) errors.push(`${at}.paramOverrides: hasta ${MOTION_LIMITS.params} sobrescrituras.`);
			else for (const [ok, ov] of Object.entries(layer.paramOverrides)) {
				if (!SAFE_ID.test(ok)) errors.push(`${at}.paramOverrides.${ok}: nombre de parámetro inválido.`);
				else if ((typeof ov !== "string" && typeof ov !== "number") || (typeof ov === "string" && (ov.length > 200 || CSS_FORBIDDEN.test(ov))) || (typeof ov === "number" && !Number.isFinite(ov))) errors.push(`${at}.paramOverrides.${ok}: valor de sobrescritura inválido.`);
			}
		}
		if (layer.mask !== undefined) {
			const m = layer.mask;
			if (!isObj(m)) errors.push(`${at}.mask: usa un objeto de máscara declarativa.`);
			else {
				unknownKeys(m, ["shape", "invert", "offsetX", "offsetY", "expand", "radius", "radiusY", "points"], `${at}.mask`, errors);
				if (!["rect", "circle", "ellipse", "polygon"].includes(m.shape)) errors.push(`${at}.mask.shape: usa rect, circle, ellipse o polygon.`);
				if (m.invert !== undefined && typeof m.invert !== "boolean") errors.push(`${at}.mask.invert: usa true o false.`);
				if (m.offsetX !== undefined && !isNum(m.offsetX, -100, 100)) errors.push(`${at}.mask.offsetX: usa -100 a 100 (%).`);
				if (m.offsetY !== undefined && !isNum(m.offsetY, -100, 100)) errors.push(`${at}.mask.offsetY: usa -100 a 100 (%).`);
				if (m.expand !== undefined && !isNum(m.expand, -50, 50)) errors.push(`${at}.mask.expand: usa -50 a 50 (%).`);
				if (m.radius !== undefined && !isNum(m.radius, 0, 100)) errors.push(`${at}.mask.radius: usa 0 a 100 (%).`);
				if (m.radiusY !== undefined && !isNum(m.radiusY, 0, 100)) errors.push(`${at}.mask.radiusY: usa 0 a 100 (%).`);
				if (m.shape === "polygon") {
					if (!Array.isArray(m.points) || m.points.length < 3 || m.points.length > 16 || m.points.some((p: unknown) => !Array.isArray(p) || p.length !== 2 || !isNum(p[0], -50, 150) || !isNum(p[1], -50, 150))) {
						errors.push(`${at}.mask.points: usa de 3 a 16 puntos [x, y] en porcentaje (-50 a 150).`);
					}
				}
			}
		}
		if (layer.editable !== undefined && (!isObj(layer.editable) || typeof layer.editable.label !== "string" || !layer.editable.label.trim() || layer.editable.label.length > 40 || Object.keys(layer.editable).some((k) => k !== "label") || !(TEXT_LAYER_TYPES.has(layer.type) || layer.type === "image"))) errors.push(`${at}.editable: usa { "label": "Titular" } en capas de texto o imagen.`);
		if (layer.split !== undefined) {
			const s = layer.split;
			if (!SPLIT_LAYER_TYPES.has(layer.type)) errors.push(`${at}.split: solo en capas de texto (${[...SPLIT_LAYER_TYPES].join(", ")}).`);
			else if (!isObj(s) || !["chars", "words", "lines"].includes(s.by) || (s.mask !== undefined && typeof s.mask !== "boolean") || (s.clone !== undefined && s.clone !== false && !["top", "bottom", "left", "right"].includes(s.clone)) || Object.keys(s).some((k) => !["by", "mask", "clone"].includes(k))) errors.push(`${at}.split: usa { "by": "chars" | "words" | "lines", "mask": true|false, "clone": false|"top"|"bottom"|"left"|"right" }.`);
			else {
				const volatile = [...String(layer.content ?? "").matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]!).filter((v) => VOLATILE_VARIABLES.has(v));
				// Live values update their letters or words in place (MotionTextSplit.updateInPlace); lines and clones would re-split on every change.
				if (volatile.length && (s.by === "lines" || s.clone)) errors.push(`${at}.split: {${volatile[0]}} cambia varias veces por segundo; divídela por chars o words sin clone, o ponla en otra capa.`);
				if (s.by === "lines" && s.clone) errors.push(`${at}.split.clone: no se admite con by "lines" (cada línea duplicaría todo el texto). Usa chars o words.`);
				if (s.by === "lines" && estimatedLength(String(layer.content ?? "")) > MOTION_LIMITS.segmentsPerLayer) errors.push(`${at}.split: para dividir por líneas el texto debe tener como mucho ${MOTION_LIMITS.segmentsPerLayer} caracteres (con variables a ${MOTION_LIMITS.variableLength}).`);
				info.split = s.by;
				info.segments = segmentCount(info, s.by);
				if (info.segments > MOTION_LIMITS.segmentsPerLayer) errors.push(`${at}.split: unos ${info.segments} segmentos (con variables a ${MOTION_LIMITS.variableLength} caracteres); el máximo por capa es ${MOTION_LIMITS.segmentsPerLayer}. Acorta el texto o divide por palabras.`);
				totalSegments += info.segments;
			}
		}
		if (layer.type === "spatial" && layer.spatial === undefined) errors.push(`${at}.spatial: una capa espacial necesita geometría declarativa.`);
		if (layer.type === "vector") {
			if (layer.geometry !== undefined) {
				const g = layer.geometry;
				if (!isObj(g) || g.kind !== "radial") errors.push(`${at}.geometry: usa { kind: "radial", … }.`);
				else {
					unknownKeys(g, ["kind", "count", "radius", "startAngle", "angleSpan", "orientation", "scaleStart", "scaleEnd", "rotationStart", "rotationEnd", "phase"], `${at}.geometry`, errors);
					if (!isInt(g.count, 2, 64)) errors.push(`${at}.geometry.count: usa 2–64 instancias.`);
					if (!isNum(g.radius, 0, 5000)) errors.push(`${at}.geometry.radius: usa 0–5000 unidades del viewBox.`);
					if (g.startAngle !== undefined && !isNum(g.startAngle, -360, 360)) errors.push(`${at}.geometry.startAngle: usa −360–360 grados.`);
					if (g.angleSpan !== undefined && !isNum(g.angleSpan, 0.1, 360)) errors.push(`${at}.geometry.angleSpan: usa 0.1–360 grados.`);
					if (g.orientation !== undefined && !["fixed", "radial", "tangent"].includes(g.orientation)) errors.push(`${at}.geometry.orientation: usa fixed, radial o tangent.`);
					for (const key of ["scaleStart", "scaleEnd"]) if (g[key] !== undefined && !isNum(g[key], 0.01, 5)) errors.push(`${at}.geometry.${key}: usa 0.01–5.`);
					for (const key of ["rotationStart", "rotationEnd"]) if (g[key] !== undefined && !isNum(g[key], -720, 720)) errors.push(`${at}.geometry.${key}: usa −720–720 grados.`);
					if (g.phase !== undefined && !isNum(g.phase, 0, 360)) errors.push(`${at}.geometry.phase: usa 0–360 grados.`);
				}
			} else if (layer.type !== "vector") errors.push(`${at}.geometry: solo se permite en vector.`);
			const vb = layer.viewBox;
			if (vb !== undefined && !(Array.isArray(vb) && vb.length === 4 && vb.every((n: unknown) => isNum(n, -10000, 10000)) && vb[2]! > 0 && vb[3]! > 0 && vb[2]! <= 10000 && vb[3]! <= 10000)) errors.push(`${at}.viewBox: usa [x, y, ancho, alto] con ancho y alto positivos.`);
			const paints = new Set<string>();
			for (const [kind, list, max] of [["gradients", layer.gradients, MOTION_LIMITS.gradientsPerLayer], ["patterns", layer.patterns, MOTION_LIMITS.patternsPerLayer]] as const) {
				if (list === undefined) continue;
				if (!Array.isArray(list) || list.length > max) { errors.push(`${at}.${kind}: hasta ${max}.`); continue; }
				list.forEach((g: any, gi: number) => {
					const gat = `${at}.${kind}[${gi}]`;
					if (!isObj(g) || !SAFE_ID.test(g.id) || paints.has(g.id)) { errors.push(`${gat}.id: id único en minúsculas.`); return; }
					paints.add(g.id);
					if (kind === "gradients") {
						unknownKeys(g, ["id", "kind", "angle", "cx", "cy", "r", "stops"], gat, errors);
						if (!["linear", "radial"].includes(g.kind)) errors.push(`${gat}.kind: usa linear o radial.`);
						if (g.angle !== undefined && !isNum(g.angle, 0, 360)) errors.push(`${gat}.angle: 0–360.`);
						for (const k of ["cx", "cy", "r"]) if (g[k] !== undefined && !isNum(g[k], 0, 1)) errors.push(`${gat}.${k}: 0–1.`);
						if (!Array.isArray(g.stops) || g.stops.length < 2 || g.stops.length > MOTION_LIMITS.gradientStops || g.stops.some((s: any) => !Array.isArray(s) || s.length !== 2 || !colorOk(s[0], colorParams) || !isNum(s[1], 0, 1))) errors.push(`${gat}.stops: de 2 a ${MOTION_LIMITS.gradientStops} paradas [color, 0–1].`);
					} else {
						unknownKeys(g, ["id", "kind", "size", "thickness", "color", "angle"], gat, errors);
						if (!["dots", "lines", "grid"].includes(g.kind)) errors.push(`${gat}.kind: usa dots, lines o grid.`);
						if (!isNum(g.size, 2, 100)) errors.push(`${gat}.size: 2–100.`);
						if (g.thickness !== undefined && !isNum(g.thickness, 0.5, 20)) errors.push(`${gat}.thickness: 0.5–20.`);
						if (g.angle !== undefined && !isNum(g.angle, 0, 180)) errors.push(`${gat}.angle: 0–180.`);
						if (!colorOk(g.color, colorParams)) errors.push(`${gat}.color: usa un color.`);
					}
				});
			}
			const paintOk = (v: unknown) => v === "none" || colorOk(v, colorParams) || (typeof v === "string" && /^url\(#([a-z][a-z0-9_-]{0,63})\)$/.test(v) && paints.has(/^url\(#(.+)\)$/.exec(v)![1]!));
			if (!Array.isArray(layer.shapes) || !layer.shapes.length || layer.shapes.length > MOTION_LIMITS.shapesPerLayer) errors.push(`${at}.shapes: usa una lista de 1 a ${MOTION_LIMITS.shapesPerLayer} figuras.`);
			else layer.shapes.forEach((shape: any, si: number) => {
				const sat = isObj(shape) && SAFE_ID.test(shape.id) ? `${at}.shapes.${shape.id}` : `${at}.shapes[${si}]`;
				if (!isObj(shape) || !SAFE_ID.test(shape.id) || info.shapes.has(shape.id)) { errors.push(`${sat}.id: id único en minúsculas.`); return; }
				const keys = SHAPE_KEYS[shape.kind];
				if (!keys) { errors.push(`${sat}.kind: usa ${Object.keys(SHAPE_KEYS).join(", ")}.`); return; }
				unknownKeys(shape, [...SHAPE_COMMON, ...keys], sat, errors);
				for (const k of keys) {
					if (k === "points") {
						if (!Array.isArray(shape.points) || shape.points.length < 2 || shape.points.length > MOTION_LIMITS.polygonPoints || shape.points.some((p: any) => !Array.isArray(p) || p.length !== 2 || !isNum(p[0], -10000, 10000) || !isNum(p[1], -10000, 10000))) errors.push(`${sat}.points: de 2 a ${MOTION_LIMITS.polygonPoints} puntos [x, y].`);
					} else if (k === "d") {
						const parsed = parseMotionPath(shape.d);
						if (parsed.ok === false) errors.push(`${sat}.d: ${parsed.reason}.`);
					} else if (shape[k] !== undefined || !["rx", "ry"].includes(k) || shape.kind === "ellipse") {
						if (!isNum(shape[k], -10000, 10000) || (["r", "rx", "ry", "width", "height"].includes(k) && shape[k] < 0)) errors.push(`${sat}.${k}: usa un número${["r", "rx", "ry", "width", "height"].includes(k) ? " positivo" : ""}.`);
					}
				}
				for (const k of ["fill", "stroke"]) if (shape[k] !== undefined && !paintOk(shape[k])) errors.push(`${sat}.${k}: usa un color, none, var(--vm-parámetro) o url(#gradiente de esta capa).`);
				if (shape.strokeWidth !== undefined && !isNum(shape.strokeWidth, 0, 50)) errors.push(`${sat}.strokeWidth: 0–50.`);
				if (shape.opacity !== undefined && !isNum(shape.opacity, 0, 1)) errors.push(`${sat}.opacity: 0–1.`);
				if (shape.strokeLinecap !== undefined && !["butt", "round", "square"].includes(shape.strokeLinecap)) errors.push(`${sat}.strokeLinecap: butt, round o square.`);
				if (shape.strokeLinejoin !== undefined && !["miter", "round", "bevel"].includes(shape.strokeLinejoin)) errors.push(`${sat}.strokeLinejoin: miter, round o bevel.`);
				if (shape.dash !== undefined && (!Array.isArray(shape.dash) || shape.dash.length > 8 || shape.dash.some((n: unknown) => !isNum(n, 0, 10000)))) errors.push(`${sat}.dash: hasta 8 números positivos.`);
				info.shapes.set(shape.id, shape as MotionShape);
			});
			totalShapes += info.shapes.size;
			if (layer.geometry && isObj(layer.geometry) && Number.isInteger(layer.geometry.count)) {
				totalGeneratedShapeInstances += info.shapes.size * layer.geometry.count;
				if (info.shapes.size === 0) errors.push(`${at}.geometry: añade al menos una figura base antes de generar instancias.`);
			}
		} else if (layer.shapes !== undefined || layer.viewBox !== undefined || layer.gradients !== undefined || layer.patterns !== undefined || layer.geometry !== undefined || (layer.spatial !== undefined && layer.type !== "spatial")) errors.push(`${at}: shapes, viewBox, gradients, patterns y geometry solo en capas vectoriales; spatial solo en vector o espacial.`);
		if (okId && !infos.has(layer.id)) infos.set(layer.id, info);
	});
	const spatialLayers = new Map<string, MotionLayer>();
	for (const layer of Array.isArray(raw.layers) ? raw.layers as MotionLayer[] : []) if (layer.spatial) spatialLayers.set(layer.id, layer);
	const layersById = new Map((Array.isArray(raw.layers) ? raw.layers as MotionLayer[] : []).map(layer => [layer.id, layer]));
	for (const layer of spatialLayers.values()) {
		const extrude = layer.spatial!.extrude;
		if (extrude && typeof extrude.vectorLayerId === "string") {
			const source = layersById.get(extrude.vectorLayerId);
			if (!source) errors.push(`layers.${layer.id}.spatial.extrude.vectorLayerId: "${extrude.vectorLayerId}" no existe en esta composición.`);
			else if (source.id === layer.id) errors.push(`layers.${layer.id}.spatial.extrude.vectorLayerId: no puede apuntar a su propia capa.`);
			else if (source.type !== "vector") errors.push(`layers.${layer.id}.spatial.extrude.vectorLayerId: "${extrude.vectorLayerId}" debe identificar una capa vectorial.`);
		}
		const parent = layer.spatial!.parent;
		if (parent && !spatialLayers.has(parent)) errors.push(`layers.${layer.id}.spatial.parent: "${parent}" no identifica una capa espacial de esta composición.`);
		const seen = new Set<string>([layer.id]);
		let cursor = parent;
		let depth = 0;
		while (cursor && spatialLayers.has(cursor)) {
			if (seen.has(cursor)) { errors.push(`layers.${layer.id}.spatial.parent: referencia circular en la jerarquía espacial.`); break; }
			seen.add(cursor);
			depth++;
			if (depth > MOTION_SPATIAL_MAX_DEPTH) { errors.push(`layers.${layer.id}.spatial.parent: la jerarquía supera ${MOTION_SPATIAL_MAX_DEPTH} niveles.`); break; }
			cursor = spatialLayers.get(cursor)!.spatial!.parent;
		}
	}
	for (const g of groups.keys()) if (infos.has(g)) errors.push(`layers: el grupo "${g}" tiene el mismo nombre que una capa; usa nombres distintos.`);

	// Track Matte references & cycle detection (DOM/SVG only; spatial WebGL cannot cross-matte).
	for (const info of infos.values()) {
		const tm = info.layer.trackMatte;
		if (!tm) continue;
		const source = infos.get(tm.sourceLayerId);
		if (!source) {
			errors.push(`layers.${info.layer.id}.trackMatte.sourceLayerId: "${tm.sourceLayerId}" no existe en esta composición.`);
			continue;
		}
		if (source.layer.type === "spatial" || info.layer.type === "spatial") {
			errors.push(`layers.${info.layer.id}.trackMatte: Track Matte solo es compatible entre capas DOM/SVG, no con capas espaciales WebGL.`);
		}
		const seen = new Set<string>([info.layer.id]);
		let cursor: string | undefined = tm.sourceLayerId;
		while (cursor && infos.has(cursor)) {
			if (seen.has(cursor)) { errors.push(`layers.${info.layer.id}.trackMatte: referencia circular detectada.`); break; }
			seen.add(cursor);
			cursor = infos.get(cursor)!.layer.trackMatte?.sourceLayerId;
		}
	}

	// Precomp cycle, depth, and accumulated expanded-layer budget checks.
	if (precompDefs.size > 0) {
		const countExpandedPrecomp = (pid: string, stack: Set<string>, depth: number): number => {
			if (stack.has(pid)) {
				errors.push(`precomps.${pid}: referencia circular detectada entre precomposiciones.`);
				return 0;
			}
			if (depth > MOTION_LIMITS.precompMaxDepth) {
				errors.push(`precomps.${pid}: profundidad de anidamiento excede el máximo (${MOTION_LIMITS.precompMaxDepth}).`);
				return 0;
			}
			const def = precompDefs.get(pid);
			if (!def) return 0;
			stack.add(pid);
			let count = 0;
			for (const child of def.layers || []) {
				count += 1;
				if (child.type === "precomp" && child.precompId) {
					if (!precompDefs.has(child.precompId)) {
						errors.push(`precomps.${pid}.layers.${child.id}: precompId "${child.precompId}" no existe.`);
					} else {
						count += countExpandedPrecomp(child.precompId, stack, depth + 1);
					}
				}
			}
			stack.delete(pid);
			return count;
		};
		let expandedLayers = infos.size;
		for (const info of infos.values()) {
			if (info.layer.type === "precomp" && info.layer.precompId && precompDefs.has(info.layer.precompId)) {
				expandedLayers += countExpandedPrecomp(info.layer.precompId, new Set(), 1);
			}
		}
		if (expandedLayers > MOTION_LIMITS.expandedLayers) {
			errors.push(`precomps: ${expandedLayers} capas expandidas en total; el máximo acumulado es ${MOTION_LIMITS.expandedLayers}.`);
		}
	}

	// Declarative authorized data bindings (v2, presentation-only).
	if (raw.bindings !== undefined) {
		if (!Array.isArray(raw.bindings) || raw.bindings.length > MOTION_LIMITS.dataBindings) {
			errors.push(`bindings: usa una lista de hasta ${MOTION_LIMITS.dataBindings} vínculos de datos.`);
		} else {
			const bindingIds = new Set<string>();
			raw.bindings.forEach((b: any, bi: number) => {
				const bat = `bindings[${bi}]`;
				if (!isObj(b)) { errors.push(`${bat}: objeto de vínculo inválido.`); return; }
				unknownKeys(b, ["id", "source", "targetLayerId", "property", "inMin", "inMax", "outMin", "outMax", "smoothing", "fallback", "format", "lowColor", "highColor", "threshold"], bat, errors);
				if (typeof b.id !== "string" || !SAFE_ID.test(b.id) || bindingIds.has(b.id)) errors.push(`${bat}.id: identificador único en minúsculas.`);
				else bindingIds.add(b.id);
				if (!(MOTION_AUTHORIZED_DATA_KEYS as readonly unknown[]).includes(b.source)) errors.push(`${bat}.source: dato no autorizado. Permitidos: ${MOTION_AUTHORIZED_DATA_KEYS.join(", ")}.`);
				if (typeof b.targetLayerId !== "string" || !infos.has(b.targetLayerId)) errors.push(`${bat}.targetLayerId: debe apuntar a una capa existente.`);
				if (!(MOTION_BINDING_PROPERTIES as readonly unknown[]).includes(b.property)) errors.push(`${bat}.property: usa ${MOTION_BINDING_PROPERTIES.join(", ")}.`);
				for (const nk of ["inMin", "inMax", "outMin", "outMax", "threshold"] as const) {
					if (b[nk] !== undefined && !isNum(b[nk], -1e6, 1e6)) errors.push(`${bat}.${nk}: número finito fuera de rango.`);
				}
				if (b.smoothing !== undefined && !isNum(b.smoothing, 0, 0.95)) errors.push(`${bat}.smoothing: usa 0–0.95.`);
				if (b.format !== undefined && (typeof b.format !== "string" || b.format.length > 60)) errors.push(`${bat}.format: texto de hasta 60 caracteres.`);
				for (const ck of ["lowColor", "highColor"] as const) {
					if (b[ck] !== undefined && (typeof b[ck] !== "string" || !SAFE_COLOR.test(b[ck]))) errors.push(`${bat}.${ck}: color inválido.`);
				}
			});
		}
	}
	if (raw.audio !== undefined) {
		if (!Array.isArray(raw.audio) || raw.audio.length > 8) errors.push("audio: usa una lista de hasta 8 sonidos.");
		else {
			const audioIds = new Set<string>();
			raw.audio.forEach((cue: any, i: number) => {
				const at = `audio[${i}]`;
				if (!isObj(cue)) { errors.push(`${at}: objeto de sonido inválido.`); return; }
				unknownKeys(cue, ["id", "assetId", "phase", "at", "volume", "fadeInMs", "fadeOutMs", "trimStartMs", "durationMs", "loop"], at, errors);
				if (typeof cue.id !== "string" || !SAFE_ID.test(cue.id) || audioIds.has(cue.id)) errors.push(`${at}.id: identificador único en minúsculas.`);
				else audioIds.add(cue.id);
				if (typeof cue.assetId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(cue.assetId)) errors.push(`${at}.assetId: usa el identificador de un sonido de la biblioteca.`);
				if (!(MOTION_TRACK_PHASES as readonly unknown[]).includes(cue.phase)) errors.push(`${at}.phase: usa enter, ambient o exit.`);
				if (cue.at !== undefined && !isInt(cue.at, 0, raw.durationMs)) errors.push(`${at}.at: milisegundos enteros entre 0 y durationMs.`);
				if (cue.volume !== undefined && !isNum(cue.volume, 0, 1)) errors.push(`${at}.volume: usa un número entre 0 y 1.`);
				for (const key of ["fadeInMs", "fadeOutMs"] as const) if (cue[key] !== undefined && !isInt(cue[key], 0, 5000)) errors.push(`${at}.${key}: milisegundos enteros entre 0 y 5000.`);
				if (cue.trimStartMs !== undefined && !isInt(cue.trimStartMs, 0, 30000)) errors.push(`${at}.trimStartMs: milisegundos enteros entre 0 y 30000.`);
				if (cue.durationMs !== undefined && !isInt(cue.durationMs, 50, 30000)) errors.push(`${at}.durationMs: milisegundos enteros entre 50 y 30000.`);
				if (cue.loop !== undefined && typeof cue.loop !== "boolean") errors.push(`${at}.loop: usa true o false.`);
				if (cue.loop === true && cue.phase !== "ambient") errors.push(`${at}.loop: solo se permite en la fase ambient.`);
			});
		}
	}

	// Deterministic presentation state machine (v2, zero user JS, zero gameplay mutations).
	if (raw.stateMachine !== undefined) {
		const sm = raw.stateMachine;
		if (!isObj(sm)) errors.push("stateMachine: usa { initial, states, transitions }.");
		else {
			unknownKeys(sm, ["initial", "states", "transitions"], "stateMachine", errors);
			const stateNames = new Set<string>();
			if (!isObj(sm.states) || Object.keys(sm.states).length < 1 || Object.keys(sm.states).length > MOTION_LIMITS.states) {
				errors.push(`stateMachine.states: declara entre 1 y ${MOTION_LIMITS.states} estados.`);
			} else {
				for (const [sname, sdef] of Object.entries(sm.states)) {
					const sat = `stateMachine.states.${sname}`;
					if (!SAFE_ID.test(sname)) { errors.push(`${sat}: nombre de estado inválido.`); continue; }
					stateNames.add(sname);
					if (!isObj(sdef)) { errors.push(`${sat}: objeto de estado inválido.`); continue; }
					unknownKeys(sdef, ["label", "layerStyles", "trackLabel"], sat, errors);
					if (sdef.label !== undefined && (typeof sdef.label !== "string" || sdef.label.length > 40)) errors.push(`${sat}.label: hasta 40 caracteres.`);
					if (sdef.trackLabel !== undefined && (typeof sdef.trackLabel !== "string" || !own(labels, sdef.trackLabel))) errors.push(`${sat}.trackLabel: debe existir en labels.`);
					if (sdef.layerStyles !== undefined) {
						if (!isObj(sdef.layerStyles)) errors.push(`${sat}.layerStyles: mapa de capa -> estilos.`);
						else for (const [lid, st] of Object.entries(sdef.layerStyles)) {
							if (!infos.has(lid)) errors.push(`${sat}.layerStyles.${lid}: capa inexistente.`);
							if (!isObj(st)) errors.push(`${sat}.layerStyles.${lid}: objeto de estilos inválido.`);
							else for (const [sk, sv] of Object.entries(st)) {
								if (!STYLE_KEYS.test(sk)) errors.push(`${sat}.layerStyles.${lid}.${sk}: estilo no permitido.`);
								else if ((typeof sv !== "string" && typeof sv !== "number") || String(sv).length > 200 || CSS_FORBIDDEN.test(String(sv))) errors.push(`${sat}.layerStyles.${lid}.${sk}: valor inseguro.`);
							}
						}
					}
				}
			}
			if (typeof sm.initial !== "string" || !stateNames.has(sm.initial)) errors.push("stateMachine.initial: debe ser uno de los estados declarados.");
			if (!Array.isArray(sm.transitions) || sm.transitions.length > MOTION_LIMITS.stateTransitions) {
				errors.push(`stateMachine.transitions: hasta ${MOTION_LIMITS.stateTransitions} transiciones.`);
			} else {
				sm.transitions.forEach((tr: any, ti: number) => {
					const tat = `stateMachine.transitions[${ti}]`;
					if (!isObj(tr)) { errors.push(`${tat}: transición inválida.`); return; }
					unknownKeys(tr, ["from", "to", "onEvent", "signalName", "condition", "priority"], tat, errors);
					if (typeof tr.from !== "string" || (tr.from !== "*" && !stateNames.has(tr.from))) errors.push(`${tat}.from: estado existente o "*".`);
					if (typeof tr.to !== "string" || !stateNames.has(tr.to)) errors.push(`${tat}.to: debe apuntar a un estado declarado.`);
					if (!(MOTION_INTERACTIVE_EVENTS as readonly unknown[]).includes(tr.onEvent)) errors.push(`${tat}.onEvent: evento no autorizado (${MOTION_INTERACTIVE_EVENTS.join(", ")}).`);
					if (tr.signalName !== undefined && (typeof tr.signalName !== "string" || !tr.signalName.trim() || tr.signalName.length > 48)) errors.push(`${tat}.signalName: texto de 1 a 48 caracteres.`);
					if (tr.priority !== undefined && !isInt(tr.priority, -100, 100)) errors.push(`${tat}.priority: entero entre -100 y 100.`);
					if (tr.condition !== undefined) {
						const c = tr.condition;
						if (!isObj(c)) errors.push(`${tat}.condition: objeto { dataKey, op, value }.`);
						else {
							unknownKeys(c, ["dataKey", "op", "value"], `${tat}.condition`, errors);
							if (!(MOTION_AUTHORIZED_DATA_KEYS as readonly unknown[]).includes(c.dataKey)) errors.push(`${tat}.condition.dataKey: dato no autorizado.`);
							if (!["<", "<=", ">", ">=", "==", "!="].includes(c.op)) errors.push(`${tat}.condition.op: operador inválido.`);
							if ((typeof c.value !== "number" || !Number.isFinite(c.value)) && (typeof c.value !== "string" || c.value.length > 64)) errors.push(`${tat}.condition.value: número finito o texto <= 64.`);
						}
					}
				});
			}
		}
	}
	if (totalShapes > MOTION_LIMITS.shapes) errors.push(`layers: ${totalShapes} figuras en total; el máximo es ${MOTION_LIMITS.shapes}.`);
	if (totalGeneratedShapeInstances > MOTION_LIMITS.generatedShapeInstances) errors.push(`layers.geometry: ${totalGeneratedShapeInstances} instancias vectoriales generadas; el máximo es ${MOTION_LIMITS.generatedShapeInstances}. Reduce la cantidad o simplifica las figuras base.`);
	if (spatialModels > MOTION_LIMITS.spatialModels) errors.push(`layers.spatial: ${spatialModels} modelos GLB; el máximo es ${MOTION_LIMITS.spatialModels}.`);
	if (totalSpatialInstances > MOTION_LIMITS.spatialInstances) errors.push(`layers.spatial: ${totalSpatialInstances} instancias 3D; el máximo es ${MOTION_LIMITS.spatialInstances}. Reduce la cantidad antes de reservar recursos WebGL.`);
	if (totalParticles > MOTION_LIMITS.particles) errors.push(`layers: hasta ${totalParticles} partículas a la vez entre todas las capas; el máximo es ${MOTION_LIMITS.particles}. Baja la cantidad o la vida.`);
	if (totalSegments > MOTION_LIMITS.segments) errors.push(`layers: unos ${totalSegments} segmentos de texto en total; el máximo es ${MOTION_LIMITS.segments}. Divide por palabras o acorta los textos.`);

	// CSS (also needed to detect CSS and tracks animating the same property).
	let cssCheck: MotionCssCheck | null = null;
	if (raw.css !== undefined) {
		cssCheck = validateMotionCss(raw.css);
		errors.push(...cssCheck.errors);
	}

	// Timeline.
	if (!Array.isArray(raw.timeline) || raw.timeline.length > MOTION_LIMITS.tracks) errors.push(`timeline: usa una lista de hasta ${MOTION_LIMITS.tracks} pistas.`);
	let expandedCount = 0, animatedTargets = 0, ambient = 0, morphs = 0, motionPaths = 0, effects = 0;
	const trackWindows: Record<"enter" | "exit", Array<[number, number]>> = { enter: [], exit: [] };
	const blurLayers = new Set<string>();
	(Array.isArray(raw.timeline) ? raw.timeline : []).forEach((track: any, index: number) => {
		const at = `timeline[${index}]`;
		if (!isObj(track)) { errors.push(`${at}: cada pista es un objeto { target, at, duration, properties }.`); return; }
		if (v2) unknownKeys(track, V2_TRACK_KEYS, at, errors);
		else for (const k of Object.keys(track)) if (!V1_TRACK_KEYS.includes(k)) notes.push(`${at}.${k}: se ignora en composiciones v1.`);
		if (track.effect !== undefined) {
			if (!v2) { errors.push(`${at}.effect: requiere schemaVersion 2.`); return; }
			effects++;
			if (track.properties !== undefined) errors.push(`${at}: una pista con effect no lleva properties (las genera el efecto).`);
			if (track.keyframeTimes !== undefined) errors.push(`${at}.keyframeTimes: no se combina con effect; convierte la pista a propiedades explícitas para editar sus tiempos.`);
			if (track.segmentEases !== undefined) errors.push(`${at}.segmentEases: no se combina con effect; convierte la pista a propiedades explícitas.`);
		}
		const expanded = expandMotionTrack(track as MotionTrack);
		errors.push(...expanded.errors.map((e) => `${at}.${e}`));
		for (const t of expanded.tracks) {
			expandedCount++;
			validateTrack(t, track.effect !== undefined ? `${at} (${track.effect})` : at);
		}
		if (track.editable !== undefined && (typeof track.editable !== "boolean" || track.effect === undefined)) errors.push(`${at}.editable: true o false, solo en pistas con effect.`);
		if (track.name !== undefined && (typeof track.name !== "string" || track.name.length > 60)) errors.push(`${at}.name: texto de hasta 60 caracteres.`);
	});
	if (effects > MOTION_LIMITS.effects) errors.push(`timeline: ${effects} efectos; el máximo es ${MOTION_LIMITS.effects}.`);
	if (ambient > MOTION_LIMITS.ambientTracks) errors.push(`timeline: ${ambient} pistas de ambiente; el máximo es ${MOTION_LIMITS.ambientTracks}.`);
	if (morphs > MOTION_LIMITS.morphTracks) errors.push(`timeline: ${morphs} figuras con morph; el máximo es ${MOTION_LIMITS.morphTracks}.`);
	if (motionPaths > MOTION_LIMITS.motionPathTracks) errors.push(`timeline: ${motionPaths} figuras con motionPath; el máximo es ${MOTION_LIMITS.motionPathTracks}.`);
	if (animatedTargets > MOTION_LIMITS.animatedTargets) errors.push(`timeline: unos ${animatedTargets} objetivos animados en total; el máximo es ${MOTION_LIMITS.animatedTargets}. Reduce segmentos o pistas.`);
	const blurTotal = blurLayers.size + (cssCheck?.blurRules ?? 0) + staticBlur;
	if (blurTotal > MOTION_LIMITS.blurLayers) errors.push(`composición: ${blurTotal} desenfoques (pistas, CSS y estilos); el máximo es ${MOTION_LIMITS.blurLayers} (el desenfoque es costoso).`);

	function isAction(id: string): boolean {
		const l = infos.get(id)?.layer;
		// Only action_button renders a control; `action` on other layer types is ignored by the death screen.
		return !!l && l.type === "action_button";
	}
	// CSS on protected actions: appearance only (never visibility, size, position, clipping or animation).
	if (cssCheck) for (const [id, props] of cssCheck.layerProps) {
		if (!isAction(id)) continue;
		const bad = [...props].filter((p) => !/^(?:--vm-[a-z0-9_-]+|color|background|background-color|background-image|font-family|font-size|font-weight|font-style|letter-spacing|line-height|text-align|text-transform|text-decoration|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow|content)$/.test(p));
		if (bad.length) errors.push(`css: la acción ${id} solo admite estilos de apariencia (color, fondo, fuente, borde, sombras). Quita ${bad.join(", ")}.`);
	}
	function validateTrack(track: any, at: string): void {
		// Targets.
		const selectors = ["target", "targets", "group"].filter((k) => track[k] !== undefined);
		if (selectors.length !== 1) { errors.push(`${at}: indica un solo objetivo: target (capa), targets (lista de capas) o group.`); return; }
		if (!v2 && selectors[0] !== "target") { errors.push(`${at}.${selectors[0]}: requiere schemaVersion 2.`); return; }
		let layerIds: string[] = [];
		let cameraTrack = false;
		let lightingTrack = false;
		if (track.target !== undefined) {
			if (track.target === MOTION_CAMERA_TARGET && v2 && raw.spatialScene?.camera && !infos.has(track.target)) cameraTrack = true;
			else if (track.target === MOTION_LIGHTING_TARGET && v2 && !infos.has(track.target) && [...infos.values()].some(info => info.layer.spatial)) lightingTrack = true;
			else {
				if (!infos.has(track.target)) {
					const name = String(track.target).slice(0, 64);
					const hint = track.target === MOTION_CAMERA_TARGET ? ` La cámara de escena necesita spatialScene.camera.`
						: track.target === MOTION_LIGHTING_TARGET ? ` La luz de escena necesita al menos una capa espacial.`
						: /^(camera|cam|camara|cámara)$/i.test(name) ? ` Para la cámara 3D usa "${MOTION_CAMERA_TARGET}".`
						: /^(light|lights|lighting|luz|luces)$/i.test(name) ? ` Para la luz 3D usa "${MOTION_LIGHTING_TARGET}".` : "";
					errors.push(`${at}.target: "${name}" no es el id de ninguna capa.${hint}`);
					return;
				}
				layerIds = [track.target];
			}
		} else if (track.targets !== undefined) {
			if (!Array.isArray(track.targets) || !track.targets.length || track.targets.length > MOTION_LIMITS.layers || track.targets.some((id: unknown) => !infos.has(id as string))) { errors.push(`${at}.targets: lista de ids de capas existentes (hasta ${MOTION_LIMITS.layers}).`); return; }
			layerIds = [...new Set<string>(track.targets)];
		} else {
			if (!groups.has(track.group)) { errors.push(`${at}.group: "${String(track.group).slice(0, 64)}" no es un grupo. Grupos: ${[...groups.keys()].join(", ") || "ninguno"}.`); return; }
			layerIds = groups.get(track.group)!;
		}
		let kind: MotionTargetKind = cameraTrack ? "camera" : lightingTrack ? "lighting" : "layer";
		let count = cameraTrack || lightingTrack ? 1 : layerIds.length;
		const shapeKinds = new Set<string>();
		if (track.segments !== undefined) {
			if (cameraTrack || lightingTrack) { errors.push(`${at}.segments: la cámara y la iluminación no contienen segmentos.`); return; }
			if (!v2) { errors.push(`${at}.segments: requiere schemaVersion 2.`); return; }
			if (!["chars", "words", "lines"].includes(track.segments)) { errors.push(`${at}.segments: usa chars, words o lines.`); return; }
			const available: Record<string, string[]> = { chars: ["chars", "words"], words: ["words"], lines: ["lines", "words"] };
			const bad = layerIds.filter((id) => !available[infos.get(id)!.split ?? ""]?.includes(track.segments));
			if (bad.length) { errors.push(`${at}.segments: la capa ${bad[0]} no tiene split que genere ${track.segments}. Añade "split": { "by": "${track.segments}" } a la capa.`); return; }
			kind = "segment";
			count = layerIds.reduce((n, id) => n + segmentCount(infos.get(id)!, track.segments), 0);
		}
		if (track.shapes !== undefined) {
			if (cameraTrack || lightingTrack) { errors.push(`${at}.shapes: la cámara y la iluminación no contienen figuras.`); return; }
			if (!v2) { errors.push(`${at}.shapes: requiere schemaVersion 2.`); return; }
			if (track.segments !== undefined) { errors.push(`${at}: usa segments o shapes, no los dos.`); return; }
			const vectors = layerIds.map((id) => infos.get(id)!).filter((i) => i.layer.type === "vector");
			if (vectors.length !== layerIds.length) { errors.push(`${at}.shapes: solo en capas de tipo vector.`); return; }
			if (track.shapes === "*") {
				count = vectors.reduce((n, i) => n + i.shapes.size, 0);
			} else if (!Array.isArray(track.shapes) || !track.shapes.length || track.shapes.some((s: unknown) => typeof s !== "string")) {
				errors.push(`${at}.shapes: lista de ids de figuras de la capa, o "*".`); return;
			} else {
				const uniqueShapes = new Set<string>(track.shapes);
				if (uniqueShapes.size !== track.shapes.length) {
					errors.push(`${at}.shapes: ids repetidos.`); return;
				}
				if (track.shapes.some((s: string) => !vectors.some((i) => i.shapes.has(s)))) {
					errors.push(`${at}.shapes: lista de ids de figuras de la capa, o "*".`); return;
				}
				count = vectors.reduce((n, i) => {
					let matched = 0;
					for (const id of uniqueShapes) if (i.shapes.has(id)) matched++;
					return n + matched;
				}, 0);
			}
			for (const i of vectors) for (const [id, s] of i.shapes) if (track.shapes === "*" || track.shapes.includes(id)) shapeKinds.add(s.kind);
			kind = "shape";
		}
		if (count > MOTION_LIMITS.targetsPerTrack) errors.push(`${at}: anima unos ${count} objetivos; el máximo por pista es ${MOTION_LIMITS.targetsPerTrack}.`);
		animatedTargets += count;

		// Time.
		const phase: MotionTrackPhase = track.phase ?? "enter";
		if (track.phase !== undefined && !(MOTION_TRACK_PHASES as readonly unknown[]).includes(track.phase)) errors.push(`${at}.phase: usa enter, ambient o exit.`);
		if (phase === "ambient") ambient++;
		let start = 0;
		if (isObj(track.at)) {
			if (!v2) errors.push(`${at}.at: las etiquetas requieren schemaVersion 2.`);
			else if (!own(labels, track.at.label) || (track.at.offset !== undefined && !isNum(track.at.offset, -30000, 30000)) || Object.keys(track.at).some((k) => k !== "label" && k !== "offset")) errors.push(`${at}.at: usa { "label": "nombre", "offset": ms } con una etiqueta de labels.`);
			else start = labels[track.at.label]! + (track.at.offset ?? 0);
		} else if (isNum(track.at, 0)) start = track.at;
		else errors.push(`${at}.at: milisegundos (0 o más) o { "label": … }.`);
		if (!isNum(track.duration, 0, MOTION_LIMITS.durationMs)) errors.push(`${at}.duration: milisegundos entre 0 y ${MOTION_LIMITS.durationMs}.`);
		if (start < 0) errors.push(`${at}.at: la etiqueta con su offset queda antes de 0 ms.`);
		if (track.alternate !== undefined && typeof track.alternate !== "boolean") errors.push(`${at}.alternate: usa true o false.`);
		if (track.loop !== undefined) {
			if (!v2) errors.push(`${at}.loop: requiere schemaVersion 2.`);
			else if (phase === "ambient") errors.push(`${at}.loop: las pistas ambient ya se repiten mientras la pantalla está activa; quita loop.`);
			else if (!isInt(track.loop, 0, MOTION_LIMITS.loops)) errors.push(`${at}.loop: usa un entero de 0 a ${MOTION_LIMITS.loops}.`);
		}
		let maxDelay = 0;
		if (track.stagger !== undefined) {
			if (!v2) errors.push(`${at}.stagger: requiere schemaVersion 2.`);
			else {
				const se = staggerErrors(track.stagger, `${at}.stagger`);
				errors.push(...se);
				if (!se.length) maxDelay = staggerUpperBound(track.stagger, count);
				if (!se.length && Array.isArray(track.stagger.grid) && track.stagger.grid[0] * track.stagger.grid[1] < count) errors.push(`${at}.stagger.grid: ${track.stagger.grid[0]}×${track.stagger.grid[1]} no cubre los ${count} objetivos; usa una cuadrícula mayor o "auto".`);
			}
		}
		if (isNum(track.duration)) {
			const cycles = phase === "ambient" ? 1 : (track.loop ?? 0) + 1;
			const end = start + maxDelay + track.duration * cycles;
			if (phase === "enter" || phase === "exit") trackWindows[phase].push([start, Math.max(end, start + 1)]);
			// An ambient track is one cycle of a loop that repeats on its own after the entrance: a slow drift may be
			// longer than a short screen (NEON-05). It stays under the absolute ceiling.
			const ceiling = phase === "ambient" ? MOTION_LIMITS.durationMs : durationMs;
			if (end > ceiling) errors.push(phase === "ambient"
				? `${at}: el ciclo ambiental dura ${Math.round(end)} ms; el máximo es ${ceiling} ms.`
				: `${at}: termina en ${Math.round(end)} ms${maxDelay ? ` (incluye ${maxDelay} ms de escalonado)` : ""}, después de durationMs (${durationMs}). Acorta la pista o alarga la composición.`);
		}
		if (track.ease !== undefined) errors.push(...(v2 ? easeErrors(track.ease, `${at}.ease`) : V1_EASES.has(track.ease) ? [] : [`${at}.ease: "${String(track.ease).slice(0, 40)}" no existe. Ejemplos: linear, outCubic, inOutSine, outExpo.`]));

		// Properties.
		const props = track.properties;
		if (!isObj(props) || !Object.keys(props).length) { errors.push(`${at}.properties: usa un objeto como { "opacity": [0, 1] }.`); return; }
		if (Object.keys(props).length > MOTION_LIMITS.propertiesPerTrack) errors.push(`${at}.properties: hasta ${MOTION_LIMITS.propertiesPerTrack} propiedades por pista.`);
		if (track.keyframeTimes !== undefined) {
			if (!v2 || !isObj(track.keyframeTimes) || !Object.keys(track.keyframeTimes).length) errors.push(`${at}.keyframeTimes: usa un objeto de propiedad a tiempos solo en schemaVersion 2.`);
			else for (const [key, times] of Object.entries(track.keyframeTimes)) {
				const path = `${at}.keyframeTimes.${key}`;
				const values = props[key];
				if (!Array.isArray(values) || ["blur", "brightness", "draw", "scramble", "morph", "motionPath"].includes(key)) { errors.push(`${path}: requiere una propiedad animable con una lista de valores compatible.`); continue; }
				if (!Array.isArray(times) || times.length !== values.length || times.length < 2 || times.length > MOTION_LIMITS.keyframes || !isNum(track.duration, 1, MOTION_LIMITS.durationMs) || times[0] !== 0 || times[times.length - 1] !== track.duration || times.some((time: unknown, index: number) => !isInt(time, 0, track.duration) || index > 0 && time <= times[index - 1])) errors.push(`${path}: usa ${values.length} tiempos enteros crecientes, desde 0 hasta duration (${track.duration} ms).`);
			}
		}
		if (track.segmentEases !== undefined) {
			if (!v2 || !isObj(track.segmentEases) || !Object.keys(track.segmentEases).length || Object.keys(track.segmentEases).length > MOTION_LIMITS.propertiesPerTrack) errors.push(`${at}.segmentEases: usa un objeto de propiedad a curvas en Motion v2.`);
			else for (const [key, eases] of Object.entries(track.segmentEases)) {
				const path = `${at}.segmentEases.${key}`;
				const values = props[key];
				if (!Array.isArray(values) || !Array.isArray(track.keyframeTimes?.[key]) || ["blur", "brightness", "draw", "scramble", "morph", "motionPath"].includes(key)) { errors.push(`${path}: requiere valores y keyframeTimes explícitos de la misma propiedad.`); continue; }
				if (!Array.isArray(eases) || eases.length !== values.length - 1) { errors.push(`${path}: usa exactamente ${values.length - 1} curvas, una por intervalo.`); continue; }
				for (let segment = 0; segment < eases.length; segment++) {
					if (eases[segment] === null) continue;
					errors.push(...easeErrors(eases[segment], `${path}[${segment}]`));
					const ease = eases[segment];
					const mayOvershoot = typeof ease === "string" ? /Back$|Elastic$/.test(ease) : isObj(ease) && (ease.name === "spring" || /Back$|Elastic$/.test(String(ease.name)) || ease.name === "cubicBezier" && Array.isArray(ease.points) && (ease.points[1] < 0 || ease.points[1] > 1 || ease.points[3] < 0 || ease.points[3] > 1));
					const canOvershoot = /^(?:translate[XYZ]|rotate[XYZ]?|skew[XY]|spatial[XYZ]|spatialRotation[XYZ]|radialRotation|radialInstanceRotation)$/.test(key);
					if (mayOvershoot && !canOvershoot && !overshootStaysInRange(key, values[segment], values[segment + 1], ease)) errors.push(`${path}[${segment}]: la curva rebasa el rango de ${key} (${MOTION_PROPERTIES[key]?.label ?? "límites"}) en este tramo; aleja los valores del límite o usa una curva sin rebote.`);
				}
			}
		}
		if (Object.keys(props).some(key => key.startsWith("radialInstance"))) {
			const radialCount = Math.max(0, ...layerIds.map(id => infos.get(id)!.layer.geometry?.kind === "radial" ? Math.min(MOTION_LIMITS.radialInstancesPerLayer, infos.get(id)!.layer.geometry!.count) : 0));
			maxDelay = Math.max(maxDelay, staggerUpperBound(track.stagger, radialCount));
		}
		const cycleMs = isNum(track.duration) ? (track.alternate || phase === "ambient" && track.alternate !== false ? track.duration * 2 : track.duration) : Infinity;
		for (const [key, value] of Object.entries<any>(props)) {
			const pat = `${at}.properties.${key}`;
			const spec = own(MOTION_PROPERTIES, key) ? MOTION_PROPERTIES[key]! : undefined;
			if (!spec || (!v2 && !V1_PROPERTIES.has(key))) { errors.push(`${pat}: no se puede animar. Propiedades: ${(v2 ? Object.keys(MOTION_PROPERTIES) : [...V1_PROPERTIES]).join(", ")}.`); continue; }
			if (!spec.on.includes(kind)) { errors.push(`${pat}: no se puede animar en ${kind === "camera" ? "la cámara" : kind === "lighting" ? "la iluminación de escena" : kind === "shape" ? "figuras" : kind === "segment" ? "segmentos de texto" : "capas"}.`); continue; }
			if (key.startsWith("radial")) {
				const nonRadial = layerIds.find((id) => infos.get(id)!.layer.geometry?.kind !== "radial");
				if (nonRadial) errors.push(`${pat}: requiere una capa vectorial con Geometry Lab radial (capa ${nonRadial}).`);
			}
			if (key.startsWith("spatial")) {
				const nonSpatial = layerIds.find((id) => !infos.get(id)!.layer.spatial);
				if (nonSpatial) errors.push(`${pat}: requiere una capa con Spatial Motion habilitado (capa ${nonSpatial}).`);
			}
			if (key === "spatialMaterialColor" && Array.isArray(value) && value.some((color: unknown) => typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color))) errors.push(`${pat}: usa colores literales #rrggbb para animar materiales 3D.`);
			if (["sceneAmbientColor", "sceneKeyColor", "sceneFillColor"].includes(key) && Array.isArray(value) && value.some((color: unknown) => typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color))) errors.push(`${pat}: usa colores literales #rrggbb para animar luces 3D.`);
			if (spec.kind === "morph") {
				morphs += count;
				if (!isObj(value) || typeof value.to !== "string" || Object.keys(value).some((k) => k !== "to")) {
					errors.push(`${pat}: usa { "to": "idDeFigura" } con una figura de la misma capa.`);
					continue;
				}
				const missingLayer = layerIds.find((id) => !infos.get(id)!.shapes.has(value.to));
				if (missingLayer) {
					errors.push(
						layerIds.length > 1
							? `${pat}: la figura destino "${value.to}" no existe en la capa vector "${missingLayer}"; debe existir en cada capa vector de la pista.`
							: `${pat}: usa { "to": "idDeFigura" } con una figura de la misma capa.`,
					);
				} else {
					const targetShapes = layerIds.map((id) => infos.get(id)!.shapes.get(value.to)!);
					if (targetShapes.some((s) => !MORPHABLE.has(s.kind)) || [...shapeKinds].some((k) => !MORPHABLE.has(k))) {
						errors.push(`${pat}: morph funciona entre figuras path, polygon y polyline.`);
					}
				}
				continue;
			}
			if (spec.kind === "motionPath") {
				motionPaths += count;
				if (!isObj(value) || typeof value.shape !== "string" || Object.keys(value).some((k) => k !== "shape")) {
					errors.push(`${pat}: usa { "shape": "idDeTrazado" } con una figura de la misma capa.`);
					continue;
				}
				const missingLayer = layerIds.find((id) => !infos.get(id)!.shapes.has(value.shape));
				if (missingLayer) {
					errors.push(
						layerIds.length > 1
							? `${pat}: el trazado "${value.shape}" no existe en la capa vector "${missingLayer}"; debe existir en cada capa vector de la pista.`
							: `${pat}: usa { "shape": "idDeTrazado" } con una figura de la misma capa.`,
					);
				}
				// The path moves the shape from where it is drawn: a figure at (cx, cy) ends up offset by (cx, cy).
				if (Array.isArray(track.shapes)) for (const id of layerIds) for (const sid of track.shapes as string[]) {
					const moving = infos.get(id)?.shapes.get(sid) as Record<string, unknown> | undefined;
					const dx = Number(moving?.cx ?? moving?.x ?? 0), dy = Number(moving?.cy ?? moving?.y ?? 0);
					if (moving && (dx || dy)) notes.push(`${pat}: la figura "${sid}" está dibujada en (${dx}, ${dy}) y el trazado la desplaza desde ahí; para que siga la línea exacta, dibújala en (0, 0).`);
				}
				continue;
			}
			if (!Array.isArray(value) || value.length < 2 || value.length > (v2 ? MOTION_LIMITS.keyframes : 2)) { errors.push(`${pat}: usa ${v2 ? `de 2 a ${MOTION_LIMITS.keyframes} valores [v0, v1, …]` : "[desde, hasta]"}.`); continue; }
			let clipForm: string | null = null;
			value.forEach((v: any, vi: number) => {
				if (isObj(v) && own(v, "spread")) {
					if (!v2 || !["number", "length"].includes(spec.kind) || !Array.isArray(v.spread) || v.spread.length !== 2 || !v.spread.every((n: unknown) => isNum(n, spec.min, spec.max)) || Object.keys(v).some((k) => !["spread", "from", "seed"].includes(k)) || (v.from !== undefined && !["first", "last", "center", "edges", "random"].includes(v.from)) || (v.seed !== undefined && !isInt(v.seed, 0, 2 ** 31 - 1))) errors.push(`${pat}[${vi}]: usa { "spread": [mín, máx], "from": "random", "seed": 1 } con valores en rango (${spec.label}).`);
					return;
				}
				if (!scalarOk(spec, v, colorParams)) { errors.push(`${pat}[${vi}]: ${short(v)} no es válido para ${key} (${spec.label}).`); return; }
				if (spec.kind === "clip") {
					const form = clipShape(v);
					if (clipForm && form !== clipForm) errors.push(`${pat}: todos los valores deben usar la misma forma (${clipForm.split(":")[0]}) con el mismo número de valores.`);
					clipForm = form;
				}
			});
			if (key === "blur") layerIds.forEach((id) => blurLayers.add(id));
			// Accessibility: no flashing (> 3 per second) and moderate ambient motion.
			if (FLASH_PROPERTIES.has(key) && (phase === "ambient" || (track.loop ?? 0) > 0) && cycleMs / speed < 333) errors.push(`${pat}: parpadea más de 3 veces por segundo (ciclo real de ${Math.round(cycleMs / speed)} ms). Usa ciclos de 333 ms o más.`);
			if (phase === "ambient" && isNum(track.duration) && track.duration > 0) {
				const nums = value.filter((v: unknown): v is number => typeof v === "number");
				if (nums.length >= 2) {
					const delta = (Math.max(...nums) - Math.min(...nums)) * (TRANSFORM_PROPERTIES.has(key) ? intensity : 1);
					if (/^rotate/.test(key) && (delta / track.duration) * 1000 * speed > 180) errors.push(`${pat}: en ambiente gira a más de 180°/s. Alarga duration o reduce el giro.`);
					if (/^scale/.test(key) && delta > 0.5) errors.push(`${pat}: en ambiente la escala cambia más de 0.5. Reduce la amplitud (evita zoom intenso).`);
				}
			}
			// Protected actions stay visible after the entrance.
			if (key === "opacity" && phase === "enter" && kind === "layer" && layerIds.some((id) => infos.get(id)!.layer.type === "action_button" || infos.get(id)!.layer.action !== undefined)) {
				const last = value[value.length - 1];
				if (typeof last !== "number" || last < 0.6) errors.push(`${pat}: la acción quedaría poco visible al terminar la entrada. Termina con opacidad 0.6 o más.`);
			}
			if (kind === "layer" && layerIds.some((id) => isAction(id))) {
				if (phase === "ambient") errors.push(`${pat}: las acciones (botones de respawn, espectador…) no admiten movimiento de ambiente; anímalas solo al entrar o salir.`);
				else if (phase === "enter" && (key === "translateX" || key === "translateY")) {
					const last = value[value.length - 1];
					const m = typeof last === "string" ? LENGTH.exec(last) : null;
					const far = typeof last === "number" ? Math.abs(last) > 40 : !m || Math.abs(Number(m[1])) > (m[2] === "px" ? 40 : 5);
					if (far) errors.push(`${pat}: la acción debe terminar la entrada en su sitio (como mucho 40px o 5% de desplazamiento).`);
				} else if (["clipPath", "blur", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY"].includes(key) && phase === "enter") {
					const last = value[value.length - 1];
					const hidden = key === "clipPath" ? last !== "inset(0% 0% 0% 0%)" && !/^circle\((?:1\d{2}|[89]\d|7[5-9])%/.test(String(last))
						: key === "blur" ? typeof last !== "number" || last > 2
						: /^rotate/.test(key) ? typeof last !== "number" || Math.min(((last % 360) + 360) % 360, 360 - (((last % 360) + 360) % 360)) > 15
						: typeof last !== "number" || Math.abs(last) < 0.6 || Math.abs(last) > 1.6;
					if (hidden) errors.push(`${pat}: al terminar la entrada la acción quedaría recortada, borrosa o diminuta. Termina con la acción completa, legible y casi derecha (±15°).`);
				}
			}
			// CSS and Anime.js never animate the same property of the same layer.
			if (cssCheck && kind === "layer") for (const id of layerIds) {
				for (const name of cssCheck.animatedLayers.get(id) ?? []) {
					const animated = cssCheck.keyframes.get(name);
					if (animated && cssNamesFor(key).some((p) => animated.has(p))) {
						const message = `${pat}: el CSS (@keyframes ${name}) ya anima ${cssNamesFor(key)[0]} en la capa ${id}. Anímalo solo con la pista o solo con CSS.`;
						// v1 compositions were saved with this overlap (the CSS animation wins while it runs): keep them playable.
						if (v2) errors.push(message); else notes.push(`${message} (se conserva por compatibilidad: mientras el CSS anima, la pista no se ve).`);
					}
				}
			}
		}
	}

	// What runs at once, not what is declared: layers by their life window, tracks by their interval (ambient ones always run).
	const layerList: any[] = Array.isArray(raw.layers) ? raw.layers : [];
	const peakVisibleLayers = peakOverlap(layerList.filter((l) => isObj(l) && l.hidden !== true).map((l): [number, number] => {
		const life = isObj(l.life) ? l.life : {};
		return [isNum(life.start) ? life.start : 0, isNum(life.end) ? life.end : Number.MAX_SAFE_INTEGER];
	}));
	const peakActiveTracks = ambient + Math.max(peakOverlap(trackWindows.enter), peakOverlap(trackWindows.exit));
	if (layerList.length > MOTION_LIMITS.visibleLayers && peakVisibleLayers > MOTION_LIMITS.visibleLayers) errors.push(`layers: ${peakVisibleLayers} capas visibles a la vez; el máximo simultáneo es ${MOTION_LIMITS.visibleLayers}. Con más de ${MOTION_LIMITS.visibleLayers} capas, usa «Aparece en / Desaparece en» (life) para que no coincidan todas.`);
	if (Array.isArray(raw.timeline) && raw.timeline.length > MOTION_LIMITS.activeTracks && peakActiveTracks > MOTION_LIMITS.activeTracks) errors.push(`timeline: ${peakActiveTracks} pistas activas a la vez; el máximo simultáneo es ${MOTION_LIMITS.activeTracks}. Reparte las pistas en el tiempo.`);
	const budget: MotionBudget = { layers: infos.size, tracks: Array.isArray(raw.timeline) ? raw.timeline.length : 0, expandedTracks: expandedCount, segments: totalSegments, shapes: totalShapes, animatedTargets, ambientTracks: ambient, peakVisibleLayers, peakActiveTracks };
	if (errors.length) return { errors, notes, budget };
	return { composition: canonicalCopy(raw, v2), errors: [], notes, budget };
}

// ─── Pure helpers shared by editor and runtime ───────────────────────────────────────────────────

export function formatMotionText(template: string, variables: Record<string, string>): string {
	return template.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, name: string) => {
		if (variables && Object.prototype.hasOwnProperty.call(variables, name)) {
			const value = variables[name];
			if (value !== undefined && value !== null) return String(value);
		}
		return "—";
	});
}

/** Tracks of a composition with effects expanded (what the runtime plays). Invalid effects are dropped. */
export function expandMotionTimeline(timeline: MotionTrack[]): MotionTrack[] {
	return (timeline || []).flatMap((track) => expandMotionTrack(track).tracks);
}

export function splitMotionTimeline(timeline: MotionTrack[]): Record<MotionTrackPhase, MotionTrack[]> {
	const result: Record<MotionTrackPhase, MotionTrack[]> = { enter: [], ambient: [], exit: [] };
	for (const track of expandMotionTimeline(timeline)) {
		const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		result[phase].push(track);
	}
	return result;
}

export function resolveTrackStart(track: MotionTrack, labels?: Record<string, number>): number {
	if (typeof track.at === "number") return track.at;
	return Math.max(0, (labels?.[track.at.label] ?? 0) + (track.at.offset ?? 0));
}

export function resolveBackgroundTrack(track: MotionBackgroundTrack, labels?: Record<string, number>): ResolvedBackgroundTrack {
	const start = typeof track.at === "number"
		? track.at
		: Math.max(0, (labels?.[track.at.label] ?? 0) + (track.at.offset ?? 0));
	const values = Array.isArray(track.values) ? [...track.values] : [track.from ?? 0, track.to ?? 0];
	const phase: "enter" | "ambient" = track.phase === "ambient" ? "ambient" : "enter";
	return {
		start,
		duration: track.duration,
		values,
		phase,
		alternate: phase === "ambient" && track.alternate === true,
		ease: track.ease,
	};
}

export function getMotionPhaseDuration(tracks: MotionTrack[], labels?: Record<string, number>): number {
	let max = 0;
	for (const track of tracks) {
		const end = resolveTrackStart(track, labels) + track.duration * ((track.loop ?? 0) + 1);
		if (Number.isFinite(end) && end > max) max = end;
	}
	return max;
}

/** Layer ids of each group. */
export function motionGroups(composition: Pick<MotionComposition, "layers">): Map<string, string[]> {
	const groups = new Map<string, string[]>();
	for (const layer of composition.layers || []) if (layer.group) groups.set(layer.group, [...(groups.get(layer.group) ?? []), layer.id]);
	return groups;
}

/** The layers a track animates (target, targets or group), in order and without repeats. */
export function trackLayerIds(track: MotionTrack, groups?: Map<string, string[]>): string[] {
	if (typeof track.target === "string") return [track.target];
	if (Array.isArray(track.targets)) return [...new Set(track.targets)];
	if (typeof track.group === "string") return groups?.get(track.group) ?? [];
	return [];
}

/** Number of shapes matched across `layers` by a shape selection ("*" or unique ids per layer). */
export function contractShapeCount(layers: ReadonlyArray<Pick<MotionLayer, "type" | "shapes">>, selection: string[] | "*"): number {
	if (selection === "*") {
		return layers.reduce((n, l) => n + (l.type === "vector" && Array.isArray(l.shapes) ? l.shapes.length : 0), 0);
	}
	if (!Array.isArray(selection) || selection.length === 0) return 0;
	const wanted = new Set(selection);
	let total = 0;
	for (const layer of layers) {
		if (layer.type !== "vector" || !Array.isArray(layer.shapes)) continue;
		const seen = new Set<string>();
		for (const shape of layer.shapes) {
			if (shape && typeof shape.id === "string" && wanted.has(shape.id) && !seen.has(shape.id)) {
				seen.add(shape.id);
				total++;
			}
		}
	}
	return total;
}

const MORPH_PHASE_ORDER: Record<MotionTrackPhase, number> = { enter: 0, ambient: 1, exit: 2 };

export interface MotionMorphTransition {
	index: number;
	phase: MotionTrackPhase;
	start: number;
	from: "original" | string;
	to: string;
	/** True when a counted `loop` with `alternate` brings the shape back to `from` (an even number of passes). */
	endsAtFrom: boolean;
}

/**
 * Pure morph planner for a single vector shape across the expanded composition timeline.
 * Order: phase (enter < ambient < exit), then resolved start time, then timeline order.
 * The first transition starts from "original"; each subsequent one starts where the previous one really
 * ended: its `to`, or its `from` when a counted alternate loop brings it back.
 */
export function planShapeMorphs(
	composition: Pick<MotionComposition, "timeline"> & Partial<Pick<MotionComposition, "layers" | "labels">>,
	layerId: string,
	shapeId: string,
): MotionMorphTransition[] {
	if (!layerId || !shapeId) return [];
	const groups = composition.layers ? motionGroups({ layers: composition.layers }) : undefined;
	const expanded = expandMotionTimeline(composition.timeline || []);
	const matched: Array<{ phase: MotionTrackPhase; start: number; order: number; to: string; endsAtFrom: boolean }> = [];
	expanded.forEach((track, order) => {
		if (!track.shapes) return;
		const morphRaw = track.properties?.morph as { to?: unknown } | undefined;
		if (!isObj(morphRaw) || typeof morphRaw.to !== "string" || !morphRaw.to) return;
		const ids = trackLayerIds(track, groups);
		if (!ids.includes(layerId)) return;
		const selectsShape = track.shapes === "*" || (Array.isArray(track.shapes) && track.shapes.includes(shapeId));
		if (!selectsShape) return;
		const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		const start = resolveTrackStart(track, composition.labels);
		const endsAtFrom = typeof track.loop === "number" && track.alternate === true && (track.loop + 1) % 2 === 0;
		matched.push({ phase, start, order, to: morphRaw.to, endsAtFrom });
	});
	matched.sort((a, b) =>
		(MORPH_PHASE_ORDER[a.phase] - MORPH_PHASE_ORDER[b.phase]) ||
		(a.start - b.start) ||
		(a.order - b.order),
	);
	const transitions: MotionMorphTransition[] = [];
	let currentFrom: "original" | string = "original";
	for (let i = 0; i < matched.length; i++) {
		const item = matched[i]!;
		transitions.push({
			index: i,
			phase: item.phase,
			start: item.start,
			from: currentFrom,
			to: item.to,
			endsAtFrom: item.endsAtFrom,
		});
		if (!item.endsAtFrom) currentFrom = item.to;
	}
	return transitions;
}

const INTENSITY_PROPERTIES = new Set([...TRANSFORM_PROPERTIES, "blur"]);

/**
 * Concrete keyframe values of one track for target `index` of `count`: spreads resolved, `intensity` applied to
 * transforms around the rest value (enter: last value, exit and ambient: first value), every value clamped to the
 * property's range. morph and motionPath are left out (they take shapes, not values).
 */
export function resolveTrackValues(track: MotionTrack, index: number, count: number, intensity = 1): Record<string, Array<number | string>> {
	const out: Record<string, Array<number | string>> = {};
	const phase = track.phase ?? "enter";
	for (const [key, raw] of Object.entries(track.properties || {})) {
		if (!own(MOTION_PROPERTIES, key) || !Array.isArray(raw)) continue;
		const spec = MOTION_PROPERTIES[key]!;
		let values = raw.map((v) => resolveSpreadValue(v as MotionValue, index, count));
		if (intensity !== 1 && INTENSITY_PROPERTIES.has(key)) {
			const restRaw = phase === "enter" ? values[values.length - 1] : values[0];
			const rest = typeof restRaw === "number" ? restRaw : parseFloat(String(restRaw));
			values = values.map((v) => {
				if (typeof v === "number") return rest + (v - rest) * intensity;
				const m = LENGTH.exec(v);
				return m && Number.isFinite(rest) ? `${rest + (Number(m[1]) - rest) * intensity}${m[2]}` : v;
			});
		}
		out[key] = values.map((v) => {
			if (typeof v === "number" && spec.min !== undefined && spec.max !== undefined) return Math.min(spec.max, Math.max(spec.min, v));
			const m = typeof v === "string" ? LENGTH.exec(v) : null;
			if (m) { const max = UNIT_RANGE[m[2]!]!; return `${Math.min(max, Math.max(-max, Number(m[1])))}${m[2]}`; }
			return v;
		});
	}
	return out;
}

/** Style keys a layer may carry (the renderer applies only these). */
export function isMotionStyleKey(key: string): boolean {
	return STYLE_KEYS.test(key);
}

/** Compiles a validated declarative MotionLayerMask into a safe CSS clip-path expression (never accesses global DOM). */
export function compileLayerMaskCss(mask: MotionLayerMask): string {
	const ox = Number.isFinite(mask.offsetX) ? mask.offsetX! : 0;
	const oy = Number.isFinite(mask.offsetY) ? mask.offsetY! : 0;
	const exp = Number.isFinite(mask.expand) ? mask.expand! : 0;
	const r2 = (n: number) => Math.round(n * 100) / 100;

	if (mask.shape === "rect") {
		const insetBase = Math.max(0, Math.min(49, 10 - exp));
		const top = r2(Math.max(0, Math.min(98, insetBase + oy)));
		const bottom = r2(Math.max(0, Math.min(98, insetBase - oy)));
		const left = r2(Math.max(0, Math.min(98, insetBase + ox)));
		const right = r2(Math.max(0, Math.min(98, insetBase - ox)));
		if (mask.invert) {
			const x1 = left, x2 = r2(100 - right), y1 = top, y2 = r2(100 - bottom);
			return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${x1}% ${y1}%, ${x2}% ${y1}%, ${x2}% ${y2}%, ${x1}% ${y2}%, ${x1}% ${y1}%)`;
		}
		const corner = Number.isFinite(mask.radius) && mask.radius! > 0 ? ` round ${r2(mask.radius!)}%` : "";
		return `inset(${top}% ${right}% ${bottom}% ${left}%${corner})`;
	}

	if (mask.shape === "circle") {
		const r = r2(Math.max(0, Math.min(100, (mask.radius ?? 45) + exp)));
		const cx = r2(50 + ox), cy = r2(50 + oy);
		if (mask.invert) {
			const pts: string[] = [];
			for (let i = 0; i <= 16; i++) {
				const a = (i * Math.PI * 2) / 16;
				pts.push(`${r2(cx + Math.cos(a) * r)}% ${r2(cy + Math.sin(a) * r)}%`);
			}
			return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${pts.join(", ")})`;
		}
		return `circle(${r}% at ${cx}% ${cy}%)`;
	}

	if (mask.shape === "ellipse") {
		const rx = r2(Math.max(0, Math.min(100, (mask.radius ?? 45) + exp)));
		const ry = r2(Math.max(0, Math.min(100, (mask.radiusY ?? mask.radius ?? 35) + exp)));
		const cx = r2(50 + ox), cy = r2(50 + oy);
		if (mask.invert) {
			const pts: string[] = [];
			for (let i = 0; i <= 16; i++) {
				const a = (i * Math.PI * 2) / 16;
				pts.push(`${r2(cx + Math.cos(a) * rx)}% ${r2(cy + Math.sin(a) * ry)}%`);
			}
			return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${pts.join(", ")})`;
		}
		return `ellipse(${rx}% ${ry}% at ${cx}% ${cy}%)`;
	}

	const rawPts: Array<[number, number]> = Array.isArray(mask.points) && mask.points.length >= 3 ? mask.points : [[50, 0], [100, 50], [50, 100], [0, 50]];
	const shifted = rawPts.map(([px = 0, py = 0]) => `${r2(px + ox)}% ${r2(py + oy)}%`);
	if (mask.invert) {
		return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${shifted.join(", ")}, ${shifted[0]!})`;
	}
	return `polygon(${shifted.join(", ")})`;
}

// ─── JSON Schema (derived from the definitions above; docs/viper-motion/motion.schema.json) ─────

/**
 * JSON Schema of the v2 format, built from the same constants the validator uses, so it cannot drift.
 * It describes shape and ranges; references between parts (ids, groups, labels), budgets and timing are
 * checked only by validateMotionComposition, which stays the authority.
 */
export function buildMotionSchema(): Record<string, unknown> {
	const L = MOTION_LIMITS;
	const id = { type: "string", pattern: SAFE_ID.source };
	const num = (min?: number, max?: number) => ({ type: "number", ...(min !== undefined ? { minimum: min } : {}), ...(max !== undefined ? { maximum: max } : {}) });
	const easeNames = { enum: [...MOTION_EASE_NAMES] };
	const spread = { type: "object", additionalProperties: false, required: ["spread"], properties: { spread: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 }, from: { enum: ["first", "last", "center", "edges", "random"] }, seed: { type: "integer", minimum: 0 } } };
	const propertySchemas: Record<string, unknown> = {};
	for (const [name, spec] of Object.entries(MOTION_PROPERTIES)) {
		const scalar = spec.kind === "number" || spec.kind === "scramble" ? num(spec.min, spec.max)
			: spec.kind === "length" ? { anyOf: [num(spec.min, spec.max), { type: "string", pattern: LENGTH.source }, spread] }
			: spec.kind === "color" ? { type: "string", maxLength: 64 }
			: { type: "string", maxLength: 300 };
		propertySchemas[name] = spec.kind === "morph" ? { type: "object", additionalProperties: false, required: ["to"], properties: { to: id }, description: spec.label }
			: spec.kind === "motionPath" ? { type: "object", additionalProperties: false, required: ["shape"], properties: { shape: id }, description: spec.label }
			: { type: "array", minItems: 2, maxItems: L.keyframes, items: spec.kind === "number" ? { anyOf: [scalar, spread] } : scalar, description: `${spec.label}. Se anima en: ${spec.on.join(", ")}.` };
	}
	const ease = { anyOf: [easeNames, {
		type: "object", required: ["name"], properties: {
			name: { enum: [...MOTION_EASE_NAMES, "spring", "cubicBezier", "steps"] }, overshoot: num(0, 4), amplitude: num(1, 3), period: num(0.1, 2),
			bounce: num(-0.5, 0.9), duration: num(100, 3000), points: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 }, count: { type: "integer", minimum: 1, maximum: 60 },
		}, additionalProperties: false,
	}] };
	const stagger = { type: "object", additionalProperties: false, properties: {
		each: num(0, 6000), start: num(0, 10000), from: { anyOf: [{ enum: ["first", "last", "center", "edges", "random"] }, { type: "integer", minimum: 0, maximum: 1000 }] },
		grid: { anyOf: [{ const: "auto" }, { type: "array", items: { type: "integer", minimum: 1, maximum: 200 }, minItems: 2, maxItems: 2 }] }, axis: { enum: ["x", "y"] },
		reversed: { type: "boolean" }, pattern: { enum: ["alternate", "wave"] }, wave: { type: "object", additionalProperties: false, required: ["amplitude", "frequency"], properties: { amplitude: num(0, 1000), frequency: num(0.1, 8) } },
		ease: { enum: Object.keys(STAGGER_EASES) }, seed: { type: "integer", minimum: 0 },
	} };
	const effectSchemas = Object.entries(MOTION_EFFECTS).map(([name, spec]) => ({
		if: { required: ["effect"], properties: { effect: { const: name } } },
		then: { properties: { phase: { enum: [...spec.phases] }, options: { type: "object", additionalProperties: false, properties: Object.fromEntries(Object.entries(spec.options).map(([k, o]) => [k, o.type === "number" ? { ...num(o.min, o.max), default: o.default, description: o.label } : o.type === "boolean" ? { type: "boolean", default: o.default, description: o.label } : o.choices!.length ? { enum: [...o.choices!], default: o.default, description: o.label } : { ...id, description: o.label }])) } }, not: { required: ["properties"] } },
	}));
	const shape = { type: "object", required: ["id", "kind"], properties: {
		id, kind: { enum: Object.keys(SHAPE_KEYS) }, fill: { type: "string", maxLength: 64 }, stroke: { type: "string", maxLength: 64 }, strokeWidth: num(0, 50), opacity: num(0, 1),
		strokeLinecap: { enum: ["butt", "round", "square"] }, strokeLinejoin: { enum: ["miter", "round", "bevel"] }, dash: { type: "array", maxItems: 8, items: num(0, 10000) },
		x: num(-10000, 10000), y: num(-10000, 10000), width: num(0, 10000), height: num(0, 10000), rx: num(0, 10000), ry: num(0, 10000), cx: num(-10000, 10000), cy: num(-10000, 10000), r: num(0, 10000),
		x1: num(-10000, 10000), y1: num(-10000, 10000), x2: num(-10000, 10000), y2: num(-10000, 10000),
		points: { type: "array", minItems: 2, maxItems: L.polygonPoints, items: { type: "array", items: num(-10000, 10000), minItems: 2, maxItems: 2 } },
		d: { type: "string", maxLength: L.pathChars, pattern: "^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\\s+-]+$" },
	}, additionalProperties: false };
	const trackAt = { anyOf: [num(0, L.durationMs), { type: "object", additionalProperties: false, required: ["label"], properties: { label: { type: "string", pattern: LABEL_ID.source }, offset: num(-30000, 30000) } }] };
	return {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		$id: "https://viper.io/schemas/viper-motion-v2.json",
		title: "Viper Motion — composición (schemaVersion 2)",
		description: "Generado desde server/shared/viperMotionContract.ts. La forma y los rangos están aquí; referencias entre partes, presupuestos y tiempos los comprueba el validador.",
		type: "object", additionalProperties: false,
		required: ["schemaVersion", "name", "compatibleTypes", "durationMs", "layers", "timeline"],
		properties: {
			schemaVersion: { enum: [1, 2] }, name: { type: "string", minLength: 1, maxLength: 80 }, description: { type: "string", maxLength: 280 }, author: { type: "string", maxLength: 80 },
			compatibleTypes: { type: "array", minItems: 1, items: { enum: [...MOTION_TYPES] } }, durationMs: num(0, L.durationMs), speed: num(0.25, 2), intensity: num(0, 1.5),
			params: { type: "object", maxProperties: L.params, propertyNames: { pattern: SAFE_ID.source }, additionalProperties: { type: "object", additionalProperties: false, required: ["type", "label", "value"], properties: { type: { enum: ["color", "font", "number"] }, label: { type: "string", minLength: 1, maxLength: 40 }, value: { anyOf: [{ type: "string" }, { type: "number" }] }, min: { type: "number" }, max: { type: "number" }, step: { type: "number" } } }, description: `Fuentes: ${Object.keys(MOTION_FONTS).join(", ")}.` },
			labels: { type: "object", maxProperties: L.labels, propertyNames: { pattern: LABEL_ID.source }, additionalProperties: num(0, L.durationMs) },
			identity: { type: "object", additionalProperties: false, properties: {
				name: { type: "string", minLength: 1, maxLength: 60 },
				primary: { type: "string", maxLength: 64 }, secondary: { type: "string", maxLength: 64 },
				background: { type: "string", maxLength: 64 }, warning: { type: "string", maxLength: 64 }, success: { type: "string", maxLength: 64 },
				fontDisplay: { enum: Object.keys(MOTION_FONTS) }, fontBody: { enum: Object.keys(MOTION_FONTS) },
				radius: num(0, 64), motionTempo: { enum: ["snappy", "mechanical", "cinematic", "calm"] }, motionIntensity: num(0, 1.5),
			} },
			precomps: { type: "object", maxProperties: L.precomps, propertyNames: { pattern: SAFE_ID.source }, additionalProperties: {
				type: "object", additionalProperties: false, required: ["name", "layers"],
				properties: {
					name: { type: "string", minLength: 1, maxLength: 60 },
					version: { type: "integer", minimum: 1, maximum: 999 },
					params: { type: "object", maxProperties: L.params },
					layers: { type: "array", minItems: 1, maxItems: L.precompLayers, items: { type: "object" } },
					timeline: { type: "array", maxItems: 24, items: { type: "object" } },
				},
			} },
			bindings: { type: "array", maxItems: L.dataBindings, items: {
				type: "object", additionalProperties: false, required: ["id", "source", "targetLayerId", "property"],
				properties: {
					id, source: { enum: [...MOTION_AUTHORIZED_DATA_KEYS] }, targetLayerId: id, property: { enum: [...MOTION_BINDING_PROPERTIES] },
					inMin: num(-1e6, 1e6), inMax: num(-1e6, 1e6), outMin: num(-1e6, 1e6), outMax: num(-1e6, 1e6),
					smoothing: num(0, 0.95), fallback: { anyOf: [{ type: "string", maxLength: 64 }, { type: "number" }] },
					format: { type: "string", maxLength: 60 }, lowColor: { type: "string", maxLength: 64 }, highColor: { type: "string", maxLength: 64 }, threshold: num(-1e6, 1e6),
				},
			} },
			audio: { type: "array", maxItems: 8, items: {
				type: "object", additionalProperties: false, required: ["id", "assetId", "phase"],
				properties: {
					id, assetId: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$" }, phase: { enum: [...MOTION_TRACK_PHASES] },
					at: { ...num(0, L.durationMs), type: "integer" }, volume: num(0, 1), fadeInMs: { ...num(0, 5000), type: "integer" }, fadeOutMs: { ...num(0, 5000), type: "integer" }, trimStartMs: { ...num(0, 30000), type: "integer" }, durationMs: { ...num(50, 30000), type: "integer" }, loop: { type: "boolean" },
				},
			} },
			stateMachine: { type: "object", additionalProperties: false, required: ["initial", "states", "transitions"], properties: {
				initial: id,
				states: { type: "object", maxProperties: L.states, propertyNames: { pattern: SAFE_ID.source }, additionalProperties: {
					type: "object", additionalProperties: false,
					properties: {
						label: { type: "string", maxLength: 40 },
						trackLabel: { type: "string", pattern: LABEL_ID.source },
						layerStyles: { type: "object" },
					},
				} },
				transitions: { type: "array", maxItems: L.stateTransitions, items: {
					type: "object", additionalProperties: false, required: ["from", "to", "onEvent"],
					properties: {
						from: { type: "string", maxLength: 64 }, to: id, onEvent: { enum: [...MOTION_INTERACTIVE_EVENTS] },
						signalName: { type: "string", minLength: 1, maxLength: 48 }, priority: { type: "integer", minimum: -100, maximum: 100 },
						condition: { type: "object", additionalProperties: false, required: ["dataKey", "op", "value"], properties: {
							dataKey: { enum: [...MOTION_AUTHORIZED_DATA_KEYS] }, op: { enum: ["<", "<=", ">", ">=", "==", "!="] },
							value: { anyOf: [{ type: "number" }, { type: "string", maxLength: 64 }] },
						} },
					},
				} },
			} },
			backgroundPreset: { enum: [...MOTION_BACKGROUND_PRESETS] },
			spatialScene: { type: "object", additionalProperties: false, properties: {
				above: { type: "string", description: "Id de una capa 2D: la escena 3D se dibuja justo encima de ella (por defecto, detrás de todo)." },
				lighting: { enum: ["studio", "cool", "warm"] },
				lightingRig: { type: "object", additionalProperties: false, properties: {
					ambientIntensity: num(0, 4), keyIntensity: num(0, 8), fillIntensity: num(0, 40),
					keyPosition: { type: "array", minItems: 3, maxItems: 3, items: num(-20, 20) }, fillPosition: { type: "array", minItems: 3, maxItems: 3, items: num(-20, 20) },
					ambientColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, keyColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, fillColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
				} },
				camera: { type: "object", additionalProperties: false, required: ["position", "target", "fov"], properties: {
					position: { type: "array", minItems: 3, maxItems: 3, items: num(-30, 30) }, target: { type: "array", minItems: 3, maxItems: 3, items: num(-30, 30) }, fov: num(20, 90),
				} },
			} },
			backgroundScene: { type: "object", required: ["layout", "count", "colors"], properties: { layout: { enum: ["orbital", "tunnel", "scatter"] }, colors: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } }, ...Object.fromEntries(Object.entries(BACKGROUND_RANGES).map(([k, [a, b]]) => [k, k === "count" ? { type: "integer", minimum: a, maximum: b } : num(a, b)])) }, additionalProperties: false },
			backgroundTimeline: { type: "array", maxItems: 16, items: { type: "object", additionalProperties: false, required: ["property", "at", "duration"], oneOf: [{ required: ["from", "to"], not: { required: ["values"] } }, { required: ["values"], not: { anyOf: [{ required: ["from"] }, { required: ["to"] }] } }], properties: { property: { enum: Object.keys(BACKGROUND_RANGES).filter((k) => k !== "count") }, at: trackAt, duration: num(0, L.durationMs), from: { type: "number" }, to: { type: "number" }, values: { type: "array", minItems: 2, maxItems: L.keyframes, items: { type: "number" } }, ease, phase: { enum: ["enter", "ambient"] }, alternate: { type: "boolean" } } } },
			layers: { type: "array", maxItems: L.layers, items: { type: "object", required: ["id", "type"], additionalProperties: false, properties: {
				id, type: { enum: [...MOTION_LAYER_TYPES] }, content: { type: "string", maxLength: L.contentLength }, assetId: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$" }, alt: { type: "string", maxLength: 500 }, fit: { enum: ["contain", "cover"] }, anchor: { enum: [...MOTION_ANCHORS] }, keepAspect: { type: "boolean" }, particles: { type: "object", additionalProperties: false, required: ["seed", "lifeMs", "speed", "size", "colors"], properties: { seed: { type: "integer", minimum: 0, maximum: 999999 }, phase: { enum: ["enter", "ambient"] }, burst: { type: "integer", minimum: 0, maximum: 200 }, rate: { type: "number", minimum: 0, maximum: 80 }, startMs: { type: "number", minimum: 0, maximum: L.durationMs }, durationMs: { type: "number", minimum: 0, maximum: L.durationMs }, lifeMs: { type: "number", minimum: 200, maximum: 6000 }, speed: { type: "array", minItems: 2, maxItems: 2, items: { type: "number", minimum: 0, maximum: 400 } }, angle: { type: "number", minimum: -360, maximum: 360 }, spread: { type: "number", minimum: 0, maximum: 360 }, gravity: { type: "number", minimum: -400, maximum: 400 }, size: { type: "array", minItems: 2, maxItems: 2, items: { type: "number", minimum: 1, maximum: 64 } }, colors: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" } }, shape: { enum: [...MOTION_PARTICLE_SHAPES] }, origin: { enum: [...MOTION_PARTICLE_ORIGINS] }, fade: { type: "boolean" } }, description: "Partículas creativas deterministas (semilla) dentro de la capa. Máximo 300 a la vez por capa y 600 en total." }, life: { type: "object", additionalProperties: false, properties: { start: { type: "integer", minimum: 0, maximum: MOTION_LIFE_MAX_MS }, end: { type: "integer", minimum: 0, maximum: MOTION_LIFE_MAX_MS } }, description: "Cuándo existe la capa en el reloj de la composición (ms): oculta antes de start y después de end." },
				x: num(0, 100), y: num(0, 100), width: num(0, 100), height: num(0, 100), action: { enum: [...MOTION_ACTIONS] }, group: id,
				style: { type: "object", propertyNames: { pattern: STYLE_KEYS.source }, additionalProperties: { anyOf: [{ type: "string", maxLength: 200 }, { type: "number" }] } },
				editable: { type: "object", additionalProperties: false, required: ["label"], properties: { label: { type: "string", minLength: 1, maxLength: 40 } } },
				split: { type: "object", additionalProperties: false, required: ["by"], properties: { by: { enum: ["chars", "words", "lines"] }, mask: { type: "boolean" }, clone: { enum: [false, "top", "bottom", "left", "right"] } } },
				folder: { type: "string", minLength: 1, maxLength: 40 },
				colorTag: { enum: [...MOTION_LAYER_COLOR_TAGS] },
				locked: { type: "boolean" },
				hidden: { type: "boolean" },
				mask: { type: "object", additionalProperties: false, required: ["shape"], properties: {
					shape: { enum: ["rect", "circle", "ellipse", "polygon"] }, invert: { type: "boolean" },
					offsetX: num(-100, 100), offsetY: num(-100, 100), expand: num(-50, 50), radius: num(0, 100), radiusY: num(0, 100),
					points: { type: "array", minItems: 3, maxItems: 16, items: { type: "array", minItems: 2, maxItems: 2, items: num(-50, 150) } },
				} },
				trackMatte: { type: "object", additionalProperties: false, required: ["sourceLayerId", "mode"], properties: {
					sourceLayerId: id, mode: { enum: ["alpha", "alphaInverted"] },
				} },
				precompId: id,
				paramOverrides: { type: "object", maxProperties: L.params, propertyNames: { pattern: SAFE_ID.source }, additionalProperties: { anyOf: [{ type: "string", maxLength: 200 }, { type: "number" }] } },
				viewBox: { type: "array", items: num(-10000, 10000), minItems: 4, maxItems: 4 }, shapes: { type: "array", minItems: 1, maxItems: L.shapesPerLayer, items: shape },
				spatial: { type: "object", additionalProperties: false, required: ["primitive", "dimensions", "position", "rotation", "scale", "instances", "material", "lighting"], properties: {
					primitive: { enum: ["box", "sphere", "torus", "cylinder", "cone", "icosahedron", "octahedron", "dodecahedron", "capsule", "plane", "ring", "torusKnot"] },
					dimensions: { type: "array", minItems: 3, maxItems: 3, items: num(0.05, 5) },
					position: { type: "array", minItems: 3, maxItems: 3, items: num(-20, 20) },
					rotation: { type: "array", minItems: 3, maxItems: 3, items: num(-720, 720) },
					scale: { type: "array", minItems: 3, maxItems: 3, items: num(0.01, 8) },
					instances: { type: "object", additionalProperties: false, required: ["count", "radius", "distribution", "staggerMs", "seed"], properties: {
						count: { type: "integer", minimum: 1, maximum: L.spatialInstancesPerLayer }, radius: num(0, 20), distribution: { enum: ["ring", "helix", "line", "grid", "spiral", "sphere", "scatter", "path"] }, path: { type: "array", minItems: 2, maxItems: 16, items: { type: "array", minItems: 3, maxItems: 3, items: num(-50, 50) } }, palette: { type: "object", additionalProperties: false, required: ["colors", "mode"], properties: { colors: { type: "array", minItems: 2, maxItems: 6, items: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } }, mode: { enum: ["cycle", "gradient", "random"] } }, description: "El color por instancia multiplica el material; funciona mejor con un color de material claro." }, staggerMs: { type: "integer", minimum: 0, maximum: 200 }, seed: { type: "integer", minimum: 0, maximum: 2 ** 31 - 1 }, columns: { type: "integer", minimum: 1, maximum: 32 }, spacing: num(0.05, 20), variation: { type: "object", additionalProperties: false, properties: { scale: num(0, 1), rotation: num(0, 180), offset: num(0, 5) } },
					} },
					material: { enum: ["titanium", "ceramic", "cyan", "amber"] }, lighting: { enum: ["studio", "cool", "warm"] },
					pivot: { type: "array", minItems: 3, maxItems: 3, items: num(-20, 20), description: "Origen local de rotación y escala." },
					parent: { type: "string", pattern: SAFE_ID.source, description: `Capa espacial padre; profundidad máxima ${MOTION_SPATIAL_MAX_DEPTH}, sin ciclos.` },
					model: { type: "object", additionalProperties: false, required: ["assetId"], properties: { assetId: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$" }, height: num(0.1, 10), animation: { type: "string", minLength: 1, maxLength: 64 } }, description: `Modelo GLB (recurso MODEL) en lugar de la primitiva; animación muestreada con el reloj. Máximo ${MOTION_LIMITS.spatialModels} por composición, instances.count 1.` },
					extrude: { type: "object", additionalProperties: false, required: ["vectorLayerId", "depth"], properties: { vectorLayerId: id, depth: num(0.02, 4), bevel: num(0, 0.3), size: num(0.5, 20) }, description: "Extruye una capa vectorial de esta composición." },
					materialOptions: { type: "object", additionalProperties: false, properties: { color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, emissive: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, metalness: num(0, 1), roughness: num(0, 1), opacity: num(0, 1), emissiveIntensity: num(0, 3) } },
				} },
				gradients: { type: "array", maxItems: L.gradientsPerLayer, items: { type: "object", additionalProperties: false, required: ["id", "kind", "stops"], properties: { id, kind: { enum: ["linear", "radial"] }, angle: num(0, 360), cx: num(0, 1), cy: num(0, 1), r: num(0, 1), stops: { type: "array", minItems: 2, maxItems: L.gradientStops, items: { type: "array", minItems: 2, maxItems: 2, prefixItems: [{ type: "string", maxLength: 64 }, num(0, 1)] } } } } },
				patterns: { type: "array", maxItems: L.patternsPerLayer, items: { type: "object", additionalProperties: false, required: ["id", "kind", "size", "color"], properties: { id, kind: { enum: ["dots", "lines", "grid"] }, size: num(2, 100), thickness: num(0.5, 20), color: { type: "string", maxLength: 64 }, angle: num(0, 180) } } },
			} } },
			timeline: { type: "array", maxItems: L.tracks, items: { type: "object", additionalProperties: false, required: ["at", "duration"], allOf: effectSchemas, properties: {
				name: { type: "string", maxLength: 60 }, target: id, targets: { type: "array", minItems: 1, maxItems: L.layers, items: id }, group: id,
				segments: { enum: ["chars", "words", "lines"] }, shapes: { anyOf: [{ const: "*" }, { type: "array", minItems: 1, items: id }] },
				at: trackAt,
				duration: num(0, L.durationMs), phase: { enum: [...MOTION_TRACK_PHASES] }, alternate: { type: "boolean" }, loop: { type: "integer", minimum: 0, maximum: L.loops },
				ease, stagger, effect: { enum: Object.keys(MOTION_EFFECTS) }, options: { type: "object" }, editable: { type: "boolean" },
				properties: { type: "object", minProperties: 1, maxProperties: L.propertiesPerTrack, additionalProperties: false, properties: propertySchemas },
				keyframeTimes: { type: "object", minProperties: 1, maxProperties: L.propertiesPerTrack, propertyNames: { enum: Object.keys(MOTION_PROPERTIES) }, additionalProperties: { type: "array", minItems: 2, maxItems: L.keyframes, items: { type: "integer", minimum: 0, maximum: L.durationMs } } },
				segmentEases: { type: "object", minProperties: 1, maxProperties: L.propertiesPerTrack, propertyNames: { enum: Object.keys(MOTION_PROPERTIES) }, additionalProperties: { type: "array", minItems: 1, maxItems: L.keyframes - 1, items: { anyOf: [ease, { type: "null" }] } } },
			} } },
			css: { type: "string", maxLength: L.cssBytes, description: "CSS limitado: ver validateMotionCss." },
		},
	};
}

function isHex6OrRef(value: unknown, composition: any): boolean {
	const literal = typeof value === "string" && COLOR_REF.test(value) ? resolveMotionColorRef(value, composition) : value;
	return typeof literal === "string" && /^#[0-9a-fA-F]{6}$/.test(literal);
}

function validateParticleEmitter(layer: any, at: string, errors: string[], composition: any = {}): number {
	const e = layer.particles;
	if (!MOTION_PARTICLE_LAYER_TYPES.has(layer.type)) { errors.push(`${at}: las partículas van en capas de forma, contenedor, panel, efecto o vector.`); return 0; }
	if (!e || typeof e !== "object" || Array.isArray(e)) { errors.push(`${at}: usa un objeto emisor.`); return 0; }
	const keys = ["seed", "phase", "burst", "rate", "startMs", "durationMs", "lifeMs", "speed", "angle", "spread", "gravity", "size", "colors", "shape", "origin", "fade"];
	for (const key of Object.keys(e)) if (!keys.includes(key)) errors.push(`${at}.${key}: propiedad desconocida.`);
	const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
	const range = (v: unknown, min: number, max: number) => Array.isArray(v) && v.length === 2 && num(v[0], min, max) && num(v[1], min, max) && v[0] <= v[1];
	if (!Number.isInteger(e.seed) || !num(e.seed, 0, 999999)) errors.push(`${at}.seed: entero 0–999999.`);
	if (e.phase !== undefined && e.phase !== "enter" && e.phase !== "ambient") errors.push(`${at}.phase: usa enter o ambient.`);
	if (e.burst !== undefined && (!Number.isInteger(e.burst) || !num(e.burst, 0, 200))) errors.push(`${at}.burst: entero 0–200.`);
	if (e.rate !== undefined && !num(e.rate, 0, 80)) errors.push(`${at}.rate: 0–80 por segundo.`);
	if (!(e.burst > 0) && !(e.rate > 0)) errors.push(`${at}: indica burst o rate.`);
	if (e.startMs !== undefined && !num(e.startMs, 0, MOTION_LIMITS.durationMs)) errors.push(`${at}.startMs: 0–${MOTION_LIMITS.durationMs} ms.`);
	if (e.durationMs !== undefined && !num(e.durationMs, 0, MOTION_LIMITS.durationMs)) errors.push(`${at}.durationMs: 0–${MOTION_LIMITS.durationMs} ms.`);
	if (!num(e.lifeMs, 200, 6000)) errors.push(`${at}.lifeMs: 200–6000 ms.`);
	if (!range(e.speed, 0, 400)) errors.push(`${at}.speed: [mín, máx] entre 0 y 400.`);
	if (e.angle !== undefined && !num(e.angle, -360, 360)) errors.push(`${at}.angle: −360–360 grados.`);
	if (e.spread !== undefined && !num(e.spread, 0, 360)) errors.push(`${at}.spread: 0–360 grados.`);
	if (e.gravity !== undefined && !num(e.gravity, -400, 400)) errors.push(`${at}.gravity: −400–400.`);
	if (!range(e.size, 1, 64)) errors.push(`${at}.size: [mín, máx] entre 1 y 64 px.`);
	if (!Array.isArray(e.colors) || e.colors.length < 1 || e.colors.length > 4 || !e.colors.every((c: unknown) => typeof c === "string" && c !== "transparent" && (SAFE_COLOR.test(c) || resolveMotionColorRef(c, composition) !== null))) errors.push(`${at}.colors: de 1 a 4 colores (#hex, rgb, rgba o var(--vm-parámetro) de un color).`);
	if (e.shape !== undefined && !(MOTION_PARTICLE_SHAPES as readonly unknown[]).includes(e.shape)) errors.push(`${at}.shape: usa ${MOTION_PARTICLE_SHAPES.join(", ")}.`);
	if (e.origin !== undefined && !(MOTION_PARTICLE_ORIGINS as readonly unknown[]).includes(e.origin)) errors.push(`${at}.origin: usa ${MOTION_PARTICLE_ORIGINS.join(", ")}.`);
	if (e.fade !== undefined && typeof e.fade !== "boolean") errors.push(`${at}.fade: usa true o false.`);
	const peak = num(e.lifeMs, 200, 6000) ? particleEmitterPeak(e) : 0;
	if (peak > MOTION_LIMITS.particlesPerLayer) errors.push(`${at}: hasta ${peak} partículas a la vez; el máximo por capa es ${MOTION_LIMITS.particlesPerLayer}. Baja la cantidad o la vida.`);
	return peak;
}
