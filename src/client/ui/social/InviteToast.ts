import { social } from "../../platform/social";
import { createAvatar } from "../platform/avatar";
import { showNotice } from "../platform/dialog";
import { createButton, createElement } from "../platform/dom";
import { injectPlatformStyles } from "../platform/styles";
import "./social.css";

export function mountInvites({ play }: { play: (slug: string) => void }): () => void {
	injectPlatformStyles();
	const host = createElement("aside", "social-invite-host");
	host.setAttribute("role", "status"); host.setAttribute("aria-live", "polite");
	document.body.append(host);
	let shown = "";
	const unsubscribe = social.subscribe((state) => {
		const invite = state.invites[0];
		if (invite?.id === shown) return;
		shown = invite?.id || ""; host.replaceChildren();
		if (!invite) return;
		const row = createElement("div", "social-person");
		const text = createElement("span", "social-person-text");
		const name = createElement("strong", "", invite.from.displayName); name.dir = "auto";
		text.append(name, document.createTextNode(` te invita a ${invite.game.name}`));
		row.append(createAvatar(invite.from), text);
		const actions = createElement("div", "pf-row");
		const editing = location.pathname.startsWith("/editor/");
		const enter = createButton("pf-btn is-primary", editing ? "Salir del editor y entrar" : "Entrar", () => {
			enter.disabled = true;
			void social.acceptInvite(invite.id).then((result) => play(result.slug)).catch((err: unknown) => { enter.disabled = false; showNotice(err instanceof Error && /venci[oó]|410/i.test(err.message) ? "La invitación venció" : err instanceof Error ? err.message : "No se pudo entrar."); });
		});
		const decline = createButton("pf-btn", "Ahora no", () => { decline.disabled = true; void social.declineInvite(invite.id).catch((err: unknown) => { decline.disabled = false; showNotice(err instanceof Error ? err.message : "No se pudo responder."); }); });
		actions.append(enter, decline); host.append(row, actions);
		if (editing) host.append(createElement("p", "pf-muted", "Guardá antes: lo que no guardaste se pierde al salir."));
		if (document.pointerLockElement) host.append(createElement("p", "pf-muted", "Pulsá Esc para soltar el mouse y responder."));
	});
	social.start();
	return () => { unsubscribe(); host.remove(); };
}
