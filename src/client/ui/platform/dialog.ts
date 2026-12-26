import "./platform.css";
import { createElement } from "./dom";
import { injectPlatformStyles } from "./styles";

export interface PlatformDialog {
	/** The panel: append the content here. */
	panel: HTMLElement;
	close(): void;
}

export interface DialogOptions {
	/** Accessible name, read when it opens. */
	label: string;
	/** "side" slides from the right edge; "center" is a wide window. Both fill the screen on phones. */
	placement?: "side" | "center";
	className?: string;
	onClose?: () => void;
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";
const open: PlatformDialog[] = [];

/** One modal behaviour for the whole platform: focus stays inside, Esc closes the top one and focus returns where it was. */
export function openDialog({ label, placement = "center", className = "", onClose }: DialogOptions): PlatformDialog {
	injectPlatformStyles();
	const previous = document.activeElement as HTMLElement | null;
	const backdrop = createElement("div", `pf-backdrop is-${placement}`);
	const panel = createElement("section", `pf-dialog ${className}`.trim());
	panel.setAttribute("role", "dialog");
	panel.setAttribute("aria-modal", "true");
	panel.setAttribute("aria-label", label);
	panel.tabIndex = -1;
	backdrop.appendChild(panel);

	let closed = false;
	const dialog: PlatformDialog = {
		panel,
		close() {
			if (closed) return;
			closed = true;
			open.splice(open.indexOf(dialog), 1);
			window.removeEventListener("keydown", onKey, true);
			backdrop.remove();
			if (previous?.isConnected) previous.focus({ preventScroll: true });
			onClose?.();
		},
	};
	const onKey = (event: KeyboardEvent) => {
		if (open[open.length - 1] !== dialog) return;
		// The game listens on window too: keys typed in a dialog must not move the player.
		event.stopImmediatePropagation();
		if (event.key === "Escape") {
			event.preventDefault();
			dialog.close();
		} else if (event.key === "Tab") {
			const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
			const first = items[0], last = items[items.length - 1];
			if (!first || !last) { event.preventDefault(); panel.focus(); return; }
			const active = document.activeElement;
			if (!panel.contains(active) || (event.shiftKey && (active === first || active === panel))) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
			else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
		}
	};
	// Only a click that starts and ends outside closes: selecting text and releasing outside must not.
	let pressedOutside = false;
	backdrop.addEventListener("pointerdown", (event) => { pressedOutside = event.target === backdrop; });
	backdrop.addEventListener("click", (event) => { if (event.target === backdrop && pressedOutside) dialog.close(); });
	window.addEventListener("keydown", onKey, true);
	open.push(dialog);
	document.body.appendChild(backdrop);
	panel.focus({ preventScroll: true });
	return dialog;
}

export function isDialogOpen(): boolean {
	return open.length > 0;
}

export function closeAllDialogs(): void {
	for (const dialog of [...open].reverse()) dialog.close();
}

export function dialogHeader(title: string, onClose: () => void): HTMLElement {
	const header = createElement("header", "pf-dialog-head");
	const heading = createElement("h2", "pf-title", title);
	heading.dir = "auto";
	header.append(heading, closeButton(onClose));
	return header;
}

export function closeButton(onClose: () => void): HTMLButtonElement {
	const button = createElement("button", "pf-icon-btn pf-close");
	button.type = "button";
	button.setAttribute("aria-label", "Cerrar");
	button.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
	button.onclick = onClose;
	return button;
}

let noticeTimer = 0;
/** Short message at the bottom. With an action it stays longer, so there is time to press it. */
export function showNotice(text: string, action?: { label: string; run: () => void }): void {
	document.querySelector(".pf-notice")?.remove();
	clearTimeout(noticeTimer);
	const notice = createElement("div", "pf-notice");
	notice.setAttribute("role", "status");
	notice.appendChild(createElement("span", "", text));
	if (action) {
		const button = createElement("button", "pf-link", action.label);
		button.type = "button";
		button.onclick = () => { notice.remove(); action.run(); };
		notice.appendChild(button);
	}
	document.body.appendChild(notice);
	noticeTimer = window.setTimeout(() => notice.remove(), action ? 8000 : 4000);
}

/** Loading, empty and error states share one shape. */
export function stateBlock(title: string, copy = "", actions: HTMLElement[] = []): HTMLElement {
	const block = createElement("div", "pf-state");
	block.appendChild(createElement("strong", "", title));
	if (copy) block.appendChild(createElement("p", "", copy));
	if (actions.length) { const row = createElement("div", "pf-row"); row.append(...actions); block.appendChild(row); }
	return block;
}
