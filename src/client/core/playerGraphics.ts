/** What a player gives up to run a heavy map smoothly. It only takes away from what the map asks for, stays on their device and never touches the map. */
export type ShadowLimit = "map" | "low" | "off";
export interface PlayerGraphics { shadows: ShadowLimit; effects: boolean }

const KEY = "viper-player-graphics", ORDER = ["off", "low", "medium", "high"];

export function normalizePlayerGraphics(value: any): PlayerGraphics {
	return { shadows: value?.shadows === "low" || value?.shadows === "off" ? value.shadows : "map", effects: value?.effects !== false };
}

/** The lesser of what the map asks for and what the player accepts. */
export function shadowsFor(map: string | undefined, limit: ShadowLimit): string {
	const asked = ORDER.includes(map!) ? map! : "medium";
	return limit === "map" || ORDER.indexOf(asked) <= ORDER.indexOf(limit) ? asked : limit;
}

export function readPlayerGraphics(): PlayerGraphics {
	try { return normalizePlayerGraphics(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return normalizePlayerGraphics(null); }
}

export function savePlayerGraphics(value: PlayerGraphics) {
	try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* Private windows may refuse: it still holds for this visit. */ }
}
