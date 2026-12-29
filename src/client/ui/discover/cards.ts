import { createVpIcon } from "@viper/ui-engine/core";
import { GENRE_LABELS, type GameCard } from "../../../../server/shared/platformContract";
import { hashText, initials } from "../platform/avatar";
import { createElement } from "../platform/dom";

export const PLAY_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>';

export interface CardActions {
	open(game: GameCard): void;
	play(game: GameCard): void;
	seen(game: GameCard): void;
}

/** The game's own cover, or a drawing made from its name. It never borrows an image from another game. */
export function createCover(game: Pick<GameCard, "id" | "name" | "coverUrl">, eager = false): HTMLElement {
	const cover = createElement("span", "vd-cover");
	cover.setAttribute("aria-hidden", "true");
	if (!game.coverUrl) { drawFallback(cover, game); return cover; }
	const image = document.createElement("img");
	image.alt = "";
	image.decoding = "async";
	image.loading = eager ? "eager" : "lazy";
	image.onerror = () => { image.remove(); drawFallback(cover, game); };
	image.src = game.coverUrl;
	cover.appendChild(image);
	return cover;
}

const SMALL_WORDS = new Set("a al con de del e el en la las lo los para por que sin su un una y".split(" "));
/** The first two words that say something: "El faro que nadie visita" is FN, "Laberinto de hielo 3" is LH. */
function coverMark(name: string): string {
	const words = name.split(/[^\p{L}]+/u).filter((word) => word && !SMALL_WORDS.has(word.toLowerCase()));
	return words.length > 1 ? initials(`${words[0]} ${words[1]}`) : initials(words[0] ?? name);
}

function drawFallback(cover: HTMLElement, game: Pick<GameCard, "id" | "name">): void {
	const hash = hashText(game.id);
	cover.classList.add("is-drawn");
	cover.style.setProperty("--hue", String(hash % 360));
	cover.style.setProperty("--shift", `${hash % 47}px`);
	cover.appendChild(createElement("span", "vd-cover-mark", coverMark(game.name)));
}

/** `by` reads "Por Ana" where the name stands alone; under a card the name is enough. */
export function gameMeta(game: GameCard, by = false): string {
	return [game.creator && `${by ? "Por " : ""}${game.creator.displayName}`, game.genre && GENRE_LABELS[game.genre]].filter(Boolean).join(" · ");
}

export const peoplePlaying = (count: number) => `${count} jugando`;

/** Card = one link-like button to the game page plus a separate Play button, never one inside the other. */
export function createCard(game: GameCard, actions: CardActions, reason?: string): HTMLElement {
	const card = createElement("article", "vd-card");
	card.dataset.game = game.id;
	const main = createElement("button", "vd-card-main");
	main.type = "button";
	main.onclick = () => actions.open(game);
	const cover = createCover(game);
	if (game.playing > 0) cover.appendChild(createElement("span", "vd-live", peoplePlaying(game.playing)));
	const name = createElement("span", "vd-card-name", game.name);
	name.dir = "auto";
	const meta = createElement("span", "vd-card-meta", reason ?? gameMeta(game));
	main.append(cover, name, meta);

	const play = createElement("button", "vd-card-play");
	play.type = "button";
	play.appendChild(createVpIcon("play", { size: 18 }));
	play.setAttribute("aria-label", `Jugar ${game.name}`);
	play.onclick = () => actions.play(game);
	card.append(main, play);
	watchSeen(card, () => actions.seen(game));
	return card;
}

const seenCallbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | null = null;
/** Counts a card as shown only when at least half of it was on screen for a second. */
function watchSeen(card: HTMLElement, callback: () => void): void {
	if (typeof IntersectionObserver === "undefined") return;
	const timers = new WeakMap<Element, number>();
	observer ??= new IntersectionObserver((entries) => {
		for (const entry of entries) {
			clearTimeout(timers.get(entry.target));
			if (!entry.isIntersecting) continue;
			timers.set(entry.target, window.setTimeout(() => {
				if (!entry.target.isConnected) return;
				seenCallbacks.get(entry.target)?.();
				observer?.unobserve(entry.target);
			}, 1000));
		}
	}, { threshold: 0.5 });
	seenCallbacks.set(card, callback);
	observer.observe(card);
}

/**
 * How many columns a row needs so it never ends in a hole. `fit` is how many comfortable cards the width takes.
 * With fewer games than that, the cards grow instead of leaving empty space.
 */
export function chooseColumns(count: number, fit: number, trimmed: boolean): number {
	if (fit <= 1 || count <= 0) return Math.max(1, fit);
	// Alone on the page, two games fill the width; in a page with more rows they stay the size of the others.
	if (count <= fit) return trimmed ? Math.max(count, Math.min(fit, Math.ceil(fit / 2))) : Math.max(count, 2);
	if (trimmed) return fit;
	let best = fit, bestHoles = Infinity;
	for (const columns of [fit, fit - 1, fit + 1]) {
		if (columns < 2) continue;
		const holes = (columns - (count % columns)) % columns;
		if (holes < bestHoles) { best = columns; bestHoles = holes; }
	}
	return best;
}
