import { handlingRange, PART_SHAPES, VEHICLE_LIMITS, VEHICLE_PROFILES, VEHICLE_SEATS, type PartFinish, type PartShape, type Vec3, type VehicleCamera, type VehicleHandling, type VehicleSeatId, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import type { SceneViewName } from "../../editor/scene/SceneViewCamera";
import { SceneGizmo } from "../../editor/scene/SceneGizmo";
import type { DriveReadout } from "../../vehicles/TestDrive";
import { TRACK_SPOTS } from "../../vehicles/TestTrack";
import { setVehicleComfort, vehicleComfort } from "../../vehicles/vehicleComfort";
import { modelMaterials } from "../../vehicles/VehicleModel";
import { VEHICLE_TEMPLATES } from "../../vehicles/vehicleTemplates";
import { button, el, field, icon, rerender, segmented, select, slider, textField } from "../actors/actorUi";
import type { StudioIconName } from "../studio/StudioIcons";
import { isSupport, across } from "./vehicleDraft";
import { AID_COLORS, type GizmoMode, type RigAid } from "./VehicleStage";
import type { StudioArea, VehicleStudio } from "./VehicleStudio";
import { ensureVehicleStudioStyles } from "./vehicleStudioStyles";

const AREAS: { id: StudioArea; name: string; icon: StudioIconName }[] = [{ id: "design", name: "Diseño", icon: "box" }, { id: "rig", name: "Rigging", icon: "disc" }, { id: "drive", name: "Conducción", icon: "sliders" }, { id: "seats", name: "Asientos", icon: "user" }, { id: "cameras", name: "Cámaras y efectos", icon: "camera" }];
const SHAPES: Record<PartShape, [string, string]> = {
	box: ["Bloque", '<rect x="5" y="8" width="14" height="10" rx="1"/>'], cylinder: ["Cilindro", '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6"/>'], wedge: ["Cuña", '<path d="M4 18h16V7z"/>'], sphere: ["Esfera", '<circle cx="12" cy="12" r="7.5"/><ellipse cx="12" cy="12" rx="7.5" ry="2.6"/>'],
	tube: ["Tubo", '<path d="M4 15 17 6l3 3L7 18z"/>'], panel: ["Panel", '<path d="m3 14 8-6 10 4-8 6z"/>'], profile: ["Perfil", '<path d="M4 18V11l5-1 3-4h5l3 5v7z"/>'], lathe: ["Torno", '<path d="M9 4h6l-1 5 4 5-2 6H8l-2-6 4-5z"/>'],
};
const FINISHES: { value: PartFinish; label: string }[] = [{ value: "paint", label: "Pintura" }, { value: "metal", label: "Metal" }, { value: "matte", label: "Mate" }, { value: "rubber", label: "Goma" }, { value: "glass", label: "Vidrio" }, { value: "light", label: "Luz" }];
const PALETTE = ["#f2f4f5", "#2b3138", "#e6552f", "#f6b73c", "#43d9d0", "#2d6fdb", "#7ac74f", "#8c5bd6", "#d94f70", "#b08d62"];
const SEAT_NAMES: Record<VehicleSeatId, string> = { driver: "Conductor", passenger: "Pasajero", passenger2: "Pasajero 2", passenger3: "Pasajero 3" };
const AID_NAMES: Record<RigAid, string> = { chassis: "Chasis", wheels: "Ruedas y suspensión", com: "Centro de masa", seats: "Asientos", cameras: "Cámaras" };
const HANDLING: { key: Exclude<keyof VehicleHandling, "centerOfMass">; name: string; step: number; unit: string; group: string }[] = [
	{ key: "springHz", name: "Rebotes por segundo", step: 0.05, unit: " /s", group: "Suspensión" }, { key: "bump", name: "Recorrido hacia arriba", step: 0.01, unit: " m", group: "Suspensión" }, { key: "droop", name: "Recorrido hacia abajo", step: 0.01, unit: " m", group: "Suspensión" },
	{ key: "compression", name: "Freno al comprimir", step: 0.05, unit: "", group: "Suspensión" }, { key: "rebound", name: "Freno al extender", step: 0.05, unit: "", group: "Suspensión" }, { key: "antiRoll", name: "Barra antivuelco", step: 0.05, unit: "", group: "Suspensión" },
	{ key: "mass", name: "Masa", step: 10, unit: " kg", group: "Peso" }, { key: "engineBrake", name: "Freno motor", step: 0.5, unit: " m/s²", group: "Peso" },
	{ key: "slideGrip", name: "Agarre al deslizar", step: 0.05, unit: "", group: "Agarre" }, { key: "driftGrip", name: "Agarre con freno de mano", step: 0.05, unit: "", group: "Agarre" },
	{ key: "steerAngle", name: "Giro a baja velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "steerAngleFast", name: "Giro a alta velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "airControl", name: "Control en el aire", step: 0.05, unit: "", group: "Dirección" },
];
const num = (v: number, digits = 2) => Number(v.toFixed(digits)).toLocaleString("es", { maximumFractionDigits: digits });
type Child = Node | string | null | false | undefined;

/** Panels of the studio. They read its state and call it; nothing about the vehicle is kept here. */
export class VehicleStudioView {
	private root = el("div", { attrs: { id: "viper-vehicle-studio" } });
	private top = el("header", { class: "vv-top" });
	private left = el("aside", { class: "vv-side vv-left", attrs: { "aria-label": "Partes del vehículo" } });
	private right = el("aside", { class: "vv-side vv-right", attrs: { "aria-label": "Ajustes" } });
	private stage = el("div", { class: "vv-stage" });
	private bar = el("div", { class: "vv-tools", attrs: { role: "toolbar", "aria-label": "Herramientas" } });
	private homePage = el("section", { class: "vv-home", attrs: { "aria-label": "Empezar" } });
	private dash = el("div", { class: "vv-dash" });
	private note = el("div", { class: "vv-toast", attrs: { role: "status", "aria-live": "polite" } });
	private busy = el("div", { class: "vv-busy", attrs: { role: "status" } });
	private dialog: HTMLElement | null = null;
	private closeDialog: ((value: boolean) => void) | null = null;
	private gizmo: SceneGizmo;
	private file = el("input", { attrs: { type: "file", accept: ".glb,.json,.viper", hidden: "" } });
	private menu: "save" | "aids" | null = null;
	private advanced = false;
	private held = false;
	private noteTimer = 0;
	private parts: { speed: HTMLElement; fuel: HTMLElement; camera: HTMLElement; wheels: HTMLElement[]; slip: HTMLElement } | null = null;
	private leftOpen = true;
	private abort = new AbortController();
	private search = "";

	constructor(private studio: VehicleStudio) { this.gizmo = new SceneGizmo((view: SceneViewName) => studio.lookFrom(view)); }
	mount() {
		ensureVehicleStudioStyles();
		this.stage.append(this.gizmo.root, this.bar, this.dash, this.busy, this.note);
		this.root.append(this.top, this.left, this.right, this.stage, this.homePage, this.file); document.body.append(this.root);
		const options = { signal: this.abort.signal };
		this.file.addEventListener("change", () => { const file = this.file.files?.[0]; this.file.value = ""; if (file) void this.studio.openFile(file); }, options);
		// Building the panel again under the finger would let go of the slider or close the colour picker.
		this.root.addEventListener("pointerdown", (e) => { if ((e.target as HTMLElement).matches?.("input[type=range]")) this.held = true; if (this.menu && !(e.target as HTMLElement).closest(".vv-menu-host")) { this.menu = null; this.studio.refresh(); } }, options);
		window.addEventListener("pointerup", () => { if (this.held) { this.held = false; this.studio.refresh(); } }, options);
		this.root.addEventListener("focusout", (e) => { if ((e.target as HTMLElement).matches?.("input[type=color]")) setTimeout(() => this.studio.active && this.studio.refresh(), 0); }, options);
	}
	private get choosingColor() { return !!document.activeElement?.matches?.("#viper-vehicle-studio input[type=color]"); }
	insets() { const wide = window.innerWidth, driving = this.studio.driving; return this.studio.home ? { left: 0, top: 52, right: 0, bottom: 0 } : { left: driving ? 0 : wide < 1200 ? 232 : 264, top: 52, right: wide < 1200 ? 288 : 324, bottom: 0 }; }
	render() {
		const s = this.studio, inset = this.insets();
		this.root.dataset.mode = s.home ? "home" : s.driving ? "drive" : "edit";
		for (const [k, v] of Object.entries(inset)) this.root.style.setProperty(`--vv-${k}`, `${v}px`);
		rerender(this.top, () => this.header());
		this.homePage.hidden = !s.home; if (s.home) rerender(this.homePage, () => this.homeContent());
		if (!s.home) {
			if (!s.driving) rerender(this.left, () => this.outline());
			if (!this.held && !this.choosingColor) rerender(this.right, () => this.inspector());
			rerender(this.bar, () => this.tools());
		}
		if (s.driving && !this.parts) this.buildDash(); if (!s.driving && this.parts) { this.parts = null; this.dash.replaceChildren(); }
		this.busy.textContent = s.busy; this.busy.hidden = !s.busy;
	}
	showOrientation(yaw: number, pitch: number, view: SceneViewName) { this.gizmo.update(yaw, pitch, view); }
	toast(text: string) { this.note.textContent = text; this.note.classList.add("on"); clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => this.note.classList.remove("on"), 4200); }
	ask(title: string, text: string, yes: string, no: string): Promise<boolean> {
		this.closeDialog?.(false);
		return new Promise((resolve) => {
			const back = document.activeElement as HTMLElement | null;
			const done = (value: boolean) => { this.dialog?.remove(); this.dialog = this.closeDialog = null; back?.focus?.(); resolve(value); };
			this.closeDialog = done;
			this.dialog = el("div", { class: "vv-dialog", attrs: { role: "alertdialog", "aria-modal": "true", "aria-label": title } }, el("div", {}, el("h2", {}, title), el("p", {}, text), el("div", { class: "vv-row" }, button(no, () => done(false)), button(yes, () => done(true), { class: "primary" }))));
			this.root.append(this.dialog); this.dialog.querySelector<HTMLElement>(".primary")?.focus();
		});
	}
	handleKey(event: KeyboardEvent): boolean {
		if (this.dialog) { if (event.code === "Escape") this.closeDialog?.(false); else if (event.code === "Tab") { const all = [...this.dialog.querySelectorAll<HTMLElement>("button")], at = all.indexOf(document.activeElement as HTMLElement); all[(at + 1) % all.length]?.focus(); } else return false; return true; }
		if (this.menu && event.code === "Escape") { this.menu = null; this.studio.refresh(); return true; }
		return false;
	}
	dispose() { this.closeDialog?.(false); clearTimeout(this.noteTimer); this.abort.abort(); this.gizmo.dispose(); this.root.remove(); }

	// ---- top ----
	private header(): Child[] {
		const s = this.studio, d = s.draft;
		if (s.home) return [this.brand(), el("span", { class: "vv-space" }), button("Cerrar", () => s.close(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
		const name = textField({ label: "Nombre del vehículo", key: "name", value: s.definition.name, max: 60, onCommit: (value) => d.edit((x) => { x.definition.name = value.trim() || s.definition.name; }) }); name.classList.add("vv-name");
		const saveMenu = el("div", { class: "vv-menu-host" }, button(s.targetId ? "Aplicar al mapa" : "Guardar", () => (s.targetId ? s.applyToMap() : void s.save()), { icon: s.targetId ? "check" : "save", key: "save", class: s.driving ? "" : "primary", title: s.targetId ? "Cambia el vehículo que está en el mapa" : "Ctrl+S", disabled: !!s.busy }),
			button("Más opciones para guardar", () => { this.menu = this.menu === "save" ? null : "save"; s.refresh(); }, { icon: "chevron-down", iconOnly: true, key: "save-more", attrs: { "aria-expanded": String(this.menu === "save") } }),
			this.menu === "save" && el("div", { class: "vv-menu", attrs: { role: "menu" } }, ...this.menuItems([
				s.targetId ? ["save", "Guardar en mi biblioteca", () => void s.save()] : null, ["plus", "Colocar en el mapa", () => void s.placeOnMap()], d.document.prefabId ? ["copy", "Guardar como otro vehículo", () => void s.save(true)] : null,
				["download", "Exportar vehículo VIPER", () => s.exportPackage()], ["box", "Exportar solo el modelo (GLB)", () => void s.exportModel()]])));
		return [this.brand(), button("Inicio", () => { s.stopDrive(); s.showHome(true); }, { icon: "home", iconOnly: true, key: "home", class: "ghost" }), name, el("span", { class: `vv-state ${d.dirty ? "on" : ""}` }, d.dirty ? "Sin guardar" : d.document.prefabId ? "Guardado" : ""),
			el("nav", { class: "vv-areas", attrs: { "aria-label": "Áreas" } }, ...AREAS.map((a, i) => el("button", { class: s.area === a.id ? "on" : "", key: `area-${a.id}`, title: `${a.name} (${i + 1})`, attrs: { "aria-pressed": String(s.area === a.id) }, on: { click: () => s.setArea(a.id) } }, icon(a.icon, 15), a.name))),
			el("span", { class: "vv-space" }), button("Deshacer", () => d.undo(), { icon: "undo", iconOnly: true, key: "undo", class: "ghost", disabled: !d.canUndo }), button("Rehacer", () => d.redo(), { icon: "redo", iconOnly: true, key: "redo", class: "ghost", disabled: !d.canRedo }),
			saveMenu, s.driving ? button("Volver al Studio", () => s.stopDrive(), { icon: "stop", key: "drive", class: "primary" }) : button("Conducir", () => s.startDrive(), { icon: "play", key: "drive", class: "drive", title: "Probarlo en la pista (P)" }),
			button("Cerrar", () => { s.stopDrive(); void s.leave(); }, { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
	}
	private brand() { return el("b", { class: "vv-brand" }, "VEHICLES"); }
	private menuItems(items: ([StudioIconName, string, () => void] | null)[]) { return items.filter((i): i is [StudioIconName, string, () => void] => !!i).map(([name, label, run]) => { const b = button(label, () => { this.menu = null; this.studio.refresh(); run(); }, { icon: name, class: "ghost" }); b.setAttribute("role", "menuitem"); return b; }); }

	// ---- start ----
	private homeContent(): Child[] {
		const s = this.studio;
		const tile = (name: string, hint: string, run: () => void, art: Node) => el("button", { class: "vv-tile", on: { click: run } }, art, el("b", {}, name), el("small", {}, hint));
		const art = (path: string) => { const span = el("span", { class: "vv-art" }); span.innerHTML = `<svg viewBox="0 0 96 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return span; };
		return [el("div", { class: "vv-home-in" }, el("h1", {}, "¿Qué vamos a conducir?"), el("p", { class: "vv-lead" }, "Elegí una base o traé tu modelo. Todo se puede cambiar después."),
			el("div", { class: "vv-tiles" }, ...VEHICLE_TEMPLATES.map((t) => tile(t.name, t.hint, () => s.start(t.id), s.picture(art(t.drawing), t))), tile("Importar un modelo", "Archivo .glb de hasta 25 MB, o soltalo acá", () => this.file.click(), art('<path d="M48 34V10m-10 10 10-10 10 10M26 30v10h44V30"/>'))),
			el("div", { class: "vv-home-row" }, button("Practicar con un GLB de ejemplo", () => void s.openGameModel("/assets/vehiculos/Motorbike.glb", "Moto importada"), { icon: "box", class: "ghost" }), button("Abrir un vehículo .viper.json", () => this.file.click(), { icon: "folder-open", class: "ghost" }), button("Seguir con el borrador", () => s.showHome(false), { icon: "arrow-right", class: "ghost" })),
			s.library.length > 0 && el("h2", {}, "Tus vehículos"), s.library.length > 0 && el("div", { class: "vv-list" }, ...s.library.map((p, i) => el("button", { on: { click: () => void s.openPrefab(p) } }, s.savedPicture(el("i", { class: "vv-thumb" }), p, i), el("b", {}, p.name), el("small", {}, `Versión ${p.version}`)))))];
	}

	// ---- left ----
	private item(kind: Parameters<VehicleStudio["select"]>[0], id: string, name: string, detail: string, mark: Node, extra?: Node) {
		const s = this.studio, on = s.selection?.kind === kind && s.selection.ids.includes(id);
		return el("div", { class: `vv-item ${on ? "on" : ""}` }, el("button", { key: `${kind}:${id}`, attrs: { "aria-pressed": String(on) }, on: { click: (e: MouseEvent) => s.select(kind, id, e.shiftKey || e.ctrlKey), dblclick: () => s.frameSelection() } }, mark, el("span", {}, name), detail && el("small", {}, detail)), extra);
	}
	private dot(color: string) { const i = el("i", { class: "vv-dot" }); i.style.background = color; return i; }
	private outline(): Child[] {
		const s = this.studio, d = s.definition, look = d.look, title = (text: string, extra?: Node) => el("div", { class: "vv-title" }, el("h2", {}, text), extra);
		if (s.area === "design") {
			if (look.kind === "parts") return [title("Añadir pieza"), el("div", { class: "vv-shapes" }, ...PART_SHAPES.map((shape) => { const b = el("button", { title: SHAPES[shape][0], key: `add-${shape}`, disabled: look.parts.length >= VEHICLE_LIMITS.parts, on: { click: () => { const id = s.draft.addPart(shape, [0, d.size[1] / 2 + 0.2, 0]); if (id) s.select("part", id); } } }); b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">${SHAPES[shape][1]}</svg><span>${SHAPES[shape][0]}</span>`; return b; })),
				title("Piezas", el("small", {}, `${look.parts.length} de ${VEHICLE_LIMITS.parts}`)), this.finder(), el("div", { class: "vv-items" }, ...look.parts.filter((p) => this.found(p.name || p.id)).map((p) => this.item("part", p.id, this.partName(p), p.mirror ? "×2" : "", this.dot(p.color))))];
			if (look.kind === "glb") {
				// Files come wrapped in empty groups with one child: only the ones that hold several pieces say something.
				const tree = s.modelTree.filter((n) => n.isMesh || n.triangles === 0 && s.modelTree.filter((x) => x.parent === n.ref).length > 1);
				return [title("Partes del modelo", el("small", {}, `${num(s.modelTree.reduce((a, n) => a + n.triangles, 0), 0)} triángulos`)), this.finder(), s.loadError ? el("p", { class: "vv-note warn" }, s.loadError) : !s.modelReady && el("p", { class: "vv-hint" }, "Cargando el modelo…"),
					el("div", { class: "vv-items" }, ...tree.filter((n) => this.found(n.name)).slice(0, 200).map((n) => { const off = look.hidden.includes(n.ref), row = this.item("node", n.ref, n.name || "Sin nombre", d.wheels.some((w) => w.node === n.ref) ? "rueda" : "", icon(n.isMesh ? "box" : "folder", 13), button(off ? "Mostrar" : "Ocultar", () => s.hideNodes([n.ref], !off), { icon: off ? "eye-off" : "eye", iconOnly: true, class: "ghost small" })); row.style.paddingLeft = `${tree.filter((x) => !x.isMesh && (n.ref.split(":")[0] + "/").startsWith(x.ref.split(":")[0] + (x.ref.startsWith(":") ? "" : "/")) && x !== n).length * 9}px`; return row; }))];
			}
			return [title("Modelo"), el("p", { class: "vv-hint" }, "Es la moto original de VIPER. Se ajusta su tamaño y su manejo; para cambiar pieza por pieza, usá la Café Racer o importá el modelo como GLB."), button("Abrir su modelo como GLB", () => void s.openGameModel("/assets/vehiculos/Motorbike.glb", d.name), { icon: "box", class: "wide" })];
		}
		if (s.area === "seats") return [title("Asientos", el("small", {}, `${Math.max(d.seats.length, look.kind === "motorbike" ? 2 : 0)} de 4`)), look.kind === "motorbike" && !d.seats.length ? el("p", { class: "vv-hint" }, "La moto original usa sus dos asientos de siempre.") : el("div", { class: "vv-items" }, ...d.seats.map((seat) => this.item("seat", seat.id, SEAT_NAMES[seat.id], seat.pose === "sit" ? "sentado" : "montado", this.dot(AID_COLORS.seats)))),
			d.seats.length < 4 && button(d.seats.length ? "Añadir asiento" : "Personalizar asientos", () => this.addSeat(), { icon: "plus", class: "wide", key: "add-seat" })];
		if (s.area === "cameras") return [title("Cámaras", el("small", {}, `${d.cameras.length} de ${VEHICLE_LIMITS.cameras}`)), el("div", { class: "vv-items" }, ...d.cameras.map((c) => this.item("camera", c.id, c.name, c.kind === "chase" ? "sigue" : "fija", this.dot(AID_COLORS.cameras), button(s.through === c.id ? "Dejar de mirar" : "Mirar desde acá", () => { s.select("camera", c.id); s.lookThrough(s.through === c.id ? null : c.id); }, { icon: s.through === c.id ? "eye-off" : "eye", iconOnly: true, class: "ghost small" })))),
			!d.cameras.length && el("p", { class: "vv-hint" }, "Sin cámaras propias usa la del mapa."), d.cameras.length < VEHICLE_LIMITS.cameras && el("div", { class: "vv-shapes three" }, ...CAMERA_PRESETS.map((p) => button(p.name, () => this.addCamera(p), { key: `cam-${p.name}`, class: "small" })))];
		return [title("Rig"), d.controller === "wheeled" && el("div", { class: "vv-items" }, this.item("chassis", "chassis", "Chasis", "choca", this.dot(AID_COLORS.chassis)), this.item("com", "com", "Centro de masa", "", this.dot(AID_COLORS.com))),
			title("Ruedas", el("small", {}, String(d.wheels.length))), look.kind === "motorbike" ? el("p", { class: "vv-hint" }, "Las ruedas de la moto original ya vienen en su modelo.") : el("div", { class: "vv-items" }, ...d.wheels.map((w) => this.item("wheel", w.id, wheelName(w, d.wheels), [isSupport(w) && "invisible", w.drive && "tracción", w.steer && "gira"].filter(Boolean).join(" · "), this.dot(AID_COLORS.wheels)))),
			look.kind !== "motorbike" && button("Añadir rueda", () => { const id = s.draft.addWheel(); if (id) s.select("wheel", id); }, { icon: "plus", class: "wide", key: "add-wheel", disabled: d.wheels.length >= VEHICLE_LIMITS.wheels }), look.kind === "glb" && button("Buscar ruedas en el modelo", () => s.redetectWheels(), { icon: "search", class: "wide", key: "detect", disabled: !s.modelReady })];
	}
	/** Several pieces share a name: a number tells them apart in the list. */
	private partName(part: { id: string; name?: string; shape: PartShape }) { const name = part.name || SHAPES[part.shape][0], same = this.studio.draft.parts.filter((p) => (p.name || SHAPES[p.shape][0]) === name); return same.length > 1 ? `${name} ${same.findIndex((p) => p.id === part.id) + 1}` : name; }
	private found(name: string) { return !this.search || name.toLowerCase().includes(this.search.toLowerCase()); }
	private finder() { const input = el("input", { key: "search", class: "va-input", attrs: { type: "text", placeholder: "Buscar…", "aria-label": "Buscar parte" } }); input.value = this.search; input.addEventListener("input", () => { this.search = input.value; this.studio.refresh(); }); return input; }
	private addSeat() { const s = this.studio, d = s.definition, id = VEHICLE_SEATS.find((x) => !d.seats.some((seat) => seat.id === x)); if (!id) return; const last = d.seats.at(-1), wheeled = d.controller === "wheeled"; s.draft.edit((x) => x.definition.seats.push({ id, pose: wheeled ? "sit" : "ride", position: last ? wheeled && d.seats.length % 2 ? [-last.position[0], last.position[1], last.position[2]] : [d.seats[0].position[0], last.position[1], last.position[2] + (wheeled ? 0.85 : 0.42)] : [0, d.size[1] * (wheeled ? -0.1 : 0.22), 0.1] })); s.select("seat", id); }
	private addCamera(preset: (typeof CAMERA_PRESETS)[number]) { const s = this.studio, d = s.definition; let n = 1; while (d.cameras.some((c) => c.id === `camara-${n}`)) n++; const id = `camara-${n}`, { name, make } = preset; s.draft.edit((x) => x.definition.cameras.push({ id, name, yaw: 0, ...make(d.size, d.seats[0]?.position ?? [0, d.size[1] * 0.2, 0]) })); s.select("camera", id); s.lookThrough(id); }

	// ---- right ----
	private section(title: string, ...children: Child[]) { return el("section", { class: "vv-section" }, el("h2", {}, title), ...children); }
	private vector(label: string, value: Vec3, set: (value: Vec3) => void, step = 0.01, digits = 3) {
		return el("div", { class: "va-field" }, el("span", { class: "va-label" }, label), el("div", { class: "vv-xyz" }, ...["X", "Y", "Z"].map((axis, i) => { const input = el("input", { key: `${label}-${axis}`, class: "va-input", attrs: { type: "number", step: String(step), "aria-label": `${label} ${axis}` } }); input.value = String(Number(value[i].toFixed(digits))); const commit = () => { const n = Number(input.value); if (!Number.isFinite(n) || input.value === "" || Math.abs(n - value[i]) < 10 ** -digits / 2) return; const next = [...value] as Vec3; next[i] = n; set(next); }; input.addEventListener("change", commit); return el("label", {}, el("span", {}, axis), input); })));
	}
	private range(label: string, value: number, [min, max]: readonly [number, number], step: number, format: (v: number) => string, set: (v: number) => void) { return slider({ label, min, max, step, value, format, onInput: set, onCommit: (v) => { set(v); this.studio.draft.endGesture(); } }); }
	private toggle(label: string, on: boolean, set: (on: boolean) => void, hint?: string) { const input = el("input", { key: `t-${label}`, attrs: { type: "checkbox" } }); input.checked = on; input.addEventListener("change", () => set(input.checked)); return el("label", { class: "vv-check" }, input, el("span", {}, label, hint && el("small", {}, hint))); }
	private color(label: string, value: string, set: (color: string) => void) {
		const input = el("input", { key: `c-${label}`, attrs: { type: "color", "aria-label": label } }); input.value = value; input.addEventListener("input", () => set(input.value));
		return el("div", { class: "va-field" }, el("span", { class: "va-label" }, label), el("div", { class: "vv-colors" }, input, ...PALETTE.map((c) => { const b = el("button", { title: c, class: c === value ? "on" : "", on: { click: () => set(c) } }); b.style.background = c; return b; })));
	}
	private inspector(): Child[] {
		const s = this.studio, d = s.definition, out: Child[] = [];
		if (s.driving && s.needsRestart) out.push(el("div", { class: "vv-note warn" }, "El tamaño o el chasis cambiaron.", button("Reiniciar para aplicar", () => s.startDrive(), { icon: "repeat", class: "wide" })));
		if (!s.driving && s.warnings.length && s.area !== "drive") out.push(el("div", { class: "vv-note" }, el("div", { class: "vv-row" }, el("b", {}, "Sobre este modelo"), el("span", { class: "vv-space" }), button("Entendido", () => { s.warnings = []; s.refresh(); }, { class: "ghost small" })), el("ul", {}, ...s.warnings.map((w) => el("li", {}, w)))));
		const area = { design: () => this.designPanel(), rig: () => this.rigPanel(), drive: () => this.drivePanel(), seats: () => this.seatPanel(), cameras: () => this.cameraPanel() }[s.area];
		void d; return [...out, ...area()];
	}
	private designPanel(): Child[] {
		const s = this.studio, d = s.definition, look = d.look, ids = s.selection?.ids ?? [];
		if (s.selection?.kind === "part") {
			const parts = s.draft.parts.filter((p) => ids.includes(p.id)), part = parts[0]; if (!part) return [];
			const edit = (change: (p: typeof part) => void, key = "") => s.draft.editParts(ids, change, key), single = parts.length === 1;
			return [this.section(single ? part.name || SHAPES[part.shape][0] : `${parts.length} piezas`, this.color("Color", part.color, (c) => edit((p) => { p.color = c; }, "color")), field("Acabado", select({ label: "Acabado", key: "finish", value: part.finish, choices: FINISHES, onPick: (v) => edit((p) => { p.finish = v as PartFinish; }) })),
				this.toggle("Repetir del otro lado", parts.every((p) => p.mirror), (on) => edit((p) => { if (on) p.mirror = true; else delete p.mirror; }), "Una sola pieza, los dos lados iguales"), this.toggle("Gira con la dirección", parts.every((p) => p.follows === "steering"), (on) => edit((p) => { if (on) p.follows = "steering"; else delete p.follows; }), "Volante, manillar u horquilla")),
				single && this.section("Forma", field("Tipo", select({ label: "Tipo", key: "shape", value: part.shape, choices: PART_SHAPES.map((x) => ({ value: x, label: SHAPES[x][0] })), onPick: (v) => edit((p) => { p.shape = v as PartShape; }) })), this.vector("Tamaño", part.size, (v) => edit((p) => { p.size = v; })), this.vector("Posición", part.position, (v) => edit((p) => { p.position = v; })), this.vector("Rotación", part.rotation, (v) => edit((p) => { p.rotation = v; }), 5, 1),
					(part.shape === "box" || part.shape === "profile") && this.range("Bordes redondeados", part.bevel ?? 0, [0, 0.15], 0.005, (v) => `${num(v * 100, 1)} cm`, (v) => edit((p) => { p.bevel = v; }, "bevel")), textField({ label: "Nombre de la pieza", key: "part-name", value: part.name ?? "", max: 40, placeholder: "Nombre", onCommit: (v) => edit((p) => { p.name = v; }) })),
				el("div", { class: "vv-row" }, button("Duplicar", () => s.duplicate(), { icon: "copy", title: "Ctrl+D" }), button("Borrar", () => s.remove(), { icon: "trash", class: "danger", title: "Supr" }))];
		}
		if (s.selection?.kind === "node" && look.kind === "glb") { const ref = ids[0], node = s.modelTree.find((n) => n.ref === ref), hidden = look.hidden.includes(ref); if (node) return [this.section(node.name || "Sin nombre", el("p", { class: "vv-hint" }, `${num(node.triangles, 0)} triángulos`), button("Es una rueda", () => s.nodeAsWheel(ref), { icon: "disc", class: "wide primary" }), button(hidden ? "Mostrar" : "Ocultar", () => s.hideNodes(ids, !hidden), { icon: hidden ? "eye" : "eye-off", class: "wide" }))]; }
		const materials = look.kind === "glb" && s.model ? modelMaterials(s.model) : [];
		return [this.section("Medidas", this.range("Largo", d.size[2], [0.8, 8], 0.05, (v) => `${num(v)} m`, (v) => s.resize(v)), el("p", { class: "vv-hint" }, `Ancho ${num(d.size[0])} m · alto ${num(d.size[1])} m. Las ruedas, los asientos y las cámaras crecen a la par.`)),
			look.kind === "glb" && this.section("Orientación", el("p", { class: "vv-hint" }, "El frente tiene que mirar hacia la flecha azul del suelo (−Z)."), button("Girar un cuarto de vuelta", () => s.draft.turnModel(), { icon: "rotate", class: "wide", key: "turn" })),
			materials.length > 0 && look.kind === "glb" && this.section("Materiales", ...materials.slice(0, 12).map((m: any, i) => el("div", { class: "vv-mat" }, el("span", {}, m.name || `Material ${i + 1}`), (() => { const input = el("input", { key: `mat-${i}`, attrs: { type: "color", "aria-label": m.name || `Material ${i + 1}` } }); input.value = look.tints[i] ?? (m.color ? `#${m.color.getHexString()}` : "#ffffff"); input.addEventListener("input", () => s.draft.edit((x) => { (x.definition.look as any).tints[i] = input.value; }, `mat-${i}`)); return input; })(), look.tints[i] && button("Quitar color", () => s.draft.edit((x) => { delete (x.definition.look as any).tints[i]; }), { icon: "x", iconOnly: true, class: "ghost small" })))),
			look.kind === "parts" && el("p", { class: "vv-hint" }, "Hacé clic en una pieza del vehículo para cambiarla. Con Shift elegís varias."),
			this.section("Tipo de física", segmented("Tipo de física", d.controller, [{ id: "motorbike", label: "Moto" }, { id: "wheeled", label: "Con suspensión" }], (id) => { if (id === "wheeled" && look.kind === "motorbike") { this.toast("La moto original solo se conduce como moto."); return; } s.draft.setController(id); }), el("p", { class: "vv-hint" }, d.wheels.some(isSupport) ? "Se ve igual. Le agregué apoyos invisibles a los lados para que no se caiga; podés moverlos en Rigging." : "Cambia cómo se conduce, no cómo se ve."))];
	}
	private rigPanel(): Child[] {
		const s = this.studio, d = s.definition, wheel = s.selection?.kind === "wheel" ? d.wheels.find((w) => w.id === s.selection!.ids[0]) : undefined;
		if (wheel) {
			const set = (change: (w: VehicleWheel) => void, key = "") => s.draft.editWheel(wheel.id, change, s.symmetry, key), pair = across(d.wheels, wheel);
			return [this.section(wheelName(wheel, d.wheels), pair && this.toggle("Cambiar también la de enfrente", s.symmetry, (on) => s.setSymmetry(on)), this.range("Radio", wheel.radius, [0.1, 1.2], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => set((w) => { w.position[1] += v - w.radius; w.radius = v; }, "radius")), this.range("Ancho", wheel.width, [0.04, 0.9], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => set((w) => { w.width = v; }, "width")),
				d.controller === "wheeled" && this.toggle("Recibe la fuerza del motor", wheel.drive, (on) => set((w) => { w.drive = on; })), this.toggle("Gira con la dirección", wheel.steer, (on) => set((w) => { w.steer = on; })), d.controller === "wheeled" && this.toggle("La frena el freno de mano", wheel.handbrake, (on) => set((w) => { w.handbrake = on; }))),
				this.section("Aspecto", wheel.node ? el("p", { class: "vv-hint" }, "Es una pieza del modelo y gira de verdad.") : null, field("Rueda", select({ label: "Rueda", key: "wheel-style", value: wheel.node ? "node" : wheel.style, choices: [...(wheel.node ? [{ value: "node", label: "La del modelo" }] : []), { value: "road", label: "Calle" }, { value: "offroad", label: "Tacos" }, { value: "moto", label: "Moto" }, { value: "none", label: "Sin dibujar" }], onPick: (v) => set((w) => { if (v === "node") return; delete w.node; w.style = v as VehicleWheel["style"]; }) })),
					!wheel.node && wheel.style !== "none" && this.color("Llanta", wheel.color, (c) => set((w) => { w.color = c; }, "rim")), d.controller === "wheeled" && this.toggle("Mostrar brazo y amortiguador", !!wheel.arm, (on) => set((w) => { if (on) w.arm = true; else delete w.arm; }))),
				this.section("Lugar", this.vector("Posición", wheel.position, (v) => set((w) => { w.position = v; }))), button("Quitar rueda", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (s.selection?.kind === "chassis") return [this.section("Chasis", el("p", { class: "vv-hint" }, "La caja que choca con el mundo. Dejala por encima del suelo para que trabaje la suspensión."), this.vector("Centro", d.chassis.center, (v) => s.draft.edit((x) => { x.definition.chassis.center = v; })), this.vector("Tamaño", d.chassis.size, (v) => s.draft.edit((x) => { x.definition.chassis.size = v; })), button("Ajustar al vehículo", () => s.draft.edit((x) => { const [w, h, l] = d.size; x.definition.chassis = { center: [0, h * 0.1, 0], size: [w * 0.78, h * 0.65, l * 0.92] }; }), { icon: "fit", class: "wide" }))];
		if (s.selection?.kind === "com") return [this.section("Centro de masa", el("p", { class: "vv-hint" }, "Más abajo vuelca menos. Más adelante es más estable; más atrás, más juguetón."), this.vector("Posición", d.handling.centerOfMass, (v) => s.draft.tune((x) => { x.definition.handling.centerOfMass = v; }, "com")))];
		const drives = new Set(d.wheels.filter((w) => w.drive).map((w) => (w.steer ? "front" : "rear"))), layout = drives.size > 1 ? "all" : [...drives][0] ?? "rear";
		return [d.controller === "wheeled" && this.section("Tracción", segmented("Tracción", layout, [{ id: "front", label: "Delantera" }, { id: "rear", label: "Trasera" }, { id: "all", label: "Integral" }], (id) => s.draft.edit((x) => { for (const w of x.definition.wheels) w.drive = id === "all" || w.steer === (id === "front"); }))),
			this.section("Cómo se arma", el("ol", { class: "vv-steps" }, el("li", {}, "Revisá que cada aro celeste rodee su rueda."), d.controller === "wheeled" && el("li", {}, "Ajustá la caja naranja a la carrocería, sin tocar el suelo."), d.controller === "wheeled" && el("li", {}, "Bajá la bola amarilla si vuelca con facilidad."), el("li", {}, "Presioná Conducir y probalo."))),
			this.checks()];
	}
	/** What would drive badly, said before driving. */
	private checks(): Child {
		const d = this.studio.definition, notes: string[] = [];
		if (d.controller === "wheeled") {
			const ground = Math.min(...d.wheels.map((w) => w.position[1] - w.radius)), clearance = d.chassis.center[1] - d.chassis.size[1] / 2 - ground;
			if (clearance < d.handling.bump * 0.5) notes.push(`El chasis queda a ${num(Math.max(0, clearance) * 100, 0)} cm del suelo: rozará antes de comprimir la suspensión.`);
			if (!d.wheels.some((w) => w.steer)) notes.push("Ninguna rueda gira con la dirección.");
			const zs = d.wheels.map((w) => w.position[2]); if (d.handling.centerOfMass[2] < Math.min(...zs) || d.handling.centerOfMass[2] > Math.max(...zs)) notes.push("El centro de masa está fuera de las ruedas: se irá de punta.");
			if (Math.max(...zs) - Math.min(...zs) < 0.3) notes.push("Las ruedas están casi todas a la misma altura del vehículo: no podrá sostenerse.");
		} else if (d.look.kind !== "motorbike" && d.wheels.length < 2) notes.push("Faltan ruedas: se conduce igual, pero no se verán girar.");
		return notes.length ? el("div", { class: "vv-note warn" }, el("b", {}, "Conviene revisar"), el("ul", {}, ...notes.map((n) => el("li", {}, n)))) : el("p", { class: "vv-hint ok" }, icon("check", 14), "Listo para conducir");
	}
	private drivePanel(): Child[] {
		const s = this.studio, d = s.definition, h = d.handling, logic = s.draft.logic, wheeled = d.controller === "wheeled", tune = s.draft.tune.bind(s.draft), pct = (v: number) => `${Math.round(v * 100)} %`;
		const value = (key: string, fallback: number) => Number(logic[key] ?? fallback), drive = (label: string, key: string, fallback: number, range: [number, number], step: number, format: (v: number) => string) => this.range(label, value(key, fallback), range, step, format, (v) => tune((x) => { x.logic[key] = v; }, key)), kmh = (v: number) => `${Math.round(v * 3.6)} km/h`;
		const soft = (h.springHz - 1) / 3, low = Math.min(...d.wheels.map((w) => w.position[1] - w.radius)), clearance = d.chassis.center[1] - d.chassis.size[1] / 2 - low;
		const profile = VEHICLE_PROFILES.find((p) => p.id === d.profile);
		return [this.section("Perfil", el("div", { class: "vv-profiles" }, ...VEHICLE_PROFILES.map((p) => el("button", { key: `p-${p.id}`, class: d.profile === p.id ? "on" : "", title: p.hint, attrs: { "aria-pressed": String(d.profile === p.id) }, on: { click: () => s.draft.setProfile(p.id) } }, p.name)), (d.profile === "custom" || s.draft.hasCustomDrive) && el("button", { key: "p-custom", class: d.profile === "custom" ? "on" : "", attrs: { "aria-pressed": String(d.profile === "custom") }, on: { click: () => s.draft.setProfile("custom") } }, "Personalizado")), el("p", { class: "vv-hint" }, profile?.hint ?? "Tus propios valores. Se conservan si probás otro perfil.")),
			this.section("Motor", drive("Velocidad máxima", "maxSpeed", 22, [5, 60], 0.5, kmh), drive("Aceleración", "acceleration", 9, [2, 30], 0.5, (v) => `${num(v, 1)} m/s²`), drive("Frenado", "braking", 18, [4, 45], 1, (v) => `${num(v, 0)} m/s²`)),
			wheeled ? this.section("Suspensión y agarre", this.range("Suspensión", Math.min(1, Math.max(0, soft)), [0, 1], 0.02, (v) => v < 0.25 ? "Muy suave" : v < 0.45 ? "Suave" : v < 0.65 ? "Firme" : "Muy firme", (v) => tune((x) => { const q = x.definition.handling; q.springHz = 1 + v * 3; q.compression = 0.35 + v * 0.3; q.rebound = 0.5 + v * 0.35; }, "soft")),
				this.range("Altura", clearance, [0.05, 0.9], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => tune((x) => { const def = x.definition, now = def.chassis.center[1] - def.chassis.size[1] / 2 - Math.min(...def.wheels.map((w) => w.position[1] - w.radius)); for (const w of def.wheels) w.position[1] -= v - now; }, "height")),
				this.range("Estabilidad", h.stability, [0, 1], 0.05, pct, (v) => tune((x) => { x.definition.handling.stability = v; }, "stability")), this.range("Respuesta del volante", h.steerResponse, [1, 14], 0.5, (v) => v < 4 ? "Lenta" : v < 8 ? "Normal" : "Rápida", (v) => tune((x) => { x.definition.handling.steerResponse = v; }, "response")), this.range("Agarre", h.grip, [0.4, 2.2], 0.05, pct, (v) => tune((x) => { x.definition.handling.grip = v; }, "grip")))
				: this.section("Manejo", drive("Giro", "turnSpeed", 95, [40, 180], 5, (v) => `${v}°/s`), drive("Inclinación en curva", "maxLean", 18, [0, 35], 1, (v) => `${v}°`), drive("Giro al derrapar", "driftTurnMultiplier", 1.8, [1, 4], 0.1, (v) => `×${num(v, 1)}`), drive("Salto", "jumpForce", 8, [0, 20], 0.5, (v) => v ? `${num(v, 1)} m/s` : "No salta")),
			el("details", { class: "vv-adv", attrs: this.advanced ? { open: "" } : {}, on: { toggle: (e: Event) => { this.advanced = (e.target as HTMLDetailsElement).open; } } }, el("summary", {}, "Ajustes avanzados"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh), drive("Combustible", "maxConsumableUse", 60, [5, 600], 5, (v) => `${v} s`),
				...(wheeled ? [...new Set(HANDLING.map((x) => x.group))].flatMap((group) => [el("h3", {}, group), ...HANDLING.filter((x) => x.group === group).map((x) => this.range(x.name, h[x.key], handlingRange(x.key), x.step, (v) => `${num(v)}${x.unit}`, (v) => tune((y) => { y.definition.handling[x.key] = v; }, x.key)))]) : [])),
			profile ? null : el("p", { class: "vv-hint" }, "Para volver a un perfil original, elegilo arriba.")];
	}
	private seatPanel(): Child[] {
		const s = this.studio, seat = s.selection?.kind === "seat" ? s.definition.seats.find((x) => x.id === s.selection!.ids[0]) : undefined;
		if (!seat) return [this.section("Asientos", el("p", { class: "vv-hint" }, "Elegí un asiento y movelo con las flechas. La figura verde tiene el tamaño de un personaje de VIPER."), el("p", { class: "vv-hint" }, "Quien conduce y quienes acompañan se sientan solos al subir. Al bajar, el juego busca un lugar libre al lado."))];
		const edit = (change: (x: typeof seat) => void) => s.draft.edit((x) => { const found = x.definition.seats.find((y) => y.id === seat.id); if (found) change(found); });
		return [this.section(SEAT_NAMES[seat.id], field("Postura", segmented("Postura", seat.pose, [{ id: "sit", label: "Sentado" }, { id: "ride", label: "Montado" }], (pose) => edit((x) => { x.pose = pose; }))), this.vector("Cadera", seat.position, (v) => edit((x) => { x.position = v; })), button("Centrar", () => edit((x) => { x.position[0] = 0; }), { icon: "align-center", class: "wide" })), seat.id !== "driver" && button("Quitar asiento", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}
	private cameraPanel(): Child[] {
		const s = this.studio, d = s.definition, camera = s.selection?.kind === "camera" ? d.cameras.find((c) => c.id === s.selection!.ids[0]) : undefined, out: Child[] = [], pct = (v: number) => (v ? `${Math.round(v * 100)} %` : "Nada");
		if (camera) {
			const edit = (change: (c: VehicleCamera) => void, key = "") => s.draft.edit((x) => { const found = x.definition.cameras.find((c) => c.id === camera.id); if (found) change(found); }, key), chase = camera.kind === "chase";
			out.push(this.section("Cámara", textField({ label: "Nombre de la cámara", key: "camera-name", value: camera.name, max: 40, onCommit: (v) => edit((c) => { c.name = v; }) }), segmented("Tipo de cámara", camera.kind, [{ id: "chase", label: "Sigue por detrás" }, { id: "mount", label: "Fija al vehículo" }], (kind) => edit((c) => { c.kind = kind; c.position = kind === "chase" ? [0, 1.1, Math.max(3, d.size[2] * 1.9)] : [0, d.size[1] * 0.25, -d.size[2] * 0.2]; c.pitch = kind === "chase" ? -9 : -3; })),
				chase ? this.range("Distancia", Math.abs(camera.position[2]), [1.5, 14], 0.1, (v) => `${num(v, 1)} m`, (v) => edit((c) => { c.position[2] = v; }, "distance")) : this.vector("Posición", camera.position, (v) => edit((c) => { c.position = v; })), chase && this.range("Altura", camera.position[1], [0.5, 4], 0.05, (v) => `${num(v)} m`, (v) => edit((c) => { c.position[1] = v; }, "camera-height")),
				this.range("Inclinación", camera.pitch, [-60, 40], 1, (v) => `${v}°`, (v) => edit((c) => { c.pitch = v; }, "pitch")), !chase && this.range("Giro", camera.yaw, [-180, 180], 1, (v) => `${v}°`, (v) => edit((c) => { c.yaw = v; }, "yaw")), this.range("Campo de visión", camera.fov, [35, 105], 1, (v) => `${v}°`, (v) => edit((c) => { c.fov = v; }, "fov")),
				field("Quién la usa", select({ label: "Quién la usa", key: "camera-seat", value: camera.seat ?? "", choices: [{ value: "", label: "Todos" }, ...VEHICLE_SEATS.map((id) => ({ value: id, label: SEAT_NAMES[id] }))], onPick: (v) => edit((c) => { if (v) c.seat = v as VehicleSeatId; else delete c.seat; }) })),
				!s.driving && button(s.through === camera.id ? "Dejar de mirar" : "Mirar desde esta cámara", () => s.lookThrough(s.through === camera.id ? null : camera.id), { icon: "eye", class: "wide" }), s.driving && button("Usarla ahora", () => s.testDrive?.pickCamera(camera.id), { icon: "camera", class: "wide" }), button("Quitar cámara", () => s.remove(), { icon: "trash", class: "danger wide" })));
		}
		const feel = (change: (f: typeof d.feel) => void, key = "") => s.draft.edit((x) => change(x.definition.feel), key);
		out.push(this.section("Sensación de velocidad", this.range("Movimiento de cámara", d.feel.camera, [0, 1], 0.05, pct, (v) => feel((f) => { f.camera = v; }, "feel-camera")), this.range("Golpes y aterrizajes", d.feel.impacts, [0, 1], 0.05, pct, (v) => feel((f) => { f.impacts = v; }, "feel-impacts")), this.toggle("Polvo y humo", d.feel.dust, (on) => feel((f) => { f.dust = on; })), el("p", { class: "vv-hint" }, "Solo cambia lo que se percibe, no la velocidad real.")),
			this.section("Sonido", field("Motor", select({ label: "Motor", key: "sound", value: d.feel.sound, choices: [{ value: "motorbike", label: "Moto" }, { value: "buggy", label: "Buggy" }, { value: "electric", label: "Eléctrico" }, { value: "none", label: "Sin sonido" }], onPick: (v) => feel((f) => { f.sound = v as typeof f.sound; }) })), d.feel.sound !== "none" && this.range("Tono", d.feel.soundPitch, [0.5, 2], 0.05, (v) => v < 0.85 ? "Grave" : v > 1.2 ? "Agudo" : "Normal", (v) => feel((f) => { f.soundPitch = v; }, "pitch"))));
		const c = vehicleComfort(), mine = (patch: Parameters<typeof setVehicleComfort>[0]) => { setVehicleComfort(patch); if (!this.held) s.refresh(); };
		out.push(this.section("Tus preferencias", el("p", { class: "vv-hint" }, "Valen para vos en todos los vehículos y mandan sobre lo que eligió su creador."), this.range("Sacudidas", c.shake, [0, 1], 0.1, pct, (v) => mine({ shake: v })), this.range("Zoom por velocidad", c.fov, [0, 1], 0.1, pct, (v) => mine({ fov: v })), this.range("Volumen de vehículos", c.sound, [0, 1], 0.05, pct, (v) => mine({ sound: v })), this.toggle("Líneas de velocidad", c.lines, (on) => mine({ lines: on }))));
		return out;
	}

	// ---- over the scene ----
	private tools(): Child[] {
		const s = this.studio;
		if (s.driving) return [...TRACK_SPOTS.map((spot) => button(spot.name, () => s.startDrive(spot.id), { key: `spot-${spot.id}`, class: s.testDrive?.spotId === spot.id ? "on small" : "small" })), el("i", { class: "vv-sep" }), button("Reiniciar", () => s.startDrive(), { icon: "repeat", key: "restart", class: "small", title: "R" }), button("Cámara", () => { s.testDrive?.nextCamera(); }, { icon: "camera", key: "next-camera", class: "small", title: "C" })];
		const mode = (id: GizmoMode, label: string, path: string, key: string) => { const b = button(`${label} (${key})`, () => s.setMode(id), { iconOnly: true, key: `mode-${id}`, class: s.mode === id && s.selection ? "on" : "", disabled: !s.selection || !s.modes.includes(id) }); b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return b; };
		return [mode("translate", "Mover", '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>', "W"), mode("rotate", "Rotar", '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', "E"), mode("scale", "Tamaño", '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', "R"), el("i", { class: "vv-sep" }), button("Imán: pasos de 5 cm y 15°", () => s.setSnap(!s.snap), { icon: "magnet", iconOnly: true, key: "snap", class: s.snap ? "on" : "", attrs: { "aria-pressed": String(s.snap) } }), s.area === "rig" && button("Simetría entre ruedas", () => s.setSymmetry(!s.symmetry), { icon: "flip", iconOnly: true, key: "sym", class: s.symmetry ? "on" : "", attrs: { "aria-pressed": String(s.symmetry) } }), button("Encuadrar (F)", () => s.frameSelection(), { icon: "crosshair", iconOnly: true, key: "frame" }),
			el("div", { class: "vv-menu-host" }, button("Ayudas visibles", () => { this.menu = this.menu === "aids" ? null : "aids"; s.refresh(); }, { icon: "eye", iconOnly: true, key: "aids", attrs: { "aria-expanded": String(this.menu === "aids") } }), this.menu === "aids" && el("div", { class: "vv-menu up" }, ...(Object.keys(AID_NAMES) as RigAid[]).filter((aid) => s.definition.controller === "wheeled" || (aid !== "chassis" && aid !== "com")).map((aid) => { const row = this.toggle(AID_NAMES[aid], s.aidShown(aid), () => s.toggleAid(aid)); row.prepend(this.dot(AID_COLORS[aid])); return row; })))];
	}
	private buildDash() {
		const wheels = this.studio.definition.controller === "wheeled" ? this.studio.definition.wheels : [], bars = wheels.map((w) => el("span", { class: "vv-shock", title: `Suspensión ${wheelName(w, wheels).toLowerCase()}` }, el("i")));
		const speed = el("b", {}, "0"), camera = el("span"), fuel = el("i"), slip = el("span", { class: "vv-slip" }, "Derrapando");
		this.parts = { speed, camera, fuel, slip, wheels: bars.map((b) => b.firstElementChild as HTMLElement) };
		this.dash.replaceChildren(el("div", { class: "vv-speed" }, speed, el("small", {}, "km/h"), el("span", { class: "vv-fuel", title: "Combustible" }, fuel)), ...(bars.length ? [el("div", { class: "vv-shocks" }, ...bars, el("small", {}, "Suspensión"))] : []), el("div", { class: "vv-keys" }, el("span", {}, "WASD conducir"), el("span", {}, wheels.length ? "Shift freno de mano" : "Shift derrapar"), !wheels.length && el("span", {}, "Espacio saltar"), el("span", {}, "R reiniciar"), el("span", {}, "Esc volver"), camera), slip);
	}
	showDrive(r: DriveReadout) {
		if (!this.parts) return;
		const write = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };
		write(this.parts.speed, String(Math.round(r.kmh))); write(this.parts.camera, `C cámara: ${r.camera}`);
		this.parts.fuel.style.transform = `scaleX(${Math.min(1, r.fuel / Math.max(1, Number(this.studio.draft.logic.maxConsumableUse ?? 60))).toFixed(2)})`;
		this.parts.slip.classList.toggle("on", r.slip > 0.5 && r.kmh > 10);
		this.parts.wheels.forEach((bar, i) => { bar.style.transform = `scaleY(${(r.compression[i] ?? 0).toFixed(3)})`; bar.parentElement!.classList.toggle("air", r.contact[i] === false); });
	}
}
const CAMERA_PRESETS: { name: string; make(size: Vec3, seat: Vec3): Omit<VehicleCamera, "id" | "name" | "yaw"> }[] = [
	{ name: "Seguimiento", make: (s) => ({ kind: "chase", position: [0, 1.1, Math.max(4, s[2] * 1.9)], pitch: -9, fov: 68 }) }, { name: "Cabina", make: (_, p) => ({ kind: "mount", position: [p[0], p[1] + 0.78, p[2] - 0.06], pitch: -4, fov: 80 }) }, { name: "Capó", make: (s) => ({ kind: "mount", position: [0, s[1] * 0.1, -s[2] * 0.22], pitch: -3, fov: 78 }) },
	{ name: "Copiloto", make: (_, p) => ({ kind: "mount", position: [-p[0], p[1] + 0.78, p[2] - 0.06], pitch: -4, fov: 80, seat: "passenger" }) }, { name: "Cine", make: (s) => ({ kind: "mount", position: [-s[0] * 1.1, -s[1] * 0.1, s[2] * 0.75], pitch: -4, fov: 60 }) },
];
function wheelName(wheel: VehicleWheel, wheels: VehicleWheel[]): string { if (isSupport(wheel)) return `Apoyo ${wheelName({ ...wheel, id: "" }, wheels).toLowerCase()}`; const mid = wheels.reduce((s, w) => s + w.position[2], 0) / (wheels.length || 1), z = wheel.position[2] - mid, x = wheel.position[0]; return `${Math.abs(z) < 0.1 ? "Central" : z < 0 ? "Delantera" : "Trasera"}${Math.abs(x) < 0.05 ? "" : x < 0 ? " izquierda" : " derecha"}`; }
