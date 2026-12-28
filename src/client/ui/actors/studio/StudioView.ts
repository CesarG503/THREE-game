import { FlightPad } from "../../../editor/scene/FlightPad";
import { SceneGizmo } from "../../../editor/scene/SceneGizmo";
import type { SceneViewName } from "../../../editor/scene/SceneViewCamera";
import { button, el, field, icon, rerender, segmented, select, slider } from "../actorUi";
import type { StudioIconName } from "../../studio/StudioIcons";
import { ensureStudioStyles } from "./studioStyles";
import type { StudioActions, StudioState, StudioTool } from "./studioTypes";

export interface StudioInsets { left: number; top: number; right: number; bottom: number }

export class StudioView {
	private root: HTMLElement | null = null;
	private regions: Record<string, HTMLElement> = {};
	private signatures: Record<string, string> = {};
	private layout = "";
	private gizmo: SceneGizmo | null = null;
	private state: StudioState | null = null;
	private popover = false;
	private help = false;
	private dragging = false;
	private speedTimer = 0;
	private speedValue = NaN;
	private flying = false;
	private flightPad: FlightPad | null = null;
	private flown = false;
	private outside = (event: Event) => { if (this.popover && !this.regions.widgets?.contains(event.target as Node)) this.closePopover(); };
	private pointerEnd = () => { if (!this.dragging) return; this.dragging = false; if (this.state) this.render(this.state); };
	constructor(private actions: StudioActions) {}
	mount() {
		if (this.root) return;
		ensureStudioStyles();
		try { this.flown = localStorage.getItem("viper.actorStudio.flown") === "1"; } catch {}
		this.flightPad = new FlightPad(() => {}); this.flightPad.root.style.cssText = "position:absolute;left:calc(var(--st-left) + 12px);bottom:52px;pointer-events:none";
		const root = el("div", { attrs: { id: "viper-actor-studio" } });
		root.addEventListener("pointerdown", event => {
			const target = event.target as HTMLElement;
			if (event.pointerType === "mouse" && target.closest("button")) event.preventDefault();
			if (target instanceof HTMLInputElement && target.type === "range") this.dragging = true;
		});
		for (const name of ["bar", "cast", "inspector", "transport"]) { const host = el("div", { class: `st-${name}` }); this.regions[name] = host; root.append(host); }
		const widgets = el("div", { class: "st-widgets" }); this.regions.widgets = widgets;
		this.gizmo = new SceneGizmo(view => this.actions.lookFrom(view));
		this.regions.sight = el("div", { class: "st-sight" });
		this.regions.speed = el("div", { class: "st-speed", attrs: { "aria-hidden": "true" } });
		widgets.append(this.gizmo.root, this.regions.sight);
		this.regions.flight = el("div", { class: "st-flight" }); this.regions.help = el("div", { class: "st-help-host" });
		root.append(widgets, this.regions.speed, this.regions.flight, this.regions.help, this.flightPad.root);
		document.body.append(root); this.root = root;
		document.addEventListener("pointerdown", this.outside); window.addEventListener("pointerup", this.pointerEnd); window.addEventListener("pointercancel", this.pointerEnd);
	}
	insets(state: StudioState): StudioInsets {
		return { top: 44, left: state.maximized ? 0 : state.castOpen && window.innerWidth >= 1500 ? 184 : 48, right: state.maximized ? 0 : !state.inspectorOpen ? 40 : window.innerWidth >= 1700 ? 300 : 292, bottom: !state.maximized && state.transport ? 44 : 0 };
	}
	render(state: StudioState) {
		if (!this.root) return;
		this.state = state;
		if (state.flying && !this.flown) { this.flown = true; try { localStorage.setItem("viper.actorStudio.flown", "1"); } catch {} }
		if (this.flightPad) this.flightPad.root.hidden = !state.flying;
		if (state.maximized && this.popover) this.popover = false;
		const ins = this.insets(state);
		const layout = JSON.stringify([ins, state.maximized, state.inspectorOpen, state.inspector.kind]);
		if (layout !== this.layout) {
			this.layout = layout;
			for (const [key, value] of Object.entries(ins)) document.body.style.setProperty(`--st-${key}`, `${value}px`);
			document.body.classList.toggle("viper-studio-maximized", state.maximized);
			document.body.classList.toggle("viper-studio-inspector-closed", !state.inspectorOpen || state.inspector.kind !== "actor");
			this.root.classList.toggle("maximized", state.maximized);
		}
		this.region("bar", [state.tool, state.space, state.canUndo, state.canRedo, state.status, state.maximized, state.flying], () => this.bar(state));
		this.region("cast", [state.castOpen, state.cast], () => this.cast(state));
		this.region("inspector", [state.inspectorOpen, state.inspector, state.camera], () => this.inspector(state), this.dragging);
		this.region("transport", state.transport, () => this.transport(state));
		this.region("sight", [this.popover, state.levels, state.sight, state.camera], () => this.sight(state), this.dragging);
		this.region("flight", [state.flying, state.tool === "route", this.flown], () => state.flying ? [el("span", { class: "st-cross" }), el("span", { class: "st-flight-hint" }, `W A S D avanza, E y Q suben y bajan · Clic o Enter ${state.tool === "route" ? "agrega un punto" : "elige"} · Espacio sale`)] : !this.flown ? [el("span", { class: "st-flight-hint" }, "Para volar tocá Volar o apretá Espacio")] : []);
		this.region("help", this.help, () => this.helpSheet());
	}
	updateFlightKeys(keys: Iterable<string>) { this.flightPad?.show(keys); }
	private region(name: string, value: unknown, build: () => (Node | string | null | false)[], defer = false) {
		const signature = JSON.stringify(value); if (this.signatures[name] === signature || defer) return;
		const scroll = Array.from(this.regions[name].querySelectorAll<HTMLElement>("[data-scroll]")).map(node => [node.dataset.scroll, node.scrollTop, node.scrollLeft] as const);
		this.signatures[name] = signature; rerender(this.regions[name], build);
		for (const [key, top, left] of scroll) { const node = this.regions[name].querySelector<HTMLElement>(`[data-scroll="${key}"]`); if (node) { node.scrollTop = top; node.scrollLeft = left; } }
	}
	private btn(label: string, action: () => void, name?: StudioIconName, options: { only?: boolean; class?: string; disabled?: boolean; pressed?: boolean; title?: string } = {}) {
		const node = button(label, action, { icon: name, iconOnly: options.only, class: options.class, disabled: options.disabled });
		node.title = options.title || label; node.setAttribute("aria-label", label);
		if (options.pressed !== undefined) node.setAttribute("aria-pressed", String(options.pressed));
		return node;
	}
	private inline(kind: "move" | "scale" | "route") {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "16"); svg.setAttribute("height", "16"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
		const path = document.createElementNS(svg.namespaceURI, "path"); path.setAttribute("d", { move: "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3", scale: "M4 13h7v7H4zM9 4h11v11M20 4l-7 7", route: "M5 18c2-8 7 1 8-7s4-5 6-5M5 18h.01M19 6h.01" }[kind]); svg.append(path); return svg;
	}
	private bar(s: StudioState) {
		const tools: [StudioTool, string, StudioIconName | null][] = [["hand", "Mano", "hand"], ["select", "Seleccionar", "cursor"], ["move", "Mover", null], ["rotate", "Rotar", "rotate"], ["scale", "Escalar", null], ["route", "Ruta", null]];
		const group = el("div", { class: "st-tools" }, ...tools.map(([id, label, ico]) => {
			const b = this.btn(`${label} (${{ hand: "Q", select: "V", move: "W", rotate: "E", scale: "R", route: "T" }[id]})`, () => this.actions.setTool(id), ico || undefined, { only: true, class: `${s.tool === id ? "on" : ""} ${id === "route" ? "st-route" : ""}`, pressed: s.tool === id });
			if (!ico) b.append(this.inline(id as "move" | "scale" | "route")); if (id === "route") b.append(el("span", { class: "st-optional" }, "Ruta")); return b;
		}));
		return [el("strong", { class: "st-brand" }, "ACTORS STUDIO"), group,
			this.btn(s.space === "local" ? "Local" : "Global", () => this.actions.setSpace(s.space === "local" ? "world" : "local")), el("i", { class: "st-sep" }),
			this.btn("Deshacer", () => this.actions.undo(), "undo", { only: true, disabled: !s.canUndo }), this.btn("Rehacer", () => this.actions.redo(), "redo", { only: true, disabled: !s.canRedo }),
			el("span", { class: "st-spacer" }), this.btn(s.flying ? "Dejar de volar" : "Volar", () => this.actions.toggleFlight(), "fly", { class: s.flying ? "on" : "", pressed: s.flying }), this.btn("Atajos (?)", () => this.actions.toggleHelp(), "help", { only: true }), (() => { const b = this.btn("Enfocar", () => this.actions.focus(), "crosshair", { only: true }); b.append(el("span", { class: "st-optional" }, "Enfocar")); return b; })(),
			this.btn("Vista general", () => this.actions.overview(), "home", { only: true }), this.btn(s.maximized ? "Restaurar mapa" : "Maximizar mapa", () => this.actions.toggleMaximized(), s.maximized ? "minimize" : "maximize", { only: true, pressed: s.maximized }),
			el("span", { class: `st-status ${s.status.tone}`, title: s.status.text, attrs: { role: "status", "aria-live": "polite" } }, s.status.text),
			this.btn("Guardar", () => this.actions.save(), "save", { class: "primary" }), this.btn("Salir", () => this.actions.exit(), "x")];
	}
	private cast(s: StudioState) {
		const actors = s.cast.filter(x => x.kind === "actor"), places = s.cast.filter(x => x.kind === "place");
		const toggle = this.btn(s.castOpen ? "Contraer personajes" : "Mostrar personajes", () => this.actions.toggleCast(), "chevron-right", { only: true, class: s.castOpen ? "st-flip" : "" });
		const add = () => this.btn("Agregar personaje", () => this.actions.addActor(), "plus", { only: !s.castOpen, class: s.castOpen ? "primary" : "" });
		const row = (item: StudioState["cast"][number]) => {
			const b = this.btn(item.name, () => this.actions.select(item.id), undefined, { only: true, class: `st-cast-row ${item.selected ? "on" : ""}` });
			b.addEventListener("dblclick", () => this.actions.selectAndFocus(item.id));
			if (s.castOpen) b.append(el("span", { class: "st-cast-name" }, item.name), el("small", {}, item.detail));
			else b.append(el("span", { class: item.kind === "place" ? "st-place" : "st-avatar" }, item.kind === "place" ? icon("box", 15) : item.name.trim().slice(0, 2).toUpperCase()));
			return b;
		};
		this.regions.cast.classList.toggle("expanded", s.castOpen);
		return [el("div", { class: "st-cast-head" }, s.castOpen && el("strong", {}, "Personajes"), toggle, s.castOpen && this.btn("Agregar personaje", () => this.actions.addActor(), "plus", { only: true })),
			el("div", { class: "st-cast-scroll", attrs: { "data-scroll": "cast" } }, ...actors.map(row), !actors.length && s.castOpen && el("div", { class: "st-empty" }, "Todavía no hay personajes.", add()), s.castOpen && places.length > 0 && el("strong", { class: "st-section-title" }, "Lugares"), ...places.map(row), !s.castOpen && add())];
	}
	private toggle(label: string, value: boolean, action: () => void) { return this.btn(label, action, undefined, { class: `st-toggle ${value ? "on" : ""}`, pressed: value }); }
	private inspector(s: StudioState) {
		if (!s.inspectorOpen) return [this.btn("Abrir inspector", () => this.actions.toggleInspector(), "chevron-right", { only: true, class: "st-flip" })];
		if (s.inspector.kind === "actor") return [];
		const object = s.inspector.kind === "object" ? s.inspector : null;
		const controls = [["Espacio", "Volar sin sostener nada"], ["Flechas", "Mover la cámara"], ["Clic derecho", "Mirar; corto, abre el menú"], ["Doble clic", "Viajar a ese lugar"], ["Shift + clic", "Que el personaje vaya ahí"], ["Tab", "Siguiente personaje"], ["F", "Enfocar"]];
		return [el("div", { class: "st-inspector-head" }, el("strong", {}, object ? object.name : "Inspector"), this.btn("Contraer inspector", () => this.actions.toggleInspector(), "chevron-right", { only: true })),
			el("div", { class: "st-inspector-body", attrs: { "data-scroll": "inspector" } }, object ? el("div", { class: "st-object" }, el("small", {}, object.type), el("div", { class: "st-row" }, this.btn("Enfocar", () => this.actions.focus(), "crosshair"), this.btn("Deseleccionar", () => this.actions.deselect()))) : el("p", {}, "Elegí un personaje en el mapa o en la lista."),
			el("strong", { class: "st-section-title" }, "Controles"), el("div", { class: "st-controls" }, ...controls.flatMap(([key, text]) => [el("kbd", {}, key), el("span", {}, text)])), this.btn("Ver todos los atajos", () => this.actions.toggleHelp()), el("strong", { class: "st-section-title" }, "Cámara"), ...this.cameraControls(s))];
	}
	private cameraControls(s: StudioState) {
		const speed = Math.log(Math.max(.5, Math.min(60, s.camera.speed)) / .5) / Math.log(120);
		return [slider({ label: "Velocidad", min: 0, max: 1, step: .001, value: speed, format: v => `${(.5 * Math.pow(120, v)).toFixed(1).replace(".", ",")} m/s`, onInput: v => this.actions.setCamera({ speed: .5 * Math.pow(120, v) }), onCommit: () => {} }),
			slider({ label: "Sensibilidad", min: .03, max: .6, step: .01, value: s.camera.sensitivity, format: v => `${Math.round(v / .15 * 100)} %`, onInput: v => this.actions.setCamera({ sensitivity: v }), onCommit: () => {} }),
			this.toggle("Movimiento suave", s.camera.smooth, () => this.actions.setCamera({ smooth: !s.camera.smooth })), this.toggle("Invertir eje vertical", s.camera.invertY, () => this.actions.setCamera({ invertY: !s.camera.invertY })),
			segmented("Dispositivo", s.camera.device, [{ id: "auto", label: "Auto" }, { id: "mouse", label: "Mouse" }, { id: "touchpad", label: "Touchpad" }], device => this.actions.setCamera({ device }))];
	}
	private transport(s: StudioState) {
		const t = s.transport; if (!t) return [];
		const run = t.status === "stopped" ? this.btn("Probar", () => this.actions.play(), "play", { class: "primary" }) : t.status === "playing" ? this.btn("Pausar", () => this.actions.pause(), "pause") : this.btn("Continuar", () => this.actions.resume(), "play", { class: "primary" });
		return [run, t.status !== "stopped" && this.btn("Reiniciar", () => this.actions.restart(), "rotate-ccw", { only: true }), t.status !== "stopped" && this.btn("Detener", () => this.actions.stop(), "stop", { only: true }), el("span", { class: "st-transport-label", title: t.label }, t.label), el("i", { class: "st-sep" }),
			el("div", { class: "st-points", key: "points", attrs: { "data-scroll": "points" } }, ...(t.points.length ? t.points.map(p => { const b = this.btn(p.label, () => this.actions.selectPoint(p.id), undefined, { only: true, class: `st-point ${p.selected ? "on" : ""} ${p.current ? "current" : ""}` }); b.append(el("span", { class: `st-number ${p.kind}` }, String(p.number)), el("span", {}, p.label)); return b; }) : [el("span", { class: "st-muted" }, "Sin recorrido. Elegí la herramienta Ruta y hacé clic en el suelo.")])),
			this.btn("Seguir", () => this.actions.setFollow(!t.follow), "camera", { class: t.follow ? "on" : "", pressed: t.follow, title: "La cámara acompaña al personaje durante la prueba" })];
	}
	private sight(s: StudioState) {
		const panel = this.popover && el("div", { class: "st-popover" }, s.levels.length > 1 && field("Planta", select({ label: "Planta", key: "level", value: String(s.sight.level), choices: s.levels.map((label, i) => ({ value: String(i), label })), onPick: v => this.actions.setSight({ level: Number(v) }) })),
			...([["Ocultar techos", "roofsHidden"], ["Niebla", "fog"], ["Grilla", "grid"], ["Mi personaje", "avatar"]] as const).map(([label, key]) => this.toggle(label, s.sight[key], () => this.actions.setSight({ [key]: !s.sight[key] }))), el("strong", { class: "st-section-title" }, "Cámara"), ...this.cameraControls(s));
		return [panel, this.btn("Vista", () => { this.popover = !this.popover; if (this.state) this.render(this.state); }, "eye", { pressed: this.popover })];
	}
	private helpSheet() {
		if (!this.help) return [];
		const backdrop = el("div", { class: "st-help-backdrop" });
		backdrop.addEventListener("pointerdown", event => { if (event.target === backdrop) this.closeHelp(); });
		const columns: [string, [string, string][]][] = [
			["Con mouse", [["Espacio", "Volar: mirás moviendo el mouse"], ["Clic derecho", "Volar mientras lo sostenés"], ["Rueda", "Acercar; volando, velocidad"], ["Botón central", "Desplazar"], ["Alt + clic", "Orbitar"], ["Alt + clic der.", "Acercar de a poco"], ["Doble clic", "Viajar o enfocar"], ["Clic der. corto", "Menú rápido"], ["Shift + clic", "Que el personaje vaya ahí"]]],
			["Sin mouse", [["Espacio", "Volar: W A S D, E y Q"], ["Flechas", "Volando, mirar"], ["Enter", "Volando, clic en la cruz"], ["Flechas", "Sin volar, mover la cámara"], ["Ctrl + flechas", "Orbitar"], ["Re Pág / Av Pág", "Subir y bajar"], ["+ / −", "Acercar y alejar"], ["Dos dedos", "Orbitar; con Shift, desplazar"], ["Pellizco", "Acercar"]]],
			["Herramientas", [["Q W E R", "Mano, mover, rotar, escalar"], ["T / V", "Ruta / seleccionar"], ["Tab", "Siguiente personaje"], ["F", "Enfocar"], ["Shift + F", "Seguir al personaje"], ["Ctrl + P", "Probar o detener"], ["X", "Ejes propios o del mapa"], ["G / H", "Grilla / lista"], ["Shift + Espacio", "Maximizar el mapa"], ["Ctrl + Z", "Deshacer"]]],
		];
		backdrop.append(el("div", { class: "st-help-sheet", attrs: { role: "dialog", "aria-label": "Atajos" } }, ...columns.map(([title, rows]) => el("div", {}, el("strong", {}, title), el("div", { class: "st-controls" }, ...rows.flatMap(([key, text]) => [el("kbd", {}, key), el("span", {}, text)]))))));
		return [backdrop];
	}
	toggleHelp() { this.help = !this.help; if (this.state) this.render(this.state); }
	closeHelp() { if (!this.help) return false; this.help = false; if (this.state) this.render(this.state); return true; }

	closePopover() { if (!this.popover) return false; this.popover = false; if (this.state) this.render(this.state); return true; }
	updateOrientation(yaw: number, pitch: number, view: SceneViewName) { this.gizmo?.update(yaw, pitch, view); }
	showSpeed(speed: number, flying: boolean) {
		if (!this.root) return;
		const changed = speed !== this.speedValue, stopped = this.flying && !flying, started = flying && !this.flying;
		this.speedValue = speed; this.flying = flying;
		if (!changed && !stopped && !started) return;
		clearTimeout(this.speedTimer);
		if (!flying && !stopped) return;
		const { speed: badge } = this.regions;
		badge.textContent = `${speed.toFixed(1).replace(".", ",")} m/s`;
		badge.classList.add("visible");
		if (!flying) this.speedTimer = window.setTimeout(() => badge.classList.remove("visible"), 1000);
	}
	dispose() {
		this.flightPad?.dispose(); this.flightPad = null; clearTimeout(this.speedTimer); document.removeEventListener("pointerdown", this.outside); window.removeEventListener("pointerup", this.pointerEnd); window.removeEventListener("pointercancel", this.pointerEnd); this.gizmo?.dispose(); this.gizmo = null; this.root?.remove(); this.root = null; this.state = null; this.popover = false; this.dragging = false; this.signatures = {}; this.layout = ""; this.regions = {};
		document.body.classList.remove("viper-studio-maximized", "viper-studio-inspector-closed"); for (const key of ["left", "right", "top", "bottom"]) document.body.style.removeProperty(`--st-${key}`);
	}
}
