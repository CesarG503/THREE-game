import { createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { createVpIcon } from "@viper/ui-engine/core";
import {
	GENRE_LABELS, type DiscoverHome, type DiscoverSection, type GameCard, type SearchSort, type SectionId,
} from "../../../../server/shared/platformContract";
import { getAuthDisplayName, type StoredAuthSession } from "../../platform/auth";
import { fetchHome, searchGames } from "../../platform/discover";
import { social } from "../../platform/social";
import { trackMap } from "../../platform/telemetry";
import { createAvatar, initials } from "../platform/avatar";
import { showNotice, stateBlock } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";
import { chooseColumns, createCard, createCover, gameMeta, peoplePlaying, type CardActions } from "./cards";
import { HOME, readPlace, writePlace, type DiscoverPlace } from "./discoverUrl";
import { openGameSheet } from "./GameSheet";
import { createViewSwitch } from "./viewSwitch";

const TITLES: Record<SectionId, string> = {
	continue: "Seguí jugando", friends: "Tus amigos están jugando", favorites: "Tus favoritos", forYou: "Para vos",
	trending: "Lo más jugado de la semana", new: "Recién publicados", more: "Más para explorar", all: "Todos los juegos",
};
const SORTS: Array<[SearchSort, string]> = [["relevance", "Relevancia"], ["new", "Más nuevos"], ["popular", "Más jugados"], ["name", "Nombre"]];
const CARD_WIDTH = 232;
const GAP = 20;
const PAGE = 24;

export interface DiscoverOptions {
	getAuth(): StoredAuthSession | null;
	openAuth(): void;
	openFriends(): void;
	openProfile(): void;
	play(slug: string): void;
	edit(slug: string): void;
	create(): void;
	useClassic(): void;
	/** The place changed: the sidebar shows where the person is. */
	onPlace(place: DiscoverPlace): void;
}

export interface DiscoverView {
	element: HTMLElement;
	go(place: Partial<DiscoverPlace>): void;
	/** Call it after attaching the element: scroll positions are lost while detached. */
	shown(): void;
	/** The account changed: everything personal is asked again. */
	accountChanged(): void;
	readonly query: string;
	dispose(): void;
}

export function createDiscoverView(options: DiscoverOptions): DiscoverView {
	injectVpSystemStyles();
	const element = createElement("main", "vd");
	const scroller = createElement("div", "vd-scroll");
	const homeNode = createElement("div", "vd-page");
	const browseNode = createElement("div", "vd-page");
	scroller.append(homeNode, browseNode);

	let place: DiscoverPlace = readPlace(window.location.search);
	let home: DiscoverHome | null = null;
	let homeRequest: AbortController | null = null;
	let searchRequest: AbortController | null = null;
	let searchKey = "";
	let heroIndex = 0;
	let typing = 0;
	let sheet: { slug: string; pushed: boolean; close(): void } | null = null;
	let syncingSheet = false;
	let friendGames = "";
	const scroll = { home: 0, browse: 0 };
	const seen = new Set<string>();
	const known = new Map<string, GameCard>();
	const grids = new Set<() => void>();

	// ── Top bar ────────────────────────────────────────────────────────────
	const top = createElement("header", "vd-top");
	const form = createElement("form", "vd-search");
	form.setAttribute("role", "search");
	const input = createElement("input", "pf-input");
	input.type = "search";
	input.placeholder = "Buscar juegos o creadores";
	input.setAttribute("aria-label", "Buscar juegos o creadores");
	input.maxLength = 80;
	input.enterKeyHint = "search";
	input.value = place.q;
	form.appendChild(input);
	const search = () => {
		clearTimeout(typing);
		const q = input.value.trim();
		if (q === place.q) return;
		// One history entry per search, not one per key.
		move({ ...place, page: "browse", q, game: null }, place.page === "browse" ? "replace" : "push");
	};
	input.oninput = () => { clearTimeout(typing); typing = window.setTimeout(search, 250); };
	form.onsubmit = (event) => { event.preventDefault(); search(); };

	const friendsButton = createVpButton({
		label: "Amigos",
		variant: "secondary",
		icon: "users",
		className: "vd-friends",
		onClick: () => options.openFriends(),
	});
	const account = createButton("vp-avatar vd-account", "", () => (options.getAuth() ? options.openProfile() : options.openAuth()));
	const paintAccount = () => {
		const auth = options.getAuth();
		account.textContent = auth ? initials(getAuthDisplayName(auth)) : "Entrar";
		account.classList.toggle("vp-avatar", Boolean(auth));
		account.classList.toggle("is-guest", !auth);
		account.setAttribute("aria-label", auth ? `Mi perfil, ${getAuthDisplayName(auth)}` : "Entrar a mi cuenta");
		friendsButton.hidden = !auth;
	};
	const side = createElement("div", "vd-top-side");
	side.append(createViewSwitch("discover", options.useClassic), friendsButton, account);
	top.append(form, side);
	element.append(top, scroller);

	const unsubscribeSocial = social.subscribe((state) => {
		const requests = state.snapshot?.incoming.length ?? 0;
		friendsButton.querySelector(".vd-count")?.remove();
		if (requests) {
			friendsButton.appendChild(createElement("span", "vd-count", String(requests)));
			friendsButton.setAttribute("aria-label", `Amigos, ${requests === 1 ? "1 solicitud nueva" : `${requests} solicitudes nuevas`}`);
		} else friendsButton.removeAttribute("aria-label");
		const next = (state.snapshot?.friends ?? []).filter((friend) => friend.presence.game).map((friend) => `${friend.id}:${friend.presence.game!.slug}:${friend.presence.joinable}`).sort().join("|");
		if (next !== friendGames) { friendGames = next; if (home) void loadHome(); }
	});

	// ── Navigation ─────────────────────────────────────────────────────────
	function move(next: DiscoverPlace, how: "push" | "replace" | "none") {
		if (how !== "none") {
			const url = `${window.location.pathname}${writePlace(next)}`;
			if (url === window.location.pathname + window.location.search) how = "replace";
			window.history[how === "push" ? "pushState" : "replaceState"](null, "", url);
		}
		const changedPage = next.page !== place.page;
		place = next;
		if (document.activeElement !== input) input.value = place.q;
		homeNode.hidden = place.page !== "home";
		browseNode.hidden = place.page !== "browse";
		if (place.page === "browse") void loadBrowse();
		else if (!home && !homeRequest) void loadHome();
		if (changedPage) { layout(); scroller.scrollTop = scroll[place.page]; }
		syncSheet(how === "push");
		options.onPlace(place);
	}
	const onPop = () => { if (element.isConnected) move(readPlace(window.location.search), "none"); };
	window.addEventListener("popstate", onPop);
	scroller.addEventListener("scroll", () => { scroll[place.page] = scroller.scrollTop; }, { passive: true });

	function syncSheet(pushed: boolean) {
		if (sheet?.slug === place.game) return;
		syncingSheet = true;
		sheet?.close();
		sheet = null;
		syncingSheet = false;
		if (!place.game) return;
		const slug = place.game;
		const leave = (go: () => void) => { syncingSheet = true; sheet?.close(); sheet = null; syncingSheet = false; go(); };
		const opened = openGameSheet({
			slug, known: known.get(slug), signedIn: Boolean(options.getAuth()),
			play: (target) => leave(() => options.play(target)),
			edit: (target) => leave(() => options.edit(target)),
			openAuth: () => { closeSheet(); options.openAuth(); },
			onChanged: () => void loadHome(),
			onClose: () => { if (!syncingSheet) closeSheet(); },
		});
		sheet = { slug, pushed, close: opened.close };
	}
	function closeSheet() {
		const closing = sheet;
		if (!closing) return;
		sheet = null;
		syncingSheet = true;
		closing.close();
		syncingSheet = false;
		if (closing.pushed) window.history.back();
		else move({ ...place, game: null }, "replace");
	}

	const actions: CardActions = {
		open: (game) => { known.set(game.slug, game); move({ ...place, game: game.slug }, "push"); },
		play: (game) => options.play(game.slug),
		seen: (game) => { if (!seen.has(game.id)) { seen.add(game.id); trackMap("impression", game.id); } },
	};

	// ── Home ───────────────────────────────────────────────────────────────
	async function loadHome() {
		homeRequest?.abort();
		const request = (homeRequest = new AbortController());
		if (!home) homeNode.replaceChildren(skeleton());
		try {
			const next = await fetchHome(request.signal);
			if (request.signal.aborted) return;
			const current = home?.hero[heroIndex]?.game.id;
			home = next;
			heroIndex = Math.max(0, next.hero.findIndex((item) => item.game.id === current));
			paintHome();
		} catch {
			if (request.signal.aborted || home) return;
			homeNode.replaceChildren(stateBlock("No pudimos cargar los juegos", "Revisá tu conexión y probá de nuevo.", [createButton("pf-btn is-primary", "Reintentar", () => void loadHome())]));
		} finally {
			if (homeRequest === request) homeRequest = null;
		}
	}

	function paintHome() {
		if (!home) return;
		const { hero, sections, total, genres } = home;
		if (!total) {
			homeNode.replaceChildren(stateBlock("Todavía no hay juegos publicados", "El primero puede ser tuyo: armá un mapa y publicalo para que otras personas lo jueguen.", [createButton("pf-btn is-primary", "Crear un mapa", options.create)]));
			return;
		}
		// With a handful of games each one appears once: the featured one above and the rest below.
		const tiny = total <= 4;
		const featured = new Set((tiny ? hero.slice(0, 1) : hero).map((item) => item.game.id));
		const nodes: HTMLElement[] = [];
		if (!options.getAuth()) nodes.push(createElement("p", "vd-welcome", "Juegos hechos por la comunidad. Elegí uno y jugá, no hace falta crear una cuenta."));
		if (hero.length) nodes.push(renderHero(tiny ? hero.slice(0, 1) : hero));
		if (genres.length > 1 && total > 4) {
			const chips = createElement("nav", "vd-genres");
			chips.setAttribute("aria-label", "Explorar por género");
			for (const { genre } of genres) chips.appendChild(createButton("pf-chip", GENRE_LABELS[genre], () => move({ ...HOME, page: "browse", genre }, "push")));
			nodes.push(chips);
		}
		// While the whole catalogue fits below, personal rows would only repeat it: what was played last goes first instead.
		const small = total <= 12;
		const played = small ? sections.find((section) => section.id === "continue")?.games.map((game) => game.id) ?? [] : [];
		const recency = (game: GameCard) => { const index = played.indexOf(game.id); return index < 0 ? played.length : index; };
		for (const section of sections) {
			if (small && (section.id === "continue" || section.id === "favorites")) continue;
			if (section.id === "friends") { const row = renderFriends(section.games); if (row) nodes.push(row); continue; }
			const personal = section.id === "continue" || section.id === "favorites";
			const games = personal || (section.id === "all" && !tiny) ? [...section.games] : section.games.filter((game) => !featured.has(game.id));
			if (small && section.id === "all") games.sort((a, b) => recency(a) - recency(b));
			if (games.length) nodes.push(renderSection({ ...section, games }, tiny));
		}
		if (!hero.length && !sections.length) nodes.push(stateBlock("No queda nada para sugerirte", "Ocultaste todos los juegos publicados. Podés encontrarlos en la búsqueda.", [createButton("pf-btn", "Ver todos los juegos", () => move({ ...HOME, page: "browse" }, "push"))]));
		grids.clear();
		homeNode.replaceChildren(...nodes);
		collectGrids();
		layout();
		if (place.page === "home") scroller.scrollTop = scroll.home;
	}

	function renderHero(items: DiscoverHome["hero"]): HTMLElement {
		const node = createElement("section", "vd-hero");
		node.setAttribute("aria-label", "Destacados");
		const stage = createElement("div", "vd-hero-stage");
		const picks = items.length > 1 ? createElement("div", "vd-picks") : null;
		const paint = () => {
			const { game, text } = items[heroIndex] ?? items[0]!;
			const cover = createCover(game, true);
			const copy = createElement("div", "vd-hero-copy");
			copy.appendChild(createElement("p", "vd-hero-reason", text));
			const title = createElement("h1", `vd-hero-title${game.name.length > 26 ? " is-long" : ""}`, game.name);
			title.dir = "auto";
			copy.appendChild(title);
			if (game.description?.trim()) { const about = createElement("p", "vd-hero-about", game.description.trim()); about.dir = "auto"; copy.appendChild(about); }
			const meta = [gameMeta(game, true), game.playing > 0 ? peoplePlaying(game.playing) : ""].filter(Boolean).join(" · ");
			if (meta) copy.appendChild(createElement("p", "vd-hero-meta", meta));
			const row = createElement("div", "pf-row");
			const play = createButton("pf-btn is-primary vd-play", "Jugar", () => actions.play(game));
			play.prepend(createVpIcon("play", { size: 16 }));
			row.append(play, createButton("pf-btn", "Ver ficha", () => actions.open(game)));
			copy.appendChild(row);
			stage.replaceChildren(cover, copy);
			picks?.querySelectorAll("button").forEach((button, index) => button.setAttribute("aria-pressed", String(index === heroIndex)));
			actions.seen(game);
		};
		items.forEach(({ game }, index) => {
			if (!picks) return;
			const pick = createElement("button", "vd-pick");
			pick.type = "button";
			pick.append(createCover(game, true), createElement("span", "", game.name));
			pick.onclick = () => { heroIndex = index; paint(); };
			picks.appendChild(pick);
		});
		node.appendChild(stage);
		if (picks) node.appendChild(picks);
		paint();
		return node;
	}

	/** Friends first: who is playing, what, and a button that takes you to their room when it can be joined. */
	function renderFriends(games: GameCard[]): HTMLElement | null {
		const friends = (social.state.snapshot?.friends ?? []).filter((friend) => friend.presence.game && games.some((game) => game.slug === friend.presence.game!.slug));
		if (!friends.length) return null;
		const node = createElement("section", "vd-section");
		const head = createElement("div", "vd-section-head");
		head.appendChild(createElement("h2", "", friends.length === 1 ? "Un amigo está jugando" : TITLES.friends));
		if (friends.length > 6) head.appendChild(createButton("pf-link", "Ver todos", options.openFriends));
		const row = createElement("div", "vd-friend-row");
		for (const friend of friends.slice(0, 6)) {
			const game = games.find((item) => item.slug === friend.presence.game!.slug)!;
			const tile = createElement("div", "vd-friend");
			const text = createElement("div", "vd-friend-text");
			const name = createElement("strong", "", friend.displayName);
			name.dir = "auto";
			const who = createElement("div", "vd-friend-who");
			who.append(createAvatar(friend, friend.presence.status), name);
			text.append(who, createButton("pf-link", game.name, () => actions.open(game)));
			const join = createButton("pf-btn is-small", friend.presence.joinable ? "Unirme" : "Sala llena", () => {
				join.disabled = true;
				void social.joinFriend(friend.id).then((room) => options.play(room.slug)).catch((error: unknown) => {
					join.disabled = false;
					showNotice(error instanceof Error ? error.message : "No se pudo entrar.");
				});
			});
			join.disabled = !friend.presence.joinable;
			text.appendChild(join);
			tile.append(createCover(game), text);
			row.appendChild(tile);
		}
		node.append(head, row);
		return node;
	}

	function renderSection(section: DiscoverSection, tiny: boolean): HTMLElement {
		const node = createElement("section", "vd-section");
		const head = createElement("div", "vd-section-head");
		head.appendChild(createElement("h2", "", tiny && section.id === "all" ? "Más juegos" : TITLES[section.id]));
		const sort: SearchSort | null = section.id === "trending" ? "popular" : section.id === "new" ? "new" : section.id === "more" ? "relevance" : null;
		if (sort) head.appendChild(createButton("pf-link", "Ver todos", () => move({ ...HOME, page: "browse", sort }, "push")));
		const grid = createElement("div", "vd-grid");
		for (const game of section.games) grid.appendChild(createCard(game, actions, section.reasons?.[game.id]));
		// Short personal rows and the whole catalogue show everything; the rest keep only complete rows.
		grid.dataset.rows = section.id === "all" ? "" : section.id === "more" ? "3" : "1";
		node.append(head, grid);
		return node;
	}

	// ── Browse and search ──────────────────────────────────────────────────
	const results = createElement("div", "vd-grid");
	const heading = createElement("h1", "vd-browse-title");
	heading.setAttribute("aria-live", "polite");
	const filters = createElement("div", "vd-genres");
	filters.setAttribute("role", "group");
	filters.setAttribute("aria-label", "Género");
	const sortLabel = createElement("label", "vd-sort", "Ordenar por");
	const sortSelect = createElement("select", "pf-input");
	for (const [value, label] of SORTS) sortSelect.add(new Option(label, value));
	sortSelect.onchange = () => move({ ...place, sort: sortSelect.value as SearchSort }, "replace");
	sortLabel.appendChild(sortSelect);
	const bar = createElement("div", "vd-browse-bar");
	bar.append(heading, sortLabel);
	const more = createButton("pf-btn vd-more", "Ver más", () => void loadMore());
	const message = createElement("div");
	browseNode.append(bar, filters, message, results, more);
	let cursor: string | null = null;

	async function loadBrowse() {
		const { q, genre, sort } = place;
		const key = JSON.stringify([q, genre, sort]);
		sortSelect.value = sort;
		if (key === searchKey) return;
		searchKey = key;
		searchRequest?.abort();
		const request = (searchRequest = new AbortController());
		try {
			const found = await searchGames({ q, genre, sort, limit: PAGE }, request.signal);
			if (request.signal.aborted) return;
			cursor = found.nextCursor;
			heading.textContent = q ? (found.total ? `${found.total === 1 ? "1 resultado" : `${found.total} resultados`} para “${q}”` : `Sin resultados para “${q}”`) : genre ? GENRE_LABELS[genre] : sort === "popular" ? "Los más jugados" : sort === "new" ? "Los más nuevos" : "Todos los juegos";
			filters.hidden = found.genres.length < 2;
			filters.replaceChildren(...[null, ...found.genres.map((item) => item.genre)].map((option) => {
				const chip = createButton("pf-chip", option ? GENRE_LABELS[option] : "Todos", () => move({ ...place, genre: option }, "replace"));
				chip.setAttribute("aria-pressed", String(place.genre === option));
				return chip;
			}));
			results.replaceChildren(...found.games.map((game) => createCard(game, actions)));
			message.replaceChildren(...(found.total ? [] : [emptyResults()]));
			scroller.scrollTop = 0;
		} catch {
			if (request.signal.aborted) return;
			searchKey = "";
			cursor = null;
			heading.textContent = "Juegos";
			results.replaceChildren();
			message.replaceChildren(stateBlock("No pudimos buscar", "Revisá tu conexión y probá de nuevo.", [createButton("pf-btn is-primary", "Reintentar", () => void loadBrowse())]));
		}
		layout();
	}

	function emptyResults(): HTMLElement {
		if (place.q || place.genre) return stateBlock("No encontramos juegos así", "Probá con menos palabras o mirá todo el catálogo.", [createButton("pf-btn is-primary", "Ver todos los juegos", () => { input.value = ""; move({ ...HOME, page: "browse" }, "replace"); })]);
		return stateBlock("Todavía no hay juegos publicados", "Armá un mapa y publicalo para que otras personas lo jueguen.", [createButton("pf-btn is-primary", "Crear un mapa", options.create)]);
	}

	async function loadMore() {
		if (!cursor) return;
		const request = searchRequest;
		more.disabled = true;
		try {
			const { q, genre, sort } = place;
			const found = await searchGames({ q, genre, sort, cursor, limit: PAGE }, request?.signal);
			if (request !== searchRequest) return;
			cursor = found.nextCursor;
			results.append(...found.games.map((game) => createCard(game, actions)));
			more.textContent = "Ver más";
		} catch {
			if (request === searchRequest) more.textContent = "No se pudo cargar. Reintentar";
		} finally {
			more.disabled = false;
			layout();
		}
	}

	// ── Columns ────────────────────────────────────────────────────────────
	function collectGrids() {
		for (const grid of homeNode.querySelectorAll<HTMLElement>(".vd-grid")) grids.add(() => fill(grid, Number(grid.dataset.rows) || null));
	}
	function fill(grid: HTMLElement, rows: number | null) {
		const width = grid.clientWidth;
		if (!width) return;
		const cards = [...grid.children] as HTMLElement[];
		const fit = Math.max(1, Math.floor((width + GAP) / (CARD_WIDTH + GAP)));
		const phone = width < 560;
		const columns = phone ? Math.min(2, Math.max(1, cards.length)) : chooseColumns(cards.length, fit, rows !== null);
		grid.style.setProperty("--columns", String(columns));
		grid.classList.toggle("is-wide", !phone && cards.length === 2 && columns === 2);
		const whole = Math.floor(cards.length / columns) * columns;
		const limit = rows === null ? cards.length : Math.min(Math.max(whole, Math.min(cards.length, columns)), columns * (phone ? Math.max(rows, 2) : rows));
		cards.forEach((card, index) => { card.hidden = index >= limit; });
	}
	function layout() {
		// The bar above does not scroll: it leaves the same room for the scrollbar, so both edges line up.
		element.style.setProperty("--scrollbar", `${scroller.offsetWidth - scroller.clientWidth}px`);
		if (place.page === "home") { for (const update of grids) update(); return; }
		const width = results.clientWidth;
		if (!width) return;
		const cards = [...results.children] as HTMLElement[];
		const columns = width < 560 ? 2 : Math.max(2, Math.floor((width + GAP) / (CARD_WIDTH + GAP)));
		results.style.setProperty("--columns", String(columns));
		const shown = cursor ? Math.max(columns, Math.floor(cards.length / columns) * columns) : cards.length;
		cards.forEach((card, index) => { card.hidden = index >= shown; });
		more.hidden = !cursor;
	}
	const resize = new ResizeObserver(() => layout());
	resize.observe(scroller);

	paintAccount();
	homeNode.hidden = place.page !== "home";
	browseNode.hidden = place.page !== "browse";

	return {
		element,
		get query() { return place.q; },
		go: (next) => { input.value = next.q ?? ""; move({ ...HOME, ...next }, "push"); },
		shown() {
			const wanted = readPlace(window.location.search);
			if (!home) void loadHome();
			move(wanted, "none");
			scroller.scrollTop = scroll[place.page];
		},
		accountChanged() { paintAccount(); searchKey = ""; void loadHome(); if (place.page === "browse") void loadBrowse(); },
		dispose() {
			clearTimeout(typing);
			homeRequest?.abort();
			searchRequest?.abort();
			window.removeEventListener("popstate", onPop);
			unsubscribeSocial();
			resize.disconnect();
			syncingSheet = true;
			sheet?.close();
			element.remove();
		},
	};
}

function skeleton(): HTMLElement {
	const node = createElement("div", "vd-skeleton");
	node.setAttribute("role", "status");
	node.setAttribute("aria-label", "Cargando juegos");
	node.append(createElement("span", "vd-skeleton-hero"), ...Array.from({ length: 4 }, () => createElement("span")));
	return node;
}
