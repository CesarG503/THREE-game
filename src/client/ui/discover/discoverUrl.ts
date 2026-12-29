import { GENRES, SEARCH_SORTS, isOneOf, type Genre, type SearchSort } from "../../../../server/shared/platformContract";

export type DiscoverPage = "home" | "browse";
/** Where the person is inside Discover. It lives in the address, so Back, reload and shared links work. */
export interface DiscoverPlace { page: DiscoverPage; q: string; genre: Genre | null; sort: SearchSort; game: string | null }

export const HOME: DiscoverPlace = { page: "home", q: "", genre: null, sort: "relevance", game: null };

export function readPlace(search: string): DiscoverPlace {
	const params = new URLSearchParams(search);
	const q = (params.get("q") ?? "").slice(0, 80);
	const genre = params.get("genero"), sort = params.get("orden");
	return {
		page: params.get("ver") === "juegos" || q || genre ? "browse" : "home",
		q,
		genre: isOneOf(GENRES, genre) ? genre : null,
		sort: isOneOf(SEARCH_SORTS, sort) ? sort : "relevance",
		game: params.get("juego")?.slice(0, 120) || null,
	};
}

export function writePlace(place: DiscoverPlace): string {
	const params = new URLSearchParams();
	if (place.page === "browse") {
		if (place.q) params.set("q", place.q);
		if (place.genre) params.set("genero", place.genre);
		if (place.sort !== "relevance") params.set("orden", place.sort);
		if (!place.q && !place.genre) params.set("ver", "juegos");
	}
	if (place.game) params.set("juego", place.game);
	const query = params.toString();
	return query ? `?${query}` : "";
}
