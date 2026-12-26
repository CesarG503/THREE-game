/** Product decisions kept in one place, so changing one never means touching the screens. */

export type GamesView = "classic" | "discover";
/** What someone without a saved preference sees in the games section. */
export const DEFAULT_GAMES_VIEW: GamesView = "discover";
/** Whether "Publicar en descubrir" starts checked when creating a map. */
export const PUBLISH_NEW_MAPS_BY_DEFAULT = false;

const GAMES_VIEW_KEY = "viper.gamesView";

export function getGamesView(): GamesView {
	try {
		const saved = localStorage.getItem(GAMES_VIEW_KEY);
		if (saved === "classic" || saved === "discover") return saved;
	} catch { /* Storage blocked: the default applies. */ }
	return DEFAULT_GAMES_VIEW;
}

export function setGamesView(view: GamesView): void {
	try { localStorage.setItem(GAMES_VIEW_KEY, view); } catch { /* Only this visit remembers it. */ }
}
