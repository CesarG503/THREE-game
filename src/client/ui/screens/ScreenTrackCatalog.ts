/**
 * ScreenTrackCatalog — filtrado y etiquetas en español para la lista
 * "+ Añadir pista…" del modo avanzado de `ScreenPresetEditor`.
 *
 * Criterio de inclusión (módulos que funcionan sin `Game` ni datos de muerte):
 *  - Entran solo módulos del carril `hud` (`category === "hud"`), carril `audio`
 *    (`category === "audio"`), o cuyo `id` empieza por `screen_` o `tr_`.
 *  - Quedan fuera todos los `cam_*`, `char_*` y `fx_*` (dependen de escena 3D/Game).
 *  - También se excluyen módulos HUD que dependen del `Game` o del asesino/muerte:
 *      - `hud_killer_marker`: proyecta la posición 3D del tirador con la cámara del Game.
 *      - `hud_3d_emblem`: requiere `ctx.scene.overlay` 3D (sin Game no renderiza nada).
 *      - `hud_sniper_reticle`: muestra datos del agresor y distancia del disparo.
 *      - `hud_tactical_ribbon`: muestra telemetría de baja ("CAÍDO", "DISPARO LETAL", asesino/arma).
 *      - `hud_action_buttons`: prompts de muerte ("REAPARECER" / "ESPECTADOR") sin acción en pantallas.
 */

import type { DeathModuleCatalogEntry } from "../deathEditor/TrackTimeline";

export interface ScreenTrackCatalogCandidate {
	id: string;
	category?: string;
	lane?: string;
}

/** Módulos del carril HUD que requieren `Game` (3D) o datos de muerte/asesino. */
export const SCREEN_TRACK_EXCLUDED_IDS: ReadonlySet<string> = new Set([
	"hud_killer_marker",
	"hud_3d_emblem",
	"hud_sniper_reticle",
	"hud_tactical_ribbon",
	"hud_action_buttons",
]);

/** Etiquetas en español mostradas en "+ Añadir pista…" dentro del editor de pantallas. */
export const SCREEN_TRACK_LABELS_ES: Readonly<Record<string, string>> = {
	screen_fade: "Fundido de pantalla",
	tr_light_wipe: "Barrido de luz",
	hud_stamped_rank: "Texto estampado elástico",
	hud_cyber_terminal: "Terminal cibernética",
	hud_visor_frame: "Marco de visor táctico",
	audio_tactical_pulse: "Pulso táctico grave",
	audio_pop_celebration: "Fanfarria pop arcade",
	audio_cyber_glitch: "Sintetizador glitch ciber",
};

/** Indica si un módulo puede ejecutarse en una pantalla de carga/transición sin `Game`. */
export function isScreenTrackModuleAllowed(entry: ScreenTrackCatalogCandidate): boolean {
	const id = typeof entry.id === "string" ? entry.id.trim() : "";
	if (!id) return false;
	if (id.startsWith("cam_") || id.startsWith("char_") || id.startsWith("fx_")) return false;
	if (SCREEN_TRACK_EXCLUDED_IDS.has(id)) return false;
	if (id.startsWith("screen_") || id.startsWith("tr_")) return true;
	if (entry.lane) {
		return entry.lane === "hud" || entry.lane === "audio";
	}
	return entry.category === "hud" || entry.category === "audio";
}

/** Devuelve la etiqueta en español para un módulo del editor de pantallas. */
export function getScreenTrackLabel(entry: Pick<DeathModuleCatalogEntry, "id" | "name">): string {
	return SCREEN_TRACK_LABELS_ES[entry.id] ?? entry.name;
}

/**
 * Filtra un catálogo para el editor de pantallas y devuelve copias con el
 * nombre en español, sin mutar las entradas originales del editor de muerte.
 */
export function buildScreenTrackCatalog(
	entries: readonly DeathModuleCatalogEntry[],
): DeathModuleCatalogEntry[] {
	const seen = new Set<string>();
	const result: DeathModuleCatalogEntry[] = [];
	for (const entry of entries) {
		if (!isScreenTrackModuleAllowed(entry) || seen.has(entry.id)) continue;
		seen.add(entry.id);
		result.push({
			...entry,
			name: getScreenTrackLabel(entry),
		});
	}
	return result;
}
