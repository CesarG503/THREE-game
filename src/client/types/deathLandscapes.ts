/**
 * viper.io landscapes a death experience can show behind its HUD: the game's
 * own skyboxes (public/assets/skybox/Cubemap). While the experience plays the
 * real 3D sky of the map is swapped for the chosen one, so camera moves look
 * around it; the map's sky comes back when the player respawns.
 *
 * Data only: ids are whitelisted, so map data can never point the game at an
 * arbitrary URL.
 */

export interface DeathLandscape {
	id: string;
	name: string;
	/** Short mood words for the picker. */
	mood: string;
}

/** Keeps the map's own sky (useful in a phase that undoes an experience-wide landscape). */
export const DEATH_SKY_MAP = "map";

export const DEATH_LANDSCAPES: readonly DeathLandscape[] = [
	{ id: "01", name: "Tormenta gris", mood: "nublado, frío" },
	{ id: "02", name: "Neblina dorada", mood: "luz cálida, suave" },
	{ id: "03", name: "Ocaso brumoso", mood: "sol bajo, sepia" },
	{ id: "04", name: "Día despejado", mood: "azul, brillante" },
	{ id: "05", name: "Nubes altas", mood: "azul, aireado" },
	{ id: "06", name: "Horizonte azul", mood: "limpio, intenso" },
	{ id: "07", name: "Amanecer rosado", mood: "rosa, tranquilo" },
	{ id: "08", name: "Mañana pálida", mood: "claro, sereno" },
	{ id: "09", name: "Franja dorada", mood: "contraste, dorado" },
	{ id: "10", name: "Cielo plomizo", mood: "gris verdoso, quieto" },
	{ id: "11", name: "Noche violeta", mood: "morado, eléctrico" },
	{ id: "12", name: "Crepúsculo oscuro", mood: "oscuro, frío" },
	{ id: "13", name: "Arena y bruma", mood: "polvo, desierto" },
	{ id: "14", name: "Aurora tóxica", mood: "verde neón" },
	{ id: "15", name: "Noche lejana", mood: "negro, sol distante" },
	{ id: "16", name: "Cristal azul", mood: "azul, irreal" },
	{ id: "17", name: "Ocaso magenta", mood: "magenta, dramático" },
	{ id: "18", name: "Tormenta al alba", mood: "nubes densas" },
	{ id: "19", name: "Cielo carmesí", mood: "rojo, peligro" },
	{ id: "20", name: "Neblina blanca", mood: "blanco, mínimo" },
	{ id: "21", name: "Fuego del atardecer", mood: "naranja, épico" },
	{ id: "22", name: "Brasas", mood: "rojo oscuro, ceniza" },
	{ id: "23", name: "Nubes de cuarzo", mood: "rosa, cristalino" },
	{ id: "24", name: "Ámbar suave", mood: "ámbar, calma" },
	{ id: "25", name: "Lavanda", mood: "lila, suave" },
	{ id: "99", name: "Vacío nocturno", mood: "noche, horizonte azul" },
];

const IDS = new Set(DEATH_LANDSCAPES.map((l) => l.id));

/** A valid landscape id, "map", or undefined. */
export function normalizeDeathSky(raw: unknown): string | undefined {
	if (typeof raw !== "string") return undefined;
	const id = raw.trim();
	return id === DEATH_SKY_MAP || IDS.has(id) ? id : undefined;
}

/** Atlas image of a landscape (null for the map's own sky or an unknown id). */
export function deathLandscapeUrl(id: string | undefined): string | null {
	return id && IDS.has(id) ? `/assets/skybox/Cubemap/Cubemap_Sky_${id}-512x512.png` : null;
}

/** Small panorama for pickers (a few KB instead of the ~1 MB atlas). */
export function deathLandscapeThumb(id: string): string {
	return `/assets/skybox/thumbs/sky_${id}.jpg`;
}

export function deathLandscapeName(id: string | undefined): string {
	if (!id || id === DEATH_SKY_MAP) return "Cielo del mapa";
	return DEATH_LANDSCAPES.find((l) => l.id === id)?.name ?? "Cielo del mapa";
}
