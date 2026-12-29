import { createVpIcon } from "@viper/ui-engine/core";
import {
	CONTENT_RATING_LABELS, DIFFICULTY_LABELS, FEEDBACK_CHOICES, FEEDBACK_LABELS, LANGUAGE_LABELS, PLAY_MODE_LABELS,
	type FeedbackChoice, type GameCard, type GameDetail,
} from "../../../../server/shared/platformContract";
import { fetchGame, setFavorite, setFeedback, setHidden } from "../../platform/discover";
import { trackMap } from "../../platform/telemetry";
import { createAvatar } from "../platform/avatar";
import { closeButton, openDialog, showNotice, stateBlock } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";
import { openReportDialog } from "../social/ReportDialog";
import { createCover, gameMeta, peoplePlaying } from "./cards";

export interface GameSheetOptions {
	slug: string;
	/** What the card already knows, so the page paints at once. */
	known?: GameCard;
	signedIn: boolean;
	play(slug: string): void;
	edit(slug: string): void;
	openAuth(): void;
	/** Something that changes the lists: favourite or hidden. */
	onChanged(): void;
	onClose(): void;
}

/** The page of one game. Returns how to close it without triggering onClose twice. */
export function openGameSheet(options: GameSheetOptions): { close(): void } {
	let alive = true;
	const dialog = openDialog({ label: options.known?.name ?? "Juego", className: "vd-sheet", onClose: () => { alive = false; options.onClose(); } });
	const panel = dialog.panel;

	const load = async () => {
		if (options.known) paint(options.known, null);
		else panel.replaceChildren(closeButton(dialog.close), wrap(stateBlock("Cargando…")));
		try {
			const game = await fetchGame(options.slug);
			if (!alive) return;
			trackMap("open", game.id, { version: game.version });
			panel.setAttribute("aria-label", game.name);
			paint(game, game);
		} catch (error) {
			if (!alive) return;
			const message = error instanceof Error ? error.message : "";
			const gone = /no encontrado/i.test(message);
			panel.replaceChildren(closeButton(dialog.close), wrap(stateBlock(
				gone ? "Este juego ya no está disponible" : "No pudimos abrir el juego",
				gone ? "Puede que su autor lo haya quitado o que sea privado." : "Revisá tu conexión y probá de nuevo.",
				gone ? [] : [createButton("pf-btn", "Reintentar", () => void load())],
			)));
		}
	};

	function paint(game: GameCard, detail: GameDetail | null) {
		const hadFocus = panel.contains(document.activeElement) && document.activeElement !== panel;
		const cover = createCover(game, true);
		cover.classList.add("vd-sheet-cover");
		const body = createElement("div", "vd-sheet-body");
		const title = createElement("h2", "vd-sheet-title", game.name);
		title.dir = "auto";
		body.appendChild(title);
		const meta = [gameMeta(game, true), game.playing > 0 ? peoplePlaying(game.playing) : ""].filter(Boolean).join(" · ");
		if (meta) body.appendChild(createElement("p", "pf-muted", meta));

		const main = createElement("div", "pf-row vd-sheet-actions");
		const play = createButton("pf-btn is-primary vd-play", "Jugar", () => options.play(game.slug));
		play.prepend(createVpIcon("play", { size: 16 }));
		main.appendChild(play);
		if (detail) main.append(...secondaryActions(detail));
		body.appendChild(main);

		if (game.description?.trim()) {
			const copy = createElement("p", "vd-sheet-copy", game.description.trim());
			copy.dir = "auto";
			body.appendChild(copy);
		}
		if (detail) {
			if (detail.friendsPlaying.length) body.appendChild(friendsRow(detail));
			const facts = factList(detail);
			if (facts) body.appendChild(facts);
			if (detail.canGiveFeedback && !detail.isOwner) body.appendChild(feedbackBlock(detail));
			body.appendChild(footer(detail));
		}
		panel.replaceChildren(closeButton(dialog.close), cover, body);
		if (hadFocus) play.focus({ preventScroll: true });
	}

	function secondaryActions(game: GameDetail): HTMLElement[] {
		const actions: HTMLElement[] = [];
		if (game.isOwner) actions.push(createButton("pf-btn", "Editar", () => options.edit(game.slug)));
		const favorite = createButton("pf-btn", "", () => {
			if (!options.signedIn) { options.openAuth(); return; }
			const next = !game.favorite;
			game.favorite = next;
			label();
			void setFavorite(game.id, next).then(options.onChanged).catch((error: unknown) => {
				game.favorite = !next;
				label();
				showNotice(error instanceof Error ? error.message : "No se pudo guardar.");
			});
		});
		const label = () => {
			favorite.textContent = game.favorite ? "En favoritos" : "Guardar";
			favorite.setAttribute("aria-pressed", String(game.favorite));
		};
		label();
		actions.push(favorite, createButton("pf-btn", "Compartir", () => void share(game)));
		return actions;
	}

	function footer(game: GameDetail): HTMLElement {
		const row = createElement("div", "pf-row vd-sheet-foot");
		if (options.signedIn && !game.isOwner) {
			row.appendChild(createButton("pf-link", game.hidden ? "Volver a sugerirlo" : "No me interesa", () => {
				const hide = !game.hidden;
				void setHidden(game.id, hide).then(() => {
					options.onChanged();
					if (!hide) { game.hidden = false; paint(game, game); return; }
					trackMap("dismiss", game.id, { version: game.version });
					dialog.close();
					showNotice(`No te vamos a sugerir ${game.name}.`, { label: "Deshacer", run: () => void setHidden(game.id, false).then(options.onChanged).catch(() => showNotice("No se pudo deshacer.")) });
				}).catch((error: unknown) => showNotice(error instanceof Error ? error.message : "No se pudo guardar."));
			}));
		}
		if (!game.isOwner) row.appendChild(createButton("pf-link", "Reportar", () => {
			if (!options.signedIn) { options.openAuth(); return; }
			openReportDialog({ type: "map", id: game.id, label: game.name });
		}));
		return row;
	}

	void load();
	return { close: dialog.close };
}

function wrap(content: HTMLElement): HTMLElement {
	const body = createElement("div", "vd-sheet-body");
	body.appendChild(content);
	return body;
}

function friendsRow(game: GameDetail): HTMLElement {
	const row = createElement("div", "pf-row");
	for (const friend of game.friendsPlaying.slice(0, 5)) row.appendChild(createAvatar(friend, "playing"));
	const names = game.friendsPlaying.map((friend) => friend.displayName);
	row.appendChild(createElement("span", "", names.length === 1 ? `${names[0]} está jugando` : `${names.slice(0, 2).join(" y ")}${names.length > 2 ? ` y ${names.length - 2} más` : ""} están jugando`));
	return row;
}

/** Only what the creator declared or what was really measured. Nothing is filled in for them. */
function factList(game: GameDetail): HTMLElement | null {
	const { identity } = game;
	const facts: Array<[string, string]> = [];
	if (identity.playMode) facts.push(["Se juega", PLAY_MODE_LABELS[identity.playMode]]);
	if (identity.maxPlayers) facts.push(["Jugadores", identity.maxPlayers === 1 ? "1" : `Hasta ${identity.maxPlayers}`]);
	if (identity.durationMinutes) facts.push(["Duración", `${identity.durationMinutes} min aprox.`]);
	if (identity.difficulty) facts.push(["Dificultad", DIFFICULTY_LABELS[identity.difficulty]]);
	if (identity.languages.length) facts.push(["Idioma", identity.languages.map((code) => LANGUAGE_LABELS[code]).join(", ")]);
	if (identity.contentRating) facts.push(["Contenido", CONTENT_RATING_LABELS[identity.contentRating]]);
	if (identity.tags.length) facts.push(["Etiquetas", identity.tags.join(", ")]);
	if (game.likedShare !== null) facts.push(["Les gustó", `${Math.round(game.likedShare * 100)} % de ${game.opinions}`]);
	if (game.favorites > 0) facts.push(["En favoritos", game.favorites === 1 ? "1 persona" : `${game.favorites} personas`]);
	facts.push(["Actualizado", new Date(game.updatedAt).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" })]);
	const list = createElement("dl", "vd-facts");
	for (const [name, value] of facts) {
		const item = createElement("div");
		item.append(createElement("dt", "", name), createElement("dd", "", value));
		list.appendChild(item);
	}
	return list;
}

function feedbackBlock(game: GameDetail): HTMLElement {
	const block = createElement("section", "pf-stack");
	block.appendChild(createElement("h3", "pf-subtitle", "¿Qué te pareció?"));
	const row = createElement("div", "pf-row");
	const paint = () => row.replaceChildren(...FEEDBACK_CHOICES.map((choice) => {
		const chip = createButton("pf-chip", FEEDBACK_LABELS[choice], () => save(game.myFeedback === choice ? null : choice));
		chip.setAttribute("aria-pressed", String(game.myFeedback === choice));
		return chip;
	}));
	const save = (choice: FeedbackChoice | null) => {
		const before = game.myFeedback;
		game.myFeedback = choice;
		paint();
		void setFeedback(game.id, choice).catch((error: unknown) => { game.myFeedback = before; paint(); showNotice(error instanceof Error ? error.message : "No se pudo guardar."); });
	};
	paint();
	block.append(row, createElement("p", "pf-muted", "Quien creó el juego ve solo totales, nunca quién opinó."));
	return block;
}

async function share(game: GameCard): Promise<void> {
	const url = `${window.location.origin}/?juego=${encodeURIComponent(game.slug)}`;
	try {
		if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: game.name, url }); return; }
		await navigator.clipboard.writeText(url);
		showNotice("Enlace copiado");
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError") return;
		showNotice(url);
	}
}
