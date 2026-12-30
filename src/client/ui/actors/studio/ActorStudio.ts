import { ownPointAt } from "../../../../../server/shared/actorContract";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { pickFloor } from "../../../actors/actorPath";
import { SceneViewCamera, type SceneViewName, type SceneViewPose } from "../../../editor/scene/SceneViewCamera";
import { SceneCutaway } from "../../../editor/scene/SceneCutaway";
import { recordCreated, snapshotMapObject } from "../../../editor/history/objectHistory";
import { savePlatformMapForRoom } from "../../../platform/mapRuntime";
import { objectPlaces } from "../actorPlaces";
import { ACTION_INFO } from "../actorDescribe";
import { button } from "../actorUi";
import { StudioView } from "./StudioView";
import type { StudioActions, StudioSight, StudioState, StudioTool } from "./studioTypes";

const poses = new Map<string, SceneViewPose>();
const storageKey = "viper.actorStudio.camera";

export class ActorStudio {
	private camera: SceneViewCamera;
	private cutaway: SceneCutaway;
	private view: StudioView | null = null;
	private events: AbortController | null = null;
	private tool: StudioTool = "move";
	private castOpen = window.innerWidth >= 1500;
	private inspectorOpen = true;
	private maximized = false;
	private follow = false;
	private sight: StudioSight = { level: 0, roofsHidden: false, fog: false, grid: false, avatar: false };
	private status: StudioState["status"] = { text: "", tone: "idle" };
	private explorerWasVisible = false;
	private previousSpace: "local" | "world" = "local";
	private lastFrame = 0;
	private renderAge = 0;
	private insets = "";
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private grid: THREE.GridHelper | null = null;
	private followPosition: THREE.Vector3 | null = null;
	private followedId: string | null = null;
	private routeActor: string | null = null;
	private adding = false;
	private previousTool: StudioTool = "move";
	private topRoofs: boolean | null = null;
	private contextMenu: HTMLElement | null = null;
	private clickTime = -Infinity;
	private clickAt = { x: 0, y: 0 };
	private selectionBeforeClick: { ids: string[]; active: string | null } | null = null;
	constructor(private game: any) {
		const canvas = game.sceneManager.renderer.domElement;
		this.cutaway = new SceneCutaway(() => game.sceneManager.scene);
		this.camera = new SceneViewCamera({ camera: game.sceneManager.camera, canvas,
			inViewport: (target) => target === canvas || !!(target instanceof Element && target.closest("#viper-actor-overlay")),
			depthAt: (ray) => this.depthAt(ray), onChange: () => this.cameraChanged(), onContext: (x, y) => this.openContext(x, y) });
		try {
			const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
			const camera = saved.camera ?? saved;
			const settings: any = {};
			for (const key of ["speed", "sensitivity"]) if (typeof camera[key] === "number" && Number.isFinite(camera[key])) settings[key] = camera[key];
			for (const key of ["smooth", "invertY"]) if (typeof camera[key] === "boolean") settings[key] = camera[key];
			if (["auto", "mouse", "touchpad"].includes(camera.device)) settings.device = camera.device;
			this.camera.setSettings(settings);
			if (saved.sight && typeof saved.sight === "object") for (const key of ["roofsHidden", "fog", "grid", "avatar"] as const) if (typeof saved.sight[key] === "boolean") this.sight[key] = saved.sight[key];
			if (typeof saved.follow === "boolean") this.follow = saved.follow;
		} catch { /* Storage can be unavailable. */ }
	}
	get active() { return this.camera.active; }
	get navigating() { return this.camera.dragging; }
	get flying() { return this.camera.flying; }
	get routing() { return this.tool === "route"; }
	get topRoute() { return this.routing && this.camera.view === "top"; }
	get gizmoEnabled() { return this.tool !== "select" && this.tool !== "route" && this.tool !== "hand" && !this.camera.flying && !this.adding; }
	get center() { const pose = this.camera.pose; return this.camera.pivot.sub(pose.position).clampLength(0, 40).add(pose.position); }
	private get mapId(): string { return String(this.game.roomId || this.game.activePlatformMap?.id || ""); }
	private persist() {
		if (this.saveTimer) clearTimeout(this.saveTimer); this.saveTimer = null;
		try { const { level, ...sight } = this.sight; void level; localStorage.setItem(storageKey, JSON.stringify({ camera: this.camera.settings, sight, follow: this.follow })); } catch { /* Storage can be unavailable. */ }
	}
	private scheduleSave() { if (!this.saveTimer) this.saveTimer = setTimeout(() => this.persist(), 300); }
	private cameraChanged() {
		if (this.topRoofs !== null && this.camera.view !== "top") { this.sight.roofsHidden = this.topRoofs; this.topRoofs = null; this.applySight(); }
		if (this.camera.flying) this.closeContext();
		this.game.interaction?.sync(); this.scheduleSave(); this.view?.showSpeed(this.camera.settings.speed, this.camera.flying); if (this.active) this.changed();
	}
	private closeContext() { this.contextMenu?.remove(); this.contextMenu = null; }
	private openContext(x: number, y: number) {
		if (this.camera.flying || this.routing) return;
		this.closeContext();
		const canvas = this.game.sceneManager.renderer.domElement, hit = this.mapHit({ clientX: x, clientY: y } as MouseEvent), object = hit.object;
		const actor = object?.userData.mapObjectType === "viper_actor";
		if (object) this.select(object.userData.uuid);
		const selectedActor = this.actorId(), name = this.game.actorPanel?.definition?.name || "personaje";
		const entries: [string, () => void][] = [];
		if (object) entries.push(["Enfocar (F)", () => this.focus()]);
		if (actor) entries.push(["Dibujar su ruta (T)", () => this.setTool("route")], ["Probar", () => this.game.actorSystem.startPreview(this.actorId())]);
		if (!object && hit.floor && selectedActor) entries.push([`Que ${name} vaya acá`, () => this.game.actorPanel?.sendTo?.(hit.floor)], [`Que ${name} pasee por acá`, () => this.game.actorPanel?.strollAround?.(hit.floor)]);
		if (!actor && (object ? hit.point : hit.floor)) entries.push(["Mirar este lugar", () => this.camera.travel((object ? hit.point : hit.floor)!)]);
		if (!object && hit.floor) entries.push(["Agregar un personaje acá", () => this.addActor(hit.floor!)]);
		if (object) entries.push(["Duplicar (Ctrl+D)", () => this.game.editorExplorer?.handleDuplicate()], ["Borrar (Supr)", () => this.game.editorExplorer?.handleDeleteSelection()]);
		if (!entries.length) return;
		const menu = document.createElement("div"); menu.className = "st-context-menu vp-surface"; menu.setAttribute("role", "menu");
		for (const [label, action] of entries) { const item = button(label, () => { this.closeContext(); action(); }); item.setAttribute("role", "menuitem"); menu.append(item); }
		document.body.append(menu); this.contextMenu = menu;
		const rect = canvas.getBoundingClientRect(), box = menu.getBoundingClientRect();
		menu.style.left = `${Math.max(rect.left, Math.min(x, rect.right - box.width))}px`; menu.style.top = `${Math.max(rect.top, Math.min(y, rect.bottom - box.height))}px`;
		(menu.firstElementChild as HTMLElement | null)?.focus();
	}
	private mapHit(event: MouseEvent) {
		const canvas = this.game.sceneManager.renderer.domElement, rect = canvas.getBoundingClientRect(), caster = new THREE.Raycaster();
		const center = this.camera.flying;
		caster.setFromCamera(center ? new THREE.Vector2() : new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), this.game.sceneManager.camera);
		let object: THREE.Object3D | null = null, point: THREE.Vector3 | null = null;
		const floor = pickFloor(this.game.world, this.cutaway.floorRay(caster.ray)).point;
		for (const hit of caster.intersectObjects(this.game.sceneManager.scene.children, true)) {
			if (floor && hit.distance > caster.ray.origin.distanceTo(floor) + .05) break;
			let node: THREE.Object3D | null = hit.object;
			if (node.userData.ignoreRaycast || this.cutaway.isCutAway(node)) continue;
			while (node && !node.userData.isEditableMapObject) node = node.parent;
			if (!node) continue;
			point = hit.point.clone();
			// A floor is built with blocks too: it is the ground, not a thing to pick.
			const size = new THREE.Box3().setFromObject(node).getSize(new THREE.Vector3());
			if (!floor || floor.distanceTo(point) > .1 || Math.max(size.x, size.z) < 3) object = node;
			break;
		}
		return { object, floor, point };
	}

	private depthAt(ray: THREE.Ray): number | null {
		const adjusted = this.cutaway.floorRay(ray), skipped = adjusted.origin.distanceTo(ray.origin);
		const hit = this.game.world?.castRay(new RAPIER.Ray(adjusted.origin, adjusted.direction), 1000, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, (0x0002 << 16) | 0xfffd, undefined, this.game.character?.rigidBody);
		return hit ? skipped + hit.timeOfImpact : null;
	}
	open() {
		if (this.active || this.game.gameMode !== "editor" || !this.game.constructionMenu || this.game.character?.isDead || this.game.constructionMenu.logicSystem?.isEditingMap || this.game.constructionMenu.terrainPanel?.worldEditor?.active) return;
		if (window.innerWidth <= 900) { this.game.showToast?.("Actors Studio necesita una pantalla más ancha", "info"); return; }
		this.game.observerCamera?.close(); this.game.editorView?.close();
		const canvas = this.game.sceneManager.renderer.domElement;
		this.game.actorPanel?.closeDirector(); this.game.interaction?.cancelGesture();
		if (this.game.constructionMenu.isVisible) this.game.constructionMenu.toggle();
		if (document.pointerLockElement) document.exitPointerLock();
		this.explorerWasVisible = !!this.game.editorExplorer?.isVisible;
		if (this.explorerWasVisible) this.game.editorExplorer.toggleVisibility();
		this.previousSpace = this.game.objectInspector?.transformGizmo?.space ?? "local";
		this.game.inputManager?.reset(); document.body.classList.add("viper-actor-studio");
		if (!this.game.actorSystem.list().length) this.castOpen = true;
		let floor = 0; for (const actor of this.game.actorSystem.list()) floor = Math.min(floor, actor.body.position.y);
		this.cutaway.reset(floor); this.sight.level = 0; this.applySight();
		this.view = new StudioView(this.actions()); this.view.mount();
		this.events = new AbortController();
		window.addEventListener("pointerdown", (event) => { if (this.contextMenu && !this.contextMenu.contains(event.target as Node)) this.closeContext(); }, { capture: true, signal: this.events.signal });
		window.addEventListener("wheel", () => this.closeContext(), { capture: true, signal: this.events.signal });
		window.addEventListener("resize", () => this.onPanelResize(), { signal: this.events.signal });
		window.addEventListener("pointerdown", (event) => {
			if (this.game.actorShots?.active && this.camera.owns(event)) this.game.actorShots.cancel();
			if (event.target !== canvas || event.button !== 0 || this.camera.owns(event) || this.game.interaction?.isGizmoInteracting(event)) return;
			if (performance.now() - this.clickTime > 500 || Math.hypot(event.clientX - this.clickAt.x, event.clientY - this.clickAt.y) > 4) this.selectionBeforeClick = { ids: this.game.editorSelection?.getSelectedIds?.() ?? [], active: this.game.editorSelection?.getActiveId?.() ?? null };
			this.clickTime = performance.now(); this.clickAt = { x: event.clientX, y: event.clientY };
			if (!this.routing && event.shiftKey && this.actorId()) {
				const hit = this.mapHit(event);
				if (!hit.object && hit.floor) { this.game.actorPanel?.sendTo?.(hit.floor); event.preventDefault(); event.stopImmediatePropagation(); }
			}
		}, { capture: true, signal: this.events.signal });
		window.addEventListener("dblclick", (event) => {
			if (event.target !== canvas || this.routing || this.camera.flying) return;
			const hit = this.mapHit(event); if (hit.object && (hit.object.userData.mapObjectType === "viper_actor" || new THREE.Box3().setFromObject(hit.object).getSize(new THREE.Vector3()).toArray().every(size => size < 12))) {
				this.select(hit.object.userData.uuid); this.focus();
			} else if (hit.object ? hit.point : hit.floor) {
				const selection = this.selectionBeforeClick; if (selection) this.game.editorSelection?.setSelection(selection.ids, selection.active, "scene");
				this.camera.travel((hit.object ? hit.point : hit.floor)!);
			}
			event.preventDefault(); event.stopImmediatePropagation();
		}, { capture: true, signal: this.events.signal });
		window.addEventListener("click", (event) => {
			const target = event.target as Element;
			if ((this.routing || this.adding) && target?.closest?.(".va-hintbar") && target.closest("button")?.textContent === "Listo") this.finishTool();
		}, { capture: true, signal: this.events.signal });
		window.addEventListener("wheel", (event) => { if (event.target === this.game.sceneManager.renderer.domElement) this.game.actorShots?.cancel(); }, { capture: true, signal: this.events.signal });
		this.lastFrame = performance.now(); this.camera.open(poses.get(this.mapId));
		if (!poses.has(this.mapId)) this.startPose();
		this.view.showSpeed(this.camera.settings.speed, this.camera.flying);
		this.game.actorPanel?.enterStudio(); this.setTool("move"); this.changed(); this.game.interaction?.sync();
	}
	private startPose() {
		const selected = this.game.actorSystem?.getBody(this.game.actorPanel?.object?.userData?.uuid), box = new THREE.Box3();
		for (const body of selected ? [selected] : Array.from(this.game.actorSystem.list(), (actor: any) => actor.body)) box.union(this.bodyBox(body));
		if (box.isEmpty()) return;
		this.camera.setPose({ ...this.camera.pose, yaw: (selected?.yaw ?? 0) + THREE.MathUtils.degToRad(35), pitch: THREE.MathUtils.degToRad(selected ? -20 : -32) });
		this.frame(box, selected ? 2.2 : 1.5, !!selected); this.camera.update(1);
	}
	private bodyBox(body: { position: THREE.Vector3; height: number }) {
		const half = body.height / 3.6, { x, y, z } = body.position;
		return new THREE.Box3(new THREE.Vector3(x - half, y, z - half), new THREE.Vector3(x + half, y + body.height, z + half));
	}
	close() {
		if (!this.active) return;
		this.adding = false; this.tool = "move"; this.game.objectInspector?.transformGizmo?.cancelInteraction?.();
		this.game.interaction?.cancelGesture(); this.game.actorPanel?.cancelStudioDrag(); this.game.actorSystem?.stopPreview(); this.game.actorShots?.cancel();
		this.closeContext(); this.events?.abort(); this.events = null; this.persist(); poses.set(this.mapId, this.camera.pose); this.camera.close(); if (this.game.sceneManager.renderer?.domElement?.style) this.game.sceneManager.renderer.domElement.style.cursor = ""; this.cutaway.clear(); this.removeGrid();
		this.view?.dispose(); this.view = null; this.game.sceneManager.setViewportInsets(null); this.insets = "";
		document.body.classList.remove("viper-actor-studio", "viper-actor-shot");
		for (const name of ["--st-left", "--st-right", "--st-top", "--st-bottom"]) document.body.style.removeProperty(name);
		if (this.explorerWasVisible && !this.game.editorExplorer?.isVisible) this.game.editorExplorer?.toggleVisibility();
		this.game.objectInspector?.transformGizmo?.setSpace?.(this.previousSpace); this.game.actorPanel?.exitStudio();
		// Its panel keeps the keyboard, and outside the studio it reads as a frozen player.
		if (this.actorId()) this.game.editorSelection?.clear("scene");
		this.game.actorPanel?.refresh(); this.maximized = false; this.topRoofs = null; this.followPosition = null; this.game.interaction?.sync();
	}
	toggle() { if (this.active) this.close(); else this.open(); }
	dispose() { this.close(); this.camera.dispose(); if (this.saveTimer) clearTimeout(this.saveTimer); }
	update() {
		if (!this.active) return false;
		const now = performance.now(), dt = Math.min(0.25, (now - this.lastFrame) / 1000); this.lastFrame = now;
		this.cutaway.update(dt);
		const preview = this.game.actorSystem.previewState, object = this.follow && preview.status !== "playing" ? this.game.editorSelection?.getActiveObject?.() : null;
		const body = this.follow ? this.game.actorSystem.getBody(preview.status === "playing" ? preview.uuid : this.actorId()) : null;
		const followAt = body?.position ?? (object?.getWorldPosition ? object.getWorldPosition(new THREE.Vector3()) : null);
		if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) this.camera.cancel();
		const followed = preview.status === "playing" ? preview.uuid : this.actorId();
		// Starting over takes the character back at once: the view goes with it, or it would be left looking at nobody. Choosing somebody else moves nothing.
		if (followAt) { if (this.followPosition && this.followedId === followed) this.camera.translate(followAt.clone().sub(this.followPosition)); this.followPosition = followAt.clone(); this.followedId = followed; } else this.followPosition = null;
		if (this.routing) {
			const id = this.actorId();
			if (!id) this.setTool("move");
			else if (id !== this.routeActor) { this.routeActor = id; this.game.actorPanel?.overlay.endPick(); this.game.actorPanel?.openTab("routine"); }
			if (preview.status !== "stopped" && this.game.actorPanel?.overlay.picking) this.game.actorPanel.overlay.endPick();
			else if (preview.status === "stopped" && !this.game.actorPanel?.overlay.picking && document.hasFocus()) this.game.actorPanel?.startStudioRoute();
		}
		if (this.camera.dragging) this.game.actorShots?.cancel();
		const updated = this.game.actorShots?.active ? true : this.camera.update(dt);
		this.view?.updateFlightKeys(this.camera.pressedKeys);
		const { yaw, pitch } = this.camera.orientation; this.view?.updateOrientation(yaw, pitch, this.camera.view);
		if ((this.renderAge += dt) >= 0.2) { this.renderAge = 0; this.changed(); }
		return updated;
	}
	restoreAfterShot() { if (this.active) this.camera.update(0); }
	beforeRender() { if (this.active) this.cutaway.beforeRender(this.sight.avatar ? [] : [this.game.character?.getActiveModelGroup?.()]); }
	afterRender() { this.cutaway.afterRender(); }
	isCutAway(object: THREE.Object3D) { return this.active && this.cutaway.isCutAway(object); }
	floorRay(ray: THREE.Ray) { return this.active ? this.cutaway.floorRay(ray) : ray.clone(); }
	ownsPointer(event: MouseEvent) { return this.active && this.camera.owns(event); }
	onPanelResize() { this.changed(); }
	private changed() {
		if (!this.view) return;
		const state = this.state(); this.view.render(state); const insets = this.view.insets(state), key = JSON.stringify(insets);
		if (key !== this.insets) { this.insets = key; this.game.sceneManager.setViewportInsets(insets); }
	}
	private actorId(): string | null { const object = this.game.actorPanel?.object; return object?.userData?.mapObjectType === "viper_actor" ? object.userData.uuid : null; }
	private state(): StudioState {
		const { game } = this, selected = game.editorSelection?.getActiveObject?.(), selectedId = game.editorSelection?.getActiveId?.(), id = this.actorId(), panel = game.actorPanel;
		const cast: StudioState["cast"] = [];
		for (const actor of game.actorSystem.list()) { const object = game.actorSystem.getObject(actor.uuid), def = actor.definition; cast.push({ id: actor.uuid, name: def.name || "Personaje", detail: def.title || ({ still: "Quieto", walk: "Camina", run: "Corre" } as Record<string, string>)[def.gait] || "Quieto", kind: "actor", selected: selected === object || selectedId === (object?.userData.groupId || actor.uuid) }); }
		cast.sort ( (a, b) => a.name.localeCompare(b.name));
		for (const object of game.sceneManager.scene.children) { const places = objectPlaces(object); if (places.length && object.userData.uuid) cast.push({ id: object.userData.uuid, ...this.placeLabel(object, places.map((p) => p.name).join(", ")), kind: "place", selected: selected === object || selectedId === (object.userData.groupId || object.userData.uuid) }); }
		const preview = game.actorSystem.previewState, at = game.actorSystem.previewAt(), routine = id && panel.studioRoutine;
		const walkingTo = at && routine && at.routineId === routine.id ? ownPointAt(routine, routine.points.findIndex((point: any) => point.id === at.pointId))?.point.id : null;
		const transport: StudioState["transport"] = id ? { status: preview.status, label: preview.status === "stopped" ? panel.definition.gait === "still" ? "Quieto en su lugar" : routine?.points?.length ? "Listo para probar" : "Falta el recorrido" : `${preview.status === "paused" ? "En pausa" : preview.isolated ? "Solo la rutina" : "Probando"} · ${preview.label}`, follow: this.follow, points: (routine?.points ?? []).filter((point: any) => !point.auto).map((point: any, index: number) => { const object = game.sceneManager.scene.children.find((o: any) => o.userData.uuid === point.objectId), place = objectPlaces(object).find((p) => p.id === point.placeId); return { id: point.id, number: index + 1, label: place?.name || (point.actions[0] && ACTION_INFO[point.actions[0].type as keyof typeof ACTION_INFO]?.label) || (point.stop ? "Llega" : "Pasa"), kind: place ? "place" : point.stop ? "stop" : "pass", current: walkingTo === point.id, selected: panel.selectedPointId === point.id }; }) } : null;
		return { tool: this.tool, flying: this.camera.flying, space: game.objectInspector?.transformGizmo?.space ?? "local", canUndo: !!game.editorHistory?.canUndo(), canRedo: !!game.editorHistory?.canRedo(), status: panel?.routeStatus ?? this.status, maximized: this.maximized, castOpen: this.castOpen, cast, inspector: id ? { kind: "actor", name: panel.definition.name } : selected ? { kind: "object", name: selected.userData.customName || selected.name || "Objeto", type: "Objeto del mapa" } : { kind: "none" }, inspectorOpen: this.inspectorOpen, transport, camera: this.camera.settings, levels: this.cutaway.levels.map((level) => level.name), sight: { ...this.sight } };
	}
	private actions(): StudioActions { return {
		setTool: (tool) => this.setTool(tool), toggleFlight: () => { this.closeContext(); this.camera.toggleFlight(); }, toggleHelp: () => { this.camera.cancel(); this.view?.toggleHelp(); }, setSpace: (space) => { this.game.objectInspector?.transformGizmo?.setSpace(space); this.changed(); },
		undo: () => this.game.actorPanel?.step("undo"), redo: () => this.game.actorPanel?.step("redo"), focus: () => this.focus(), overview: () => this.focus(true),
		toggleMaximized: () => { this.maximized = !this.maximized; this.changed(); }, save: () => void this.save(), exit: () => this.close(),
		toggleCast: () => { this.castOpen = !this.castOpen; this.changed(); }, select: (id) => this.select(id), selectAndFocus: (id) => { this.select(id); this.focus(); },
		addActor: () => this.addActor(), deselect: () => this.game.editorSelection?.clear("scene"), toggleInspector: () => this.toggleInspector(),
		play: () => { const id = this.actorId(); if (id) this.game.actorSystem.startPreview(id); }, pause: () => this.game.actorSystem.pausePreview(), resume: () => this.game.actorSystem.resumePreview(), restart: () => this.game.actorSystem.restartPreview(), stop: () => this.game.actorSystem.stopPreview(),
		setFollow: (follow) => { this.follow = follow; this.followPosition = null; this.scheduleSave(); this.changed(); }, selectPoint: (id) => this.game.actorPanel?.selectPoint(id),
		setCamera: (settings) => this.camera.setSettings(settings), setSight: (sight) => this.setSight(sight), lookFrom: (view) => this.lookFrom(view),
	}; }
	toggleInspector() { this.inspectorOpen = !this.inspectorOpen; this.changed(); }
	private select(id: string) { const object = this.game.sceneManager.scene.children.find((item: any) => item.userData.uuid === id); if (object && this.game.actorPanel?.overlay.offer(object)) return; if (object) this.game.editorSelection?.selectSingle(object.userData.groupId || id, "scene"); this.changed(); }
	setTool(tool: StudioTool) {
		if (tool === "route" && !this.actorId()) { this.game.showToast?.("Elegí un personaje para dibujar su ruta", "info"); return; }
		if (this.adding) { this.adding = false; this.game.actorPanel?.overlay.endPick(); }
		const wasRoute = this.routing; this.tool = tool; this.camera.hand = tool === "hand";
		if (this.game.sceneManager?.renderer?.domElement?.style) this.game.sceneManager.renderer.domElement.style.cursor = tool === "hand" ? "grab" : "";
		if (wasRoute && tool !== "route") { this.routeActor = null; this.game.actorPanel?.overlay.endPick(); }
		if (tool === "route") { this.routeActor = this.actorId(); this.game.actorPanel?.openTab("routine"); if (this.game.actorSystem.previewState.status === "stopped" && !this.game.actorPanel?.overlay.picking) this.game.actorPanel?.startStudioRoute(); }
		if (["move", "rotate", "scale"].includes(tool)) this.game.objectInspector?.transformGizmo?.setMode(tool === "move" ? "translate" : tool);
		this.game.interaction?.sync(); this.changed();
	}
	private finishTool() { if (this.adding) { this.adding = false; this.game.actorPanel?.overlay.endPick(); this.setTool(this.previousTool); } else if (this.routing) this.setTool("move"); }
	routeControls() { return [this.game.actorPanel?.routeModeControl?.(), button(this.camera.view === "top" ? "Vista libre" : "Ver desde arriba", () => this.lookFrom(this.camera.view === "top" ? "free" : "top")), button("Ver toda la ruta", () => this.frameRoute())].filter((control): control is HTMLElement => !!control); }
	toggleTopRoute() { if (this.topRoute) this.lookFrom("free"); else { this.setTool("route"); this.lookFrom("top"); this.camera.update(1); this.frameRoute(); } }
	/** The piece that carries a place is often a cushion or a base: the furniture and its room say which one it is. */
	private placeLabel(object: any, uses: string) {
		const tree = this.game.editorExplorer?.hierarchy, own = object.userData.customName || "Objeto";
		const parent = tree?.getNode(tree.getNode(object.userData.uuid)?.parentId), room = tree?.getNode(parent?.parentId), label = (node: any) => node?.customName || node?.name;
		return { name: label(parent) || own, detail: label(room) ? `${uses} · ${label(room)}` : uses };
	}
	private frameRoute() { const spots: THREE.Vector3[] = this.game.actorPanel?.routeSpots() ?? []; const box = new THREE.Box3().setFromPoints(spots); if (box.isEmpty()) return;
		// Someone with no route yet is a single spot: show the ground around it, where the first points will go.
		const center = box.getCenter(new THREE.Vector3()), around = new THREE.Vector3(7, 0, 7);
		box.expandByPoint(center.clone().add(around)).expandByPoint(center.clone().sub(around)); this.frame(box, 1.15, false); }
	private lookFrom(view: SceneViewName) {
		this.game.actorShots?.cancel();
		if (view === "top" && this.camera.view !== "top") { this.topRoofs = this.sight.roofsHidden; const body = this.actorId() && this.game.actorSystem.getBody(this.actorId()); if (body) { const levels = this.cutaway.levels; let level = 0; for (let i = 0; i < levels.length; i++) if (levels[i]!.y <= body.position.y + 0.5) level = i; this.sight.level = level; } this.sight.roofsHidden = true; this.applySight(); }
		else if (view !== "top" && this.camera.view === "top" && this.topRoofs !== null) { this.sight.roofsHidden = this.topRoofs; this.topRoofs = null; this.applySight(); }
		this.camera.lookFrom(view); this.game.actorPanel?.overlay.refreshControls(); this.game.actorPanel?.refresh(); this.changed();
	}
	private setSight(next: Partial<StudioSight>) {
		if (next.roofsHidden !== undefined && this.camera.view === "top") this.topRoofs = null;
		const oldFloor = this.cutaway.floor; Object.assign(this.sight, next); this.sight.level = Math.max(0, Math.min(this.cutaway.levels.length - 1, Math.floor(Number(this.sight.level) || 0)));
		this.applySight(); this.scheduleSave(); if (next.level !== undefined && this.camera.view === "top") this.camera.translate(new THREE.Vector3(0, this.cutaway.floor - oldFloor, 0)); this.changed();
	}
	private applySight() {
		this.cutaway.level = this.sight.level; this.cutaway.enabled = this.sight.roofsHidden; this.cutaway.clearAir = !this.sight.fog;
		if (!this.sight.grid) { this.removeGrid(); return; }
		if (!this.grid) { this.grid = new THREE.GridHelper(60, 60); this.grid.userData.isEditorVisualAid = this.grid.userData.ignoreRaycast = true; this.grid.raycast = () => {}; for (const material of Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material]) { material.transparent = true; material.opacity = 0.35; material.depthWrite = false; } this.game.sceneManager.scene.add(this.grid); }
		this.grid.position.y = this.cutaway.floor + 0.02;
	}
	private removeGrid() { if (!this.grid) return; this.grid.removeFromParent(); this.grid.geometry.dispose(); for (const material of Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material]) material.dispose(); this.grid = null; }
	private addActor(at?: THREE.Vector3) {
		if (this.adding) return; this.previousTool = this.tool; if (this.routing) { this.tool = "move"; this.game.actorPanel?.overlay.endPick(); }
		this.adding = true; this.game.interaction?.sync();
		const create = (at: THREE.Vector3) => {
			const item = this.game.constructionMenu.logicItems?.find((entry: any) => entry.type === "viper_actor"); if (!item) return;
			const viewer = this.game.sceneManager.camera.position, scene = this.game.sceneManager.scene;
			item.createObjectInWorld(scene, this.game.world, at, new THREE.Euler(0, Math.atan2(viewer.x - at.x, viewer.z - at.z), 0));
			const object = scene.children[scene.children.length - 1]; if (!object?.userData?.uuid) return;
			(this.game.editableMapObjects ??= []).push(object);
			this.game.editorHierarchy?.addNode({ id: object.userData.uuid, name: object.userData.customName || object.userData.mapObjectType, type: object.userData.mapObjectType, parentId: null, order: this.game.editorHierarchy.getChildren(null).length, isGroup: false });
			this.game.editorExplorer?.renderTree?.(); this.game.constructionMenu.refreshLogicList?.(); recordCreated(this.game, object);
			if (this.game.networkManager?.collaborativeMode) { object.userData.authorId = this.game.networkManager.playerId || "local"; this.game.networkManager.sendEditorPlace({ ...snapshotMapObject(object), rimGroupId: object.userData.rimGroupId }); }
			this.finishTool(); this.game.editorSelection?.selectSingle(object.userData.groupId || object.userData.uuid, "scene");
		};
		if (at) { create(at); return; }
		const started = this.game.actorPanel?.overlay.pick({ hint: "Hacé clic donde va el personaje", standing: 1, onFloor: create, onEnd: () => { if (this.adding) { this.adding = false; this.setTool(this.previousTool); } } });
		if (!started) { this.adding = false; this.setTool(this.previousTool); }
	}
	private focus(all = false) {
		this.game.actorShots?.cancel();
		const object = all ? null : this.game.editorSelection?.getActiveObject?.(), box = new THREE.Box3();
		const point = !all && (this.routing || this.game.actorPanel?.activeTab === "routine") ? this.game.actorPanel?.selectedPointSpot() : null;
		const body = object && this.game.actorSystem?.getBody(object.userData.uuid);
		if (point) box.setFromCenterAndSize(point, new THREE.Vector3(1.5, 1.5, 1.5));
		else if (body) box.copy(this.bodyBox(body));
		else if (object?.userData.mapObjectType === "group_pivot") {
			// A group is selected through its pivot: what has to fit on screen is everything inside it.
			const inside = new Set((this.game.editorHierarchy?.getDescendants(object.userData.groupId) ?? []).map((node: any) => node.id));
			for (const child of this.game.sceneManager.scene.children) if (inside.has(child.userData.uuid)) box.union(this.visibleBox(child));
			if (box.isEmpty()) box.setFromObject(object);
		} else if (object) box.setFromObject(object);
		else {
			// A big ground would leave the map tiny, so it only counts when there is nothing else.
			const ground = new THREE.Box3();
			for (const child of this.game.sceneManager.scene.children) if (child.userData.isEditableMapObject) {
				const own = this.visibleBox(child), size = own.getSize(new THREE.Vector3());
				(Math.max(size.x, size.z) > 40 && size.y < 2 ? ground : box).union(own);
			}
			if (box.isEmpty()) box.copy(ground);
		}
		if (body && !point) this.frameActor(box, body); else this.frame(box, 1.35, !!object);
	}
	/** What is seen of an object, without its invisible areas and helpers. */
	private visibleBox(object: THREE.Object3D) {
		const box = new THREE.Box3(), part = new THREE.Box3(); object.updateWorldMatrix(true, true);
		object.traverseVisible((node: any) => {
			if (!node.isMesh || node.userData.ignoreRaycast || node.material?.visible === false || node.material?.opacity === 0) return;
			if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
			box.union(part.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld));
		});
		return box;
	}
	/** Someone standing by a wall or a window: from the current side the camera would end up outside, so it takes the nearest side with room. */
	private frameActor(box: THREE.Box3, body: { rigidBody: RAPIER.RigidBody }) {
		const center = box.getCenter(new THREE.Vector3()), { yaw, pitch } = this.camera.orientation, wanted = box.getSize(new THREE.Vector3()).length() * 1.6;
		let best = { yaw, room: 0 };
		for (const turn of [0, 40, -40, 80, -80, 120, -120, 180]) {
			const side = yaw + THREE.MathUtils.degToRad(turn), back = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(pitch, side, 0, "YXZ"));
			const hit = this.game.world?.castRay(new RAPIER.Ray(center, back), wanted + .25, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, (0x0002 << 16) | 0xfffd, undefined, body.rigidBody, (collider: RAPIER.Collider) => collider.parent()?.handle !== this.game.character?.rigidBody?.handle);
			const room = hit ? hit.timeOfImpact - .25 : wanted;
			if (room > best.room) best = { yaw: side, room };
			if (room >= wanted) break;
		}
		this.camera.focus(box, { margin: 1.35, yaw: best.yaw, maxDistance: best.room < wanted ? Math.max(1.2, best.room) : undefined });
	}
	private frame(box: THREE.Box3, margin: number, avoidWalls: boolean) {
		if (box.isEmpty()) return;
		const back = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(this.camera.orientation.pitch, this.camera.orientation.yaw, 0, "YXZ"));
		const skip = box.getSize(new THREE.Vector3()).length() / 2, origin = box.getCenter(new THREE.Vector3()).addScaledVector(back, skip);
		const hit = avoidWalls ? this.depthAt(new THREE.Ray(origin, back)) : null;
		this.camera.focus(box, { margin, maxDistance: hit === null ? undefined : Math.max(1.2, skip + hit - 0.25) });
	}
	handleKey(event: KeyboardEvent) {
		if (!this.active) return false;
		if (this.contextMenu) {
			const items = Array.from(this.contextMenu.querySelectorAll<HTMLElement>("button")), index = items.indexOf(document.activeElement as HTMLElement);
			if (event.key === "Escape") { this.closeContext(); return true; }
			if (event.key === "ArrowDown" || event.key === "ArrowUp") { items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus(); return true; }
			if (event.key === "Enter") { (document.activeElement as HTMLElement)?.click(); return true; }
		}
		if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) { this.camera.cancel(); return false; }
		if (event.key === "?" || event.key === "¿") { this.camera.cancel(); this.view?.toggleHelp(); return true; }
		if (this.camera.handleKey(event)) { this.game.actorShots?.cancel(); return true; }
		if (event.key === "Enter" && this.camera.flying) {
			// The click of someone without a mouse.
			if (event.repeat) return true;
			if (this.game.actorPanel?.overlay.picking) this.game.actorPanel.overlay.pickAtCentre();
			else { const { object } = this.mapHit({ clientX: 0, clientY: 0 } as MouseEvent); if (object) this.select(object.userData.uuid); else this.game.editorSelection?.clear("scene"); }
			return true;
		}
		const key = event.key.toLowerCase();
		if ((event.ctrlKey || event.metaKey) && key === "s") { void this.save(); return true; }
		if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) { this.game.actorPanel?.step(key === "y" || event.shiftKey ? "redo" : "undo"); return true; }
		if ((event.ctrlKey || event.metaKey) && key === "p") { const preview = this.game.actorSystem.previewState; if (event.shiftKey) this.game.actorSystem.pausePreview(); else if (preview.status === "stopped") { const id = this.actorId(); if (id) this.game.actorSystem.startPreview(id); } else this.game.actorSystem.stopPreview(); return true; }
		if (event.ctrlKey || event.metaKey || event.altKey) return false;
		if (event.shiftKey && event.code === "Space") { this.maximized = !this.maximized; this.changed(); return true; }
		if (event.code === "Numpad1" || event.code === "Numpad3" || event.code === "Numpad7" || event.code === "Numpad5") { this.lookFrom(({ Numpad1: "front", Numpad3: "right", Numpad7: "top", Numpad5: "free" } as Record<string, SceneViewName>)[event.code]!); return true; }
		if (event.code === "NumpadDecimal") { this.focus(); return true; }
		if (key === "tab") { const actors = Array.from(this.game.actorSystem.list()) as { uuid: string }[]; if (actors.length) { const current = actors.findIndex(actor => actor.uuid === this.actorId()); const next = current < 0 ? (event.shiftKey ? actors.length - 1 : 0) : (current + (event.shiftKey ? -1 : 1) + actors.length) % actors.length; this.select(actors[next].uuid); this.focus(); } return true; }
		if (key === "escape") { if (this.view?.closeHelp?.()) return true; if (this.game.objectInspector?.transformGizmo?.cancelInteraction?.()) return true; if (this.adding || this.routing) this.finishTool(); else if (!this.view?.closePopover()) this.game.editorSelection?.clear("scene"); return true; }
		if (event.shiftKey && /^[1-5]$/.test(event.code.replace("Digit", ""))) return true;
		if (key === "f" && event.shiftKey) { this.follow = !this.follow; this.followPosition = null; this.scheduleSave(); this.changed(); } else if (key === "f") this.focus(); else if (key === "g") this.setSight({ grid: !this.sight.grid }); else if (key === "h") { this.castOpen = !this.castOpen; this.changed(); }
		else if (key === "x") { const gizmo = this.game.objectInspector?.transformGizmo; gizmo?.setSpace(gizmo.space === "local" ? "world" : "local"); this.changed(); }
		else if (["q", "w", "e", "r", "t", "v"].includes(key)) this.setTool(({ q: "hand", w: "move", e: "rotate", r: "scale", t: "route", v: "select" } as Record<string, StudioTool>)[key]!);
		else if (key >= "1" && key <= "5") this.setTool((["select", "move", "rotate", "scale", "route"] as StudioTool[])[Number(key) - 1]!);
		return /^[a-z0-9]$/.test(key);
	}
	private async save() {
		const id = this.mapId; if (!id || !this.game.saveMap) { this.status = { text: "No hay mapa para guardar", tone: "error" }; this.changed(); return; }
		this.status = { text: "Guardando…", tone: "busy" }; this.changed();
		try { const saved = await savePlatformMapForRoom(id, this.game.saveMap()); if (saved) this.game.activePlatformMap = saved; this.status = { text: "Guardado", tone: "ok" }; }
		catch (error: any) { this.status = { text: `Error: ${error?.message || error}`, tone: "error" }; }
		this.changed();
	}
}
