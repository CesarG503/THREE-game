/** Windows and workspaces of the Viper Motion Studio. Pure data: commands, WebMCP and the dock share it. */

export type StudioWindowId = "canvas" | "tools" | "inspector" | "timeline" | "code" | "validation";

export interface StudioWindowDef {
	id: StudioWindowId;
	title: string;
	description: string;
	minWidth: number;
	minHeight: number;
}

/** Every window the Studio offers. Ids are stable: layouts, commands and WebMCP use them. */
export const STUDIO_WINDOWS: readonly StudioWindowDef[] = [
	{ id: "canvas", title: "Lienzo", description: "La composición: seleccionar, mover y redimensionar capas.", minWidth: 320, minHeight: 200 },
	{ id: "tools", title: "Herramientas", description: "Inicio, diseño, fondos, animar, capas y ajustes avanzados.", minWidth: 240, minHeight: 200 },
	{ id: "inspector", title: "Inspector", description: "Propiedades de la selección y Viper Motion · CSS y Anime.js.", minWidth: 260, minHeight: 200 },
	{ id: "timeline", title: "Timeline", description: "Pistas, tiempo, Auto-Key, Dope Sheet y Graph Editor.", minWidth: 360, minHeight: 120 },
	{ id: "code", title: "Código", description: "Código contextual de la capa seleccionada (Motion JSON y equivalente Anime.js).", minWidth: 280, minHeight: 160 },
	{ id: "validation", title: "Validación", description: "Estado del contrato, presupuesto y errores de la composición.", minWidth: 240, minHeight: 100 },
];

export function getStudioWindow(id: string): StudioWindowDef | undefined {
	return STUDIO_WINDOWS.find((w) => w.id === id);
}

export type StudioWorkspaceId = "esencial" | "profesional" | "motion" | "desarrollador" | "direccion" | "enfoque" | "ia";

export interface StudioWorkspaceDef {
	id: StudioWorkspaceId;
	name: string;
	description: string;
}

export const STUDIO_WORKSPACES: readonly StudioWorkspaceDef[] = [
	{ id: "esencial", name: "Esencial", description: "Lienzo amplio con las herramientas a mano. Para empezar." },
	{ id: "profesional", name: "Profesional", description: "Herramientas, lienzo, inspector y timeline." },
	{ id: "motion", name: "Motion Design", description: "Línea de tiempo amplia con el inspector de animación junto al lienzo." },
	{ id: "desarrollador", name: "Desarrollador", description: "Código contextual, validación e inspector (Motion JSON y CSS) junto al lienzo." },
	{ id: "direccion", name: "Dirección artística", description: "Herramientas de diseño y fondos con un lienzo grande." },
	{ id: "enfoque", name: "Enfoque", description: "Solo el lienzo. Las demás ventanas se abren desde Ventanas o Ctrl+K." },
	{ id: "ia", name: "IA y creación asistida", description: "Lienzo, código, validación y estado de WebMCP para trabajar con un agente." },
];

