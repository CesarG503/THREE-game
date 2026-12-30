import { PART_SHAPES, VEHICLE_FAMILIES, VEHICLE_LIMITS, VEHICLE_SEATS, type PartShape, type Vec3, type VehicleLook, type VehicleCamera, type VehicleWheel } from "../../../../server/shared/vehicleContract";
import { pathOf, pieceTree, type PieceNode } from "../../../../server/shared/vehicleGroups";
import type { ModelTreeNode } from "../../vehicles/VehicleModel";
import { button, el, icon } from "../actors/actorUi";
import { SEAT_NAMES } from "./vehicleChecks";
import { fold, num, type Child } from "./vehicleUi";
import { isSupport } from "./vehicleDraft";
import { jointName, POSE_NAMES, STATE_NAMES } from "./vehicleExpression";
import type { ExpressionPanels } from "./expressionPanels";
import { AID_COLORS } from "./VehicleStage";
import type { VehicleStudio } from "./VehicleStudio";
import { SIGNAL_NAMES, SOURCE_NAMES } from "./pieceRoles";

export const SHAPES: Record<PartShape, [string, string]> = {
	box: ["Bloque", '<rect x="5" y="8" width="14" height="10" rx="1"/>'], cylinder: ["Cilindro", '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6"/>'], wedge: ["Cuña", '<path d="M4 18h16V7z"/>'], sphere: ["Esfera", '<circle cx="12" cy="12" r="7.5"/><ellipse cx="12" cy="12" rx="7.5" ry="2.6"/>'],
	tube: ["Tubo", '<path d="M4 15 17 6l3 3L7 18z"/>'], panel: ["Panel", '<path d="m3 14 8-6 10 4-8 6z"/>'], profile: ["Perfil", '<path d="M4 18V11l5-1 3-4h5l3 5v7z"/>'], lathe: ["Torno", '<path d="M9 4h6l-1 5 4 5-2 6H8l-2-6 4-5z"/>'],
};
const STEP = 120;
/** Names that programs write on their own say nothing to whoever builds. */
const EMPTY_NAME = /^(?:(?:object|mesh|node|material|primitive|group|geometry|cube|cylinder|polysurface)[\s_.-]*\d*|gltf.*|sketchfab.*|root.*|scene.*|\d+|)$/i;

interface Branch { node: ModelTreeNode; label: string; children: Branch[]; triangles: number }
/** The pieces of the file as somebody would list them: no wrappers, and a readable name for each. */
export function branches(tree: readonly ModelTreeNode[]): Branch[] {
	const children = new Map<string | undefined, ModelTreeNode[]>(); for (const n of tree) { const list = children.get(n.parent); if (list) list.push(n); else children.set(n.parent, [n]); }
	let count = 0;
	const visit = (node: ModelTreeNode): Branch[] => {
		const below = (children.get(node.ref) ?? []).flatMap(visit);
		// An empty group around one thing, or around nothing, only adds a step.
		if (!node.isMesh && below.length < 2) return below;
		return [{ node, children: below, triangles: node.triangles + below.reduce((sum, b) => sum + b.triangles, 0), label: "" }];
	};
	const top = (children.get(undefined) ?? []).flatMap(visit), roots = top.length === 1 && !top[0].node.isMesh ? top[0].children : top;
	const name = (list: Branch[]) => { for (const b of list) { const raw = b.node.name.replace(/[_.]+/g, " ").trim(); b.label = EMPTY_NAME.test(b.node.name) ? `${b.children.length ? "Grupo" : "Pieza"} ${++count}` : raw; name(b.children); } };
	name(roots); return roots;
}

/** Left side: what the vehicle is made of. Lists are only built again when something in them changed, never for a movement of the handles. */
export class VehicleOutline {
	private search = "";
	private limit = STEP;
	private open = new Set<string>();
	/** Where a stretch chosen with Shift starts. */
	private anchor = "";
	/** Groups opened because a piece of them was chosen on the vehicle. */
	private shown = "";
	private dragging: string[] | null = null;
	/** What is dragged is one piece, even if it is the only one of its group. */
	private alone = false;
	private built = new WeakMap<object, Branch[]>();
	private kept: { key: string; nodes: HTMLElement } | null = null;
	private ids = new WeakMap<object, number>();
	private nextId = 0;
	constructor(private studio: VehicleStudio, private expression: ExpressionPanels) {}

	private identity(thing: object) { let id = this.ids.get(thing); if (!id) this.ids.set(thing, id = ++this.nextId); return id; }
	private list(key: string, make: () => HTMLElement) { if (this.kept?.key !== key) this.kept = { key, nodes: make() }; return this.kept.nodes; }
	private item(kind: Parameters<VehicleStudio["select"]>[0], id: string, name: string, detail: string, mark: Node, extra?: Child, hover = false) {
		const s = this.studio, on = s.selection?.kind === kind && s.selection.ids.includes(id);
		const row = el("div", { class: `vv-item ${on ? "on" : ""}` }, el("button", { key: `${kind}:${id}`, attrs: { "aria-pressed": String(on) }, on: { click: (e: MouseEvent) => s.select(kind, id, e.shiftKey || e.ctrlKey), dblclick: () => s.frameSelection() } }, mark, el("span", {}, name), detail && el("small", {}, detail)), extra);
		if (hover) { row.addEventListener("pointerenter", () => s.hint(kind as "part" | "node", id)); row.addEventListener("pointerleave", () => s.hint(null)); }
		return row;
	}
	private dot(color: string) { const i = el("i", { class: "vv-dot" }); i.style.background = color; return i; }
	private title(text: string, extra?: Child) { return el("div", { class: "vv-title" }, el("h2", {}, text), extra); }
	private found(name: string) { return !this.search || name.toLowerCase().includes(this.search.toLowerCase()); }
	private finder() { const input = el("input", { key: "search", class: "va-input", attrs: { type: "search", placeholder: "Buscar…", "aria-label": "Buscar parte" } }); input.value = this.search; input.addEventListener("input", () => { this.search = input.value; this.limit = STEP; this.studio.refresh(); }); return input; }

	build(): Child[] {
		const { area } = this.studio;
		return area === "design" ? this.design() : area === "seats" ? this.seats() : area === "cameras" ? this.cameras() : this.rig();
	}
	private design(): Child[] {
		const s = this.studio, d = s.definition, look = d.look, chosen = s.selection?.ids.join() ?? "";
		if (look.kind === "parts") return [
			this.title("Piezas", el("small", {}, `${look.parts.length} de ${VEHICLE_LIMITS.parts}`)),
			fold("add-part", "Añadir pieza", "plus", el("div", { class: "vv-shapes" }, ...PART_SHAPES.map((shape) => { const b = el("button", { title: SHAPES[shape][0], key: `add-${shape}`, disabled: look.parts.length >= VEHICLE_LIMITS.parts, on: { click: () => { const id = s.draft.addPart(shape, [0, d.size[1] / 2 + 0.2, 0]); if (id) s.select("part", id); } } }); b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">${SHAPES[shape][1]}</svg><span>${SHAPES[shape][0]}</span>`; return b; }))),
			look.parts.length > 8 && this.finder(),
			look.parts.length > 1 && el("div", { class: "vv-row" }, button("Agrupar", () => s.groupSelection(), { icon: "group", class: "small", key: "list-group", title: "Junta lo que elegiste. Ctrl+G", disabled: s.selection?.kind !== "part" || !!s.chosenGroup }), button("Desagrupar", () => s.ungroupSelection(), { icon: "ungroup", class: "small", key: "list-ungroup", title: "Separa el grupo elegido. Ctrl+Shift+G", disabled: !s.chosenGroup })),
			this.reveal(look, chosen), this.list(JSON.stringify(["parts", chosen, this.search, [...this.open], look.groups, look.parts.map((p) => [p.id, p.name, p.shape, p.color, p.mirror, p.group])]), () => {
				const names = new Map<string, number>(), seen = new Map<string, number>(); for (const p of look.parts) { const n = p.name || SHAPES[p.shape][0]; names.set(n, (names.get(n) ?? 0) + 1); }
				const called = new Map(look.parts.map((p) => { const n = p.name || SHAPES[p.shape][0], at = (seen.get(n) ?? 0) + 1; seen.set(n, at); return [p.id, names.get(n)! > 1 ? `${n} ${at}` : n]; }));
				return this.pieces(pieceTree(look), called);
			})];
		if (look.kind === "glb") {
			const tree = s.modelTree; let roots = tree.length ? this.built.get(tree) : []; if (!roots) this.built.set(tree, roots = branches(tree));
			const wheels = new Set(d.wheels.map((w) => w.node)), rotors = new Set(d.rotors?.map((r) => r.node));
			return [this.title("Partes del modelo", tree.length > 0 && el("small", {}, `${num(tree.reduce((a, n) => a + n.triangles, 0))} triángulos`)), s.loadError ? el("p", { class: "vv-note warn" }, s.loadError) : !s.modelReady && el("p", { class: "vv-hint" }, "Cargando el modelo…"), tree.length > 8 && this.finder(),
				this.list(JSON.stringify(["tree", this.identity(tree), chosen, this.search, this.limit, [...this.open], look.hidden, look.names, [...wheels], [...rotors]]), () => {
					const rows: HTMLElement[] = []; let more = 0;
					const add = (b: Branch, depth: number) => {
						const { ref, name } = b.node, label = look.names?.[ref] ?? b.label, folder = b.children.length > 0, hits = this.found(label) || this.found(name), open = !!this.search || this.open.has(ref) || (depth === 0 && roots!.length < 4);
						if (hits) { if (rows.length >= this.limit) more++; else {
							const off = look.hidden.includes(ref), role = wheels.has(ref) ? "rueda" : rotors.has(ref) ? "rotor" : "";
							const fold = folder && !this.search ? button(open ? `Plegar ${label}` : `Desplegar ${label}`, () => { if (this.open.has(ref)) this.open.delete(ref); else this.open.add(ref); s.refresh(); }, { icon: open ? "chevron-down" : "chevron-right", iconOnly: true, class: "ghost small", key: `fold-${ref}` }) : null;
							const row = this.item("node", ref, label, role || (folder ? String(b.children.length) : ""), icon(folder ? "folder" : "box", 14), el("span", { class: "vv-ends" }, fold, button(off ? `Mostrar ${label}` : `Ocultar ${label}`, () => s.hideNodes([ref], !off), { icon: off ? "eye-off" : "eye", iconOnly: true, class: "ghost small" })), true);
							row.title = name && name !== label ? `En el archivo: ${name}` : ""; row.classList.toggle("off", off); row.style.paddingLeft = `${this.search ? 0 : depth * 12}px`; rows.push(row);
						} }
						if (open || this.search) for (const child of b.children) add(child, depth + 1);
					};
					for (const b of roots!) add(b, 0);
					return el("div", { class: "vv-items" }, ...rows, more > 0 && button(`Mostrar ${Math.min(more, STEP)} más`, () => { this.limit += STEP; s.refresh(); }, { class: "ghost", key: "tree-more" }), tree.length > 0 && !rows.length && el("p", { class: "vv-hint" }, "Ninguna parte se llama así."));
				})];
		}
		return [this.title("Modelo"), el("p", { class: "vv-hint" }, "Es la moto original de VIPER: se ajustan su tamaño y su manejo. Para cambiar pieza por pieza, empezá desde la Café Racer o abrí su modelo."), button("Abrir su modelo como GLB", () => void s.openGameModel("/assets/vehiculos/Motorbike.glb", d.name), { icon: "box", class: "wide" })];
	}
	/** What is chosen on the vehicle has to be in sight in the list. */
	private reveal(look: Extract<VehicleLook, { kind: "parts" }>, chosen: string): null {
		if (chosen === this.shown) return null; this.shown = chosen;
		const ids = this.studio.selection?.kind === "part" ? this.studio.selection.ids : [], paths = look.parts.filter((p) => ids.includes(p.id)).map((p) => pathOf(look, p)); if (!paths.length) return null;
		const group = this.studio.chosenGroup, path = group ? paths[0].slice(0, paths[0].indexOf(group)) : paths.length === 1 ? paths[0] : [];
		for (const id of path) if (!look.groups?.find((g) => g.id === id)?.whole) this.open.add(`g:${id}`);
		return null;
	}
	/** Pieces and groups as a tree. Click chooses, Ctrl adds, Shift takes the stretch, and dragging puts them in, out or in another order. */
	private pieces(tree: PieceNode[], called: Map<string, string>): HTMLElement {
		const s = this.studio, chosen = new Set(s.selection?.kind === "part" ? s.selection.ids : []), rows: { key: string; ids: string[] }[] = [], list = el("div", { class: "vv-items vv-tree", attrs: { role: "tree", "aria-label": "Piezas" } });
		const choose = (key: string, ids: string[], e: MouseEvent) => {
			const from = rows.findIndex((r) => r.key === this.anchor), to = rows.findIndex((r) => r.key === key);
			if (e.shiftKey && from >= 0) { s.selectParts([...new Set(rows.slice(Math.min(from, to), Math.max(from, to) + 1).flatMap((r) => r.ids))]); return; }
			this.anchor = key; s.selectParts(ids, e.ctrlKey || e.metaKey || e.shiftKey);
		};
		const clear = () => list.querySelectorAll("[data-drop]").forEach((n) => n.removeAttribute("data-drop"));
		const hits = (n: PieceNode): boolean => (n.kind === "part" ? this.found(called.get(n.part.id)!) : this.found(n.name) || n.children.some(hits));
		const add = (n: PieceNode, depth: number, into: string | null, all: boolean) => {
			if (!all && !hits(n)) return;
			const group = n.kind === "group" ? n : null, ids = group ? group.ids : [(n as Extract<PieceNode, { kind: "part" }>).part.id], key = group ? `group:${group.id}` : `part:${ids[0]}`, name = group ? group.name : called.get(ids[0])!, part = n.kind === "part" ? n.part : null;
			const open = !!group && !group.whole && (!!this.search || this.open.has(`g:${group.id}`)), on = ids.every((x) => chosen.has(x)), some = !on && ids.some((x) => chosen.has(x));
			const fold = group && !group.whole && !this.search ? button(open ? `Plegar ${name}` : `Desplegar ${name}`, () => { if (open) this.open.delete(`g:${group.id}`); else this.open.add(`g:${group.id}`); s.refresh(); }, { icon: open ? "chevron-down" : "chevron-right", iconOnly: true, class: "ghost small", key: `fold-g-${group.id}` }) : null;
			const main = el("button", { key, attrs: { "aria-pressed": String(on) }, on: { click: (e: MouseEvent) => choose(key, ids, e), dblclick: () => { if (group) s.renameGroup(); else s.frameSelection(); } } }, part ? this.dot(part.color) : icon(group!.whole ? "component" : open ? "folder-open" : "folder", 14), el("span", {}, name), el("small", {}, group ? group.whole ? "combinada" : String(ids.length) : part!.mirror ? "×2" : ""));
			const row = el("div", { class: `vv-item ${on ? "on" : ""} ${some ? "some" : ""}`, attrs: { role: "treeitem", draggable: "true", ...(group && !group.whole ? { "aria-expanded": String(open) } : {}) } }, main, fold && el("span", { class: "vv-fold-end" }, fold));
			row.style.paddingLeft = `${depth * 14}px`; row.title = group ? "Doble clic para cambiarle el nombre" : "";
			row.addEventListener("pointerenter", () => s.hint("part", ids)); row.addEventListener("pointerleave", () => s.hint(null));
			row.addEventListener("dragstart", (e) => { this.dragging = on ? [...chosen] : ids; this.alone = !group && this.dragging.length === 1; e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", name); s.hint(null); });
			row.addEventListener("dragend", () => { this.dragging = null; clear(); });
			const place = (e: DragEvent) => { const box = row.getBoundingClientRect(), y = (e.clientY - box.top) / box.height; return group && !group.whole && y > 0.25 && (y < 0.75 || open) ? "in" : y < 0.5 ? "before" : "after"; };
			row.addEventListener("dragover", (e) => { if (!this.dragging) return; e.preventDefault(); e.stopPropagation(); clear(); if (!ids.every((x) => this.dragging!.includes(x))) row.dataset.drop = place(e); });
			row.addEventListener("drop", (e) => { if (!this.dragging) return; e.preventDefault(); e.stopPropagation(); const at = place(e), what = this.dragging; this.dragging = null; clear(); if (ids.every((x) => what.includes(x))) return; if (at === "in") { this.open.add(`g:${group!.id}`); s.movePieces(what, group!.id, undefined, this.alone); } else s.movePieces(what, into, { to: ids, after: at === "after" }, this.alone); });
			rows.push({ key, ids }); list.append(row);
			if (open) for (const child of group!.children) add(child, depth + 1, group!.id, all || (!!this.search && this.found(name)));
		};
		for (const n of tree) add(n, 0, null, !this.search);
		// Under the last one there is room to take something out of its group.
		const end = el("div", { class: "vv-tree-end" }); end.addEventListener("dragover", (e) => { if (!this.dragging) return; e.preventDefault(); clear(); end.dataset.drop = "in"; }); end.addEventListener("drop", (e) => { if (!this.dragging) return; e.preventDefault(); const what = this.dragging; this.dragging = null; clear(); s.movePieces(what, null, undefined, this.alone); });
		list.append(rows.length ? end : el("p", { class: "vv-hint" }, "Ninguna pieza se llama así.")); return list;
	}
	private seats(): Child[] {
		const s = this.studio, d = s.definition, original = d.look.kind === "motorbike" && !d.seats.length;
		return [this.title("Asientos", el("small", {}, `${original ? 2 : d.seats.length} de 4`)), original ? el("p", { class: "vv-hint" }, "La moto original usa sus dos asientos de siempre.") : el("div", { class: "vv-items" }, ...d.seats.map((seat) => this.item("seat", seat.id, SEAT_NAMES[seat.id], POSE_NAMES[seat.pose].toLowerCase(), this.dot(seat.id === "driver" ? "#5fe08a" : "#7db8ff")))),
			d.seats.length < 4 && button(d.seats.length ? "Añadir asiento" : "Personalizar asientos", () => this.addSeat(), { icon: "plus", class: "wide", key: "add-seat" })];
	}
	private addSeat() { const s = this.studio, d = s.definition, id = VEHICLE_SEATS.find((x) => !d.seats.some((seat) => seat.id === x)); if (!id) return; const last = d.seats.at(-1), cabin = d.controller !== "motorbike"; s.draft.edit((x) => x.definition.seats.push({ id, pose: cabin ? "sit" : "ride", position: last ? cabin && d.seats.length % 2 && Math.abs(last.position[0]) > 0.15 ? [-last.position[0], last.position[1], last.position[2]] : [d.seats[0].position[0], last.position[1], last.position[2] + (cabin ? 0.85 : 0.42)] : [0, d.size[1] * (cabin ? -0.1 : 0.22), 0.1] })); s.select("seat", id); }
	private cameras(): Child[] {
		const s = this.studio, d = s.definition;
		return [this.title("Cámaras", el("small", {}, `${d.cameras.length} de ${VEHICLE_LIMITS.cameras}`)), el("div", { class: "vv-items" }, ...d.cameras.map((c) => this.item("camera", c.id, c.name, c.kind === "chase" ? "sigue" : "fija", this.dot(AID_COLORS.cameras), button(s.through === c.id ? "Dejar de mirar" : `Mirar desde ${c.name}`, () => { s.select("camera", c.id); s.lookThrough(s.through === c.id ? null : c.id); }, { icon: s.through === c.id ? "eye-off" : "eye", iconOnly: true, class: "ghost small" })))),
			!d.cameras.length && el("p", { class: "vv-hint" }, "Sin cámaras propias usa la del mapa."), d.cameras.length < VEHICLE_LIMITS.cameras && fold("add-camera", "Añadir cámara", "plus", el("div", { class: "vv-shapes three" }, ...CAMERA_PRESETS.map((p) => button(p.name, () => this.addCamera(p), { key: `cam-${p.name}`, class: "small" }))))];
	}
	private addCamera(preset: (typeof CAMERA_PRESETS)[number]) { const s = this.studio, d = s.definition; let n = 1; while (d.cameras.some((c) => c.id === `camara-${n}`)) n++; const id = `camara-${n}`, { name, make } = preset; s.draft.edit((x) => x.definition.cameras.push({ id, name, yaw: 0, ...make(d.size, d.seats[0]?.position ?? [0, d.size[1] * 0.2, 0]) })); s.select("camera", id); s.lookThrough(id); }
	private rig(): Child[] {
		const s = this.studio, d = s.definition, { look, controller, craft } = d, wheels = !["boat", "helicopter", "hover", "creature"].includes(controller) || d.wheels.length > 0;
		return [this.title("Rig", el("small", {}, VEHICLE_FAMILIES[controller].name)), controller !== "motorbike" && el("div", { class: "vv-items" }, this.item("chassis", "chassis", craft?.kind === "hull" ? "Casco" : "Chasis", "choca", this.dot(AID_COLORS.chassis)), this.item("com", "com", "Centro de masa", "", this.dot(AID_COLORS.com)),
				craft?.kind === "hull" && this.item("propeller", "propeller", "Hélice", "empuja", this.dot(AID_COLORS.rotors)), ...(d.rotors ?? []).map((r) => this.item("rotor", r.id, r.axis === "y" ? "Rotor principal" : r.axis === "z" ? "Hélice" : "Rotor de cola", r.node ? "del modelo" : "", this.dot(AID_COLORS.rotors)))),
			(controller === "helicopter" || controller === "plane") && (d.rotors?.length ?? 0) < VEHICLE_LIMITS.rotors && button("Añadir rotor", () => this.addRotor(), { icon: "plus", class: "wide", key: "add-rotor" }),
			!!d.doors?.length && el("div", { class: "vv-items" }, ...d.doors.map((r) => this.item("door", r.id, r.name || (d.doors!.length > 1 && Math.abs(r.hinge[0]) > 0.05 ? `Puerta ${r.hinge[0] < 0 ? "izq." : "der."}` : "Puerta"), "", this.dot(AID_COLORS.doors)))),
			!!d.lights?.length && el("div", { class: "vv-items" }, ...d.lights.map((l) => this.item("light", l.id, `${SIGNAL_NAMES[l.signal]}${Math.abs(l.position[0]) < 0.05 ? "" : l.position[0] < 0 ? " izq." : " der."}`, "ilumina", this.dot(AID_COLORS.lights)))),
			!!d.links?.length && el("div", { class: "vv-items" }, ...d.links.map((l) => this.item("link", l.id, l.name || SOURCE_NAMES[l.source], "se mueve", this.dot(AID_COLORS.links)))),
			look.kind !== "motorbike" && this.title("Puntos de giro", el("small", {}, `${d.joints?.length ?? 0} de ${VEHICLE_LIMITS.joints}`)),
			look.kind !== "motorbike" && button(s.pointing === "point" ? "Tocá el vehículo…" : "Poner un punto", () => s.point(s.pointing === "point" ? null : "point"), { icon: "plus", class: `wide ${s.pointing === "point" ? "on" : ""}`, key: "put-point", title: "Tocá dónde gira una pieza: un hombro, una rodilla, la base de la cola" }),
			!!d.joints?.length && fold("joints", `Piezas que giran (${d.joints.length})`, null, el("div", { class: "vv-items" }, ...d.joints.map((j) => this.item("joint", j.id, jointName(d, j.id), "", this.dot(AID_COLORS.joints))))),
			!!d.chain && el("div", { class: "vv-items" },  this.item("chain", "chain", "Tramos que se siguen", String(d.chain.segments.length), this.dot(AID_COLORS.joints))),
			look.kind !== "motorbike" && (!!d.motions?.length || !!d.joints?.length || ["hover", "creature"].includes(controller) || s.clipNames.length > 0) && this.title("Movimientos", el("small", {}, `${d.motions?.length ?? 0} de ${VEHICLE_LIMITS.motions}`)),
			!!d.motions?.length && el("div", { class: "vv-items" }, ...d.motions.map((m) => this.item("motion", m.id, m.name || STATE_NAMES[m.when], m.play.kind === "clip" ? "del archivo" : m.play.kind === "wave" ? "ondula" : "poses", this.dot("#ffb0e0")))),
			...(look.kind !== "motorbike" ? this.expression.adding() : []),
			look.kind !== "motorbike" && !d.lights?.some((l) => l.signal === "head") && button("Poner faros", () => s.lightAhead(), { icon: "sun", class: "wide", key: "light-ahead", title: "Pone los faros en el frente del vehículo" }),
			look.kind !== "motorbike" && d.seats.length > 0 && !d.lights?.some((l) => l.signal === "cabin") && button("Iluminar por dentro", () => s.lightCabin(), { icon: "sun", class: "wide", key: "light-cabin", title: "Pone una luz sobre quien maneja, apuntada al tablero y las manos. Se enciende con las luces y al abrir una puerta", disabled: (d.lights?.length ?? 0) >= VEHICLE_LIMITS.lights }),
			look.kind !== "motorbike" && button("Añadir luz", () => s.addLight(), { icon: "plus", class: "wide", key: "add-light", disabled: (d.lights?.length ?? 0) >= VEHICLE_LIMITS.lights }),
			wheels && this.title(d.tracks ? "Rodillos" : "Ruedas", el("small", {}, String(d.wheels.length))), look.kind === "motorbike" ? el("p", { class: "vv-hint" }, "Las ruedas de la moto original ya vienen en su modelo.") : d.wheels.length > 0 && el("div", { class: "vv-items" }, ...d.wheels.map((w) => this.item("wheel", w.id, wheelName(w, d.wheels), isSupport(w) ? "" : [w.drive && controller === "wheeled" && "tracción", w.steer && "gira"].filter(Boolean).join(" · "), this.dot(AID_COLORS.wheels)))),
			look.kind !== "motorbike" && wheels && controller !== "boat" && button(d.tracks ? "Añadir rodillo" : "Añadir rueda", () => { const id = s.draft.addWheel(); if (id) s.select("wheel", id); }, { icon: "plus", class: "wide", key: "add-wheel", disabled: d.wheels.length >= VEHICLE_LIMITS.wheels }), look.kind === "glb" && wheels && controller !== "boat" && button("Buscar ruedas", () => s.redetectWheels(), { icon: "search", class: "wide", key: "detect", disabled: !s.modelReady })];
	}
	private addRotor() {
		const s = this.studio, d = s.definition, list = d.rotors ?? [], main = d.controller === "plane" ? "z" as const : "y" as const, axis = list.some((r) => r.axis === main) ? "x" as const : main; let n = 1; while (list.some((r) => r.id === `rotor-${n}`)) n++;
		const position: Vec3 = axis === "y" ? [0, d.size[1] / 2, 0] : axis === "z" ? [0, 0, -d.size[2] / 2] : [0, d.size[1] * 0.2, d.size[2] / 2];
		s.draft.edit((x) => { (x.definition.rotors ??= []).push({ id: `rotor-${n}`, axis, position, radius: axis === "y" ? Math.max(1, d.size[2] * 0.5) : 0.5, speed: 7 }); }); s.select("rotor", `rotor-${n}`);
	}
}
const CAMERA_PRESETS: { name: string; make(size: Vec3, seat: Vec3): Omit<VehicleCamera, "id" | "name" | "yaw"> }[] = [
	{ name: "Seguimiento", make: (s) => ({ kind: "chase", position: [0, 1.1, Math.min(14, Math.max(4, s[2] * 1.9))], pitch: -9, fov: 68 }) }, { name: "Cabina", make: (_, p) => ({ kind: "mount", position: [p[0], p[1] + 0.78, p[2] - 0.06], pitch: -4, fov: 80 }) }, { name: "Capó", make: (s) => ({ kind: "mount", position: [0, s[1] * 0.1, -s[2] * 0.22], pitch: -3, fov: 78 }) },
	{ name: "Copiloto", make: (_, p) => ({ kind: "mount", position: [-p[0], p[1] + 0.78, p[2] - 0.06], pitch: -4, fov: 80, seat: "passenger" }) }, { name: "Cine", make: (s) => ({ kind: "mount", position: [-s[0] * 1.1, -s[1] * 0.1, s[2] * 0.75], pitch: -4, fov: 60 }) },
];
export function wheelName(wheel: VehicleWheel, wheels: VehicleWheel[]): string { if (isSupport(wheel)) return `Apoyo ${wheelName({ ...wheel, id: "" }, wheels).toLowerCase()}`; const mid = wheels.reduce((s, w) => s + w.position[2], 0) / (wheels.length || 1), z = wheel.position[2] - mid, x = wheel.position[0]; const place = (w: VehicleWheel) => { const v = w.position[2] - mid; return `${Math.abs(v) < 0.1 ? 0 : Math.sign(v)}${Math.abs(w.position[0]) < 0.05 ? 0 : Math.sign(w.position[0])}`; }, same = wheels.filter((w) => place(w) === place(wheel)).sort((a, b) => a.position[2] - b.position[2]), at = same.findIndex((w) => w.position === wheel.position); return `${Math.abs(z) < 0.1 ? "Central" : z < 0 ? "Delantera" : "Trasera"}${Math.abs(x) < 0.05 ? "" : x < 0 ? " izq." : " der."}${same.length > 1 ? ` ${at + 1}` : ""}`; }
