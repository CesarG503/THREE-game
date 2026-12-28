import { STUDIO_WINDOWS, STUDIO_WORKSPACES, type StudioWindowId } from "./dock/studioWindowCatalog";

export type StudioCommandCategory =
	| "Capas"
	| "Animación"
	| "Código"
	| "Ventanas"
	| "Espacio de trabajo"
	| "Historial"
	| "Vista previa"
	| "Archivo";

export type StudioCommandContext = "death" | "loading" | "transition" | "hud";
export type StudioCommandWorkspaceMode = "design" | "animate" | "test";
export type StudioCommandLayoutPreset = "design" | "timeline" | "canvas";
export type StudioCommandPanel = "left" | "right" | "timeline";
export type StudioCommandLeftTab =
	| "home"
	| "experience"
	| "phases"
	| "quick_design"
	| "backgrounds"
	| "layers"
	| "animations"
	| "advanced";

export interface StudioCommandHost {
	context: StudioCommandContext;
	isAdvanced(): boolean;
	hasV2Motion(): boolean;
	selectedLayerId(): string | null;
	addLayer(type: string, name: string, shape?: string): void;
	undo(): void;
	redo(): void;
	canUndo(): boolean;
	canRedo(): boolean;
	duplicateSelected(): void;
	deleteSelected(): void;
	setWorkspace(mode: StudioCommandWorkspaceMode): void;
	openLayerCode(): void;
	openEffects(): void;
	openRepeat(): void;
	openSpatial(): void;
	play(): void;
	pause(): void;
	preview(): void;
	save(): void;
	setLayoutPreset(preset: StudioCommandLayoutPreset): void;
	togglePanel(which: StudioCommandPanel): void;
	setLeftTab(tab: StudioCommandLeftTab): void;
	copyCompositionJson(): void;
	copyAIContext(): Promise<boolean>;
	/** Window system; absent in the simple Studio and the embedded editor. */
	dock?: StudioCommandDockHost | null;
}

export interface StudioCommandDockHost {
	isWindowOpen(id: StudioWindowId): boolean;
	toggleWindow(id: StudioWindowId): void;
	recoverWindows(): number;
	activeWorkspace(): string;
	useWorkspace(id: string): boolean;
	resetWorkspace(): void;
	recompose?: () => void;
	openWindowsMenu(): void;
}

const DOCK_REASON = "Disponible en el Studio avanzado a pantalla completa";

export interface StudioCommand {
	id: string;
	title: string;
	description: string;
	category: StudioCommandCategory;
	keywords?: string[];
	shortcut?: string;
	undoable: boolean;
	confirm?: boolean;
	/** null si está disponible; si no, el motivo en una frase ("Selecciona una capa primero"). */
	unavailableReason(host: StudioCommandHost): string | null;
	run(host: StudioCommandHost): void;
}

export interface StudioCommandSearchResult {
	command: StudioCommand;
	reason: string | null;
}

const NEED_LAYER_REASON = "Selecciona una capa primero";
const NEED_ADVANCED_OR_V2_SHAPES_REASON = "Activa el modo avanzado o Viper Motion para añadir figuras";
const NEED_ADVANCED_OR_V2_EFFECTS_REASON = "Activa el modo avanzado o Viper Motion para añadir efectos";
const NEED_ADVANCED_OR_V2_REPEAT_REASON = "Activa el modo avanzado o Viper Motion para repetir capas";
const NEED_ADVANCED_OR_V2_TIMELINE_REASON = "Activa el modo avanzado o Viper Motion para reproducir la línea de tiempo";
const SAVE_NON_DEATH_REASON = "En Carga y Transición se guarda con «Guardar y aplicar» del editor de pantallas";

function requireLayer(host: StudioCommandHost): string | null {
	return host.selectedLayerId() ? null : NEED_LAYER_REASON;
}

function requireAdvancedOrV2(host: StudioCommandHost, reason: string): string | null {
	return host.isAdvanced() || host.hasV2Motion() ? null : reason;
}

export function createStudioCommands(): StudioCommand[] {
	return [...createBaseCommands(), ...createDockCommands()];
}

/** Window and workspace commands, generated from the window catalog so they never drift. */
function createDockCommands(): StudioCommand[] {
	const needDock = (host: StudioCommandHost) => (host.dock ? null : DOCK_REASON);
	const windows: StudioCommand[] = STUDIO_WINDOWS.map((w) => ({
		id: `window.show.${w.id}`,
		title: `Ventana: ${w.title}`,
		description: `Muestra u oculta la ventana ${w.title}. ${w.description}`,
		category: "Ventanas" as const,
		keywords: ["ventana", "panel", "mostrar", "ocultar", w.title.toLowerCase(), w.id],
		undoable: false,
		unavailableReason: needDock,
		run: (host: StudioCommandHost) => host.dock?.toggleWindow(w.id),
	}));
	const workspaces: StudioCommand[] = STUDIO_WORKSPACES.map((ws) => ({
		id: `workspace.use.${ws.id}`,
		title: `Espacio de trabajo: ${ws.name}`,
		description: ws.description,
		category: "Espacio de trabajo" as const,
		keywords: ["espacio", "workspace", "disposicion", "layout", ws.name.toLowerCase(), ws.id],
		undoable: false,
		unavailableReason: (host: StudioCommandHost) => needDock(host) ?? (host.dock?.activeWorkspace() === ws.id ? "Ya es el espacio activo" : null),
		run: (host: StudioCommandHost) => {
			host.dock?.useWorkspace(ws.id);
		},
	}));
	return [
		...windows,
		{
			id: "window.recover",
			title: "Recuperar ventanas",
			description: "Trae de vuelta ventanas flotantes fuera de la pantalla, sale de maximizar y reabre el lienzo.",
			category: "Ventanas",
			keywords: ["recuperar", "perdida", "fuera", "restaurar", "ventanas"],
			undoable: false,
			unavailableReason: needDock,
			run: (host) => {
				host.dock?.recoverWindows();
			},
		},
		{
			id: "window.recompose",
			title: "Recomponer ventanas",
			description: "Vuelve a la disposición limpia del espacio actual.",
			category: "Ventanas",
			keywords: ["recomponer", "limpiar", "restablecer", "ventanas", "disposicion"],
			undoable: false,
			unavailableReason: needDock,
			run: (host) => host.dock?.recompose?.(),
		},
		{
			id: "window.menu",
			title: "Menú de ventanas y espacios",
			description: "Abre el menú para mostrar ventanas y guardar, duplicar, renombrar o borrar espacios de trabajo.",
			category: "Ventanas",
			keywords: ["menu", "ventanas", "espacios", "guardar disposicion"],
			undoable: false,
			unavailableReason: needDock,
			run: (host) => host.dock?.openWindowsMenu(),
		},
		...workspaces,
		{
			id: "workspace.resetActive",
			title: "Restablecer espacio de trabajo actual",
			description: "Devuelve las ventanas del espacio activo a su disposición original.",
			category: "Espacio de trabajo",
			keywords: ["restablecer", "reset", "original", "espacio"],
			undoable: false,
			unavailableReason: needDock,
			run: (host) => host.dock?.resetWorkspace(),
		},
	];
}

function createBaseCommands(): StudioCommand[] {
	return [
		// --- Capas ---
		{
			id: "layer.addTitle",
			title: "Añadir título",
			description: "Inserta una nueva capa de título en el lienzo.",
			category: "Capas",
			keywords: ["titulo", "title", "heading", "encabezado", "texto", "crear", "nueva capa", "add"],
			undoable: true,
			unavailableReason: () => null,
			run: (host) => host.addLayer("title", "Título"),
		},
		{
			id: "layer.addText",
			title: "Añadir texto",
			description: "Inserta una nueva capa de texto en el lienzo.",
			category: "Capas",
			keywords: ["texto", "text", "parrafo", "label", "etiqueta", "crear", "nueva capa", "add"],
			undoable: true,
			unavailableReason: () => null,
			run: (host) => host.addLayer("text", "Texto"),
		},
		{
			id: "layer.addSquare",
			title: "Añadir cuadrado",
			description: "Inserta una figura cuadrada o rectangular en el lienzo.",
			category: "Capas",
			keywords: ["cuadrado", "rectangulo", "square", "rectangle", "box", "caja", "figura", "forma", "shape"],
			undoable: true,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_SHAPES_REASON),
			run: (host) => host.addLayer("shape", "Cuadrado", "rectangle"),
		},
		{
			id: "layer.addCircle",
			title: "Añadir círculo",
			description: "Inserta una figura circular en el lienzo.",
			category: "Capas",
			keywords: ["circulo", "circle", "oval", "ellipse", "redondo", "figura", "forma", "shape"],
			undoable: true,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_SHAPES_REASON),
			run: (host) => host.addLayer("shape", "Círculo", "circle"),
		},
		{
			id: "layer.addStar",
			title: "Añadir estrella",
			description: "Inserta una figura de estrella en el lienzo.",
			category: "Capas",
			keywords: ["estrella", "star", "figura", "forma", "shape"],
			undoable: true,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_SHAPES_REASON),
			run: (host) => host.addLayer("shape", "Estrella", "star"),
		},
		{
			id: "layer.addHexagon",
			title: "Añadir hexágono",
			description: "Inserta una figura hexagonal en el lienzo.",
			category: "Capas",
			keywords: ["hexagono", "hexagon", "poligono", "polygon", "figura", "forma", "shape"],
			undoable: true,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_SHAPES_REASON),
			run: (host) => host.addLayer("shape", "Hexágono", "hexagon"),
		},
		{
			id: "layer.addButton",
			title: "Añadir botón",
			description: "Inserta un botón de acción en la pantalla de muerte.",
			category: "Capas",
			keywords: ["boton", "button", "accion", "action", "reaparecer", "respawn"],
			undoable: true,
			unavailableReason: (host) =>
				host.context === "death"
					? null
					: "Los botones de acción solo están disponibles en pantallas de muerte",
			run: (host) => host.addLayer("action_button", "Botón"),
		},
		{
			id: "layer.duplicate",
			title: "Duplicar capa",
			description: "Crea una copia de la capa seleccionada.",
			category: "Capas",
			keywords: ["duplicar", "clonar", "copiar", "duplicate", "clone", "layer"],
			shortcut: "Ctrl+D",
			undoable: true,
			unavailableReason: requireLayer,
			run: (host) => host.duplicateSelected(),
		},
		{
			id: "layer.delete",
			title: "Eliminar selección",
			description: "Borra las capas seleccionadas y sus animaciones. Ctrl+Z las recupera.",
			category: "Capas",
			keywords: ["eliminar", "borrar", "quitar", "delete", "remove", "layer"],
			shortcut: "Supr",
			undoable: true,
			unavailableReason: requireLayer,
			run: (host) => host.deleteSelected(),
		},
		{
			id: "layer.repeat",
			title: "Repetir capa…",
			description: "Abre las opciones para repetir o clonar en serie la capa seleccionada.",
			category: "Capas",
			keywords: ["repetir", "repeat", "clonar", "stagger", "instancias", "serie"],
			undoable: true,
			unavailableReason: (host) =>
				requireLayer(host) ?? requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_REPEAT_REASON),
			run: (host) => host.openRepeat(),
		},

		// --- Animación ---
		{
			id: "motion.spatial.open",
			title: "Crear o editar geometría 3D…",
			description: "Abre Spatial Studio para una capa vectorial seleccionada, con vista previa aislada y parámetros validados.",
			category: "Animación",
			keywords: ["spatial", "3d", "geometría", "instancias", "material", "iluminación", "spatial studio"],
			undoable: true,
			unavailableReason: (host) => requireLayer(host) ?? (host.hasV2Motion() ? null : "Activa Viper Motion para crear geometría espacial"),
			run: (host) => host.openSpatial(),
		},
		{
			id: "effect.open",
			title: "Explorar efectos…",
			description: "Abre la biblioteca de efectos y animaciones para la capa seleccionada.",
			category: "Animación",
			keywords: ["efectos", "animacion", "animar", "effects", "motion", "preset", "transicion"],
			undoable: true,
			unavailableReason: (host) =>
				requireLayer(host) ?? requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_EFFECTS_REASON),
			run: (host) => host.openEffects(),
		},

		// --- Vista previa ---
		{
			id: "preview.play",
			title: "Reproducir animación",
			description: "Inicia la reproducción de la secuencia en la línea de tiempo.",
			category: "Vista previa",
			keywords: ["play", "reproducir", "animacion", "timeline", "secuencia"],
			undoable: false,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_TIMELINE_REASON),
			run: (host) => host.play(),
		},
		{
			id: "preview.pause",
			title: "Pausar animación",
			description: "Detiene temporalmente la reproducción de la línea de tiempo.",
			category: "Vista previa",
			keywords: ["pause", "pausar", "detener", "stop", "animacion", "timeline"],
			undoable: false,
			unavailableReason: (host) => requireAdvancedOrV2(host, NEED_ADVANCED_OR_V2_TIMELINE_REASON),
			run: (host) => host.pause(),
		},
		{
			id: "preview.full",
			title: "Previsualizar",
			description: "Reproduce la pantalla real a pantalla completa.",
			category: "Vista previa",
			keywords: ["previsualizar", "preview", "pantalla completa", "fullscreen", "probar"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.preview(),
		},

		// --- Código ---
		{
			id: "code.layer",
			title: "Abrir código de la capa",
			description: "Abre el editor de código JSON y Anime.js de la capa seleccionada.",
			category: "Código",
			keywords: ["codigo", "code", "json", "anime", "capa", "layer", "fragmento"],
			undoable: false,
			unavailableReason: requireLayer,
			run: (host) => host.openLayerCode(),
		},
		{
			id: "code.copyComposition",
			title: "Copiar composición (Motion JSON)",
			description: "Copia al portapapeles el JSON completo de la composición Viper Motion.",
			category: "Código",
			keywords: ["copiar", "copy", "json", "motion", "composicion", "portapapeles", "clipboard", "exportar"],
			undoable: false,
			unavailableReason: (host) =>
				host.hasV2Motion() ? null : "Requiere una composición Viper Motion v2",
			run: (host) => host.copyCompositionJson(),
		},
		{
			id: "ai.copyContext",
			title: "Copiar contexto para IA",
			description: "Copia al portapapeles un resumen compacto y seguro del Studio para pegarlo en ChatGPT, Claude o Codex.",
			category: "Código",
			keywords: ["ia", "ai", "chatgpt", "claude", "codex", "contexto", "copiar"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => {
				void host.copyAIContext();
			},
		},

		// --- Historial ---
		{
			id: "history.undo",
			title: "Deshacer",
			description: "Revierte el último cambio realizado en el Studio.",
			category: "Historial",
			keywords: ["deshacer", "undo", "atras", "revertir", "historial"],
			shortcut: "Ctrl+Z",
			undoable: false,
			unavailableReason: (host) => (host.canUndo() ? null : "No hay cambios para deshacer"),
			run: (host) => host.undo(),
		},
		{
			id: "history.redo",
			title: "Rehacer",
			description: "Vuelve a aplicar el último cambio deshecho.",
			category: "Historial",
			keywords: ["rehacer", "redo", "adelante", "historial"],
			shortcut: "Ctrl+Y",
			undoable: false,
			unavailableReason: (host) => (host.canRedo() ? null : "No hay cambios para rehacer"),
			run: (host) => host.redo(),
		},

		// --- Espacio de trabajo ---
		{
			id: "workspace.design",
			title: "Espacio: Diseñar",
			description: "Cambia al espacio de trabajo de diseño visual.",
			category: "Espacio de trabajo",
			keywords: ["disenar", "design", "workspace", "espacio", "modo"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setWorkspace("design"),
		},
		{
			id: "workspace.animate",
			title: "Espacio: Animar",
			description: "Cambia al espacio de trabajo de animación con la línea de tiempo.",
			category: "Espacio de trabajo",
			keywords: ["animar", "animate", "timeline", "workspace", "espacio", "modo"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setWorkspace("animate"),
		},
		{
			id: "workspace.code",
			title: "Espacio: Código",
			description: "Abre el panel de código de la capa seleccionada, como el botón Código.",
			category: "Espacio de trabajo",
			keywords: ["codigo", "code", "workspace", "espacio", "json", "anime"],
			undoable: false,
			unavailableReason: requireLayer,
			run: (host) => host.openLayerCode(),
		},
		{
			id: "workspace.test",
			title: "Espacio: Probar",
			description: "Cambia al modo de prueba ocultando los paneles laterales.",
			category: "Espacio de trabajo",
			keywords: ["probar", "test", "workspace", "espacio", "modo"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setWorkspace("test"),
		},
		{
			id: "workspace.resetLayout",
			title: "Restablecer distribución",
			description: "Vuelve a la distribución predeterminada de paneles de diseño.",
			category: "Espacio de trabajo",
			keywords: ["restablecer", "reset", "layout", "distribucion", "paneles", "default"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setLayoutPreset("design"),
		},

		// --- Ventanas ---
		{
			id: "window.toggleLayers",
			title: "Alternar panel izquierdo",
			description: "Muestra u oculta el panel lateral izquierdo de herramientas y capas.",
			category: "Ventanas",
			keywords: ["panel", "izquierdo", "capas", "layers", "sidebar", "toggle", "ocultar", "mostrar"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.togglePanel("left"),
		},
		{
			id: "window.toggleInspector",
			title: "Alternar inspector",
			description: "Muestra u oculta el panel derecho de propiedades e inspector.",
			category: "Ventanas",
			keywords: ["inspector", "propiedades", "panel", "derecho", "properties", "toggle", "ocultar", "mostrar"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.togglePanel("right"),
		},
		{
			id: "window.toggleTimeline",
			title: "Alternar línea de tiempo",
			description: "Muestra u oculta el dock inferior de la línea de tiempo.",
			category: "Ventanas",
			keywords: ["timeline", "linea de tiempo", "pistas", "toggle", "ocultar", "mostrar"],
			undoable: false,
			unavailableReason: (host) =>
				host.isAdvanced() ? null : "La línea de tiempo solo está disponible en modo avanzado",
			run: (host) => host.togglePanel("timeline"),
		},
		{
			id: "window.focusCanvas",
			title: "Solo lienzo",
			description: "Oculta los paneles laterales y la línea de tiempo para centrarse en el lienzo.",
			category: "Ventanas",
			keywords: ["lienzo", "canvas", "focus", "solo lienzo", "zen", "ocultar paneles"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setLayoutPreset("canvas"),
		},
		{
			id: "window.backgrounds",
			title: "Abrir pestaña Fondos",
			description: "Abre la pestaña de fondos y entorno en el panel izquierdo.",
			category: "Ventanas",
			keywords: ["fondos", "backgrounds", "escena", "cubos", "entorno", "tab"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setLeftTab("backgrounds"),
		},
		{
			id: "window.layersTab",
			title: "Abrir pestaña Capas",
			description: "Abre la pestaña de capas en el panel izquierdo.",
			category: "Ventanas",
			keywords: ["capas", "layers", "elementos", "tab", "pestana"],
			undoable: false,
			unavailableReason: () => null,
			run: (host) => host.setLeftTab("layers"),
		},

		// --- Archivo ---
		{
			id: "file.save",
			title: "Guardar en el mapa",
			description: "Guarda los cambios actuales de la pantalla en el mapa.",
			category: "Archivo",
			keywords: ["guardar", "save", "mapa", "persistir", "archivo"],
			undoable: false,
			unavailableReason: (host) =>
				host.context === "death" ? null : SAVE_NON_DEATH_REASON,
			run: (host) => host.save(),
		},
	];
}

function normalizeSearchText(text: string): string {
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}

function matchCommandPosition(command: StudioCommand, normalizedQuery: string): { pos: number; fieldRank: number } | null {
	const fields: Array<{ text: string; rank: number }> = [
		{ text: normalizeSearchText(command.title), rank: 0 },
		{ text: normalizeSearchText(command.id), rank: 1 },
		{ text: normalizeSearchText((command.keywords ?? []).join(" ")), rank: 2 },
		{ text: normalizeSearchText(command.description), rank: 3 },
	];

	let best: { pos: number; fieldRank: number } | null = null;
	for (const field of fields) {
		const idx = field.text.indexOf(normalizedQuery);
		if (idx !== -1) {
			if (!best || idx < best.pos || (idx === best.pos && field.rank < best.fieldRank)) {
				best = { pos: idx, fieldRank: field.rank };
			}
		}
	}
	if (best) return best;

	// Multi-token fallback: every whitespace-separated word must match somewhere.
	const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
	if (tokens.length <= 1) return null;

	const combined = fields.map((f) => f.text).join(" ");
	let firstPos = Number.POSITIVE_INFINITY;
	for (const token of tokens) {
		const idx = combined.indexOf(token);
		if (idx === -1) return null;
		if (idx < firstPos) firstPos = idx;
	}
	return { pos: firstPos + 1000, fieldRank: 4 };
}

/**
 * Búsqueda: coincidencia sin acentos ni mayúsculas en title, description, id y keywords;
 * primero las disponibles, luego por posición de la coincidencia.
 */
export function searchStudioCommands(
	commands: StudioCommand[],
	host: StudioCommandHost,
	query: string,
): StudioCommandSearchResult[] {
	const trimmed = query.trim();
	const normalizedQuery = normalizeSearchText(trimmed);

	if (!normalizedQuery) {
		return commands
			.map((command, index) => ({
				command,
				reason: command.unavailableReason(host),
				index,
			}))
			.sort((a, b) => {
				const availA = a.reason === null ? 0 : 1;
				const availB = b.reason === null ? 0 : 1;
				if (availA !== availB) return availA - availB;
				return a.index - b.index;
			})
			.map(({ command, reason }) => ({ command, reason }));
	}

	const scored: Array<{
		command: StudioCommand;
		reason: string | null;
		pos: number;
		fieldRank: number;
		index: number;
	}> = [];

	commands.forEach((command, index) => {
		const match = matchCommandPosition(command, normalizedQuery);
		if (!match) return;
		scored.push({
			command,
			reason: command.unavailableReason(host),
			pos: match.pos,
			fieldRank: match.fieldRank,
			index,
		});
	});

	scored.sort((a, b) => {
		const availA = a.reason === null ? 0 : 1;
		const availB = b.reason === null ? 0 : 1;
		if (availA !== availB) return availA - availB;
		if (a.pos !== b.pos) return a.pos - b.pos;
		if (a.fieldRank !== b.fieldRank) return a.fieldRank - b.fieldRank;
		return a.index - b.index;
	});

	return scored.map(({ command, reason }) => ({ command, reason }));
}

/**
 * Datos serializables (sin funciones) para catálogo/IA:
 * id, title, description, category, shortcut, undoable, confirm, available, reason.
 */
export function describeStudioCommands(
	commands: StudioCommand[],
	host: StudioCommandHost,
): Array<Record<string, unknown>> {
	return commands.map((command) => {
		const reason = command.unavailableReason(host);
		return {
			id: command.id,
			title: command.title,
			description: command.description,
			category: command.category,
			shortcut: command.shortcut ?? null,
			undoable: command.undoable,
			confirm: Boolean(command.confirm),
			available: reason === null,
			reason,
		};
	});
}
