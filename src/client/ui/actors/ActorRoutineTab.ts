import { liftLandings, liftOf, nearestLanding } from "../../utils/Lifts";
import * as THREE from "three";
import { ACTOR_LIMITS, MAIN_ROUTINE_ID, findActorIssues, ownPointAt, ownPoints, type ActorAction, type ActorDefinition, type ActorPlace, type ActorRoutePoint, type ActorRoutine } from "../../../../server/shared/actorContract";
import { ActorAutoRoute } from "./ActorAutoRoute";
import { pickFloor } from "../../actors/actorPath";
import { findEmote } from "../../character/emotes/emoteConfig";
import type { ActorPanelContext, ActorPanelTab } from "./ActorPanel";
import { emotePicker } from "./ActorCharacterTab";
import { placeFields, placeHandles } from "./ActorPlacePanel";
import { ACTION_INFO, describeAction } from "./actorDescribe";
import type { EditSession } from "./actorEditing";
import { createPlace, objectPlaces, toWorld, worldYaw } from "./actorPlaces";
import { pointExit, pointSpot, RouteChecker, routeLegs, type RouteLeg } from "./actorRoute";
import { addAction, addPoint, addRoutine, duplicateAction, movePoint, removeAction, removePoint, removeRoutine, reorderAction, reorderPoint, setPointStop, dropCorners, hasCorners, neighbours, updateAction, updateRoutine } from "./actorRouteEdit";
import { mapSignals } from "./actorSignals";
import { shotFields } from "./ActorShotFields";
import { button, el, field, icon, segmented, select, slider, textField } from "./actorUi";
import type { WorldHandle, WorldLine, WorldPick } from "./ActorWorldOverlay";

const RECHECK_SECONDS = 0.15;

export function signalField(game: any, key: string, value: string, onCommit: (value: string) => void): HTMLElement {
	const listId = `va-signals-${key.replace(/\W/g, "")}`;
	const input = textField({ label: "Señal", key, value, max: ACTOR_LIMITS.signal, placeholder: "Por ejemplo: puerta_abierta", onCommit });
	input.setAttribute("list", listId);
	return el("div", { class: "va-field" }, el("span", { class: "va-label" }, "Señal"), input,
		el("datalist", { attrs: { id: listId } }, ...mapSignals(game).map((name) => el("option", { attrs: { value: name } }))),
		el("span", { class: "va-hint" }, "Los objetos del mapa que escuchan esta señal reaccionan."));
}

/** The route on the map and the cards that say what the character does along it. */
export class ActorRoutineTab implements ActorPanelTab {
	readonly id = "routine";
	readonly label = "Rutina";
	private routineId: string = MAIN_ROUTINE_ID;
	private pointId: string | null = null;
	private actionId: string | null = null;
	private menuFor: string | null = null;
	private notice = "";
	private checker: RouteChecker;
	private legs: RouteLeg[] = [];
	private sinceCheck = 0;
	private routeSession: EditSession<ActorDefinition> | null = null;
	private placeSessions = new Map<string, EditSession<ActorPlace[]>>();
	/** Something else is asking for a click on the map; the view from above waits for it. */
	private otherPick = false;
	routeStatus: { text: string; tone: "busy" | "error" } | null = null;
	private autoRoute: ActorAutoRoute;
	cancelPlanning() { this.autoRoute.cancel(); }
	sendTo(at: THREE.Vector3) { this.autoRoute.enqueue(at, undefined, true); }
	strollAround(at: THREE.Vector3) { this.autoRoute.strollAround(at); }
	/** Nothing of the route is being moved, looked for or tried out. */
	private get quiet() { return !this.routeSession && !this.placeSessions.size && this.ctx.game.actorSystem.previewState.status === "stopped" && !this.ctx.game.actorStudio?.navigating; }
	private homeMoved = false;

	constructor(private ctx: ActorPanelContext) {
		this.checker = new RouteChecker(ctx.game.world);
		this.autoRoute = new ActorAutoRoute({
			world: this.ctx.game.world, automatic: () => this.ctx.routeAuto, definition: () => this.ctx.definition, routine: () => this.routine,
			home: () => this.ctx.object.position, spot: point => pointSpot(point, this.findObject)?.at ?? null, exit: point => pointExit(point, this.findObject),
			edit: (label, next) => this.edit(label, next), extendLastEdit: () => this.ctx.editor.extendActorEdit(this.ctx.object), now: () => performance.now(),
			status: status => { const changed = this.routeStatus?.text !== status?.text || this.routeStatus?.tone !== status?.tone; this.routeStatus = status; this.ctx.overlay.setPickStatus(status?.text ?? null, status?.tone === "error"); if (changed && this.ctx.object) this.ctx.refresh(); },
			preview: (at, plan) => this.ctx.overlay.setRoutePreview(at, plan, this.ctx.definition.speed),
		});
	}

	private get routine(): ActorRoutine {
		const { routines } = this.ctx.definition;
		return routines.find((item) => item.id === this.routineId) ?? routines.find((item) => item.id === MAIN_ROUTINE_ID)!;
	}
	private findObject = (uuid: string): THREE.Object3D | null => this.ctx.game.sceneManager.scene.children.find((object: any) => object.userData?.uuid === uuid) ?? null;
	private edit(label: string, next: ActorDefinition) { if (next !== this.ctx.definition) this.ctx.edit(label, next); }
	selectPoint(id: string | null) {
		this.pointId = id; this.actionId = null; this.menuFor = null;
		if (this.ctx.activeTab !== this.id) this.ctx.openTab(this.id); else this.ctx.refresh();
		this.ctx.scrollTo(`point:${id}`);
	}
	reset() { this.cancelPlanning(); this.closeDirector(); this.routineId = MAIN_ROUTINE_ID; this.pointId = this.actionId = this.menuFor = null; this.notice = ""; this.checker.clear(); this.routeSession = null; this.placeSessions.clear(); }

	// ---- on the map ----
	syncWorld() {
		const { overlay, definition, object } = this.ctx, { routine } = this, handles: WorldHandle[] = [];
		this.legs = routeLegs(routine, object.position, this.findObject);
		const dragging = !!this.routeSession || this.placeSessions.size > 0;
		const lines: WorldLine[] = this.legs.map((leg) => {
			// While dragging, a plain line keeps up with the pointer; the real walk is checked on release.
			const check = dragging ? { ok: true, path: [leg.from, leg.from.clone().lerp(leg.to, 0.5), leg.to] } : this.checker.get(leg, definition);
			return { id: leg.id, dashed: leg.closing, ok: check.ok, path: check.ok ? check.path : [...check.path, leg.to] };
		});
		let facing: { at: THREE.Vector3; yaw: number } | null = null;
		routine.points.forEach((point, index) => {
			const spot = pointSpot(point, this.findObject);
			if (!spot) return;
			const selected = point.id === this.pointId, number = String(ownPointAt(routine, index)!.number);
			handles.push({
				id: `point:${point.id}`, at: spot.at, selected,
				text: point.auto ? "" : spot.place ? `${number} ${spot.place.name}` : number,
				kind: point.auto ? "auto" : spot.place ? "place" : point.stop ? "stop" : "pass",
				title: point.auto ? "Curva automática. Arrastrala para que pase por otro lado." : spot.place ? `Punto ${number}: ${spot.place.name}. Arrastralo para mover dónde llega.` : `Punto ${number}. Arrastralo para moverlo, Supr para borrarlo.`,
				onPick: () => this.selectPoint(point.id),
				onDelete: () => this.deletePoint(point.id),
				onDrag: spot.object && spot.place ? this.dragPlace(point.id, placeHandles(this.ctx.editor, spot.object, spot.place, this.placeSessions, (on) => this.ctx.holdPanel(on))[0]!.onDrag!) : (at, done) => this.dragPoint(point.id, at, done),
			});
			if (selected && spot.object && spot.place) {
				handles.push(...placeHandles(this.ctx.editor, spot.object, spot.place, this.placeSessions, (on) => this.ctx.holdPanel(on), false));
				facing = { at: toWorld(spot.object, spot.place.use), yaw: worldYaw(spot.object, spot.place.yaw) };
			}
		});
		if (this.ctx.game.actorSystem.previewState.status !== "stopped") { overlay.setLines(lines); overlay.setHandles([]); overlay.setFacing(null); return; }
		if (!dragging && !overlay.busyPicking) for (const leg of this.legs) {
			if (leg.insertAt === null || leg.from.distanceTo(leg.to) < ((routine.points[leg.insertAt]?.auto || routine.points[leg.insertAt - 1]?.auto) ? 3 : 1.5) || (leg.insertAt === 0 && !routine.points.length)) continue;
			// Halfway along what can be walked, so a new point lands on the floor and never on top of the wall.
			const { path } = this.checker.get(leg, definition), middle = path[Math.floor(path.length / 2)]!.clone();
			handles.push({ id: `insert:${leg.id}`, text: "+", title: `Agregar un punto entre ${leg.label.replace(" → ", " y ")}`, kind: "insert", at: middle, onPick: () => this.insertPoint(leg.insertAt!, middle) });
		}
		if (overlay.picking) this.addPlaceTargets(handles, routine);
		overlay.setLines(lines);
		overlay.setHandles(handles);
		overlay.setFacing((facing as { at: THREE.Vector3; yaw: number } | null)?.at ?? null, (facing as { yaw: number } | null)?.yaw);
	}
	/** While drawing, clicking a place links the point to it instead of copying its position. */
	private addPlaceTargets(handles: WorldHandle[], routine: ActorRoutine) {
		for (const object of this.ctx.game.sceneManager.scene.children) for (const place of objectPlaces(object)) {
			if (routine.points.some((point) => point.objectId === object.userData.uuid && point.placeId === place.id)) continue;
			handles.push({ id: `target:${object.userData.uuid}:${place.id}`, text: "+", more: place.name, title: `Agregar «${place.name}» al recorrido`, kind: "target", at: toWorld(object, place.approach), onPick: () => this.autoRoute.enqueue(toWorld(object, place.approach), { objectId: object.userData.uuid, placeId: place.id }) });
		}
	}
	/** One leg at a time, so a wall moved into the route turns it red by itself. */
	update(dt: number) {
		if (!this.quiet) this.autoRoute.cancelPreview();
		this.autoRoute.update();
		// The character itself was moved: the way to the first point starts somewhere else.
		if (this.ctx.game.objectInspector?.transformGizmo?.isInteracting?.()) this.homeMoved = true;
		else if (this.homeMoved) {
			this.homeMoved = false;
			const [first] = ownPoints(this.routine);
			if (first && this.legs[0]?.insertAt === 0 && this.legs[0].from.distanceTo(this.ctx.object.position) > 0.01 && (this.ctx.routeAuto || this.routine.points[0]!.auto)) this.autoRoute.repair([null]);
		}
		if (this.routeSession || this.placeSessions.size || (this.sinceCheck += dt) < RECHECK_SECONDS) return;
		this.sinceCheck = 0;
		if (this.checker.recheckNext(this.legs, this.ctx.definition)) this.ctx.refresh();
	}
	/** Straight stretches while it moves, and the way around things as soon as it is released. */
	private withCorners = false;
	private dragPlace(id: string, drag: (at: THREE.Vector3, done: boolean) => void) {
		return (at: THREE.Vector3, done: boolean) => {
			if (!done) this.autoRoute.cancel();
			drag(at, done);
			if (done && (this.ctx.routeAuto || hasCorners(this.routine, id))) this.autoRoute.repair([id]);
		};
	}
	private dragPoint(id: string, at: THREE.Vector3, done: boolean) {
		if (!this.routeSession) {
			this.autoRoute.cancel();
			this.withCorners = this.ctx.routeAuto || hasCorners(this.routine, id); this.routeSession = this.ctx.editor.beginActorEdit(this.ctx.object, "Mover punto"); this.ctx.holdPanel(true); }
		const session = this.routeSession;
		session.preview(dropCorners(movePoint(this.ctx.definition, this.routine.id, id, { x: at.x, y: at.y, z: at.z }), this.routine.id, id));
		if (!done) return;
		this.routeSession = null; this.pointId = id; this.ctx.holdPanel(false); session.commit();
		if (this.withCorners) this.autoRoute.repair([id]);
	}
	private insertPoint(index: number, middle: THREE.Vector3) {
		const from = middle.clone(); from.y += 0.4;
		const floor = pickFloor(this.ctx.game.world, new THREE.Ray(from, new THREE.Vector3(0, -1, 0)), 3).point ?? middle;
		const before = new Set(this.routine.points.map((point) => point.id));
		this.edit("Insertar punto", addPoint(this.ctx.definition, this.routine.id, { pos: { x: floor.x, y: floor.y, z: floor.z } }, index));
		this.selectPoint(this.routine.points.find((point) => !before.has(point.id))?.id ?? null);
	}
	private deletePoint(id: string) { this.pointId = null; this.change("Borrar punto", removePoint(this.ctx.definition, this.routine.id, id), id); }
	/** An edit of the order of the points, whose new neighbours need a way between them. */
	private change(label: string, next: ActorDefinition, id: string) {
		if (next === this.ctx.definition) return;
		const { routine } = this, repair = this.ctx.routeAuto || hasCorners(routine, id), around = neighbours(routine, id);
		const [first] = ownPoints(routine), ends = routine.mode === "loop" || first?.id === id ? [null, ...[first, ownPoints(routine).at(-1)].map((point) => point!.id)] : [];
		this.edit(label, next);
		if (repair) this.autoRoute.repair([...around, ...ends, ...neighbours(this.routine, id)]);
	}

	// ---- from above ----
	private get director() { return this.ctx.game.actorDirector; }
	routeSpots(): THREE.Vector3[] {
		const { object } = this.ctx;
		return [object.position.clone(), ...this.routine.points.flatMap((point) => { const spot = pointSpot(point, this.findObject); return spot ? [spot.at] : []; })];
	}
	private foldedFrom: ActorPanelContext["size"] | null = null;
	openDirector() {
		const { director } = this;
		if (!director || director.active) return;
		// Something else owns the pointer: say so instead of moving the camera for nothing.
		if (!this.directorDraw()) { this.notice = "Cerrá el menú o la herramienta abierta y volvé a intentar."; this.ctx.refresh(); return; }
		this.notice = "";
		director.onChange = () => this.ctx.overlay.refreshControls();
		if (this.ctx.game.editorExplorer?.isVisible) this.ctx.game.editorExplorer.hide(); // it would cover the bar of this view
		// On a phone the panel covers the map that is about to be drawn on: fold it, and unfold it on the way back.
		this.foldedFrom = window.innerWidth <= 760 && this.ctx.size !== "collapsed" ? this.ctx.size : null;
		if (this.foldedFrom) this.ctx.setSize("collapsed");
		director.open(this.routeSpots(), this.ctx.object.position.y);
		document.body.classList.add("viper-actor-directing");
		this.ctx.game.interaction?.sync();
		this.ctx.overlay.refreshControls();
		this.ctx.refresh();
	}
	closeDirector() {
		if (!this.director?.active) return;
		this.director.onChange = null;
		this.director.close();
		document.body.classList.remove("viper-actor-directing");
		if (this.foldedFrom && this.ctx.size === "collapsed") this.ctx.setSize(this.foldedFrom);
		this.foldedFrom = null;
		this.ctx.overlay.endPick();
		this.ctx.game.interaction?.sync();
		if (this.ctx.object) this.ctx.refresh();
	}
	cancelDrag() { this.routeSession?.cancel(); this.routeSession = null; for (const session of this.placeSessions.values()) session.cancel?.(); this.placeSessions.clear(); this.ctx.holdPanel(false); }
	get studioRoutine() { return this.routine; }
	get selectedPointId() { return this.pointId; }
	selectedPointSpot() { const point = this.routine.points.find((item) => item.id === this.pointId); return point ? pointSpot(point, this.findObject)?.at ?? null : null; }
	/** Choosing furniture in a list while drawing sends the character to use it. */
	private routeToPlaceOf = (object: THREE.Object3D) => {
		const place = objectPlaces(object)[0];
		if (!place) return;
		if (this.routine.points.length >= ACTOR_LIMITS.points) { this.notice = `Una ruta puede tener hasta ${ACTOR_LIMITS.points} puntos.`; this.ctx.refresh(); return; }
		this.autoRoute.enqueue(toWorld(object, place.approach), { objectId: object.userData.uuid, placeId: place.id });
	};
	startStudioRoute() { return this.routeDraw(true); }
	private directorDraw(): boolean { return this.routeDraw(false); }
	private routeDraw(studio: boolean): boolean {
		return this.ctx.overlay.pick({
			free: true, standing: this.ctx.definition.scale,
			onListed: this.routeToPlaceOf,
			hint: studio ? "Clic en el suelo: sumar un punto" : "Hacé clic en el suelo para sumar un punto. Arrastrá los números para moverlos.",
			controls: () => studio ? this.ctx.game.actorStudio?.routeControls() ?? [] : this.directorControls(),
			onHover: (at) => this.autoRoute.hover(this.quiet ? at : null),
			onFloor: (at) => {
				if (this.ctx.game.actorSystem.previewState.status !== "stopped") { this.ctx.game.actorSystem.stopPreview(); return; }
				if (this.routine.points.length >= ACTOR_LIMITS.points) { this.notice = `Una ruta puede tener hasta ${ACTOR_LIMITS.points} puntos.`; this.ctx.refresh(); return; }
				this.autoRoute.enqueue(at);
			},
			onEnd: () => {
				this.autoRoute.cancelPreview();
				if (studio || this.otherPick || !this.director?.active) return;
				// Changing windows ends every gesture; coming back must not lose the view.
				if (!document.hasFocus()) { window.addEventListener("focus", () => setTimeout(() => { if (this.director?.active && !this.ctx.overlay.picking && !this.directorDraw()) this.closeDirector(); }), { once: true }); return; }
				this.closeDirector();
			},
		});
	}
	private directorControls(): HTMLElement[] {
		const { director } = this;
		if (!director?.active) return [];
		const levels = director.levels.length > 1;
		return [
			this.ctx.routeModeControl(),
			segmented("Vista", director.tilt as "top" | "tilted", [{ id: "top", label: "Desde arriba" }, { id: "tilted", label: "Inclinada" }], (tilt) => director.setTilt(tilt)),
			...(levels ? [select({ label: "Planta", key: "director-level", value: String(director.level), choices: director.levels.map((level: { name: string }, i: number) => ({ value: String(i), label: level.name })), onPick: (value) => director.setLevel(Number(value)) })] : []),
			button(director.roofsHidden ? "Mostrar techos" : "Ocultar techos", () => director.setRoofsHidden(!director.roofsHidden), { key: "director-roofs" }),
			button("Ver toda la ruta", () => director.frame(this.routeSpots()), { key: "director-frame" }),
		];
	}
	/** Asks for a click on the map; from above, drawing goes on afterwards. */
	private pickOther(mode: WorldPick): boolean {
		this.otherPick = true;
		const started = this.ctx.overlay.pick({ ...mode, onEnd: () => {
			this.otherPick = false;
			mode.onEnd?.();
			if (this.director?.active) queueMicrotask(() => { if (this.director?.active && !this.ctx.overlay.picking) this.directorDraw(); });
		} });
		if (!started) this.otherPick = false;
		return started;
	}

	draw() {
		if (this.ctx.game.actorStudio?.active) { this.ctx.game.actorStudio.setTool("route"); return; }
		this.pointId = null;
		const started = this.ctx.overlay.pick({
			hint: "Hacé clic en el suelo para marcar por dónde camina. Esc o Listo para terminar.",
			controls: () => [this.ctx.routeModeControl()],
			standing: this.ctx.definition.scale,
			onHover: (at) => this.autoRoute.hover(this.quiet ? at : null),
			onFloor: (at) => {
				if (this.routine.points.length >= ACTOR_LIMITS.points) { this.notice = `Una ruta puede tener hasta ${ACTOR_LIMITS.points} puntos.`; this.ctx.overlay.endPick(); return; }
				this.autoRoute.enqueue(at);
			},
			onListed: this.routeToPlaceOf,
			onEnd: () => { this.autoRoute.cancelPreview(); this.ctx.refresh(); },
		});
		if (!started) this.notice = "Cerrá el menú o la herramienta abierta y volvé a intentar.";
		this.ctx.refresh();
	}
	/** Turns any built object into somewhere to do something, and sends the actor there. */
	private addPlacePoint() {
		this.pickOther({
			hint: "Hacé clic en el objeto que va a usar",
			onObject: (object) => {
				if (object === this.ctx.object || object.userData.mapObjectType === "viper_actor") return;
				this.ctx.overlay.endPick();
				let place = objectPlaces(object)[0];
				if (!place) {
					place = createPlace(object, "work", this.ctx.game.sceneManager.camera.position, (point) => pickFloor(this.ctx.game.world, new THREE.Ray(point.clone().setY(point.y + 0.6), new THREE.Vector3(0, -1, 0)), 6).point?.y ?? null);
					this.ctx.editor.applyPlaceEdit(object, "Crear lugar", [place]);
				}
				const before = new Set(this.routine.points.map((point) => point.id));
				this.edit("Agregar lugar a la ruta", addPoint(this.ctx.definition, this.routine.id, { objectId: object.userData.uuid, placeId: place.id }));
				this.selectPoint(this.routine.points.find((point) => !before.has(point.id))?.id ?? null);
			},
			onEnd: () => this.ctx.refresh(),
		});
		this.ctx.refresh();
	}

	// ---- in the panel ----
	render(): (HTMLElement | null)[] {
		const { definition, game } = this.ctx, { routine } = this;
		const issues = findActorIssues(definition, {
			hasPlace: (objectId, placeId) => { const object = this.findObject(objectId); return !!object && objectPlaces(object).some((place) => place.id === placeId); },
			hasObject: (id) => !!this.findObject(id), hasEmote: (id) => !!findEmote(game, id),
		});
		const blocked = this.legs.map((leg) => ({ leg, check: this.checker.get(leg, definition) })).filter((item) => !item.check.ok);
		const now = game.actorSystem.previewAt();
		return [
			this.routineHeader(),
			this.notice ? el("div", { class: "va-note warn", attrs: { role: "alert" } }, this.notice) : null,
			this.routeStatus ? el("div", { class: `va-note${this.routeStatus.tone === "error" ? " warn" : ""}`, attrs: { role: "status" } }, this.routeStatus.text) : null,
			!routine.points.length ? el("div", { class: "va-note" }, "Dibujá por dónde camina haciendo clic en el suelo, o elegí un objeto para que lo use.") : null,
			definition.gait === "still" && routine.points.length ? el("div", { class: "va-note warn" }, "Está quieto: hace las acciones sin moverse. ", button("Que camine", () => this.edit("Cambiar movilidad", { ...definition, gait: "walk" }))) : null,
			...blocked.map(({ leg, check }) => el("div", { class: "va-note warn" }, leg.label.includes("→") ? `El tramo ${leg.label} ${check.reason}. ` : `En ${leg.label}, ${check.reason}. `, leg.insertAt !== null || leg.closing ? button("Rodear", () => this.autoRoute.reroute(leg.pointId)) : null)),
			...routine.points.flatMap((point, index) => {
				if (!point.auto) return [this.pointCard(point, index, issues, blocked.some((item) => item.leg.pointId === point.id), now)];
				if (index && routine.points[index - 1]?.auto) return [];
				let count = 0; while (routine.points[index + count]?.auto) count++;
				return [el("div", { class: "va-hint va-corners" }, count === 1 ? "Rodea con 1 curva automática" : `Rodea con ${count} curvas automáticas`)];
			}),
			ownPoints(routine).length ? button("Recalcular recorrido", () => this.autoRoute.reroute(), { class: "wide" }) : null,
			(this.director || game.actorStudio?.active) && button(game.actorStudio?.active && game.actorStudio.topRoute ? "Volver a la vista libre" : this.director?.active ? "Volver a la vista normal" : "Editar ruta desde arriba", () => game.actorStudio?.active ? game.actorStudio.toggleTopRoute() : (this.director.active ? this.closeDirector() : this.openDirector()), { icon: "camera", class: `wide ${this.director?.active ? "on" : "primary"}`, key: "director" }),
			!this.director?.active && el("div", { class: "va-row" },
				button(routine.points.length ? "Seguir dibujando" : "Dibujar ruta", () => this.draw(), { icon: "edit", class: "wide", key: "draw" })),
			button("Usar un objeto", () => this.addPlacePoint(), { icon: "box", class: "wide", key: "use-object" }),
		];
	}
	private routineHeader() {
		const { definition } = this.ctx, { routine } = this;
		return el("section", { class: "va-section" },
			el("div", { class: "va-row" },
				definition.routines.length > 1 ? select({ label: "Rutina", key: "routine", value: routine.id, choices: definition.routines.map((item) => ({ value: item.id, label: item.name })), onPick: (id) => { this.routineId = id; this.pointId = null; this.ctx.refresh(); } }) : el("h3", { class: "va-h", attrs: { style: "flex:1" } }, "Recorrido"),
				definition.routines.length < ACTOR_LIMITS.routines && button("Agregar otra rutina", () => {
					const next = addRoutine(definition, `Rutina ${definition.routines.length + 1}`);
					this.routineId = next.routines[next.routines.length - 1]!.id; this.pointId = null;
					this.edit("Agregar rutina", updateRoutine(next, this.routineId, { mode: "once" }));
				}, { icon: "plus", iconOnly: true, key: "add-routine" }),
				routine.id !== MAIN_ROUTINE_ID && button("Borrar esta rutina", () => { this.routineId = MAIN_ROUTINE_ID; this.edit("Borrar rutina", removeRoutine(definition, routine.id)); }, { icon: "trash", iconOnly: true, class: "danger", key: "del-routine" })),
			routine.id !== MAIN_ROUTINE_ID && textField({ label: "Nombre de la rutina", key: "routine-name", value: routine.name, max: ACTOR_LIMITS.name, onCommit: (name) => this.edit("Cambiar nombre de rutina", updateRoutine(definition, routine.id, { name })) }),
			segmented("Repetición", routine.mode, [{ id: "once", label: "Una vez" }, { id: "loop", label: "Repetir" }, { id: "pingpong", label: "Ida y vuelta" }], (mode) => { if (mode === "loop" && ownPoints(routine).length > 1) this.autoRoute.loop(); else this.edit("Cambiar repetición", updateRoutine(definition, routine.id, { mode })); }),
			routine.points.some((point) => point.kind === "place") && field("Si el lugar está ocupado", segmented("Si el lugar está ocupado", routine.busy, [{ id: "wait", label: "Espera su turno" }, { id: "skip", label: "Sigue de largo" }], (busy) => this.edit("Cambiar espera", updateRoutine(definition, routine.id, { busy })))));
	}
	private pointCard(point: ActorRoutePoint, index: number, issues: { path: string; message: string }[], blocked: boolean, now: { routineId: string | null; pointId: string | null; actionId: string | null } | null) {
		const { definition } = this.ctx, { routine } = this, open = point.id === this.pointId;
		const spot = pointSpot(point, this.findObject), path = `routines.${routine.id}.points.${point.id}`;
		const broken = issues.find((issue) => issue.path === path);
		const pending = issues.find((issue) => issue.path.startsWith(`${path}.actions.`));
		const active = now?.routineId === routine.id && now.pointId === point.id;
		const { number } = ownPointAt(routine, index)!;
		const name = point.kind === "place" ? spot?.place?.name ?? "Lugar que ya no existe" : `Punto ${number}`;
		const doing = `${point.stop ? "Al llegar" : "Al pasar"}: ${point.actions.length ? point.actions.map((action) => ACTION_INFO[action.type].label.toLowerCase()).join(", ") : "nada todavía"}`;
		const head = el("button", { key: `point:${point.id}`, class: "va-point-head", attrs: { "aria-expanded": String(open) }, on: { click: () => this.selectPoint(open ? null : point.id) } },
			el("span", { class: `va-num ${broken || blocked || pending ? "bad" : point.kind === "place" ? "place" : point.stop ? "" : "pass"}` }, String(number)),
			el("div", {}, el("b", {}, name), el("small", {}, doing)), icon(open ? "chevron-up" : "chevron-down"));
		if (!open) return el("div", { class: `va-card${active ? " now" : ""}` }, head, (broken ?? pending) && el("div", { class: "va-point-body" }, el("div", { class: "va-note warn" }, (broken ?? pending)!.message)));
		const move = (to: number) => this.change("Reordenar puntos", reorderPoint(definition, routine.id, point.id, to), point.id);
		return el("div", { class: `va-card sel${active ? " now" : ""}` }, head, el("div", { class: "va-point-body" },
			broken && el("div", { class: "va-note warn" }, broken.message),
			el("span", { class: "va-hint" }, point.stop ? "Se detiene, hace estas acciones en orden y sigue." : "Hace esto sin dejar de caminar."),
			segmented(`Punto ${number}`, point.stop ? "stop" : "pass", [{ id: "stop", label: "Al llegar" }, { id: "pass", label: "Al pasar" }], (value) => {
				const { actor, removed } = setPointStop(definition, routine.id, point.id, value === "stop");
				this.notice = removed ? `Al pasar solo puede decir frases o enviar señales: se ${removed === 1 ? "quitó 1 acción" : `quitaron ${removed} acciones`}. Podés deshacer.` : "";
				this.edit("Cambiar al llegar o al pasar", actor);
			}),
			...point.actions.map((action, i) => this.actionCard(point, action, i, issues, now)),
			this.menuFor === point.id ? this.actionMenu(point) : point.actions.length < ACTOR_LIMITS.actionsPerPoint && button("Agregar acción", () => { this.menuFor = point.id; this.ctx.refresh(); this.ctx.scrollTo("menu-end"); }, { icon: "plus", key: `add:${point.id}` }),
			spot?.object && spot.place && el("details", { class: "va-section" }, el("summary", {}, "Ajustar el lugar"), el("div", { class: "va-fields" }, ...placeFields(this.ctx.editor, spot.object, spot.place))),
			el("div", { class: "va-row" },
				button("Mover antes", () => move(number - 2), { icon: "arrow-up", iconOnly: true, disabled: number === 1, key: `up:${point.id}` }),
				button("Mover después", () => move(number), { icon: "arrow-down", iconOnly: true, disabled: number === ownPoints(routine).length, key: `down:${point.id}` }),
				el("span", { class: "va-spacer" }),
				button("Borrar punto", () => this.deletePoint(point.id), { icon: "trash", class: "danger", key: `del:${point.id}` }))));
	}
	private actionMenu(point: ActorRoutePoint) {
		const types = (Object.keys(ACTION_INFO) as ActorAction["type"][]).filter((type) => point.stop || type === "say" || type === "signal");
		return el("div", { class: "va-menu" }, ...types.map((type) => el("button", { key: `new:${type}`, on: { click: () => {
			const before = new Set(point.actions.map((action) => action.id)), next = addAction(this.ctx.definition, this.routine.id, point.id, type);
			this.menuFor = null;
			this.actionId = next.routines.find((item) => item.id === this.routine.id)!.points.find((item) => item.id === point.id)!.actions.find((action) => !before.has(action.id))?.id ?? null;
			this.edit("Agregar acción", next);
			if (type === "ride" && this.actionId) this.takeLift(point.id, this.actionId, this.lifts(point)[0]);
		} } }, el("b", {}, ACTION_INFO[type].label), el("small", {}, ACTION_INFO[type].hint))),
			el("button", { key: "menu-end", on: { click: () => { this.menuFor = null; this.ctx.refresh(); } } }, "Cancelar"));
	}
	private actionCard(point: ActorRoutePoint, action: ActorAction, index: number, issues: { path: string; message: string }[], now: { actionId: string | null } | null) {
		const { definition, game } = this.ctx, { routine } = this, open = action.id === this.actionId;
		const issue = issues.find((item) => item.path.endsWith(`.points.${point.id}.actions.${action.id}`));
		const sentence = describeAction(action, {
			emoteName: (id) => findEmote(game, id)?.name ?? null,
			conversationName: (id) => definition.conversations.find((item) => item.id === id)?.name ?? null,
			routineName: (id) => definition.routines.find((item) => item.id === id)?.name ?? null,
			objectName: (id) => { const object = this.findObject(id); return object ? object.userData.customName || "ese objeto" : null; },
		});
		const move = (to: number) => this.edit("Reordenar acciones", reorderAction(definition, routine.id, point.id, action.id, to));
		return el("div", { class: `va-action${issue ? " bad" : ""}${now?.actionId === action.id ? " now" : ""}` },
			el("div", { class: "va-row" },
				el("button", { key: `action:${action.id}`, attrs: { "aria-expanded": String(open) }, on: { click: () => { this.actionId = open ? null : action.id; this.ctx.refresh(); } } }, sentence),
				button("Subir acción", () => move(index - 1), { icon: "arrow-up", iconOnly: true, class: "ghost", disabled: index === 0, key: `aup:${action.id}` }),
				button("Bajar acción", () => move(index + 1), { icon: "arrow-down", iconOnly: true, class: "ghost", disabled: index === point.actions.length - 1, key: `adown:${action.id}` }),
				button("Quitar acción", () => this.edit("Quitar acción", removeAction(definition, routine.id, point.id, action.id)), { icon: "trash", iconOnly: true, class: "ghost", key: `adel:${action.id}` })),
			open && el("div", { class: "va-fields" }, ...this.actionFields(point, action),
				point.actions.length < ACTOR_LIMITS.actionsPerPoint && button("Duplicar acción", () => this.edit("Duplicar acción", duplicateAction(definition, routine.id, point.id, action.id)), { icon: "copy", key: `acopy:${action.id}` }), issue && el("span", { class: "va-hint" }, issue.message)));
	}
	/** Lifts of the map, nearest first. */
	private lifts(point: ActorRoutePoint): THREE.Object3D[] {
		const at = pointSpot(point, this.findObject)?.at ?? this.ctx.object.position;
		return this.ctx.game.sceneManager.scene.children.filter((object: any) => liftOf(object)).sort((a: THREE.Object3D, b: THREE.Object3D) => a.position.distanceTo(at) - b.position.distanceTo(at));
	}
	/** Links a card to a lift. A plain point goes to its door, which is where it has to be. */
	private takeLift(pointId: string, actionId: string, lift: THREE.Object3D | undefined, stop?: number) {
		const { routine } = this, point = routine.points.find((item) => item.id === pointId), landings = liftLandings(lift);
		if (!lift || !point || !landings.length) return;
		const near = nearestLanding(landings, pointSpot(point, this.findObject)?.at.y ?? 0), { x, y, z } = landings[near]!.landing;
		let next = updateAction(this.ctx.definition, routine.id, pointId, actionId, { objectId: lift.userData.uuid, stop: stop ?? (near === landings.length - 1 ? 0 : near + 1) });
		if (point.kind === "world") next = movePoint(next, routine.id, pointId, { x, y, z });
		this.edit("Tomar el ascensor", next);
		if (this.ctx.routeAuto) this.autoRoute.repair([pointId]);
	}
	private actionFields(point: ActorRoutePoint, action: ActorAction): (HTMLElement | null)[] {
		const { definition, game } = this.ctx, { routine } = this;
		const change = (patch: Parameters<typeof updateAction>[4], from = this.ctx.definition) => updateAction(from, routine.id, point.id, action.id, patch);
		const save = (patch: Parameters<typeof updateAction>[4]) => this.edit("Cambiar acción", change(patch));
		const seconds = (label: string, value: number, max: number, key: "seconds" | "waitSeconds") => {
			const session = this.ctx.lazySession("Cambiar duración");
			return slider({ label, min: 1, max, step: 0.5, value, format: (v) => `${String(v).replace(".", ",")} s`, onInput: (v) => session.preview(change({ [key]: v })), onCommit: () => session.commit() });
		};
		switch (action.type) {
			case "wait": return [seconds("Cuánto espera", action.seconds, 60, "seconds")];
			case "say": return [
				textField({ label: "Frase", key: `say:${action.id}`, value: action.text, max: ACTOR_LIMITS.line, multiline: true, onCommit: (text) => save({ text }) }),
				seconds("Tiempo en pantalla", action.seconds, 20, "seconds")];
			case "emote": return [
				emotePicker(game, action.emoteId, (id) => id && save({ emoteId: id })),
				segmented("Duración", action.seconds === null ? "once" : "time", [{ id: "once", label: "Una vez" }, { id: "time", label: "Durante un tiempo" }], (mode) => save({ seconds: mode === "once" ? null : 4 })),
				action.seconds !== null ? seconds("Cuánto dura", action.seconds, ACTOR_LIMITS.emoteSecondsMax, "seconds") : null];
			case "look": return [
				segmented("Mirar a", action.target, [{ id: "player", label: "Jugador" }, { id: "point", label: "Un punto" }, { id: "object", label: "Un objeto" }], (target) => {
					if (target === "player") { save({ target }); return; }
					this.pickOther(target === "point"
						? { hint: "Hacé clic en el lugar al que tiene que mirar", onFloor: (at) => { this.ctx.overlay.endPick(); save({ target, pos: { x: at.x, y: at.y, z: at.z } }); } }
						: { hint: "Hacé clic en el objeto al que tiene que mirar", onObject: (object) => { this.ctx.overlay.endPick(); save({ target, objectId: object.userData.uuid }); } });
				})];
			case "talk": return [
				definition.conversations.length ? select({ label: "Conversación", key: `talk:${action.id}`, value: action.conversationId, choices: definition.conversations.map((item) => ({ value: item.id, label: item.name })), onPick: (conversationId) => save({ conversationId }) }) : el("div", { class: "va-note" }, "Todavía no escribiste ninguna conversación."),
				button("Ir a Conversación", () => this.ctx.openTab("talk"), { key: `gotalk:${action.id}` }),
				seconds("Cuánto espera a alguien", action.waitSeconds, 60, "waitSeconds")];
			case "shot": return shotFields({ ctx: this.ctx, key: action.id, shot: action.shot, timed: true, pick: (mode) => this.pickOther(mode), session: () => { const session = this.ctx.lazySession("Cambiar toma"); return { preview: (shot) => session.preview(change({ shot })), commit: () => session.commit() }; }, save: (shot) => save({ shot }) });
			case "routine": return definition.routines.length > 1
				? [select({ label: "Rutina", key: `goto:${action.id}`, value: action.routineId, choices: definition.routines.filter((item) => item.id !== routine.id).map((item) => ({ value: item.id, label: item.name })), onPick: (routineId) => save({ routineId }) })]
				: [el("div", { class: "va-note" }, "Creá otra rutina con el botón + de arriba para poder elegirla acá.")];
			case "ride": {
				const lifts = this.lifts(point), landings = liftLandings(this.findObject(action.objectId));
				if (!lifts.length) return [el("div", { class: "va-note" }, "No hay ascensores en el mapa. Insertá uno desde Prefabs.")];
				return [
					lifts.length > 1 || !landings.length ? select({ label: "Ascensor", key: `lift:${action.id}`, value: action.objectId, choices: [...(landings.length ? [] : [{ value: "", label: "Elegí uno" }]), ...lifts.map((lift, i) => ({ value: lift.userData.uuid as string, label: i ? `Ascensor ${i + 1}` : "El más cercano" }))], onPick: (id) => this.takeLift(point.id, action.id, lifts.find((lift) => lift.userData.uuid === id)) }) : null,
					landings.length ? select({ label: "Hasta el piso", key: `stop:${action.id}`, value: String(action.stop), choices: landings.map((_, i) => ({ value: String(i), label: `Piso ${i}` })), onPick: (stop) => this.takeLift(point.id, action.id, this.findObject(action.objectId) ?? undefined, Number(stop)) }) : null];
			}
			case "signal": return [signalField(game, `signal:${action.id}`, action.signal, (signal) => save({ signal }))];
		}
	}
}
