import type * as THREE from "three";
import { ACTOR_LIMITS, type ActorPlace } from "../../../../server/shared/actorContract";
import { ACTIVITIES, localYaw, objectPlaces, seatOn, toLocal, toWorld, worldYaw } from "./actorPlaces";
import { button, el, segmented, slider, textField } from "./actorUi";
import type { createActorEditor, EditSession } from "./actorEditing";
import type { WorldHandle } from "./ActorWorldOverlay";

type Editor = ReturnType<typeof createActorEditor>;

/** Fields of one place. The same ones show in the object's panel and inside a route point. */
export function placeFields(editor: Editor, object: THREE.Object3D, place: ActorPlace): HTMLElement[] {
	const all = objectPlaces(object);
	const withChange = (change: Partial<ActorPlace>) => objectPlaces(object).map((item) => (item.id === place.id ? { ...item, ...change } : item));
	const degrees = Math.round(((worldYaw(object, place.yaw) * 180) / Math.PI + 360) % 360);
	let session: EditSession<ActorPlace[]> | null = null;
	return [
		el("label", { class: "va-field" }, el("span", { class: "va-label" }, "Nombre del lugar"),
			textField({ label: "Nombre del lugar", key: `place-name:${place.id}`, value: place.name, max: ACTOR_LIMITS.name, onCommit: (name) => editor.applyPlaceEdit(object, "Cambiar nombre del lugar", withChange({ name })) })),
		segmented("Actividad", place.activity, ACTIVITIES, (activity) => editor.applyPlaceEdit(object, "Cambiar actividad del lugar", withChange({ activity }))),
		slider({
			label: "Hacia dónde mira", min: 0, max: 360, step: 5, value: degrees, format: (value) => `${value}°`,
			onInput: (value) => { session ??= editor.beginPlaceEdit(object, "Girar lugar"); session.preview(withChange({ yaw: localYaw(object, (value * Math.PI) / 180) })); },
			onCommit: () => { session?.commit(); session = null; },
		}),
		segmented("Cómo lo usa", place.seat ? "sit" : "stand", [{ id: "stand", label: "De pie" }, { id: "sit", label: "Sentado" }], (how) => {
			if ((how === "sit") !== !!place.seat) editor.applyPlaceEdit(object, how === "sit" ? "Usar sentado" : "Usar de pie", withChange(how === "sit" ? seatOn(object, place) : { seat: undefined }));
		}),
		el("span", { class: "va-hint" }, "Arrastrá en el mapa los marcadores amarillos: por dónde llega y dónde se para («Usa»). El lugar se mueve junto con el objeto."),
		all.length > 0 && !place.enabled ? el("div", { class: "va-note warn" }, "Este lugar está apagado: nadie lo usa.") : null,
		button(place.enabled ? "Apagar este lugar" : "Encender este lugar", () => editor.applyPlaceEdit(object, place.enabled ? "Apagar lugar" : "Encender lugar", withChange({ enabled: !place.enabled })), { key: `place-on:${place.id}` }),
	].filter((node): node is HTMLElement => !!node);
}

/** Draggable "Llega" and "Usa" markers of one place. */
export function placeHandles(editor: Editor, object: THREE.Object3D, place: ActorPlace, sessions: Map<string, EditSession<ActorPlace[]>>, onDragState: (dragging: boolean) => void, withApproach = true): WorldHandle[] {
	const drag = (key: "approach" | "use" | "seat", label: string) => (point: THREE.Vector3, done: boolean) => {
		const id = `${object.userData.uuid}:${place.id}:${key}`;
		let session = sessions.get(id);
		if (!session) { session = editor.beginPlaceEdit(object, label); sessions.set(id, session); onDragState(true); }
		session.preview(objectPlaces(object).map((item) => (item.id === place.id ? { ...item, [key]: toLocal(object, point) } : item)));
		if (done) { sessions.delete(id); onDragState(false); session.commit(); }
	};
	const base = `${object.userData.uuid}:${place.id}`;
	return [
		...(place.seat ? [{ id: `${base}:seat`, text: "Asiento", title: `Donde se sienta en «${place.name}». Arrastralo para moverlo.`, kind: "use" as const, at: toWorld(object, place.seat),
			onDrag: (point: THREE.Vector3, done: boolean) => drag("seat", "Mover asiento")(point.clone().setY(toWorld(object, place.seat!).y), done) }] : []),
		...(withApproach ? [{ id: `${base}:approach`, text: "Llega", title: `Donde llega a «${place.name}». Arrastralo para moverlo.`, kind: "use" as const, at: toWorld(object, place.approach), onDrag: drag("approach", "Mover llegada al lugar") }] : []),
		{ id: `${base}:use`, text: "Usa", title: `Donde se para para usar «${place.name}». Arrastralo para moverlo.`, kind: "use" as const, at: toWorld(object, place.use), onDrag: drag("use", "Mover punto de uso") },
	];
}
