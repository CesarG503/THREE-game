import type { GamesView } from "../../platform/platformDefaults";
import { createElement } from "../platform/dom";
import "../platform/platform.css";
import "./discover.css";

/** Clásica / Discover: the same control, in the same words, on both presentations. */
export function createViewSwitch(current: GamesView, onChange: (view: GamesView) => void): HTMLElement {
	const group = createElement("div", "vd-switch");
	group.setAttribute("role", "group");
	group.setAttribute("aria-label", "Presentación de los juegos");
	for (const [view, label] of [["classic", "Clásica"], ["discover", "Discover"]] as const) {
		const button = createElement("button", "", label);
		button.type = "button";
		button.setAttribute("aria-pressed", String(view === current));
		button.onclick = () => { if (view !== current) onChange(view); };
		group.appendChild(button);
	}
	return group;
}
