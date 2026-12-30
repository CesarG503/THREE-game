import { groupName } from "../../../../server/shared/vehicleGroups";
import { craftRange, familyProfiles, handlingRange, onSprings, PART_SHAPES, TRACK_RANGE, VEHICLE_FAMILIES, VEHICLE_LIMITS, VEHICLE_SIGNALS, VEHICLE_SEATS, type PartFinish, type PartShape, type Vec3, type VehicleCamera, type VehicleController, type VehicleHandling, type VehicleLight, type VehicleLink, type VehicleSignal, type VehicleSeatId, type VehicleSound, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import { ENGINES, GEARBOX_RANGE, GEARED, torque, type EngineId, normalizeGearbox, usualGearbox, type VehicleGearbox } from "../../../../server/shared/vehicleGearbox";
import { IMPACT_PROFILES, IMPACT_RANGE, normalizeImpact, normalizeTurbo, TURBO_MODES, TURBO_RANGE, type ImpactProfile, type TurboMode, type VehicleImpact, type VehicleTurbo } from "../../../../server/shared/vehicleGameplay";
import { keyName, GEAR_KEYS, OPERATION_KEYS, setVehicleComfort, VEHICLE_KEYS, vehicleComfort } from "../../vehicles/vehicleComfort";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import { modelMaterials } from "../../vehicles/VehicleModel";
import { button, el, field, icon, segmented, select, slider, textField } from "../actors/actorUi";
import { SEAT_NAMES } from "./vehicleChecks";
import { linkSources } from "../../vehicles/vehicleLinks";
import { EVENT_NAMES, possibleEvents } from "../../vehicles/vehicleEvents";
import { mapSignals } from "../actors/actorSignals";
import { beamsOf, FULL_USE, lightAcross, linkOf, roleGroups, roleOf, SIGNAL_NAMES, SOURCE_NAMES, useMode, useSteps, type PieceRole } from "./pieceRoles";
import { across, isSupport } from "./vehicleDraft";
import { ExpressionPanels } from "./expressionPanels";
import { USE_NAMES } from "../../vehicles/vehicleComfort";
import { VEHICLE_USES, type VehicleUse } from "../../../../server/shared/vehicleContract";
import { SHAPES, wheelName } from "./vehicleOutline";
import { boundsOf, longBodyStart } from "../../vehicles/vehicleRepeat";
import { CABIN_MOODS } from "../../vehicles/vehicleLighting";
import { HUDConfigPanel } from "../HUDConfigPanel";
import { hudFits } from "../../vehicles/vehicleHudSelection";
import { hudGallery, type HudTab } from "./vehicleHudDesigner";
import type { VehicleStudio } from "./VehicleStudio";
import { fold, kmh, length, num, percent, type Child } from "./vehicleUi";

const FINISHES: { value: PartFinish; label: string }[] = [{ value: "paint", label: "Pintura" }, { value: "metal", label: "Metal" }, { value: "matte", label: "Mate" }, { value: "rubber", label: "Goma" }, { value: "glass", label: "Vidrio" }, { value: "light", label: "Luz" }];
const PALETTE = ["#f2f4f5", "#2b3138", "#e6552f", "#f6b73c", "#43d9d0", "#2d6fdb", "#7ac74f", "#8c5bd6", "#d94f70", "#b08d62"];
const SOUNDS: Record<VehicleSound, string> = { motorbike: "Moto", buggy: "Buggy", car: "Auto", electric: "Eléctrico", helicopter: "Helicóptero", boat: "Lancha", plane: "Avioneta", heavy: "Motor pesado", magic: "Magia", creature: "Criatura", none: "Sin sonido" };
type Tuned = Exclude<keyof VehicleHandling, "centerOfMass" | "weight">;
const ADVANCED: { key: Tuned; name: string; step: number; unit: string; group: string }[] = [
	{ key: "springHz", name: "Rebotes por segundo", step: 0.05, unit: " /s", group: "Suspensión" }, { key: "bump", name: "Recorrido hacia arriba", step: 0.01, unit: " m", group: "Suspensión" }, { key: "droop", name: "Recorrido hacia abajo", step: 0.01, unit: " m", group: "Suspensión" },
	{ key: "compression", name: "Freno al comprimir", step: 0.05, unit: "", group: "Suspensión" }, { key: "rebound", name: "Freno al extender", step: 0.05, unit: "", group: "Suspensión" }, { key: "antiRoll", name: "Barra antivuelco", step: 0.05, unit: "", group: "Suspensión" },
	{ key: "slideGrip", name: "Agarre al deslizar", step: 0.05, unit: "", group: "Agarre" }, { key: "driftGrip", name: "Agarre con freno de mano", step: 0.05, unit: "", group: "Agarre" },
	{ key: "steerAngle", name: "Giro a baja velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "steerAngleFast", name: "Giro a alta velocidad", step: 1, unit: "°", group: "Dirección" }, { key: "airControl", name: "Control en el aire", step: 0.05, unit: "", group: "Dirección" }, { key: "engineBrake", name: "Freno motor", step: 0.5, unit: " m/s²", group: "Dirección" },
];

/** Right side of the studio. Everything is read from the vehicle and written back to it; nothing is kept here. */
export class VehiclePanels {
	/** Choosing step by step, even while the steps match a preset. */
	private custom = false;
	private round = { count: 6, axis: "z" as "x" | "y" | "z", around: false };
	private long = { count: longBodyStart("wheeled"), jointedCount: longBodyStart("creature", [{}]), gap: 0, tail: 0.4 };
	readonly expression: ExpressionPanels;
	constructor(private studio: VehicleStudio, private held: () => boolean) { this.expression = new ExpressionPanels(studio, this); }

	section(title: string, ...children: Child[]) { return el("section", { class: "vv-section" }, title && el("h2", {}, title), ...children); }
	hint(text: string) { return el("p", { class: "vv-hint" }, text); }
	vector(label: string, value: Vec3, set: (value: Vec3) => void, step = 0.01, digits = 3) {
		return el("div", { class: "va-field" }, el("span", { class: "va-label" }, label), el("div", { class: "vv-xyz" }, ...["X", "Y", "Z"].map((axis, i) => { const input = el("input", { key: `${label}-${axis}`, class: "va-input", attrs: { type: "number", step: String(step), "aria-label": `${label} ${axis}` } }); input.value = String(Number(value[i].toFixed(digits))); input.addEventListener("change", () => { const n = Number(input.value); if (!Number.isFinite(n) || input.value === "" || Math.abs(n - value[i]) < 10 ** -digits / 2) return; const next = [...value] as Vec3; next[i] = n; set(next); }); return el("label", {}, el("span", {}, axis), input); })));
	}
	range(label: string, value: number, [min, max]: readonly [number, number], step: number, format: (v: number) => string, set: (v: number) => void) { return slider({ label, min, max, step, value, format, onInput: set, onCommit: (v) => { set(v); this.studio.draft.endGesture(); } }); }
	toggle(label: string, on: boolean, set: (on: boolean) => void, hint?: string) { const input = el("input", { key: `t-${label}`, attrs: { type: "checkbox" } }); input.checked = on; input.addEventListener("change", () => set(input.checked)); return el("label", { class: "vv-check" }, input, el("span", {}, label, hint && el("small", {}, hint))); }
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
			const edit = (change: (p: typeof part) => void, key = "") => s.draft.editParts(ids, change, key), single = parts.length === 1;
			const group = look.kind === "parts" ? s.chosenGroup : null, whole = !!group && look.kind === "parts" && !!look.groups?.find((g) => g.id === group)?.whole;
			return [group && look.kind === "parts" && this.section("Grupo", field("Nombre", textField({ label: "Nombre del grupo", key: "group-name", value: groupName(look, group), max: 40, onCommit: (v) => s.draft.changeGroup(group, { name: v }) })),
					this.toggle("Combinar en una sola pieza", whole, (on) => s.draft.changeGroup(group, { whole: on }), "Se elige, se mueve y se copia entera. Podés volver a abrirla cuando quieras."), button("Desagrupar", () => s.ungroupSelection(), { icon: "ungroup", class: "wide", key: "ungroup", title: "Ctrl+Shift+G" })),
				this.section(single ? part.name || SHAPES[part.shape][0] : `${parts.length} piezas`, !single && !group && button("Agrupar", () => s.groupSelection(), { icon: "group", class: "wide", key: "group", title: "Ctrl+G" }), this.color("Color", part.color, (c) => edit((p) => { p.color = c; }, "color")), field("Acabado", select({ label: "Acabado", key: "finish", value: part.finish, choices: FINISHES, onPick: (v) => edit((p) => { p.finish = v as PartFinish; }) })),
				this.toggle("Repetir del otro lado", parts.every((p) => p.mirror), (on) => edit((p) => { if (on) p.mirror = true; else delete p.mirror; })),
				),
				...this.functions(ids),
				fold("part-repeat", "Repetir", "repeat", this.repeating(ids)),
				el("div", { class: "vv-row" }, button("Duplicar", () => s.duplicate(), { icon: "copy", title: "Ctrl+D" }), button("Borrar", () => s.remove(), { icon: "trash", class: "danger", title: "Supr" })),
				single && fold("part-exact", "Forma y medidas exactas", null, field("Tipo", select({ label: "Tipo", key: "shape", value: part.shape, choices: PART_SHAPES.map((x) => ({ value: x, label: SHAPES[x][0] })), onPick: (v) => edit((p) => { p.shape = v as PartShape; }) })), this.vector("Tamaño", part.size, (v) => edit((p) => { p.size = v; })), this.vector("Posición", part.position, (v) => edit((p) => { p.position = v; })), this.vector("Rotación", part.rotation, (v) => edit((p) => { p.rotation = v; }), 5, 1),
					(part.shape === "box" || part.shape === "profile") && this.range("Bordes redondeados", part.bevel ?? 0, [0, 0.15], 0.005, (v) => `${num(v * 100, 1)} cm`, (v) => edit((p) => { p.bevel = v; }, "bevel")), field("Nombre", textField({ label: "Nombre de la pieza", key: "part-name", value: part.name ?? "", max: 40, placeholder: SHAPES[part.shape][0], onCommit: (v) => edit((p) => { p.name = v; }) })))];
		}
		if (s.selection?.kind === "node" && look.kind === "glb") return this.piece(ids);
		const materials = look.kind === "glb" && s.model ? modelMaterials(s.model) : [];
		return [this.section("Medidas", this.range("Largo", d.size[2], [Math.min(0.8, d.size[2]), Math.max(8, Math.min(20, d.size[2] * 1.5))], 0.01, length, (v) => s.resize(v)), this.hint(`Ancho ${length(d.size[0])} · alto ${length(d.size[1])}. Todo crece a la par.`)),
			look.kind === "glb" && this.section("Orientación", this.hint("El frente mira hacia la flecha azul del suelo."), el("div", { class: "vv-row" }, button("Dar vuelta", () => s.turnAround(), { icon: "repeat", key: "turn-back", title: "El frente pasa a ser la otra punta" }), button("Un cuarto", () => s.turnAround(1), { icon: "rotate", key: "turn", title: "Gira hacia un costado" }), button("Parar", () => s.turnAround(1, "x"), { icon: "rotate", key: "turn-up", title: "Para un modelo que llegó acostado o de punta" })), this.hint("Asientos, ruedas, luces y movimientos giran con él.")),
			materials.length > 0 && look.kind === "glb" && this.section("Colores", ...materials.slice(0, 12).map((m: any, i) => el("div", { class: "vv-mat" }, el("span", {}, m.name && !/^material[_ ]?\d*$/i.test(m.name) ? m.name : `Color ${i + 1}`), (() => { const input = el("input", { key: `mat-${i}`, attrs: { type: "color", "aria-label": m.name || `Color ${i + 1}` } }); input.value = look.tints[i] ?? (m.color ? `#${m.color.getHexString()}` : "#ffffff"); input.addEventListener("input", () => s.draft.edit((x) => { (x.definition.look as any).tints[i] = input.value; }, `mat-${i}`)); return input; })(), look.tints[i] && button("Quitar color", () => s.draft.edit((x) => { delete (x.definition.look as any).tints[i]; }), { icon: "x", iconOnly: true, class: "ghost small" })))),
			look.kind === "parts" && this.hint("Hacé clic en el vehículo para elegir una pieza o su grupo; otro clic entra en el grupo. Con Shift elegís varias y con Ctrl+G las juntás."),
			this.section("Cómo se mueve", el("div", { class: "vv-families", attrs: { role: "group", "aria-label": "Cómo se mueve" } }, ...(Object.keys(VEHICLE_FAMILIES) as VehicleController[]).map((id) => el("button", { key: `family-${id}`, class: d.controller === id ? "on" : "", attrs: { "aria-pressed": String(d.controller === id) }, on: { click: () => void s.changeFamily(id) } }, VEHICLE_FAMILIES[id].name))), this.hint("Antes de cambiarlo te muestro qué pasa con las ruedas. Cómo se ve no se toca."))];
	}
	/** From one piece, many: around a middle, or one behind another as a body. */
	private repeating(ids: string[]): HTMLElement {
		const s = this.studio, r = this.round, l = this.long, box = boundsOf(s.draft.parts.filter((p) => ids.includes(p.id))), deep = Math.max(0.05, box.max.z - box.min.z), gap = l.gap || deep * 0.85, jointed = s.definition.controller === "creature" && !!s.definition.joints?.length, count = jointed ? l.jointedCount : l.count, again = () => s.redraw();
		return el("div", { class: "vv-stack" }, el("b", {}, "En ronda"), this.hint("Dientes, pétalos, rayos o patas alrededor de un centro."),
			this.range("Cuántas", r.count, [2, 24], 1, String, (v) => { r.count = v; }), field("Giran alrededor de", segmented("Eje", r.axis, [{ id: "x", label: "Costado" }, { id: "y", label: "Arriba" }, { id: "z", label: "Frente" }], (axis) => { r.axis = axis; again(); })),
			ids.length > 1 && this.toggle("La última que elegí es el centro", r.around, (on) => { r.around = on; again(); }), button("Repetir en ronda", () => s.repeatAround(ids, r.count, r.axis, r.around), { icon: "rotate", class: "wide", key: "repeat-round" }),
			el("b", {}, "Cuerpo largo"), this.hint("Este anillo se repite hacia atrás y cada tramo pasa por donde pasó el anterior: gusanos, serpientes, trenes."),
			jointed && this.hint("Ya tiene articulaciones: empezá con tres tramos."), this.range("Tramos", count, [2, VEHICLE_LIMITS.segments], 1, String, (v) => { if (jointed) l.jointedCount = v; else l.count = v; }), this.range("Separación", gap, [deep * 0.3, deep * 2], 0.01, length, (v) => { l.gap = v; }), this.range("Grosor de la cola", l.tail, [0.05, 1.5], 0.05, percent, (v) => { l.tail = v; }),
			button("Hacer el cuerpo", () => s.longBody(ids, { count: jointed ? l.jointedCount : l.count, gap, tail: l.tail }), { icon: "repeat", class: "wide", key: "long-body" }));
	}
	/** A piece of an imported file. */
	private piece(ids: string[]): Child[] {
		const s = this.studio, d = s.definition, ref = ids[0], node = s.modelTree.find((n) => n.ref === ref); if (!node || d.look.kind !== "glb") return [];
		const hidden = d.look.hidden.includes(ref), wheel = d.wheels.find((w) => w.node === ref), rotor = d.rotors?.find((r) => r.node === ref);
		return [this.section(ids.length > 1 ? `${ids.length} partes` : d.look.names?.[ref] ?? "Parte del modelo", ids.length === 1 && field("Nombre para reconocerla", textField({ label: "Nombre de la parte", key: "node-name", value: d.look.names?.[ref] ?? "", max: 60, placeholder: node.name || "Sin nombre", onCommit: (v) => s.renameNode(ref, v) })),
				this.hint(`${num(node.triangles, 0)} triángulos${node.name ? ` · en el archivo: ${node.name}` : ""}`)),
			(wheel || rotor) && this.section("Qué hace", wheel ? button("Ver la rueda", () => { s.setArea("rig"); s.select("wheel", wheel.id); }, { icon: "disc", class: "wide" }) : button("Ver el rotor", () => { s.setArea("rig"); s.select("rotor", rotor!.id); }, { icon: "rotate", class: "wide" }), button("Que sea parte de la carrocería", () => s.setRole([ref], ""), { class: "wide", key: "no-role" })),
			...(wheel || rotor ? [] : this.functions(ids)),
			button(hidden ? "Mostrar" : "Ocultar", () => s.hideNodes(ids, !hidden), { icon: hidden ? "eye" : "eye-off", class: "wide" })];
	}

	/** What the chosen pieces do, in one menu that only offers what this vehicle can do, and below only what that needs. */
	private functions(ids: string[]): Child[] {
		const s = this.studio, d = s.definition, groups = roleGroups(d, s.draft.logic), now = ids.every((id) => roleOf(d, id) === roleOf(d, ids[0])) ? roleOf(d, ids[0]) : "", link = linkOf(d, ids[0]), door = now.startsWith("door") ? d.doors?.find((x) => x.node === ids[0] || now === `door:${x.id}`) : undefined, beam = beamsOf(d, ids[0])[0];
		return [this.section("Qué hace", select({ label: "Qué hace", key: "piece-role", value: now, choices: [{ value: "", label: "Nada: es parte de la carrocería" }, ...groups.flatMap((g) => g.items.map((x) => ({ ...x, group: g.name })))], onPick: (v) => s.setRole(ids, v as PieceRole) }),
			now.startsWith("signal:") && this.hold("Mantené para encenderla", (on) => s.tryLamp(now.slice(7) as VehicleSignal, on)), beam && button("Ajustar cómo ilumina", () => { s.setArea("rig"); s.select("light", beam.id); }, { icon: "eye", class: "wide", key: "go-beam" }),
			door && button("Ver la bisagra", () => { s.setArea("rig"); s.select("door", door.id); }, { icon: "rotate", class: "wide", key: "go-door" })), ...(link ? this.linked(link, false) : []), ...(now ? [] : this.moving(ids))];
	}
	/** Pieces that move by themselves: one that turns, or several that follow each other. */
	private moving(ids: string[]): Child[] {
		const s = this.studio, d = s.definition, held = d.look.kind === "parts" ? d.look.parts.find((p) => p.id === ids[0])?.follows : undefined, joint = d.joints?.find((j) => j.id === held || j.node === ids[0]), segment = d.chain?.segments.some((x) => x.id === held || x.node === ids[0]);
		if (joint) return [button("Ver su articulación", () => { s.setArea("rig"); s.select("joint", joint.id); }, { icon: "rotate", class: "wide", key: "go-joint" })];
		if (segment) return [button("Ver los tramos", () => { s.setArea("rig"); s.select("chain", "chain"); }, { icon: "repeat", class: "wide", key: "go-chain" })];
		return [button("Articular", () => s.articulate(ids), { icon: "rotate", class: "wide", key: "articulate", title: "Una pata, un ala, una cola: gira aparte del cuerpo y se le pueden dar poses" }), ids.length > 2 && !d.chain && button("Hacer que se sigan", () => s.followInLine(ids), { icon: "repeat", class: "wide", key: "follow-line", title: "La primera guía y las demás pasan por donde ella pasó, como un gusano" })];
	}
	private hold(label: string, run: (on: boolean) => void) { const b = button(label, () => {}, { icon: "play", class: "wide", key: "hold" }), off = () => run(false); b.addEventListener("pointerdown", () => { run(true); window.addEventListener("pointerup", off, { once: true }); }); b.addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat) run(true); }); b.addEventListener("keyup", off); b.addEventListener("blur", off); return b; }
	/** A piece that follows a value: how far it goes, seen on the vehicle while it is changed. */
	private linked(link: VehicleLink, alone: boolean): Child[] {
		const s = this.studio, set = (change: (l: VehicleLink) => void, key = "") => s.draft.edit((x) => { const l = x.definition.links?.find((y) => y.id === link.id); if (l) change(l); }, key), glow = link.motion === "glow", slide = link.motion === "slide", span: [number, number] = glow ? [0, 4] : slide ? [-0.5, 0.5] : [-180, 180], show = (v: number) => glow ? `×${num(v, 1)}` : slide ? length(v) : `${Math.round(v)}°`, source = linkSources(s.definition, s.draft.logic).find((x) => x.id === link.source);
		const end = (label: string, key: "from" | "to") => slider({ label, min: span[0], max: span[1], step: glow ? 0.1 : slide ? 0.005 : 1, value: link[key], format: show, onInput: (v) => { set((l) => { l[key] = v; }, `link-${key}`); s.tryLink(link.source, key === "from" ? 0 : 1); }, onCommit: () => { s.draft.endGesture(); s.tryLink(link.source, null); } });
		return [this.section(alone ? link.name || SOURCE_NAMES[link.source] : "Cómo se mueve", source?.estimated && this.hint("Las revoluciones salen del sonido del motor: son una estimación."), end("En el mínimo", "from"), end("En el máximo", "to"),
				!glow && field("Alrededor de", segmented("Eje", link.axis, [{ id: "x", label: "Costado" }, { id: "y", label: "Arriba" }, { id: "z", label: "Frente" }], (axis) => set((l) => { l.axis = axis; }))),
				slider({ label: "Probar", min: 0, max: 1, step: 0.01, value: 0, format: percent, onInput: (v) => s.tryLink(link.source, v), onCommit: () => s.tryLink(link.source, null) }),
				el("div", { class: "vv-row" }, button("Invertir", () => set((l) => { [l.from, l.to] = [l.to, l.from]; }), { icon: "repeat", key: "link-flip" }), !alone && button("Punto de giro", () => { s.setArea("rig"); s.select("link", link.id); }, { icon: "crosshair", key: "link-pivot" }))),
			!alone && !glow && field("Al hacer clic desde la cabina", select({ label: "Al hacer clic desde la cabina", key: "link-use", value: link.use ?? "", choices: [{ value: "", label: "Nada" }, ...VEHICLE_USES.map((x) => ({ value: x as string, label: USE_NAMES[x] }))], onPick: (v) => set((l) => { if (v) l.use = v as VehicleUse; else delete l.use; }) })),
			fold("link-more", "Más", null, field("Movimiento", segmented("Movimiento", link.motion, [{ id: "turn", label: "Gira" }, { id: "slide", label: "Se desliza" }, { id: "glow", label: "Brilla" }], (motion) => set((l) => { l.motion = motion; [l.from, l.to] = motion === "turn" ? [120, -120] : motion === "slide" ? [0, 0.1] : [0, 2]; }))), field("Nombre", textField({ label: "Nombre del vínculo", key: "link-name", value: link.name ?? "", max: 40, onCommit: (v) => set((l) => { if (v.trim()) l.name = v.trim(); else delete l.name; }) })), this.vector("Punto de giro", link.pivot, (v) => set((l) => { l.pivot = v; }))),
			alone && button("Quitar vínculo", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}
	private light(light: VehicleLight): Child[] {
		const inside = light.signal === "cabin", s = this.studio, d = s.definition, twin = lightAcross(d, light), set = (change: (l: VehicleLight, other: boolean) => void, key = "") => s.draft.edit((x) => { for (const l of x.definition.lights ?? []) if (l.id === light.id || s.symmetry && l.id === twin?.id) change(l, l.id !== light.id); }, key);
		return [this.section(SIGNAL_NAMES[light.signal], twin && this.toggle("Cambiar también la de enfrente", s.symmetry, (on) => s.setSymmetry(on)), inside && field("Ambiente", el("div", { class: "vv-moods", attrs: { role: "group", "aria-label": "Ambiente" } }, ...CABIN_MOODS.map((m) => { const b = el("button", { title: m.name, key: `mood-${m.id}`, class: light.color === m.color ? "on" : "", attrs: { "aria-label": m.name, "aria-pressed": String(light.color === m.color) }, on: { click: () => s.lightCabin(m.id) } }); b.style.setProperty("--mood", m.color); return b; }))), this.color("Color", light.color, (c) => set((l) => { l.color = c; }, "light-color")), this.range("Fuerza", light.intensity, inside ? [0.5, 15] : [5, 200], inside ? 0.5 : 5, (v) => inside ? v < 2 ? "Suave" : v < 6 ? "Normal" : "Fuerte" : v < 40 ? "Suave" : v < 100 ? "Normal" : "Fuerte", (v) => set((l) => { l.intensity = v; }, "light-force")), this.range("Alcance", light.range, [2, 80], 1, (v) => `${v} m`, (v) => set((l) => { l.range = v; }, "light-range")), this.range("Abertura", light.angle, [5, 80], 1, (v) => `${v}°`, (v) => set((l) => { l.angle = v; }, "light-angle")), this.toggle("Encender para verla", s.lampPreview, (on) => s.previewLamp(light.signal, on))),
			fold("light-more", "Más", null, field("Se enciende con", select({ label: "Se enciende con", key: "light-signal", value: light.signal, choices: VEHICLE_SIGNALS.map((x) => ({ value: x, label: SIGNAL_NAMES[x] })), onPick: (v) => { set((l) => { l.signal = v as VehicleSignal; }); if (s.lampPreview) s.previewLamp(v as VehicleSignal, true); } })), this.vector("Posición", light.position, (v) => set((l, other) => { l.position = other ? [-v[0], v[1], v[2]] : v; })), this.range("Hacia el costado", light.yaw, [-180, 180], 1, (v) => `${v}°`, (v) => set((l, other) => { l.yaw = other ? -v : v; }, "light-yaw")), this.range("Hacia arriba o abajo", light.pitch, [-90, 90], 1, (v) => `${v}°`, (v) => set((l) => { l.pitch = v; }, "light-pitch"))),
			button("Quitar luz", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}

	// ---- rig ----
	private rig(): Child[] {
		if (this.studio.selection?.kind === "node") return this.piece(this.studio.selection.ids);
		const s = this.studio, d = s.definition, { controller, craft } = d, id = s.selection?.ids[0], wheel = s.selection?.kind === "wheel" ? d.wheels.find((w) => w.id === id) : undefined, rotor = s.selection?.kind === "rotor" ? d.rotors?.find((r) => r.id === id) : undefined;
		if (wheel) {
			const set = (change: (w: VehicleWheel) => void, key = "") => s.draft.editWheel(wheel.id, change, s.symmetry, key), pair = across(d.wheels, wheel), sprung = onSprings(controller) || controller === "plane", tracked = controller === "tracked";
			const axle = (key: "springHz" | "bump" | "droop" | "compression" | "rebound", value: number) => s.draft.tune((x) => { for (const w of x.definition.wheels) if (Math.abs(w.position[2] - wheel.position[2]) <= 0.25) w.suspension = { ...w.suspension, [key]: value }; }, `axle-${wheel.id}-${key}`);
			const control = (key: "springHz" | "bump" | "droop" | "compression" | "rebound", label: string, step: number) => this.range(label, wheel.suspension?.[key] ?? d.handling[key], handlingRange(key), step, key === "bump" || key === "droop" ? length : (v) => key === "springHz" ? (v < 1.8 ? "Blanda" : v < 3 ? "Media" : "Firme") : num(v, 2), (v) => axle(key, v));
			return [this.section(wheelName(wheel, d.wheels), pair && this.toggle("Cambiar también la de enfrente", s.symmetry, (on) => s.setSymmetry(on)), this.range("Radio", wheel.radius, [0.1, 1.2], 0.01, length, (v) => set((w) => { w.position[1] += v - w.radius; w.radius = v; }, "radius")), this.range("Ancho", wheel.width, [0.04, 0.9], 0.01, length, (v) => set((w) => { w.width = v; }, "width")),
					controller === "wheeled" && this.toggle("Recibe la fuerza del motor", wheel.drive, (on) => set((w) => { w.drive = on; })), !tracked && this.toggle("Gira con la dirección", wheel.steer, (on) => set((w) => { w.steer = on; })), controller === "wheeled" && this.toggle("La frena el freno de mano", wheel.handbrake, (on) => set((w) => { w.handbrake = on; }))),
				sprung && fold("axle-suspension", "Suspensión de este eje", null, control("springHz", "Dureza", 0.05), control("bump", "Recorrido hacia arriba", 0.01), control("droop", "Recorrido hacia abajo", 0.01), fold("axle-more", "Más", null, control("compression", "Compresión", 0.05), control("rebound", "Rebote", 0.05)), button("Igual que el resto", () => s.draft.edit((x) => { for (const w of x.definition.wheels) if (Math.abs(w.position[2] - wheel.position[2]) <= 0.25) delete w.suspension; }))),
				this.section("Cómo se ve", wheel.node && this.hint("Es una pieza del modelo y gira de verdad."), field("Rueda", select({ label: "Rueda", key: "wheel-style", value: wheel.node ? "node" : wheel.style, choices: [...(wheel.node ? [{ value: "node", label: "La del modelo" }] : []), { value: "road", label: "Calle" }, { value: "offroad", label: "Tacos" }, { value: "moto", label: "Moto" }, { value: "none", label: "Sin dibujar" }], onPick: (v) => set((w) => { if (v === "node") return; delete w.node; w.style = v as VehicleWheel["style"]; }) })),
					!wheel.node && wheel.style !== "none" && this.color("Llanta", wheel.color, (c) => set((w) => { w.color = c; }, "rim")), sprung && this.toggle("Mostrar brazo y amortiguador", !!wheel.arm, (on) => set((w) => { if (on) w.arm = true; else delete w.arm; }))),
				this.section("Arreglos rápidos", el("div", { class: "vv-fixes" }, d.look.kind === "glb" && button("Encajar en la malla", () => s.fixWheel(wheel.id, "fit"), { key: "fix-fit", title: "Toma centro, radio y ancho de la rueda del modelo que está más cerca" }), button("Apoyar en el suelo", () => s.fixWheel(wheel.id, "ground"), { key: "fix-ground", title: "La baja o sube hasta donde apoyan las demás" }), d.wheels.length > 1 && button("Copiar a las demás", () => s.fixWheel(wheel.id, "copy"), { key: "fix-copy", title: "Mismo radio, ancho y estilo en todas" }), !pair && Math.abs(wheel.position[0]) > 0.05 && button("Crear la de enfrente", () => s.fixWheel(wheel.id, "mirror"), { key: "fix-mirror" }), d.look.kind === "glb" && button("Reiniciar", () => s.fixWheel(wheel.id, "reset"), { key: "fix-reset", title: "Vuelve a lo que dice el modelo" }))),
				fold("exact", "Posición exacta", null, this.vector("Posición", wheel.position, (v) => set((w) => { w.position = v; }))), button("Quitar rueda", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (rotor) {
			const set = (change: (r: typeof rotor) => void, key = "") => s.draft.edit((x) => { const found = x.definition.rotors?.find((r) => r.id === rotor.id); if (found) change(found); }, key);
			return [this.section(rotor.axis === "y" ? "Rotor principal" : rotor.axis === "z" ? "Hélice" : "Rotor de cola", rotor.node && this.hint("Gira una parte del modelo."), this.toggle("Gira al revés", !!rotor.reverse, (on) => set((r) => { if (on) r.reverse = true; else delete r.reverse; })), this.range("Radio", rotor.radius, [0.1, 8], 0.05, length, (v) => set((r) => { r.radius = v; }, "rotor-radius")), this.range("Vueltas por segundo", rotor.speed, [1, 12], 0.5, (v) => num(v, 1), (v) => set((r) => { r.speed = v; }, "rotor-speed")),
					field("Gira alrededor de", segmented("Eje", rotor.axis, [{ id: "y", label: "Arriba" }, { id: "z", label: "Frente" }, { id: "x", label: "Costado" }], (axis) => set((r) => { r.axis = axis; }))), this.hint(rotor.axis === "x" ? "Es solo para la vista: el helicóptero no lo necesita para volar." : "De acá sale la fuerza que mueve al vehículo.")),
				fold("exact", "Posición exacta", null, this.vector("Posición", rotor.position, (v) => set((r) => { r.position = v; }))), button("Quitar rotor", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (s.selection?.kind === "door") {
			const door = d.doors?.find((x) => x.id === id); if (!door) return [];
			const set = (change: (r: typeof door) => void, key = "") => s.draft.edit((x) => { const found = x.definition.doors?.find((r) => r.id === door.id); if (found) change(found); }, key);
			return [this.section(door.name || "Puerta", this.hint("Poné la bisagra en el borde que no se mueve. Se abre sola cuando alguien sube o baja."), this.range("Cuánto se abre", Math.round(door.angle), [-170, 170], 1, (v) => `${Math.abs(v)}° ${v < 0 ? "a la izq." : "a la der."}`, (v) => set((r) => { r.angle = v; }, "door-angle")), field("Gira alrededor de", segmented("Eje", door.axis, [{ id: "y", label: "Arriba" }, { id: "z", label: "Frente" }, { id: "x", label: "Costado" }], (axis) => set((r) => { r.axis = axis; }))),
				field("Quién la usa", select({ label: "Quién la usa", key: "door-seat", value: door.seat ?? "", choices: [{ value: "", label: "Cualquiera" }, ...d.seats.map((x) => ({ value: x.id as string, label: SEAT_NAMES[x.id] }))], onPick: (v) => set((r) => { if (v) r.seat = v as VehicleSeatId; else delete r.seat; }) }))), fold("exact", "Posición exacta", null, this.vector("Bisagra", door.hinge, (v) => set((r) => { r.hinge = v; }))), button("Quitar puerta", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		if (s.selection?.kind === "light") { const light = d.lights?.find((x) => x.id === id); return light ? this.light(light) : []; }
		if (s.selection?.kind === "link") { const link = d.links?.find((x) => x.id === id); return link ? this.linked(link, true) : []; }
		if (s.selection?.kind === "joint") return this.expression.joint(id!);
		if (s.selection?.kind === "chain") return this.expression.chain();
		if (s.motion) return this.expression.motion(s.motion);
		if (s.selection?.kind === "propeller" && craft?.kind === "hull") return [this.section("Hélice", this.hint("Solo empuja mientras está dentro del agua. Más atrás, dobla mejor."), this.vector("Posición", craft.propeller, (v) => s.draft.edit((x) => { if (x.definition.craft?.kind === "hull") x.definition.craft.propeller = v; })))];
		if (s.selection?.kind === "chassis") return [this.section(craft?.kind === "hull" ? "Casco" : "Chasis", this.hint(craft?.kind === "hull" ? "La caja que choca y la que flota. La línea azul es hasta donde se hunde." : "La caja que choca con el mundo. Dejala por encima del suelo para que trabaje la suspensión."),
				craft?.kind === "hull" && this.range("Cuánto se hunde", craft.draft, craftRange("hull", "draft"), 0.01, length, (v) => s.draft.edit((x) => { if (x.definition.craft?.kind === "hull") x.definition.craft.draft = v; }, "draft")),
				button("Ajustar al vehículo", () => s.fitChassis(), { icon: "fit", class: "wide" })), fold("exact", "Medidas exactas", null, this.vector("Centro", d.chassis.center, (v) => s.draft.edit((x) => { x.definition.chassis.center = v; })), this.vector("Tamaño", d.chassis.size, (v) => s.draft.edit((x) => { x.definition.chassis.size = v; })))];
		if (s.selection?.kind === "com") return [this.section("Centro de masa", this.hint(controller === "wheeled" ? "Más abajo vuelca menos. Más adelante es más estable; más atrás, más juguetón." : "Más abajo se mantiene derecho con más facilidad."), this.vector("Posición", d.handling.centerOfMass, (v) => s.draft.tune((x) => { x.definition.handling.centerOfMass = v; }, "com")))];
		const drives = new Set(d.wheels.filter((w) => w.drive).map((w) => (w.steer ? "front" : "rear"))), layout = drives.size > 1 ? "all" : [...drives][0] ?? "rear", steps: Record<VehicleController, string[]> = {
			motorbike: ["Revisá que cada aro celeste rodee su rueda.", "Presioná Probar y subite."],
			wheeled: ["Revisá que cada aro celeste rodee su rueda.", "Ajustá la caja naranja a la carrocería, sin tocar el suelo.", "Bajá la bola amarilla si vuelca con facilidad."],
			helicopter: ["Poné el rotor rosa sobre el techo, más alto que las cabezas.", "Ajustá la caja naranja a la cabina.", "Bajá la bola amarilla: colgado del rotor se mantiene derecho."],
			boat: ["Ajustá la caja naranja al casco.", "La línea azul es el agua: elegí cuánto se hunde.", "Dejá la hélice atrás y por debajo del agua."],
			plane: ["Poné la hélice en la nariz, sin que toque el suelo.", "Tres ruedas: una adelante o atrás y dos a los lados.", "La bola amarilla va apenas delante de las ruedas del medio."],
			tracked: ["Poné los rodillos donde la oruga toca el suelo, al menos dos por lado.", "Ajustá la caja naranja a la carrocería, sin tocar el suelo.", "Bajá la bola amarilla si cabecea al frenar."],
			hover: ["Ajustá la caja naranja al cuerpo: flota por encima del suelo.", "Elegí a qué altura flota y si puede subir.", "Subí a alguien y revisá su postura en Asientos."],
			creature: ["Apoyá la caja naranja en el suelo, de la panza a los pies.", "Sentá al jinete sobre el lomo.", "Elegí qué animación usa quieto, andando y corriendo."],
		};
		return [this.checks(), this.pending(), button("Traer de otro vehículo", () => void s.transferFrom(), { icon: "copy", class: "wide", key: "transfer", title: "Manejo, ruedas, asientos, cámaras o ajustes de juego de una plantilla o de uno tuyo" }), controller === "wheeled" && this.section("Tracción", segmented("Tracción", layout, [{ id: "front", label: "Delantera" }, { id: "rear", label: "Trasera" }, { id: "all", label: "Integral" }], (value) => s.draft.edit((x) => { for (const w of x.definition.wheels) w.drive = value === "all" || w.steer === (value === "front"); }))),
			this.section("Cómo se arma", el("ol", { class: "vv-steps" }, ...steps[controller].map((step) => el("li", {}, step)))), d.wheels.some(isSupport) && this.hint("Los apoyos no se ven: están para que no se caiga. Podés moverlos.")];
	}
	/** What the import guessed, to be confirmed one by one; the rest of the rig stays as it is. */
	private pending(): Child {
		const s = this.studio; if (!s.pending.length) return null;
		return this.section("Por revisar", el("div", { class: "vv-todo" }, ...s.pending.map((note, i) => el("div", {}, el("span", {}, note.text), el("div", {}, note.fix === "turn" && button("Dar vuelta", () => s.turnAround(), { class: "small", icon: "repeat", key: `fix-${i}` }), note.go && button("Ver", () => s.goTo(note.go!), { class: "small", key: `todo-${i}` }), button("Está bien", () => s.settle(note), { icon: "check", class: "small ghost", key: `done-${i}` }))))));
	}
	/** What stops it and what would drive badly, each one with a way to get there. */
	private checks(): Child {
		const s = this.studio, all = s.issues, errors = all.filter((i) => i.level === "error"), warnings = all.filter((i) => i.level === "warning");
		if (!s.modelReady && s.definition.look.kind === "glb") return this.hint(s.loadError ?? "Cargando el modelo…");
		if (!all.length) return el("p", { class: "vv-ready" }, icon("check", 16), s.pending.length ? "Se puede probar; quedan cosas por revisar" : "Listo para probar");
		const list = (items: typeof all) => el("ul", {}, ...items.map(({ text, go }) => el("li", {}, text, go && button("Ver", () => s.goTo(go), { class: "link" }))));
		return el("div", { class: "vv-checks" }, errors.length > 0 && el("div", { class: "vv-note bad", attrs: { role: "alert" } }, el("b", {}, "Todavía no se puede conducir"), list(errors)), warnings.length > 0 && el("div", { class: "vv-note warn" }, el("b", {}, errors.length ? "Además, conviene revisar" : "Se puede conducir, pero conviene revisar"), list(warnings)));
	}

	// ---- driving ----
	/** What this account kept, for any vehicle that moves the same way. */
	private ownDriving(quick: boolean): Child {
		const s = this.studio, mine = s.ownDriving, chosen = mine.find((x) => x.on);
		if (quick && !mine.length) return null;
		return this.section(quick ? "" : "Tus perfiles", !!mine.length && el("div", { class: "vv-profiles" }, ...mine.map((x) => el("button", { key: `own-${x.id}`, class: x.on ? "on" : "", attrs: { "aria-pressed": String(x.on) }, on: { click: () => s.useDriving(x.id) } }, x.name))),
			!quick && chosen && el("div", { class: "vv-fixes" }, button("Cambiar nombre", () => void s.renameDriving(chosen.id), { key: "own-rename" }), button("Borrar", () => void s.dropDriving(chosen.id), { key: "own-drop", icon: "trash" })),
			!quick && !chosen && button("Guardar estos ajustes", () => void s.keepDriving(), { icon: "plus", class: "wide", key: "own-keep" }),
			!quick && (s.keptError ? button(`${s.keptError} Reintentar`, () => s.retryDriving(), { class: "wide", key: "own-retry" }) : !mine.length && this.hint("Guardá cómo se maneja este y usalo en tus otros vehículos. Solo los ves vos.")));
	}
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
		else if (d.tracks) {
			const track = (label: string, key: "turn" | "pivot", step: number) => this.range(label, d.tracks![key], TRACK_RANGE[key], step, turns, (v) => tune((x) => { x.definition.tracks![key] = v; }, key));
			main = [top, power, track("Giro en el lugar", "pivot", 5), track("Giro en marcha", "turn", 1)];
			more = [brake, handle("Agarre", "grip", [0.4, 2.2], 0.05, percent), handle("Respuesta", "steerResponse", [1, 14], 0.5, (v) => v < 4 ? "Lenta" : v < 8 ? "Normal" : "Rápida"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)];
		} else if (d.controller === "wheeled") {
			const soft = (h.springHz - 1) / 3, low = Math.min(...d.wheels.map((w) => w.position[1] - w.radius)), clearance = d.chassis.center[1] - d.chassis.size[1] / 2 - low;
			main = [top, this.range("Suspensión", Math.min(1, Math.max(0, soft)), [0, 1], 0.02, (v) => v < 0.25 ? "Muy suave" : v < 0.45 ? "Suave" : v < 0.65 ? "Firme" : "Muy firme", (v) => tune((x) => { const q = x.definition.handling; q.springHz = 1 + v * 3; q.compression = 0.35 + v * 0.3; q.rebound = 0.5 + v * 0.35; }, "soft")),
				d.wheels.length > 0 && this.range("Altura", clearance, [0.05, 0.9], 0.01, length, (v) => tune((x) => { const def = x.definition, now = def.chassis.center[1] - def.chassis.size[1] / 2 - Math.min(...def.wheels.map((w) => w.position[1] - w.radius)); for (const w of def.wheels) w.position[1] -= v - now; }, "height")), handle("Agarre", "grip", [0.4, 2.2], 0.05, percent)];
			more = [power, brake, handle("Estabilidad", "stability", [0, 1], 0.05, percent), handle("Respuesta del volante", "steerResponse", [1, 14], 0.5, (v) => v < 4 ? "Lenta" : v < 8 ? "Normal" : "Rápida"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)];
		} else { main = [top, power, drive("Giro", "turnSpeed", 95, [40, 180], 5, turns), drive("Inclinación en curva", "maxLean", 18, [0, 35], 1, (v) => `${v}°`)]; more = [brake, drive("Giro al derrapar", "driftTurnMultiplier", 1.8, [1, 4], 0.1, (v) => `×${num(v, 1)}`), drive("Salto", "jumpForce", 8, [0, 20], 0.5, (v) => v ? `${num(v, 1)} m/s` : "No salta"), drive("Marcha atrás", "reverseSpeed", 5, [0, 15], 0.5, kmh)]; }
		const rest = d.controller === "wheeled" ? ADVANCED : d.controller === "plane" || d.tracks ? ADVANCED.filter((x) => x.group === "Suspensión") : [];
		const profileButton = (p: typeof profiles[number]) => el("button", { key: `p-${p.id}`, class: d.profile === p.id ? "on" : "", title: p.hint, attrs: { "aria-pressed": String(d.profile === p.id) }, on: { click: () => s.draft.setProfile(p.id) } }, p.name);
		const named = profiles.filter((p) => /^(bike|car|hover)-/.test(p.id)), earlier = profiles.filter((p) => !named.includes(p));
		return [this.section(quick ? "" : "Perfil", el("div", { class: "vv-profiles" }, ...(profiles.length > 6 ? named : profiles).map(profileButton), (d.profile === "custom" || s.draft.hasCustomDrive) && el("button", { key: "p-custom", class: d.profile === "custom" ? "on" : "", attrs: { "aria-pressed": String(d.profile === "custom") }, on: { click: () => s.draft.setProfile("custom") } }, "Personalizado")), profiles.length > 6 && fold("earlier-profiles", "Otros perfiles", null, el("div", { class: "vv-profiles" }, ...earlier.map(profileButton))), this.hint(profile?.hint ?? "Tus propios valores. Se conservan si probás otro perfil.")), this.ownDriving(quick),
			this.section(quick ? "" : "Lo esencial", ...main),
			...(quick ? [] : this.gameplay()),
			!quick && fold("advanced", "Ajustes avanzados", null, ...more, d.controller !== "motorbike" && handle("Masa", "mass", handlingRange("mass"), 10, (v) => `${num(v, 0)} kg`), d.controller !== "motorbike" && this.toggle("La masa cambia el manejo", !!h.weight, (on) => tune((x) => { if (on) x.definition.handling.weight = true; else delete x.definition.handling.weight; }, ""), "Más pesado acelera, frena y dobla menos"), d.controller !== "motorbike" && this.hint("La masa cuenta en los choques. Cuánto acelera y cuánto se hunde se ajusta aparte."), drive("Combustible", "maxConsumableUse", 60, [5, 600], 5, (v) => `${v} s`),
				...[...new Set(rest.map((x) => x.group))].flatMap((group) => [el("h3", {}, group), ...rest.filter((x) => x.group === group).map((x) => handle(x.name, x.key, handlingRange(x.key), x.step, x.unit === " m" ? length : (v) => `${num(v)}${x.unit}`))]))];
	}

	/** What the vehicle can do in a game. Everything is off until somebody turns it on. */
	/** Where in the revs it pushes, with its red zone: the character of an engine at a glance. */
	private curve(box: VehicleGearbox): Child {
		const art = document.createElementNS("http://www.w3.org/2000/svg", "svg"), { red } = ENGINES[box.engine], x = (r: number) => 4 + r * 272, y = (t: number) => 62 - (t - 0.4) / 0.6 * 52;
		art.setAttribute("viewBox", "0 0 280 78"); art.setAttribute("role", "img"); art.setAttribute("aria-label", "Fuerza según las revoluciones"); art.setAttribute("style", "display:block;width:100%;margin:4px 0");
		const line = Array.from({ length: 41 }, (_, i) => `${i ? "L" : "M"}${x(0.1 + i * 0.0225).toFixed(1)} ${y(torque(box.engine, 0.1 + i * 0.0225)).toFixed(1)}`).join("");
		art.innerHTML = `<rect x="${x(red)}" y="6" width="${x(1) - x(red)}" height="56" fill="#ff5a4d" opacity=".22"/><path d="M4 62H276" stroke="rgba(255,255,255,.25)"/><path d="${line}" fill="none" stroke="#00d4ff" stroke-width="2.5" stroke-linecap="round"/><text x="4" y="75" font-size="11" fill="#9fb0c4">0</text><text x="276" y="75" font-size="11" text-anchor="end" fill="#9fb0c4">${num(box.redline, 0)} RPM</text>`;
		return art as unknown as HTMLElement;
	}
	private gameplay(): Child[] {
		const s = this.studio, d = s.definition, logic = s.draft.logic, turbo = normalizeTurbo(logic.turbo), impact = normalizeImpact(logic.impact), strong = !!logic.durabilityEnabled, craft = !!d.craft;
		const set = (change: (l: Record<string, any>) => void, key = "") => s.draft.edit((x) => change(x.logic), key), n = (label: string, key: string, fallback: number, range: [number, number], step: number, format: (v: number) => string) => this.range(label, Number(logic[key] ?? fallback), range, step, format, (v) => set((l) => { l[key] = v; }, key));
		const boost = (label: string, key: keyof typeof TURBO_RANGE, step: number, format: (v: number) => string) => this.range(label, turbo![key], TURBO_RANGE[key] as any, step, format, (v) => set((l) => { l.turbo = { ...normalizeTurbo(l.turbo)!, [key]: v }; }, `turbo-${key}`));
		const patch = (change: Partial<VehicleTurbo>) => set((l) => { l.turbo = { ...normalizeTurbo(l.turbo)!, ...change }; });
		const box = normalizeGearbox(logic.gearbox), gears = (change: Partial<VehicleGearbox>, key = "") => set((l) => { l.gearbox = { ...normalizeGearbox(l.gearbox)!, ...change }; }, key);
		const gear = (label: string, key: keyof typeof GEARBOX_RANGE, step: number, format: (v: number) => string) => this.range(label, box![key], GEARBOX_RANGE[key] as any, step, format, (v) => gears({ [key]: v }, `gears-${key}`));
		const hit = (label: string, key: keyof typeof IMPACT_RANGE, step: number, format: (v: number) => string) => this.range(label, impact![key], IMPACT_RANGE[key] as any, step, format, (v) => set((l) => { l.impact = { ...normalizeImpact(l.impact)!, profile: "custom", [key]: v } satisfies VehicleImpact; }, `impact-${key}`));
		const secs = (v: number) => `${num(v, 1)} s`, share = (v: number) => (v ? `${num(v, 1)} %` : "Nada"), level: ImpactProfile | "none" = strong && impact ? impact.profile : "none", others = strong && !impact;
		const choose = (id: ImpactProfile | "none") => set((l) => { if (id === "none") { l.durabilityEnabled = false; delete l.impact; return; } l.durabilityEnabled = true; l.maxDurability ??= 100; l.impact = id === "custom" ? { ...(normalizeImpact(l.impact) ?? { ...IMPACT_PROFILES.arcade }), profile: "custom", name: undefined, hint: undefined } : { profile: id }; });
		const mode = this.custom ? "custom" as const : useMode(d), keys = { engine: keyName(OPERATION_KEYS.engine), parking: keyName(OPERATION_KEYS.parking), door: keyName(OPERATION_KEYS.door) }, use = (change: (o: any) => void) => s.draft.edit((x) => { const o: any = { ...x.definition.operation }; change(o); if (Object.keys(o).length) x.definition.operation = o; else delete x.definition.operation; }), flag = (label: string, key: "engine" | "parkingBrake" | "doors" | "exitStopped", hint: string) => this.toggle(label, !!d.operation?.[key], (on) => use((o) => { if (on) o[key] = key === "engine" || key === "doors" ? "manual" : true; else delete o[key]; }), hint);
		return [fold("game-cycle", "Cómo se usa", null, el("div", { class: "vv-profiles", attrs: { role: "group", "aria-label": "Cómo se usa" } }, ...([["simple", "Simple", "Subir y manejar"], ["full", "Completo", "Abrir, encender, manejar, estacionar y apagar"], ["custom", "A medida", "Elegí qué pasos tiene"]] as const).map(([id, label, hint]) => el("button", { key: `use-${id}`, title: hint, class: mode === id ? "on" : "", attrs: { "aria-pressed": String(mode === id) }, on: { click: () => { this.custom = id === "custom"; if (id === "simple") use((o) => { for (const key in o) delete o[key]; }); else if (id === "full") use((o) => Object.assign(o, FULL_USE)); s.refresh(); } } }, label))), this.hint(useSteps(d, keys)),
				mode === "custom" && flag("Encender el motor a mano", "engine", `Con ${keys.engine}`), mode === "custom" && d.controller !== "helicopter" && d.controller !== "boat" && flag("Freno de estacionamiento", "parkingBrake", `Con ${keys.parking}`), mode === "custom" && !!d.doors?.length && flag("Abrir la puerta antes de subir", "doors", `Con ${keys.door}`), mode === "custom" && flag("Detenerse para bajar", "exitStopped", "En marcha no se puede salir")),
			GEARED.includes(d.controller) && fold("game-gears", "Marchas y RPM", null, this.toggle("Tiene marchas", !!box, (on) => set((l) => { if (on) l.gearbox = usualGearbox(d.controller, d.feel.sound); else delete l.gearbox; }), "Cada marcha empuja distinto, y el motor sube y cae de vueltas"),
				box && field("Tipo de motor", el("div", { class: "vv-profiles", attrs: { role: "group", "aria-label": "Tipo de motor" } }, ...(Object.keys(ENGINES) as EngineId[]).map((id) => el("button", { key: `engine-${id}`, title: ENGINES[id].hint, class: box.engine === id ? "on" : "", attrs: { "aria-pressed": String(box.engine === id) }, on: { click: () => gears({ engine: id, redline: ENGINES[id].redline }) } }, ENGINES[id].name)))),
				box && this.curve(box), box && this.hint(ENGINES[box.engine].hint), box && ["motorbike", "buggy", "car", "heavy"].includes(d.feel.sound) && button("Escuchar", () => s.hearEngine(box), { key: "hear-engine", class: "wide" }),
				box && field("Cambia", segmented("Cambia", box.mode, [{ id: "auto", label: "Sola" }, { id: "manual", label: "A mano" }], (mode) => gears({ mode }))), box?.mode === "manual" && this.hint(`${keyName(GEAR_KEYS.up)} sube y ${keyName(GEAR_KEYS.down)} baja una marcha. Con mando, los botones de arriba.`), box?.mode === "manual" && this.toggle("Cambio perfecto", box.perfect, (perfect) => gears({ perfect }), "Cambiar cuando el tablero se pone verde da un empujón"),
				box && gear("Cantidad de marchas", "gears", 1, (v) => num(v, 0)), box && gear("Fuerza de las primeras", "punch", 0.05, (v) => v < 0.05 ? "Todas iguales" : percent(v)), box && gear("Freno motor", "brake", 0.05, (v) => v < 0.05 ? "Rueda libre" : percent(v)), box && this.toggle("Petardea al soltar", box.pops, (pops) => gears({ pops })),
				box && el("details", { class: "vv-sub" }, el("summary", {}, "Más opciones"), gear("Lo que tarda en cambiar", "shift", 0.01, (v) => `${num(v, 2)} s`), gear("Revoluciones máximas", "redline", 100, (v) => `${num(v, 0)} RPM`))),
			fold("game-turbo", "Turbo", null, this.toggle("Tiene turbo", !!turbo, (on) => set((l) => { if (on) l.turbo = normalizeTurbo({}); else delete l.turbo; }), craft ? "Suma empuje real con la tecla del turbo" : "Empuje real mientras tocás la tecla del turbo"),
				turbo && field("Cómo se recarga", select({ label: "Cómo se recarga", key: "turbo-mode", value: turbo.mode, choices: (Object.keys(TURBO_MODES) as TurboMode[]).map((id) => ({ value: id, label: TURBO_MODES[id].name })), onPick: (v) => patch({ mode: v as TurboMode }) })), turbo && this.hint(`${TURBO_MODES[turbo.mode].hint}. Se usa con ${keyName(vehicleComfort().turboKey)}.`),
				turbo && boost("Empuje", "power", 0.5, (v) => `${num(v, 1)} m/s²`), turbo && boost("Velocidad extra", "speed", 0.5, (v) => v ? `+${kmh(v)}` : "Nada"), turbo && turbo.mode !== "fuel" && boost("Duración", "duration", 0.5, secs), turbo?.mode === "recharge" && boost("Tiempo de recarga", "recharge", 0.5, secs), turbo?.mode === "fuel" && boost("Combustible que gasta", "burn", 0.5, (v) => `${num(v, 1)} s por segundo`),
				turbo && el("details", { class: "vv-sub" }, el("summary", {}, "Más opciones"), turbo.mode !== "fuel" && field("Al tocar la tecla", segmented("Al tocar la tecla", turbo.activation, [{ id: "hold", label: "Mientras la mantengo" }, { id: "press", label: "Se gasta entero" }], (activation) => patch({ activation }))), turbo.mode === "recharge" && boost("Espera antes de recargar", "delay", 0.5, secs), boost("Velocidad mínima para usarlo", "minSpeed", 0.5, (v) => v ? kmh(v) : "Ninguna"), !craft && this.toggle("Funciona en el aire", turbo.air, (air) => patch({ air })))),
			fold("game-damage", "Golpes y resistencia", null, el("div", { class: "vv-profiles", attrs: { role: "group", "aria-label": "Daño por choques" } }, ...([["none", "Invulnerable", "Los choques no lo dañan"], ["arcade", IMPACT_PROFILES.arcade.name, IMPACT_PROFILES.arcade.hint], ["moderate", IMPACT_PROFILES.moderate.name, IMPACT_PROFILES.moderate.hint], ["custom", "Personalizado", "Elegí cada valor"]] as [ImpactProfile | "none", string, string][]).map(([id, label, hint]) => el("button", { key: `impact-${id}`, title: hint, class: !others && level === id ? "on" : "", attrs: { "aria-pressed": String(!others && level === id) }, on: { click: () => choose(id) } }, label))),
				others && this.hint("Hoy solo se daña por caídas y golpes de otros. Elegí un perfil para que también cuenten los choques."),
				strong && n("Resistencia", "maxDurability", 100, [10, 1000], 10, (v) => num(v, 0)), strong && level === "custom" && el("div", { class: "vv-section" }, hit("Aguanta sin daño hasta", "threshold", 0.5, kmh), hit("Daño por cada m/s de más", "damage", 0.5, share), hit("Máximo por golpe", "limit", 1, share), hit("Espera entre golpes", "cooldown", 0.1, secs), hit("Daño que llega a las personas", "riders", 5, share), hit("Se repara solo por segundo", "repair", 0.5, share)),
				strong && this.toggle("Explota al romperse", !!logic.explosionDamageEnabled, (on) => set((l) => { l.explosionDamageEnabled = on; })), strong && logic.explosionDamageEnabled && n("Daño de la explosión", "explosionDamage", 50, [0, 500], 5, (v) => num(v, 0)), strong && logic.explosionDamageEnabled && n("Alcance de la explosión", "explosionRadius", 5, [1, 30], 0.5, length)),
			fold("game-use", "Energía y uso", null, n("Combustible", "maxConsumableUse", 60, [5, 600], 5, (v) => `${num(v, 0)} s de motor`), n("Consumo", "fuelConsumption", 1, [0, 5], 0.1, (v) => v ? `×${num(v, 1)}` : "No gasta"), n("Mantener F para subir", "holdTime", 0, [0, 3], 0.1, (v) => v ? secs(v) : "Al instante"),
				this.toggle("Caerse al saltar en marcha", !!logic.dismountPenaltyEnabled, (on) => set((l) => { l.dismountPenaltyEnabled = on; }), "Bajar rápido tira a la persona al suelo")),
			this.events()];
	}

	/** Signals for the logic of the map, only for what this vehicle can do. */
	private events(): Child {
		const s = this.studio, d = s.definition, game = (s as any).game, list = "vv-signals";
		const known = new Set([...(game?.sceneManager?.scene ? mapSignals(game) : []), ...Object.values(d.events ?? {})]);
		return fold("game-events", "Avisar al juego", null, this.hint("Escribí una señal y la lógica del mapa la recibe en ese momento."), el("datalist", { attrs: { id: list } }, ...[...known].map((name) => el("option", { attrs: { value: name } }))),
			...possibleEvents(d, s.draft.logic).map((event) => {
				const input = textField({ label: EVENT_NAMES[event], key: `event-${event}`, value: d.events?.[event] ?? "", max: 60, placeholder: "Sin señal", onCommit: (v) => s.draft.edit((x) => { const events: any = { ...x.definition.events }; if (v.trim()) events[event] = v.trim(); else delete events[event]; if (Object.keys(events).length) x.definition.events = events; else delete x.definition.events; }) });
				input.setAttribute("list", list);
				return field(EVENT_NAMES[event], input);
			}));
	}

	// ---- seats ----
	private seats(): Child[] {
		const s = this.studio, d = s.definition, seat = s.selection?.kind === "seat" ? d.seats.find((x) => x.id === s.selection!.ids[0]) : undefined;
		if (!seat) return [this.section("Quién va adentro", this.hint("Elegí un asiento y movelo con las flechas. La figura tiene el tamaño de un personaje de VIPER: verde conduce, azul acompaña."))];
		return this.expression.seat(seat);
	}

	// ---- cameras and effects ----
	private cameras(): Child[] {
		const s = this.studio, d = s.definition, camera = s.selection?.kind === "camera" ? d.cameras.find((c) => c.id === s.selection!.ids[0]) : undefined;
		if (camera) {
			const edit = (change: (c: VehicleCamera) => void, key = "") => s.draft.edit((x) => { const found = x.definition.cameras.find((c) => c.id === camera.id); if (found) change(found); }, key), chase = camera.kind === "chase";
			return [this.section(camera.name, button(s.through === camera.id ? "Dejar de mirar" : "Mirar desde esta cámara", () => s.lookThrough(s.through === camera.id ? null : camera.id), { icon: "eye", class: "wide primary", key: "look" }), segmented("Tipo de cámara", camera.kind, [{ id: "chase", label: "Sigue por detrás" }, { id: "mount", label: "Fija al vehículo" }], (kind) => edit((c) => { c.kind = kind; c.position = kind === "chase" ? [0, 1.1, Math.max(3, d.size[2] * 1.9)] : [0, d.size[1] * 0.25, -d.size[2] * 0.2]; c.pitch = kind === "chase" ? -9 : -3; })),
					chase && this.range("Distancia", Math.abs(camera.position[2]), [1.5, 20], 0.1, length, (v) => edit((c) => { c.position[2] = v; }, "distance")), chase && this.range("Altura", camera.position[1], [0.5, 6], 0.05, length, (v) => edit((c) => { c.position[1] = v; }, "camera-height")),
					this.range("Inclinación", camera.pitch, [-60, 40], 1, (v) => `${v}°`, (v) => edit((c) => { c.pitch = v; }, "pitch")), !chase && this.range("Giro", camera.yaw, [-180, 180], 1, (v) => `${v}°`, (v) => edit((c) => { c.yaw = v; }, "yaw")), this.range("Campo de visión", camera.fov, [35, 105], 1, (v) => `${v}°`, (v) => edit((c) => { c.fov = v; }, "fov"))),
				fold("camera-more", "Nombre, quién la usa y posición", null, field("Nombre", textField({ label: "Nombre de la cámara", key: "camera-name", value: camera.name, max: 40, onCommit: (v) => edit((c) => { c.name = v; }) })), field("Quién la usa", select({ label: "Quién la usa", key: "camera-seat", value: camera.seat ?? "", choices: [{ value: "", label: "Todos" }, ...VEHICLE_SEATS.map((id) => ({ value: id, label: SEAT_NAMES[id] }))], onPick: (v) => edit((c) => { if (v) c.seat = v as VehicleSeatId; else delete c.seat; }) })), !chase && this.vector("Posición", camera.position, (v) => edit((c) => { c.position = v; }))),
				button("Quitar cámara", () => s.remove(), { icon: "trash", class: "danger wide" })];
		}
		const feel = (change: (f: typeof d.feel) => void, key = "") => s.draft.edit((x) => change(x.definition.feel), key);
		return [this.section("Tablero en pantalla", hudGallery(d.hud?.pieces.length ? null : d.hud?.preset ?? "clasico", (preset) => s.draft.edit((x) => { if (preset === "clasico" && !x.definition.hud?.interior && !x.definition.hud?.passenger) delete x.definition.hud; else x.definition.hud = { ...(x.definition.hud ?? {}), preset, pieces: [] }; }), hudFits(d)),
			!!d.hud?.pieces.length && this.hint("Tiene piezas a tu gusto. Elegir un estilo las reemplaza; Ctrl+Z las trae de vuelta."), button("Diseñar", () => HUDConfigPanel.openForVehicle({ layout: d.hud ?? { preset: "clasico", pieces: [] }, vehicle: { definition: d, logic: s.draft.logic }, onView: (tab: HudTab | null, share: number) => s.frameHud(tab, share), onSave: (hud: NonNullable<typeof d.hud>) => s.draft.edit(x => { x.definition.hud = hud; }) }), { class: "wide" })),
			this.section("Sensación de velocidad", this.range("Movimiento de cámara", d.feel.camera, [0, 1], 0.05, percent, (v) => feel((f) => { f.camera = v; }, "feel-camera")), this.range("Golpes y aterrizajes", d.feel.impacts, [0, 1], 0.05, percent, (v) => feel((f) => { f.impacts = v; }, "feel-impacts")), this.toggle(d.controller === "boat" ? "Estela y espuma" : "Polvo y humo", d.feel.dust, (on) => feel((f) => { f.dust = on; })), this.hint("Cambia lo que se percibe, no la velocidad real.")),
			this.section("Sonido", field("Motor", select({ label: "Motor", key: "sound", value: d.feel.sound, choices: (Object.entries(SOUNDS) as [VehicleSound, string][]).map(([value, label]) => ({ value, label })), onPick: (v) => feel((f) => { f.sound = v as VehicleSound; }) })), d.feel.sound !== "none" && this.range("Tono", d.feel.soundPitch, [0.5, 2], 0.05, (v) => v < 0.85 ? "Grave" : v > 1.2 ? "Agudo" : "Normal", (v) => feel((f) => { f.soundPitch = v; }, "pitch")), this.toggle("Tiene bocina", d.feel.horn !== "none", (on) => feel((f) => { if (on) delete f.horn; else f.horn = "none"; }), `Suena con ${keyName(vehicleComfort().hornKey)}`)),
			this.comfort()];
	}
	/** For the person, not for the vehicle. */
	comfort(): Child {
		const c = vehicleComfort(), mine = (patch: Parameters<typeof setVehicleComfort>[0]) => { setVehicleComfort(patch); if (!this.held()) this.studio.refresh(); };
		return fold("comfort", "Tus preferencias", "user", this.hint("Valen para vos en todos los vehículos y mandan sobre lo que eligió su creador."), this.range("Sacudidas", c.shake, [0, 1], 0.1, percent, (v) => mine({ shake: v })), this.range("Zoom por velocidad", c.fov, [0, 1], 0.1, percent, (v) => mine({ fov: v })), this.range("Volumen de vehículos", c.sound, [0, 1], 0.05, percent, (v) => mine({ sound: v })), this.toggle("Líneas de velocidad", c.lines, (on) => mine({ lines: on })),
			this.range("Sensibilidad de dirección", c.steering, [0.5, 1.5], 0.1, percent, (v) => mine({ steering: v })), this.toggle("Invertir el cabeceo al volar", c.invertPitch, (on) => mine({ invertPitch: on })), field("Turbo", segmented("Turbo", c.turboMode, [{ id: "hold", label: "Mantener" }, { id: "toggle", label: "Alternar" }], (turboMode) => mine({ turboMode }))),
			...([["turboKey", "Tecla del turbo"], ["lightsKey", "Tecla de las luces"], ["hornKey", "Tecla de la bocina"]] as const).map(([key, label]) => field(label, select({ label, key, value: c[key], choices: [...new Set([c[key], ...VEHICLE_KEYS[key]])].map((code) => ({ value: code, label: keyName(code) })), onPick: (v) => mine({ [key]: v }) }))),
			field("Instrumentos en los mapas", segmented("Instrumentos en los mapas", c.hud, [{ id: "compact", label: "Compactos" }, { id: "classic", label: "Clásicos" }], (hud) => mine({ hud }))), this.toggle("Ver el tablero propio de cada vehículo", c.design, (design) => mine({ design })));
	}
}
