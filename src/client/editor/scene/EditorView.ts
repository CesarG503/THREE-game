import { offersInteraction } from "../../input/interactionPrompt";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { SceneViewCamera } from "./SceneViewCamera";
import { SceneGizmo } from "./SceneGizmo";

/** Flying around while editing, with the same camera as the Actors Studio. The tree, the handles and the
 * selection keep working; the character waits where it was and its own camera comes back on closing. */
export class EditorView {
	private camera: SceneViewCamera;
	private gizmo: SceneGizmo | null = null;
	private bar: HTMLElement | null = null;
	private hint: HTMLElement | null = null;

	constructor(private game: any) {
		const canvas = game.sceneManager.renderer.domElement;
		this.camera = new SceneViewCamera({
			camera: game.sceneManager.camera, canvas,
			inViewport: (target) => this.active && target === canvas,
			depthAt: (ray) => this.depthAt(ray),
			onChange: () => this.describe(),
			onContext: (x, y) => this.game.inspectAt?.(x, y),
		});
	}

	get active() { return this.camera.active; }
	get flying() { return this.camera.flying; }
	/** Shadows and nearby detail follow this point. */
	get center() { const { position } = this.camera.pose; return this.camera.pivot.sub(position).clampLength(0, 40).add(position); }
	get position() { return this.camera.pose.position; }

	private get allowed() {
		const { game } = this;
		return game.gameMode === "editor" && !game.actorStudio?.active && !game.vehicleStudio?.active && !game.observerCamera?.active && !game.character?.isDead &&
			!game.constructionMenu?.logicSystem?.isEditingMap && !game.constructionMenu?.terrainPanel?.worldEditor?.active;
	}
	open(): boolean {
		if (this.active) return true;
		if (!this.allowed) return false;
		if (document.pointerLockElement) document.exitPointerLock();
		this.game.inputManager?.reset();
		this.camera.open();
		this.gizmo = new SceneGizmo((view) => this.camera.lookFrom(view));
		this.gizmo.root.style.cssText = "position:fixed;right:18px;top:66px;z-index:985";
		this.bar = document.createElement("div"); this.bar.id = "viper-editor-view-bar";
		this.bar.style.cssText = "position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:985;display:flex;align-items:center;gap:10px;padding:6px 8px 6px 14px;border-radius:10px;background:rgba(12,18,29,.85);color:#e8f1f5;font:13px system-ui;box-shadow:0 2px 8px #0008";
		this.hint = document.createElement("span");
		const exit = document.createElement("button");
		exit.type = "button"; exit.textContent = "Salir";
		exit.style.cssText = "border:1px solid #5ce1e6;border-radius:7px;background:#102631;color:#eff;padding:5px 10px;cursor:pointer;font:600 13px system-ui";
		exit.onpointerdown = (event) => event.preventDefault();
		exit.onclick = () => this.close();
		this.bar.append(this.hint, exit);
		document.body.append(this.gizmo.root, this.bar);
		this.describe();
		this.mark(true);
		this.game.interaction?.sync();
		return true;
	}
	close() {
		if (!this.active) return;
		this.camera.close();
		this.gizmo?.dispose(); this.gizmo = null;
		this.bar?.remove(); this.bar = this.hint = null;
		this.mark(false);
		this.game.inputManager?.reset();
		this.game.interaction?.sync();
	}
	toggle() { if (this.active) this.close(); else if (!this.open()) this.game.showToast?.("Cierra primero la herramienta que está abierta", "info"); }
	dispose() { this.close(); this.camera.dispose(); }

	/** The player's own HUD says nothing here, and the button in the bar shows the view is on. */
	private mark(on: boolean) {
		if (!document.getElementById("viper-editor-view-style")) {
			const style = document.createElement("style"); style.id = "viper-editor-view-style";
			style.textContent = "body.viper-editor-view :is(#inventory-container,#crosshair,#game-hud-layer){visibility:hidden!important}body.viper-prefab-editing #viper-editor-view-bar{display:none!important}#viper-editor-quick [aria-pressed=true]{background:#1d6470!important;color:#fff!important}";
			document.head.append(style);
		}
		document.body.classList.toggle("viper-editor-view", on);
		document.getElementById("viper-free-camera")?.setAttribute("aria-pressed", String(on));
	}
	private describe() {
		if (!this.hint) return;
		const speed = this.camera.settings.speed.toLocaleString("es", { maximumFractionDigits: 1 });
		this.hint.textContent = this.camera.flying ? `Volando a ${speed} m/s · la rueda cambia la velocidad` : "Clic derecho + WASD para volar · F enfoca · rueda acerca";
	}
	/** Frames nodes of the tree, opening the view if needed. */
	focus(ids: string[] = this.game.editorSelection?.getSelectedIds() ?? []): boolean {
		const box = new THREE.Box3(), { editorHierarchy: tree, editorGroupManager } = this.game;
		this.game.sceneManager.scene.updateMatrixWorld();
		for (const id of ids) for (const node of [tree.getNode(id), ...tree.getDescendants(id)]) {
			const object = node && !node.isGroup ? this.game.resolveObject3D(node.id) : null;
			if (!object) continue;
			// A lamp carries the outline of its reach, far larger than the lamp and than the room it is in.
			if (object.userData.mapObjectType === "logic_light") box.union(new THREE.Box3().setFromCenterAndSize(object.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 1)));
			else box.union(new THREE.Box3().setFromObject(object));
		}
		// A group with nothing inside still has a place.
		if (box.isEmpty()) for (const id of ids) if (tree.getNode(id)?.isGroup) box.expandByPoint(editorGroupManager.getOrCreatePivotProxy(id).position);
		if (box.isEmpty() || !this.open()) return false;
		// The tree and its tools cover the left; what is focused stays in the centre, so orbiting keeps it there.
		const covered = document.getElementById("viper-editor-tool-strip")?.getBoundingClientRect().right ?? 0;
		this.camera.focus(box, { free: { x: Math.min(1, Math.max(0.4, 1 - (2 * covered) / window.innerWidth)), y: 0.8 } });
		return true;
	}
	/** True when the key was for the camera. */
	handleKey(event: KeyboardEvent): boolean {
		if (this.game.gameMode !== "editor" || this.game.actorStudio?.active || this.game.vehicleStudio?.active || this.game.observerCamera?.active) return false;
		const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
		if (this.active) {
			if (["menu", "overlay", "paused", "suspended"].includes(this.game.interaction?.state)) { this.camera.cancel(); return false; }
			// A focused button keeps its own keys.
			if ((event.code === "Space" || event.code === "Enter") && document.activeElement instanceof HTMLButtonElement) return false;
			if (this.camera.handleKey(event)) return true;
		}
		if (event.code !== "KeyF" || !plain || !(this.active || this.game.editorExplorer?.isVisible) || !this.game.editorSelection?.getCount()) return false;
		// Walking up to a door with something selected: the screen says F opens it.
		if (!this.active && offersInteraction()) return false;
		if (!event.repeat) this.focus();
		return true;
	}

	private depthAt(ray: THREE.Ray): number | null {
		const hit = this.game.world?.castRay(new RAPIER.Ray(ray.origin, ray.direction), 1000, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.game.character?.rigidBody);
		return hit ? hit.timeOfImpact ?? hit.toi : null;
	}
	update(dt: number): boolean {
		if (!this.active) return false;
		if (!this.allowed) { this.close(); return false; }
		if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) this.camera.cancel();
		const updated = this.camera.update(dt), { yaw, pitch } = this.camera.orientation;
		this.gizmo?.update(yaw, pitch, this.camera.view);
		return updated;
	}
	// The rest of what the loop asks of a borrowed camera.
	beforeRender() {}
	afterRender() {}
	isCutAway() { return false; }
	floorRay(ray: THREE.Ray) { return ray.clone(); }
	ownsPointer(event: MouseEvent) { return this.camera.owns(event); }
}
