import * as THREE from "three";
import { ACTOR_OBJECT_TYPE } from "../../../../../server/shared/actorContract";
import { getMap, type PlatformMap } from "../../../platform/api";
import { savePlatformMapForRoom } from "../../../platform/mapRuntime";
import type { StudioIconName } from "../../studio/StudioIcons";
import { yawOf } from "../../../actors/ActorBody";
import { pickFloor } from "../../../actors/actorPath";
import { objectPlaces } from "../actorPlaces";
import { button, el, icon, rerender, select } from "../actorUi";
import { SceneSection } from "../SceneSection";
import { ActorSequenceBar } from "./ActorSequenceBar";
import { ActorStudioList } from "./ActorStudioList";
import { ensureActorStudioStyles } from "./actorStudioStyles";
import { sceneBounds, type StudioAxis } from "./studioViews";
import { AXIS_LABEL, ViewGizmo, type ViewChoice } from "./ViewGizmo";
import { StudioCamera, type StudioCameraMode, type StudioPose, type StudioSubject } from "./StudioCamera";

export type StudioTool = "select" | "move" | "rotate" | "scale" | "route" | "places";
type Side = "left" | "right" | "bottom";

/** The letters are the ones of any 3D editor; they belong to the camera while the right button is held. */
const TOOLS: { id: StudioTool; label: string; icon: StudioIconName; key: string; letter?: string; title: string }[] = [
	{ id: "select", label: "Elegir", icon: "cursor", key: "1", letter: "q", title: "Elegir personajes" },
	{ id: "move", label: "Mover", icon: "crosshair", key: "2", letter: "w", title: "Mover lo elegido" },
	{ id: "rotate", label: "Rotar", icon: "rotate", key: "3", letter: "e", title: "Girar lo elegido" },
	{ id: "scale", label: "Escalar", icon: "maximize", key: "4", letter: "r", title: "Cambiar el tamaño" },
	{ id: "route", label: "Rutas", icon: "bezier", key: "5", title: "Dibujar por dónde camina" },
	{ id: "places", label: "Lugares", icon: "home", key: "6", title: "Hacer que use un objeto del mapa" },
];
const COMPANY: { id: StudioCameraMode; label: string; key: string }[] = [
	{ id: "follow", label: "Seguir al personaje", key: "G" }, { id: "orbit", label: "Girar a su alrededor", key: "O" }, { id: "pov", label: "Sus ojos", key: "V" },
];
const SIDES: StudioAxis[] = ["top", "front", "back", "left", "right"];
const GIZMO: Partial<Record<StudioTool, "translate" | "rotate" | "scale">> = { move: "translate", rotate: "rotate", scale: "scale" };
const GUIDE_KEY = "viper.actorStudio.guide2";
const LAYOUT_KEY = "viper.actorStudio.layout2";
const NARROW = 900;
/** Below this width the list starts folded. */
const ROOMY = 1500;
/** Room the bars and panels take when all of them are open. The picture is centred once with these. */
const NOMINAL = { left: 168, right: 304, top: 44, bottom: 44 };
const NOTHING = { left: 0, right: 0, top: 44, bottom: 44 };
const SPEED_STEP = 1.072;
const OWN_BODY_ROOM = 6;
/** The camera reads these by itself, after this Studio let them through. */
const CAMERA_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ShiftLeft", "ShiftRight"];
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

const metres = (speed: number) => `${speed.toFixed(1).replace(".", ",")} m/s`;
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
	showsShots = false;
	private root: HTMLElement | null = null;
	private list: ActorStudioList | null = null;
	private sequence: ActorSequenceBar | null = null;
	private tool: StudioTool = "select";
	private view: StudioCameraMode = "free";
	/** Roofs and floors that are not drawn, from any point of view. */
	readonly section: SceneSection;
	/** How the roofs were before the view from above hid them. */
	private roofsBefore: boolean | null = null;
	private showsGrid = false;
	private gizmo: ViewGizmo | null = null;
	private layout: Partial<Record<Side, "on" | "off">> = {};
	private folded: Record<Side, string> | null = null;
	private flown = false;
	private speedNote = { speed: 0, left: 0 };
	private dialog: HTMLElement | null = null;
	private toast: { node: HTMLElement; timer: number } | null = null;
	private parts: Record<"tools" | "edit" | "save" | "play" | "camera" | "stage" | "speed" | "guide", HTMLElement> = {} as any;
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
		this.section = new SceneSection(game);
		this.camera = new StudioCamera(game, {
			subject: () => this.subject(),
			blocked: (event) => !!game.interaction?.isGizmoInteracting(event) || !!game.actorPanel?.overlay.isDragging,
		});
		window.addEventListener("viper:map-saved", this.onSaved);
	}
	get isOpen() { return !!this.root; }
	get usesGizmo() { return !!GIZMO[this.tool] && this.view !== "pov"; }
	/** What the creator is looking at, for "Utilizar este encuadre". */
	cameraPose(): StudioPose { return this.camera.pose(); }
	private get panel() { return this.game.actorPanel; }
	private get object(): any { return this.panel?.object ?? this.game.editorSelection?.getActiveObject?.() ?? null; }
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

		this.panel.closeRouteView();
		ensureActorStudioStyles();
		this.tool = "select";
		this.view = "free";
		this.shown = "";
		this.showsGrid = this.flown = false;
		this.roofsBefore = this.folded = null;
		this.section.open(this.lowestFloor());
		this.section.setRoofsHidden(false);
		this.build();
		document.body.classList.add("viper-actor-studio-open");
		this.panel.dock(this.root!.querySelector<HTMLElement>(".vas-inspector")!);
		this.panel.onRefresh = () => { this.sequence?.refresh(); this.list?.refresh(); };
		game.inputManager?.reset();
		this.camera.onChange = () => { this.shown = ""; };
		this.camera.open();
		this.speedNote = { speed: this.camera.settings.speed, left: 0 };
		this.applyLayout(true);
		if (uuid) this.select(uuid);
		game.interaction?.sync();
		this.refreshBars();
	}
	/** Where the ground floor is: the lowest one with somebody on it. */
	private lowestFloor(): number {
		const { game } = this, own = game.character?.getPosition?.() as THREE.Vector3 | undefined;
		const under = own && pickFloor(game.world, new THREE.Ray(own.clone(), new THREE.Vector3(0, -1, 0)), 50).point?.y;
		const feet = (game.sceneManager.scene.children as THREE.Object3D[]).filter((object) => object.userData.mapObjectType === ACTOR_OBJECT_TYPE).map((object) => object.position.y);
		return Math.min(under ?? own?.y ?? Infinity, ...feet);
	}
	close() {
		if (!this.root) return;
		const { game, panel } = this;
		game.actorShots?.cancel();
		game.actorSystem?.stopPreview();
		panel?.overlay.endPick();
		if (panel) { panel.onRefresh = null; panel.dock(null); }
		this.camera.onChange = null;
		this.camera.close();
		this.section.close();
		game.objectInspector?.transformGizmo?.setSpace("local");
		this.events?.abort();
		this.events = null;
		this.list?.dispose();
		this.sequence?.dispose();
		this.list = this.sequence = this.gizmo = null;
		this.hideToast();
		this.dialog = null;
		this.root.remove();
		this.root = null;
		document.body.classList.remove("viper-actor-studio-open");
		for (const side of ["left", "right", "top", "bottom"]) document.body.style.removeProperty(`--vas-${side}`);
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
		this.gizmo = new ViewGizmo((axis) => this.lookFrom(axis), () => this.viewChoices());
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
				slot("tools"), slot("edit"),
				el("span", { class: "vas-spacer" }), slot("save", "vas-save"),
				button("Guardar", () => void this.save(), { icon: "save", class: "primary", key: "studio-save", title: "Guardar el mapa (Ctrl+S)" }),
				button("Salir", () => this.requestClose(), { icon: "x", title: "Volver al editor (Esc)" })),
			el("aside", { class: "vas-block vas-side", attrs: { "aria-label": "Personajes" } }, this.list.root),
			el("aside", { class: "vas-block vas-inspector", attrs: { "aria-label": "Propiedades" } }, el("p", { class: "vas-empty" }, "Elegí un personaje en la escena o en la lista para dirigirlo.")),
			el("section", { class: "vas-block vas-bottom", attrs: { "aria-label": "Director de rutinas" } }, slot("play", "vas-play"), el("div", { class: "vas-sequence" }, this.sequence.root)),
			handle("left", "Mostrar u ocultar personajes", "layers"), handle("right", "Mostrar u ocultar propiedades", "sliders"),
			this.gizmo.root, slot("camera", "vas-cambar"), slot("speed", "vas-speed"), slot("guide", "vas-guide"), this.pad());
		this.parts.speed.hidden = true;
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
			this.applyLayout(true);
		}, { signal: this.events.signal });
		this.game.sceneManager.renderer.domElement.addEventListener("dblclick", this.onDoubleClick, { signal: this.events.signal });
		this.layout = {};
		try { this.layout = JSON.parse(read(LAYOUT_KEY) ?? "{}") ?? {}; } catch { /* damaged value: as the first time */ }
		const width = window.innerWidth, first: Record<Side, string> = { left: width < ROOMY ? "off" : "on", right: "on", bottom: "off" };
		for (const side of ["left", "right", "bottom"] as Side[]) this.root.dataset[side] = width <= NARROW ? "off" : this.layout[side] ?? first[side];
		document.body.append(this.root);
	}
	toggle(side: Side, on = this.root?.dataset[side] === "off", remember = true) {
		if (!this.root) return;
		this.root.dataset[side] = on ? "on" : "off";
		this.folded = null;
		// On a phone the sheets take turns.
		if (on && window.innerWidth <= NARROW && side !== "bottom") this.root.dataset[side === "left" ? "right" : "left"] = "off";
		if (remember && window.innerWidth > NARROW) { this.layout[side] = on ? "on" : "off"; write(LAYOUT_KEY, JSON.stringify(this.layout)); }
		this.applyLayout();
	}
	/** The whole screen for the map, and back to exactly what was open. */
	private maximize() {
		const { dataset } = this.root!, sides = ["left", "right", "bottom"] as Side[], back = this.folded;
		this.folded = back ? null : { left: dataset.left!, right: dataset.right!, bottom: dataset.bottom! };
		for (const side of sides) dataset[side] = back ? back[side] : "off";
		this.applyLayout();
	}
	/** Opening or closing a panel covers the picture, it never moves it: the lens is centred only when the window changes. */
	private applyLayout(center = false) {
		if (!this.root) return;
		const narrow = window.innerWidth <= NARROW;
		const width = (selector: string) => narrow ? 0 : this.root!.querySelector<HTMLElement>(selector)!.offsetWidth;
		const insets = { left: width(".vas-side"), right: width(".vas-inspector"), top: 44, bottom: this.root.querySelector<HTMLElement>(".vas-bottom")!.offsetHeight };
		for (const side of ["left", "right", "top", "bottom"] as const) document.body.style.setProperty(`--vas-${side}`, `${insets[side]}px`);
		if (center) this.camera.setInsets(narrow ? NOTHING : NOMINAL);
		this.camera.setFree(insets);
		this.shown = "";
	}
	private buildCameraBar() {
		const { camera } = this, speed = el("input", { attrs: { type: "range", min: "-23", max: "76", step: "1", "aria-label": "Velocidad de la cámara", title: "También con la rueda mientras volás" } });
		const look = el("input", { attrs: { type: "range", min: "0.2", max: "3", step: "0.1", "aria-label": "Sensibilidad del mouse" } });
		const check = (label: string, key: "level" | "smooth" | "solid") => {
			const box = el("input", { attrs: { type: "checkbox" }, on: { change: () => camera.configure({ [key]: box.checked }) } });
			box.checked = camera.settings[key];
			return el("label", {}, box, label);
		};
		// Each step of the slider changes the speed in the same proportion, so slow speeds are as easy to set as fast ones.
		speed.addEventListener("input", () => camera.configure({ speed: SPEED_STEP ** Number(speed.value) }));
		look.value = String(camera.settings.sensitivity);
		const times = el("output", { class: "vas-times" }), say = () => { times.textContent = `${camera.settings.sensitivity.toFixed(1).replace(".", ",")}×`; };
		look.addEventListener("input", () => { camera.configure({ sensitivity: Number(look.value) }); say(); });
		say();
		for (const input of [speed, look]) input.addEventListener("pointerup", () => input.blur());
		this.parts.stage = el("div", { class: "vas-stage" });
		this.parts.camera.append(el("label", {}, icon("camera"), speed, el("output")), this.parts.stage,
			el("details", {}, el("summary", {}, icon("settings"), "Ajustes"), el("div", { class: "vas-more" },
				el("label", {}, "Sensibilidad", look, times), check("Movimiento suave", "smooth"), check("W y S mantienen la altura", "level"), check("Chocar con las paredes", "solid"))));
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
		const rows = [["Botón derecho", "Mantenelo apretado para mirar y volar."], ["+ W A S D", "Avanzar, retroceder y a los lados."], ["+ Q E · Shift", "Bajar y subir · más rápido. La rueda cambia la velocidad."], ["Rueda · central", "Acercarte · desplazar la vista."], ["Alt + clic", "Girar alrededor de lo que mirás."], ["Clic · F", "Elegir un personaje · ir hasta él."], ["T · Espacio", "Ver desde arriba · probar la rutina."]];
		this.parts.guide.replaceChildren(el("div", { class: "va-row" }, el("h2", {}, "Movete por el mapa"), button("Entendido", () => this.showGuide(false), { class: "primary" })),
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
		const drawing = this.tool === "route";
		this.game.editorSelection?.selectSingle(uuid, "scene");
		// Another character while drawing: go on with its route.
		if (drawing && this.actorId && !this.panel.overlay.picking) this.panel.drawRoute();
		this.shown = "";
	}
	setTool(tool: StudioTool) {
		if (!this.isOpen) return;
		const { overlay } = this.panel;
		if (tool === "route" && this.tool === "route" && overlay.picking) return;
		if (tool !== "select" && !this.actorId && !(this.object && GIZMO[tool])) { this.notify("Elegí primero un personaje."); return; }
		// Asking for an object is part of drawing: the route goes on afterwards.
		if (tool !== "places") overlay.endPick();
		this.tool = tool;
		const mode = GIZMO[tool];
		if (mode) this.game.objectInspector?.transformGizmo?.setMode(mode);
		if (tool === "route") {
			this.game.actorSystem.stopPreview();
			this.panel.drawRoute();
			if (!this.layout.bottom && window.innerWidth > NARROW) this.toggle("bottom", true, false);
		}
		if (tool === "places") this.panel.pickPlace();
		this.game.interaction?.sync();
		this.shown = "";
	}
	/** The panel can ask for an object by itself. */
	pickingPlace(on: boolean) { if (this.isOpen) { this.tool = on ? "places" : this.panel.drawing ? "route" : "select"; this.shown = ""; } }
	private toggleSpace() {
		const handles = this.game.objectInspector?.transformGizmo;
		handles?.setSpace(handles.space === "local" ? "world" : "local");
		this.shown = "";
	}

	// ---- points of view ----
	/** From one side of the map, or back to where the creator was. The tool in hand and what is chosen stay. */
	lookFrom(axis: StudioAxis | null) {
		this.game.actorShots?.cancel();
		if (axis) this.camera.setAxis(axis); else if (this.camera.mode !== "free") this.camera.setMode("free"); else this.camera.perspective();
		if (axis === "top") {
			this.roofsBefore ??= this.section.roofsHidden;
			const feet = this.subject()?.position.y;
			if (feet !== undefined) this.section.setLevel(Math.max(0, this.section.levels.filter((level) => level.y <= feet + 0.5).length - 1));
			this.section.setRoofsHidden(true);
		} else this.giveRoofsBack();
		this.shown = "";
	}
	private giveRoofsBack() {
		if (this.roofsBefore !== null) this.section.setRoofsHidden(this.roofsBefore);
		this.roofsBefore = null;
	}
	routeFromAbove() {
		this.setTool("route");
		if (this.tool !== "route") return;
		this.lookFrom("top");
		this.frameRoute();
	}
	private frameRoute(): boolean {
		const points: THREE.Vector3[] = this.panel.routePoints;
		if (points.length < 2) return false;
		const box = new THREE.Box3().setFromPoints(points).expandByVector(new THREE.Vector3(1.5, 0, 1.5));
		box.max.y += 2;
		this.camera.frameBox(box, { minimum: 6 });
		return true;
	}
	setView(view: StudioCameraMode): boolean {
		if (view === this.camera.mode) return true;
		if (view !== "free" && (view === "orbit" ? !this.object : !this.actorId)) { this.notify("Elegí primero un personaje."); return false; }
		this.game.actorShots?.cancel();
		if (!this.camera.setMode(view)) return false;
		if (view !== "free") this.giveRoofsBack();
		this.shown = "";
		return true;
	}
	private viewChoices(): ViewChoice[] {
		const { camera } = this, { axis, mode } = camera;
		return [
			{ id: "free", label: "Perspectiva", on: mode === "free" && !axis, run: () => this.lookFrom(null) },
			...SIDES.map((side) => ({ id: side, label: AXIS_LABEL[side], on: axis === side, ...(side === "top" ? { key: "T" } : {}), run: () => this.lookFrom(side) })),
			...COMPANY.map(({ id, label, key }, i) => ({ id, label, key, on: mode === id, separated: !i, disabled: id === "orbit" ? !this.object : !this.actorId, run: () => { this.setView(id); } })),
		];
	}
	focus() {
		if (!this.object) { this.notify("Elegí primero un personaje."); return; }
		if (this.tool !== "route" || !this.frameRoute()) this.camera.focus();
	}
	frameAll() {
		const boxes: THREE.Box3[] = [];
		for (const object of this.game.sceneManager.scene.children as THREE.Object3D[]) {
			const type: string = object.userData.mapObjectType ?? "";
			if (!object.visible || !object.userData.isEditableMapObject || type === "spawn_point" || type.startsWith("logic_") || type.includes("light")) continue;
			const box = new THREE.Box3().setFromObject(object);
			if (!box.isEmpty()) boxes.push(box);
		}
		const all = sceneBounds(boxes);
		if (!all) return;
		this.game.actorShots?.cancel();
		this.camera.frameBox(all, { pitch: THREE.MathUtils.degToRad(-35), minimum: 8 });
	}
	private onDoubleClick = (event: MouseEvent) => {
		if (event.button !== 0 || event.altKey || this.camera.navigating || this.panel.overlay.picking) return;
		const hit = this.panel.overlay.objectAt(event);
		if (!hit) return;
		this.select(hit.userData.uuid);
		this.focus();
	};
	play() {
		const { actorSystem } = this.game, { status } = actorSystem.previewState;
		if (status === "playing") actorSystem.pausePreview();
		else if (status === "paused") actorSystem.resumePreview();
		else if (this.actorId) actorSystem.startPreview(this.actorId);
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
		if (this.view !== this.camera.mode) { this.view = this.camera.mode; this.game.interaction?.sync(); this.shown = ""; }
		if ((this.tool === "route" || this.tool === "places") && !this.panel.overlay.picking) { this.tool = "select"; this.game.interaction?.sync(); this.shown = ""; }
		if (this.camera.navigating && this.game.actorShots?.active) this.game.actorShots.cancel();
		if (this.camera.flying) this.flown = true;
		this.section.update(dt);
		this.list?.update(dt);
		this.sequence?.update();
		this.refreshSpeed(dt);
		this.refreshBars();
		const moved = this.camera.update(dt), { yaw, pitch } = this.camera.yawPitch, { axis, mode } = this.camera;
		this.gizmo?.update(yaw, pitch, axis ? AXIS_LABEL[axis] : COMPANY.find((item) => item.id === mode)?.label ?? "Perspectiva");
		return moved;
	}
	/** The speed next to the action, for a moment, when the wheel changes it. */
	private refreshSpeed(dt: number) {
		const { speed } = this.camera.settings, note = this.speedNote;
		if (speed !== note.speed) {
			note.speed = speed;
			if (this.camera.navigating) { note.left = 1.2; this.parts.speed.textContent = metres(speed); }
		} else note.left = Math.max(0, note.left - dt);
		this.parts.speed.hidden = !note.left;
	}
	beforeRender() {
		if (!this.isOpen) return;
		this.section.beforeRender();
		this.camera.beforeRender();
		// The creator's own body stands right where the camera starts. Farther away it is one more thing on the map.
		const own = this.game.character?.getActiveModelGroup?.(), at = this.game.character?.getPosition?.();
		if (own?.visible && at && this.game.sceneManager.camera.position.distanceTo(at) < OWN_BODY_ROOM) this.unseen.push(own);
		// Where players appear is a guide for building: here it only covers the stage. From above it helps to find one's way.
		if (this.camera.axis !== "top") for (const object of this.game.sceneManager.scene.children as THREE.Object3D[]) if (object.visible && object.userData.mapObjectType === "spawn_point") this.unseen.push(object);
		const grid = this.game.placementManager?.aerialVisual;
		if (grid?.visible && !this.showsGrid) this.unseen.push(grid);
		for (const object of this.unseen) object.visible = false;
	}
	afterRender() {
		for (const object of this.unseen) object.visible = true;
		this.unseen.length = 0;
		if (this.isOpen) this.camera.afterRender();
		this.section.afterRender();
	}

	/** The bars are rebuilt only when what they say changed. */
	private refreshBars() {
		const { game } = this, preview = game.actorSystem.previewState, history = game.editorHistory;
		const signature = [this.tool, this.view, this.object?.userData.uuid, history.canUndo(), history.canRedo(), this.unsaved, this.saving, this.saveError, preview.status, preview.label, preview.log.length, this.showsShots, this.camera.settings.speed, this.section.roofsHidden, this.section.level, this.showsGrid, game.placementManager?.aerialGridActive, game.objectInspector?.transformGizmo?.space, !!this.folded, !!this.panel.object].join("|");
		if (signature === this.shown) return;
		this.shown = signature;
		const tool = (item: { id: string; label: string; icon: StudioIconName; key?: string; letter?: string; title: string }, on: boolean, run: () => void, short = false) =>
			el("button", { key: `studio-${item.id}`, class: `vas-tool${on ? " on" : ""}${short ? " short" : ""}`, attrs: { title: item.key ? `${item.title} (${"letter" in item && item.letter ? `${String(item.letter).toUpperCase()} o ` : ""}${item.key})` : item.title, "aria-label": item.label, "aria-pressed": String(on) }, on: { click: run } }, icon(item.icon), el("span", {}, item.label));
		const handles = game.objectInspector?.transformGizmo, local = handles?.space !== "world";
		rerender(this.parts.tools, () => [...TOOLS.map((item) => tool(item, item.id === this.tool, () => this.setTool(item.id), true)),
			...(this.tool === "move" || this.tool === "rotate" ? [tool({ id: "space", label: local ? "Local" : "Mundo", icon: local ? "box" : "disc", key: "X", title: local ? "Ejes del objeto. Cambiar a los del mundo" : "Ejes del mundo. Cambiar a los del objeto" }, false, () => this.toggleSpace())] : [])]);
		this.refreshStage();
		rerender(this.parts.edit, () => {
			const act = (id: string, label: string, name: StudioIconName, key: string, run: () => void, disabled = false) => { const node = tool({ id, label, icon: name, key, title: label }, false, run, true); node.disabled = disabled; node.removeAttribute("aria-pressed"); return node; };
			return [act("focus", "Enfocar", "fit", "F", () => this.focus(), !this.object), act("undo", "Deshacer", "undo", "Ctrl+Z", () => this.step("undo"), !history.canUndo()), act("redo", "Rehacer", "redo", "Ctrl+Y", () => this.step("redo"), !history.canRedo()), act("help", "Ayuda", "help", "?", () => this.showGuide(this.parts.guide.hidden))];
		});
		this.root!.dataset.view = this.view;
		const actor = String(!!this.actorId), chosen = String(!!this.panel.object);
		if (this.root!.dataset.actor !== actor || this.root!.dataset.chosen !== chosen) { this.root!.dataset.actor = actor; this.root!.dataset.chosen = chosen; this.applyLayout(); this.shown = signature; }
		this.parts.save.dataset.state = this.saveError ? "error" : this.unsaved ? "dirty" : "saved";
		this.parts.save.title = this.saveError;
		this.parts.save.replaceChildren(el("i"), el("span", {}, this.saving ? "Guardando…" : this.saveError ? "No se guardó" : this.unsaved ? "Cambios sin guardar" : "Todo guardado"));
		this.parts.save.setAttribute("role", "status");
		this.refreshPlay(preview);
		const output = this.parts.camera.querySelector("output")!, slider = this.parts.camera.querySelector("input")!;
		output.textContent = metres(this.camera.settings.speed);
		slider.value = String(Math.round(Math.log(this.camera.settings.speed) / Math.log(SPEED_STEP)));
	}
	private refreshStage() {
		const { section, game } = this, { levels } = section;
		const toggle = (key: string, label: string, name: StudioIconName, on: boolean, title: string, run: () => void) => button(label, () => { run(); this.shown = ""; }, { icon: name, class: on ? "on" : "ghost", key: `studio-${key}`, title, attrs: { "aria-pressed": String(on) } });
		rerender(this.parts.stage, () => [
			toggle("roofs", "Techos", section.roofsHidden ? "eye-off" : "eye", !section.roofsHidden, section.roofsHidden ? "Mostrar los techos" : "Ocultar los techos para ver adentro", () => { this.roofsBefore = null; section.setRoofsHidden(!section.roofsHidden); }),
			...(section.roofsHidden && levels.length > 1 ? [select({ label: "Planta", key: "studio-level", value: String(section.level), choices: levels.map(({ name }, i) => ({ value: String(i), label: name })), onPick: (value) => section.setLevel(Number(value)) })] : []),
			...(game.placementManager?.aerialGridActive ? [toggle("grid", "Cuadrícula", "grid", this.showsGrid, "Mostrar u ocultar la cuadrícula", () => { this.showsGrid = !this.showsGrid; })] : []),
			button("Ver todo", () => this.frameAll(), { icon: "fit", class: "ghost", key: "studio-all", title: "Ver el mapa completo (Inicio)" }),
			toggle("maximize", this.folded ? "Mostrar paneles" : "Maximizar", this.folded ? "minimize" : "maximize", !!this.folded, "Solo el mapa, sin paneles (P)", () => this.maximize()),
		]);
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
			button("Ver tomas", () => { this.showsShots = !this.showsShots; if (!this.showsShots) this.game.actorShots?.cancel(); }, { icon: "camera", class: this.showsShots ? "on" : "ghost", key: "studio-shots", title: "Mostrar los momentos cinematográficos al probar", attrs: { "aria-pressed": String(this.showsShots) } }),
			button("Mostrar u ocultar la secuencia", () => this.toggle("bottom"), { icon: this.root!.dataset.bottom === "off" ? "chevron-up" : "chevron-down", iconOnly: true, class: "ghost", key: "studio-bottom" }),
		]);
	}

	// ---- clicks and keys ----
	/** A click on the map: a character, or an object somebody uses. Walls and sky keep what was chosen. */
	pick(event: MouseEvent) {
		const object = this.panel.overlay.objectAt(event);
		if (object?.userData.mapObjectType === ACTOR_OBJECT_TYPE || objectPlaces(object).length) this.select(object!.userData.uuid);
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
		if (this.camera.flying && CAMERA_KEYS.includes(code) || code.startsWith("Shift") || ARROWS.includes(code) && !inPanel) return false;
		const tool = TOOLS.find((item) => item.key === event.key || item.letter === key), company = COMPANY.find((item) => item.key.toLowerCase() === key);
		if (!inPanel && !this.flown && !event.repeat && /^Key[ASD]$/.test(code)) { this.flown = true; this.notify("Mantené apretado el botón derecho para volar con W A S D."); }
		const run = tool ? () => this.setTool(tool.id) : company ? () => this.setView(company.id === this.view ? "free" : company.id)
			: key === "t" ? () => this.lookFrom(this.camera.axis === "top" ? null : "top") : key === "x" ? () => this.toggleSpace() : key === "home" ? () => this.frameAll()
			: key === "f" ? () => this.focus() : key === "p" || key === " " && event.shiftKey ? () => this.maximize() : key === "?" ? () => this.showGuide(this.parts.guide.hidden)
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
		else if (this.gizmo?.menuOpen) this.gizmo.setMenu(false);
		else if (this.closeSettings()) return;
		else if (this.camera.navigating) this.camera.releaseInput();
		else if (game.actorShots?.active) game.actorShots.cancel();
		else if (this.panel.overlay.picking) this.setTool("select");
		else if (game.objectInspector?.transformGizmo?.isInteracting()) game.interaction.cancelGesture();
		else if (this.view !== "free") this.setView("free");
		else if (this.tool !== "select") this.setTool("select");
		else if (this.object) game.editorSelection?.clear("scene");
		else this.requestClose();
	}
}
