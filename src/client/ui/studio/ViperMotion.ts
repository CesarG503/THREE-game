import postcss from "postcss";

export type MotionRuntimeContext = "death" | "loading" | "transition";
export const MOTION_RUNTIME_CONTEXTS: readonly MotionRuntimeContext[] = ["death", "loading", "transition"];
export type MotionTrackPhase = "enter" | "ambient" | "exit";

export const MOTION_LIMITS = { cssBytes: 8192, jsonBytes: 32768, layers: 32, tracks: 64, durationMs: 30000 } as const;
export const MOTION_TYPES = ["death", "loading", "transition", "victory", "defeat", "spectator", "intro", "countdown"] as const;
const MOTION_LAYER_TYPES: string[] = ["title", "subtitle", "panel", "divider", "image", "respawn_countdown", "remaining_lives", "killer_info", "stats", "action_button", "text", "shape", "badge", "container", "progress_bar", "killfeed", "effect_overlay"];
const SAFE_ID = /^[a-z][a-z0-9_-]{0,63}$/;
const SAFE_SCOPE = /^#[a-z][a-z0-9_-]{0,63}$/;
const DEFAULT_CSS_SCOPE = "#viper-death-screen";
const SAFE_SELECTOR = /^(?:\[data-element-id="[a-z][a-z0-9_-]{0,63}"\]|\.viper-death-bg(?:-image|-overlay)?)(?:::(?:before|after))?$/;
const SAFE_PROPERTY = /^(?:--vm-[a-z0-9_-]+|color|background|background-color|background-image|font-family|font-size|font-weight|letter-spacing|line-height|text-align|text-transform|width|height|left|right|top|bottom|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow|opacity|transform|transform-origin|clip-path|mask-image|filter|animation|animation-name|animation-duration|animation-delay|animation-timing-function|content)$/;
const FORBIDDEN_VALUE = /(?:url\s*\(|expression\s*\(|@import|javascript:|data:|position\s*:|var\s*\(\s*--(?!vm-))/i;
const SAFE_MOTION_PROPERTY = new Set(["opacity", "translateX", "translateY", "scale", "rotate", "color", "backgroundColor"]);
const SAFE_EASE = new Set(["linear", "inQuad", "outQuad", "inOutQuad", "inCubic", "outCubic", "inOutCubic", "outExpo", "outBack"]);
const MOTION_TRACK_PHASES = new Set<string>(["enter", "ambient", "exit"]);
const DEATH_VARIABLES = new Set(["killer_name", "killer_weapon", "cause", "details", "remaining_lives", "countdown", "title", "message", "accentColor", "damage_dealt", "damage_taken", "distance", "placement", "time_alive", "role", "game_mode", "score", "victim_name", "killer_clan", "headshot", "kill_count", "match_time", "xp_gained"]);
const LOADING_VARIABLES = new Set(["map_name", "mode", "percent", "stage", "progress_label"]);
const TRANSITION_VARIABLES = new Set(["map_name", "from_map", "to_map", "mode"]);
export const MOTION_CONTEXT_VARIABLES: Record<MotionRuntimeContext, ReadonlySet<string>> = {
	death: DEATH_VARIABLES,
	loading: LOADING_VARIABLES,
	transition: TRANSITION_VARIABLES,
};
export const DEATH_ONLY_LAYER_TYPES: ReadonlySet<string> = new Set(["respawn_countdown", "remaining_lives", "killer_info", "killfeed", "stats", "action_button"]);
const SAFE_COLOR = /^(?:#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/;

function validMotionValue(property: string, value: unknown): boolean {
	if (property === "color" || property === "backgroundColor") return typeof value === "string" && value.length <= 64 && SAFE_COLOR.test(value);
	if (typeof value !== "number" || !Number.isFinite(value)) return false;
	if (property === "opacity") return value >= 0 && value <= 1;
	if (property === "scale") return value >= 0 && value <= 5;
	if (property === "rotate") return Math.abs(value) <= 720;
	return Math.abs(value) <= 1000;
}

export interface MotionTrack {
	target: string;
	at: number;
	duration: number;
	properties: Record<string, [number | string, number | string]>;
	ease?: string;
	phase?: MotionTrackPhase;
	alternate?: boolean;
}

export interface MotionBackgroundScene {
	layout: "orbital" | "tunnel" | "scatter";
	count: number;
	colors: string[];
	size: number;
	spread: number;
	depth: number;
	perspective: number;
	positionX: number;
	positionY: number;
	positionZ?: number;
	formation?: number;
	speed: number;
	intensity: number;
	orbit: number;
	cameraX: number;
	cameraY: number;
	rotation: number;
	glow: number;
}

export type MotionBackgroundProperty = "size" | "spread" | "depth" | "perspective" | "positionX" | "positionY" | "positionZ" | "formation" | "speed" | "intensity" | "orbit" | "cameraX" | "cameraY" | "rotation" | "glow";
export interface MotionBackgroundTrack { property: MotionBackgroundProperty; at: number; duration: number; from: number; to: number; ease?: string; }
export const BACKGROUND_RANGES: Record<MotionBackgroundProperty | "count", [number, number]> = {
	count:[1,20], size:[8,100], spread:[0.1,2.5], depth:[0,1200], perspective:[350,1800], positionX:[-50,50], positionY:[-50,50],
	positionZ:[-900,900], formation:[0,1],
	speed:[0,3], intensity:[0,1], orbit:[0,2], cameraX:[-45,45], cameraY:[-45,45], rotation:[-360,360], glow:[0,1],
};

export interface MotionComposition {
	schemaVersion: 1;
	name: string;
	compatibleTypes: string[];
	durationMs: number;
	backgroundPreset?: "bg_3d_vignette" | "bg_proc_competitivo" | "bg_voxel_cubes";
	backgroundScene?: MotionBackgroundScene;
	backgroundTimeline?: MotionBackgroundTrack[];
	layers: Array<{ id: string; type: string; content?: string; assetId?: string; alt?: string; fit?: "contain" | "cover"; x?: number; y?: number; width?: number; height?: number; style?: Record<string, string | number>; action?: string }>;
	timeline: MotionTrack[];
	css?: string;
}

export function validateMotionCss(css: string, scope = DEFAULT_CSS_SCOPE): { css: string; errors: string[] } {
	const errors: string[] = [];
	const safeScope = typeof scope === "string" && SAFE_SCOPE.test(scope) ? scope : DEFAULT_CSS_SCOPE;
	if (new TextEncoder().encode(css).length > MOTION_LIMITS.cssBytes) return { css: "", errors: ["El CSS supera 8 KiB."] };
	let root: postcss.Root;
	try { root = postcss.parse(css); } catch (error) { return { css: "", errors: [String(error)] }; }
	let declarationCount = 0;
	let keyframeCount = 0;
	root.walk((node) => {
		if (node.type === "atrule") {
			const rule = node as postcss.AtRule;
			keyframeCount++;
			if (rule.name !== "keyframes" || !/^vm-[a-z0-9_-]{1,48}$/.test(rule.params)) errors.push(`Regla @${rule.name} no permitida.`);
		} else if (node.type === "rule") {
			const rule = node as postcss.Rule;
			if (rule.parent?.type === "atrule") {
				if (!/^(?:from|to|(?:100|[1-9]?\d)%)$/.test(rule.selector)) errors.push(`Fotograma inválido: ${rule.selector}`);
			} else if (!rule.selectors.every((selector) => SAFE_SELECTOR.test(selector.trim()))) errors.push(`Selector no permitido: ${rule.selector}`);
		} else if (node.type === "decl") {
			const declaration = node as postcss.Declaration;
			declarationCount++;
			if (!SAFE_PROPERTY.test(declaration.prop) || declaration.value.length > 500 || FORBIDDEN_VALUE.test(declaration.value) || /\binfinite\b/i.test(declaration.value)) errors.push(`Propiedad o valor no permitido: ${declaration.prop}`);
		}
	});
	if (declarationCount > 128) errors.push("El CSS supera 128 declaraciones.");
	if (keyframeCount > 16) errors.push("El CSS supera 16 reglas de animación.");
	if (errors.length) return { css: "", errors };
	const animationNames = new Map<string, string>();
	root.walkAtRules("keyframes", rule => { const name = rule.params; rule.params = `${safeScope.slice(1)}-${name}`; animationNames.set(name, rule.params); });
	root.walkDecls(/^(animation|animation-name)$/, decl => { decl.value = decl.value.replace(/\bvm-[a-z0-9_-]+\b/g, name => animationNames.get(name) ?? name); });
	root.walkRules((rule) => { if (rule.parent?.type !== "atrule") rule.selectors = rule.selectors.map((selector) => `${safeScope} ${selector.trim()}`); });
	return { css: root.toString(), errors: [] };
}

/**
 * Compatibility for compositions saved before the current background rules (schemaVersion 1, early cube scenes):
 * - missing positionX / positionY are filled with 0, which is how those scenes were drawn (centred);
 * - more than 20 cubes play as 20, the current limit (measured cost; not raised globally).
 * The input is never modified: the adapted copy is what plays, and `notes` tell the creator what changed.
 * Data saved in history keeps its original values.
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

export function validateMotionJson(input: unknown, options?: { context?: MotionRuntimeContext }): { composition?: MotionComposition; errors: string[]; notes?: string[] } {
	const errors: string[] = [];
	let raw: any;
	try { raw = typeof input === "string" ? JSON.parse(input) : input; } catch { return { errors: ["JSON inválido."] }; }
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { errors: ["La composición debe ser un objeto."] };
	const adapted = adaptLegacyMotionComposition(raw);
	raw = adapted.composition;
	if (new TextEncoder().encode(JSON.stringify(raw)).length > MOTION_LIMITS.jsonBytes) errors.push("El JSON supera 32 KiB: quita capas o CSS que no uses.");
	if (raw.schemaVersion !== 1) errors.push("schemaVersion: debe ser 1.");
	if (typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 80) errors.push("name: escribe un nombre de 1 a 80 caracteres.");
	const validCompatibleTypes = Array.isArray(raw.compatibleTypes) && raw.compatibleTypes.length > 0 && raw.compatibleTypes.every((type: any) => MOTION_TYPES.includes(type));
	if (!validCompatibleTypes) errors.push(`compatibleTypes: usa una lista con al menos uno de: ${MOTION_TYPES.join(", ")}.`);
	if (options?.context && (!Array.isArray(raw.compatibleTypes) || !raw.compatibleTypes.includes(options.context))) {
		errors.push(`La composición no es compatible con ${options.context}.`);
	}
	const declaredContexts: MotionRuntimeContext[] = Array.isArray(raw.compatibleTypes)
		? Array.from(new Set(raw.compatibleTypes.filter((type: unknown): type is MotionRuntimeContext => typeof type === "string" && (MOTION_RUNTIME_CONTEXTS as readonly string[]).includes(type))))
		: [];
	// Compatibility rule: with an explicit context (playback in that screen) the rules of that context apply.
	// Without context (import/save), a composition that declares "death" keeps the death rules it always had;
	// variables must exist in at least one declared runtime context, and death-only layers need "death".
	const playbackContext = options?.context;
	const variableContexts: MotionRuntimeContext[] = playbackContext ? [playbackContext] : declaredContexts;
	const hasNonDeathRuntime = playbackContext
		? playbackContext !== "death"
		: declaredContexts.length > 0 && !declaredContexts.includes("death");
	if (!Number.isFinite(raw.durationMs) || raw.durationMs < 0 || raw.durationMs > MOTION_LIMITS.durationMs) errors.push(`durationMs: usa un número entre 0 y ${MOTION_LIMITS.durationMs} (milisegundos).`);
	if (raw.backgroundPreset !== undefined && !["bg_3d_vignette", "bg_proc_competitivo", "bg_voxel_cubes"].includes(raw.backgroundPreset)) errors.push("backgroundPreset: usa bg_3d_vignette, bg_proc_competitivo o bg_voxel_cubes.");
	if (raw.backgroundScene !== undefined) {
		const scene = raw.backgroundScene;
		if (!scene || typeof scene !== "object" || Array.isArray(scene) || !["orbital","tunnel","scatter"].includes(scene.layout) || !Array.isArray(scene.colors) || scene.colors.length < 1 || scene.colors.length > 6 || scene.colors.some((color: unknown) => typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) || Object.entries(BACKGROUND_RANGES).some(([key,[min,max]]) => (scene[key] === undefined && (key === "positionZ" || key === "formation")) ? false : !Number.isFinite(scene[key]) || scene[key] < min || scene[key] > max) || !Number.isInteger(scene.count)) errors.push("backgroundScene: revisa layout (orbital, tunnel o scatter), colors (1 a 6 colores #rrggbb) y que cada valor esté en su rango.");
		if (raw.backgroundPreset !== "bg_voxel_cubes") errors.push("backgroundScene: requiere \"backgroundPreset\": \"bg_voxel_cubes\".");
	}
	if (raw.backgroundTimeline !== undefined) {
		if (!raw.backgroundScene || !Array.isArray(raw.backgroundTimeline) || raw.backgroundTimeline.length > 16 || raw.backgroundTimeline.some((track: any) => {
			const range = BACKGROUND_RANGES[track?.property as MotionBackgroundProperty];
			return !range || track.property === "count" || !Number.isFinite(track.at) || track.at < 0 || !Number.isFinite(track.duration) || track.duration < 0 || track.at + track.duration > raw.durationMs || !Number.isFinite(track.from) || !Number.isFinite(track.to) || track.from < range[0] || track.from > range[1] || track.to < range[0] || track.to > range[1] || (track.ease !== undefined && !SAFE_EASE.has(track.ease));
		})) errors.push("backgroundTimeline: hasta 16 pistas; cada una con una propiedad del fondo (no count), from/to dentro de su rango y que termine antes de durationMs.");
	}
	// Every message says where (property path), why, and how to fix it.
	if (!Array.isArray(raw.layers) || raw.layers.length > MOTION_LIMITS.layers) errors.push(`layers: usa una lista de hasta ${MOTION_LIMITS.layers} capas.`);
	const ids = new Set<string>();
	(Array.isArray(raw.layers) ? raw.layers : []).forEach((layer: any, index: number) => {
		const at = SAFE_ID.test(layer?.id) ? `layers.${layer.id}` : `layers[${index}]`;
		if (!SAFE_ID.test(layer?.id)) errors.push(`layers[${index}].id: usa minúsculas, números, - o _, empezando por una letra.`);
		else if (ids.has(layer.id)) errors.push(`layers[${index}].id: "${layer.id}" está repetido; cada capa necesita un id distinto.`);
		else ids.add(layer.id);
		if (!MOTION_LAYER_TYPES.includes(layer?.type)) errors.push(`${at}.type: "${String(layer?.type).slice(0, 40)}" no existe. Tipos: ${MOTION_LAYER_TYPES.join(", ")}.`);
		if (hasNonDeathRuntime && (DEATH_ONLY_LAYER_TYPES.has(layer?.type) || layer?.action !== undefined)) {
			errors.push(`${at}: La capa ${layer?.id} solo funciona en pantallas de muerte. Quítala o añade "death" a compatibleTypes.`);
		}
		if (layer?.content !== undefined && (typeof layer.content !== "string" || layer.content.length > 500)) errors.push(`${at}.content: texto de hasta 500 caracteres.`);
		if (layer?.assetId !== undefined && (layer.type !== "image" || typeof layer.assetId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(layer.assetId))) errors.push(`${at}.assetId: usa el identificador de una imagen de la biblioteca.`);
		if (layer?.alt !== undefined && (typeof layer.alt !== "string" || layer.alt.length > 500)) errors.push(`${at}.alt: texto alternativo de hasta 500 caracteres.`);
		if (layer?.fit !== undefined && !["contain", "cover"].includes(layer.fit)) errors.push(`${at}.fit: usa contain o cover.`);
		if (variableContexts.length && typeof layer?.content === "string") {
			for (const match of layer.content.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
				const token = match[1];
				if (!token) continue;
				if (!variableContexts.some((ctx) => MOTION_CONTEXT_VARIABLES[ctx].has(token))) {
					const available = [...new Set(variableContexts.flatMap((ctx) => [...MOTION_CONTEXT_VARIABLES[ctx]]))].map((name) => `{${name}}`).join(", ");
					errors.push(`${at}.content: Variable {${token}} no disponible en ${variableContexts.join(", ")}. Disponibles: ${available || "ninguna"}.`);
				}
			}
		}
		for (const key of ["x", "y", "width", "height"]) if (layer?.[key] !== undefined && (!Number.isFinite(layer[key]) || layer[key] < 0 || layer[key] > 100)) errors.push(`${at}.${key}: usa un porcentaje entre 0 y 100.`);
		if (layer?.action !== undefined && !["respawn", "spectate", "restart", "lobby"].includes(layer.action)) errors.push(`${at}.action: usa respawn, spectate, restart o lobby.`);
		if (layer?.style !== undefined) {
			if (!layer.style || typeof layer.style !== "object" || Array.isArray(layer.style)) errors.push(`${at}.style: usa un objeto { "color": "#fff", … }.`);
			else for (const [key, value] of Object.entries(layer.style)) {
				if (!/^(?:fontSize|fontWeight|fontFamily|color|textAlign|textTransform|letterSpacing|lineHeight|backgroundColor|borderColor|borderWidth|borderRadius|opacity|padding|boxShadow|textShadow|rotation|scaleX|scaleY|gradient|filter|clipPath)$/.test(key)) errors.push(`${at}.style.${key}: propiedad de estilo no admitida; usa el CSS de la composición para otras.`);
				else if ((typeof value !== "string" && typeof value !== "number") || String(value).length > 200 || FORBIDDEN_VALUE.test(String(value))) errors.push(`${at}.style.${key}: usa un texto o número de hasta 200 caracteres, sin url() ni expresiones.`);
			}
		}
	});
	if (!Array.isArray(raw.timeline) || raw.timeline.length > MOTION_LIMITS.tracks) errors.push(`timeline: usa una lista de hasta ${MOTION_LIMITS.tracks} pistas.`);
	(Array.isArray(raw.timeline) ? raw.timeline : []).forEach((track: any, index: number) => {
		const at = `timeline[${index}]`;
		if (!ids.has(track?.target)) errors.push(`${at}.target: "${String(track?.target).slice(0, 64)}" no es el id de ninguna capa.`);
		if (track?.phase !== undefined && (typeof track.phase !== "string" || !MOTION_TRACK_PHASES.has(track.phase))) errors.push(`${at}.phase: usa enter, ambient o exit.`);
		if (track?.alternate !== undefined && typeof track.alternate !== "boolean") errors.push(`${at}.alternate: usa true o false.`);
		if (!Number.isFinite(track?.at) || track.at < 0 || !Number.isFinite(track?.duration) || track.duration < 0) errors.push(`${at}: at y duration son milisegundos iguales o mayores que 0.`);
		else if (track.at + track.duration > raw.durationMs) errors.push(`${at}: termina en ${track.at + track.duration} ms, después de durationMs (${raw.durationMs}). Acorta la pista o alarga la composición.`);
		if (!track?.properties || typeof track.properties !== "object" || Array.isArray(track.properties) || !Object.keys(track.properties).length) errors.push(`${at}.properties: usa un objeto como { "opacity": [0, 1] }.`);
		else for (const [key, value] of Object.entries(track.properties)) {
			if (!SAFE_MOTION_PROPERTY.has(key)) errors.push(`${at}.properties.${key}: no se puede animar. Propiedades: ${[...SAFE_MOTION_PROPERTY].join(", ")}.`);
			else if (!Array.isArray(value) || value.length !== 2 || value.some((v) => !validMotionValue(key, v))) errors.push(`${at}.properties.${key}: usa [desde, hasta] con valores válidos para ${key}.`);
		}
		if (track?.ease !== undefined && !SAFE_EASE.has(track.ease)) errors.push(`${at}.ease: "${String(track.ease).slice(0, 40)}" no existe. Ejemplos: linear, outCubic, inOutSine, outExpo.`);
	});
	if (raw.css !== undefined) errors.push(...(typeof raw.css === "string" ? validateMotionCss(raw.css).errors : ["CSS inválido."]));
	return errors.length ? { errors, notes: adapted.notes } : { composition: raw as MotionComposition, errors: [], notes: adapted.notes };
}

export function formatMotionText(template: string, variables: Record<string, string>): string {
	return template.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_match, name: string) => {
		if (variables && Object.prototype.hasOwnProperty.call(variables, name)) {
			const value = variables[name];
			if (value !== undefined && value !== null) return String(value);
		}
		return "—";
	});
}

export function splitMotionTimeline(timeline: MotionTrack[]): Record<MotionTrackPhase, MotionTrack[]> {
	const result: Record<MotionTrackPhase, MotionTrack[]> = { enter: [], ambient: [], exit: [] };
	for (const track of timeline) {
		const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		result[phase].push(track);
	}
	return result;
}

export function getMotionPhaseDuration(tracks: MotionTrack[]): number {
	let max = 0;
	for (const track of tracks) {
		const end = track.at + track.duration;
		if (Number.isFinite(end) && end > max) max = end;
	}
	return max;
}

export function getMotionInitialValues(tracks: MotionTrack[]): Map<string, Record<string, number | string>> {
	const initial = new Map<string, Record<string, number | string>>();
	for (const track of [...tracks].sort((a, b) => a.at - b.at)) {
		const values = initial.get(track.target) || {};
		for (const [key, pair] of Object.entries(track.properties)) {
			if (!(key in values)) values[key] = pair[0];
		}
		initial.set(track.target, values);
	}
	return initial;
}
