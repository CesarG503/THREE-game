import { VEHICLE_FAMILIES } from "../../../../server/shared/vehicleContract";
import type { SceneViewName } from "../../editor/scene/SceneViewCamera";
import { SceneGizmo } from "../../editor/scene/SceneGizmo";
import type { DriveReadout } from "../../vehicles/TestDrive";
import { spotsFor } from "../../vehicles/TestTrack";
import { VehicleDash } from "../../vehicles/VehicleDash";
import { button, el, icon, rerender, select, textField } from "../actors/actorUi";
import type { StudioIconName } from "../studio/StudioIcons";
import { VehicleHome } from "./vehicleHome";
import { VehicleOutline, wheelName } from "./vehicleOutline";
import { VehiclePanels } from "./vehiclePanels";
import { AID_COLORS, type GizmoMode, type RigAid } from "./VehicleStage";
import type { StudioArea, VehicleStudio } from "./VehicleStudio";
import { ensureVehicleStudioStyles } from "./vehicleStudioStyles";
import type { Child } from "./vehicleUi";

const AREAS: { id: StudioArea; icon: StudioIconName }[] = [{ id: "design", icon: "box" }, { id: "rig", icon: "disc" }, { id: "drive", icon: "sliders" }, { id: "seats", icon: "user" }, { id: "cameras", icon: "camera" }];
const DRIVING = { land: "Conducción", air: "Vuelo", water: "Navegación" };
const AID_NAMES: Record<RigAid, string> = { chassis: "Chasis", wheels: "Ruedas y suspensión", com: "Centro de masa", rotors: "Rotores y hélices", water: "Línea de agua", seats: "Asientos", cameras: "Cámaras" };
const TOP = 52;
export interface PlanOption { id: string; label: string; notes: string[] }

/** Frame of the studio: header, tools, test track and questions. What is inside the panels lives in their own files. */
export class VehicleStudioView {
	private root = el("div", { attrs: { id: "viper-vehicle-studio" } });
	private top = el("header", { class: "vv-top" });
	private left = el("aside", { class: "vv-side vv-left", attrs: { "aria-label": "Partes del vehículo" } });
	private right = el("aside", { class: "vv-side vv-right", attrs: { "aria-label": "Ajustes" } });
	private stage = el("div", { class: "vv-stage" });
	private bar = el("div", { class: "vv-tools", attrs: { role: "toolbar", "aria-label": "Herramientas" } });
	private homePage = el("section", { class: "vv-home", attrs: { "aria-label": "Biblioteca de vehículos" } });
	private quick = el("aside", { class: "vv-quick", attrs: { "aria-label": "Ajustes rápidos" } });
	private dash = el("div", { class: "vv-dash" });
	private note = el("div", { class: "vv-toast", attrs: { role: "status", "aria-live": "polite" } });
	private busy = el("div", { class: "vv-busy", attrs: { role: "status" } });
	private dialog: HTMLElement | null = null;
	private closeDialog: (() => void) | null = null;
	private gizmo: SceneGizmo;
	private file = el("input", { attrs: { type: "file", accept: ".glb,.json,.viper", hidden: "" } });
	private menu: "save" | "aids" | null = null;
	private held = false;
	private noteTimer = 0;
	private line: VehicleDash | null = null;
	private shocks: { root: HTMLElement; bars: HTMLElement[] } | null = null;
	private help = el("div", { class: "vv-keys" });
	private helpOpen = true;
	private helpTimer = 0;
	private abort = new AbortController();
	private home: VehicleHome;
	private outline: VehicleOutline;
	private panels: VehiclePanels;

	constructor(private studio: VehicleStudio) {
		this.gizmo = new SceneGizmo((view: SceneViewName) => studio.lookFrom(view));
		this.home = new VehicleHome(studio, () => this.file.click()); this.outline = new VehicleOutline(studio); this.panels = new VehiclePanels(studio, () => this.held);
	}
	mount() {
		ensureVehicleStudioStyles();
		this.stage.append(this.gizmo.root, this.bar, this.dash, this.busy);
		this.root.append(this.top, this.left, this.right, this.stage, this.quick, this.homePage, this.note, this.file); document.body.append(this.root);
		const options = { signal: this.abort.signal };
		this.file.addEventListener("change", () => { const file = this.file.files?.[0]; this.file.value = ""; if (file) void this.studio.openFile(file); }, options);
		// Building the panel again under the finger would let go of the slider or close the colour picker.
		this.root.addEventListener("pointerdown", (e) => { if ((e.target as HTMLElement).matches?.("input[type=range]")) this.held = true; if (this.menu && !(e.target as HTMLElement).closest(".vv-menu-host")) { this.menu = null; this.studio.refresh(); } }, options);
		window.addEventListener("pointerup", () => { if (this.held) { this.held = false; this.studio.refresh(); } }, options);
		this.root.addEventListener("focusout", (e) => { if ((e.target as HTMLElement).matches?.("input[type=color]")) setTimeout(() => this.studio.active && this.studio.refresh(), 0); }, options);
	}
	private get choosingColor() { return !!document.activeElement?.matches?.("#viper-vehicle-studio input[type=color]"); }
	/** The list says nothing while the driving is adjusted. */
	private get listShown() { return this.studio.listOpen && this.studio.area !== "drive"; }
	insets() { const s = this.studio, narrow = window.innerWidth < 1400; return s.driving ? { left: 0, top: 0, right: 0, bottom: 0 } : s.home ? { left: 0, top: TOP, right: 0, bottom: 0 } : { left: this.listShown ? narrow ? 236 : 268 : 0, top: TOP, right: narrow ? 292 : 324, bottom: 0 }; }
	render() {
		const s = this.studio, inset = this.insets();
		this.root.dataset.mode = s.home ? "home" : s.driving ? "drive" : "edit";
		for (const [k, v] of Object.entries(inset)) this.root.style.setProperty(`--vv-${k}`, `${v}px`);
		rerender(this.top, () => s.driving ? this.driveHeader() : this.header());
		this.homePage.hidden = !s.home; if (s.home) rerender(this.homePage, () => this.home.build());
		this.left.hidden = s.home || s.driving || !this.listShown; this.right.hidden = s.home || s.driving; this.bar.hidden = s.home || s.driving || s.area === "drive"; this.quick.hidden = !s.driving || !s.tuning;
		if (!this.left.hidden) rerender(this.left, () => this.outline.build());
		if (!this.held && !this.choosingColor) {
			if (!this.right.hidden) rerender(this.right, () => this.panels.build());
			if (s.driving && !this.line) this.startDash();
			if (!this.quick.hidden) rerender(this.quick, () => this.quickPanel());
		}
		if (!this.bar.hidden) rerender(this.bar, () => this.tools());
		if (!s.driving && this.line) { this.line = this.shocks = null; clearTimeout(this.helpTimer); this.dash.replaceChildren(); }
		this.busy.textContent = s.busy; this.busy.hidden = !s.busy;
	}
	showOrientation(yaw: number, pitch: number, view: SceneViewName) { this.gizmo.update(yaw, pitch, view); }
	toast(text: string) { this.note.textContent = text; this.note.classList.add("on"); clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => this.note.classList.remove("on"), Math.max(4200, text.length * 65)); }

	quiet() { clearTimeout(this.noteTimer); this.note.classList.remove("on"); }

	// ---- questions ----
	private show<T>(title: string, build: (done: (value: T) => void) => Child[], cancelled: T): Promise<T> {
		this.closeDialog?.();
		return new Promise((resolve) => {
			const back = (document.activeElement as HTMLElement | null)?.dataset?.key, done = (value: T) => { this.dialog?.remove(); this.dialog = this.closeDialog = null; if (back) this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(back)}"]`)?.focus(); resolve(value); };
			this.closeDialog = () => done(cancelled);
			this.dialog = el("div", { class: "vv-dialog", attrs: { role: "alertdialog", "aria-modal": "true", "aria-label": title } }, el("div", {}, el("h2", {}, title), ...build(done)));
			this.root.append(this.dialog); this.dialog.querySelector<HTMLElement>(".primary")?.focus();
		});
	}
	choose(title: string, text: string, options: { id: string; label: string; primary?: boolean }[]): Promise<string> {
		return this.show<string>(title, (done) => [el("p", {}, text), el("div", { class: "vv-answers" }, ...options.map((o) => button(o.label, () => done(o.id), { class: o.primary ? "primary" : "" })))], "");
	}
	async ask(title: string, text: string, yes: string, no: string) { return await this.choose(title, text, [{ id: "", label: no }, { id: "yes", label: yes, primary: true }]) === "yes"; }
	/** Several ways of doing something, each with what it would change. */
	plan(title: string, text: string, options: PlanOption[], extra = "", [no, yes] = ["Dejarlo como está", "Aplicar"]): Promise<{ id: string; extra: boolean } | null> {
		return this.show<{ id: string; extra: boolean } | null>(title, (done) => {
			const radios = options.map((o, i) => { const input = el("input", { attrs: { type: "radio", name: "vv-plan", value: o.id } }); input.checked = i === 0; return input; }), more = el("input", { attrs: { type: "checkbox" } });
			return [el("p", {}, text), el("div", { class: "vv-plans", attrs: { role: "radiogroup", "aria-label": title } }, ...options.map((o, i) => el("label", {}, radios[i], el("span", {}, el("b", {}, o.label), el("ul", {}, ...o.notes.map((n) => el("li", {}, n))))))),
				extra && el("label", { class: "vv-check" }, more, el("span", {}, extra)), el("div", { class: "vv-answers" }, button(no, () => done(null)), button(yes, () => done({ id: radios.find((r) => r.checked)?.value ?? options[0].id, extra: more.checked }), { class: "primary" }))];
		}, null);
	}
	handleKey(event: KeyboardEvent): boolean {
		if (this.dialog) {
			if (event.code === "Escape") this.closeDialog?.();
			else if (event.code === "Tab") { const all = [...this.dialog.querySelectorAll<HTMLElement>("button, input")], at = all.indexOf(document.activeElement as HTMLElement); all[(at + (event.shiftKey ? all.length - 1 : 1)) % all.length]?.focus(); }
			else return false;
			return true;
		}
		if (this.menu && event.code === "Escape") { this.menu = null; this.studio.refresh(); return true; }
		return false;
	}
	/** A question is open: nothing behind it listens to the keyboard. */
	get asking() { return !!this.dialog; }
	dispose() { this.closeDialog?.(); clearTimeout(this.noteTimer); clearTimeout(this.helpTimer); this.abort.abort(); this.gizmo.dispose(); this.root.remove(); }

	// ---- top ----
	private areaName(id: StudioArea) { return { design: "Diseño", rig: "Rigging", drive: DRIVING[VEHICLE_FAMILIES[this.studio.definition.controller].medium], seats: "Asientos", cameras: "Cámaras y sonido" }[id]; }
	private header(): Child[] {
		const s = this.studio, d = s.draft;
		if (s.home) return [el("b", { class: "vv-brand" }, "VEHICLES"), el("span", { class: "vv-space" }), button("Cerrar", () => s.close(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
		const name = textField({ label: "Nombre del vehículo", key: "name", value: s.definition.name, max: 60, onCommit: (value) => d.edit((x) => { x.definition.name = value.trim() || s.definition.name; }) }); name.classList.add("vv-name");
		const saveMenu = el("div", { class: "vv-menu-host" }, button(s.targetId ? "Aplicar al mapa" : "Guardar", () => (s.targetId ? s.applyToMap() : void s.save()), { icon: s.targetId ? "check" : "save", key: "save", title: s.targetId ? "Cambia el vehículo que está en el mapa" : "Ctrl+S", disabled: !!s.busy }),
			button("Más opciones para guardar", () => { this.menu = this.menu === "save" ? null : "save"; s.refresh(); }, { icon: "chevron-down", iconOnly: true, key: "save-more", attrs: { "aria-expanded": String(this.menu === "save") } }),
			this.menu === "save" && el("div", { class: "vv-menu", attrs: { role: "menu" } }, ...this.menuItems([
				s.targetId ? ["save", "Guardar en mi biblioteca", () => void s.save()] : null, ["plus", "Colocar en el mapa", () => void s.placeOnMap()], d.document.prefabId ? ["copy", "Guardar como otro vehículo", () => void s.save(true)] : null,
				["download", "Exportar vehículo VIPER", () => void s.exportPackage()], ["box", "Exportar solo el modelo (GLB)", () => void s.exportModel()]])));
		return [button("Biblioteca", () => s.showHome(true), { icon: "home", iconOnly: true, key: "home", class: "ghost" }), name, el("span", { class: `vv-state ${d.dirty ? "on" : ""}` }, d.dirty ? "Sin guardar" : d.document.prefabId ? "Guardado" : ""), el("span", { class: "vv-space" }),
			el("nav", { class: "vv-areas", attrs: { "aria-label": "Áreas" } }, ...AREAS.map((a, i) => el("button", { class: s.area === a.id ? "on" : "", key: `area-${a.id}`, title: `${this.areaName(a.id)} (${i + 1})`, attrs: { "aria-pressed": String(s.area === a.id) }, on: { click: () => s.setArea(a.id) } }, icon(a.icon, 15), this.areaName(a.id)))),
			el("span", { class: "vv-space" }), button("Deshacer", () => s.travel(true), { icon: "undo", iconOnly: true, key: "undo", class: "ghost", disabled: !d.canUndo }), button("Rehacer", () => s.travel(false), { icon: "redo", iconOnly: true, key: "redo", class: "ghost", disabled: !d.canRedo }),
			saveMenu, button("Probar", () => s.startDrive(), { icon: "play", key: "drive", class: "primary", title: "Conducirlo en la pista (P)" }), button("Cerrar", () => void s.leave(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
	}
	private menuItems(items: ([StudioIconName, string, () => void] | null)[]) { return items.filter((i): i is [StudioIconName, string, () => void] => !!i).map(([name, label, run]) => { const b = button(label, () => { this.menu = null; this.studio.refresh(); run(); }, { icon: name, class: "ghost" }); b.setAttribute("role", "menuitem"); return b; }); }

	// ---- over the scene ----
	private tools(): Child[] {
		const s = this.studio;
		const mode = (id: GizmoMode, label: string, path: string, key: string) => { const b = button(`${label} (${key})`, () => s.setMode(id), { iconOnly: true, key: `mode-${id}`, class: s.mode === id && s.selection ? "on" : "", disabled: !s.selection || !s.modes.includes(id) }); b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return b; };
		const aid = (label: string, color: string | null, on: boolean, run: () => void) => { const input = el("input", { key: `aid-${label}`, attrs: { type: "checkbox" } }), dot = el("i", { class: "vv-dot" }); input.checked = on; input.addEventListener("change", run); if (color) dot.style.background = color; return el("label", { class: "vv-check" }, input, color && dot, el("span", {}, label)); };
		return [button(s.listOpen ? "Ocultar la lista" : "Mostrar la lista", () => s.setList(!s.listOpen), { icon: "layers", iconOnly: true, key: "list", class: s.listOpen ? "on" : "", attrs: { "aria-pressed": String(s.listOpen) } }), el("i", { class: "vv-sep" }),
			s.selection && [mode("translate", "Mover", '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>', "W"), mode("rotate", "Rotar", '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', "E"), mode("scale", "Tamaño", '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', "R"), button("Imán: pasos de 5 cm y 15°", () => s.setSnap(!s.snap), { icon: "magnet", iconOnly: true, key: "snap", class: s.snap ? "on" : "", attrs: { "aria-pressed": String(s.snap) } }), el("i", { class: "vv-sep" })],
			s.area === "rig" && s.definition.wheels.length > 1 && button("Simetría entre ruedas", () => s.setSymmetry(!s.symmetry), { icon: "flip", iconOnly: true, key: "sym", class: s.symmetry ? "on" : "", attrs: { "aria-pressed": String(s.symmetry) } }), button(s.selection ? "Enfocar lo elegido (F)" : "Ver el vehículo entero (F)", () => s.frameSelection(), { icon: "crosshair", iconOnly: true, key: "frame" }),
			el("div", { class: "vv-menu-host" }, button("Ayudas visibles", () => { this.menu = this.menu === "aids" ? null : "aids"; s.refresh(); }, { icon: "eye", iconOnly: true, key: "aids", attrs: { "aria-expanded": String(this.menu === "aids") } }), this.menu === "aids" && el("div", { class: "vv-menu up" }, ...s.familyAids.map((id) => aid(AID_NAMES[id], AID_COLORS[id], s.aidShown(id), () => s.toggleAid(id))), el("i", { class: "vv-rule" }), aid("Ver las ayudas a través", null, s.xray, () => s.setXray(!s.xray))))].flat();
	}

	// ---- test track ----
	private driveHeader(): Child[] {
		const s = this.studio, spots = spotsFor(s.definition.controller);
		return [button("Volver al Studio", () => s.stopDrive(), { icon: "arrow-left", key: "back", title: "Esc" }), el("b", { class: "vv-title-drive" }, s.definition.name), el("span", { class: "vv-space" }),
			select({ label: "Zona de la pista", key: "spot", value: s.testDrive?.spotId ?? "", choices: spots.map((x) => ({ value: x.id, label: x.name })), onPick: (id) => s.startDrive(id) }),
			button("Reiniciar", () => s.startDrive(), { icon: "repeat", key: "restart", title: "R" }), button("Cámara", () => { s.testDrive?.nextCamera(); }, { icon: "camera", key: "next-camera", title: "C" }),
			button("Ajustes", () => s.setTuning(!s.tuning), { icon: "sliders", key: "tuning", class: s.tuning ? "on" : "", title: "H", attrs: { "aria-pressed": String(s.tuning) } }), button("Teclas", () => { this.helpOpen = !this.helpOpen; clearTimeout(this.helpTimer); this.help.classList.toggle("on", this.helpOpen); }, { icon: "help", iconOnly: true, key: "keys", class: "ghost" })];
	}
	private quickPanel(): Child[] {
		const s = this.studio;
		return [s.needsRestart && el("div", { class: "vv-note warn" }, "Cambió el tamaño o el chasis.", button("Reiniciar para aplicar", () => s.startDrive(), { icon: "repeat", class: "wide" })), ...this.panels.drive(true), this.shocks?.root, el("p", { class: "vv-hint" }, "Los cambios se sienten al instante. H oculta este panel.")];
	}
	private startDash() {
		const d = this.studio.definition, { medium } = VEHICLE_FAMILIES[d.controller];
		this.line = new VehicleDash();
		if (d.controller === "wheeled") { const cells = d.wheels.map((w) => el("span", { class: "vv-shock", title: wheelName(w, d.wheels) }, el("i"))); this.shocks = { root: el("div", { class: "vv-shocks" }, el("span", {}, "Recorrido de la suspensión"), el("div", {}, ...cells)), bars: cells.map((c) => c.firstElementChild as HTMLElement) }; }
		const keys = d.controller === "motorbike" ? ["W S acelerar y frenar", "A D doblar", "Shift derrapar", "Espacio saltar"] : d.controller === "wheeled" ? ["W S acelerar y frenar", "A D doblar", "Shift freno de mano"] : medium === "water" ? ["W S avanzar y retroceder", "A D timón"] : d.controller === "helicopter" ? ["Espacio subir", "Shift bajar", "W S inclinarse", "A D girar"] : ["Espacio más motor", "Shift menos motor y frenar", "S levantar la nariz", "W bajarla", "A D inclinar las alas"];
		this.help.replaceChildren(...[...keys, "G cambiar de asiento", "Esc volver"].map((k) => el("span", {}, k))); this.helpOpen = true; this.help.classList.add("on");
		clearTimeout(this.helpTimer); this.helpTimer = window.setTimeout(() => { this.helpOpen = false; this.help.classList.remove("on"); }, medium === "air" ? 20000 : 9000);
		this.dash.replaceChildren(el("div", { class: "vv-line" }, this.line.element), this.help);
	}
	showDrive(r: DriveReadout) {
		if (!this.line) return;
		if (r.dash) this.line.update(r.dash);
		this.shocks?.bars.forEach((bar, i) => { bar.style.transform = `scaleY(${(r.compression[i] ?? 0).toFixed(3)})`; bar.parentElement!.classList.toggle("air", r.contact[i] === false); });
	}
}
