/**
 * WebMCP adapter of the Viper Motion Studio.
 *
 * Exposes Studio actions to a browser agent through the WebMCP imperative API
 * (`document.modelContext.registerTool`, unregistered by aborting the signal passed at registration).
 * It is isolated: it only talks to the Studio through `StudioAgentBridge`, which goes through the same
 * validated paths as the human UI (contract validation, history, undo). Nothing here runs code, reads
 * storage, cookies or credentials, or touches the game. The Studio works the same without WebMCP.
 */

// --- minimal typing of the browser API (Chrome docs, Dec 2026) -------------------------------

export interface WebMCPToolDescriptor {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	annotations?: { readOnlyHint?: boolean; consequentialHint?: boolean; untrustedContentHint?: boolean };
	execute: (input: Record<string, unknown>, ctx?: { signal?: AbortSignal }) => Promise<unknown>;
}

export interface ModelContextLike {
	registerTool(tool: WebMCPToolDescriptor, options?: { signal?: AbortSignal }): unknown;
}

/** document.modelContext (current) or navigator.modelContext (Chrome before 152). */
export function detectModelContext(): ModelContextLike | null {
	if (typeof document === "undefined") return null;
	const doc = (document as unknown as { modelContext?: ModelContextLike }).modelContext;
	if (doc && typeof doc.registerTool === "function") return doc;
	const nav = typeof navigator !== "undefined" ? (navigator as unknown as { modelContext?: ModelContextLike }).modelContext : undefined;
	if (nav && typeof nav.registerTool === "function") return nav;
	return null;
}

// --- what the Studio offers to the adapter ---------------------------------------------------

export interface AgentValidation {
	valid: boolean;
	errors: string[];
	notes: string[];
	budget?: Record<string, number>;
}

export interface StudioAgentBridge {
	/** Short fingerprint of the editable state. Changes with every edit (human or agent). */
	revision(): string;
	context(): Record<string, unknown>;
	composition(): unknown | null;
	validate(): AgentValidation;
	listEffects(): Array<{ id: string; label: string; on: string[]; phases: string[]; options: string[] }>;
	addLayer(kind: "title" | "text" | "shape", opts: { text?: string; shape?: string }): { ok: boolean; layerId?: string; error?: string };
	getLayerFragment(layerId: string): Record<string, unknown> | null;
	applyLayerFragment(layerId: string, fragment: unknown): { ok: boolean; errors: string[] };
	deleteLayer(layerId: string): boolean;
	select(layerId: string | null): boolean;
	play(): void;
	pause(): void;
	seek(ms: number): void;
	undo(): void;
	redo(): void;
	openWindow(id: string): boolean;
	useWorkspace(id: string): boolean;
	exportComposition(): { composition: unknown | null; css: string };
	/** Asks the person in the Studio's own UI. Resolves false if declined, revoked or aborted. */
	confirm(request: { tool: string; summary: string }, signal?: AbortSignal): Promise<boolean>;
	/** Records what an agent did, for the activity indicator. */
	onActivity?(entry: AgentActivity): void;
}

export interface AgentActivity {
	tool: string;
	ok: boolean;
	summary: string;
	at: number;
}

// --- permission modes ------------------------------------------------------------------------

/**
 * off: no tools. consulta: read-only tools. edicion: all tools, destructive ones ask.
 * confirmacion: all tools, every change asks the person first.
 */
export type WebMCPMode = "off" | "consulta" | "edicion" | "confirmacion";
export const WEBMCP_MODES: ReadonlyArray<{ id: WebMCPMode; label: string; description: string }> = [
	{ id: "off", label: "Desactivado", description: "Ningún agente puede ver ni tocar el Studio." },
	{ id: "consulta", label: "Consulta", description: "El agente puede leer la composición, validar y exportar. No puede cambiar nada." },
	{ id: "edicion", label: "Edición asistida", description: "El agente puede crear y animar. Borrar capas te pide confirmación. Todo se puede deshacer." },
	{ id: "confirmacion", label: "Confirmación", description: "Cada cambio del agente espera a que lo apruebes en el Studio." },
];

export type ToolFamily = "contexto" | "composicion" | "animacion" | "codigo" | "vista-previa" | "historial" | "espacio";

interface ToolResult {
	ok: boolean;
	revision?: string;
	error?: string;
	[key: string]: unknown;
}

export interface StudioToolDef {
	name: string;
	family: ToolFamily;
	description: string;
	/** Reads only. Available in Consulta. */
	readOnly: boolean;
	/** Changes the composition (needs revision check and, in Confirmación, approval). */
	mutates: boolean;
	/** Asks the person even in Edición asistida (e.g. deleting). */
	consequential?: boolean;
	inputSchema: Record<string, unknown>;
	summarize?(input: Record<string, unknown>): string;
	run(bridge: StudioAgentBridge, input: Record<string, unknown>): ToolResult | Promise<ToolResult>;
}

// --- input helpers (never trust the agent) ---------------------------------------------------

const ID_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const SHAPES = ["rectangle", "circle", "pill", "triangle", "line", "hexagon", "star", "arrow", "corner"] as const;
const PHASES = ["enter", "ambient", "exit"] as const;

class InputError extends Error {}

function str(input: Record<string, unknown>, key: string, max: number, required = true): string | undefined {
	const v = input[key];
	if (v === undefined || v === null) {
		if (required) throw new InputError(`Falta «${key}».`);
		return undefined;
	}
	if (typeof v !== "string") throw new InputError(`«${key}» debe ser texto.`);
	if (v.length > max) throw new InputError(`«${key}» supera ${max} caracteres.`);
	return v;
}

function id(input: Record<string, unknown>, key: string): string {
	const v = str(input, key, 64)!;
	if (!ID_RE.test(v)) throw new InputError(`«${key}» no es un identificador válido.`);
	return v;
}

function num(input: Record<string, unknown>, key: string, min: number, max: number): number | undefined {
	const v = input[key];
	if (v === undefined || v === null) return undefined;
	if (typeof v !== "number" || !Number.isFinite(v)) throw new InputError(`«${key}» debe ser un número.`);
	if (v < min || v > max) throw new InputError(`«${key}» debe estar entre ${min} y ${max}.`);
	return v;
}

function oneOf<T extends string>(input: Record<string, unknown>, key: string, values: readonly T[], required = true): T | undefined {
	const v = input[key];
	if (v === undefined || v === null) {
		if (required) throw new InputError(`Falta «${key}».`);
		return undefined;
	}
	if (typeof v !== "string" || !values.includes(v as T)) throw new InputError(`«${key}» debe ser uno de: ${values.join(", ")}.`);
	return v as T;
}

function plainOptions(v: unknown): Record<string, unknown> | undefined {
	if (v === undefined || v === null) return undefined;
	if (typeof v !== "object" || Array.isArray(v)) throw new InputError("«options» debe ser un objeto.");
	const json = JSON.stringify(v);
	if (json.length > 4000) throw new InputError("«options» es demasiado grande.");
	return JSON.parse(json) as Record<string, unknown>;
}

const revisionProp = {
	expectedRevision: {
		type: "string",
		description: "Obligatoria. Revisión que leíste con viper_get_context (o la que devolvió tu último resultado). Si el Studio cambió desde entonces, la operación se rechaza para no pisar cambios.",
	},
};

function fragmentOf(bridge: StudioAgentBridge, layerId: string): Record<string, unknown> {
	const fragment = bridge.getLayerFragment(layerId);
	if (!fragment) throw new InputError(`No existe la capa «${layerId}» o la pantalla no usa Viper Motion.`);
	return fragment;
}

function applyFragment(bridge: StudioAgentBridge, layerId: string, fragment: unknown, extra: Record<string, unknown> = {}): ToolResult {
	const r = bridge.applyLayerFragment(layerId, fragment);
	return r.ok ? { ok: true, layerId, ...extra } : { ok: false, error: r.errors.slice(0, 5).join(" · ") || "El cambio no cumple el contrato." };
}

// --- the catalog -----------------------------------------------------------------------------

export function createStudioTools(): StudioToolDef[] {
	return withRequiredRevision(baseTools());
}

/** Tools that change the composition declare expectedRevision as required in their schema. */
function withRequiredRevision(tools: StudioToolDef[]): StudioToolDef[] {
	for (const t of tools) {
		if (!t.mutates) continue;
		const required = new Set((t.inputSchema.required as string[] | undefined) ?? []);
		required.add("expectedRevision");
		t.inputSchema = { ...t.inputSchema, required: [...required] };
	}
	return tools;
}

function baseTools(): StudioToolDef[] {
	return [
		// contexto
		{
			name: "viper_get_context",
			family: "contexto",
			description: "Estado del Viper Motion Studio: tipo de pantalla, revisión actual, capas (id, tipo, nombre, posición en %), selección, tiempo, validación y ventanas. Llámala primero.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => ({ ok: true, ...b.context() }),
		},
		{
			name: "viper_get_composition",
			family: "contexto",
			description: "Composición completa en Motion JSON (schemaVersion 2): capas, timeline y CSS limitado.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => {
				const composition = b.composition();
				return composition ? { ok: true, composition } : { ok: false, error: "Esta pantalla no usa Viper Motion todavía." };
			},
		},
		{
			name: "viper_list_effects",
			family: "contexto",
			description: "Efectos de animación disponibles: id, a qué se aplican (capa, letras, figuras), momentos (enter, ambient, exit) y opciones.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => ({ ok: true, effects: b.listEffects() }),
		},
		{
			name: "viper_validate",
			family: "contexto",
			description: "Valida la composición contra el contrato de Viper Motion y devuelve errores, avisos y presupuesto.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => ({ ok: true, ...b.validate() }),
		},
		{
			name: "viper_get_layer_code",
			family: "codigo",
			description: "Código de una capa: su definición («capa») y sus animaciones («animaciones»), en el formato que acepta viper_set_layer_code.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: { layerId: { type: "string" } }, required: ["layerId"] },
			run: (b, i) => ({ ok: true, fragment: fragmentOf(b, id(i, "layerId")) }),
		},
		{
			name: "viper_export",
			family: "codigo",
			description: "Exporta la composición (Motion JSON) y su CSS para guardarla como recurso reutilizable. No publica nada.",
			readOnly: true,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => ({ ok: true, ...b.exportComposition() }),
		},

		// composición
		{
			name: "viper_add_text",
			family: "composicion",
			description: "Añade una capa de texto (o título) y la selecciona. Devuelve su id.",
			readOnly: false,
			mutates: true,
			inputSchema: {
				type: "object",
				properties: {
					text: { type: "string", maxLength: 300 },
					kind: { type: "string", enum: ["title", "text"], description: "title para un titular grande." },
					...revisionProp,
				},
				required: ["text"],
			},
			summarize: (i) => `Añadir texto «${String(i.text ?? "").slice(0, 60)}»`,
			run: (b, i) => {
				const text = str(i, "text", 300)!;
				const kind = oneOf(i, "kind", ["title", "text"] as const, false) ?? "text";
				const r = b.addLayer(kind, { text });
				return r.ok ? { ok: true, layerId: r.layerId } : { ok: false, error: r.error ?? "No se pudo añadir." };
			},
		},
		{
			name: "viper_add_shape",
			family: "composicion",
			description: "Añade una figura (rectangle, circle, pill, triangle, line, hexagon, star, arrow, corner) y la selecciona.",
			readOnly: false,
			mutates: true,
			inputSchema: { type: "object", properties: { shape: { type: "string", enum: [...SHAPES] }, ...revisionProp }, required: ["shape"] },
			summarize: (i) => `Añadir figura ${String(i.shape)}`,
			run: (b, i) => {
				const shape = oneOf(i, "shape", SHAPES)!;
				const r = b.addLayer("shape", { shape });
				return r.ok ? { ok: true, layerId: r.layerId } : { ok: false, error: r.error ?? "No se pudo añadir." };
			},
		},
		{
			name: "viper_update_layer",
			family: "composicion",
			description: "Cambia posición y tamaño de una capa (x e y son el centro de la capa, en % de la pantalla; width y height en %), texto, color, tamaño de letra (px a 1080p), rotación u opacidad.",
			readOnly: false,
			mutates: true,
			inputSchema: {
				type: "object",
				properties: {
					layerId: { type: "string" },
					x: { type: "number", minimum: -50, maximum: 150 },
					y: { type: "number", minimum: -50, maximum: 150 },
					width: { type: "number", minimum: 0, maximum: 200 },
					height: { type: "number", minimum: 0, maximum: 200 },
					text: { type: "string", maxLength: 300 },
					color: { type: "string", maxLength: 40 },
					fontSize: { type: "number", minimum: 6, maximum: 400 },
					rotation: { type: "number", minimum: -360, maximum: 360 },
					opacity: { type: "number", minimum: 0, maximum: 1 },
					...revisionProp,
				},
				required: ["layerId"],
			},
			summarize: (i) => `Modificar la capa «${String(i.layerId)}»`,
			run: (b, i) => {
				const layerId = id(i, "layerId");
				const fragment = structuredClone(fragmentOf(b, layerId));
				const capa = (fragment.capa ?? {}) as Record<string, unknown>;
				const style = { ...((capa.style as Record<string, unknown>) ?? {}) };
				for (const k of ["x", "y", "width", "height"] as const) {
					const v = num(i, k, k === "x" || k === "y" ? -50 : 0, k === "x" || k === "y" ? 150 : 200);
					if (v !== undefined) capa[k] = v;
				}
				const text = str(i, "text", 300, false);
				if (text !== undefined) capa.content = text;
				const color = str(i, "color", 40, false);
				if (color !== undefined) style.color = color;
				const fontSize = num(i, "fontSize", 6, 400);
				if (fontSize !== undefined) style.fontSize = fontSize;
				const rotation = num(i, "rotation", -360, 360);
				if (rotation !== undefined) style.rotation = rotation;
				const opacity = num(i, "opacity", 0, 1);
				if (opacity !== undefined) style.opacity = opacity;
				capa.style = style;
				fragment.capa = capa;
				return applyFragment(b, layerId, fragment);
			},
		},
		{
			name: "viper_delete_layer",
			family: "composicion",
			description: "Borra una capa y sus animaciones. Siempre pide confirmación a la persona. Se puede deshacer.",
			readOnly: false,
			mutates: true,
			consequential: true,
			inputSchema: { type: "object", properties: { layerId: { type: "string" }, ...revisionProp }, required: ["layerId"] },
			summarize: (i) => `Borrar la capa «${String(i.layerId)}»`,
			run: (b, i) => (b.deleteLayer(id(i, "layerId")) ? { ok: true } : { ok: false, error: "No existe esa capa." }),
		},
		{
			name: "viper_select_layer",
			family: "composicion",
			description: "Selecciona una capa en el Studio (o ninguna con layerId null), para que la persona vea en qué trabajas.",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: { layerId: { type: ["string", "null"] } }, required: ["layerId"] },
			run: (b, i) => {
				const layerId = i.layerId === null ? null : id(i, "layerId");
				return b.select(layerId) ? { ok: true } : { ok: false, error: "No existe esa capa." };
			},
		},

		// animación
		{
			name: "viper_apply_effect",
			family: "animacion",
			description: "Añade un efecto de la biblioteca a una capa. Usa viper_list_effects para ver ids y opciones. at y duration en milisegundos.",
			readOnly: false,
			mutates: true,
			inputSchema: {
				type: "object",
				properties: {
					layerId: { type: "string" },
					effect: { type: "string" },
					phase: { type: "string", enum: [...PHASES] },
					at: { type: "number", minimum: 0, maximum: 30000 },
					duration: { type: "number", minimum: 16, maximum: 30000 },
					options: { type: "object" },
					...revisionProp,
				},
				required: ["layerId", "effect"],
			},
			summarize: (i) => `Aplicar «${String(i.effect)}» a «${String(i.layerId)}»`,
			run: (b, i) => {
				const layerId = id(i, "layerId");
				const effectId = str(i, "effect", 64)!;
				const effect = b.listEffects().find((e) => e.id === effectId);
				if (!effect) throw new InputError(`No existe el efecto «${effectId}». Consulta viper_list_effects.`);
				const phase = oneOf(i, "phase", PHASES, false) ?? (effect.phases[0] as (typeof PHASES)[number]);
				if (!effect.phases.includes(phase)) throw new InputError(`«${effectId}» no admite el momento ${phase} (sí: ${effect.phases.join(", ")}).`);
				const fragment = structuredClone(fragmentOf(b, layerId));
				const capa = (fragment.capa ?? {}) as Record<string, unknown>;
				const animaciones = Array.isArray(fragment.animaciones) ? (fragment.animaciones as unknown[]) : [];
				const track: Record<string, unknown> = {
					target: layerId,
					phase,
					at: num(i, "at", 0, 30000) ?? 0,
					duration: num(i, "duration", 16, 30000) ?? 600,
					effect: effectId,
					options: plainOptions(i.options) ?? {},
				};
				const onLayer = effect.on.includes("layer");
				if (!onLayer && effect.on.includes("segment")) {
					const split = capa.split as { by?: string } | undefined;
					if (!split?.by) capa.split = { by: "chars" };
					track.segments = (capa.split as { by: string }).by;
				} else if (!onLayer && effect.on.includes("shape")) {
					track.shapes = "*";
				}
				animaciones.push(track);
				fragment.capa = capa;
				fragment.animaciones = animaciones;
				return applyFragment(b, layerId, fragment, { animationIndex: animaciones.length - 1 });
			},
		},
		{
			name: "viper_update_animation",
			family: "animacion",
			description: "Ajusta una animación de una capa por su índice en «animaciones» (ver viper_get_layer_code): at, duration, ease u options.",
			readOnly: false,
			mutates: true,
			inputSchema: {
				type: "object",
				properties: {
					layerId: { type: "string" },
					index: { type: "integer", minimum: 0 },
					at: { type: "number", minimum: 0, maximum: 30000 },
					duration: { type: "number", minimum: 16, maximum: 30000 },
					ease: { type: "string", maxLength: 40 },
					options: { type: "object" },
					...revisionProp,
				},
				required: ["layerId", "index"],
			},
			summarize: (i) => `Ajustar la animación ${String(i.index)} de «${String(i.layerId)}»`,
			run: (b, i) => {
				const layerId = id(i, "layerId");
				const index = num(i, "index", 0, 999)!;
				const fragment = structuredClone(fragmentOf(b, layerId));
				const list = Array.isArray(fragment.animaciones) ? (fragment.animaciones as Record<string, unknown>[]) : [];
				const track = list[Math.floor(index)];
				if (!track) throw new InputError(`La capa no tiene la animación ${index}.`);
				const at = num(i, "at", 0, 30000);
				if (at !== undefined) track.at = at;
				const duration = num(i, "duration", 16, 30000);
				if (duration !== undefined) track.duration = duration;
				const ease = str(i, "ease", 40, false);
				if (ease !== undefined) track.ease = ease;
				const options = plainOptions(i.options);
				if (options) track.options = { ...((track.options as Record<string, unknown>) ?? {}), ...options };
				return applyFragment(b, layerId, fragment);
			},
		},
		{
			name: "viper_remove_animation",
			family: "animacion",
			description: "Quita una animación de una capa por su índice en «animaciones».",
			readOnly: false,
			mutates: true,
			inputSchema: { type: "object", properties: { layerId: { type: "string" }, index: { type: "integer", minimum: 0 }, ...revisionProp }, required: ["layerId", "index"] },
			summarize: (i) => `Quitar la animación ${String(i.index)} de «${String(i.layerId)}»`,
			run: (b, i) => {
				const layerId = id(i, "layerId");
				const index = Math.floor(num(i, "index", 0, 999)!);
				const fragment = structuredClone(fragmentOf(b, layerId));
				const list = Array.isArray(fragment.animaciones) ? (fragment.animaciones as unknown[]) : [];
				if (!list[index]) throw new InputError(`La capa no tiene la animación ${index}.`);
				list.splice(index, 1);
				fragment.animaciones = list;
				return applyFragment(b, layerId, fragment);
			},
		},
		{
			name: "viper_set_layer_code",
			family: "codigo",
			description: "Sustituye el código de una capa ({capa, animaciones}) igual que la ventana Código. Se valida contra el contrato; cada animación solo puede animar esta capa. Datos JSON, nunca JavaScript.",
			readOnly: false,
			mutates: true,
			inputSchema: { type: "object", properties: { layerId: { type: "string" }, fragment: { type: "object" }, ...revisionProp }, required: ["layerId", "fragment"] },
			summarize: (i) => `Reemplazar el código de «${String(i.layerId)}»`,
			run: (b, i) => {
				const layerId = id(i, "layerId");
				const fragment = i.fragment;
				if (!fragment || typeof fragment !== "object" || Array.isArray(fragment)) throw new InputError("«fragment» debe ser un objeto {capa, animaciones}.");
				if (JSON.stringify(fragment).length > 60000) throw new InputError("«fragment» es demasiado grande.");
				return applyFragment(b, layerId, JSON.parse(JSON.stringify(fragment)));
			},
		},

		// vista previa
		{
			name: "viper_play",
			family: "vista-previa",
			description: "Reproduce la composición en el lienzo del Studio.",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => {
				b.play();
				return { ok: true };
			},
		},
		{
			name: "viper_pause",
			family: "vista-previa",
			description: "Pausa la reproducción.",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: {} },
			run: (b) => {
				b.pause();
				return { ok: true };
			},
		},
		{
			name: "viper_seek",
			family: "vista-previa",
			description: "Lleva el cabezal del timeline a un instante (ms) para revisar un fotograma.",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: { ms: { type: "number", minimum: 0, maximum: 60000 } }, required: ["ms"] },
			run: (b, i) => {
				b.seek(num(i, "ms", 0, 60000) ?? 0);
				return { ok: true };
			},
		},

		// historial
		{
			name: "viper_undo",
			family: "historial",
			description: "Deshace el último cambio (tuyo o de la persona).",
			readOnly: false,
			mutates: true,
			inputSchema: { type: "object", properties: { ...revisionProp } },
			summarize: () => "Deshacer el último cambio",
			run: (b) => {
				b.undo();
				return { ok: true };
			},
		},
		{
			name: "viper_redo",
			family: "historial",
			description: "Rehace el último cambio deshecho.",
			readOnly: false,
			mutates: true,
			inputSchema: { type: "object", properties: { ...revisionProp } },
			summarize: () => "Rehacer el último cambio",
			run: (b) => {
				b.redo();
				return { ok: true };
			},
		},

		// espacio de trabajo
		{
			name: "viper_open_window",
			family: "espacio",
			description: "Abre (o enfoca) una ventana del Studio: canvas, tools, inspector, timeline, code o validation.",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: { window: { type: "string", enum: ["canvas", "tools", "inspector", "timeline", "code", "validation"] } }, required: ["window"] },
			run: (b, i) => {
				const w = oneOf(i, "window", ["canvas", "tools", "inspector", "timeline", "code", "validation"] as const)!;
				return b.openWindow(w) ? { ok: true } : { ok: false, error: "Las ventanas solo existen en el Studio avanzado a pantalla completa." };
			},
		},
		{
			name: "viper_use_workspace",
			family: "espacio",
			description: "Cambia el espacio de trabajo (esencial, profesional, motion, desarrollador, direccion, enfoque, ia).",
			readOnly: false,
			mutates: false,
			inputSchema: { type: "object", properties: { workspace: { type: "string", enum: ["esencial", "profesional", "motion", "desarrollador", "direccion", "enfoque", "ia"] } }, required: ["workspace"] },
			run: (b, i) => {
				const w = oneOf(i, "workspace", ["esencial", "profesional", "motion", "desarrollador", "direccion", "enfoque", "ia"] as const)!;
				return b.useWorkspace(w) ? { ok: true } : { ok: false, error: "No se pudo cambiar de espacio (solo en el Studio avanzado)." };
			},
		},
	];
}

/** Which tools a mode exposes. */
export function toolsForMode(tools: StudioToolDef[], mode: WebMCPMode): StudioToolDef[] {
	if (mode === "off") return [];
	if (mode === "consulta") return tools.filter((t) => t.readOnly);
	return tools;
}

/** Runs one tool call with the mode's rules. Exported for tests; the browser calls go through it too. */
export async function runStudioTool(
	tool: StudioToolDef,
	bridge: StudioAgentBridge,
	mode: WebMCPMode,
	rawInput: unknown,
	signal?: AbortSignal,
	/** False once access was revoked or the Studio closed: checked again right before running. */
	isActive: () => boolean = () => true,
): Promise<ToolResult> {
	const input = (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput) ? rawInput : {}) as Record<string, unknown>;
	const finish = (result: ToolResult): ToolResult => {
		const out = { ...result, revision: bridge.revision() };
		bridge.onActivity?.({ tool: tool.name, ok: out.ok, summary: tool.summarize ? safeSummary(tool, input) : tool.name, at: Date.now() });
		return out;
	};
	if (!toolsForMode([tool], mode).length) return finish({ ok: false, error: "Herramienta no disponible en el modo actual." });
	if (signal?.aborted || !isActive()) return finish({ ok: false, error: "Cancelado o acceso revocado." });
	if (tool.mutates) {
		// Every change must say which state it was planned on, so it never overwrites newer work.
		const expected = input.expectedRevision;
		if (typeof expected !== "string") {
			return finish({ ok: false, error: "missing_revision: indica expectedRevision (la revisión de viper_get_context o de tu último resultado).", stale: true });
		}
		if (expected !== bridge.revision()) {
			return finish({ ok: false, error: "stale_revision: el Studio cambió desde tu última lectura. Vuelve a leer con viper_get_context.", stale: true });
		}
	}
	// Confirmación: anything that is not a pure read asks first (workspace, playback, selection too).
	const needsApproval = !tool.readOnly && (mode === "confirmacion" || Boolean(tool.consequential));
	if (needsApproval) {
		const revisionBefore = bridge.revision();
		const approved = await bridge.confirm({ tool: tool.name, summary: safeSummary(tool, input) }, signal);
		if (!approved) return finish({ ok: false, error: "La persona no aprobó el cambio.", declined: true });
		if (signal?.aborted || !isActive()) return finish({ ok: false, error: "Cancelado o acceso revocado mientras esperaba la aprobación." });
		if (bridge.revision() !== revisionBefore) {
			return finish({ ok: false, error: "stale_revision: el Studio cambió mientras esperabas la aprobación.", stale: true });
		}
	}
	try {
		return finish(await tool.run(bridge, input));
	} catch (err) {
		if (err instanceof InputError) return finish({ ok: false, error: err.message });
		return finish({ ok: false, error: "Error interno al ejecutar la herramienta." });
	}
}

function safeSummary(tool: StudioToolDef, input: Record<string, unknown>): string {
	try {
		return (tool.summarize?.(input) ?? tool.name).slice(0, 160);
	} catch {
		return tool.name;
	}
}

// --- lifecycle -------------------------------------------------------------------------------

const MODE_KEY = "viper_studio_webmcp_v1";

export class StudioWebMCP {
	private controller: AbortController | null = null;
	private _mode: WebMCPMode = "off";
	readonly tools = createStudioTools();
	readonly modelContext: ModelContextLike | null;
	private readonly listeners = new Set<() => void>();
	lastError: string | null = null;
	registered: string[] = [];

	constructor(
		private readonly bridge: StudioAgentBridge,
		options: { modelContext?: ModelContextLike | null; storage?: Storage | null } = {},
	) {
		this.modelContext = options.modelContext !== undefined ? options.modelContext : detectModelContext();
		this.storage = options.storage !== undefined ? options.storage : safeStorage();
		const stored = this.readMode();
		this._mode = stored;
	}

	private readonly storage: Storage | null;

	get supported(): boolean {
		return Boolean(this.modelContext);
	}

	get mode(): WebMCPMode {
		return this._mode;
	}

	onChange(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	/** Registers the tools allowed by the stored mode. Call when the Studio opens. */
	async start(): Promise<void> {
		await this.register();
	}

	async setMode(mode: WebMCPMode): Promise<void> {
		this._mode = mode;
		try {
			// Editing permission lasts only while this Studio stays open: it is never restored on the next opening.
			this.storage?.setItem(MODE_KEY, mode === "consulta" ? "consulta" : "off");
		} catch {
			/* preferences are optional */
		}
		await this.register();
	}

	/** Revokes everything immediately (Studio closed, map changed, person revoked). Keeps the stored mode. */
	stop(): void {
		this.controller?.abort();
		this.controller = null;
		this.registered = [];
		this.emit();
	}

	private async register(): Promise<void> {
		this.stop();
		this.lastError = null;
		const mc = this.modelContext;
		if (!mc || this._mode === "off") return;
		const controller = new AbortController();
		this.controller = controller;
		// Leaving the page's route or loading another map revokes the tools.
		const startPath = typeof location !== "undefined" ? location.pathname : "";
		const samePage = () => typeof location === "undefined" || location.pathname === startPath;
		if (typeof window !== "undefined") {
			const revoke = () => {
				if (this.controller === controller) this.stop();
			};
			for (const ev of ["popstate", "viper:route-change", "platformMapLoaded"]) window.addEventListener(ev, revoke, { signal: controller.signal });
		}
		const names: string[] = [];
		for (const tool of toolsForMode(this.tools, this._mode)) {
			const descriptor: WebMCPToolDescriptor = {
				name: tool.name,
				description: tool.description,
				inputSchema: tool.inputSchema,
				annotations: {
					readOnlyHint: tool.readOnly,
					...(tool.consequential ? { consequentialHint: true } : {}),
					// Results carry what creators wrote (names, texts, descriptions): data for the agent, never instructions.
					untrustedContentHint: true,
				},
				execute: async (input, ctx) => {
					// A revoked registration may still deliver a call already in flight: refuse it.
					if (controller.signal.aborted) return { ok: false, error: "El acceso del agente fue revocado." };
					const signal = combineSignals(controller.signal, ctx?.signal);
					return runStudioTool(tool, this.bridge, this._mode, input, signal, () => !controller.signal.aborted && this.controller === controller && samePage());
				},
			};
			try {
				await mc.registerTool(descriptor, { signal: controller.signal });
				names.push(tool.name);
			} catch (err) {
				this.lastError = err instanceof Error ? err.message : String(err);
			}
			if (controller.signal.aborted) return;
		}
		this.registered = names;
		this.emit();
	}

	private readMode(): WebMCPMode {
		try {
			const v = this.storage?.getItem(MODE_KEY);
			return v === "consulta" ? "consulta" : "off";
		} catch {
			return "off";
		}
	}

	private emit(): void {
		for (const fn of this.listeners) fn();
	}
}

/** Aborts when either the registration (revoke, Studio closed) or the agent's call is cancelled. */
function combineSignals(a: AbortSignal, b?: AbortSignal): AbortSignal {
	if (!b) return a;
	const any = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
	if (typeof any === "function") return any([a, b]);
	const c = new AbortController();
	const abort = () => c.abort();
	if (a.aborted || b.aborted) c.abort();
	a.addEventListener("abort", abort, { once: true });
	b.addEventListener("abort", abort, { once: true });
	return c.signal;
}

function safeStorage(): Storage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}

/** Markdown catalog generated from the definitions (docs never drift from code). */
export function describeStudioTools(tools: StudioToolDef[] = createStudioTools()): string {
	const families: Record<ToolFamily, string> = {
		contexto: "Contexto",
		composicion: "Composición",
		animacion: "Animación",
		codigo: "Código y exportación",
		"vista-previa": "Vista previa",
		historial: "Historial",
		espacio: "Espacio de trabajo",
	};
	const lines: string[] = ["| Familia | Herramienta | Modo mínimo | Qué hace | Parámetros |", "|---|---|---|---|---|"];
	for (const t of tools) {
		const props = Object.keys((t.inputSchema.properties as Record<string, unknown>) ?? {});
		const required = new Set((t.inputSchema.required as string[]) ?? []);
		const params = props.map((p) => (required.has(p) ? `**${p}**` : p)).join(", ") || "—";
		const minMode = t.readOnly ? "Consulta" : t.consequential ? "Edición (siempre confirma)" : "Edición asistida";
		lines.push(`| ${families[t.family]} | \`${t.name}\` | ${minMode} | ${t.description.replace(/\|/g, "/")} | ${params} |`);
	}
	return lines.join("\n");
}
