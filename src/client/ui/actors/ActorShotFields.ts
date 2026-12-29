import { ACTOR_LIMITS, type ActorShot } from "../../../../server/shared/actorContract";
import { emotePicker } from "./ActorCharacterTab";
import type { ActorPanelContext } from "./ActorPanel";
import { SHOT_VIEWS } from "./actorDescribe";
import { button, el, field, segmented, select, slider } from "./actorUi";
import type { WorldPick } from "./ActorWorldOverlay";

export interface ShotFieldsOptions {
	ctx: ActorPanelContext;
	key: string;
	shot: ActorShot;
	/** On a route the moment has a duration; in a conversation it lasts as long as its message. */
	timed: boolean;
	pick(mode: WorldPick): boolean;
	save(shot: ActorShot): void;
	session(): { preview(shot: ActorShot): void; commit(): void };
}

const metres = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2).replace(".", ",")} m`;

/** The controls of a camera moment, the same for a point of the route and for a message. */
export function shotFields({ ctx, key, shot, timed, pick, save, session }: ShotFieldsOptions): (HTMLElement | null)[] {
	const { game } = ctx, patch = (change: Partial<ActorShot>) => ({ ...shot, ...change });
	const target = shot.objectId ? game.actorSystem.getObject(shot.objectId) : null;
	const usesObject = shot.view === "object" || shot.view === "actor_pov";
	const range = (label: string, min: number, max: number, step: number, value: number, format: (value: number) => string, change: (value: number) => Partial<ActorShot>) => {
		const live = session();
		return slider({ label, min, max, step, value, format, onInput: (v) => live.preview(patch(change(v))), onCommit: () => live.commit() });
	};
	return [
		select({ label: "Qué muestra la cámara", key: `shot-view:${key}`, value: shot.view, choices: SHOT_VIEWS, onPick: (view) => save(patch({ view: view as ActorShot["view"] })) }),
		usesObject ? el("div", { class: "va-row" },
			button(target ? `${shot.view === "object" ? "Muestra" : "Mira"} «${target.userData.customName || "ese objeto"}»` : shot.view === "object" ? "Elegir el objeto en el mapa" : "Mira al jugador. Elegir un objeto", () => {
				pick({ hint: shot.view === "object" ? "Hacé clic en el objeto que tiene que mostrar la cámara" : "Hacé clic en lo que mira el personaje", onObject: (object) => { ctx.overlay.endPick(); save(patch({ objectId: object.userData.uuid })); } });
			}, { icon: "package", class: "wide", key: `shot-object:${key}` }),
			shot.objectId && shot.view === "actor_pov" && button("Que mire al jugador", () => save(patch({ objectId: "" })), { icon: "close", iconOnly: true, key: `shot-object-clear:${key}` })) : null,
		timed ? range("Cuánto dura", 1, ACTOR_LIMITS.shotSecondsMax, 0.5, shot.seconds, (v) => `${String(v).replace(".", ",")} s`, (seconds) => ({ seconds })) : null,
		segmented("Cómo entra y sale", shot.transition, [{ id: "smooth", label: "Suave" }, { id: "cut", label: "Corte" }], (transition) => save(patch({ transition }))),
		el("details", { class: "va-section", key: `shot-more:${key}` }, el("summary", {}, shot.emoteId ? "Gesto y ajustes (con gesto)" : "Gesto y ajustes"), el("div", { class: "va-fields" },
			field("Gesto durante la toma", emotePicker(game, shot.emoteId, (emoteId) => save(patch({ emoteId })))),
			shot.view === "actor_pov" && range("Altura de los ojos", -ACTOR_LIMITS.eyeOffset, ACTOR_LIMITS.eyeOffset, 0.05, shot.eye.up, metres, (up) => ({ eye: { ...shot.eye, up } })),
			shot.view === "actor_pov" && range("Ojos hacia adelante", -ACTOR_LIMITS.eyeOffset, ACTOR_LIMITS.eyeOffset, 0.05, shot.eye.forward, metres, (forward) => ({ eye: { ...shot.eye, forward } })))),
		button("Ver la toma", () => { game.actorShots?.preview(ctx.object.userData.uuid, timed ? shot : { ...shot, seconds: 3 }); }, { icon: "play", class: "wide", key: `shot-try:${key}` }),
		el("span", { class: "va-hint" }, timed ? "La ve quien esté a menos de 8 m, una vez. Al moverse recupera su cámara." : "Dura lo que dura este mensaje y la ve solo quien conversa."),
	];
}
