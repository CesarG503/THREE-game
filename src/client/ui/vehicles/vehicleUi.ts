import type { StudioIconName } from "../studio/StudioIcons";
import { el, icon } from "../actors/actorUi";

export type Child = Node | string | null | false | undefined;
const open = new Set<string>();
/** Something that opens in place. It stays as it was left when the panel is built again. */
export function fold(id: string, label: string, name: StudioIconName | null, ...children: Child[]): HTMLElement {
	const box = el("details", { class: "vv-fold", attrs: open.has(id) ? { open: "" } : {} }, el("summary", { key: `fold-${id}` }, name && icon(name, 15), label), el("div", {}, ...children));
	box.addEventListener("toggle", () => { if (box.open) open.add(id); else open.delete(id); });
	return box;
}
export const num = (v: number, digits = 2) => Number(v.toFixed(digits)).toLocaleString("es", { maximumFractionDigits: digits });
/** Metres as somebody would say them: centimetres up to one metre, metres from there on. The same everywhere in the Studio. */
export const length = (v: number) => (Math.abs(v) < 0.995 ? `${Math.round(v * 100)} cm` : `${num(v)} m`);
export const percent = (v: number) => (v ? `${Math.round(v * 100)} %` : "Nada");
export const kmh = (v: number) => `${Math.round(v * 3.6)} km/h`;
