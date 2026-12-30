import { injectVpSystemStyles } from "@viper/ui-components";
import { CONTENT_RATINGS, CONTENT_RATING_LABELS, DIFFICULTIES, DIFFICULTY_LABELS, GENRES, GENRE_LABELS, LANGUAGES, LANGUAGE_LABELS, PLAY_MODES, PLAY_MODE_LABELS, type GameIdentity } from "../../../../server/shared/platformContract";
import { updateMap, type PlatformMap } from "../../platform/api";
import { identityPatch, openCreatorAuth, type MapWithIdentity } from "../../platform/creator";
import { openDialog, dialogHeader } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";

export function openIdentityDialog(map: PlatformMap, onSaved: (map: PlatformMap) => void): void {
	injectVpSystemStyles();
	const dialog = openDialog({ label: "Detalles del juego" });
	const close = dialog.close.bind(dialog);
	const body = createElement("div", "pf-dialog-body");
	const form = createElement("form", "pf-stack creator-form");
	const initial = (map as MapWithIdentity).identity;
	function field(label: string, input: HTMLElement) {
		const check = input instanceof HTMLInputElement && input.type === "checkbox";
		if (check) {
			const wrap = createElement("label", "vp-check-row");
			wrap.append(createElement("span", "", label), input);
			return wrap;
		}
		const wrap = createElement("label", "pf-field", label);
		wrap.append(input);
		return wrap;
	}
	function input(value: string, type = "text") { const el = createElement("input", type === "checkbox" ? "vp-check" : "pf-input"); el.type = type; el.value = value; return el; }
	function select<T extends string>(values: readonly T[], labels: Record<T, string>, value: T | null | undefined) { const el = createElement("select", "pf-input"); el.add(new Option("Sin indicar", "")); for (const item of values) el.add(new Option(labels[item], item)); el.value = value || ""; return el; }
	const name = input(map.name); name.required = true; name.dir = "auto";
	const description = createElement("textarea", "pf-input"); description.value = map.description || ""; description.dir = "auto";
	const genre = select(GENRES, GENRE_LABELS, initial?.genre);
	const mode = select(PLAY_MODES, PLAY_MODE_LABELS, initial?.playMode);
	const published = input("", "checkbox"); published.checked = map.isPublished;
	const tags = input(initial?.tags.join(", ") || ""); tags.placeholder = "Sin indicar"; tags.dir = "auto";
	const languages = createElement("fieldset", "creator-fieldset"); languages.append(createElement("legend", "", "Idiomas"));
	const langInputs = LANGUAGES.map((language) => { const check = input("", "checkbox"); check.checked = initial?.languages.includes(language) || false; languages.append(field(LANGUAGE_LABELS[language], check)); return check; });
	const players = input(initial?.maxPlayers?.toString() || "", "number"); players.min = "1"; players.max = "100"; players.placeholder = "Sin indicar";
	const difficulty = select(DIFFICULTIES, DIFFICULTY_LABELS, initial?.difficulty);
	const duration = input(initial?.durationMinutes?.toString() || "", "number"); duration.min = "1"; duration.max = "600"; duration.placeholder = "Sin indicar";
	const rating = select(CONTENT_RATINGS, CONTENT_RATING_LABELS, initial?.contentRating);
	const more = createElement("details", "pf-stack"); more.append(createElement("summary", "", "Más detalles"), field("Etiquetas, separadas por coma (máximo 6)", tags), languages, field("Máximo de jugadores", players), field("Dificultad", difficulty), field("Duración aproximada en minutos", duration), field("Para quién es", rating));
	form.append(field("Nombre", name), field("Descripción", description), field("Género", genre), field("Cómo se juega", mode), field("Publicado", published), more);
	const footer = createElement("div", "creator-footer pf-stack"); const error = createElement("p", "pf-error"); error.setAttribute("aria-live", "polite"); const actions = createElement("div", "pf-row"); const save = createButton("pf-btn is-primary", "Guardar", () => form.requestSubmit()); actions.append(save); const login = createButton("pf-btn", "Entrar", () => openCreatorAuth(() => { error.textContent = "Sesión iniciada. Guardá los cambios."; login.hidden = true; })); login.hidden = true; actions.append(login); footer.append(error, actions);
	const confirm = createElement("div", "pf-stack"); confirm.hidden = true; confirm.append(createElement("p", "", "Hay cambios sin guardar. ¿Querés cerrar?"), createButton("pf-btn is-danger", "Cerrar sin guardar", close), createButton("pf-btn", "Seguir editando", () => { confirm.hidden = true; })); footer.append(confirm);
	let dirty = false; form.addEventListener("input", () => { dirty = true; }); form.addEventListener("change", () => { dirty = true; });
	dialog.close = () => { if (dirty) { confirm.hidden = false; confirm.querySelector("button")?.focus(); } else close(); };
	form.onsubmit = async (event) => { event.preventDefault(); const parsedTags = tags.value.split(",").map((tag) => tag.trim()).filter(Boolean); if (parsedTags.length > 6 || parsedTags.some((tag) => tag.length > 24)) { error.textContent = "Usá hasta 6 etiquetas de 24 caracteres."; return; }
		const identity: GameIdentity = { genre: (genre.value || null) as GameIdentity["genre"], playMode: (mode.value || null) as GameIdentity["playMode"], tags: parsedTags, languages: LANGUAGES.filter((_, index) => langInputs[index]!.checked), maxPlayers: players.value ? Number(players.value) : null, difficulty: (difficulty.value || null) as GameIdentity["difficulty"], durationMinutes: duration.value ? Number(duration.value) : null, contentRating: (rating.value || null) as GameIdentity["contentRating"] };
		save.disabled = true; error.textContent = ""; try { const saved = await updateMap(map.id, identityPatch(name.value, description.value, published.checked, identity)); dirty = false; onSaved(saved); close(); } catch (err) { error.textContent = err instanceof Error ? err.message : "No se pudo guardar. Probá de nuevo."; login.hidden = !error.textContent.includes("Sesi"); } finally { save.disabled = false; }
	};
	body.append(form); dialog.panel.append(dialogHeader("Detalles del juego", () => dialog.close()), body, footer);
}
