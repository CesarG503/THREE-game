import * as THREE from "three";
import type { SceneViewName } from "./SceneViewCamera";

const ends = [
	{ key: "px", vector: [1, 0, 0], view: "right", label: "X", color: "#f45b5b" },
	{ key: "nx", vector: [-1, 0, 0], view: "left", label: "", color: "#f45b5b" },
	{ key: "py", vector: [0, 1, 0], view: "top", label: "Y", color: "#66db77" },
	{ key: "ny", vector: [0, -1, 0], view: "bottom", label: "", color: "#66db77" },
	{ key: "pz", vector: [0, 0, 1], view: "front", label: "Z", color: "#669dff" },
	{ key: "nz", vector: [0, 0, -1], view: "back", label: "", color: "#669dff" },
] as const;
const names: Record<SceneViewName, string> = { free: "Perspectiva libre", top: "Superior", bottom: "Inferior", front: "Frontal", back: "Posterior", left: "Izquierda", right: "Derecha" };
const menuViews: SceneViewName[] = ["free", "top", "front", "back", "left", "right"];

export function projectAxes(yaw: number, pitch: number): Record<string, { x: number; y: number; depth: number }> {
	const inverse = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ")).invert();
	return Object.fromEntries(ends.map(end => {
		const p = new THREE.Vector3(...end.vector).applyQuaternion(inverse);
		return [end.key, { x: p.x, y: -p.y, depth: p.z }];
	}));
}

export class SceneGizmo {
	readonly root: HTMLElement;
	private svg: SVGSVGElement;
	private viewButton: HTMLButtonElement;
	private menu: HTMLElement;
	private nodes = new Map<string, { group: SVGGElement; line: SVGLineElement; circle: SVGCircleElement; text: SVGTextElement }>();
	private view: SceneViewName = "free";
	private order = "";
	private last = "";
	private outside = (event: Event) => { if (!this.root.contains(event.target as Node)) this.close(); };

	constructor(private onPick: (view: SceneViewName) => void) {
		if (!document.getElementById("viper-scene-gizmo-style")) {
			const style = document.createElement("style"); style.id = "viper-scene-gizmo-style";
			style.textContent = `.vsg{position:relative;width:100px;padding:5px;border-radius:10px;background:rgba(12,18,29,.8);color:white;font:12px system-ui;text-align:center;box-shadow:0 2px 8px #0008}.vsg svg{display:block;width:88px;height:88px;margin:auto;overflow:visible}.vsg [role=button]{cursor:pointer;outline:none}.vsg [role=button]:focus-visible circle{stroke:white;stroke-width:2}.vsg button{color:white;background:#253348;border:1px solid #718096;border-radius:5px;cursor:pointer;padding:4px;width:100%;font:inherit}.vsg [role=menu]{position:absolute;right:0;top:100%;z-index:2;min-width:145px;padding:4px;background:#182232;border:1px solid #718096;border-radius:6px}.vsg [role=menu][hidden]{display:none}.vsg [role=menuitemradio]{text-align:left;border:0;background:transparent}.vsg [role=menuitemradio]:focus,.vsg [role=menuitemradio]:hover{background:#40516b}`;
			document.head.appendChild(style);
		}
		this.root = document.createElement("div"); this.root.className = "vsg";
		this.root.addEventListener("pointerdown", event => { event.stopPropagation(); if (event.pointerType === "mouse") event.preventDefault(); });
		const svg = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS("http://www.w3.org/2000/svg", tag);
		this.svg = svg("svg"); this.svg.setAttribute("viewBox", "0 0 88 88"); this.svg.setAttribute("aria-label", "Orientación de la escena");
		for (const end of ends) {
			const group = svg("g"), line = svg("line"), circle = svg("circle"), text = svg("text"), hit = svg("circle"), title = svg("title");
			group.setAttribute("role", "button"); group.setAttribute("tabindex", "0"); group.setAttribute("aria-label", `Vista ${names[end.view]}`); title.textContent = `Vista ${names[end.view]}`;
			line.setAttribute("x1", "44"); line.setAttribute("y1", "44"); line.setAttribute("stroke", end.color); line.setAttribute("stroke-width", "2");
			circle.setAttribute("fill", end.color); if (!end.label) circle.setAttribute("opacity", ".55");
			text.textContent = end.label; text.setAttribute("text-anchor", "middle"); text.setAttribute("dominant-baseline", "central"); text.setAttribute("fill", "#101827"); text.setAttribute("font-weight", "bold"); text.setAttribute("font-size", "10"); text.setAttribute("pointer-events", "none");
			hit.setAttribute("r", "11"); hit.setAttribute("fill", "transparent");
			const pick = () => this.onPick(this.view === end.view ? "free" : end.view);
			group.addEventListener("click", pick); group.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
			group.append(line, circle, text, hit, title); this.svg.appendChild(group); this.nodes.set(end.key, { group, line, circle, text });
		}
		this.viewButton = document.createElement("button"); this.viewButton.type = "button"; this.viewButton.setAttribute("aria-haspopup", "menu"); this.viewButton.setAttribute("aria-expanded", "false"); this.viewButton.title = "Elegí una vista";
		this.menu = document.createElement("div"); this.menu.setAttribute("role", "menu"); this.menu.setAttribute("aria-label", "Vistas de escena"); this.menu.hidden = true;
		for (const view of menuViews) {
			const item = document.createElement("button"); item.type = "button"; item.setAttribute("role", "menuitemradio"); item.dataset.view = view; item.textContent = names[view]; item.addEventListener("click", () => { this.onPick(view); this.close(); }); this.menu.appendChild(item);
		}
		this.viewButton.addEventListener("click", () => { if (!this.menu.hidden) this.close(); else { this.menu.hidden = false; this.viewButton.setAttribute("aria-expanded", "true"); (this.menu.querySelector('[aria-checked="true"]') as HTMLElement || this.menu.firstElementChild as HTMLElement)?.focus(); } });
		this.menu.addEventListener("keydown", event => { const items = Array.from(this.menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')); const index = items.indexOf(document.activeElement as HTMLElement); if (event.key === "Escape") { event.preventDefault(); this.close(); this.viewButton.focus(); } else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); } });
		this.root.append(this.svg, this.viewButton, this.menu); document.addEventListener("pointerdown", this.outside); this.update(0, 0, "free");
	}
	private close() { this.menu.hidden = true; this.viewButton.setAttribute("aria-expanded", "false"); }
	update(yaw: number, pitch: number, view: SceneViewName) {
		const projected = projectAxes(yaw, pitch);
		const state = ends.map(end => { const p = projected[end.key]; return `${(44 + p.x * 29).toFixed(1)},${(44 + p.y * 29).toFixed(1)},${((end.label ? 8 : 5) + p.depth * 1.5).toFixed(1)}`; }).join("|");
		if (state !== this.last) {
			this.last = state;
			ends.forEach((end, i) => { const [x, y, r] = state.split("|")[i].split(","), n = this.nodes.get(end.key)!; n.line.setAttribute("x2", x); n.line.setAttribute("y2", y); n.circle.setAttribute("cx", x); n.circle.setAttribute("cy", y); n.circle.setAttribute("r", r); n.text.setAttribute("x", x); n.text.setAttribute("y", y); const hit = n.group.children[3]; hit.setAttribute("cx", x); hit.setAttribute("cy", y); });
		}
		const ordered = [...ends].sort((a, b) => projected[a.key].depth - projected[b.key].depth).map(end => end.key).join(",");
		if (ordered !== this.order) { this.order = ordered; ordered.split(",").forEach(key => this.svg.appendChild(this.nodes.get(key)!.group)); }
		if (this.view !== view || !this.viewButton.textContent) { this.view = view; this.viewButton.textContent = names[view]; this.viewButton.setAttribute("aria-label", `Vista: ${names[view]}`); this.menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]').forEach(item => item.setAttribute("aria-checked", String(item.dataset.view === view))); }
	}
	dispose() { document.removeEventListener("pointerdown", this.outside); this.root.remove(); }
}
