import * as THREE from "three";
import { el, icon } from "../actorUi";
import type { StudioAxis } from "./studioViews";

interface AxisMark { axis: StudioAxis; letter: string; label: string; color: string; direction: THREE.Vector3; main: boolean }
export interface ViewChoice { id: string; label: string; on: boolean; disabled?: boolean; key?: string; separated?: boolean; run(): void }

const RADIUS = 33;
const CENTER = 46;
const mark = (axis: StudioAxis, letter: string, label: string, color: string, x: number, y: number, z: number, main: boolean): AxisMark => ({ axis, letter, label, color, direction: new THREE.Vector3(x, y, z), main });
/** The same colours as the handles that move things. */
const MARKS = [
	mark("right", "X", "Derecha", "#ff5c5c", 1, 0, 0, true), mark("top", "Y", "Arriba", "#4dde6d", 0, 1, 0, true), mark("front", "Z", "Frente", "#5b97ff", 0, 0, 1, true),
	mark("left", "", "Izquierda", "#ff5c5c", -1, 0, 0, false), mark("bottom", "", "Abajo", "#4dde6d", 0, -1, 0, false), mark("back", "", "Atrás", "#5b97ff", 0, 0, -1, false),
];
export const AXIS_LABEL = Object.fromEntries(MARKS.map(({ axis, label }) => [axis, label])) as Record<StudioAxis, string>;

/** Where each end of the axes falls for a camera looking that way: x to the right, y downwards, depth towards the viewer. */
export function projectAxes(yaw: number, pitch: number) {
	const toCamera = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ")).invert();
	return MARKS.map(({ axis, direction }) => {
		const point = direction.clone().applyQuaternion(toCamera);
		return { axis, x: point.x, y: -point.y, depth: point.z };
	});
}

/** Shows which way the camera looks, and takes it to any of the six sides. */
export class ViewGizmo {
	private lines = new Map<StudioAxis, SVGLineElement>();
	private ends = new Map<StudioAxis, HTMLButtonElement>();
	private name = el("span");
	private menu = el("div", { class: "vas-viewmenu", attrs: { role: "menu", "aria-label": "Vistas" } });
	private toggle = el("button", { class: "vas-viewname", attrs: { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", title: "Elegir una vista" }, on: { click: () => this.setMenu(this.menu.hidden) } }, this.name, icon("chevron-down", 14));
	private shown = "";
	readonly root: HTMLElement;

	constructor(look: (axis: StudioAxis | null) => void, private choices: () => ViewChoice[]) {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("aria-hidden", "true");
		const ball = el("div", { class: "vas-ball" });
		ball.append(svg);
		for (const { axis, letter, label, color, main } of MARKS) {
			if (main) {
				const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
				line.setAttribute("stroke", color);
				line.setAttribute("stroke-width", "3");
				line.setAttribute("x1", String(CENTER));
				line.setAttribute("y1", String(CENTER));
				svg.append(line);
				this.lines.set(axis, line);
			}
			const end = el("button", { class: `vas-axis${main ? " main" : ""}`, attrs: { type: "button", "aria-label": label, title: label, style: `--axis:${color}` }, on: { click: () => look(axis) } }, el("i", {}, letter));
			this.ends.set(axis, end);
			ball.append(end);
		}
		ball.append(el("button", { class: "vas-axis center", attrs: { type: "button", "aria-label": "Volver a la perspectiva", title: "Volver a la perspectiva" }, on: { click: () => look(null) } }, el("i")));
		this.menu.hidden = true;
		this.root = el("div", { class: "vas-gizmo", attrs: { role: "group", "aria-label": "Orientación de la cámara" } }, ball, this.toggle, this.menu);
	}
	get menuOpen() { return !this.menu.hidden; }
	setMenu(open: boolean) {
		this.menu.hidden = !open;
		this.toggle.setAttribute("aria-expanded", String(open));
		if (!open) return;
		this.menu.replaceChildren(...this.choices().map(({ label, on, disabled, key, separated, run }) => {
			const item = el("button", { class: `${on ? "on" : ""}${separated ? " separated" : ""}`, attrs: { type: "button", role: "menuitemradio", "aria-checked": String(on) }, on: { click: () => { this.setMenu(false); run(); } } }, el("span", {}, label), key ? el("kbd", {}, key) : null);
			item.disabled = !!disabled;
			return item;
		}));
	}
	/** Every frame; it only touches the page when the camera turned. */
	update(yaw: number, pitch: number, name: string) {
		if (this.name.textContent !== name) this.name.textContent = name;
		const key = `${yaw.toFixed(3)}|${pitch.toFixed(3)}`;
		if (key === this.shown) return;
		this.shown = key;
		for (const { axis, x, y, depth } of projectAxes(yaw, pitch)) {
			const left = CENTER + x * RADIUS, top = CENTER + y * RADIUS, end = this.ends.get(axis)!, line = this.lines.get(axis);
			end.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -50%)`;
			end.style.zIndex = String(Math.round(depth * 10) + 20);
			end.style.opacity = depth < -0.05 ? "0.55" : "1";
			line?.setAttribute("x2", left.toFixed(1));
			line?.setAttribute("y2", top.toFixed(1));
			line?.setAttribute("opacity", depth < -0.05 ? "0.45" : "1");
		}
	}
}
