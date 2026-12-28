import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { SceneViewCamera } from "../editor/scene/SceneViewCamera";
import { FlightPad } from "../editor/scene/FlightPad";
import { ensureViperTheme } from "../ui/viperTheme";
import { canOpenObserver, chooseDirectorShot, validateObserverRequest, type ObserverRequest } from "./observerContract.js";

type Target = { id: string; object: THREE.Object3D; kind: string; name?: string };

/** A remote player carries three bodies and shows one of them. */
export function playerBody(peer: any): THREE.Object3D | null {
  const bodies = [peer.polygonModelSkin?.model, peer.polygonModel?.model, peer.glbModel?.model, peer.model, peer.mesh].filter(Boolean);
  return bodies.find(body => body.visible) ?? null;
}

export function resolveObserverTargets(scene: THREE.Object3D | null | undefined, peers: any[] = []): Target[] {
  if (!scene) return [];
  const targets: Target[] = [];
  const add = (id: string, object: THREE.Object3D | null | undefined, kind: string) => {
    if (!object || !object.visible || !id) return;
    for (let node: THREE.Object3D | null = object; node; node = node.parent) {
      if (!node.visible || node.userData?.invisible || node.userData?.hidden) return;
    }
    if (!targets.some(item => item.id === id)) targets.push({ id, object, kind });
  };
  for (const peer of peers) add(String(peer.playerId), playerBody(peer), "player");
  scene.traverse(child => {
    const id = String(child.userData?.uuid ?? child.uuid);
    if (child.userData?.mapObjectType === "motorbike") add(id, child, "vehicle");
    else if (child.userData?.logicProperties?.race && child.userData?.isEditableMapObject) add(id, child, "race");
    else if (child.userData?.isEditableMapObject && child.userData?.mapObjectType !== "logic_camera") add(id, child, "object");
  });
  return targets;
}

export class ObserverCamera {
	readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 1800);
	readonly view = document.createElement("section");
	private canvas: HTMLCanvasElement;
	private controls: SceneViewCamera;
	private pad: FlightPad;
	private open = false;
	private full = false;
	private grantSpectator = false;
	private saved: { position: THREE.Vector3; quaternion: THREE.Quaternion; up: THREE.Vector3; fov: number; near: number; far: number; zoom: number } | null = null;
	private explorerWasVisible = false;
	private target: Target | null = null;
	private targetPosition: THREE.Vector3 | null = null;
	private targets: Target[] = [];
	private director = false;
	private seenRaceStates = new Map<string, string>();
	private targetOptionsSignature = "";
	private refreshAge = 1;
	private coach = document.createElement("div");
	private coachStep = 0;
	private returnTarget: Target | null = null;
	private returnUntil = 0;
	private statusUntil = 0;
	private lastOrbit = 0;
	private flightHint = document.createElement("div");
	private status = document.createElement("span");
	private list = document.createElement("div");
	private downloadLink = document.createElement("a");
	private pendingCapture: { resolve: (result: { mimeType: string; size: number; dataUrl: string }) => void; reject: (error: Error) => void } | null = null;
	private captureUrl: string | null = null;
	private events = new AbortController();
	constructor(private game: any) {
		this.canvas = game.sceneManager.renderer.domElement;
		this.controls = new SceneViewCamera({ camera: this.camera, canvas: this.canvas, direct: true, anchored: () => !!this.target, inViewport: target => this.active && target === this.canvas, depthAt: ray => this.depthAt(ray), onTap: (x, y) => this.tap(x, y) });
		this.pad = new FlightPad((code, down) => { if (down) { this.unfollow(); if (this.coachStep === 1) { this.coachStep++; this.updateCoach(); } } this.controls.press(code, down); });
		ensureViperTheme();
		if (!document.getElementById("viper-observer-style")) {
			const style = document.createElement("style"); style.id = "viper-observer-style"; style.textContent = `body.viper-observer :is(#editor-hierarchy-explorer,#viper-editor-quick,#inventory-container,#crosshair,#chat-hint,#chat-container,#chat-messages,#chat-input-container,#chat-input,#game-hud-layer,#viper-gizmo-mode-badge,#aerial-grid-status,.vat-prompt){display:none!important}#viper-observer-view{position:fixed;inset:0;z-index:1200;pointer-events:none;color:#f1f5f9;font:13px var(--viper-font-ui)}#viper-observer-view.small{inset:auto 18px 18px auto;width:min(34vw,420px);aspect-ratio:16/9;border:1px solid #64748b;border-radius:8px;overflow:hidden}#viper-observer-view button,#viper-observer-view a{pointer-events:auto;color:inherit;font:600 13px var(--viper-font-ui);min-height:36px;border:1px solid rgba(148,163,184,.16);background:#0e1622;border-radius:7px;padding:0 10px;cursor:pointer}#viper-observer-view button:hover,#viper-observer-view button[aria-pressed=true]{border-color:var(--viper-accent)}#viper-observer-view .ob-bar{position:absolute;top:8px;left:12px;right:12px;display:flex;gap:6px;align-items:center;pointer-events:auto}#viper-observer-view .ob-status{background:#0b111a;padding:10px;border-radius:8px;margin-right:auto}#viper-observer-view .ob-column label{display:block;margin-top:10px;color:#a9b6c6;font-size:12px}#viper-observer-view .ob-column{position:absolute;top:55px;left:12px;max-height:calc(100% - 200px);box-sizing:border-box;width:220px;background:#0b111a;border:1px solid rgba(148,163,184,.16);border-radius:8px;padding:10px;display:flex;flex-direction:column;pointer-events:auto}#viper-observer-view .ob-list{overflow:auto;display:grid;gap:4px}#viper-observer-view .ob-list button{text-align:left}#viper-observer-view .ob-pad{position:absolute;bottom:18px;left:12px}#viper-observer-view .ob-flight{position:absolute;inset:0;pointer-events:none}#viper-observer-view .ob-cross{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:24px}#viper-observer-view .ob-flight-line{position:absolute;left:50%;bottom:70px;transform:translateX(-50%);background:#0b111a;padding:8px;border-radius:6px}@keyframes ob-pulse{50%{filter:brightness(1.8)}}#viper-observer-view .ob-pulse{animation:ob-pulse 1.3s infinite}@media(prefers-reduced-motion:reduce){#viper-observer-view .ob-pulse{animation:none}}#viper-observer-view .ob-coach{position:absolute;bottom:25px;left:50%;transform:translateX(-50%);background:#0b111a;padding:8px;border-radius:6px}#viper-observer-view [hidden]{display:none!important}#viper-observer-view .ob-full{display:flex;align-items:center}#viper-observer-view .ob-column.ob-full{align-items:stretch}#viper-observer-view.small .ob-full{display:none}#viper-observer-view .ob-small{display:none}#viper-observer-view.small .ob-small{display:inline-flex;align-items:center}#viper-observer-view .primary{background:var(--viper-accent);color:#07111a}@media(max-width:760px){#viper-observer-view .ob-column{width:150px;bottom:auto;max-height:42vh}}`;
			document.head.append(style);
		}
		this.view.id = "viper-observer-view"; this.view.style.display = "none"; this.view.dataset.observerView = "true";
		const button = (text: string, action: () => void, cls = "") => { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = cls; b.onpointerdown = event => { if (event.pointerType === "mouse") event.preventDefault(); }; b.onclick = action; return b; };
		const bar = document.createElement("div"); bar.className = "ob-bar"; this.status.className = "ob-status"; this.status.textContent = "Volando libre";
		this.downloadLink.textContent = "Descargar foto"; this.downloadLink.className = "ob-full"; this.downloadLink.hidden = true;
		bar.append(this.status, button("Dejar de seguir", () => this.unfollow(), "ob-full ob-unfollow"), button("Foto", () => void this.capture(), "ob-full"), this.downloadLink, button("Ventana chica", () => this.setFull(false), "ob-full"), button("Agrandar", () => this.setFull(true), "ob-small"), button("Salir · Esc", () => this.close(), "ob-full primary"), button("Cerrar", () => this.close(), "ob-small"));
		const column = document.createElement("div"); column.className = "ob-column ob-full"; const title = button("¿A quién seguir?", () => { this.list.hidden = !this.list.hidden; }); title.setAttribute("aria-label", "Mostrar u ocultar la lista para seguir"); this.list.className = "ob-list";
		const auto = document.createElement("label"), toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.dataset.director = "true"; toggle.onchange = () => { this.director = toggle.checked; }; auto.append(toggle, " Automático", document.createElement("br"), "Cambia de toma sola en carreras y eventos"); column.append(title, this.list, auto);
		const pad = document.createElement("div"); pad.className = "ob-pad ob-full"; pad.append(this.pad.root);
		this.coach.className = "ob-coach ob-full"; try { this.coachStep = Number(localStorage.getItem("viper.observer.coach")) || 0; } catch {} this.updateCoach();
		const help = button("?", () => { this.coachStep = 0; this.updateCoach(); }, "ob-full"); bar.append(help);
		const back = button("Volver a seguir", () => { if (this.returnTarget) this.follow(this.returnTarget); }, "ob-full"); back.dataset.returnFollow = "true"; back.hidden = true; this.status.after(back);
		this.canvas.addEventListener("pointerdown", event => { if (this.active && event.button === 1) this.unfollow(); }, { capture: true, signal: this.events.signal });
		this.flightHint.className = "ob-flight ob-full"; this.flightHint.innerHTML = '<span class="ob-cross">+</span><span class="ob-flight-line">El mouse mira · Esc lo suelta</span>'; this.flightHint.hidden = true; this.view.append(bar, column, pad, this.coach, this.flightHint); document.body.append(this.view);
		window.addEventListener("dblclick", this.onDoubleClick, { capture: true, signal: this.events.signal });
		(window as any).viperObserver = Object.freeze({ request: (request: ObserverRequest) => this.request(request), capture: () => this.capture(), targets: () => this.listTargets().map(({ id, kind }) => ({ id, kind })), cameras: () => this.listCameras() });
	}
	get active() { return this.open && this.full; }
	get center() { const pose = this.controls.pose; return this.controls.pivot.sub(pose.position).clampLength(0, 40).add(pose.position); }
	private spectatorAllowed() { const profile = this.game?.playerConfigManager?.getCurrentProfile?.(); const spectator = profile?.id && this.game?.deathManager?.getActiveMode?.(profile.id)?.spectator; return !!spectator && spectator.allowFollow !== false && (!spectator.allowedRoleIds?.length || spectator.allowedRoleIds.includes(profile.id)); }
	private isAllowedToOpen() { return canOpenObserver({ gameMode: this.game?.gameMode, canEdit: !!this.game?.interaction?.canEdit, spectatorAllowed: this.spectatorAllowed() }); }
	private allowedWhileOpen() { return this.game?.gameMode === "editor" && (!this.grantSpectator || this.spectatorAllowed()); }
	openView(): boolean {
		if (this.game.actorStudio?.active || this.game.vehicleStudio?.active || this.game.constructionMenu?.logicSystem?.isEditingMap || this.game.constructionMenu?.terrainPanel?.worldEditor?.active) return false;
		if (this.game.constructionMenu?.isVisible) this.game.constructionMenu.toggle();
		if (!this.isAllowedToOpen()) return false;
		this.game.editorView?.close();
		this.grantSpectator = !this.game.interaction?.canEdit; this.open = true; this.view.style.display = "block"; this.setFull(true); this.refreshTargets();
		const character = this.game.character?.getPosition?.(); if (character) { const at = new THREE.Vector3(character.x, character.y + 1, character.z); const heading = this.game.character?.getActiveModelGroup?.()?.getWorldQuaternion?.(new THREE.Quaternion()) ?? new THREE.Quaternion(); this.frame(at, new THREE.Vector3(0, 3, 6).applyQuaternion(heading), .8); }
		return true;
	}
	private setFull(full: boolean) {
		if (!this.open || this.full === full) return;
		this.full = full; this.view.classList.toggle("small", !full);
		if (full) {
			const c = this.game.sceneManager.camera; this.saved = { position: c.position.clone(), quaternion: c.quaternion.clone(), up: c.up.clone(), fov: c.fov, near: c.near, far: c.far, zoom: c.zoom };
			if (!this.controls.active) { this.camera.position.copy(c.position); this.camera.quaternion.copy(c.quaternion); this.camera.up.copy(c.up); this.camera.fov = c.fov; this.camera.near = c.near; this.camera.far = c.far; this.camera.zoom = c.zoom; this.controls.open(); }
			this.game.interaction?.cancelGesture(); if (document.pointerLockElement) document.exitPointerLock(); this.explorerWasVisible = !!this.game.editorExplorer?.isVisible; if (this.explorerWasVisible) this.game.editorExplorer.toggleVisibility(); this.game.inputManager?.reset(); document.body.classList.add("viper-observer");
		} else {
			this.controls.cancel(); this.restoreCamera(); document.body.classList.remove("viper-observer"); if (this.explorerWasVisible && !this.game.editorExplorer?.isVisible) this.game.editorExplorer?.toggleVisibility(); this.explorerWasVisible = false; this.game.inputManager?.reset();
		}
		this.game.interaction?.sync();
	}
	private restoreCamera() { const c = this.game.sceneManager.camera, s = this.saved; if (!s) return; c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.up.copy(s.up); c.fov = s.fov; c.near = s.near; c.far = s.far; c.zoom = s.zoom; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.saved = null; }
	close() { if (!this.open) return; if (this.full) this.setFull(false); this.open = false; this.view.style.display = "none"; this.controls.close(); this.target = null; this.targetPosition = null; if (this.pendingCapture) { this.pendingCapture.reject(new Error("observer closed")); this.pendingCapture = null; } }
	private depthAt(ray: THREE.Ray): number | null { const hit = this.game.world?.castRay(new RAPIER.Ray(ray.origin, ray.direction), 1000, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, (0x0002 << 16) | 0xfffd, undefined, this.game.character?.rigidBody); return hit?.timeOfImpact ?? null; }
	private listTargets(): Target[] {
		const targets = resolveObserverTargets(this.game?.sceneManager?.scene, this.game?.deathManager?.getAvailableSpectatorPeers?.() ?? []).filter(t => t.kind !== "object");
		// Kept with the target: whoever leaves is no longer among the peers to ask.
		targets.filter(target => target.kind === "player").forEach((target, i) => { target.name = this.name(target, i); });
		const own = this.game.character?.getActiveModelGroup?.(); if (own) targets.unshift({ id: "observer-self", object: own, kind: "self", name: "Vos" });
		for (const actor of this.game.actorSystem?.list?.() ?? []) { const object = this.game.actorSystem.getObject?.(actor.uuid) ?? actor.body; if (object?.isObject3D) targets.push({ id: actor.uuid, object, kind: "character", name: actor.definition?.name || "Personaje" }); }
		return targets;
	}
	private listCameras() { return (this.game?.logicCameraSystem?.getLogicCameras?.() ?? []).filter((camera: any) => camera.visible && camera.userData?.uuid).map((camera: any) => ({ id: camera.userData.uuid, name: this.game.logicCameraSystem.getCameraName(camera) })); }
	private name(target: Target, index = 0) { const peer = (this.game.deathManager?.getAvailableSpectatorPeers?.() ?? []).find((p: any) => String(p.playerId) === target.id); return target.name || peer?.playerName || target.object.userData?.customName || (target.kind === "player" ? `Jugador ${index + 1}` : target.kind === "vehicle" ? `Moto ${index + 1}` : `Carrera ${index + 1}`); }
	private refreshTargets() {
		this.targets = this.listTargets(); const signature = this.targets.map((t, i) => `${t.id}:${this.name(t, i)}:${this.target?.id === t.id}`).join("|") + JSON.stringify(this.listCameras()); if (signature === this.targetOptionsSignature) return; this.targetOptionsSignature = signature; this.list.replaceChildren();
		this.targets.forEach((target, i) => { const b = document.createElement("button"); b.textContent = `${({ self: "●", player: "●", character: "◆", vehicle: "▰", race: "⚑" } as Record<string, string>)[target.kind] || "●"} ${this.name(target, i)}`; b.setAttribute("aria-pressed", String(this.target?.id === target.id)); b.onpointerdown = event => event.preventDefault(); b.onclick = () => this.follow(target); this.list.append(b); });
		const cameras = this.listCameras(); if (cameras.length) { const label = document.createElement("strong"); label.textContent = "Cámaras del mapa"; this.list.append(label); for (const camera of cameras) { const b = document.createElement("button"); b.textContent = camera.name; b.onpointerdown = event => event.preventDefault(); b.onclick = () => { this.director = false; this.request({ shot: "camera", cameraId: camera.id, durationSeconds: .5 }); this.status.textContent = `Mirando desde ${camera.name}`; }; this.list.append(b); } }
		if (!this.targets.some(target => target.kind !== "self")) { const empty = document.createElement("p"); empty.textContent = "Cuando entre alguien más, aparece acá."; this.list.append(empty); }
	}
	/** How far the camera can go from a point before a wall gets in between. It starts past the body being followed. */
	private clearDistance(at: THREE.Vector3, offset: THREE.Vector3, own: number) {
		const wanted = offset.length(), direction = offset.clone().normalize();
		if (wanted <= own) return wanted;
		const hit = this.depthAt(new THREE.Ray(at.clone().addScaledVector(direction, own), direction));
		return hit === null ? wanted : Math.max(own, Math.min(wanted, own + hit - .25));
	}
	/** Where the camera is drawn from: following somebody, a wall behind brings it closer without changing the chosen distance. */
	private get seenFrom() {
		const { position } = this.controls.pose; if (!this.target) return position;
		const pivot = this.controls.pivot, offset = position.clone().sub(pivot); if (offset.lengthSq() < .01) return position;
		return pivot.add(offset.setLength(this.clearDistance(pivot, offset, this.target.kind === "vehicle" || this.target.kind === "race" ? 2 : .7)));
	}
	private frame(at: THREE.Vector3, offset: THREE.Vector3, duration: number) { const own = this.target?.kind === "vehicle" || this.target?.kind === "race" ? 2 : .7; offset.setLength(this.clearDistance(at, offset, own)); const position = at.clone().add(offset), look = at.clone().sub(position).normalize(); this.controls.glide({ position, yaw: Math.atan2(-look.x, -look.z), pitch: Math.asin(look.y), pivotDistance: offset.length() }, duration); }
	private follow(target: Target) { this.director = false; const toggle = this.view.querySelector<HTMLInputElement>("[data-director]"); if (toggle) toggle.checked = false; this.target = target; this.returnTarget = null; this.coachStep = Math.max(this.coachStep, 3); this.updateCoach(); const at = target.object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0)); this.targetPosition = target.object.getWorldPosition(new THREE.Vector3()); const distance = target.kind === "vehicle" ? 8 : target.kind === "race" ? 14 : 5; this.frame(at, new THREE.Vector3(0, distance * .3, distance).applyQuaternion(target.object.getWorldQuaternion(new THREE.Quaternion())), .5); this.status.textContent = `Siguiendo a ${this.name(target)}`; this.refreshTargets(); }
	private unfollow() { if (!this.target) return; this.returnTarget = this.target; this.returnUntil = performance.now() + 4000; this.target = null; this.targetPosition = null; this.status.textContent = "Volando libre"; this.refreshTargets(); }
	private updateCoach() { const lines = ["Arrastrá sobre el mapa para mirar alrededor", "Movete con W A S D o con estos botones", "Tocá a alguien, en el mapa o en la lista, para seguirlo", "Arrastrá para girar alrededor. Con la rueda te acercás."]; this.pad.root.classList.toggle("ob-pulse", this.coachStep === 1); this.coach.textContent = lines[this.coachStep] ?? ""; this.coach.hidden = this.coachStep >= lines.length; try { localStorage.setItem("viper.observer.coach", String(this.coachStep)); } catch {} }
	private tap(x: number, y: number) { const rect = this.canvas.getBoundingClientRect(), caster = new THREE.Raycaster(); caster.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), this.game.sceneManager.camera); for (const hit of caster.intersectObjects(this.game.sceneManager.scene.children, true)) { for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) { const target = this.targets.find(t => t.object === node); if (target) { this.follow(target); return; } } } }
	private onDoubleClick = (event: MouseEvent) => { if (!this.active || event.target !== this.canvas) return; event.preventDefault(); event.stopImmediatePropagation(); const rect = this.canvas.getBoundingClientRect(), caster = new THREE.Raycaster(); caster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), this.game.sceneManager.camera); const hit = caster.intersectObjects(this.game.sceneManager.scene.children, true)[0]; let node: THREE.Object3D | null = hit?.object ?? null; while (node && !this.targets.some(t => t.object === node)) node = node.parent; if (hit && !node) { this.unfollow(); this.controls.travel(hit.point); } };
	request(request: ObserverRequest) { if (!this.open || !this.allowedWhileOpen()) throw new Error("observer permission denied"); const targets = this.listTargets(), parsed = validateObserverRequest(request, new Set(targets.map(t => t.id)), new Set<string>(this.listCameras().map((c: any) => c.id))); this.target = parsed.target ? targets.find(t => t.id === parsed.target) ?? null : null; if (parsed.shot === "camera") { const camera = this.game.logicCameraSystem.getLogicCameras().find((c: any) => c.userData.uuid === parsed.cameraId); const position = camera.getWorldPosition(new THREE.Vector3()), direction = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion())); this.controls.glide({ position, yaw: Math.atan2(-direction.x, -direction.z), pitch: Math.asin(direction.y), pivotDistance: 10 }, parsed.durationSeconds); } else this.setShot(parsed.shot, parsed.durationSeconds); return { ok: true, shot: parsed.shot, target: parsed.target ?? null }; }
	private setShot(shot: string, duration = 0) { const at = this.target?.object.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 1, 0); this.targetPosition = this.target ? at.clone() : null; const distance = shot === "closeup" ? 4 : shot === "follow" ? 9 : shot === "orbit" ? 12 : 38; this.frame(at, new THREE.Vector3(shot === "orbit" ? distance : 0, distance * .4, shot === "orbit" ? 0 : distance), duration); }
	onRaceEvent(event: string) { if (!this.open || !this.director) return; const shot = chooseDirectorShot(event); if (!shot) return; const targets = this.listTargets(); this.target = targets.find(item => item.kind === "vehicle") ?? targets.find(item => item.kind === "player") ?? null; this.setShot(shot, 1.1); this.status.textContent = `Automático: ${({ started: "largada", checkpoint: "punto de control", finished: "llegada", trigger: "evento", spawn: "reaparición", death: "caída" } as Record<string, string>)[event] ?? "evento"}`; }
	handleKey(event: KeyboardEvent) { if (!this.active) return false; if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) { this.controls.cancel(); return false; } if ((event.code === "Enter" || event.code === "Space") && document.activeElement instanceof HTMLButtonElement) return false; if (/^Key[WASDQE]$/.test(event.code) || event.code === "Space") { this.unfollow(); if (this.coachStep === 1) { this.coachStep++; this.updateCoach(); } } if (this.controls.handleKey(event)) return true; if (event.code === "Escape") { this.close(); return true; } if (event.code === "Tab") { const i = this.targets.findIndex(t => t.id === this.target?.id), n = this.targets.length; if (n) this.follow(this.targets[i < 0 ? (event.shiftKey ? n - 1 : 0) : (i + (event.shiftKey ? -1 : 1) + n) % n]); return true; } if (event.code === "KeyF" && this.target) { this.follow(this.target); return true; } if (event.code === "KeyP") { void this.capture(); return true; } return !event.ctrlKey && !event.metaKey && !event.altKey && !/^F(?:[1-9]|1[0-2])$/.test(event.code); }
	update(dt: number) { if (!this.open) return false; if (!this.allowedWhileOpen()) { this.close(); return false; } if (["menu", "overlay", "paused", "suspended", "text"].includes(this.game.interaction?.state)) this.controls.cancel(); if ((this.refreshAge += dt) >= .5) { this.refreshAge = 0; this.refreshTargets(); } if (this.target) { let node: THREE.Object3D | null = this.target.object; while (node && node.visible && node !== this.game.sceneManager.scene) node = node.parent; if (node !== this.game.sceneManager.scene) { this.status.textContent = `${this.name(this.target)} ya no está`; this.statusUntil = performance.now() + 4000; this.target = null; this.targetPosition = null; } else { const at = this.target.object.getWorldPosition(new THREE.Vector3()); if (this.target.kind === "self") { const own = this.game.character?.getPosition?.(); if (own) at.set(own.x, own.y, own.z); } if (this.targetPosition) { const delta = at.clone().sub(this.targetPosition); this.controls.translate(delta); if (this.target.kind === "vehicle" && dt > 0 && delta.length() / dt > 2 && performance.now() - this.lastOrbit > 2500) { const desired = Math.atan2(-delta.x, -delta.z), current = this.controls.orientation.yaw, turn = Math.atan2(Math.sin(desired - current), Math.cos(desired - current)); this.controls.orbit(turn * Math.min(1, dt * 1.5)); } } this.targetPosition = at; } } if (this.statusUntil && performance.now() >= this.statusUntil) { this.statusUntil = 0; if (!this.target) this.status.textContent = "Volando libre"; } if (this.controls.dragging && this.controls.gestureMovement >= 4) { this.lastOrbit = performance.now(); if (this.coachStep === 0 || this.coachStep === 3) { this.coachStep++; this.updateCoach(); } } const leave = this.view.querySelector<HTMLButtonElement>(".ob-unfollow"); if (leave) leave.hidden = !this.target; const back = this.view.querySelector<HTMLButtonElement>("[data-return-follow]"); if (back) { back.hidden = !this.returnTarget || performance.now() >= this.returnUntil; if (this.returnTarget) back.textContent = `Volver a seguir a ${this.name(this.returnTarget)}`; } if (this.director) { const states: Map<string, any> | undefined = this.game.raceRuntime?.raceStates; if (states) for (const [id, state] of states) { const value = `${state.status}:${state.nextCheckpoint}`, previous = this.seenRaceStates.get(id); if (previous && previous !== value) { const event = state.status === "finished" ? "finished" : state.nextCheckpoint !== Number(previous.split(":")[1]) ? "checkpoint" : state.status === "running" ? "started" : ""; if (event) this.onRaceEvent(event); } this.seenRaceStates.set(id, value); } } this.controls.update(dt); this.flightHint.hidden = !this.controls.spaceFlight; this.pad.show(this.controls.pressedKeys); if (this.active) { const c = this.game.sceneManager.camera, rect = this.canvas.getBoundingClientRect(); this.camera.aspect = rect.width / (rect.height || 1); this.camera.updateProjectionMatrix(); c.position.copy(this.seenFrom); c.quaternion.copy(this.camera.quaternion); c.up.copy(this.camera.up); c.fov = this.camera.fov; c.near = this.camera.near; c.far = this.camera.far; c.zoom = this.camera.zoom; c.updateProjectionMatrix(); c.updateMatrixWorld(); } return this.active; }
	beforeRender() {} afterRender() {} isCutAway(_object: THREE.Object3D) { return false; } floorRay(ray: THREE.Ray) { return ray.clone(); } ownsPointer(event: MouseEvent) { return this.active && this.controls.owns(event); }
	render(dt: number) {
		if (!this.open) return;
		if (this.full) { if (this.pendingCapture) this.copyCaptureFrame(this.canvas.getBoundingClientRect()); return; }
		this.update(dt); if (!this.open) return;
		const renderer: THREE.WebGLRenderer = this.game.sceneManager.renderer; const rect = this.view.getBoundingClientRect(); if (!rect.width || !rect.height) return;
		const size = renderer.getSize(new THREE.Vector2()), x = Math.round(rect.left), y = Math.round(size.y - rect.bottom), w = Math.round(rect.width), h = Math.round(rect.height);
		const oldViewport = renderer.getViewport(new THREE.Vector4()), oldScissor = renderer.getScissor(new THREE.Vector4()), oldScissorTest = renderer.getScissorTest(), oldAutoClear = renderer.autoClear;
		this.camera.aspect = rect.width / rect.height; this.camera.updateProjectionMatrix(); renderer.autoClear = false; renderer.setScissorTest(true); renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.clearDepth(); const own = this.camera.position.clone(); this.camera.position.copy(this.seenFrom); renderer.render(this.game.sceneManager.scene, this.camera); this.camera.position.copy(own);
		renderer.setViewport(oldViewport); renderer.setScissor(oldScissor); renderer.setScissorTest(oldScissorTest); renderer.autoClear = oldAutoClear; if (this.pendingCapture) this.copyCaptureFrame(rect);
	}
	capture(): Promise<{ mimeType: string; size: number; dataUrl: string }> { if (!this.open || !this.allowedWhileOpen()) throw new Error("observer permission denied"); if (this.pendingCapture) throw new Error("capture already in progress"); return new Promise((resolve, reject) => { this.pendingCapture = { resolve, reject }; }); }
	private copyCaptureFrame(rect: DOMRect) {
		const pending = this.pendingCapture; if (!pending) return; this.pendingCapture = null;
		const canvasRect = this.canvas.getBoundingClientRect(), ratio = this.game.sceneManager.renderer.getPixelRatio(), crop = document.createElement("canvas"); crop.width = Math.round(rect.width * ratio); crop.height = Math.round(rect.height * ratio); const context = crop.getContext("2d");
		if (!context || canvasRect.width <= 0 || canvasRect.height <= 0) { pending.reject(new Error("PNG capture unavailable")); return; }
		context.drawImage(this.canvas, Math.round((rect.left - canvasRect.left) * ratio), Math.round((rect.top - canvasRect.top) * ratio), crop.width, crop.height, 0, 0, crop.width, crop.height);
		crop.toBlob(blob => { if (!blob) { pending.reject(new Error("PNG capture failed")); return; } if (this.captureUrl) URL.revokeObjectURL(this.captureUrl); this.captureUrl = URL.createObjectURL(blob); this.downloadLink.href = this.captureUrl; this.downloadLink.download = `viper-observer-${Date.now()}.png`; this.downloadLink.hidden = false; const reader = new FileReader(); reader.onload = () => pending.resolve({ mimeType: blob.type, size: blob.size, dataUrl: String(reader.result) }); reader.onerror = () => pending.reject(new Error("PNG encoding failed")); reader.readAsDataURL(blob); }, "image/png");
	}
	dispose() { this.close(); this.events.abort(); this.pad.dispose(); if (this.captureUrl) URL.revokeObjectURL(this.captureUrl); this.view.remove(); if ((window as any).viperObserver) delete (window as any).viperObserver; }
}
