import { craftRange, familyProfiles, handlingRange, PART_SHAPES, VEHICLE_FAMILIES, VEHICLE_SEATS, type PartFinish, type PartShape, type Vec3, type VehicleCamera, type VehicleController, type VehicleHandling, type VehicleSeatId, type VehicleSound, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import { setVehicleComfort, vehicleComfort } from "../../vehicles/vehicleComfort";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import { modelMaterials } from "../../vehicles/VehicleModel";
import { button, el, field, icon, segmented, select, slider, textField } from "../actors/actorUi";
import { SEAT_NAMES } from "./vehicleChecks";
import { across, isSupport } from "./vehicleDraft";
import { SHAPES, wheelName } from "./vehicleOutline";
import type { VehicleStudio } from "./VehicleStudio";
import { fold, kmh, num, percent, type Child } from "./vehicleUi";

const FINISHES: { value: PartFinish; label: string }[] = [{ value: "paint", label: "Pintura" }, { value: "metal", label: "Metal" }, { value: "matte", label: "Mate" }, { value: "rubber", label: "Goma" }, { value: "glass", label: "Vidrio" }, { value: "light", label: "Luz" }];
const PALETTE = ["#f2f4f5", "#2b3138", "#e6552f", "#f6b73c", "#43d9d0", "#2d6fdb", "#7ac74f", "#8c5bd6", "#d94f70", "#b08d62"];
const SOUNDS: Record<VehicleSound, string> = { motorbike: "Moto", buggy: "Buggy", car: "Auto", electric: "Eléctrico", helicopter: "Helicóptero", boat: "Lancha", plane: "Avioneta", none: "Sin sonido" };
type Tuned = Exclude<keyof VehicleHandling, "centerOfMass">;
const ADVANCED: { key: Tuned; name: string; step: number; unit: string; group: string }[] = [
	{ key: "springHz", name: "Rebotes por segundo", step: 0.05, unit: " /s", group: "Suspensión" }, { key: "bump", name: "Recorrido hacia arriba", step: 0.01, unit: " m", group: "Suspensión" }, { key: "droop", name: "Recorrido hacia abajo", step: 0.01, unit: " m", group: "Suspensión" },
	{ key: "compression", name: "Freno al comprimir", step: 0.05, unit: "", group: "Suspensión" }, { key: "rebound", name: "Freno al extender", step: 0.05, unit: "", group: "Suspensión" }, { key: "antiRoll", name: "Barra antivuelco", step: 0.05, unit: "", group: "Suspensión" },
	{ key: "slideGrip", name: "Agarre al deslizar", step: 0.05, unit: "", group: "Agarre" }, { key: "driftGrip", name: "Agarre con freno de mano", step: 0.05, unit: "", group: "Agarre" },
	{ key: "steerAngle", name: "Giro a baja velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "steerAngleFast", name: "Giro a alta velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "airControl", name: "Control en el aire", step: 0.05, unit: "", group: "Dirección" }, { key: "engineBrake", name: "Freno motor", step: 0.5, unit: " m/s²", group: "Dirección" },
];

/** Right side of the studio. Everything is read from the vehicle and written back to it; nothing is kept here. */
export class VehiclePanels {
	constructor(private studio: VehicleStudio, private held: () => boolean) {}

	private section(title: string, ...children: Child[]) { return el("section", { class: "vv-section" }, title && el("h2", {}, title), ...children); }
	private hint(text: string) { return el("p", { class: "vv-hint" }, text); }
	private vector(label: string, value: Vec3, set: (value: Vec3) => void, step = 0.01, digits = 3) {
		return el("div", { class: "va-field" }, el("span", { class: "va-label" }, label), el("div", { class: "vv-xyz" }, ...["X", "Y", "Z"].map((axis, i) => { const input = el("input", { key: `${label}-${axis}`, class: "va-input", attrs: { type: "number", step: String(step), "aria-label": `${label} ${axis}` } }); input.value = String(Number(value[i].toFixed(digits))); input.addEventListener("change", () => { const n = Number(input.value); if (!Number.isFinite(n) || input.value === "" || Math.abs(n - value[i]) < 10 ** -digits / 2) return; const next = [...value] as Vec3; next[i] = n; set(next); }); return el("label", {}, el("span", {}, axis), input); })));
	}
	private range(label: string, value: number, [min, max]: readonly [number, number], step: number, format: (v: number) => string, set: (v: number) => void) { return slider({ label, min, max, step, value, format, onInput: set, onCommit: (v) => { set(v); this.studio.draft.endGesture(); } }); }
	private toggle(label: string, on: boolean, set: (on: boolean) => void, hint?: string) { const input = el("input", { key: `t-${label}`, attrs: { type: "checkbox" } }); input.checked = on; input.addEventListener("change", () => set(input.checked)); return el("label", { class: "vv-check" }, input, el("span", {}, label, hint && el("small", {}, hint))); }
	private color(label: string, value: string, set: (color: string) => void) {
		const input = el("input", { key: `c-${label}`, attrs: { type: "color", "aria-label": label } }); input.value = value; input.addEventListener("input", () => set(input.value));
		return el("div", { class: "va-field" }, el("span", { class: "va-label" }, label), el("div", { class: "vv-colors" }, input, ...PALETTE.map((c) => { const b = el("button", { title: c, class: c === value ? "on" : "", on: { click: () => set(c) } }); b.style.background = c; return b; })));
	}

	build(): Child[] {
		const s = this.studio, { notes } = s;
		const about = s.area === "design" && !s.selection && notes.length > 0 && el("div", { class: "vv-note" }, el("b", {}, "Sobre este modelo"), el("ul", {}, ...notes.map((w) => el("li", {}, w))), button("Entendido", () => s.putNotesAway(), { class: "small", key: "notes" }));
		return [about, ...{ design: () => this.design(), rig: () => this.rig(), drive: () => this.drive(false), seats: () => this.seats(), cameras: () => this.cameras() }[s.area]()];
	}

	// ---- shape ----
	private design(): Child[] {
		const s = this.studio, d = s.definition, look = d.look, ids = s.selection?.ids ?? [];
		if (s.selection?.kind === "part") {
			const parts = s.draft.parts.filter((p) => ids.includes(p.id)), part = parts[0]; if (!part) return [];
			const edit = (change: (p: typeof part) => void, key = "") => s.draft.editParts(ids, change, key), single = parts.length === 1, spins = parts.every((p) => p.follows === part.follows) ? part.follows ?? "" : "";
			return [this.section(single ? part.name || SHAPES[part.shape][0] : `${parts.length} piezas`, this.color("Color", part.color, (c) => edit((p) => { p.color = c; }, "color")), field("Acabado", select({ label: "Acabado", key: "finish", value: part.finish, choices: FINISHES, onPick: (v) => edit((p) => { p.finish = v as PartFinish; }) })),
				this.toggle("Repetir del otro lado", parts.every((p) => p.mirror), (on) => edit((p) => { if (on) p.mirror = true; else delete p.mirror; })),
				field("Se mueve con", select({ label: "Se mueve con", key: "follows", value: spins, choices: [{ value: "", label: "Nada: va fija" }, { value: "steering", label: "La dirección o los mandos" }, ...(d.rotors ?? []).map((r) => ({ value: r.id, label: r.axis === "y" ? "El rotor principal" : r.axis === "z" ? "La hélice" : "El rotor de cola" }))], onPick: (v) => edit((p) => { if (v) p.follows = v; else delete p.follows; }) }))),
				el("div", { class: "vv-row" }, button("Duplicar", () => s.duplicate(), { icon: "copy", title: "Ctrl+D" }), button("Borrar", () => s.remove(), { icon: "trash", class: "danger", title: "Supr" })),
				single && fold("part-exact", "Forma y medidas exactas", null, field("Tipo", select({ label: "Tipo", key: "shape", value: part.shape, choices: PART_SHAPES.map((x) => ({ value: x, label: SHAPES[x][0] })), onPick: (v) => edit((p) => { p.shape = v as PartShape; }) })), this.vector("Tamaño", part.size, (v) => edit((p) => { p.size = v; })), this.vector("Posición", part.position, (v) => edit((p) => { p.position = v; })), this.vector("Rotación", part.rotation, (v) => edit((p) => { p.rotation = v; }), 5, 1),
					(part.shape === "box" || part.shape === "profile") && this.range("Bordes redondeados", part.bevel ?? 0, [0, 0.15], 0.005, (v) => `${num(v * 100, 1)} cm`, (v) => edit((p) => { p.bevel = v; }, "bevel")), field("Nombre", textField({ label: "Nombre de la pieza", key: "part-name", value: part.name ?? "", max: 40, placeholder: SHAPES[part.shape][0], onCommit: (v) => edit((p) => { p.name = v; }) })))];
		}
		if (s.selection?.kind === "node" && look.kind === "glb") return this.piece(ids);
		const materials = look.kind === "glb" && s.model ? modelMaterials(s.model) : [];
		return [this.section("Medidas", this.range("Largo", d.size[2], [Math.min(0.8, d.size[2]), Math.max(8, Math.min(20, d.size[2] * 1.5))], 0.01, (v) => `${num(v)} m`, (v) => s.resize(v)), this.hint(`Ancho ${num(d.size[0])} m · alto ${num(d.size[1])} m. Todo crece a la par.`)),
			look.kind === "glb" && this.section("Orientación", this.hint("El frente mira hacia la flecha azul del suelo."), button("Girar un cuarto de vuelta", () => s.draft.turnModel(), { icon: "rotate", class: "wide", key: "turn" })),
			materials.length > 0 && look.kind === "glb" && this.section("Colores", ...materials.slice(0, 12).map((m: any, i) => el("div", { class: "vv-mat" }, el("span", {}, m.name && !/^material[_ ]?\d*$/i.test(m.name) ? m.name : `Color ${i + 1}`), (() => { const input = el("input", { key: `mat-${i}`, attrs: { type: "color", "aria-label": m.name || `Color ${i + 1}` } }); input.value = look.tints[i] ?? (m.color ? `#${m.color.getHexString()}` : "#ffffff"); input.addEventListener("input", () => s.draft.edit((x) => { (x.definition.look as any).tints[i] = input.value; }, `mat-${i}`)); return input; })(), look.tints[i] && button("Quitar color", () => s.draft.edit((x) => { delete (x.definition.look as any).tints[i]; }), { icon: "x", iconOnly: true, class: "ghost small" })))),
			look.kind === "parts" && this.hint("Hacé clic en una pieza del vehículo para cambiarla. Con Shift elegís varias."),
			this.section("Cómo se mueve", el("div", { class: "vv-families", attrs: { role: "group", "aria-label": "Cómo se mueve" } }, ...(Object.keys(VEHICLE_FAMILIES) as VehicleController[]).map((id) => el("button", { key: `family-${id}`, class: d.controller === id ? "on" : "", attrs: { "aria-pressed": String(d.controller === id) }, on: { click: () => void s.changeFamily(id) } }, VEHICLE_FAMILIES[id].name))), this.hint("Antes de cambiarlo te muestro qué pasa con las ruedas. Cómo se ve no se toca."))];
	}
	/** A piece of an imported file. */
	private piece(ids: string[]): Child[] {
		const s = this.studio, d = s.definition, ref = ids[0], node = s.modelTree.find((n) => n.ref === ref); if (!node || d.look.kind !== "glb") return [];
		const hidden = d.look.hidden.includes(ref), wheel = d.wheels.find((w) => w.node === ref), rotor = d.rotors?.find((r) => r.node === ref), spins = d.controller === "helicopter" || d.controller === "plane";
		return [this.section(ids.length > 1 ? `${ids.length} partes` : d.look.names?.[ref] ?? "Parte del modelo", ids.length === 1 && field("Nombre para reconocerla", textField({ label: "Nombre de la parte", key: "node-name", value: d.look.names?.[ref] ?? "", max: 60, placeholder: node.name || "Sin nombre", onCommit: (v) => s.renameNode(ref, v) })),
				this.hint(`${num(node.triangles, 0)} triángulos${node.name ? ` · en el archivo: ${node.name}` : ""}`)),
			this.section("Qué es", wheel ? button("Ver la rueda", () => { s.setArea("rig"); s.select("wheel", wheel.id); }, { icon: "disc", class: "wide" }) : d.controller !== "boat" && button("Es una rueda", () => s.nodeAsWheel(ref), { icon: "disc", class: "wide", key: "as-wheel" }),
				spins && (rotor ? button("Ver el rotor", () => { s.setArea("rig"); s.select("rotor", rotor.id); }, { icon: "rotate", class: "wide" }) : button("Gira como rotor o hélice", () => s.nodeAsRotor(ref), { icon: "rotate", class: "wide", key: "as-rotor" })), !wheel && !rotor && this.hint("Mientras no la marques, es parte de la carrocería.")),
			button(hidden ? "Mostrar" : "Ocultar", () => s.hideNodes(ids, !hidden), { icon: hidden ? "eye" : "eye-off", class: "wide" })];
	}

	// ---- rig ----
	private rig(): Child[] {
		if (this.studio.selection?.kind === "node") return this.piece(this.studio.selection.ids);
		const s = this.studio, d = s.definition, { controller, craft } = d, id = s.selection?.ids[0], wheel = s.selection?.kind === "wheel" ? d.wheels.find((w) => w.id === id) : undefined, rotor = s.selection?.kind === "rotor" ? d.rotors?.find((r) => r.id === id) : undefined;
		if (wheel) {
			const set = (change: (w: VehicleWheel) => void, key = "") => s.draft.editWheel(wheel.id, change, s.symmetry, key), pair = across(d.wheels, wheel), sprung = controller === "wheeled" || controller === "plane";
			return [this.section(wheelName(wheel, d.wheels), pair && this.toggle("Cambiar también la de enfrente", s.symmetry, (on) => s.setSymmetry(on)), this.range("Radio", wheel.radius, [0.1, 1.2], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => set((w) => { w.position[1] += v - w.radius; w.radius = v; }, "radius")), this.range("Ancho", wheel.width, [0.04, 0.9], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => set((w) => { w.width = v; }, "width")),
					controller === "wheeled" && this.toggle("Recibe la fuerza del motor", wheel.drive, (on) => set((w) => { w.drive = on; })), this.toggle("Gira con la dirección", wheel.steer, (on) => set((w) => { w.steer = on; })), controller === "wheeled" && this.toggle("La frena el freno de mano", wheel.handbrake, (on) => set((w) => { w.handbrake = on; }))),
				this.section("Cómo se ve", wheel.node && this.hint("Es una pieza del modelo y gira de verdad."), field("Rueda", select({ label: "Rueda", key: "wheel-style", value: wheel.node ? "node" : wheel.style, choices: [...(wheel.node ? [{ value: "node", label: "La del modelo" }] : []), { value: "road", label: "Calle" }, { value: "offroad", label: "Tacos" }, { value: "moto", label: "Moto" }, { value: "none", label: "Sin dibujar" }], onPick: (v) => set((w) => { if (v === "node") return; delete w.node; w.style = v as VehicleWheel["style"]; }) })),
					!wheel.node && wheel.style !== "none" && this.color("Llanta", wheel.color, (c) => set((w) => { w.color = c; }, "rim")), sprung && this.toggle("Mostrar brazo y amortiguador", !!wheel.arm, (on) => set((w) => { if (on) w.arm = true; else delete w.arm; }))),
				fold("exact", "Posición exacta", null, this.vector("Posición", wheel.position, (v) => set((w) => { w.position = v; }))), button("Quitar rueda", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (rotor) {
			const set = (change: (r: typeof rotor) => void, key = "") => s.draft.edit((x) => { const found = x.definition.rotors?.find((r) => r.id === rotor.id); if (found) change(found); }, key);
			return [this.section(rotor.axis === "y" ? "Rotor principal" : rotor.axis === "z" ? "Hélice" : "Rotor de cola", rotor.node && this.hint("Gira una parte del modelo."), this.range("Radio", rotor.radius, [0.1, 8], 0.05, (v) => `${num(v)} m`, (v) => set((r) => { r.radius = v; }, "rotor-radius")), this.range("Vueltas por segundo", rotor.speed, [1, 12], 0.5, (v) => num(v, 1), (v) => set((r) => { r.speed = v; }, "rotor-speed")),
					field("Gira alrededor de", segmented("Eje", rotor.axis, [{ id: "y", label: "Arriba" }, { id: "z", label: "Frente" }, { id: "x", label: "Costado" }], (axis) => set((r) => { r.axis = axis; }))), this.hint(rotor.axis === "x" ? "Es solo para la vista: el helicóptero no lo necesita para volar." : "De acá sale la fuerza que mueve al vehículo.")),
				fold("exact", "Posición exacta", null, this.vector("Posición", rotor.position, (v) => set((r) => { r.position = v; }))), button("Quitar rotor", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (s.selection?.kind === "propeller" && craft?.kind === "hull") return [this.section("Hélice", this.hint("Solo empuja mientras está dentro del agua. Más atrás, dobla mejor."), this.vector("Posición", craft.propeller, (v) => s.draft.edit((x) => { if (x.definition.craft?.kind === "hull") x.definition.craft.propeller = v; })))];
		if (s.selection?.kind === "chassis") return [this.section(craft?.kind === "hull" ? "Casco" : "Chasis", this.hint(craft?.kind === "hull" ? "La caja que choca y la que flota. La línea azul es hasta donde se hunde." : "La caja que choca con el mundo. Dejala por encima del suelo para que trabaje la suspensión."),
				craft?.kind === "hull" && this.range("Cuánto se hunde", craft.draft, craftRange("hull", "draft"), 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => s.draft.edit((x) => { if (x.definition.craft?.kind === "hull") x.definition.craft.draft = v; }, "draft")),
				button("Ajustar al vehículo", () => s.draft.edit((x) => { const [w, h, l] = d.size; x.definition.chassis = { center: [0, h * 0.1, 0], size: [w * 0.78, h * 0.65, l * 0.92] }; }), { icon: "fit", class: "wide" })), fold("exact", "Medidas exactas", null, this.vector("Centro", d.chassis.center, (v) => s.draft.edit((x) => { x.definition.chassis.center = v; })), this.vector("Tamaño", d.chassis.size, (v) => s.draft.edit((x) => { x.definition.chassis.size = v; })))];
		if (s.selection?.kind === "com") return [this.section("Centro de masa", this.hint(controller === "wheeled" ? "Más abajo vuelca menos. Más adelante es más estable; más atrás, más juguetón." : "Más abajo se mantiene derecho con más facilidad."), this.vector("Posición", d.handling.centerOfMass, (v) => s.draft.tune((x) => { x.definition.handling.centerOfMass = v; }, "com")))];
		const drives = new Set(d.wheels.filter((w) => w.drive).map((w) => (w.steer ? "front" : "rear"))), layout = drives.size > 1 ? "all" : [...drives][0] ?? "rear", steps: Record<VehicleController, string[]> = {
			motorbike: ["Revisá que cada aro celeste rodee su rueda.", "Presioná Probar y subite."],
			wheeled: ["Revisá que cada aro celeste rodee su rueda.", "Ajustá la caja naranja a la carrocería, sin tocar el suelo.", "Bajá la bola amarilla si vuelca con facilidad."],
			helicopter: ["Poné el rotor rosa sobre el techo, más alto que las cabezas.", "Ajustá la caja naranja a la cabina.", "Bajá la bola amarilla: colgado del rotor se mantiene derecho."],
			boat: ["Ajustá la caja naranja al casco.", "La línea azul es el agua: elegí cuánto se hunde.", "Dejá la hélice atrás y por debajo del agua."],
			plane: ["Poné la hélice en la nariz, sin que toque el suelo.", "Tres ruedas: una adelante o atrás y dos a los lados.", "La bola amarilla va apenas delante de las ruedas del medio."],
		};
		return [this.checks(), controller === "wheeled" && this.section("Tracción", segmented("Tracción", layout, [{ id: "front", label: "Delantera" }, { id: "rear", label: "Trasera" }, { id: "all", label: "Integral" }], (value) => s.draft.edit((x) => { for (const w of x.definition.wheels) w.drive = value === "all" || w.steer === (value === "front"); }))),
			this.section("Cómo se arma", el("ol", { class: "vv-steps" }, ...steps[controller].map((step) => el("li", {}, step)))), d.wheels.some(isSupport) && this.hint("Los apoyos no se ven: están para que no se caiga. Podés moverlos.")];
	}
	/** What stops it and what would drive badly, each one with a way to get there. */
	private checks(): Child {
		const s = this.studio, all = s.issues, errors = all.filter((i) => i.level === "error"), warnings = all.filter((i) => i.level === "warning");
		if (!s.modelReady && s.definition.look.kind === "glb") return this.hint(s.loadError ?? "Cargando el modelo…");
		if (!all.length) return el("p", { class: "vv-ready" }, icon("check", 16), "Listo para probar");
		const list = (items: typeof all) => el("ul", {}, ...items.map(({ text, go }) => el("li", {}, text, go && button("Ver", () => { s.select(go.kind, go.id); s.frameSelection(); }, { class: "link" }))));
		return el("div", { class: "vv-checks" }, errors.length > 0 && el("div", { class: "vv-note bad", attrs: { role: "alert" } }, el("b", {}, "Todavía no se puede conducir"), list(errors)), warnings.length > 0 && el("div", { class: "vv-note warn" }, el("b", {}, errors.length ? "Además, conviene revisar" : "Se puede conducir, pero conviene revisar"), list(warnings)));
	}

	// ---- driving ----
	/** `quick` is the panel over the test track: the profile and what is felt at once. */
	drive(quick: boolean): Child[] {
		const s = this.studio, d = s.definition, h = d.handling, craft = d.craft as any, logic = s.draft.logic, tune = s.draft.tune.bind(s.draft), profiles = familyProfiles(d.controller), profile = profiles.find((p) => p.id === d.profile);
		const drive = (label: string, key: string, fallback: number, range: [number, number], step: number, format: (v: number) => string) => this.range(label, Number(logic[key] ?? fallback), range, step, format, (v) => tune((x) => { x.logic[key] = v; }, key));
		const handle = (label: string, key: Tuned, range: readonly [number, number], step: number, format: (v: number) => string) => this.range(label, h[key], range, step, format, (v) => tune((x) => { x.definition.handling[key] = v; }, key));
		const shape = (label: string, key: string, step: number, format: (v: number) => string) => this.range(label, craft[key], craftRange(craft.kind, key), step, format, (v) => tune((x) => { (x.definition.craft as any)[key] = v; }, key));
		const words = (low: string, mid: string, high: string) => (v: number) => v < 0.34 ? low : v < 0.67 ? mid : high, turns = (v: number) => `${Math.round(v)}°/s`, metres = (v: number) => `${num(v, 1)} m/s²`;
		const top = drive("Velocidad máxima", "maxSpeed", 22, d.controller === "helicopter" || d.controller === "plane" ? [15, 80] : [5, 60], 0.5, kmh), power = drive("Aceleración", "acceleration", 9, [2, 30], 0.5, metres), brake = drive(d.craft?.kind === "hull" ? "Marcha atrás para frenar" : "Frenado", "braking", 18, [2, 45], 1, metres);
		let main: Child[], more: Child[];
		if (craft?.kind === "rotor") { main = [top, shape("Subida", "climb", 0.5, (v) => `${num(v, 1)} m/s`), shape("Inclinación", "tilt", 1, (v) => `${v}°`), shape("Giro", "turn", 5, turns)]; more = [shape("Respuesta", "response", 0.5, (v) => v < 3.5 ? "Suave" : v < 6.5 ? "Normal" : "Inmediata"), handle("Se endereza solo", "stability", [0, 1], 0.05, percent), power, brake]; }
		else if (craft?.kind === "hull") { main = [top, power, shape("Giro", "turn", 1, turns), shape("Se va de costado", "keel", 0.05, words("Mucho", "Algo", "Casi nada"))]; more = [shape("Levanta la proa", "trim", 0.05, percent), handle("Estabilidad", "stability", [0, 1], 0.05, percent), brake, drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)]; }
		else if (craft?.kind === "wing") { main = [top, shape("Velocidad para volar", "stall", 0.5, kmh), shape("Giro sobre las alas", "roll", 5, turns), handle("Se endereza solo", "stability", [0, 1], 0.05, percent)]; more = [shape("Subir y bajar la nariz", "pitch", 5, turns), shape("Timón", "yaw", 1, turns), power, brake]; }
		else if (d.controller === "wheeled") {
			const soft = (h.springHz - 1) / 3, low = Math.min(...d.wheels.map((w) => w.position[1] - w.radius)), clearance = d.chassis.center[1] - d.chassis.size[1] / 2 - low;
			main = [top, this.range("Suspensión", Math.min(1, Math.max(0, soft)), [0, 1], 0.02, (v) => v < 0.25 ? "Muy suave" : v < 0.45 ? "Suave" : v < 0.65 ? "Firme" : "Muy firme", (v) => tune((x) => { const q = x.definition.handling; q.springHz = 1 + v * 3; q.compression = 0.35 + v * 0.3; q.rebound = 0.5 + v * 0.35; }, "soft")),
				d.wheels.length > 0 && this.range("Altura", clearance, [0.05, 0.9], 0.01, (v) => `${num(v * 100, 0)} cm`, (v) => tune((x) => { const def = x.definition, now = def.chassis.center[1] - def.chassis.size[1] / 2 - Math.min(...def.wheels.map((w) => w.position[1] - w.radius)); for (const w of def.wheels) w.position[1] -= v - now; }, "height")), handle("Agarre", "grip", [0.4, 2.2], 0.05, percent)];
			more = [power, brake, handle("Estabilidad", "stability", [0, 1], 0.05, percent), handle("Respuesta del volante", "steerResponse", [1, 14], 0.5, (v) => v < 4 ? "Lenta" : v < 8 ? "Normal" : "Rápida"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)];
		} else { main = [top, power, drive("Giro", "turnSpeed", 95, [40, 180], 5, turns), drive("Inclinación en curva", "maxLean", 18, [0, 35], 1, (v) => `${v}°`)]; more = [brake, drive("Giro al derrapar", "driftTurnMultiplier", 1.8, [1, 4], 0.1, (v) => `×${num(v, 1)}`), drive("Salto", "jumpForce", 8, [0, 20], 0.5, (v) => v ? `${num(v, 1)} m/s` : "No salta"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)]; }
		const rest = d.controller === "wheeled" ? ADVANCED : d.controller === "plane" ? ADVANCED.filter((x) => x.group === "Suspensión") : [];
		return [this.section(quick ? "" : "Perfil", el("div", { class: "vv-profiles" }, ...profiles.map((p) => el("button", { key: `p-${p.id}`, class: d.profile === p.id ? "on" : "", title: p.hint, attrs: { "aria-pressed": String(d.profile === p.id) }, on: { click: () => s.draft.setProfile(p.id) } }, p.name)), (d.profile === "custom" || s.draft.hasCustomDrive) && el("button", { key: "p-custom", class: d.profile === "custom" ? "on" : "", attrs: { "aria-pressed": String(d.profile === "custom") }, on: { click: () => s.draft.setProfile("custom") } }, "Personalizado")), this.hint(profile?.hint ?? "Tus propios valores. Se conservan si probás otro perfil.")),
			this.section(quick ? "" : "Lo esencial", ...main),
			!quick && fold("advanced", "Ajustes avanzados", null, ...more, d.controller !== "motorbike" && handle("Masa", "mass", handlingRange("mass"), 10, (v) => `${num(v, 0)} kg`), d.controller !== "motorbike" && this.hint("La masa cuenta en los choques. Cuánto acelera y cuánto se hunde se ajusta aparte."), drive("Combustible", "maxConsumableUse", 60, [5, 600], 5, (v) => `${v} s`),
				...[...new Set(rest.map((x) => x.group))].flatMap((group) => [el("h3", {}, group), ...rest.filter((x) => x.group === group).map((x) => handle(x.name, x.key, handlingRange(x.key), x.step, (v) => `${num(v)}${x.unit}`))]))];
	}

	// ---- seats ----
	private seats(): Child[] {
		const s = this.studio, d = s.definition, seat = s.selection?.kind === "seat" ? d.seats.find((x) => x.id === s.selection!.ids[0]) : undefined;
		if (!seat) return [this.section("Quién va adentro", this.hint("Elegí un asiento y movelo con las flechas. La figura tiene el tamaño de un personaje de VIPER: verde conduce, azul acompaña."))];
		const edit = (change: (x: typeof seat) => void, key = "") => s.draft.edit((x) => { const found = x.definition.seats.find((y) => y.id === seat.id); if (found) change(found); }, key), side = seat.position[0] < 0 ? -1 : 1;
		return [this.section(SEAT_NAMES[seat.id], field("Postura", segmented("Postura", seat.pose, [{ id: "sit", label: "Sentado" }, { id: "ride", label: "Montado" }], (pose) => edit((x) => { x.pose = pose; }))), this.range("Altura", seat.position[1], [-d.size[1] / 2, d.size[1] / 2 + 0.5], 0.01, (v) => `${num((v - vehicleFloor(d)) * 100, 0)} cm del ${VEHICLE_FAMILIES[d.controller].medium === "water" ? "agua" : "suelo"}`, (v) => edit((x) => { x.position[1] = v; }, "seat-height")),
				seat.id !== "driver" && this.range("Hacia dónde mira", seat.yaw ?? 0, [-180, 180], 5, (v) => v ? `${v}°` : "Al frente", (v) => edit((x) => { if (v) x.yaw = v; else delete x.yaw; }, "seat-yaw")),
				d.seats.length > 1 && field("Lugar", select({ label: "Lugar", key: "seat-role", value: seat.id, choices: d.seats.map((x) => ({ value: x.id, label: x.id === "driver" ? "Conduce" : SEAT_NAMES[x.id] })), onPick: (v) => { if (v !== seat.id) s.changeRole(seat.id, v as VehicleSeatId); } })), button("Centrar", () => edit((x) => { x.position[0] = 0; }), { icon: "align-center", class: "wide" })),
			this.section("Al bajar", this.toggle("Elegir dónde queda parado", !!seat.exit, (on) => edit((x) => { if (on) x.exit = [side * (d.size[0] / 2 + 0.7), -d.size[1] / 2, seat.position[2]]; else delete x.exit; }), "Si no, el juego busca un lugar libre al lado."), seat.exit && this.vector("Lugar para bajar", seat.exit, (v) => edit((x) => { x.exit = v; }))),
			fold("exact", "Posición exacta", null, this.vector("Cadera", seat.position, (v) => edit((x) => { x.position = v; }))), seat.id !== "driver" && button("Quitar asiento", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}

	// ---- cameras and effects ----
	private cameras(): Child[] {
		const s = this.studio, d = s.definition, camera = s.selection?.kind === "camera" ? d.cameras.find((c) => c.id === s.selection!.ids[0]) : undefined;
		if (camera) {
			const edit = (change: (c: VehicleCamera) => void, key = "") => s.draft.edit((x) => { const found = x.definition.cameras.find((c) => c.id === camera.id); if (found) change(found); }, key), chase = camera.kind === "chase";
			return [this.section(camera.name, button(s.through === camera.id ? "Dejar de mirar" : "Mirar desde esta cámara", () => s.lookThrough(s.through === camera.id ? null : camera.id), { icon: "eye", class: "wide primary", key: "look" }), segmented("Tipo de cámara", camera.kind, [{ id: "chase", label: "Sigue por detrás" }, { id: "mount", label: "Fija al vehículo" }], (kind) => edit((c) => { c.kind = kind; c.position = kind === "chase" ? [0, 1.1, Math.max(3, d.size[2] * 1.9)] : [0, d.size[1] * 0.25, -d.size[2] * 0.2]; c.pitch = kind === "chase" ? -9 : -3; })),
					chase && this.range("Distancia", Math.abs(camera.position[2]), [1.5, 20], 0.1, (v) => `${num(v, 1)} m`, (v) => edit((c) => { c.position[2] = v; }, "distance")), chase && this.range("Altura", camera.position[1], [0.5, 6], 0.05, (v) => `${num(v)} m`, (v) => edit((c) => { c.position[1] = v; }, "camera-height")),
					this.range("Inclinación", camera.pitch, [-60, 40], 1, (v) => `${v}°`, (v) => edit((c) => { c.pitch = v; }, "pitch")), !chase && this.range("Giro", camera.yaw, [-180, 180], 1, (v) => `${v}°`, (v) => edit((c) => { c.yaw = v; }, "yaw")), this.range("Campo de visión", camera.fov, [35, 105], 1, (v) => `${v}°`, (v) => edit((c) => { c.fov = v; }, "fov"))),
				fold("camera-more", "Nombre, quién la usa y posición", null, field("Nombre", textField({ label: "Nombre de la cámara", key: "camera-name", value: camera.name, max: 40, onCommit: (v) => edit((c) => { c.name = v; }) })), field("Quién la usa", select({ label: "Quién la usa", key: "camera-seat", value: camera.seat ?? "", choices: [{ value: "", label: "Todos" }, ...VEHICLE_SEATS.map((id) => ({ value: id, label: SEAT_NAMES[id] }))], onPick: (v) => edit((c) => { if (v) c.seat = v as VehicleSeatId; else delete c.seat; }) })), !chase && this.vector("Posición", camera.position, (v) => edit((c) => { c.position = v; }))),
				button("Quitar cámara", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		const feel = (change: (f: typeof d.feel) => void, key = "") => s.draft.edit((x) => change(x.definition.feel), key);
		return [this.section("Sensación de velocidad", this.range("Movimiento de cámara", d.feel.camera, [0, 1], 0.05, percent, (v) => feel((f) => { f.camera = v; }, "feel-camera")), this.range("Golpes y aterrizajes", d.feel.impacts, [0, 1], 0.05, percent, (v) => feel((f) => { f.impacts = v; }, "feel-impacts")), this.toggle(d.controller === "boat" ? "Estela y espuma" : "Polvo y humo", d.feel.dust, (on) => feel((f) => { f.dust = on; })), this.hint("Cambia lo que se percibe, no la velocidad real.")),
			this.section("Sonido", field("Motor", select({ label: "Motor", key: "sound", value: d.feel.sound, choices: (Object.entries(SOUNDS) as [VehicleSound, string][]).map(([value, label]) => ({ value, label })), onPick: (v) => feel((f) => { f.sound = v as VehicleSound; }) })), d.feel.sound !== "none" && this.range("Tono", d.feel.soundPitch, [0.5, 2], 0.05, (v) => v < 0.85 ? "Grave" : v > 1.2 ? "Agudo" : "Normal", (v) => feel((f) => { f.soundPitch = v; }, "pitch"))),
			this.comfort()];
	}
	/** For the person, not for the vehicle. */
	comfort(): Child {
		const c = vehicleComfort(), mine = (patch: Parameters<typeof setVehicleComfort>[0]) => { setVehicleComfort(patch); if (!this.held()) this.studio.refresh(); };
		return fold("comfort", "Tus preferencias", "user", this.hint("Valen para vos en todos los vehículos y mandan sobre lo que eligió su creador."), this.range("Sacudidas", c.shake, [0, 1], 0.1, percent, (v) => mine({ shake: v })), this.range("Zoom por velocidad", c.fov, [0, 1], 0.1, percent, (v) => mine({ fov: v })), this.range("Volumen de vehículos", c.sound, [0, 1], 0.05, percent, (v) => mine({ sound: v })), this.toggle("Líneas de velocidad", c.lines, (on) => mine({ lines: on })),
			field("Instrumentos en los mapas", segmented("Instrumentos en los mapas", c.hud, [{ id: "compact", label: "Compactos" }, { id: "classic", label: "Clásicos" }], (hud) => mine({ hud }))));
	}
}
