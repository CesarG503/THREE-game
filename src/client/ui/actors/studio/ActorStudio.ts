import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { SceneViewCamera, type SceneViewPose } from "../../../editor/scene/SceneViewCamera";
import { SceneGizmo } from "../../../editor/scene/SceneGizmo";
import { SceneCutaway } from "../../../editor/scene/SceneCutaway";
import { savePlatformMapForRoom } from "../../../platform/mapRuntime";
import { ensureStudioStyles } from "./studioStyles";

const poses = new Map<string, SceneViewPose>();

export class ActorStudio {
	private camera: SceneViewCamera;
	private cutaway: SceneCutaway;
	private root: HTMLElement | null = null;
	private explorerWasVisible = false;
	private tool = "move";
	private maximized = false;
	private status: HTMLElement | null = null;
	private events: AbortController | null = null;
	private gizmo: SceneGizmo | null = null;
	private list: HTMLElement | null = null;
	private listSignature = "";
	private listAge = 0;
	private listExpanded = false;
	private lastFrame = 0;
	private lastYaw = NaN;
	private lastPitch = NaN;
	private lastView = "";
	constructor(private game: any) {
		const canvas = game.sceneManager.renderer.domElement;
		this.cutaway = new SceneCutaway(() => game.sceneManager.scene);
		this.camera = new SceneViewCamera({ camera: game.sceneManager.camera, canvas,
			inViewport: (target) => target === canvas || !!(target instanceof Element && target.closest("#viper-actor-overlay")),
			depthAt: (ray) => this.depthAt(ray), onChange: () => this.saveSettings() });
		try { const settings = JSON.parse(localStorage.getItem("viper.actorStudio.camera") || "{}"); this.camera.setSettings(settings); } catch { /* Storage can be unavailable. */ }
	}
	get active() { return this.camera.active; }
	get navigating() { return this.camera.dragging; }
	get routing() { return false; }
	get gizmoEnabled() { return this.tool !== "select" && this.tool !== "route"; }
	get center() { const pose = this.camera.pose; return this.camera.pivot.sub(pose.position).clampLength(0, 40).add(pose.position); }
	private get mapId(): string { return String(this.game.roomId || this.game.activePlatformMap?.id || ""); }
	private saveSettings() { try { localStorage.setItem("viper.actorStudio.camera", JSON.stringify(this.camera.settings)); } catch { /* Storage can be unavailable. */ } }
	private depthAt(ray: THREE.Ray): number | null {
		const adjusted = this.cutaway.floorRay(ray), skipped = adjusted.origin.distanceTo(ray.origin);
		const hit = this.game.world?.castRay(new RAPIER.Ray(adjusted.origin, adjusted.direction), 1000, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, (0x0002 << 16) | 0xfffd, undefined, this.game.character?.rigidBody);
		return hit ? skipped + hit.timeOfImpact : null;
	}
	open() {
		if (this.active || this.game.gameMode !== "editor" || !this.game.constructionMenu || this.game.character?.isDead || this.game.constructionMenu.logicSystem?.isEditingMap || this.game.constructionMenu.terrainPanel?.worldEditor?.active) return;
		if (window.innerWidth <= 900) { this.game.showToast?.("Actors Studio necesita una pantalla más ancha", "info"); return; }
		this.game.actorPanel?.closeDirector();
		this.game.interaction?.cancelGesture();
		if (this.game.constructionMenu.isVisible) this.game.constructionMenu.toggle();
		if (document.pointerLockElement) document.exitPointerLock();
		this.explorerWasVisible = !!this.game.editorExplorer?.isVisible;
		if (this.explorerWasVisible) this.game.editorExplorer.toggleVisibility();
		this.game.inputManager?.reset();
		ensureStudioStyles(); this.build(); document.body.classList.add("viper-actor-studio");
		this.cutaway.clearAir = true;
		let floor = 0; for (const actor of this.game.actorSystem.list()) floor = Math.min(floor, actor.body.position.y);
		this.cutaway.reset(floor);
		this.events = new AbortController(); window.addEventListener("resize", () => this.onPanelResize(), { signal: this.events.signal });
		window.addEventListener("wheel", (event) => { if (event.target === this.game.sceneManager.renderer.domElement) this.game.actorShots?.cancel(); }, { capture: true, signal: this.events.signal });
		this.lastFrame = performance.now(); this.onPanelResize(); this.camera.open(poses.get(this.mapId));
		if (!poses.has(this.mapId)) this.startPose();
		this.game.actorPanel?.studioResize(); this.setTool("move"); this.game.interaction?.sync();
	}
	/** The first time on a map: the selected character, or the whole cast, from above their shoulders. */
	private startPose() {
		const selected = this.game.actorSystem?.getBody(this.game.actorPanel?.object?.userData?.uuid), box = new THREE.Box3();
		for (const body of selected ? [selected] : Array.from(this.game.actorSystem.list(), (actor: any) => actor.body)) box.union(this.bodyBox(body));
		if (box.isEmpty()) return;
		const yaw = selected ? selected.yaw + THREE.MathUtils.degToRad(35) : THREE.MathUtils.degToRad(35);
		this.camera.setPose({ ...this.camera.pose, yaw, pitch: THREE.MathUtils.degToRad(selected ? -20 : -32) });
		this.frame(box, selected ? 2.2 : 1.5, !!selected);
		this.camera.update(1);
	}
	private bodyBox(body: { position: THREE.Vector3; height: number }) {
		const half = body.height / 3.6, { x, y, z } = body.position;
		return new THREE.Box3(new THREE.Vector3(x - half, y, z - half), new THREE.Vector3(x + half, y + body.height, z + half));
	}
	close() {
		if (!this.active) return;
		this.game.actorSystem?.stopPreview(); this.game.actorPanel?.overlay.endPick();
		this.events?.abort(); this.events = null; this.game.actorShots?.cancel();
		poses.set(this.mapId, this.camera.pose); this.camera.close(); this.cutaway.clear();
		this.game.sceneManager.setViewportInsets(null); document.body.classList.remove("viper-actor-studio");
		for (const name of ["--st-left", "--st-right", "--st-top", "--st-bottom"]) document.body.style.removeProperty(name);
		this.gizmo?.dispose(); this.gizmo = null; this.lastYaw = this.lastPitch = NaN; this.lastView = ""; this.list = null; this.listSignature = ""; this.root?.remove(); this.root = null; this.status = null; this.maximized = false;
		if (this.explorerWasVisible && !this.game.editorExplorer?.isVisible) this.game.editorExplorer?.toggleVisibility();
		this.game.objectInspector?.transformGizmo?.setSpace?.("local"); this.game.actorPanel?.studioResize(); this.game.interaction?.sync();
	}
	toggle() { if (this.active) this.close(); else this.open(); }
	dispose() { this.close(); this.camera.dispose(); }
	update() {
		if (!this.active) return false;
		// The game's clock is read by others during the frame and loses time; a camera needs the real one.
		const now = performance.now(), dt = Math.min(0.25, (now - this.lastFrame) / 1000);
		this.lastFrame = now;
		 this.cutaway.update(dt); this.listAge += dt; if (this.listAge >= 0.25) { this.listAge = 0; this.refreshList(); } if (this.camera.dragging) this.game.actorShots?.cancel(); const updated = this.camera.update(dt); const { yaw, pitch } = this.camera.orientation; if (yaw !== this.lastYaw || pitch !== this.lastPitch || this.camera.view !== this.lastView) { this.lastYaw = yaw; this.lastPitch = pitch; this.lastView = this.camera.view; this.gizmo?.update(yaw, pitch, this.camera.view); } return updated; }
	beforeRender() { if (this.active) this.cutaway.beforeRender([this.game.character?.getActiveModelGroup?.()]); }
	afterRender() { this.cutaway.afterRender(); }
	isCutAway(object: THREE.Object3D) { return this.active && this.cutaway.isCutAway(object); }
	floorRay(ray: THREE.Ray) { return this.active ? this.cutaway.floorRay(ray) : ray.clone(); }
	ownsPointer(event: MouseEvent) { return this.active && this.camera.owns(event); }
	onPanelResize() {
		if (!this.root) return;
		const right = this.maximized ? 0 : this.game.actorPanel?.size === "collapsed" && this.game.actorPanel?.isOpen ? 48 : window.innerWidth >= 1700 ? 300 : 292;
		const left = this.maximized ? 0 : window.innerWidth >= 1500 && this.listExpanded ? 184 : 48;
		for (const [name, value] of Object.entries({ left, right, top: 44, bottom: 0 })) document.body.style.setProperty(`--st-${name}`, `${value}px`);
		this.game.sceneManager.setViewportInsets({ left, right, top: 44, bottom: 0 });
	}
	private refreshList() {
		if (!this.list) return;
		const actors = Array.from(this.game.actorSystem.list()) as { uuid: string; definition: { name: string } }[];
		const active = this.game.editorSelection?.getActiveId?.();
		const signature = JSON.stringify([active, this.listExpanded, actors.map((actor) => [actor.uuid, actor.definition.name])]);
		if (signature === this.listSignature) return; this.listSignature = signature; this.list.classList.toggle("expanded", this.listExpanded);
		this.list.replaceChildren();
		const toggle = document.createElement("button"); toggle.textContent = this.listExpanded ? "‹" : "›"; toggle.title = toggle.ariaLabel = this.listExpanded ? "Contraer personajes" : "Mostrar personajes"; toggle.onpointerdown = (event) => event.preventDefault(); toggle.onclick = () => { this.listExpanded = !this.listExpanded; this.listSignature = ""; this.refreshList(); this.onPanelResize(); }; this.list.append(toggle);
		for (const actor of actors) {
			const object = this.game.actorSystem.getObject(actor.uuid), name = actor.definition.name || "Personaje", button = document.createElement("button");
			button.textContent = this.listExpanded ? name : name.slice(0, 2).toUpperCase(); button.title = button.ariaLabel = name; button.classList.toggle("on", active === (object?.userData.groupId || actor.uuid));
			button.onpointerdown = (event) => event.preventDefault(); button.onclick = () => this.game.editorSelection?.selectSingle(object?.userData.groupId || actor.uuid, "scene"); button.ondblclick = () => this.focus(); this.list.append(button);
		}
	}
	private setTool(tool: string) { this.tool = tool; if (["move", "rotate", "scale"].includes(tool)) this.game.objectInspector?.transformGizmo?.setMode(tool === "move" ? "translate" : tool); this.game.interaction?.sync(); this.root?.querySelectorAll<HTMLElement>("[data-tool]").forEach((button) => button.classList.toggle("on", button.dataset.tool === tool)); }
	private focus(all = false) {
		const object = all ? null : this.game.editorSelection?.getActiveObject?.();
		const box = new THREE.Box3();
		const body = object && this.game.actorSystem?.getBody(object.userData.uuid);
		if (body) box.copy(this.bodyBox(body));
		else if (object) box.setFromObject(object);
		else for (const child of this.game.sceneManager.scene.children) if (child.userData.isEditableMapObject) box.union(new THREE.Box3().setFromObject(child));
		this.frame(box, 1.35, !!object);
	}
	/** Keeps the angle. With a wall in between, the camera stays on the near side of it. */
	private frame(box: THREE.Box3, margin: number, avoidWalls: boolean) {
		if (box.isEmpty()) return;
		const back = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(this.camera.orientation.pitch, this.camera.orientation.yaw, 0, "YXZ"));
		const skip = box.getSize(new THREE.Vector3()).length() / 2, origin = box.getCenter(new THREE.Vector3()).addScaledVector(back, skip);
		const hit = avoidWalls ? this.depthAt(new THREE.Ray(origin, back)) : null;
		this.camera.focus(box, { margin, maxDistance: hit === null ? undefined : Math.max(1.2, skip + hit - 0.25) });
	}
	handleKey(event: KeyboardEvent) {
		if (!this.active) return false;
		if (this.camera.handleKey(event)) return true;
		if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) return false;
		const key = event.key.toLowerCase();
		if ((event.ctrlKey || event.metaKey) && key === "s") { void this.save(); return true; }
		if (event.ctrlKey || event.metaKey || event.altKey) return false;
		if (key === "escape") { if (!this.game.objectInspector?.transformGizmo?.cancelInteraction?.()) this.game.editorSelection?.clear("scene"); return true; }
		if (key === "f") this.focus();
		else if (key === "r") this.setTool(({ move: "rotate", rotate: "scale", scale: "move" } as Record<string, string>)[this.tool] || "move");
		else if (key >= "1" && key <= "4") this.setTool(["select", "move", "rotate", "scale"][Number(key) - 1]!);
		return /^[a-z0-9]$/.test(key);
	}
	private async save() { const id = this.mapId; if (!id || !this.game.saveMap) { if (this.status) this.status.textContent = "No hay mapa para guardar"; return; } if (this.status) this.status.textContent = "Guardando…"; try { const saved = await savePlatformMapForRoom(id, this.game.saveMap()); if (saved) this.game.activePlatformMap = saved; if (this.status) this.status.textContent = "Guardado"; } catch (error: any) { if (this.status) this.status.textContent = `Error: ${error?.message || error}`; } }
	private build() {
		this.listExpanded = window.innerWidth >= 1500;
		const root = document.createElement("div"); root.id = "viper-actor-studio";
		const bar = document.createElement("nav"); bar.className = "st-bar"; const brand = document.createElement("strong"); brand.textContent = "ACTORS STUDIO"; bar.append(brand);
		const add = (label: string, action: () => void, tool?: string) => { const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.title = label; button.setAttribute("aria-label", label); if (tool) button.dataset.tool = tool; button.onpointerdown = (event) => event.preventDefault(); button.onclick = action; bar.append(button); };
		for (const [label, tool] of [["Seleccionar (1)", "select"], ["Mover (2)", "move"], ["Rotar (3)", "rotate"], ["Escalar (4)", "scale"]]) add(label!, () => this.setTool(tool!), tool);
		add("Local / Global", () => { const gizmo = this.game.objectInspector?.transformGizmo; gizmo?.setSpace?.(gizmo.space === "local" ? "world" : "local"); });
		add("Deshacer", () => this.game.actorPanel?.step("undo")); add("Rehacer", () => this.game.actorPanel?.step("redo"));
		add("Enfocar (F)", () => this.focus()); add("Vista general", () => this.focus(true));
		add("Maximizar mapa", () => { this.maximized = !this.maximized; root.classList.toggle("maximized", this.maximized); this.onPanelResize(); });
		this.status = document.createElement("span"); this.status.setAttribute("role", "status"); bar.append(this.status); add("Guardar", () => void this.save()); add("Salir", () => this.close());
		const side = document.createElement("aside"); side.className = "st-help"; side.innerHTML = "<strong>Controles</strong><p>Clic derecho + mouse: mirar<br>W A S D: avanzar<br>Q/E: bajar/subir<br>Shift: más rápido<br>Rueda: acercar o velocidad<br>Botón central: desplazar<br>Alt + clic: orbitar<br>F: enfocar</p>";
		this.list = document.createElement("aside"); this.list.className = "st-list";
		this.gizmo = new SceneGizmo((view) => this.camera.lookFrom(view)); this.gizmo.root.classList.add("st-orientation"); root.append(bar, side, this.list, this.gizmo.root); document.body.append(root); this.root = root; this.refreshList();
	}
}
