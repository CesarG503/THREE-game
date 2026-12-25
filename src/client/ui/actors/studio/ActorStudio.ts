import * as THREE from "three";
import { ACTOR_OBJECT_TYPE } from "../../../../../server/shared/actorContract";
import { getMap, type PlatformMap } from "../../../platform/api";
import { savePlatformMapForRoom } from "../../../platform/mapRuntime";
import type { StudioIconName } from "../../studio/StudioIcons";
import { yawOf } from "../../../actors/ActorBody";
import { objectPlaces } from "../actorPlaces";
import { button, el, icon, rerender } from "../actorUi";
import { ActorSequenceBar } from "./ActorSequenceBar";
import { ActorStudioList } from "./ActorStudioList";
import { ensureActorStudioStyles } from "./actorStudioStyles";
import { StudioCamera, type StudioCameraMode, type StudioPose, type StudioSubject } from "./StudioCamera";

export type StudioTool = "select" | "move" | "rotate" | "scale" | "route" | "places";
export type StudioView = StudioCameraMode | "top";
type Side = "left" | "right" | "bottom";

const TOOLS: { id: StudioTool; label: string; icon: StudioIconName; key: string; title: string }[] = [
	{ id: "select", label: "Elegir", icon: "cursor", key: "1", title: "Elegir personajes" },
	{ id: "move", label: "Mover", icon: "crosshair", key: "2", title: "Mover el personaje" },
	{ id: "rotate", label: "Rotar", icon: "rotate", key: "3", title: "Girar el personaje" },
	{ id: "scale", label: "Escalar", icon: "maximize", key: "4", title: "Cambiar el tamaño" },
	{ id: "route", label: "Rutas", icon: "bezier", key: "5", title: "Dibujar por dónde camina" },
	{ id: "places", label: "Lugares", icon: "home", key: "6", title: "Hacer que use un objeto del mapa" },
];
const VIEWS: { id: StudioView; label: string; icon: StudioIconName; key?: string; title: string }[] = [
	{ id: "free", label: "Libre", icon: "camera", title: "Volar por el mapa" },
	{ id: "orbit", label: "Órbita", icon: "rotate-ccw", key: "O", title: "Girar alrededor del personaje" },
	{ id: "top", label: "Arriba", icon: "layout", key: "T", title: "Ver desde arriba y dibujar la ruta" },
	{ id: "follow", label: "Seguir", icon: "user", key: "G", title: "Acompañar al personaje mientras se mueve" },
	{ id: "pov", label: "Sus ojos", icon: "eye", key: "V", title: "Ver lo que ve el personaje" },
];
const GIZMO: Partial<Record<StudioTool, "translate" | "rotate" | "scale">> = { move: "translate", rotate: "rotate", scale: "scale" };
const GUIDE_KEY = "viper.actorStudio.guideSeen";
const LAYOUT_KEY = "viper.actorStudio.layout";
const NARROW = 900;
const OWN_BODY_ROOM = 6;
/** The camera reads these by itself, after this Studio let them through. */
const CAMERA_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ShiftLeft", "ShiftRight"];
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

const versionOf = (map: PlatformMap | null) => map?.currentVersion?.id ?? map?.currentVersionId ?? null;
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

/**
 * A frame around the real map: same canvas, scene, physics and characters as the editor. It decides who has the camera
 * and the keyboard, and docks the character panel; every edit goes through the editors that panel already uses.
 */
export class ActorStudio {
	readonly camera: StudioCamera;
	/** Whether trying a routine also shows its camera moments. */
	showsShots = true;
	private root: HTMLElement | null = null;
	private list: ActorStudioList | null = null;
	private sequence: ActorSequenceBar | null = null;
	private tool: StudioTool = "select";
	private view: StudioView = "free";
	private dialog: HTMLElement | null = null;
	private toast: { node: HTMLElement; timer: number } | null = null;
	private parts: Record<"tools" | "views" | "edit" | "save" | "play" | "camera" | "guide", HTMLElement> = {} as any;
	private events: AbortController | null = null;
	private slot: number | null = null;
	private focusBefore: HTMLElement | null = null;
	private savedHead: unknown = null;
	private saving = false;
	private saveError = "";
	private unseen: THREE.Object3D[] = [];
	private shown = "";
	private onSaved = () => { this.savedHead = this.game.editorHistory?.head ?? null; this.saveError = ""; };

	constructor(private game: any) {
		this.camera = new StudioCamera(game, {
			subject: () => this.subject(),
			blocked: (event) => !!game.interaction?.isGizmoInteracting(event) || !!game.actorPanel?.overlay.isDragging,
		});
		window.addEventListener("viper:map-saved", this.onSaved);
	}
	get isOpen() { return !!this.root; }
	get usesGizmo() { return !!GIZMO[this.tool] && this.view !== "top" && this.view !== "pov"; }
	/** What the creator is looking at, for "Utilizar este encuadre". */
	cameraPose(): StudioPose { return this.camera.pose(); }
	private get panel() { return this.game.actorPanel; }
	private get object(): any { return this.panel?.object ?? null; }
	private get actorId(): string | null { return this.object?.userData.mapObjectType === ACTOR_OBJECT_TYPE ? this.object.userData.uuid : null; }
	private get unsaved() {
		const { editorHistory } = this.game;
		// An empty history is a map that was just loaded.
		if (!editorHistory?.canUndo() && !editorHistory?.canRedo()) return false;
		return (this.game.editorHistory?.head ?? null) !== this.savedHead;
	}

	private subject(): StudioSubject | null {
		const { object, actorId } = this;
		if (!object) return null;
		const body = actorId && this.game.actorSystem.getBody(actorId);
		if (body) return { position: body.position, yaw: body.yaw, height: body.height, model: body.model };
		const box = new THREE.Box3().setFromObject(object);
		if (box.isEmpty()) return null;
		const position = box.getCenter(new THREE.Vector3()), height = Math.max(0.4, box.max.y - box.min.y);
		position.y = box.min.y;
		return { position, yaw: yawOf(object), height, model: null };
	}

	// ---- open and close ----
	open(uuid?: string) {
		const { game } = this;
		if (this.isOpen || game.gameMode !== "editor" || !this.panel) return;
		if (game.constructionMenu?.logicSystem?.configRuntime?.isPlaying) { game.showToast?.("Detené la partida de prueba para abrir Actors Studio.", "info"); return; }
		if (game.constructionMenu?.isVisible) game.constructionMenu.toggle();
		if (game.editorExplorer?.isVisible) game.editorExplorer.hide();
		if (document.pointerLockElement) document.exitPointerLock?.();
		game.interaction?.cancelGesture();
		this.focusBefore = document.activeElement as HTMLElement | null;
		this.focusBefore?.blur?.();
		// Nothing in hand while directing: a click means the character, not a wall.
		const inventory = game.inventoryManager, empty = inventory?.slots?.findIndex((slot: unknown) => !slot) ?? -1;
		this.slot = inventory?.getCurrentItem?.() && empty >= 0 ? inventory.currentSlotIndex : null;
		if (this.slot !== null) inventory.selectSlot(empty);

		ensureActorStudioStyles();
		this.tool = "select";
		this.view = "free";
		this.shown = "";
		this.build();
		document.body.classList.add("viper-actor-studio-open");
		this.panel.dock(this.root!.querySelector<HTMLElement>(".vas-inspector")!);
		this.panel.onRefresh = () => { this.sequence?.refresh(); this.list?.refresh(); };
		game.inputManager?.reset();
		this.camera.onChange = () => { this.shown = ""; };
		this.camera.open();
		this.applyLayout();
		if (uuid) this.select(uuid);
		game.interaction?.sync();
		this.refreshBars();
	}
	close() {
		if (!this.root) return;
		const { game, panel } = this;
		game.actorShots?.cancel();
		game.actorSystem?.stopPreview();
		panel?.overlay.endPick();
		panel?.closeRouteView();
		if (panel) { panel.onRefresh = null; panel.dock(null); }
		this.camera.onChange = null;
		this.camera.close();
		this.events?.abort();
		this.events = null;
		this.list?.dispose();
		this.sequence?.dispose();
		this.list = this.sequence = null;
		this.hideToast();
		this.dialog = null;
		this.root.remove();
		this.root = null;
		document.body.classList.remove("viper-actor-studio-open");
		for (const side of ["left", "right", "top", "bottom"]) document.body.style.removeProperty(`--vas-${side}`);
		if (game.actorDirector) game.actorDirector.insets = null;
		if (this.slot !== null) game.inventoryManager?.selectSlot(this.slot);
		this.slot = null;
		game.inputManager?.reset();
		game.interaction?.sync();
		if (this.focusBefore?.isConnected) this.focusBefore.focus?.({ preventScroll: true });
		this.focusBefore = null;
	}
	dispose() {
		this.close();
		this.camera.dispose();
		window.removeEventListener("viper:map-saved", this.onSaved);
	}
	requestClose() {
		if (!this.unsaved) { this.close(); return; }
		this.ask("¿Guardar antes de salir?", "Si salís sin guardar, los cambios siguen en el editor, pero se pierden al recargar el mapa.", [
			{ label: "Seguir editando" }, { label: "Salir sin guardar", run: () => this.close() },
			{ label: "Guardar y salir", icon: "save", run: async () => { if (await this.save()) this.close(); } }]);
	}
	/** The last choice is the recommended one. A choice without `run` only closes the question. */
	private ask(title: string, text: string, choices: { label: string; icon?: StudioIconName; run?(): void }[]) {
		if (this.dialog || !this.root) return;
		const done = () => { this.dialog?.remove(); this.dialog = null; };
		const buttons = choices.map(({ label, icon: name, run }, i) => button(label, () => { done(); run?.(); }, { ...(name ? { icon: name } : {}), class: i === choices.length - 1 ? "primary" : i ? "" : "ghost" }));
		this.dialog = el("div", { class: "vas-dialog-back", on: { pointerdown: (event) => { if (event.target === this.dialog) done(); } } },
			el("div", { class: "vas-dialog", attrs: { role: "alertdialog", "aria-modal": "true", "aria-label": title } }, el("h2", {}, title), el("p", {}, text), el("div", { class: "va-row" }, ...buttons)));
		this.root.append(this.dialog);
		buttons.at(-1)!.focus();
	}

	// ---- layout ----
	private build() {
		const slot = (name: keyof ActorStudio["parts"], className = "vas-group") => (this.parts[name] = el("div", { class: className }));
		const handle = (side: "left" | "right", label: string, name: StudioIconName) => button(label, () => this.toggle(side), { icon: name, iconOnly: true, class: `vas-handle ${side}`, attrs: { "data-side": side } });
		this.list = new ActorStudioList(this.game, {
			selected: () => this.object?.userData.uuid ?? null,
			select: (uuid) => this.select(uuid),
			focus: (uuid) => { this.select(uuid); this.focus(); },
			notify: (text, action) => this.notify(text, action),
		});
		this.sequence = new ActorSequenceBar({
			game: this.game, editor: this.panel.editor,
			current: () => this.actorId ? { object: this.object, definition: this.panel.definition, ...this.panel.routineFocus } : null,
			select: (pointId, actionId) => this.panel.showRoutine(pointId, actionId ?? null),
			setRoutine: (id) => this.panel.setRoutine(id),
			drawRoute: () => this.setTool("route"),
		});
		this.root = el("div", { attrs: { id: "viper-actor-studio", role: "region", "aria-label": "Actors Studio" } },
			el("header", { class: "vas-block vas-top" },
				el("div", { class: "vas-brand" }, icon("user", 18), el("b", {}, "Actors Studio")),
				slot("tools"), slot("views"), slot("edit"),
				el("span", { class: "vas-spacer" }), slot("save", "vas-save"),
				button("Guardar", () => void this.save(), { icon: "save", class: "primary", key: "studio-save", title: "Guardar el mapa (Ctrl+S)" }),
				button("Salir", () => this.requestClose(), { icon: "x", title: "Volver al editor (Esc)" })),
			el("aside", { class: "vas-block vas-side", attrs: { "aria-label": "Personajes" } }, this.list.root),
			el("aside", { class: "vas-block vas-inspector", attrs: { "aria-label": "Propiedades" } }, el("p", { class: "vas-empty" }, "Elegí un personaje en la escena o en la lista para dirigirlo.")),
			el("section", { class: "vas-block vas-bottom", attrs: { "aria-label": "Director de rutinas" } }, slot("play", "vas-play"), el("div", { class: "vas-sequence" }, this.sequence.root)),
			handle("left", "Mostrar u ocultar personajes", "layers"), handle("right", "Mostrar u ocultar propiedades", "sliders"),
			slot("camera", "vas-cambar"), slot("guide", "vas-guide"), this.pad());
		const guard = (event: Event) => event.stopPropagation();
		// What happens on a panel stays there: no shortcut, shot or block of the editor hears it.
		// A tool bar never keeps the keyboard: the next Space or W is for the scene. A field left this way still saves.
		this.root.addEventListener("pointerdown", (event) => {
			if (!(event.target as Element).closest("button") || (event.target as Element).closest(".vas-inspector, .vas-sequence, .vas-dialog, .vas-pad")) return;
			event.preventDefault();
			(document.activeElement as HTMLElement | null)?.blur?.();
		});
		for (const type of ["keydown", "pointerdown", "mousedown", "click", "wheel"]) this.root.addEventListener(type, guard);
		this.buildCameraBar();
		this.showGuide(!read(GUIDE_KEY));
		this.events = new AbortController();
		let wide = window.innerWidth > NARROW;
		window.addEventListener("resize", () => {
			const was = wide;
			wide = window.innerWidth > NARROW;
			// Turned into a small window, two sheets would cover everything.
			if (was && !wide) this.root!.dataset.left = this.root!.dataset.right = "off";
			this.applyLayout();
		}, { signal: this.events.signal });
		let layout: any = {};
		try { layout = JSON.parse(read(LAYOUT_KEY) ?? "{}"); } catch { /* damaged value: everything open */ }
		const narrow = window.innerWidth <= NARROW;
		for (const side of ["left", "right", "bottom"] as Side[]) this.root.dataset[side] = narrow || (layout[side] ?? (side === "bottom" && window.innerHeight <= 800 ? "off" : "on")) === "off" ? "off" : "on";
		document.body.append(this.root);
	}
	toggle(side: Side, on = this.root?.dataset[side] === "off") {
		if (!this.root) return;
		this.root.dataset[side] = on ? "on" : "off";
		// On a phone the sheets take turns.
		if (on && window.innerWidth <= NARROW && side !== "bottom") this.root.dataset[side === "left" ? "right" : "left"] = "off";
		if (window.innerWidth > NARROW) write(LAYOUT_KEY, JSON.stringify({ left: this.root.dataset.left, right: this.root.dataset.right, bottom: this.root.dataset.bottom }));
		this.applyLayout();
	}
	private toggleAll() {
		const { root } = this, hide = (["left", "right", "bottom"] as Side[]).some((side) => root!.dataset[side] !== "off");
		for (const side of ["left", "right", "bottom"] as Side[]) root!.dataset[side] = hide || (window.innerWidth <= NARROW && side !== "bottom") ? "off" : "on";
		this.applyLayout();
	}
	private applyLayout() {
		if (!this.root) return;
		const narrow = window.innerWidth <= NARROW;
		const width = (selector: string) => narrow ? 0 : this.root!.querySelector<HTMLElement>(selector)!.offsetWidth;
		const insets = { left: width(".vas-side"), right: width(".vas-inspector"), top: 58, bottom: this.root.querySelector<HTMLElement>(".vas-bottom")!.offsetHeight };
		for (const side of ["left", "right", "top", "bottom"] as const) document.body.style.setProperty(`--vas-${side}`, `${insets[side]}px`);
		this.camera.setInsets(insets);
		if (this.game.actorDirector) this.game.actorDirector.insets = insets;
		this.shown = "";
	}
	private buildCameraBar() {
		const { camera } = this, speed = el("input", { attrs: { type: "range", min: "-10", max: "59", step: "1", "aria-label": "Velocidad de la cámara", title: "También con la rueda mientras volás" } });
		const look = el("input", { attrs: { type: "range", min: "0.2", max: "3", step: "0.1", "aria-label": "Sensibilidad del mouse" } });
		const check = (label: string, key: "followLook" | "solid") => {
			const box = el("input", { attrs: { type: "checkbox" }, on: { change: () => camera.configure({ [key]: box.checked }) } });
			box.checked = camera.settings[key];
			return el("label", {}, box, label);
		};
		// Each step of the slider changes the speed in the same proportion, so slow speeds are as easy to set as fast ones.
		speed.addEventListener("input", () => camera.configure({ speed: 1.072 ** Number(speed.value) }));
		look.value = String(camera.settings.sensitivity);
		const times = el("output", { class: "vas-times" }), say = () => { times.textContent = `${camera.settings.sensitivity.toFixed(1).replace(".", ",")}×`; };
		look.addEventListener("input", () => { camera.configure({ sensitivity: Number(look.value) }); say(); });
		say();
		for (const input of [speed, look]) input.addEventListener("pointerup", () => input.blur());
		this.parts.camera.append(el("label", {}, icon("camera"), speed, el("output")),
			el("details", {}, el("summary", {}, icon("settings"), "Cámara"), el("div", { class: "vas-more" },
				el("label", {}, "Sensibilidad", look, times), check("W y S siguen la mirada", "followLook"), check("Chocar con las paredes", "solid"))));
	}
	/** Fingers have no WASD. */
	private pad() {
		const hold = (label: string, code: string, name: StudioIconName) => {
			const node = button(label, () => {}, { icon: name, iconOnly: true });
			node.className = "";
			node.addEventListener("pointerdown", (event) => { node.setPointerCapture(event.pointerId); this.setView("free"); this.camera.press(code, true); });
			for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) node.addEventListener(type, () => this.camera.press(code, false));
			return node;
		};
		return el("div", { class: "vas-pad", attrs: { "aria-label": "Mover la cámara" } },
			hold("Bajar", "KeyQ", "zoom-out"), hold("Adelante", "KeyW", "arrow-up"), hold("Subir", "KeyE", "zoom-in"),
			hold("Izquierda", "KeyA", "arrow-left"), hold("Atrás", "KeyS", "arrow-down"), hold("Derecha", "KeyD", "arrow-right"));
	}
	private showGuide(show: boolean) {
		this.parts.guide.hidden = !show;
		if (!show) { write(GUIDE_KEY, "1"); return; }
		const rows = [["Botón derecho", "Mirar alrededor."], ["W A S D · Q E", "Volar · bajar y subir. Shift acelera y la rueda cambia la velocidad."], ["Rueda · botón central", "Acercarte · desplazar la vista."], ["Alt + clic izquierdo", "Girar alrededor del personaje."], ["Clic · F", "Elegir un personaje · ir hasta él."], ["T · Espacio", "Ver desde arriba y dibujar · probar la rutina."], ["P", "Ocultar los paneles y ver solo la escena."]];
		this.parts.guide.replaceChildren(el("div", { class: "va-row" }, el("h2", {}, "Dirigí a tus personajes"), button("Entendido", () => this.showGuide(false), { class: "primary" })),
			el("dl", {}, ...rows.flatMap(([keys, what]) => [el("dt", {}, keys), el("dd", {}, what)])));
	}
	notify(text: string, action?: { label: string; run(): void }) {
		this.hideToast();
		if (!this.root) return;
		const node = el("div", { class: "vas-toast", attrs: { role: "status" } }, text, action && button(action.label, () => { this.hideToast(); action.run(); }, { class: "primary" }));
		this.root.append(node);
		this.toast = { node, timer: window.setTimeout(() => this.hideToast(), 6000) };
	}
	private hideToast() { if (this.toast) { clearTimeout(this.toast.timer); this.toast.node.remove(); this.toast = null; } }

	// ---- what the creator asks for ----
	select(uuid: string) {
		const top = this.view === "top";
		this.game.editorSelection?.selectSingle(uuid, "scene");
		// Another character while looking from above: go on from above with its route.
		if (top && this.actorId && !this.game.actorDirector?.active) this.panel.openRouteView();
		this.shown = "";
	}
	setTool(tool: StudioTool) {
		const { overlay } = this.panel;
		if (tool !== "select" && tool !== "places" && !this.actorId && !(this.object && GIZMO[tool])) { this.notify("Elegí primero un personaje."); return; }
		if (GIZMO[tool] && this.view === "top") this.setView("free");
		if (this.view !== "top") overlay.endPick();
		this.tool = tool;
		const mode = GIZMO[tool];
		if (mode) this.game.objectInspector?.transformGizmo?.setMode(mode);
		if (tool === "route" && this.view !== "top") { this.game.actorSystem.stopPreview(); this.panel.drawRoute(); }
		if (tool === "places") { if (this.actorId) this.panel.pickPlace(); else { this.tool = "select"; this.notify("Elegí primero un personaje y después el objeto que va a usar."); } }
		this.game.interaction?.sync();
		this.shown = "";
	}
	/** The panel can ask for an object by itself, also from above. */
	pickingPlace(on: boolean) { if (this.isOpen) { this.tool = on ? "places" : this.view === "top" ? "route" : "select"; this.shown = ""; } }
	setView(view: StudioView): boolean {
		if (view === this.view) return true;
		if (view !== "free" && (view === "orbit" ? !this.object : !this.actorId)) { this.notify("Elegí primero un personaje."); return false; }
		this.game.actorShots?.cancel();
		if (this.view === "top") this.leaveTop();
		if (view === "top") {
			this.panel.overlay.endPick();
			this.camera.setMode("free");
			this.camera.suspend();
			this.panel.openRouteView();
			if (!this.game.actorDirector?.active) { this.camera.resume(); return false; }
			this.tool = "route";
		} else if (!this.camera.setMode(view)) return false;
		this.view = view;
		this.game.interaction?.sync();
		this.shown = "";
		return true;
	}
	/** The view from above gives back the camera at once; the flight starts from what was on screen. */
	private leaveTop() {
		const { camera } = this.game.sceneManager, position = camera.position.clone(), quaternion = camera.quaternion.clone();
		const above = this.game.actorDirector?.active;
		this.view = "free";
		this.tool = "select";
		this.panel.closeRouteView();
		if (above) { camera.position.copy(position); camera.quaternion.copy(quaternion); }
		this.camera.resume();
	}
	focus() {
		if (!this.object) { this.notify("Elegí primero un personaje."); return; }
		if (this.view === "top") this.panel.frameRoute(); else this.camera.focus();
	}
	play() {
		const { actorSystem } = this.game, { status } = actorSystem.previewState;
		if (status === "playing") actorSystem.pausePreview();
		else if (status === "paused") actorSystem.resumePreview();
		else if (this.actorId) { if (this.view !== "top") this.panel.overlay.endPick(); actorSystem.startPreview(this.actorId); }
		else this.notify("Elegí primero un personaje.");
	}
	private step(direction: "undo" | "redo") {
		this.hideToast();
		this.game.editorHistory[direction]();
		this.game.editorExplorer?.renderTree?.();
		this.panel.refresh();
		this.shown = "";
	}
	/** The normal save of the map, unless someone else saved it since it was loaded. */
	async save(replace = false): Promise<boolean> {
		if (this.saving) return false;
		const { game } = this, head = game.editorHistory?.head ?? null;
		this.saving = true;
		this.saveError = "";
		this.shown = "";
		game.actorSystem.stopPreview();
		try {
			const mine = versionOf(game.activePlatformMap), theirs = replace || !mine ? mine : versionOf(await getMap(game.roomId));
			if (mine !== theirs) {
				this.ask("Este mapa cambió en otro lado", "Alguien lo guardó después de que lo abriste. Si guardás, tu versión pasa a ser la actual y la otra queda en el historial del mapa.", [
					{ label: "Cancelar" }, { label: "Guardar la mía", icon: "save", run: () => void this.save(true) }]);
				return false;
			}
			game.activePlatformMap = await savePlatformMapForRoom(game.roomId, game.saveMap());
			this.savedHead = head;
			return true;
		} catch (error) {
			this.saveError = error instanceof Error ? error.message : "No se pudo guardar.";
			if (this.isOpen) this.notify(`No se guardó: ${this.saveError}`, { label: "Reintentar", run: () => void this.save() });
			return false;
		} finally { this.saving = false; this.shown = ""; }
	}

	// ---- every frame ----
	/** True while the Studio decides where the scene camera is. */
	update(dt: number): boolean {
		if (!this.isOpen) return false;
		const director = this.game.actorDirector;
		// The routine section can open the view from above by itself.
		if (this.view !== "top" && director?.active) { this.camera.setMode("free"); this.camera.suspend(); this.view = "top"; this.tool = "route"; this.game.interaction?.sync(); this.shown = ""; }
		// "Listo", a deleted character or anything else may have closed the view from above.
		if (this.view === "top" && !director?.active) { this.leaveTop(); this.game.interaction?.sync(); this.shown = ""; }
		if (this.view !== "top" && this.view !== this.camera.mode) { this.view = this.camera.mode; this.game.interaction?.sync(); }
		if ((this.tool === "route" || this.tool === "places") && !this.panel.overlay.picking) { this.tool = "select"; this.shown = ""; }
		if (this.camera.navigating && this.game.actorShots?.active) this.game.actorShots.cancel();
		this.list?.update(dt);
		this.sequence?.update();
		this.refreshBars();
		return this.view === "top" ? director.update(dt) : this.camera.update(dt);
	}
	beforeRender() {
		if (!this.isOpen) return;
		this.camera.beforeRender();
		// The creator's own body stands right where the camera starts. Farther away it is one more thing on the map.
		const own = this.game.character?.getActiveModelGroup?.(), at = this.game.character?.getPosition?.();
		if (own?.visible && at && this.game.sceneManager.camera.position.distanceTo(at) < OWN_BODY_ROOM) this.unseen.push(own);
		// Where players appear is a guide for building: here it only covers the stage. From above it helps to find one's way.
		if (this.view !== "top") for (const object of this.game.sceneManager.scene.children as THREE.Object3D[]) if (object.visible && object.userData.mapObjectType === "spawn_point") this.unseen.push(object);
		for (const object of this.unseen) object.visible = false;
	}
	afterRender() {
		for (const object of this.unseen) object.visible = true;
		this.unseen.length = 0;
		if (this.isOpen) this.camera.afterRender();
	}

	/** The bars are rebuilt only when what they say changed. */
	private refreshBars() {
		const { game } = this, preview = game.actorSystem.previewState, history = game.editorHistory;
		const signature = [this.tool, this.view, this.object?.userData.uuid, history.canUndo(), history.canRedo(), this.unsaved, this.saving, this.saveError, preview.status, preview.label, preview.log.length, this.showsShots, this.camera.settings.speed].join("|");
		if (signature === this.shown) return;
		this.shown = signature;
		const tool = (item: { id: string; label: string; icon: StudioIconName; key?: string; title: string }, on: boolean, run: () => void, short = false) =>
			el("button", { key: `studio-${item.id}`, class: `vas-tool${on ? " on" : ""}${short ? " short" : ""}`, attrs: { title: item.key ? `${item.title} (${item.key})` : item.title, "aria-label": item.label, "aria-pressed": String(on) }, on: { click: run } }, icon(item.icon), el("span", {}, item.label));
		rerender(this.parts.tools, () => TOOLS.map((item) => tool(item, item.id === this.tool, () => this.setTool(item.id), true)));
		rerender(this.parts.views, () => VIEWS.map((item) => tool(item, item.id === this.view, () => this.setView(item.id))));
		rerender(this.parts.edit, () => {
			const act = (id: string, label: string, name: StudioIconName, key: string, run: () => void, disabled = false) => { const node = tool({ id, label, icon: name, key, title: label }, false, run, true); node.disabled = disabled; node.removeAttribute("aria-pressed"); return node; };
			return [act("focus", "Enfocar", "fit", "F", () => this.focus(), !this.object), act("undo", "Deshacer", "undo", "Ctrl+Z", () => this.step("undo"), !history.canUndo()), act("redo", "Rehacer", "redo", "Ctrl+Y", () => this.step("redo"), !history.canRedo()), act("help", "Ayuda", "help", "?", () => this.showGuide(this.parts.guide.hidden))];
		});
		this.root!.dataset.view = this.view;
		if (this.root!.dataset.actor !== String(!!this.actorId)) { this.root!.dataset.actor = String(!!this.actorId); this.applyLayout(); this.shown = signature; }
		this.parts.save.dataset.state = this.saveError ? "error" : this.unsaved ? "dirty" : "saved";
		this.parts.save.title = this.saveError;
		this.parts.save.replaceChildren(el("i"), el("span", {}, this.saving ? "Guardando…" : this.saveError ? "No se guardó" : this.unsaved ? "Cambios sin guardar" : "Todo guardado"));
		this.parts.save.setAttribute("role", "status");
		this.refreshPlay(preview);
		const output = this.parts.camera.querySelector("output")!, slider = this.parts.camera.querySelector("input")!;
		output.textContent = `${this.camera.settings.speed.toFixed(1).replace(".", ",")} m/s`;
		slider.value = String(Math.round(Math.log(this.camera.settings.speed) / Math.log(1.072)));
	}
	private refreshPlay(preview: any) {
		const { actorSystem } = this.game, running = preview.status !== "stopped", { actorId } = this;
		const problem = running ? [...preview.log].reverse().find((line: any) => line.level === "warn") : null;
		const blocked = running && /bloquead|sin suelo/i.test(preview.label);
		const text = !actorId ? "Elegí un personaje para dirigirlo" : !running ? "Detenido. Espacio para probar" : `${preview.status === "paused" ? "En pausa" : "Probando"} · ${preview.label}${blocked && problem ? `: ${problem.text}` : ""}`;
		rerender(this.parts.play, () => [
			button(preview.status === "playing" ? "Pausar" : preview.status === "paused" ? "Continuar" : "Probar", () => this.play(), { icon: preview.status === "playing" ? "pause" : "play", class: "primary", key: "studio-play", disabled: !actorId }),
			button("Reiniciar", () => actorSystem.restartPreview(), { icon: "rotate-ccw", iconOnly: true, key: "studio-restart", disabled: !running }),
			button("Detener", () => { this.game.actorShots?.cancel(); actorSystem.stopPreview(); }, { icon: "stop", iconOnly: true, key: "studio-stop", disabled: !running }),
			el("div", { class: "vas-state", title: text, attrs: { role: "status", "data-state": blocked ? "warn" : preview.status } }, el("i"), el("span", {}, text)),
			button("Tomas", () => { this.showsShots = !this.showsShots; if (!this.showsShots) this.game.actorShots?.cancel(); }, { icon: "camera", class: this.showsShots ? "on" : "ghost", key: "studio-shots", title: "Mostrar los momentos cinematográficos al probar", attrs: { "aria-pressed": String(this.showsShots) } }),
			button("Mostrar u ocultar la secuencia", () => this.toggle("bottom"), { icon: this.root!.dataset.bottom === "off" ? "chevron-up" : "chevron-down", iconOnly: true, class: "ghost", key: "studio-bottom" }),
		]);
	}

	// ---- clicks and keys ----
	/** A click on the map: a character, or an object somebody uses. Walls and sky keep what was chosen. */
	pick(object: any) {
		if (object?.userData.mapObjectType === ACTOR_OBJECT_TYPE || objectPlaces(object).length) this.select(object.userData.uuid);
	}
	/** False = the camera reads this key itself. Anything else ends here: no shortcut of the game or the editor hears it. */
	onKey(event: KeyboardEvent): boolean {
		const { code } = event, key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
		const inPanel = event.target instanceof Element && !!event.target.closest("#viper-actor-studio, #viper-actor-overlay, .va-hintbar");
		const done = () => { event.preventDefault(); event.stopImmediatePropagation(); return true; };
		if (key === "escape") { if (!event.repeat) this.escape(); return done(); }
		if (this.dialog) { if (!inPanel) done(); return true; }
		if (command) {
			const run = key === "s" ? () => void this.save() : key === "z" ? () => this.step(event.shiftKey ? "redo" : "undo") : key === "y" ? () => this.step("redo") : key === "d" ? () => { if (this.actorId) this.list?.duplicate(this.actorId); } : null;
			if (!run) { event.stopImmediatePropagation(); return true; }
			if (!event.repeat || key === "z" || key === "y") run();
			return done();
		}
		if (CAMERA_KEYS.includes(code)) return this.view === "top" && (code === "KeyQ" || code === "KeyE") ? done() : false;
		if (ARROWS.includes(code)) { if (this.view === "top" && !inPanel) return false; if (!inPanel) event.stopImmediatePropagation(); return true; }
		const tool = TOOLS.find((item) => item.key === event.key), view = VIEWS.find((item) => item.key?.toLowerCase() === key);
		const run = tool ? () => this.setTool(tool.id) : view ? () => this.setView(view.id === this.view ? "free" : view.id)
			: key === "f" ? () => this.focus() : key === "p" ? () => this.toggleAll() : key === "?" ? () => this.showGuide(this.parts.guide.hidden)
			: inPanel ? null : key === " " ? () => this.play() : key === "delete" || key === "backspace" ? () => { if (this.actorId) this.list?.remove(this.actorId); } : null;
		if (run && !event.altKey) { if (!event.repeat) run(); return done(); }
		if (!inPanel) event.stopImmediatePropagation();
		return true;
	}
	private closeSettings() {
		const settings = this.root?.querySelector<HTMLDetailsElement>(".vas-cambar details[open]");
		if (settings) settings.open = false;
		return !!settings;
	}
	private escape() {
		const { game } = this;
		if (this.dialog) { this.dialog.remove(); this.dialog = null; }
		else if (this.closeSettings()) return;
		else if (this.camera.navigating) this.camera.releaseInput();
		else if (game.actorShots?.active) game.actorShots.cancel();
		else if (this.view === "top") this.setView("free");
		else if (game.interaction?.state === "actor-route") this.panel.overlay.endPick();
		else if (game.objectInspector?.transformGizmo?.isInteracting()) game.interaction.cancelGesture();
		else if (this.view !== "free") this.setView("free");
		else if (this.tool !== "select") this.setTool("select");
		else if (this.object) game.editorSelection?.clear("scene");
		else this.requestClose();
	}
}
