import type * as THREE from "three";
import { createDefaultShot, type ActorShot } from "../../../../../server/shared/actorContract";
import { captureFrame } from "../../../camera/shotFrame";
import { SHOT_VIEWS } from "../actorDescribe";
import type { ActorPanelContext } from "../ActorPanel";
import { placeFields } from "../ActorPlacePanel";
import { addAction, addPoint } from "../actorRouteEdit";
import { setNodeShot } from "../actorTalkEdit";
import { ACTIVITIES, objectPlaces } from "../actorPlaces";
import { button, el, icon } from "../actorUi";

/** The inspector of Actors Studio: the tabs of the quick panel, one subject at a time. */
export const STUDIO_SECTIONS = [
	{ id: "character", icon: "user", label: "Personaje", tab: "character" }, { id: "look", icon: "palette", label: "Apariencia", tab: "character" }, { id: "move", icon: "timeline", label: "Movimiento", tab: "character" },
	{ id: "routine", icon: "bezier", label: "Rutina", tab: "routine" }, { id: "talk", icon: "type", label: "Conversación", tab: "talk" }, { id: "reactions", icon: "sparkles", label: "Reacciones", tab: "talk" },
	{ id: "places", icon: "home", label: "Lugares", tab: "" }, { id: "shots", icon: "camera", label: "Cinemáticas", tab: "" },
] as const;

/** Every place of the map and every camera moment of the character, wherever they are used. */
export class ActorStudioSections {
	private open: string | null = null;
	constructor(private ctx: ActorPanelContext, private goTo: (pointId: string, actionId: string | null) => void, private pickPlace: () => void) {}

	render(section: "places" | "shots"): (HTMLElement | null)[] { return section === "places" ? this.places() : this.shots(); }

	private places() {
		const { game, definition, editor } = this.ctx, routineId = game.actorPanel.routineFocus.routineId as string;
		const routine = definition.routines.find((item) => item.id === routineId)!;
		const all = (game.sceneManager.scene.children as THREE.Object3D[]).flatMap((object) => objectPlaces(object).map((place) => ({ object, place })));
		return [
			el("div", { class: "va-note" }, "Un lugar es un objeto del mapa que los personajes saben usar: una terminal, un mostrador, un banco."),
			button("Usar un objeto del mapa", () => this.pickPlace(), { icon: "box", class: "primary wide", key: "studio-use-object" }),
			...all.map(({ object, place }) => {
				const key = `${object.userData.uuid}:${place.id}`, open = this.open === key;
				const at = routine.points.findIndex((point) => point.objectId === object.userData.uuid && point.placeId === place.id);
				return el("div", { class: `va-card${open ? " sel" : ""}` },
					el("button", { key: `place:${key}`, class: "va-point-head", attrs: { "aria-expanded": String(open) }, on: { click: () => { this.open = open ? null : key; this.ctx.refresh(); } } },
						el("span", { class: "va-num place" }, at < 0 ? "·" : String(at + 1)),
						el("div", {}, el("b", {}, place.name), el("small", {}, `${ACTIVITIES.find((item) => item.id === place.activity)?.label ?? ""}${place.enabled ? "" : " · apagado"}${at < 0 ? "" : " · en su recorrido"}`)), icon(open ? "chevron-up" : "chevron-down")),
					open && el("div", { class: "va-point-body" },
						at < 0
							? button("Sumarlo a su recorrido", () => this.ctx.edit("Agregar lugar a la ruta", addPoint(definition, routineId, { objectId: object.userData.uuid, placeId: place.id })), { icon: "plus", class: "wide", key: `place-add:${key}` })
							: button("Ver qué hace ahí", () => this.goTo(routine.points[at]!.id, null), { icon: "bezier", class: "wide", key: `place-go:${key}` }),
						button("Mostrarlo en el mapa", () => { game.actorStudio?.select(object.userData.uuid); game.actorStudio?.focus(); }, { icon: "crosshair", class: "wide", key: `place-see:${key}` }),
						...placeFields(editor, object, place)));
			}),
			!all.length && el("span", { class: "va-hint" }, "Todavía no hay lugares en este mapa."),
		].filter((node): node is HTMLElement => !!node);
	}

	private shots() {
		const { game, definition, object } = this.ctx, view = (shot: ActorShot) => SHOT_VIEWS.find((item) => item.value === shot.view)?.label ?? "Toma";
		const moments = [
			...definition.routines.flatMap((routine) => routine.points.flatMap((point, index) => point.actions.flatMap((action) => action.type === "shot"
				? [{ key: action.id, shot: action.shot, where: `${routine.name}, punto ${index + 1}`, edit: () => { game.actorPanel.setRoutine(routine.id); this.goTo(point.id, action.id); } }] : []))),
			...definition.conversations.flatMap((conversation) => conversation.nodes.flatMap((node) => node.shot
				? [{ key: node.id, shot: node.shot, where: `«${node.text.slice(0, 40)}»`, edit: () => game.actorPanel.showConversation(conversation.id, node.id) }] : [])),
		];
		return [
			el("div", { class: "va-note" }, "Ubicá la cámara como quieras que lo vea el jugador y agregá la toma. El jugador recupera su cámara cuando termina."),
			button("Agregar una toma con esta vista", () => this.capture(), { icon: "camera", class: "primary wide", key: "studio-capture" }),
			...moments.map((moment) => el("div", { class: "va-card" }, el("div", { class: "va-point-head" },
				el("span", { class: "va-num" }, icon("camera")), el("div", {}, el("b", {}, view(moment.shot)), el("small", {}, moment.where)),
				button("Ver la toma", () => game.actorShots?.preview(object.userData.uuid, moment.shot), { icon: "play", iconOnly: true, key: `moment-play:${moment.key}` }),
				button("Editar la toma", moment.edit, { icon: "edit", iconOnly: true, key: `moment-edit:${moment.key}` })))),
			!moments.length && el("span", { class: "va-hint" }, "Este personaje todavía no tiene tomas."),
		].filter((node): node is HTMLElement => !!node);
	}
	/** What is on screen becomes a camera moment, at the chosen point of the route or in the first message. */
	private capture() {
		const { game, definition } = this.ctx, { routineId, pointId } = game.actorPanel.routineFocus;
		const frame = captureFrame(game.actorStudio.cameraPose(), "world", null);
		if (!frame) return;
		const shot: ActorShot = { ...createDefaultShot(), view: "frame", frame };
		const points = definition.routines.find((item) => item.id === routineId)!.points.filter((point) => point.stop);
		const point = points.find((item) => item.id === pointId) ?? points[0];
		if (point) {
			const next = addAction(definition, routineId, point.id, "shot", { shot });
			if (next === definition) { game.actorStudio.notify("Ese punto ya tiene todas las acciones posibles. Elegí otro."); return; }
			this.ctx.edit("Agregar toma", next);
			this.goTo(point.id, next.routines.find((item) => item.id === routineId)!.points.find((item) => item.id === point.id)!.actions.at(-1)!.id);
			return;
		}
		const conversation = definition.conversations[0];
		if (!conversation) { game.actorStudio.notify("Una toma necesita un momento: dibujá un recorrido donde se detenga o escribí una conversación."); return; }
		this.ctx.edit("Agregar toma", setNodeShot(definition, conversation.id, conversation.startNodeId, shot));
		game.actorPanel.showConversation(conversation.id, conversation.startNodeId);
	}
}
