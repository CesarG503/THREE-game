export type StudioLevelId = "rapido" | "creativo" | "profesional";

export const STUDIO_LEVELS = [
	{ id: "rapido", label: "Rápido", title: "Plantillas, textos y colores." },
	{ id: "creativo", label: "Creativo", title: "Lienzo, capas y animación sin el timeline completo." },
	{ id: "profesional", label: "Profesional", title: "Timeline, inspector, código y validación." },
] as const;

export function levelFor(isAdvanced: boolean, workspaceId: string): StudioLevelId {
	if (!isAdvanced) return "rapido";
	return workspaceId === "esencial" ? "creativo" : "profesional";
}
