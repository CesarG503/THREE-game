import { createVpRadio, injectVpSystemStyles } from "@viper/ui-components";
import { createVpIcon } from "@viper/ui-engine/core";
import type { Friend, PlatformSettings, PublicUser, UserSearchResult } from "../../../../server/shared/platformContract";
import { createUserSearch, social } from "../../platform/social";
import { createAvatar } from "../platform/avatar";
import { dialogHeader, openDialog, stateBlock } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";
import { openReportDialog } from "./ReportDialog";

export function openSocialPanel(options: { openAuth: () => void; play: (slug: string) => void; currentRoom?: string | null }): void {
	injectVpSystemStyles();
	let unsubscribe = () => {};
	const dialog = openDialog({ label: "Amigos", placement: "side", onClose: () => { unsubscribe(); searcher.stop(); } });
	const body = createElement("div", "pf-dialog-body social-panel");
	dialog.panel.append(dialogHeader("Amigos", () => dialog.close()), body);
	let query = "";
	let results: UserSearchResult[] = [], searchStatus = "", error = "", confirmation = "";
	const sent = new Map<string, number>();
	const expanded = new Set<string>();
	let firstEmptyFocus = false;
	const searcher = createUserSearch((found, status) => { results = found; searchStatus = status; render(); });
	const button = (text: string, action: () => void, key?: string) => { const el = createButton("pf-btn", text, action); if (key) el.dataset.focus = key; return el; };
	const run = (action: () => Promise<unknown>) => { error = ""; void action().catch((err: unknown) => { error = err instanceof Error ? err.message : "No se pudo completar."; render(); }); };
	const person = (user: PublicUser, status?: Friend["presence"]["status"]) => {
		const row = createElement("div", "social-person");
		const name = createElement("span", "social-name", user.displayName); name.dir = "auto";
		const text = createElement("div", "social-person-text"); text.append(name);
		row.append(createAvatar(user, status), text);
		return { row, text };
	};
	const section = (title: string) => { const el = createElement("section", "pf-stack"); el.append(createElement("h3", "pf-subtitle", title)); return el; };
	const details = (label: string, key: string) => {
		const el = createElement("details", "social-details"); el.open = expanded.has(key);
		el.ontoggle = () => { if (el.open) expanded.add(key); else expanded.delete(key); };
		el.append(createElement("summary", "", label)); return el;
	};
	function render() {
		const active = document.activeElement as HTMLInputElement | null;
		const focus = body.contains(active) ? active?.dataset.focus : undefined;
		const selection = active === body.querySelector("[data-focus='search']") ? [active.selectionStart, active.selectionEnd] : null;
		const scroll = dialog.panel.scrollTop;
		body.replaceChildren();
		const state = social.state;
		if (state.status === "guest" || (state.error?.includes("Sesi") && !state.snapshot)) {
			body.append(stateBlock(state.error || "Entrá para encontrar y jugar con tus amistades.", "", [button("Entrar", options.openAuth)])); return;
		}
		if (!state.snapshot) { body.append(stateBlock(state.error || "Cargando amigos…", "", state.error ? [button("Reintentar", () => { social.stop(); social.start(); })] : [])); return; }
		const search = createElement("label", "pf-field", "Buscar por nombre de usuario");
		const input = createElement("input", "pf-input"); input.type = "search"; input.placeholder = "Al menos 3 letras"; input.value = query; input.dataset.focus = "search";
		input.oninput = () => { query = input.value; searcher.search(query); };
		search.append(input); body.append(search);
		const searchResults = createElement("div", "pf-stack"); searchResults.setAttribute("aria-live", "polite");
		if (searchStatus) { searchResults.append(createElement("p", "pf-muted", searchStatus)); if (searchStatus.includes("Sesi")) searchResults.append(button("Entrar", options.openAuth)); else if (searchStatus !== "Buscando…" && searchStatus !== "No encontramos personas.") searchResults.append(button("Reintentar", () => input.dispatchEvent(new Event("input")))); }
		for (const user of results) { const { row } = person(user); if (user.relation === "none") row.append(button("Agregar", () => run(async () => { await social.request(user.id); results = results.map((r) => r.id === user.id ? { ...r, relation: "outgoing" } : r); render(); }), `search-${user.id}`)); else row.append(createElement("span", "pf-muted", user.relation === "friend" ? "Amigos" : user.relation === "incoming" ? "Solicitud recibida" : "Solicitud enviada")); searchResults.append(row); }
		body.append(searchResults);
		if (error || state.error) { const message = error || state.error!; const box = createElement("div", "pf-stack"); box.setAttribute("aria-live", "polite"); box.append(createElement("p", "pf-error", message), button(message.includes("Sesi") ? "Entrar" : "Reintentar", message.includes("Sesi") ? options.openAuth : () => run(() => social.refresh()))); body.append(box); }
		const snapshot = state.snapshot;
		if (snapshot.incoming.length) { const group = section("Solicitudes recibidas"); for (const item of snapshot.incoming) { const { row } = person(item.user); row.append(button("Aceptar", () => run(() => social.accept(item.id))), button("Rechazar", () => run(() => social.reject(item.id)))); group.append(row); } body.append(group); }
		if (!snapshot.friends.length) { body.append(stateBlock("Jugá con gente que conocés", "Buscá su nombre de usuario y mandale una solicitud. Cuando acepte, vas a ver si está jugando y podrás sumarte.")); if (!firstEmptyFocus) { firstEmptyFocus = true; queueMicrotask(() => { if (input.isConnected) input.focus(); }); } }
		for (const [title, friends] of [["Jugando", snapshot.friends.filter((f) => f.presence.status === "playing")], ["Conectados", snapshot.friends.filter((f) => f.presence.status === "online" || f.presence.status === "dnd")], ["Desconectados", snapshot.friends.filter((f) => f.presence.status === "offline")]] as Array<[string, Friend[]]>) {
			if (!friends.length) continue;
			const group = section(title);
			for (const friend of friends) {
				const { row, text } = person(friend, friend.presence.status);
				const presence = friend.presence;
				text.append(createElement("span", "pf-muted", presence.game ? `Jugando ${presence.game.name}` : presence.status === "playing" ? "Jugando" : presence.status === "dnd" ? "No molestar" : presence.status === "online" ? "En línea" : "Desconectado"));
				if (presence.joinable) row.append(button("Unirme", () => run(async () => { const result = await social.joinFriend(friend.id); options.play(result.slug); })));
				else if (options.currentRoom) { const isSent = (sent.get(friend.id) || 0) > Date.now(); const invite = button(isSent ? "Enviada" : "Invitar", () => run(async () => { await social.invite(friend.id); const until = Date.now() + 60000; sent.set(friend.id, until); render(); setTimeout(() => { if (sent.get(friend.id) === until) { sent.delete(friend.id); if (body.isConnected) render(); } }, 60000); })); invite.disabled = isSent; row.append(invite); }
				const menu = details("", `menu-${friend.id}`); menu.classList.add("social-menu");
				menu.firstElementChild!.appendChild(createVpIcon("more", { size: 18 }));
				menu.firstElementChild!.setAttribute("aria-label", `Más opciones para ${friend.displayName}`);
				const closeMenu = () => expanded.delete(`menu-${friend.id}`);
				const choices = createElement("div", "social-menu-list"); menu.append(choices);
				choices.append(button("Quitar", () => { closeMenu(); confirmation = `remove-${friend.id}`; render(); }), button("Bloquear", () => { closeMenu(); confirmation = `block-${friend.id}`; render(); }), button("Reportar", () => { closeMenu(); menu.open = false; openReportDialog({ type: "user", id: friend.id, label: friend.displayName }); }));
				row.append(menu); group.append(row);
				if (confirmation === `remove-${friend.id}` || confirmation === `block-${friend.id}`) { const block = confirmation.startsWith("block-"); const confirm = createElement("div", "pf-stack social-confirm"); confirm.append(createElement("p", "pf-muted", block ? "Se quitará de tus amigos y no podrá contactarte. No le avisamos." : "Se quitará de tus amigos. No le avisamos."), button(block ? "Confirmar bloqueo" : "Confirmar quitar", () => run(async () => { await (block ? social.block(friend.id) : social.removeFriend(friend.id)); confirmation = ""; render(); })), button("Cancelar", () => { confirmation = ""; render(); })); group.append(confirm); }
			} body.append(group);
		}
		if (snapshot.outgoing.length) { const fold = details("Solicitudes enviadas", "outgoing"); const list = createElement("div", "pf-stack"); for (const item of snapshot.outgoing) { const { row } = person(item.user); row.append(button("Cancelar", () => run(() => social.cancel(item.id)))); list.append(row); } fold.append(list); body.append(fold); }
		const settings = section("Tu estado"); const states = createElement("div", "social-states"); settings.append(createElement("p", "pf-muted", "Elegí cómo aparecés ante tus amigos."));
		for (const [value, label, accent] of [["ONLINE", "En línea", "var(--vp-green)"], ["DND", "No molestar", "var(--vp-amber)"], ["INVISIBLE", "Invisible", "var(--vp-cyan)"]] as const) {
			const wrapper = createElement("label", "vp-radio-row");
			wrapper.style.setProperty("--vp-item-accent", accent);
			const radio = createVpRadio({
				name: "social-presence",
				value,
				checked: snapshot.settings.presence === value,
				onChange: () => run(() => social.updateSettings({ presence: value })),
			});
			radio.dataset.focus = `presence-${value}`;
			wrapper.append(radio, createElement("span", "", label));
			states.append(wrapper);
		}
		settings.append(states); body.append(settings);
		const privacy = details("Privacidad", "privacy"); const privacyContent = createElement("div", "pf-stack");
		for (const [key, label] of [["showGame", "Mostrar a qué juego estoy jugando"], ["allowRequests", "Recibir solicitudes"], ["allowInvites", "Recibir invitaciones"]] as Array<[keyof Pick<PlatformSettings, "showGame" | "allowRequests" | "allowInvites">, string]>) {
			const wrapper = createElement("label", "vp-check-row");
			const check = createElement("input", "vp-check");
			check.type = "checkbox";
			check.checked = snapshot.settings[key];
			check.dataset.focus = `setting-${key}`;
			check.onchange = () => run(() => social.updateSettings({ [key]: check.checked }));
			wrapper.append(createElement("span", "", label), check);
			privacyContent.append(wrapper);
		}
		privacyContent.append(createElement("h4", "pf-subtitle", "Personas bloqueadas")); if (!snapshot.blocked.length) privacyContent.append(createElement("p", "pf-muted", "No bloqueaste a nadie."));
		for (const user of snapshot.blocked) { const { row } = person(user); row.append(button("Desbloquear", () => run(() => social.unblock(user.id)))); privacyContent.append(row); } privacy.append(privacyContent); body.append(privacy);
		const focusCounts = new Map<string, number>();
		for (const control of body.querySelectorAll<HTMLElement>("button, summary, input")) {
			if (control.dataset.focus) continue;
			const key = `${control.tagName}-${control.textContent?.trim() || (control as HTMLInputElement).name}`;
			const count = focusCounts.get(key) || 0; focusCounts.set(key, count + 1); control.dataset.focus = `${key}-${count}`;
		}
		dialog.panel.scrollTop = scroll;
		if (focus) { const target = [...body.querySelectorAll<HTMLElement>("[data-focus]")].find((el) => el.dataset.focus === focus); target?.focus({ preventScroll: true }); if (selection && target instanceof HTMLInputElement) target.setSelectionRange(selection[0], selection[1]); }
	}
	social.start(); unsubscribe = social.subscribe(render);
}
