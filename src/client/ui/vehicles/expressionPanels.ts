import { MOTION_STYLES, VEHICLE_FAMILIES, VEHICLE_LIMITS, type MotionState, type SeatPose, type VehicleMotion, type VehicleSeatPlace } from "../../../../server/shared/vehicleContract";
import { vehicleFloor } from "../../vehicles/vehicleDefinition";
import { livesOn, reactionsFor } from "../../vehicles/riderLife";
import { styleEase } from "../../character/emotes/EmoteStyles";
import { button, el, field, select, textField } from "../actors/actorUi";
import { SEAT_NAMES } from "./vehicleChecks";
import { addPose, changePose, clipping, clippingText, dropPose, jointAcross, jointName, LIFE_NAMES, lifeLevel, newPoses, newWave, plainPosture, POSE_NAMES, reactionName, reflectJoint, setJoint, setLifeLevel, STATE_NAMES, statesOf, stretch, STYLE_NAMES, switchLife, tuneBody, tuneLife, type LifeLevel } from "./vehicleExpression";
import { MOTION_STARTS, timePose } from "./rigPoints";
import type { VehiclePanels } from "./vehiclePanels";
import type { VehicleStudio } from "./VehicleStudio";
import { fold, length, num, percent, type Child } from "./vehicleUi";

const svg = (body: string, size = 34) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
/** Somebody looking to the right, in each posture. */
const FIGURES: Record<SeatPose, string> = {
	sit: '<circle cx="13" cy="6" r="3"/><path d="M12 11v9h8l2 8M12.5 13l7 3"/>', ride: '<circle cx="15" cy="6" r="3"/><path d="M13 11l-1 9 6 3-2 5M13.5 13l8 2"/>', stand: '<circle cx="16" cy="5" r="3"/><path d="M16 10v9M16 19l-3 9M16 19l3 9M16 12l-4 6M16 12l4 6"/>',
	crouch: '<circle cx="18" cy="9" r="3"/><path d="M16 13l-5 7 8 1-3 7M15.500 15l7 4"/>', recline: '<circle cx="7" cy="10" r="3"/><path d="M9 14l6 8 7-3 6 6M11 16l8 0"/>', hang: '<path d="M8 3h16M14 3v6M18 3v6"/><circle cx="16" cy="9" r="3"/><path d="M16 14v7M16 21l-2 8M16 21l2 8"/>',
};
/** The same person, more or less moved by the ride. */
const LIVELY: Record<LifeLevel, string> = {
	still: '<circle cx="16" cy="7" r="3"/><path d="M16 12v9M16 21l-3 7M16 21l3 7"/>', calm: '<circle cx="18.500" cy="7" r="3"/><path d="M17.500 12l-1.500 9M16 21l-3 7M16 21l3 7"/>',
	natural: '<circle cx="21" cy="8" r="3"/><path d="M19.500 12.500l-3.500 8.500M16 21l-3 7M16 21l3 7M9 9q-2 3-1 7"/>', big: '<circle cx="24" cy="10.500" r="3"/><path d="M21.500 14.500l-5.500 6.500M16 21l-3 7M16 21l3 7M12 7q-3 4-2 9M7 5q-4 6-2 13"/>',
};
const curve = (style: (typeof MOTION_STYLES)[number]) => { let d = ""; for (let i = 0; i <= 28; i++) { const u = i / 28, v = styleEase(style, style === "stopmotion" ? Math.floor(u * 5) / 5 : u); d += `${i ? "L" : "M"}${(3 + u * 26).toFixed(1)} ${(25 - v * 17).toFixed(1)}`; } return svg(`<path d="${d}"/>`, 30); };
const drawing = (html: string, label: string, on: boolean, key: string, click: () => void) => { const b = el("button", { key, class: on ? "on" : "", attrs: { "aria-pressed": String(on) }, on: { click } }); b.innerHTML = `${html}<span>${label}</span>`; return b; };

/** How somebody goes on it, and how its body moves. Both are shown on the vehicle while they are changed. */
export class ExpressionPanels {
	constructor(private studio: VehicleStudio, private kit: VehiclePanels) {}

	seat(seat: VehicleSeatPlace): Child[] {
		const s = this.studio, d = s.definition, { kit } = this, side = seat.position[0] < 0 ? -1 : 1, issues = (d.look.kind !== "glb" || s.modelReady) ? clipping(d, seat, s.model ?? undefined) : [], wrong = clippingText(issues), body = seat.body ?? {}, k = body.scale ?? 1;
		const edit = (change: (x: VehicleSeatPlace) => void, key = "") => s.draft.edit((x) => { const found = x.definition.seats.find((y) => y.id === seat.id); if (found) change(found); }, key), tune = (key: "lean" | "head" | "scale", v: number) => s.draft.edit((x) => tuneBody(x.definition, seat.id, key, v), `body-${key}`);
		const holders = [...(d.chain?.segments ?? []).map((x, i) => ({ value: x.id, label: x.name || `Tramo ${i + 1}` })), ...(d.joints ?? []).map((x) => ({ value: x.id, label: jointName(d, x.id) })), ...(d.doors ?? []).map((x) => ({ value: x.id, label: x.name || "Puerta" }))];
		return [kit.section(SEAT_NAMES[seat.id], el("div", { class: "vv-shapes vv-three vv-poses", attrs: { role: "group", "aria-label": "Postura" } }, ...(["sit", "ride", "stand", "crouch", "recline", "hang"] as const).map((pose) => drawing(svg(FIGURES[pose]), POSE_NAMES[pose], seat.pose === pose, `pose-${pose}`, () => s.draft.edit((x) => changePose(x.definition, seat.id, pose))))),
				kit.toggle("Viaja adentro, sin verse", !!seat.hidden, (on) => edit((x) => { if (on) x.hidden = true; else delete x.hidden; }), "Para un tanque, un submarino o una nave cerrada: conduce igual, pero no se dibuja."),
				wrong && !seat.hidden ? el("div", { class: "vv-note bad", attrs: { role: "status" } }, el("span", {}, wrong), button("Ajustar a la cabina", () => s.fitSeat(seat.id), { icon: "fit", class: "small", key: "fit-seat", title: "Acomoda la cadera y, si hace falta, el tamaño del personaje" })) : null,
				button(s.tool?.id === "size" ? "Listo con manos y pies" : "Acomodar manos y pies", () => s.setTool(s.tool?.id === "size" ? "place" : "size"), { icon: "hand", class: `wide ${s.tool?.id === "size" ? "on" : ""}`, key: "limbs" }),
				s.tool?.id === "size" && !seat.yaw && kit.toggle("Los dos lados a la vez", s.symmetry, (on) => s.setSymmetry(on)),
				el("div", { class: "vv-row" }, button(s.inside ? "Volver afuera" : "Ver desde acá", () => s.lookInside(!s.inside, seat.id), { icon: "eye", key: "seat-view", title: "Lo que ve quien va en este asiento" }), button(s.opened ? "Volver a cerrar" : "Ver por dentro", () => s.openTop(!s.opened), { icon: "layers", key: "open-top", class: s.opened ? "on" : "", title: "Quita de la vista el techo para trabajar adentro. No cambia el vehículo." }))),
			fold("posture", "Ajustar la postura", null, kit.range("Tamaño del personaje", k, [0.5, 1.3], 0.01, percent, (v) => tune("scale", v)), kit.range("Torso", body.lean ?? 0, [-60, 80], 1, (v) => v ? `${Math.abs(v)}° ${v > 0 ? "adelante" : "atrás"}` : "Como siempre", (v) => tune("lean", v)), kit.range("Cabeza", body.head ?? 0, [-50, 50], 1, (v) => v ? `${Math.abs(v)}° ${v > 0 ? "abajo" : "arriba"}` : "Al frente", (v) => tune("head", v)),
				seat.body && button("Volver a la postura de siempre", () => s.draft.edit((x) => plainPosture(x.definition, seat.id)), { icon: "rotate", class: "wide", key: "plain" })),
			...this.life(seat),
			fold("seat-place", "Lugar en el vehículo", null, kit.range("Altura", seat.position[1], [-d.size[1] / 2, d.size[1] / 2 + 1], 0.01, (v) => `${length(v - vehicleFloor(d))} del ${VEHICLE_FAMILIES[d.controller].medium === "water" ? "agua" : "suelo"}`, (v) => edit((x) => { x.position[1] = v; }, "seat-height")),
				seat.id !== "driver" && kit.range("Hacia dónde mira", seat.yaw ?? 0, [-180, 180], 5, (v) => v ? `${v}°` : "Al frente", (v) => edit((x) => { if (v) x.yaw = v; else delete x.yaw; }, "seat-yaw")),
				d.seats.length > 1 && field("Lugar", select({ label: "Lugar", key: "seat-role", value: seat.id, choices: d.seats.map((x) => ({ value: x.id, label: x.id === "driver" ? "Conduce" : SEAT_NAMES[x.id] })), onPick: (v) => { if (v !== seat.id) s.changeRole(seat.id, v as VehicleSeatPlace["id"]); } })),
				holders.length > 0 && field("Va con", select({ label: "Va con", key: "seat-anchor", value: seat.anchor && holders.some((x) => x.value === seat.anchor) ? seat.anchor : "", choices: [{ value: "", label: "El cuerpo del vehículo" }, ...holders], onPick: (v) => edit((x) => { if (v) x.anchor = v; else delete x.anchor; }) })), button("Centrar", () => edit((x) => { x.position[0] = 0; }), { icon: "align-center", class: "wide" }), kit.vector("Cadera", seat.position, (v) => edit((x) => { x.position = v; }))),
			fold("seat-doors", "Subir y bajar", null, kit.toggle("Elegir por dónde se sube", !!seat.entry, (on) => edit((x) => { if (on) x.entry = [side * (d.size[0] / 2 + 0.5), -d.size[1] / 2, seat.position[2]]; else delete x.entry; }), "Quien llega por ahí ocupa este lugar. Movés el punto en el vehículo."),
				kit.toggle("Elegir dónde queda parado", !!seat.exit, (on) => edit((x) => { if (on) x.exit = [side * (d.size[0] / 2 + 0.7), -d.size[1] / 2, seat.position[2]]; else delete x.exit; }), "Si no, el juego busca un lugar libre al lado."), seat.exit && kit.vector("Lugar para bajar", seat.exit, (v) => edit((x) => { x.exit = v; }))),
			seat.id !== "driver" && button("Quitar asiento", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}

	/** What the body does on its own while the vehicle moves. */
	private life(seat: VehicleSeatPlace): Child[] {
		const s = this.studio, d = s.definition, { kit } = this, on = !!livesOn(seat), level = lifeLevel(d, seat), playing = s.liveSeat === seat.id, four = el("div", { class: "vv-shapes vv-three", attrs: { role: "group", "aria-label": "Cuánto reacciona" } }, ...(["still", "calm", "natural", "big"] as const).map((x) => drawing(svg(LIVELY[x], 30), LIFE_NAMES[x], level === x, `life-${x}`, () => s.draft.edit((e) => setLifeLevel(e.definition, seat.id, x)))));
		four.style.gridTemplateColumns = "repeat(4, 1fr)";
		return [kit.section("Reacciones del cuerpo", kit.toggle("Reacciona al viaje", on, (x) => s.draft.edit((e) => switchLife(e.definition, seat.id, x)), "Se inclina, se sostiene y mira solo. Manos y pies no se sueltan."), four,
				on && button(playing ? "Detener" : "Ver reacciones", () => s.showLife(playing ? null : seat.id), { icon: playing ? "pause" : "play", class: `wide ${playing ? "on" : ""}`, key: "life-play", title: "Una vuelta corta, sin salir de acá" }), playing && el("p", { class: "vv-hint", attrs: { role: "status" } }, s.livePhase)),
			on && fold("life-each", "Ajustar cada una", null, ...reactionsFor(d.controller, seat.pose, seat.id === "driver").map((r) => kit.range(reactionName(r, d), seat.life?.[r] ?? 0, [0, 1.5], 0.05, percent, (v) => s.draft.edit((e) => tuneLife(e.definition, seat.id, r, v), `life-${r}`))))];
	}

	joint(id: string): Child[] {
		const s = this.studio, d = s.definition, joint = d.joints?.find((j) => j.id === id); if (!joint) return [];
		const edit = (change: (j: typeof joint) => void) => s.draft.edit((x) => { const j = x.definition.joints?.find((y) => y.id === id); if (j) change(j); }), at = d.joints!.indexOf(joint), poses = d.motions?.find((m) => m.play.kind === "poses");
		return [this.kit.section(jointName(d, id), this.kit.hint(s.isBone(id) ? "Es un hueso del modelo: gira donde dice su esqueleto. Arrastrá el punto celeste a donde toca o agarra." : "Arrastrá el punto rosa a donde gira y el celeste a donde toca o agarra."), s.definition.look.kind === "parts" && button(s.pointing === "pieces" ? "Listo con las piezas" : "Elegir qué piezas mueve", () => s.point(s.pointing === "pieces" ? null : "pieces"), { icon: "box", class: `wide ${s.pointing === "pieces" ? "on" : ""}`, key: "joint-pieces", title: "Tocá una pieza para sumarla o sacarla" }), !!d.joints!.some((j) => j !== joint && jointAcross(d, id) === j) && this.kit.toggle("Los dos lados a la vez", s.symmetry, (on) => s.setSymmetry(on)),
			el("div", { class: "vv-fixes" }, ...(["swing", "open"] as const).map((x) => button(MOTION_STARTS[x][0], () => s.startMotion(x, id), { key: `start-${x}`, title: MOTION_STARTS[x][1], disabled: (d.motions?.length ?? 0) >= VEHICLE_LIMITS.motions }))), button(poses ? "Moverla en sus poses" : "Crear un movimiento con poses", () => { if (poses) s.select("motion", poses.id); else s.addMotion(newPoses()); s.pickJoint(id); }, { icon: "play", class: "wide primary", key: "joint-pose" })),
			fold("joint-more", "Más", null, field("Nombre", textField({ label: "Nombre de la pieza", key: "joint-name", value: joint.name ?? "", max: 40, onCommit: (v) => edit((j) => { if (v.trim()) j.name = v.trim(); else delete j.name; }) })),
				at > 0 && field("Cuelga de", select({ label: "Cuelga de", key: "joint-parent", value: joint.parent ?? "", choices: [{ value: "", label: "El cuerpo" }, ...d.joints!.slice(0, at).map((j) => ({ value: j.id, label: jointName(d, j.id) }))], onPick: (v) => edit((j) => { if (v) j.parent = v; else delete j.parent; }) })), this.kit.vector("Punto de giro", joint.pivot, (v) => edit((j) => { j.pivot = v; })), this.kit.vector("Punto de apoyo", s.jointTip(id), (v) => edit((j) => { j.tip = v; })), joint.tip && button("Volver al extremo de la pieza", () => edit((j) => { delete j.tip; }), { icon: "rotate", class: "wide", key: "tip-plain" })),
			button("Que deje de articularse", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}
	chain(): Child[] {
		const s = this.studio, chain = s.definition.chain; if (!chain) return [];
		const set = (key: "sway" | "wave", v: number) => s.draft.edit((x) => { if (x.definition.chain) x.definition.chain[key] = v; }, `chain-${key}`);
		return [this.kit.section("Tramos que se siguen", this.kit.hint(`La cabeza guía y ${chain.segments.length} tramos pasan por donde ella pasó. Probalo doblando.`), this.kit.range("Vaivén", chain.sway, [0, 1], 0.01, (v) => v < 0.02 ? "Recto" : length(v), (v) => set("sway", v)), this.kit.range("Ondas", chain.wave, [0.2, 4], 0.1, (v) => num(v, 1), (v) => set("wave", v)), button("Subir a alguien a un tramo", () => { s.setArea("seats"); }, { icon: "user", class: "wide", key: "chain-seat" })), button("Que dejen de seguirse", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}

	motion(motion: VehicleMotion): Child[] {
		const s = this.studio, d = s.definition, { kit } = this, { play } = motion, edit = (change: (m: VehicleMotion) => void, key = "") => s.draft.edit((x) => { const m = x.definition.motions?.find((y) => y.id === motion.id); if (m) change(m); }, key), states = [...new Set([...statesOf(d.controller), motion.when])];
		return [kit.section(motion.name || STATE_NAMES[motion.when], field("Cuándo", select({ label: "Cuándo", key: "motion-when", value: motion.when, choices: states.map((x) => ({ value: x, label: STATE_NAMES[x] })), onPick: (v) => edit((m) => { m.when = v as MotionState; }) })), ...(play.kind === "poses" ? this.poses(motion, play, edit) : play.kind === "clip" ? this.clip(play, edit) : this.wave(play, edit))),
			fold("motion-more", "Más", null, !(play.kind === "clip" && motion.stride != null) && kit.range("Velocidad", motion.speed, [0.1, 5], 0.05, (v) => `×${num(v, 2)}`, (v) => edit((m) => { m.speed = v; }, "motion-speed")), play.kind === "clip" && motion.stride != null && kit.range("Metros por segundo del paso", motion.stride, [0.1, 30], 0.1, (v) => `${num(v, 1)} m/s`, (v) => edit((m) => { m.stride = v; }, "motion-stride")), play.kind === "clip" && (motion.when === "walk" || motion.when === "run" || motion.stride != null) && button("Medir", () => { const value = s.measureClip(motion); if (value) edit((m) => { m.stride = value; }); }, { key: "motion-measure" }), !(play.kind === "clip" && motion.stride != null) && kit.toggle("Va más rápido cuando el vehículo acelera", !!motion.pace, (on) => edit((m) => { if (on) m.pace = true; else delete m.pace; })), play.kind !== "wave" && kit.toggle("Una sola vez", !!motion.once, (on) => edit((m) => { if (on) m.once = true; else delete m.once; }), "Al terminar se queda en el final."), field("Nombre", textField({ label: "Nombre del movimiento", key: "motion-name", value: motion.name ?? "", max: 40, placeholder: STATE_NAMES[motion.when], onCommit: (v) => edit((m) => { if (v.trim()) m.name = v.trim(); else delete m.name; }) }))),
			button("Quitar movimiento", () => s.remove(), { icon: "trash", class: "danger wide" })];
	}
	private clip(play: Extract<VehicleMotion["play"], { kind: "clip" }>, edit: (change: (m: VehicleMotion) => void) => void): Child[] {
		const names = this.studio.clipNames, seen = new Map<string, number>(), choices = names.map((clip) => { const index = seen.get(clip) ?? 0; seen.set(clip, index + 1); return { value: `${index}:${clip}`, label: `${clip.replace(/.*\|/, "") || "Animación"}${index ? ` ${index + 1}` : ""}` }; }), value = `${play.index ?? 0}:${play.clip}`;
		if (names.length && !choices.some((c) => c.value === value)) choices.unshift({ value, label: `${play.clip} (no está en el archivo)` });
		return [names.length ? field("Animación del archivo", select({ label: "Animación del archivo", key: "motion-clip", value, choices, onPick: (v) => edit((m) => { const at = v.indexOf(":"), index = Number(v.slice(0, at)); m.play = { kind: "clip", clip: v.slice(at + 1), ...(index ? { index } : {}) }; }) })) : this.kit.hint("Cargando las animaciones del archivo…")];
	}
	private wave(play: Extract<VehicleMotion["play"], { kind: "wave" }>, edit: (change: (m: VehicleMotion) => void, key?: string) => void): Child[] {
		const { joints } = this.studio.definition, set = (key: "height" | "length", v: number) => edit((m) => { if (m.play.kind === "wave") m.play[key] = v; }, `wave-${key}`);
		return [!!joints?.length && field("Qué ondula", select({ label: "Qué ondula", key: "wave-joint", value: play.joint ?? "", choices: [{ value: "", label: "Todo el cuerpo" }, ...joints.map((j) => ({ value: j.id, label: jointName(this.studio.definition, j.id) }))], onPick: (v) => edit((m) => { if (m.play.kind === "wave") { if (v) m.play.joint = v; else delete m.play.joint; } }) })), this.kit.range("Altura de la onda", play.height, [0.01, 0.6], 0.01, length, (v) => set("height", v)), this.kit.range("Largo de la onda", play.length, [0.2, 8], 0.1, length, (v) => set("length", v))];
	}
	private poses(motion: VehicleMotion, play: Extract<VehicleMotion["play"], { kind: "poses" }>, edit: (change: (m: VehicleMotion) => void, key?: string) => void): Child[] {
		const s = this.studio, d = s.definition, joint = s.posedJoint, twin = joint ? jointAcross(d, joint) : undefined, poses = (change: (p: typeof play) => void, key = "") => edit((m) => { if (m.play.kind === "poses") change(m.play); }, key);
		if (!d.joints?.length) return [this.kit.hint("Primero decí dónde gira algo: una pata, un ala, la cola."), button("Poner un punto", () => s.point("point"), { icon: "plus", class: "wide primary", key: "go-point" })];
		return [el("div", { class: "vv-posebar", attrs: { role: "group", "aria-label": "Poses" } }, button("Guardar otra pose", () => { let at = s.poseAt; poses((p) => { at = addPose(p, s.poseAt); }); s.pickPose(at); }, { icon: "plus", iconOnly: true, class: "small", key: "pose-add", disabled: play.keys.length >= VEHICLE_LIMITS.keys }), button(s.motionOn ? "Detener" : "Reproducir", () => s.playMotion(!s.motionOn), { icon: s.motionOn ? "pause" : "play", class: "small primary", key: "pose-play", title: "Espacio" })),
			this.line(play, poses),
			play.keys.every((k) => !Object.keys(k.joints).length) && el("div", { class: "vv-fixes" }, ...(["walk", "swing", "open"] as const).map((x) => button(MOTION_STARTS[x][0], () => s.startMotion(x), { key: `begin-${x}`, title: MOTION_STARTS[x][1] }))),
			field("Pieza", select({ label: "Pieza", key: "pose-joint", value: joint ?? "", choices: d.joints.map((j) => ({ value: j.id, label: jointName(d, j.id) })), onPick: (v) => s.pickJoint(v) })), this.kit.hint(`Pose ${s.poseAt + 1}: arrastrá un punto del vehículo y la pieza lo sigue. Queda guardada sola.`),
			twin && el("div", { class: "vv-fixes" }, button("Copiar enfrente", () => poses((p) => { reflectJoint(d, p, joint!, false); }), { key: "reflect", title: "La pieza del otro lado hace lo mismo, reflejado" }), button("Enfrente, alternado", () => poses((p) => { reflectJoint(d, p, joint!, true); }), { key: "reflect-later", title: "La del otro lado hace lo mismo medio ciclo después, como al caminar" })),
			el("div", { class: "vv-shapes vv-three", attrs: { role: "group", "aria-label": "Estilo" } }, ...MOTION_STYLES.map((style) => drawing(curve(style), STYLE_NAMES[style], play.style === style, `style-${style}`, () => { poses((p) => { p.style = style; }); s.playMotion(true); }))),
			this.kit.range("Duración", play.duration, [0.2, 6], 0.05, (v) => `${num(v, 2)} s`, (v) => poses((p) => { stretch(p, v); }, "pose-duration")),
			el("div", { class: "vv-row" }, button("Pieza en reposo", () => poses((p) => setJoint(p, s.poseAt, joint!, {})), { key: "pose-rest", title: "En esta pose, la pieza vuelve a como es" }), play.keys.length > 1 && button("Borrar pose", () => { let at = s.poseAt; poses((p) => { at = dropPose(p, s.poseAt); }); s.pickPose(at); }, { key: "pose-drop" }))];
	}
	/** The poses over their time. One is dragged to come earlier or later; touching the line between two makes another there. */
	private line(play: Extract<VehicleMotion["play"], { kind: "poses" }>, poses: (change: (p: typeof play) => void, key?: string) => void): HTMLElement {
		const s = this.studio, line = el("div", { class: "vv-time", title: "Tocá la línea para poner una pose ahí", attrs: { role: "group", "aria-label": "Línea de tiempo" } }), inner = el("div", { class: "vv-time-in" }); line.append(inner);
		const time = (e: MouseEvent, rect: DOMRect) => Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * play.duration;
		inner.addEventListener("click", (e) => { if (e.target === inner) s.poseHere(time(e, inner.getBoundingClientRect())); });
		play.keys.forEach((k, i) => {
			const dot = button(String(i + 1), () => s.pickPose(i), { class: `small ${!s.motionOn && s.poseAt === i ? "on" : ""}`, key: `pose-at-${i}`, title: `Pose ${i + 1} · ${num(k.t, 2)} s. Arrastrala para cambiar cuándo pasa` }); dot.style.left = `${k.t / play.duration * 100}%`;
			// The panel is drawn again at every step: whoever listens is the window, not the dot.
			dot.addEventListener("pointerdown", (e) => {
				if (e.button) return; const rect = inner.getBoundingClientRect(), from = e.clientX; let moved = false;
				const move = (m: PointerEvent) => { if (!moved && Math.abs(m.clientX - from) < 4) return; if (!moved) { moved = true; s.pickPose(i); } poses((p) => timePose(p, i, time(m, rect)), "pose-time"); }, up = () => { window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); if (moved) s.draft.endGesture(); };
				window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
			});
			inner.append(dot);
		});
		return line;
	}
	/** In the list of the rig: what moves by itself, and the ways to add more. */
	adding(): Child[] {
		const s = this.studio, d = s.definition, clips = s.clipNames.length > 0, full = (d.motions?.length ?? 0) >= VEHICLE_LIMITS.motions;
		const alive = d.controller === "creature" && d.look.kind === "glb", life = d.life, set = (key: "amount" | "pace", v: number) => s.draft.edit((x) => { if (x.definition.life) x.definition.life[key] = v; }, `life-${key}`);
		return [alive && fold("body-life", "Vida del cuerpo", null, this.kit.hint("Respira, da pasos y se inclina aunque el archivo no traiga animaciones."), this.kit.toggle("Activada", !!life, (on) => s.draft.edit((x) => { if (on) x.definition.life = { amount: 0.6, pace: 1 }; else delete x.definition.life; })), life && this.kit.range("Cuánto se mueve", life.amount, [0, 1], 0.05, (v) => `${Math.round(v * 100)} %`, (v) => set("amount", v)), life && this.kit.range("Ritmo del paso", life.pace, [0.5, 2], 0.05, (v) => `×${num(v, 2)}`, (v) => set("pace", v))), fold("add-motion", "Añadir movimiento", "plus", clips && button("Usar las del archivo", () => s.addClips(), { class: "wide", key: "motion-clips", disabled: full, title: "Reconoce por su nombre cuál es la de caminar, correr o volar" }), clips && button("Elegir una animación", () => s.addMotion({ kind: "clip", clip: s.clipNames[0] }), { class: "wide", key: "motion-clip-one", disabled: full }), (d.joints?.length ?? 0) > 1 && button("Caminar", () => s.startMotion("walk"), { class: "wide", key: "motion-walk", disabled: full, title: MOTION_STARTS.walk[1] }), button("Crear con poses", () => s.addMotion(newPoses()), { class: "wide", key: "motion-poses", disabled: full }), button("Ondular", () => s.addMotion(newWave(d)), { class: "wide", key: "motion-wave", disabled: full }))];
	}
}
