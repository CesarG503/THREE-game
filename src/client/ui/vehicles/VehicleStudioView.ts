import { onSprings, VEHICLE_FAMILIES, vehicleBlockers, type Vec3, type VehicleController } from "../../../../server/shared/vehicleContract";
import type { ModelAnalysis, RigNote, RigPart, RigReport, RigSource } from "../../vehicles/vehicleRigs";
import { VEHICLE_TEMPLATES } from "../../vehicles/vehicleTemplates";
import { GEAR_KEYS, keyName, vehicleComfort } from "../../vehicles/vehicleComfort";
import type { HandleSpec, RigTool } from "./VehicleHandles";
import type { SceneViewName } from "../../editor/scene/SceneViewCamera";
import { SceneGizmo } from "../../editor/scene/SceneGizmo";
import type { DriveReadout } from "../../vehicles/TestDrive";
import { spotsFor } from "../../vehicles/TestTrack";
import { VehicleDash } from "../../vehicles/VehicleDash";
import { VehicleHudView } from "../modules/VehicleHudView";
import { button, el, icon, rerender, select, textField } from "../actors/actorUi";
import type { StudioIconName } from "../studio/StudioIcons";
import { familyName, VehicleHome } from "./vehicleHome";
import { VehicleOutline, wheelName } from "./vehicleOutline";
import { VehiclePanels } from "./vehiclePanels";
import { findDestinations, findElsewhere, type Destination } from "./vehicleFinder";
import { AID_COLORS, type RigAid } from "./VehicleStage";
import { BODY, type StudioArea, type VehicleStudio } from "./VehicleStudio";
import { ensureVehicleStudioStyles } from "./vehicleStudioStyles";
import { length, num, type Child } from "./vehicleUi";

const AREAS: { id: StudioArea; icon: StudioIconName }[] = [{ id: "design", icon: "box" }, { id: "rig", icon: "disc" }, { id: "drive", icon: "sliders" }, { id: "seats", icon: "user" }, { id: "cameras", icon: "camera" }];
const DRIVING = { land: "Conducción", air: "Vuelo", water: "Navegación" };
const AID_NAMES: Record<RigAid, string> = { chassis: "Chasis", wheels: "Ruedas y suspensión", com: "Centro de masa", rotors: "Rotores y hélices", water: "Línea de agua", doors: "Puertas", lights: "Luces", links: "Piezas que se mueven", joints: "Articulaciones", seats: "Asientos", cameras: "Cámaras" };
const TOP = 52;
const PART_NAMES: Record<RigPart, [name: string, hint: string]> = { driving: ["Manejo", "Motor, suspensión, agarre y sonido"], wheels: ["Función de las ruedas", "Cuáles giran, empujan y frenan"], seats: ["Asientos", "Lugares, posturas y salidas"], cameras: ["Cámaras", "Vistas y distancias"], gameplay: ["Ajustes de juego", "Turbo, daños y resistencia"] };
/** What each vehicle feels like, for whoever only knows how it should drive. */
const FEELS: Record<string, string> = { historica: "Ágil, salta y derrapa", cafe: "Moto de calle, liviana", buggy: "Suspensión larga, para todo terreno", auto: "Estable, de ciudad", helicoptero: "Sube derecho y se queda quieto", lancha: "Planea y dobla con la popa", avioneta: "Despega y se sostiene sola" };
const TOOL_ICONS: Record<RigTool["id"], string> = { place: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>', turn: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', size: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', extra: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4M4 12h16"/>' };
/** What to do when nothing is chosen yet. */
const TIPS: Partial<Record<StudioArea, string>> = { design: "Tocá una pieza del vehículo para cambiarla.", rig: "Tocá una rueda o elegí un componente de la lista." };
export interface PlanOption { id: string; label: string; notes: string[] }

/** Frame of the studio: header, tools, test track and questions. What is inside the panels lives in their own files. */
const AREA_HINTS = { design: "Cómo se ve", rig: "Qué se mueve, se abre o ilumina", drive: "Cómo se maneja", seats: "Quién sube y cómo", cameras: "Qué se ve y se oye al manejar" } as const;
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
	private tip = el("div", { class: "vv-tip", attrs: { role: "status" } });
	private marks: { root: HTMLElement; text: string; at: string }[] = [];
	private grips = el("div", { class: "vv-grips", attrs: { "aria-hidden": "true" } });
	private card = el("aside", { class: "vv-side vv-right vv-peek", attrs: { "aria-label": "Vista previa" } });
	private closeDialog: (() => void) | null = null;
	private finderKey: ((event: KeyboardEvent) => boolean) | null = null;
	private gizmo: SceneGizmo;
	private file = el("input", { attrs: { type: "file", accept: ".glb,.json,.viper", hidden: "" } });
	private menu: "save" | "aids" | null = null;
	private held = false;
	private noteTimer = 0;
	private line: VehicleDash | null = null;
	private customDash: VehicleHudView | null = null;
	private customDashKey = "";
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
		this.home = new VehicleHome(studio, () => this.file.click()); this.panels = new VehiclePanels(studio, () => this.held); this.outline = new VehicleOutline(studio, this.panels.expression);
	}
	mount() {
		ensureVehicleStudioStyles();
		this.stage.append(this.grips, this.gizmo.root, this.tip, this.bar, this.dash, this.busy);
	 this.root.addEventListener("pointerdown", () => { this.studio.tabbing = false; }, true);
	 this.root.append(this.top, this.left, this.right, this.card, this.stage, this.quick, this.homePage, this.note, this.file); document.body.append(this.root);
		const options = { signal: this.abort.signal };
		this.root.addEventListener("keydown", (event) => { const target = event.target as HTMLElement; if (!target.matches("input, textarea") || !(this.finderKey || ((event.ctrlKey || event.metaKey) && event.code === "KeyK"))) return; if (this.handleKey(event)) { event.preventDefault(); event.stopPropagation(); } }, options);
		// A box or a slider that was just touched keeps the focus, and there is no text in it to undo: the shortcut is for the vehicle.
		this.root.addEventListener("keydown", (event) => { if ((event.ctrlKey || event.metaKey) && ["KeyZ", "KeyY"].includes(event.code) && !this.dialog && (event.target as HTMLElement).matches("input[type=checkbox], input[type=range]") && this.studio.handleKey(event)) { event.preventDefault(); event.stopPropagation(); } }, options);
		this.file.addEventListener("change", () => { const file = this.file.files?.[0]; this.file.value = ""; if (file) void this.studio.openFile(file); }, options);
		// Building the panel again under the finger would let go of the slider or close the colour picker.
		this.root.addEventListener("pointerdown", (e) => { if ((e.target as HTMLElement).matches?.("input[type=range]")) this.held = true; if (this.menu && !(e.target as HTMLElement).closest(".vv-menu-host")) { this.menu = null; this.studio.refresh(); } }, options);
		window.addEventListener("pointerup", () => { if (this.held) { this.held = false; this.studio.refresh(); } }, options);
		this.root.addEventListener("focusout", (e) => { if ((e.target as HTMLElement).matches?.("input[type=color]")) setTimeout(() => this.studio.active && this.studio.refresh(), 0); }, options);
	}
	private get choosingColor() { return !!document.activeElement?.matches?.("#viper-vehicle-studio input[type=color]"); }
	/** The list says nothing while the driving is adjusted. */
	private get listShown() { return this.studio.listOpen && this.studio.area !== "drive"; }
	insets() { const s = this.studio, narrow = window.innerWidth < 1400; return s.driving ? { left: 0, top: 0, right: 0, bottom: 0 } : s.peek ? { left: 0, top: TOP, right: narrow ? 292 : 324, bottom: 0 } : s.home ? { left: 0, top: TOP, right: 0, bottom: 0 } : { left: this.listShown ? narrow ? 252 : 272 : 0, top: TOP, right: narrow ? 292 : 324, bottom: 0 }; }
	render() {
		const s = this.studio, inset = this.insets();
		this.root.dataset.mode = s.driving ? "drive" : s.peek ? "peek" : s.home ? "home" : "edit";
		for (const [k, v] of Object.entries(inset)) this.root.style.setProperty(`--vv-${k}`, `${v}px`);
		rerender(this.top, () => s.driving ? this.driveHeader() : this.header());
		const browsing = s.home && !s.driving && !s.peek; this.homePage.hidden = !browsing; this.card.hidden = !s.peek || s.driving; if (s.peek && !s.driving) rerender(this.card, () => this.peekCard());
		if (browsing) rerender(this.homePage, () => this.home.build());
		this.left.hidden = s.home || s.driving || !this.listShown; this.right.hidden = s.home || s.driving; this.bar.hidden = s.home || s.driving || s.area === "drive"; this.quick.hidden = !s.driving || !s.tuning;
		if (!this.left.hidden) rerender(this.left, () => this.outline.build());
		if (!this.held && !this.choosingColor) {
			if (!this.right.hidden) rerender(this.right, () => this.panels.build());
			if (s.driving && !this.line) this.startDash();
			if (!this.quick.hidden) rerender(this.quick, () => this.quickPanel());
		}
		if (!this.bar.hidden) rerender(this.bar, () => this.tools());
		const tip = this.bar.hidden || s.demo || s.through ? "" : s.pointing === "point" ? "Tocá el vehículo justo donde la pieza tiene que girar. Si ya gira, ahí se dobla, como una rodilla." : s.pointing === "pieces" ? "Tocá una pieza para sumarla o sacarla. Escape termina." : s.tool?.hint ?? (s.selection ? "" : TIPS[s.area] ?? ""); this.tip.hidden = !tip; this.tip.textContent = tip;
		if (!s.driving && this.line) { this.customDash?.destroy(); this.customDash = null; this.customDashKey = ""; this.line = this.shocks = null; clearTimeout(this.helpTimer); this.dash.replaceChildren(); }
		this.busy.textContent = s.busy; this.busy.hidden = !s.busy;
	}
	/** What each grip changes, written beside it. Six faces share three names: only the nearest of each says it, and whatever is touched always does. */
	labels(places: { spec: HandleSpec; x: number; y: number; on: boolean }[]) {
		const wide = this.grips.clientWidth, high = this.grips.clientHeight, said = new Set<string>(), taken: [number, number, number][] = []; let used = 0;
		for (const { spec, x, y, on } of places.filter((x) => x.on || !x.spec.quiet).sort((a, b) => Number(b.on) - Number(a.on) || b.y - a.y)) {
			if (x < 0 || y < 0 || x > wide || y > high || (said.has(spec.label) && !on)) continue; said.add(spec.label);
			const text = [spec.label, spec.value].filter(Boolean).join(" "), across = text.length * 7.2 + 18; let left = x + 16 + across > wide - 8 ? x - 16 - across : x + 16, top = Math.min(high - 30, Math.max(8, y - 13)); left = Math.max(8, left);
			for (let tries = 0; tries < 6 && taken.some(([l, t, w]) => Math.abs(t - top) < 27 && left < l + w && l < left + across); tries++) top += 28;
			taken.push([left, top, across]);
			let mark = this.marks[used]; if (!mark) { mark = { root: el("span"), text: "", at: "" }; this.marks.push(mark); this.grips.append(mark.root); }
			const at = `translate(${Math.round(left)}px,${Math.round(top)}px)${on ? " " : ""}`; used++;
			if (mark.text !== text) mark.root.textContent = mark.text = text;
			if (mark.at !== at) { mark.at = at; mark.root.style.transform = at; mark.root.className = on ? "on" : ""; mark.root.style.borderColor = spec.color; mark.root.hidden = false; }
		}
		for (let i = used; i < this.marks.length; i++) if (this.marks[i].at) { this.marks[i].at = ""; this.marks[i].root.hidden = true; }
	}
	showOrientation(yaw: number, pitch: number, view: SceneViewName) { this.gizmo.update(yaw, pitch, view); }
	toast(text: string) { this.note.textContent = text; this.note.classList.add("on"); clearTimeout(this.noteTimer); this.noteTimer = window.setTimeout(() => this.note.classList.remove("on"), Math.max(4200, text.length * 65)); }

	/** Puts the cursor in a field of the panels, once what was just chosen is drawn. */
	focusOn(key: string) { requestAnimationFrame(() => requestAnimationFrame(() => { const field = document.querySelector<HTMLInputElement>(`#viper-vehicle-studio [data-key="${CSS.escape(key)}"]`); field?.focus(); field?.select?.(); })); }
	quiet() { clearTimeout(this.noteTimer); this.note.classList.remove("on"); }

	// ---- questions ----
	private show<T>(title: string, build: (done: (value: T) => void) => Child[], cancelled: T): Promise<T> {
		this.closeDialog?.();
		return new Promise((resolve) => {
			const back = (document.activeElement as HTMLElement | null)?.dataset?.key, done = (value: T) => { this.dialog?.remove(); this.dialog = this.closeDialog = null; if (back) this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(back)}"]`)?.focus(); resolve(value); };
			this.closeDialog = () => done(cancelled);
			this.dialog = el("div", { class: "vv-dialog", attrs: { role: "alertdialog", "aria-modal": "true", "aria-label": title } }, el("div", {}, el("h2", {}, title), ...build(done)));
			this.root.append(this.dialog); this.dialog.querySelector<HTMLElement>(".primary")?.focus({ preventScroll: true });
		});
	}
	choose(title: string, text: string, options: { id: string; label: string; primary?: boolean }[]): Promise<string> {
		return this.show<string>(title, (done) => [el("p", {}, text), el("div", { class: "vv-answers" }, ...options.map((o) => button(o.label, () => done(o.id), { class: o.primary ? "primary" : "" })))], "");
	}
	/** A name, or empty when it was called off. */
	askName(title: string, text: string, value: string, max: number, yes = "Guardar"): Promise<string> {
		return this.show<string>(title, (done) => {
			const input = el("input", { key: "ask-name", class: "va-input", attrs: { type: "text", maxlength: String(max), "aria-label": "Nombre" } }), send = () => { const name = input.value.trim(); if (name) done(name); else input.focus(); }; input.value = value;
			input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key !== "Enter" && e.key !== "Escape") return; e.preventDefault(); if (e.key === "Enter") send(); else done(""); }); setTimeout(() => { input.focus(); input.select(); }, 0);
			return [el("p", {}, text), input, el("div", { class: "vv-answers" }, button("Cancelar", () => done("")), button(yes, send, { class: "primary" }))];
		}, "");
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
	/** Everything about a file on one page: how it will drive, what was found and what was made up. The usual answer is already chosen. */
	quickRig(name: string, own: Vec3, analysis: ModelAnalysis, front: { back: boolean; rescaled: boolean; picture(turned: boolean, original: boolean): Promise<string> }, current: string, lengthOf: (reference: string) => number, rig: (choice: { reference: string; resize: boolean; turned: boolean; original: boolean }) => RigSource & { report?: RigReport; notes?: string[] }, separation?: { count: number; analysis: ModelAnalysis; back: boolean }): Promise<{ reference: string; resize: boolean; turned: boolean; original: boolean; drive: boolean } | null> {
		const best = analysis.families[0]?.controller ?? "wheeled", first: Record<VehicleController, string> = { motorbike: "historica", wheeled: "buggy", helicopter: "helicoptero", boat: "lancha", plane: "avioneta", tracked: "oruga", hover: "alfombra", creature: "caballo" }; let chosen = first[best], asked: boolean | null = null, { back: turned } = front, original = false, manualTurn = false, left = () => {};
		// A toy or a giant is offered at the size of what it will drive like; anything believable stays as it came.
		const goal = () => analysis.length ?? lengthOf(chosen), odd = () => { const k = own[2] / goal(); return analysis.length ? front.rescaled || k < 0.5 || k > 2 : k < 0.6 || k > 1.8; }, resize = () => chosen !== BODY && (asked ?? odd());
		return this.show<{ reference: string; resize: boolean; turned: boolean; original: boolean; drive: boolean } | null>(`¿Cómo querés que se conduzca «${name}»?`, (done) => {
			const report = el("div", { class: "vv-report", attrs: { "aria-live": "polite" } }), go = button("Probar", () => done({ reference: chosen, resize: resize(), turned, original, drive: true }), { icon: "play", class: "primary", key: "rig-go" });
			const list = (title: string, kind: string, items: string[]) => items.length > 0 && el("div", { class: `vv-found ${kind}` }, el("b", {}, title), el("ul", {}, ...items.map((x) => el("li", {}, x))));
			const fitBox = el("input", { key: "rig-size", attrs: { type: "checkbox" } }), fitText = el("span"), fitRow = el("label", { class: "vv-check" }, fitBox, fitText); fitBox.addEventListener("change", () => { asked = fitBox.checked; show(); });
			const raw = el("input", { key: "rig-original", attrs: { type: "checkbox" } }), rawRow = el("label", { class: "vv-check" }, raw, el("span", {}, "Usar el modelo tal cual")); raw.addEventListener("change", () => { original = raw.checked; if (!manualTurn) turned = original ? separation?.back ?? front.back : front.back; look(); show(); });
			const said = (notes?: RigNote[]) => (notes ?? []).map((n) => n.text), show = () => { fitRow.hidden = chosen === BODY; fitBox.checked = resize(); fitText.textContent = `${analysis.length ? "Llevarlo a su tamaño habitual" : "Llevarlo al largo de la referencia"}: ${num(goal(), 1)} m de largo`; const made = rig({ reference: chosen, resize: resize(), turned, original }), stops = vehicleBlockers(made.definition), r = made.report, active = original ? separation?.analysis ?? analysis : analysis; go.disabled = stops.length > 0; report.replaceChildren(...[list("Incompatible", "bad", [...stops, ...said(r?.clash)]), list("Reconocido", "ok", r?.found ?? []), list("Requiere revisión", "warn", [...((active.families[0]?.score ?? 0) < 3 ? ["No reconocí qué tipo de vehículo es: elegí arriba cómo se conduce."] : []), ...said(r?.check), ...said(r?.missing)]), list("Opcional", "", r?.optional ?? []), list("Qué cambia", "", made.notes ?? []), separation && rawRow].filter((x) => !!x) as HTMLElement[]); };
			// Nobody but whoever brings it knows which end is the front: it is shown, and one press turns it.
			const shot = el("i", { class: "vh-art", attrs: { "data-picture": "loading", role: "img", "aria-label": "El modelo visto de frente" } }), look = () => { const way = turned, wasOriginal = original; void front.picture(way, wasOriginal).then((url) => { if (!url || !shot.isConnected || way !== turned || wasOriginal !== original) { if (shot.isConnected && (way !== turned || wasOriginal !== original)) { URL.revokeObjectURL(url); return; } URL.revokeObjectURL(url); shot.dataset.picture = "error"; return; } const old = shot.dataset.url; shot.dataset.url = url; shot.dataset.picture = "ready"; shot.style.backgroundImage = `url("${url}")`; if (old) URL.revokeObjectURL(old); }); };
			setTimeout(look, 0); left = () => { if (shot.dataset.url) URL.revokeObjectURL(shot.dataset.url); };
			const facing = el("div", { class: "vv-facing" }, shot, el("div", {}, el("p", {}, `Mide ${length(own[2])} de largo, ${length(own[0])} de ancho y ${length(own[1])} de alto. El archivo original no se toca.`), el("p", {}, "Tenés que verle el frente. Si ves la cola, dalo vuelta."), button("Dar vuelta", () => { manualTurn = true; turned = !turned; look(); show(); }, { icon: "rotate", class: "small", key: "rig-turn" })));
			const option = (id: string, label: string, hint: string) => { const input = el("input", { attrs: { type: "radio", name: "vv-reference", value: id } }); input.checked = id === chosen; input.addEventListener("change", () => { chosen = id; show(); }); return el("label", {}, input, el("span", {}, el("b", {}, label), el("small", {}, hint))); };
			const order = [...VEHICLE_TEMPLATES].sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen) || Number(b.definition.controller === best) - Number(a.definition.controller === best)); show();
			return [facing, el("div", { class: "vv-refs", attrs: { role: "radiogroup", "aria-label": "Referencia de conducción" } }, ...order.map((t) => option(t.id, `Como ${t.id === "historica" ? "la moto original" : t.name}`, FEELS[t.id] ?? t.hint)), current && option(BODY, `Carrocería para «${current}»`, "Cambia lo que se ve y conserva su manejo")), fitRow, report,
				el("div", { class: "vv-answers" }, button("Cancelar", () => done(null)), button("Revisar primero", () => done({ reference: chosen, resize: resize(), turned, original, drive: false }), { key: "rig-check" }), go)];
		}, null).finally(() => left());
	}
	/** Which vehicle to learn from and what to take from it. */
	transfer(refs: { id: string; name: string }[], options: (id: string) => Promise<Record<RigPart, { ok: boolean; note: string }> | null>): Promise<{ reference: string; parts: RigPart[] } | null> {
		let reference = refs.find((r) => r.id === "t:buggy")?.id ?? refs[0].id;
		return this.show<{ reference: string; parts: RigPart[] } | null>("Traer el rig de otro vehículo", (done) => {
			const boxes = (Object.keys(PART_NAMES) as RigPart[]).map((id) => { const input = el("input", { attrs: { type: "checkbox" } }), note = el("small", {}, PART_NAMES[id][1]); input.checked = id === "driving" || id === "gameplay"; return { id, input, note, row: el("label", { class: "vv-check" }, input, el("span", {}, PART_NAMES[id][0], note)) }; });
			const yes = button("Traer", () => done({ reference, parts: boxes.filter((b) => b.input.checked && !b.input.disabled).map((b) => b.id) }), { class: "primary" });
			const check = async () => { const asked = reference, can = await options(asked); if (asked !== reference) return; yes.disabled = !can; for (const b of boxes) { const ok = !!can?.[b.id].ok; b.input.disabled = !ok; b.note.textContent = !can ? "No se pudo leer ese vehículo." : ok ? PART_NAMES[b.id][1] : can[b.id].note; } }; void check();
			const from = el("select", { class: "va-input", attrs: { "aria-label": "Vehículo de referencia" } }, ...refs.map((r) => el("option", { attrs: { value: r.id } }, r.name))); from.value = reference; from.addEventListener("change", () => { reference = from.value; void check(); });
			return [el("p", {}, "Lo que se ve no cambia. Elegí de quién aprender y qué traer."), from, el("div", {}, ...boxes.map((b) => b.row)), el("div", { class: "vv-answers" }, button("Cancelar", () => done(null)), yes)];
		}, null);
	}
	private peekCard(): Child[] {
		const s = this.studio, { definition: d, logic } = s.peek!.document, stops = vehicleBlockers(d), row = (label: string, value: string) => el("div", { class: "vv-fact" }, el("span", {}, label), el("b", {}, value));
		const extras = [logic.gearbox && "Marchas", logic.turbo && "Turbo", logic.durabilityEnabled && "Se daña", d.doors?.length && "Puertas", s.stage3dHasLamps && "Luces"].filter(Boolean).join(", ");
		return [el("h2", {}, d.name), row("Familia", familyName({ ...d, seats: [] })), row("Largo", length(d.size[2])), row("Ancho y alto", `${length(d.size[0])} × ${length(d.size[1])}`), row("Lugares", String(d.seats.length || 2)), row("Velocidad máxima", `${Math.round(Number(logic.maxSpeed ?? 22) * 3.6)} km/h`), row("Cámaras propias", String(d.cameras.length)), extras && row("Además", extras),
			stops.length ? el("div", { class: "vv-note warn" }, el("b", {}, "Le falta para conducirse"), el("ul", {}, ...stops.map((x) => el("li", {}, x)))) : el("p", { class: "vv-ready" }, icon("check", 16), "Listo para conducir"),
			button("Probar", () => s.startDrive(), { icon: "play", class: "primary wide", key: "peek-drive", title: "P", disabled: stops.length > 0 }), button("Editar", () => s.peek?.open(), { icon: "sliders", class: "wide", key: "peek-open" }),
			this.demoButton(true), el("div", { class: "vv-row" }, button(s.inside ? "Exterior" : "Interior", () => s.lookInside(!s.inside), { icon: s.inside ? "maximize" : "eye", class: s.inside ? "on" : "", key: "peek-inside", title: s.inside ? "Volver a verlo desde afuera" : "Verlo desde el lugar de quien maneja" })), el("p", { class: "vv-hint" }, "Arrastrá para girar y usá la rueda para acercarte.")];
	}
	private demoButton(wide = false) { const s = this.studio; return button(s.demo ? "Detener demostración" : "Ver en movimiento", () => s.setDemo(!s.demo), { icon: s.demo ? "x" : "repeat", iconOnly: !wide, class: `${wide ? "wide" : ""} ${s.demo ? "on" : ""}`, key: "demo", title: "Mueve ruedas, dirección, suspensión, rotores, luces y puertas. Es una demostración, no la física real.", attrs: { "aria-pressed": String(s.demo) } }); }
	handleKey(event: KeyboardEvent): boolean {
		if (this.finderKey?.(event)) return true;
		if (!this.dialog && (event.ctrlKey || event.metaKey) && event.code === "KeyK" && !this.studio.home && !this.studio.peek && !this.studio.driving) { event.preventDefault(); if (!event.repeat) this.find(); return true; }
		if (this.dialog) {
			if (event.code === "Escape") this.closeDialog?.();
			else if (event.code === "Tab") { const all = [...this.dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select")], at = all.indexOf(document.activeElement as HTMLElement); all[(at + (event.shiftKey ? all.length - 1 : 1)) % all.length]?.focus(); }
			else return false;
			return true;
		}
		if (this.menu && event.code === "Escape") { this.menu = null; this.studio.refresh(); return true; }
		return false;
	}
	private find() {
		let chosen = 0, results: Destination[] = [];
		const input = el("input", { class: "va-input", attrs: { type: "search", placeholder: "¿Qué querés hacer?", "aria-label": "Buscar un control", autocomplete: "off" } }), list = el("div", { class: "vv-finder-list", attrs: { "aria-live": "polite" } });
		let finish = (_d: Destination) => {};
		const show = () => { results = findDestinations(input.value, this.studio.definition); let hint = ""; if (!results.length) { const { other, close } = findElsewhere(input.value, this.studio.definition); results = close; hint = (other ? `«${other.title}» existe, pero no para este vehículo.` : "No encontré ese control.") + (close.length ? " Lo más parecido:" : " Probá con otra palabra, como luz, asiento, color o velocidad."); } chosen = Math.min(chosen, Math.max(0, results.length - 1)); list.replaceChildren(...(hint ? [el("p", { class: "vv-hint" }, hint)] : []), ...results.map((d, i) => el("button", { class: i === chosen ? "on" : "", attrs: { type: "button", "aria-selected": String(i === chosen) }, on: { click: () => finish(d) } }, el("span", {}, d.title), el("small", {}, this.areaName(d.area) + " › " + d.title)))); };
		void this.show<Destination | null>("¿Qué querés hacer?", done => { finish = d => done(d); input.addEventListener("input", () => { chosen = 0; show(); }); show(); return [input, list]; }, null).then(d => { this.finderKey = null; if (d) this.goToDestination(d); });
		this.finderKey = event => { if ((event.ctrlKey || event.metaKey) && event.code === "KeyK") { event.preventDefault(); input.focus(); input.select(); return true; } if (event.code === "ArrowDown" || event.code === "ArrowUp") { event.preventDefault(); if (results.length) { chosen = (chosen + (event.code === "ArrowDown" ? 1 : results.length - 1)) % results.length; show(); } return true; } if (event.code === "Enter") { event.preventDefault(); if (results[chosen]) finish(results[chosen]); return true; } return false; };
		input.addEventListener("blur", () => { setTimeout(() => { if (this.finderKey && this.dialog && document.activeElement === document.body) this.handleKey(new KeyboardEvent("keydown", { code: "Escape" })); }, 0); });
		input.focus();
	}
	private goToDestination(d: Destination) {
		// A colour being chosen keeps its panel from being drawn again: leave it first.
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		const s = this.studio, def = s.definition;
		s.setArea(d.area); s.select(null); if (d.area !== "drive") s.setList(true);
		if (d.select === "seat") { const seat = def.seats.find(x => x.id === "driver") ?? def.seats[0]; if (seat) s.select("seat", seat.id); }
		if (d.select === "wheel" && def.wheels[0]) s.select("wheel", def.wheels[0].id);
		if (d.select === "door" && def.doors?.[0]) s.select("door", def.doors[0].id);
		if (d.select === "motion") { const motion = def.motions?.find(m => m.play.kind === "clip" && (m.when === "walk" || m.when === "run" || m.stride != null)); if (motion) s.select("motion", motion.id); }
		if (d.select === "node" && s.modelTree[0]) s.select("node", s.modelTree[0].ref);
		if (d.id === "cabin-light") { const light = def.lights?.find(l => l.signal === "cabin"); if (light) s.select("light", light.id); }
		if (d.id === "color" && def.look.kind === "parts" && def.look.parts[0]) s.select("part", def.look.parts[0].id);
		if (d.target === "export") this.menu = "save";
		s.refresh(); this.render();
		requestAnimationFrame(() => requestAnimationFrame(() => {
			const byKey = (key: string) => this.root.querySelector<HTMLElement>('[data-key="' + CSS.escape(key) + '"]');
			const fold = d.fold ? byKey("fold-" + d.fold) : null; if (fold?.parentElement instanceof HTMLDetailsElement) fold.parentElement.open = true;
			let target = d.key ? byKey(d.key) : null;
			if (!target && d.target) {
				const special: Record<string, string> = { "light-cabin": "light-cabin", "add-light": "add-light", "pose-sit": "pose-sit", "cabin-light": "light-signal", "seats": "add-seat", "wheels": "add-wheel", "cameras": "fold-add-camera", "color": def.look.kind === "parts" ? "c-Color" : "mat-0", "Viaja adentro, sin verse": "t-Viaja adentro, sin verse" };
				if (d.target === "hide") target = [...this.right.querySelectorAll<HTMLButtonElement>("button")].find(x => x.textContent === "Ocultar" || x.textContent === "Mostrar") ?? null;
				else if (d.target === "export") target = [...this.top.querySelectorAll<HTMLButtonElement>("button")].find(x => x.textContent?.includes("Exportar vehículo")) ?? null;
				else target = byKey(special[d.target] ?? d.target) ?? [...this.right.querySelectorAll<HTMLElement>("h2, button")].find(x => x.textContent?.trim() === d.target) ?? null;
			}
			if (d.id === "wheels" && def.wheels.length) target = this.left.querySelector<HTMLElement>('[data-key^="wheel:"]');
			if (!target && d.id === "doors") target = this.left.querySelector<HTMLElement>('[data-key^="door:"]');
			if (!target && d.id === "seats") target = this.left.querySelector<HTMLElement>('[data-key^="seat:"]');
			if (!target && d.id === "cameras") target = this.left.querySelector<HTMLElement>('[data-key^="camera:"]');
			target ??= fold || null;
			if (!target) { this.toast("Elegí una pieza o componente en la lista."); return; }
			for (let parent = target.parentElement; parent; parent = parent.parentElement) if (parent instanceof HTMLDetailsElement) parent.open = true;
			if (!target.matches("button, input, select, summary, textarea, a")) target.tabIndex = -1;
			target.scrollIntoView({ block: "center", behavior: "auto" }); target.focus({ preventScroll: true }); target.classList.add("vv-found-target"); setTimeout(() => target?.classList.remove("vv-found-target"), 1200);
		}));
	}
	/** A question is open: nothing behind it listens to the keyboard. */
	get asking() { return !!this.dialog; }
	dispose() { this.closeDialog?.(); clearTimeout(this.noteTimer); clearTimeout(this.helpTimer); this.abort.abort(); this.gizmo.dispose(); this.root.remove(); }

	// ---- top ----
	private areaName(id: StudioArea) { return { design: "Diseño", rig: "Rigging", drive: DRIVING[VEHICLE_FAMILIES[this.studio.definition.controller].medium], seats: "Asientos", cameras: "Cámaras y sonido" }[id]; }
	private header(): Child[] {
		const s = this.studio, d = s.draft;
		if (s.peek) return [button("Biblioteca", () => s.closePeek(), { icon: "arrow-left", title: "Esc", key: "home", class: "ghost" }), el("span", { class: "vv-space" }), button("Cerrar", () => s.close(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
		if (s.home) return [el("b", { class: "vv-brand" }, "VEHICLES"), el("span", { class: "vv-space" }), button("Cerrar", () => s.close(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
		const name = textField({ label: "Nombre del vehículo", key: "name", value: s.definition.name, max: 60, onCommit: (value) => d.edit((x) => { x.definition.name = value.trim() || s.definition.name; }) }); name.classList.add("vv-name");
		const saveMenu = el("div", { class: "vv-menu-host" }, button(s.targetId ? "Aplicar al mapa" : "Guardar", () => (s.targetId ? s.applyToMap() : void s.save()), { icon: s.targetId ? "check" : "save", key: "save", title: s.targetId ? "Cambia el vehículo que está en el mapa" : "Ctrl+S", disabled: !!s.busy }),
			button("Más opciones para guardar", () => { this.menu = this.menu === "save" ? null : "save"; s.refresh(); }, { icon: "chevron-down", iconOnly: true, key: "save-more", attrs: { "aria-expanded": String(this.menu === "save") } }),
			this.menu === "save" && el("div", { class: "vv-menu", attrs: { role: "menu" } }, ...this.menuItems([
				s.targetId ? ["save", "Guardar en mi biblioteca", () => void s.save()] : null, ["plus", "Colocar en el mapa", () => void s.placeOnMap()], d.document.prefabId ? ["copy", "Guardar como otro vehículo", () => void s.save(true)] : null,
				["download", "Exportar vehículo VIPER", () => void s.exportPackage()], ["box", "Exportar como GLB, con su rig adentro", () => void s.exportModel()]])));
		return [button("Biblioteca", () => s.showHome(true), { icon: "home", iconOnly: true, key: "home", class: "ghost" }), name, el("span", { class: `vv-state ${d.dirty ? "on" : ""}` }, d.dirty ? "Sin guardar" : d.document.prefabId ? "Guardado" : ""), el("span", { class: "vv-space" }),
			el("nav", { class: "vv-areas", attrs: { "aria-label": "Áreas" } }, ...AREAS.map((a, i) => el("button", { class: s.area === a.id ? "on" : "", key: `area-${a.id}`, title: `${this.areaName(a.id)}: ${AREA_HINTS[a.id].toLowerCase()} (${i + 1})`, attrs: { "aria-pressed": String(s.area === a.id) }, on: { click: () => s.setArea(a.id) } }, icon(a.icon, 15), el("span", {}, this.areaName(a.id), el("small", { class: "vv-area-hint" }, AREA_HINTS[a.id]))))),
			el("span", { class: "vv-space" }), button("Buscar", () => this.find(), { icon: "search", key: "finder", title: "Buscar un control (Ctrl+K)" }), button("Deshacer", () => s.travel(true), { icon: "undo", iconOnly: true, key: "undo", class: "ghost", disabled: !d.canUndo }), button("Rehacer", () => s.travel(false), { icon: "redo", iconOnly: true, key: "redo", class: "ghost", disabled: !d.canRedo }),
			saveMenu, button("Probar", () => s.startDrive(), { icon: "play", key: "drive", class: "primary", title: "Conducirlo en la pista (P)" }), button("Cerrar", () => void s.leave(), { icon: "x", iconOnly: true, key: "close", class: "ghost" })];
	}
	private menuItems(items: ([StudioIconName, string, () => void] | null)[]) { return items.filter((i): i is [StudioIconName, string, () => void] => !!i).map(([name, label, run]) => { const b = button(label, () => { this.menu = null; this.studio.refresh(); run(); }, { icon: name, class: "ghost" }); b.setAttribute("role", "menuitem"); return b; }); }

	// ---- over the scene ----
	private tools(): Child[] {
		const s = this.studio;
		const tool = (t: RigTool) => { const b = button(t.label, () => s.setTool(t.id), { key: `mode-${t.id}`, class: `vv-tool ${s.tool?.id === t.id ? "on" : ""}`, title: `${t.hint} (${t.key})`, attrs: { "aria-pressed": String(s.tool?.id === t.id) } }); b.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TOOL_ICONS[t.id]}</svg>`); return b; };
		const aid = (label: string, color: string | null, on: boolean, run: () => void) => { const input = el("input", { key: `aid-${label}`, attrs: { type: "checkbox" } }), dot = el("i", { class: "vv-dot" }); input.checked = on; input.addEventListener("change", run); if (color) dot.style.background = color; return el("label", { class: "vv-check" }, input, color && dot, el("span", {}, label)); };
		return [button(s.listOpen ? "Ocultar la lista" : "Mostrar la lista", () => s.setList(!s.listOpen), { icon: "layers", iconOnly: true, key: "list", class: s.listOpen ? "on" : "", attrs: { "aria-pressed": String(s.listOpen) } }), el("i", { class: "vv-sep" }),
			s.tools.length > 0 && [...s.tools.map(tool), button("Imán: pasos de 5 cm y 15°", () => s.setSnap(!s.snap), { icon: "magnet", iconOnly: true, key: "snap", class: s.snap ? "on" : "", attrs: { "aria-pressed": String(s.snap) } }), el("i", { class: "vv-sep" })],
			s.area === "rig" && s.selection?.kind === "wheel" && s.definition.wheels.length > 1 && button("Simetría entre ruedas", () => s.setSymmetry(!s.symmetry), { icon: "flip", iconOnly: true, key: "sym", class: s.symmetry ? "on" : "", attrs: { "aria-pressed": String(s.symmetry) } }), button(s.selection ? "Enfocar lo elegido (F)" : "Ver el vehículo entero (F)", () => s.frameSelection(), { icon: "crosshair", iconOnly: true, key: "frame" }),
			this.demoButton(), button(({ solid: "Carrocería entera", ghost: "Carrocería transparente", hidden: "Solo el rig" } as const)[s.body], () => s.setBody(s.body === "solid" ? "ghost" : s.body === "ghost" ? "hidden" : "solid"), { icon: "component", iconOnly: true, key: "body", class: s.body !== "solid" ? "on" : "", title: "Cambia entre carrocería entera, transparente y solo el rig" }),
			s.isolated ? button("Mostrar todo", () => s.isolate(null), { icon: "eye", key: "isolate", class: "on" }) : s.selection?.kind === "node" && button("Aislar", () => s.isolate(s.selection!.ids), { icon: "eye", key: "isolate", title: "Ver solo lo elegido. No cambia el vehículo." }),
			el("div", { class: "vv-menu-host" }, button("Ayudas visibles", () => { this.menu = this.menu === "aids" ? null : "aids"; s.refresh(); }, { icon: "eye", iconOnly: true, key: "aids", attrs: { "aria-expanded": String(this.menu === "aids") } }), this.menu === "aids" && el("div", { class: "vv-menu up" }, ...s.familyAids.map((id) => aid(AID_NAMES[id], AID_COLORS[id], s.aidShown(id), () => s.toggleAid(id))), el("i", { class: "vv-rule" }), aid("Ver las ayudas a través", null, s.xray, () => s.setXray(!s.xray))))].flat();
	}

	// ---- test track ----
	private driveHeader(): Child[] {
		const s = this.studio, spots = spotsFor(s.shown.definition.controller);
		return [button(s.trial ? "Volver" : "Volver al Studio", () => s.stopDrive(), { icon: "arrow-left", key: "back", title: "Esc" }), el("b", { class: "vv-title-drive" }, s.shown.definition.name), el("span", { class: "vv-space" }),
			select({ label: "Zona de la pista", key: "spot", value: s.testDrive?.spotId ?? "", choices: spots.map((x) => ({ value: x.id, label: x.name })), onPick: (id) => s.startDrive(id) }),
			button("Reiniciar", () => s.startDrive(), { icon: "repeat", key: "restart", title: "R" }), button("Cámara", () => { s.testDrive?.nextCamera(); }, { icon: "camera", key: "next-camera", title: "C" }), button(s.night ? "Noche" : "Día", () => s.setNight(!s.night), { icon: s.night ? "moon" : "sun", key: "night", class: s.night ? "on" : "", title: "Pasar de día a noche (T)", attrs: { "aria-pressed": String(s.night) } }),
			!!s.shown.logic.durabilityEnabled && button("Reparar", () => s.testDrive?.repair(), { icon: "check", key: "repair" }), !s.trial && button("Ajustes", () => s.setTuning(!s.tuning), { icon: "sliders", key: "tuning", class: s.tuning ? "on" : "", title: "H", attrs: { "aria-pressed": String(s.tuning) } }), button("Teclas", () => { this.helpOpen = !this.helpOpen; clearTimeout(this.helpTimer); this.help.classList.toggle("on", this.helpOpen); }, { icon: "help", iconOnly: true, key: "keys", class: "ghost" })];
	}
	private quickPanel(): Child[] {
		const s = this.studio;
		return [s.needsRestart && el("div", { class: "vv-note warn" }, "Cambió el tamaño o el chasis.", button("Reiniciar para aplicar", () => s.startDrive(), { icon: "repeat", class: "wide" })), ...this.panels.drive(true), this.shocks?.root, el("p", { class: "vv-hint" }, "Los cambios se sienten al instante. H oculta este panel.")];
	}
	private startDash() {
		const { definition: d, logic } = this.studio.shown, { medium } = VEHICLE_FAMILIES[d.controller];
		this.line = new VehicleDash();
		if (onSprings(d.controller)) { const cells = d.wheels.map((w) => el("span", { class: "vv-shock", title: wheelName(w, d.wheels) }, el("i"))); this.shocks = { root: el("div", { class: "vv-shocks" }, el("span", {}, "Recorrido de la suspensión"), el("div", {}, ...cells)), bars: cells.map((c) => c.firstElementChild as HTMLElement) }; }
		const keys = d.controller === "motorbike" ? ["W S acelerar y frenar", "A D doblar", "Shift derrapar", "Espacio saltar"] : d.controller === "wheeled" ? ["W S acelerar y frenar", "A D doblar", "Shift freno de mano"] : d.controller === "tracked" ? ["W S avanzar y retroceder", "A D girar, también en el lugar", "Shift frenar"] : medium === "water" ? ["W S avanzar y retroceder", "A D timón"] : d.controller === "hover" ? ["W S avanzar y retroceder", "A D girar", ...(d.craft?.kind === "hover" && d.craft.climb > 0 ? ["Espacio subir", "Shift bajar"] : [])] : d.controller === "creature" ? ["W S avanzar y retroceder", "A D girar", "Espacio saltar"] : d.controller === "helicopter" ? ["Espacio subir", "Shift bajar", "W S inclinarse", "A D girar"] : ["Espacio más motor", "Shift menos motor y frenar", "S levantar la nariz", "W bajarla", "A D inclinar las alas"];
		this.help.replaceChildren(...[...keys, ...(logic.gearbox?.mode === "manual" ? [`${keyName(GEAR_KEYS.down)} ${keyName(GEAR_KEYS.up)} cambiar de marcha`] : []), ...(logic.turbo ? [`${keyName(vehicleComfort().turboKey)} turbo`] : []), ...(this.studio.testDrive?.system.body.has(this.studio.testDrive.object) ? [`${keyName(vehicleComfort().lightsKey)} luces`] : []), "G cambiar de asiento", "Esc volver"].map((k) => el("span", {}, k))); this.helpOpen = true; this.help.classList.add("on");
		clearTimeout(this.helpTimer); this.helpTimer = window.setTimeout(() => { this.helpOpen = false; this.help.classList.remove("on"); }, medium === "air" ? 20000 : 9000);
		this.dash.replaceChildren(...(this.customDash ? [] : [el("div", { class: "vv-line" }, this.line.element)]), this.help);
	}
	showDrive(r: DriveReadout) {
		if (!this.line) return;
		const layout = vehicleComfort().design ? r.dash?.hud : undefined, key = layout ? JSON.stringify(layout) : "";
		if (key !== this.customDashKey) {
			this.customDash?.destroy(); this.customDash = layout ? new VehicleHudView(layout) : null; this.customDashKey = key;
			if (this.customDash) this.stage.append(this.customDash.element);
		}
		this.line.element.hidden = !r.dash || !!this.customDash;
		if (r.dash) (this.customDash ?? this.line).update(r.dash);
		this.shocks?.bars.forEach((bar, i) => { bar.style.transform = `scaleY(${(r.compression[i] ?? 0).toFixed(3)})`; bar.parentElement!.classList.toggle("air", r.contact[i] === false); });
	}
}
