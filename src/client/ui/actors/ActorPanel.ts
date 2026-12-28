import type * as THREE from "three";
import { ACTOR_LIMITS, ACTOR_OBJECT_TYPE, normalizeActor, type ActorDefinition } from "../../../../server/shared/actorContract";
import { createActorEditor, type EditSession } from "./actorEditing";
import { ActorPortrait } from "./ActorPortrait";
import { ActorCharacterTab } from "./ActorCharacterTab";
import { ActorRoutineTab } from "./ActorRoutineTab";
import { ActorTalkTab } from "./ActorTalkTab";
import { placeFields, placeHandles } from "./ActorPlacePanel";
import { ActorWorldOverlay } from "./ActorWorldOverlay";
import { objectPlaces, toWorld, worldYaw } from "./actorPlaces";
import { ActorStudioSections, STUDIO_SECTIONS } from "./studio/ActorStudioSections";
import { button, el, icon, ensureActorStyles, rerender, textField } from "./actorUi";

export interface ActorPanelTab {
	readonly id: string;
	readonly label: string;
	/** `section` is one of the parts Actors Studio shows on its own. */
	render(section?: string): (HTMLElement | null)[];
	/** Markers and lines on the map while this actor is selected. */
	syncWorld?(): void;
	update?(dt: number): void;
	/** The panel closed or another actor was selected. */
	reset?(): void;
	dispose?(): void;
}
export interface ActorPanelContext {
	readonly game: any;
	readonly object: any;
	readonly definition: ActorDefinition;
	readonly portrait: ActorPortrait;
	readonly overlay: ActorWorldOverlay;
	readonly editor: ReturnType<typeof createActorEditor>;
	readonly activeTab: string;
	/** One undoable change. */
	edit(label: string, next: ActorDefinition): void;
	/** A drag: live while it lasts, one undo step at the end. Opens on the first movement. */
	lazySession(label: string): { preview(next: ActorDefinition): void; commit(): void; cancel(): void };
	refresh(): void;
	openTab(id: string): void;
	readonly size: ActorPanelSize;
	setSize(size: ActorPanelSize): void;
	/** Keeps the controls as they are while something is being dragged. */
	holdPanel(hold: boolean): void;
	scrollTo(key: string): void;
}

export type ActorPanelSize = "compact" | "expanded" | "collapsed";

/** Everything about one character in one place: Personaje, Rutina and Conversación. */
export class ActorPanel implements ActorPanelContext {
	object: any = null;
	definition: ActorDefinition = normalizeActor(null);
	private root = el("aside", { attrs: { id: "viper-actor-panel", "aria-label": "Personaje" } });
	private head = el("div", { class: "va-head" });
	private currentSize: ActorPanelSize = "compact";
	private previousSize: "compact" | "expanded" = "compact";
	private expandButton = button("Expandir panel", () => this.setSize(this.currentSize === "expanded" ? "compact" : "expanded"), { icon: "maximize", iconOnly: true, class: "va-expand ghost" });
	private collapseButton = button("Contraer panel", () => this.setSize(this.currentSize === "collapsed" ? this.previousSize : "collapsed"), { icon: "arrow-right", iconOnly: true, class: "va-collapse ghost" });
	private resize = () => this.updatePanelSpace();
	private nameSlot = el("div");
	private status = el("div", { class: "va-status", attrs: { role: "status" } });
	private tabBar = el("div", { class: "va-tabs", attrs: { role: "tablist" } });
	private body = el("div", { class: "va-body" });
	private foot = el("div", { class: "va-foot" });
	private tabs: ActorPanelTab[];
	private active = "character";
	private portraitView: ActorPortrait | null = null;
	private dragging = false;
	readonly editor: ReturnType<typeof createActorEditor>;
	readonly overlay: ActorWorldOverlay;
	private placeSessions = new Map();
	private warnings = el("div", { class: "va-warnings", attrs: { "aria-live": "polite" } });
	private stopListening: () => void;
	private routine: ActorRoutineTab;
	private talk: ActorTalkTab;
	private studioSections: ActorStudioSections;
	private docked = false;
	/** Actors Studio keeps its list and its sequence bar in step with this panel. */
	onRefresh: (() => void) | null = null;

	constructor(readonly game: any) {
		ensureActorStyles();
		this.editor = createActorEditor(game);
		this.overlay = new ActorWorldOverlay(game);
		this.routine = new ActorRoutineTab(this);
		this.talk = new ActorTalkTab(this);
		this.tabs = [new ActorCharacterTab(this), this.routine, this.talk];
		this.studioSections = new ActorStudioSections(this, (pointId, actionId) => this.showRoutine(pointId, actionId), () => this.pickPlace());
		this.head.append(this.status, this.nameSlot, this.expandButton, this.collapseButton, button("Cerrar", () => game.editorSelection?.clear("scene"), { icon: "x", iconOnly: true, class: "va-close ghost" }));
		this.root.append(this.head, el("div", { class: "va-studio" }, button("Abrir Actors Studio", () => this.game.actorStudio?.open(this.object?.userData.uuid), { icon: "maximize", class: "wide", title: "Dirigir a pantalla completa, con cámara libre" })), this.tabBar, this.body, this.warnings, this.foot);
		for (const control of [this.expandButton, this.collapseButton]) control.addEventListener("pointerdown", (event) => event.preventDefault());
		// Editor shortcuts (Delete, C, H…) act on the scene: they must not fire from a focused panel button.
		this.root.addEventListener("keydown", (event) => this.onKeyDown(event));
		this.root.addEventListener("pointerdown", (event) => this.keepClick(event), true);
		document.body.append(this.root);
		this.root.dataset.size = "compact";
		window.addEventListener("resize", this.resize);
		this.stopListening = game.actorSystem.onPreviewChange(() => this.refreshPreview());
	}
	/**
	 * Leaving a text field saves it and redraws the controls between the press and the release of the pointer, so
	 * the browser never sees a click on the button that was there. Press its replacement, which has the new data.
	 */
	private keepClick(event: PointerEvent) {
		const pressed = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
		if (!pressed || event.button !== 0) return;
		const { key } = pressed.dataset, label = pressed.getAttribute("aria-label") ?? pressed.textContent;
		const release = (up: PointerEvent) => {
			window.removeEventListener("pointercancel", cancel, true);
			if (pressed.isConnected) return;
			const under = document.elementFromPoint(up.clientX, up.clientY)?.closest<HTMLButtonElement>("button");
			const next = key ? this.root.querySelector<HTMLButtonElement>(`button[data-key="${CSS.escape(key)}"]`) : under && this.root.contains(under) && (under.getAttribute("aria-label") ?? under.textContent) === label ? under : null;
			if (next && !next.disabled) setTimeout(() => next.isConnected && next.click());
		};
		const cancel = () => window.removeEventListener("pointerup", release, true);
		window.addEventListener("pointerup", release, { capture: true, once: true });
		window.addEventListener("pointercancel", cancel, { capture: true, once: true });
	}
	get isOpen() { return !!this.object; }
	get activeTab() { return this.active; }
	get size(): ActorPanelSize { return this.isOpen && !this.isActor ? "compact" : this.currentSize; }
	setSize(size: ActorPanelSize) {
		if (this.docked || (this.isOpen && !this.isActor) || !["compact", "expanded", "collapsed"].includes(size)) return;
		if (size === "collapsed" && this.currentSize !== "collapsed") this.previousSize = this.currentSize;
		if (size === "collapsed" && this.root.contains(document.activeElement) && document.activeElement !== this.collapseButton) {
			const dragging = this.dragging;
			this.dragging = true;
			this.collapseButton.focus();
			this.dragging = dragging;
		}
		this.currentSize = size;
		this.applySize();
	}
	private applySize() {
		const size = this.size;
		this.root.dataset.size = this.docked ? "docked" : size;
		const expandLabel = size === "expanded" ? "Tamaño normal" : "Expandir panel";
		const collapseLabel = size === "collapsed" ? "Abrir panel" : "Contraer panel";
		this.expandButton.title = expandLabel; this.expandButton.setAttribute("aria-label", expandLabel);
		this.collapseButton.title = collapseLabel; this.collapseButton.setAttribute("aria-label", collapseLabel);
		this.updatePanelSpace();
	}
	private updatePanelSpace() {
		const width = this.docked || !this.isOpen || window.innerWidth <= 760 ? 0 : this.root.getBoundingClientRect().width + 12;
		document.body.style.setProperty("--va-panel", `${width}px`);
	}
	private get isActor() { return this.object?.userData.mapObjectType === ACTOR_OBJECT_TYPE; }
	get portrait(): ActorPortrait {
		if (!this.portraitView) {
			this.portraitView = new ActorPortrait(this.game);
			this.portraitView.onCapabilities = () => this.refresh();
			this.head.prepend(this.portraitView.canvas);
		}
		return this.portraitView;
	}

	/** Follows the editor selection: opens for an actor or an object with places, closes for anything else. */
	select(object: any) {
		if (object?.userData?.mapObjectType !== ACTOR_OBJECT_TYPE && !objectPlaces(object).length) { this.close(); return; }
		if (this.object !== object) {
			if (this.object?.userData.uuid !== object.userData.uuid) { this.game.actorSystem.stopPreview(); this.overlay.clear(); for (const tab of this.tabs) tab.reset?.(); this.body.scrollTop = 0; }
			this.object = object;
		}
		this.root.classList.add("open");
		document.body.classList.add("viper-actor-open");
		this.applySize();
		this.refresh();
	}
	close() {
		if (!this.object) return;
		if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
		this.object = null;
		this.root.classList.remove("open");
		document.body.classList.remove("viper-actor-open", "viper-actor-behind");
		this.updatePanelSpace();
		this.overlay.clear();
		this.placeSessions.clear();
		this.dragging = false;
		this.portraitView?.pause();
		for (const tab of this.tabs) tab.reset?.();
		this.game.actorSystem.stopPreview();
	}
	/** Someone changed an actor: this panel, undo, or another creator in the room. */
	actorChanged(uuid: string) { void uuid; this.refresh(); }
	/** Every frame while editing. */
	update(dt: number) {
		if (!this.object) return;
		if (this.isActor && this.game.actorSystem.previewState.status === "stopped") for (const tab of this.tabs) tab.update?.(dt);
		// The construction menu takes the whole screen: this panel waits behind it.
		document.body.classList.toggle("viper-actor-behind", !!this.game.constructionMenu?.isVisible);
		this.overlay.project();
		// A clean stage while trying: the gizmo comes back with "Detener".
		const helper = this.game.objectInspector?.transformGizmo?.helper;
		if (helper && this.isActor && this.game.actorSystem.previewState.status !== "stopped") helper.visible = false;
	}
	holdPanel(hold: boolean) { this.dragging = hold; }
	scrollTo(key: string) { this.body.querySelector(`[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" }); }

	edit(label: string, next: ActorDefinition) { this.editor.applyActorEdit(this.object, label, next); }
	lazySession(label: string) {
		let session: ReturnType<typeof this.editor.beginActorEdit> | null = null;
		const end = (how: "commit" | "cancel") => { this.dragging = false; session?.[how](); session = null; this.refresh(); };
		return {
			preview: (next: ActorDefinition) => { this.dragging = true; session ??= this.editor.beginActorEdit(this.object, label); session.preview(next); },
			commit: () => end("commit"),
			cancel: () => end("cancel"),
		};
	}
	// ---- inside Actors Studio ----
	/** The same panel, inside the Studio's inspector or back in its corner. */
	dock(host: HTMLElement | null) {
		this.docked = !!host;
		if (host) host.prepend(this.root); else document.body.append(this.root);
		if (!this.quickTabs.has(this.active)) this.active = host ? "character" : this.active === "reactions" ? "talk" : this.active === "shots" || this.active === "places" ? "routine" : "character";
		this.applySize();
		this.refresh();
	}
	private quickTabs = new Set(["character", "routine", "talk"]);
	get routineFocus() { return this.routine.focus; }
	showRoutine(pointId: string | null, actionId: string | null) { this.routine.show(pointId, actionId); }
	showConversation(conversationId: string, nodeId: string) { this.talk.show(conversationId); this.scrollTo(`node:${nodeId}`); }
	setRoutine(id: string) { this.routine.setRoutine(id); }
	get routePoints(): THREE.Vector3[] { return this.routine.routePoints; }
	drawRoute() { this.openTab("routine"); if (this.docked) { this.routine.drawFree(); this.refresh(); } else this.routine.draw(); }
	/** Drawing a route from inside Actors Studio, also while it waits for another click. */
	get drawing() { return this.routine.drawing; }
	pickPlace() { this.openTab("routine"); this.routine.addPlacePoint(); }
	openRouteView() { this.active = "routine"; this.routine.openDirector(); }
	closeRouteView() { this.routine.closeDirector(); }
	frameRoute() { this.routine.frameRoute(); }

	private scaling: { session: EditSession<ActorDefinition>; from: ActorDefinition } | null = null;
	/** The scale handles of the map change the same size as the slider, live and as one step of the history. */
	scaleBy(object: any, factor: number, done: boolean) {
		const from = this.scaling?.from ?? normalizeActor(object.userData.logicProperties?.actor);
		this.scaling ??= { from, session: this.editor.beginActorEdit(object, "Cambiar tamaño") };
		const { scaleMin, scaleMax } = ACTOR_LIMITS;
		this.scaling.session.preview({ ...from, scale: Math.min(scaleMax, Math.max(scaleMin, Math.round(from.scale * Math.max(0, factor) * 100) / 100)) });
		if (done) { this.scaling.session.commit(); this.scaling = null; }
	}

	openTab(id: string) { this.active = id; this.body.scrollTop = 0; this.refresh(); }

	refresh() {
		if (!this.object) { this.onRefresh?.(); return; }
		this.head.hidden = !this.isActor;
		if (!this.isActor) { this.refreshPlaces(); return; }
		this.definition = normalizeActor(this.object.userData.logicProperties?.actor);
		this.portrait.show(this.definition);
		for (const tab of this.tabs) tab.syncWorld?.();
		// Rebuilding the controls in the middle of a drag would take the slider away from the pointer.
		if (this.dragging) return;
		rerender(this.nameSlot, () => {
			const input = textField({ label: "Nombre del personaje", key: "name", value: this.definition.name, max: ACTOR_LIMITS.name, onCommit: (name) => this.edit("Cambiar nombre", { ...this.definition, name }) });
			input.classList.add("va-name");
			return [input];
		});
		this.tabBar.hidden = this.tabs.length < 2;
		this.tabBar.style.display = this.tabs.length < 2 ? "none" : "";
		rerender(this.tabBar, () => (this.docked ? STUDIO_SECTIONS : this.tabs).map((tab) => el("button", { key: tab.id, class: tab.id === this.active ? "on" : "", attrs: { role: "tab", "aria-selected": String(tab.id === this.active) }, on: { click: () => this.openTab(tab.id) } }, "icon" in tab && icon(tab.icon, 16), tab.label)));
		rerender(this.body, () => this.content());
		this.refreshPreview();
		this.onRefresh?.();
	}
	private content(): (HTMLElement | null)[] {
		if (this.docked) {
			if (this.active === "places" || this.active === "shots") return this.studioSections.render(this.active);
			const section = STUDIO_SECTIONS.find((item) => item.id === this.active) ?? STUDIO_SECTIONS[0]!;
			return this.tabs.find((tab) => tab.id === section.tab)!.render(section.id);
		}
		return (this.tabs.find((tab) => tab.id === this.active) ?? this.tabs[0]!).render();
	}
	/** An object of the map that has places: its places instead of a character. */
	private refreshPlaces() {
		const { object, editor } = this, places = objectPlaces(object);
		if (!places.length) { this.close(); return; }
		this.portraitView?.pause();
		this.overlay.setHandles(places.flatMap((place) => placeHandles(editor, object, place, this.placeSessions, (on) => this.holdPanel(on))));
		this.overlay.setLines(places.map((place) => ({ id: place.id, ok: true, path: [toWorld(object, place.approach), toWorld(object, place.use)] })));
		this.overlay.setFacing(toWorld(object, places[0]!.use), worldYaw(object, places[0]!.yaw));
		if (this.dragging) return;
		this.tabBar.style.display = "none";
		this.warnings.replaceChildren();
		rerender(this.body, () => [
			el("div", { class: "va-row" }, el("h3", { class: "va-h", attrs: { style: "flex:1" } }, places.length > 1 ? "Lugares de actividad" : "Lugar de actividad"),
				button("Cerrar", () => this.game.editorSelection?.clear("scene"), { icon: "x", iconOnly: true, class: "ghost", key: "place-close" })),
			...places.map((place) => el("div", { class: "va-card" }, el("div", { class: "va-fields" }, ...placeFields(editor, object, place),
				button("Quitar este lugar", () => editor.applyPlaceEdit(object, "Quitar lugar", places.filter((item) => item.id !== place.id)), { icon: "trash", class: "danger", key: `place-del:${place.id}` })))),
		]);
		rerender(this.foot, () => [el("span", { class: "va-spacer" }), ...this.historyButtons()]);
	}
	private historyButtons() {
		const { editorHistory } = this.game;
		return [
			button("Deshacer", () => this.step("undo"), { icon: "undo", iconOnly: true, key: "undo", disabled: !editorHistory.canUndo() }),
			button("Rehacer", () => this.step("redo"), { icon: "redo", iconOnly: true, key: "redo", disabled: !editorHistory.canRedo() }),
		];
	}
	private refreshPreview() {
		if (!this.object || !this.isActor) return;
		const { status } = this.game.actorSystem.previewState;
		if (status !== this.shownStatus) {
			this.shownStatus = status;
			for (const tab of this.tabs) tab.syncWorld?.();
			if (status === "stopped") this.game.interaction?.sync();
		}
		const { actorSystem } = this.game;
		const state = actorSystem.previewState, running = state.status !== "stopped";
		const idle = this.definition.gait === "still" ? "Quieto en su lugar" : "Listo para probar";
		this.status.dataset.state = running && /bloqueado|Sin suelo/.test(state.label) ? "warn" : state.status;
		this.status.replaceChildren(el("i"), el("span", {}, running ? `${state.status === "paused" ? "En pausa" : state.isolated ? "Solo la rutina" : "Probando"} · ${state.label}` : idle));
		rerender(this.foot, () => [
			!running && button("Probar", () => actorSystem.startPreview(this.object.userData.uuid), { icon: "play", class: "primary", key: "play" }),
			// Only when something could cut in: a routine nobody interrupts has nothing to isolate.
			(!running || !state.isolated) && this.definition.routines.some((routine) => routine.points.length) && this.definition.reactions.some((reaction) => reaction.trigger === "near" || reaction.trigger === "signal")
				&& button("Solo la rutina", () => actorSystem.startPreview(this.object.userData.uuid, true), { key: "play-isolated", title: "Prueba la rutina sin que nadie se acerque ni lleguen señales" }),
			state.status === "playing" && button("Pausar", () => actorSystem.pausePreview(), { icon: "pause", class: "primary", key: "play" }),
			state.status === "paused" && button("Seguir", () => actorSystem.resumePreview(), { icon: "play", class: "primary", key: "play" }),
			running && button("Reiniciar", () => actorSystem.restartPreview(), { icon: "rotate-ccw", iconOnly: true, key: "restart" }),
			running && button("Detener", () => actorSystem.stopPreview(), { icon: "stop", iconOnly: true, key: "stop" }),
			el("span", { class: "va-spacer" }),
			...this.historyButtons(),
		]);
		const lines = state.uuid === this.object.userData.uuid ? state.log.filter((line: any) => line.level !== "info").slice(-2) : [];
		this.warnings.replaceChildren(...lines.map((line: any) => el("div", { class: `va-note${line.level === "warn" ? " warn" : ""}` }, line.text)));
		// The card of what the actor is doing right now lights up.
		const at = actorSystem.previewAt(), key = at && `${at.pointId}:${at.actionId}`;
		if (key !== this.shownStep) { this.shownStep = key; if (this.active === "routine" && !this.dragging) rerender(this.body, () => this.tabs.find((tab) => tab.id === "routine")!.render()); }
	}
	private shownStatus = "stopped";
	private shownStep: string | null = null;
	private step(direction: "undo" | "redo") { this.game.editorHistory[direction](); this.game.editorExplorer?.renderTree?.(); this.refresh(); }
	private onKeyDown(event: KeyboardEvent) {
		const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement).tagName);
		if ((event.ctrlKey || event.metaKey) && !typing && /^[zy]$/i.test(event.key)) {
			event.preventDefault();
			this.step(event.shiftKey || event.key.toLowerCase() === "y" ? "redo" : "undo");
		}
		if (event.key !== "Escape") event.stopPropagation();
	}
	dispose() {
		this.stopListening();
		for (const tab of this.tabs) tab.dispose?.();
		this.portraitView?.dispose();
		this.overlay.dispose();
		document.body.classList.remove("viper-actor-open", "viper-actor-behind");
		this.root.remove();
		this.object = null;
	}
}
