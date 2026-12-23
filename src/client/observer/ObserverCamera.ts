import * as THREE from "three";
import { canOpenObserver, chooseDirectorShot, validateObserverRequest, type ObserverRequest } from "./observerContract.js";

type Target = { id: string; object: THREE.Object3D; kind: string };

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
  for (const peer of peers) add(String(peer.playerId), peer.polygonModelSkin?.group ?? peer.model ?? peer.mesh, "player");
  scene.traverse(child => {
    const id = String(child.userData?.uuid ?? child.uuid);
    if (child.userData?.mapObjectType === "motorbike") add(id, child, "vehicle");
    else if (child.userData?.logicProperties?.race && child.userData?.isEditableMapObject) add(id, child, "race");
    else if (child.userData?.isEditableMapObject && child.userData?.mapObjectType !== "logic_camera") add(id, child, "object");
  });
  return targets;
}

/** Scene camera rendered into the existing renderer after the gameplay frame. */
export class ObserverCamera {
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 1800);
  readonly view = document.createElement("section");
  private canvas: HTMLCanvasElement;
  private game: any;
  private open = false;
  private target: Target | null = null;
  private pressed = new Set<string>();
  private yaw = 0;
  private pitch = -0.15;
  private shot: string = "overview";
  private moveGoal: THREE.Vector3 | null = null;
  private lookGoal: THREE.Vector3 | null = null;
  private tweenRemaining = 0;
  private director = false;
  private seenRaceStates = new Map<string, string>();
  private targetOptionsSignature = "";
  private pendingCapture: { resolve: (result: { mimeType: string; size: number }) => void; reject: (error: Error) => void } | null = null;
  private status: HTMLElement;
  private selector: HTMLSelectElement;
  private downloadLink: HTMLAnchorElement;
  private captureUrl: string | null = null;
  private readonly onKeyDown = (event: KeyboardEvent) => { if (this.open && ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"].includes(event.code)) { this.pressed.add(event.code); event.preventDefault(); } };
  private readonly onKeyUp = (event: KeyboardEvent) => { this.pressed.delete(event.code); };
  private readonly onMouseMove = (event: MouseEvent) => { if (!this.open || document.activeElement !== this.view) return; this.yaw -= event.movementX * 0.0025; this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * 0.002, -1.45, 1.45); this.shot = "manual"; this.target = null; };

  constructor(game: any) {
    this.game = game;
    this.canvas = game.sceneManager.renderer.domElement;
    this.view.id = "viper-observer-view";
    this.view.style.cssText = "position:fixed;right:18px;bottom:18px;width:min(42vw,560px);aspect-ratio:16/9;z-index:2200;background:#07111d;border:1px solid #5ce1e6;border-radius:12px;overflow:hidden;box-shadow:0 8px 32px #000a;display:none;color:#eefcff;font:12px system-ui";
    this.view.dataset.observerView = "true";
    const top = document.createElement("div");
    top.style.cssText = "position:absolute;inset:0 0 auto;z-index:2;display:flex;gap:6px;align-items:center;padding:7px;background:#07111ddd";
    const title = document.createElement("strong"); title.textContent = "VIPER OBSERVER";
    this.status = document.createElement("span"); this.status.textContent = "Manual"; this.status.style.marginRight = "auto";
    this.selector = document.createElement("select"); this.selector.setAttribute("aria-label", "Objetivo del observador"); this.selector.onchange = () => { if (this.selector.value) this.request({ shot: "follow", target: this.selector.value, durationSeconds: 0 }); };
    this.downloadLink = document.createElement("a"); this.downloadLink.textContent = "Descargar PNG"; this.downloadLink.hidden = true; this.downloadLink.style.cssText = "border:1px solid #416878;border-radius:6px;background:#102631;color:white;padding:5px 8px;text-decoration:none";
    const button = (label: string, action: () => void, id?: string) => { const b = document.createElement("button"); b.textContent = label; if (id) b.dataset.observerAction = id; b.onclick = action; b.style.cssText = "border:1px solid #416878;border-radius:6px;background:#102631;color:white;padding:5px 8px;cursor:pointer"; return b; };
    top.append(title, this.status, this.selector,
      button("General", () => this.request({ shot: "overview", durationSeconds: 1 }), "overview"),
      button("Auto", () => { this.director = !this.director; this.status.textContent = this.director ? "Director automático" : "Manual"; }, "director"),
      button("PNG", () => void this.capture(), "capture"), this.downloadLink, button("Cerrar", () => this.close(), "close"));
    const hint = document.createElement("div"); hint.textContent = "Foco para WASD/QE · ratón para orientar · R seguir · clic para enfocar"; hint.style.cssText = "position:absolute;bottom:0;left:0;right:0;padding:5px 8px;background:#07111dcc;z-index:2";
    this.view.append(top, hint); document.body.appendChild(this.view);
    this.view.tabIndex = 0;
    this.view.addEventListener("click", event => { if ((event.target as HTMLElement).closest("button,select")) return; this.view.focus(); this.focusNearest(); });
    this.view.addEventListener("keydown", event => { if (event.code === "KeyR") this.followSelected(); });
    this.view.tabIndex = 0;
    this.view.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("keydown", this.onKeyDown); window.addEventListener("keyup", this.onKeyUp);
    (window as any).viperObserver = Object.freeze({ request: (request: ObserverRequest) => this.request(request), capture: () => this.capture(), targets: () => this.listTargets().map(({ id, kind }) => ({ id, kind })), cameras: () => this.listCameras() });
  }

  private isAllowedToOpen(): boolean {
    const mode = this.game?.playerConfigManager?.getCurrentProfile?.()?.id;
    const profile = this.game?.playerConfigManager?.getCurrentProfile?.();
    const spectator = profile?.id && this.game?.deathManager?.getActiveMode?.(profile.id)?.spectator;
    const roleAllowed = !!spectator && spectator.allowFollow !== false && (!spectator.allowedRoleIds?.length || spectator.allowedRoleIds.includes(mode));
    return canOpenObserver({ gameMode: this.game?.gameMode, canEdit: !!this.game?.interaction?.canEdit, spectatorAllowed: roleAllowed });
  }

  openView(): boolean {
    if (!this.isAllowedToOpen()) return false;
    this.open = true; this.view.style.display = "block"; this.refreshTargets(); this.setShot("overview"); return true;
  }
  close() { this.open = false; this.view.style.display = "none"; this.pressed.clear(); }

  private listTargets(): Target[] {
    const peers = this.game?.deathManager?.getAvailableSpectatorPeers?.() ?? [];
    return resolveObserverTargets(this.game?.sceneManager?.scene, peers);
  }

  private listCameras() { return (this.game?.logicCameraSystem?.getLogicCameras?.() ?? []).filter((camera: any) => camera.visible && camera.userData?.uuid).map((camera: any) => ({ id: camera.userData.uuid, name: this.game.logicCameraSystem.getCameraName(camera) })); }
  private refreshTargets() {
    const targets = this.listTargets(); const signature = targets.map(item => `${item.kind}:${item.id}`).join("|");
    if (signature === this.targetOptionsSignature) return;
    this.targetOptionsSignature = signature;
    const prior = this.selector.value; this.selector.replaceChildren();
    const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Seleccionar objetivo"; this.selector.append(placeholder);
    for (const target of targets) { const option = document.createElement("option"); option.value = target.id; option.textContent = `${target.kind}: ${target.id.slice(0, 12)}`; this.selector.append(option); }
    if ([...this.selector.options].some(option => option.value === prior)) this.selector.value = prior;
  }
  private listCameraIds() { return new Set<string>(this.listCameras().map((camera: any) => camera.id)); }
  request(request: ObserverRequest) {
    if (!this.open || !this.isAllowedToOpen()) throw new Error("observer permission denied");
    const targets = this.listTargets(); const parsed = validateObserverRequest(request, new Set(targets.map(item => item.id)), this.listCameraIds());
    this.target = parsed.target ? targets.find(item => item.id === parsed.target) ?? null : null;
    this.shot = parsed.shot;
    if (parsed.shot === "camera") {
      const camera = this.game.logicCameraSystem.getLogicCameras().find((item: any) => item.userData.uuid === parsed.cameraId);
      if (!camera) throw new Error("logic camera unavailable");
      this.moveGoal = camera.getWorldPosition(new THREE.Vector3()); this.lookGoal = this.moveGoal.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()))); this.tweenRemaining = parsed.durationSeconds;
    } else this.setShot(parsed.shot, parsed.durationSeconds);
    this.status.textContent = this.target ? `${parsed.shot}: ${this.target.kind}` : parsed.shot;
    return { ok: true, shot: parsed.shot, target: parsed.target ?? null };
  }
  private setShot(shot: string, duration = 0) {
    const focus = this.target?.object.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 1, 0);
    let offset = new THREE.Vector3(0, 18, 24);
    if (shot === "follow") offset.set(0, 5, 9);
    if (shot === "orbit") offset.set(12, 7, 0);
    if (shot === "closeup") offset.set(0, 2.4, 4);
    if (shot === "overview") offset.set(0, 28, 38);
    if (shot === "follow" && this.target) offset.applyQuaternion(this.target.object.getWorldQuaternion(new THREE.Quaternion()));
    this.moveGoal = focus.clone().add(offset); this.lookGoal = focus; this.tweenRemaining = duration;
    if (!duration) this.applyGoals();
  }
  private applyGoals() { if (this.moveGoal) this.camera.position.copy(this.moveGoal); if (this.lookGoal) this.camera.lookAt(this.lookGoal); const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ"); this.yaw = e.y; this.pitch = e.x; }
  private followSelected() { const id = this.selector.value; if (id) this.request({ shot: "follow", target: id, durationSeconds: 0.6 }); }
  private focusNearest() { const t = this.listTargets().sort((a, b) => a.object.position.distanceTo(this.camera.position) - b.object.position.distanceTo(this.camera.position))[0]; if (t) { this.selector.value = t.id; this.request({ shot: "closeup", target: t.id, durationSeconds: 0.6 }); } }

  update(dt: number) {
    if (!this.open) return;
    this.refreshTargets();
    if (this.director) this.updateDirector();
    if (this.target && !this.listTargets().some(item => item.id === this.target?.id)) { this.target = null; this.status.textContent = "Objetivo ya no permitido"; }
    if (this.target && this.shot === "follow") { const pos = this.target.object.getWorldPosition(new THREE.Vector3()); const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.target.object.getWorldQuaternion(new THREE.Quaternion())); this.camera.position.lerp(pos.add(forward.multiplyScalar(9)).add(new THREE.Vector3(0, 4, 0)), Math.min(1, dt * 4)); this.camera.lookAt(this.target.object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0))); }
    if (this.tweenRemaining > 0 && this.moveGoal && this.lookGoal) { const step = Math.min(1, dt / Math.max(this.tweenRemaining, 0.001)); this.camera.position.lerp(this.moveGoal, step); this.camera.lookAt(this.lookGoal); this.tweenRemaining = Math.max(0, this.tweenRemaining - dt); }
    const speed = this.pressed.has("ShiftLeft") ? 28 : 12; const dir = new THREE.Vector3(Number(this.pressed.has("KeyD")) - Number(this.pressed.has("KeyA")), Number(this.pressed.has("KeyE")) - Number(this.pressed.has("KeyQ")), Number(this.pressed.has("KeyS")) - Number(this.pressed.has("KeyW"))).normalize().multiplyScalar(speed * dt).applyQuaternion(this.camera.quaternion);
    if (dir.lengthSq()) { this.camera.position.add(dir); this.camera.lookAt(this.camera.position.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"))))); }
  }
  private updateDirector() {
    const states: Map<string, any> | undefined = this.game?.raceRuntime?.raceStates; if (!states) return;
    for (const [id, state] of states) { const old = this.seenRaceStates.get(id); const status = `${state.status}:${state.nextCheckpoint}`; if (old && old !== status) { const event = state.status === "finished" ? "finished" : state.nextCheckpoint !== Number(old.split(":")[1]) ? "checkpoint" : state.status === "running" ? "started" : ""; const shot = chooseDirectorShot(event); if (shot) { const target = this.listTargets().find(item => item.kind === "vehicle") ?? this.listTargets().find(item => item.kind === "player"); this.target = target ?? null; this.setShot(shot, 1.1); this.status.textContent = `Director: ${event}`; } } this.seenRaceStates.set(id, status); }
  }

  onRaceEvent(event: string) {
    if (!this.open || !this.director) return;
    const shot = chooseDirectorShot(event);
    if (!shot) return;
    const targets = this.listTargets();
    this.target = targets.find(item => item.kind === "vehicle") ?? targets.find(item => item.kind === "player") ?? null;
    this.setShot(shot, 1.1);
    this.status.textContent = `Director: ${event}`;
  }

  render(dt: number) {
    if (!this.open || !this.isAllowedToOpen()) { if (this.open) this.close(); return; }
    this.update(dt);
    const renderer: THREE.WebGLRenderer = this.game.sceneManager.renderer; const rect = this.view.getBoundingClientRect(); if (!rect.width || !rect.height) return;
    const size = renderer.getSize(new THREE.Vector2()); const x = Math.round(rect.left); const y = Math.round(size.y - rect.bottom); const w = Math.round(rect.width); const h = Math.round(rect.height);
    const oldViewport = renderer.getViewport(new THREE.Vector4()); const oldScissor = renderer.getScissor(new THREE.Vector4()); const oldScissorTest = renderer.getScissorTest(); const oldAutoClear = renderer.autoClear;
    this.camera.aspect = rect.width / rect.height; this.camera.updateProjectionMatrix();
    renderer.autoClear = false; renderer.setScissorTest(true); renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.clearDepth(); renderer.render(this.game.sceneManager.scene, this.camera);
    renderer.setViewport(oldViewport); renderer.setScissor(oldScissor); renderer.setScissorTest(oldScissorTest); renderer.autoClear = oldAutoClear;
    if (this.pendingCapture) this.copyCaptureFrame(rect);
  }
  capture(): Promise<{ mimeType: string; size: number; dataUrl: string }> {
    if (!this.open || !this.isAllowedToOpen()) throw new Error("observer permission denied");
    if (this.pendingCapture) throw new Error("capture already in progress");
    return new Promise((resolve, reject) => { this.pendingCapture = { resolve, reject }; });
  }
  private copyCaptureFrame(rect: DOMRect) {
    const pending = this.pendingCapture; if (!pending) return;
    this.pendingCapture = null;
    const canvasRect = this.canvas.getBoundingClientRect(); const ratio = this.game.sceneManager.renderer.getPixelRatio(); const crop = document.createElement("canvas"); crop.width = Math.round(rect.width * ratio); crop.height = Math.round(rect.height * ratio);
    const context = crop.getContext("2d"); if (!context) { pending.reject(new Error("PNG capture unavailable")); return; }
    context.drawImage(this.canvas, Math.round((rect.left - canvasRect.left) * ratio), Math.round((rect.top - canvasRect.top) * ratio), crop.width, crop.height, 0, 0, crop.width, crop.height);
    if (canvasRect.width <= 0 || canvasRect.height <= 0) { pending.reject(new Error("renderer canvas is unavailable")); return; }
    crop.toBlob(blob => {
      if (!blob) { pending.reject(new Error("PNG capture failed")); return; }
      if (this.captureUrl) URL.revokeObjectURL(this.captureUrl);
      this.captureUrl = URL.createObjectURL(blob); this.downloadLink.href = this.captureUrl; this.downloadLink.download = `viper-observer-${Date.now()}.png`; this.downloadLink.hidden = false; this.status.textContent = "PNG listo para descargar";
      const reader = new FileReader(); reader.onload = () => pending.resolve({ mimeType: blob.type, size: blob.size, dataUrl: String(reader.result) }); reader.onerror = () => pending.reject(new Error("PNG encoding failed")); reader.readAsDataURL(blob);
    }, "image/png");
  }
  dispose() { this.close(); this.pendingCapture?.reject(new Error("observer closed")); this.pendingCapture = null; if (this.captureUrl) URL.revokeObjectURL(this.captureUrl); this.view.removeEventListener("mousemove", this.onMouseMove); window.removeEventListener("keydown", this.onKeyDown); window.removeEventListener("keyup", this.onKeyUp); this.view.remove(); if ((window as any).viperObserver) delete (window as any).viperObserver; }
}
