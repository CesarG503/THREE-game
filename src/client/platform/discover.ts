import type { DiscoverHome, DiscoverSearchResult, FeedbackChoice, GameCard, GameDetail, Genre, SearchSort } from "../../../server/shared/platformContract";
import { apiFetch, getApiBaseUrl } from "./api";

export interface SearchInput { q?: string; genre?: Genre | null; sort?: SearchSort; cursor?: string | null; limit?: number }

export async function fetchHome(signal?: AbortSignal): Promise<DiscoverHome> {
	const home = await apiFetch<DiscoverHome>("/discover/home", { signal });
	return { ...home, hero: home.hero.map((item) => ({ ...item, game: withCover(item.game) })), sections: home.sections.map((section) => ({ ...section, games: section.games.map(withCover) })) };
}

export async function searchGames(input: SearchInput, signal?: AbortSignal): Promise<DiscoverSearchResult> {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(input)) if (value) params.set(key, String(value));
	const result = await apiFetch<DiscoverSearchResult>(`/discover/search?${params}`, { signal });
	return { ...result, games: result.games.map(withCover) };
}

export async function fetchGame(id: string): Promise<GameDetail> {
	return withCover(await apiFetch<GameDetail>(`/games/${encodeURIComponent(id)}`));
}

const mark = (id: string, what: "favorite" | "hidden", on: boolean) =>
	apiFetch<unknown>(`/games/${encodeURIComponent(id)}/${what}`, { method: on ? "PUT" : "DELETE" });
export const setFavorite = (id: string, on: boolean) => mark(id, "favorite", on);
export const setHidden = (id: string, on: boolean) => mark(id, "hidden", on);

export function setFeedback(id: string, choice: FeedbackChoice | null) {
	return apiFetch<unknown>(`/games/${encodeURIComponent(id)}/feedback`, choice ? { method: "PUT", body: JSON.stringify({ choice }) } : { method: "DELETE" });
}

export const forgetPersonalization = () => apiFetch<unknown>("/discover/personalization", { method: "DELETE" });

/** The API may live on another origin: covers served by it need its address. */
function withCover<T extends GameCard>(game: T): T {
	return game.coverUrl?.startsWith("/api/") ? { ...game, coverUrl: getApiBaseUrl().replace(/\/api$/, "") + game.coverUrl } : game;
}
