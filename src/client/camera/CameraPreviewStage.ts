import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { CameraController } from "./CameraController";
import type { CameraProfile } from "./cameraProfiles";
import type { CameraDemoMotion } from "./cameraPresets";
import { ScopeSettings } from "./scope/ScopeSettings";
import { PolygonModelSkin } from "../character/models/polygon/PolygonModelSkin";
import { createMotorbikeModel, type MotorbikeVisual } from "../vehicles/MotorbikeModel";

type PreviewCameraDirector = {
  applyPreviewCameraTransform?: (
    camera: THREE.PerspectiveCamera,
    source: THREE.Object3D,
    state: { position: THREE.Vector3 | null; target: THREE.Vector3 | null },
    dt: number,
  ) => void;
};

type RuntimeCameraPose = {
  position: THREE.Vector3;
  heading: number;
  gravity?: THREE.Quaternion | THREE.Vector3 | null;
  character?: any;
  subjectRoot?: THREE.Object3D | null;
  mapName?: string;
};

/**
 * Sample scene that shows ONE camera profile moving, drawn with the game's existing renderer
 * (no extra WebGL context). The game loop calls render() right before its own clear, so the
 * frame is drawn into a scissor region, copied into the host's 2D canvas and then overwritten.
 * The camera math is a real CameraController with its input listeners removed.
 */
export class CameraPreviewStage {
  private scene = new THREE.Scene();
  private drivingSet = new THREE.Group();
  private walkingSet = new THREE.Group();
  private arenaSet = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 200);
  private controller: CameraController;
  private collisionIgnoreRoot: THREE.Object3D | null = null;
  private character = new THREE.Group();
  private rival = new THREE.Group();
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private profile: CameraProfile | null = null;
  private mapScene: THREE.Scene | null = null;
  private anchorCamera: THREE.Object3D | null = null;
  private cameraDirector: PreviewCameraDirector | null = null;
  private runtimePoseProvider: (() => RuntimeCameraPose | null) | null = null;
  private mapPreviewVehicle: THREE.Object3D | null = null;
  private mapPreviewVehicleSearched = false;
  private lastPreviewVehicleLoaded: boolean | null = null;
  private previewFrameState: { position: THREE.Vector3 | null; target: THREE.Vector3 | null } = { position: null, target: null };
  private lastRenderScene: THREE.Scene | null = null;
  private nextMapPreviewRenderAt = 0;
  private lastRenderedRuntimePose: { position: THREE.Vector3; heading: number } | null = null;
  private runtimePoseSeeded = false;
  private mapPreviewWarmUntil = 0;
  private demo: CameraDemoMotion = "walk";
  private time = 0;
  private disposables: { dispose(): void }[] = [];
  private skin: PolygonModelSkin | null = null;
  private glbSource: any = null;
  private glbModel: THREE.Object3D | null = null;
  private glbRig: THREE.Object3D | null = null;
  private glbMixer: THREE.AnimationMixer | null = null;
  private glbActions: Record<string, THREE.AnimationAction> = {};
  private glbMoving: boolean | null = null;
  private rivalSkin: PolygonModelSkin | null = null;
  private bike: MotorbikeVisual | null = null;
  private bikeLastDistance = 0;
  private overlay: HTMLDivElement | null = null;
  private label: HTMLSpanElement | null = null;
  private isPlaying = true;
  private samples: number[] = [];
  private startMs = 0;
  private startTime = 0;
  private geometryCreations = 0;
  frames = 0;

  constructor(private renderer: THREE.WebGLRenderer, glbSource?: any) {
    this.glbSource = glbSource ?? null;
    // Real camera behaviour, but it must never read the player's mouse or keyboard.
    this.controller = new CameraController(this.camera, document.createElement("div"));
    this.controller.dispose();
    this.controller.isUIOpen = true;
    this.controller.pairTargetProvider = () => this.rivalSkin?.model?.visible ? this.rivalSkin.model.position : (this.rival.visible ? this.rival.position : null);
    this.buildScene();
  }

  private previewFov = 75;
  private poseDirty = true;

  get active() { return !!this.profile && !!this.canvas; }
  get playing() { return this.isPlaying; }
  get fallback() { return !this.skin?.model || (this.demo === "drive" && this.bikeFailed()); }
  get geometryCount() { return this.geometryCreations; }
  get usingRuntimeMapCamera() { return !!(this.profile?.style === "fixed" && this.mapScene && this.anchorCamera && this.cameraDirector?.applyPreviewCameraTransform); }
  get usingRuntimeMapScene() { return !!(this.profile && this.profile.style !== "fixed" && this.mapScene && this.runtimePoseProvider?.()); }
  get stats() { const sorted = [...this.samples].sort((a, b) => a - b); return { startMs: this.startMs, renderMedianMs: percentile(sorted, 0.5), renderP95Ms: percentile(sorted, 0.95), samples: sorted.length }; }

  /** Starts (or switches) the preview inside host. Only one preview runs at a time. */
  start(host: HTMLElement, profile: CameraProfile, demo: CameraDemoMotion) {
    const started = performance.now();
    if (!this.canvas || this.canvas.parentElement !== host) {
      this.canvas?.remove();
      this.overlay?.remove();
      this.canvas = document.createElement("canvas");
      // Preserve a familiar landscape camera frame even when the surrounding studio is very wide and short.
      this.canvas.style.cssText = "width:auto;height:100%;aspect-ratio:16/9;max-width:100%;display:block;margin:auto;border-radius:var(--vp-radius-sm,8px);background:var(--vp-ink,#101429)";
      this.canvas.dataset.cameraPreviewCanvas = "1";
      host.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");
      this.overlay = document.createElement("div");
      this.overlay.dataset.cameraPreviewOverlay = "1";
      this.overlay.style.cssText = "position:absolute;z-index:2;display:flex;gap:6px;align-items:center;padding:6px";
      const play = document.createElement("button"); play.type = "button"; play.className = "vp-btn vp-btn--secondary vp-btn--xs"; play.dataset.previewControl = "play"; play.textContent = "Pausar";
      play.addEventListener("click", () => this.isPlaying ? this.pause() : this.play());
      const restart = document.createElement("button"); restart.type = "button"; restart.className = "vp-btn vp-btn--secondary vp-btn--xs"; restart.dataset.previewControl = "restart"; restart.textContent = "Reiniciar";
      restart.addEventListener("click", () => this.restart());
      const recenter = document.createElement("button"); recenter.type = "button"; recenter.className = "vp-btn vp-btn--secondary vp-btn--xs"; recenter.dataset.previewControl = "recenter"; recenter.textContent = "Probar recentrado";
      recenter.addEventListener("click", () => { if (!this.profile || this.profile.orientationMode === "locked") return; this.poseDirty = true; this.controller.theta += 2 * Math.PI / 3; (this.controller as any).manualInputAge = 0; });
      this.label = document.createElement("span"); this.label.className = "vp-badge dark vp-badge--compact"; this.label.dataset.previewFallback = "1";
      this.overlay.append(play, restart, recenter, this.label); host.appendChild(this.overlay);
    }
    this.demo = demo;
    this.drivingSet.visible = demo === "drive";
    this.arenaSet.visible = demo === "duel" || demo === "strafe";
    this.walkingSet.visible = !this.drivingSet.visible && !this.arenaSet.visible;
    this.scene.background = new THREE.Color(this.drivingSet.visible ? 0x162236 : this.arenaSet.visible ? 0x242238 : 0x243641);
    if (demo === "drive") { this.ensureBike(); this.bikeLastDistance = 0; }
    // The stage is reused between cards. A vehicle from the previous race
    // preview must not remain in frame for a character or fixed-camera demo.
    if (this.bike) this.bike.visible = demo === "drive";
    this.time = 0;
    this.frames = 0;
    this.isPlaying = true;
    this.setProfile(profile, true);
    // applyProfile() can switch the controller into first-person and seeds
    // fpPitch from the third-person phi. Set the preview's intentional initial
    // aim after that mode transition so it starts on the horizon, not at the floor.
    this.seedOrientation();
    this.startMs = performance.now() - started;
  }

  play() { this.isPlaying = true; const button = this.overlay?.querySelector<HTMLButtonElement>('[data-preview-control="play"]'); if (button) button.textContent = "Pausar"; }
  pause() { this.isPlaying = false; const button = this.overlay?.querySelector<HTMLButtonElement>('[data-preview-control="play"]'); if (button) button.textContent = "Reanudar"; }
  restart() {
    this.time = 0;
    this.frames = 0;
    this.samples = [];
    this.bikeLastDistance = 0;
    if (this.profile) this.setProfile(this.profile, true);
    this.seedOrientation();
    this.play();
  }

  private seedOrientation() {
    const { heading } = this.animate(0);
    // The chase controller expects the view yaw opposite the subject heading,
    // just as it does when the preview uses the live map's subject.
    this.controller.theta = this.profile?.orientationMode !== "free" && typeof this.profile?.yawLock !== "number"
      ? heading + Math.PI : heading;
    this.controller.fpYaw = heading;
    this.controller.fpPitch = -0.05;
  }

  /** Live update while the creator moves a slider. */
  setProfile(profile: CameraProfile, immediate = false) {
    if (this.profile?.style !== profile.style) this.nextMapPreviewRenderAt = 0;
    this.profile = profile;
    // Match gameplay collision exclusions: the follow target must not collapse its own camera boom.
    this.setCollisionIgnoreRoot(this.demo === "drive" ? this.bike : this.glbModel ?? this.skin?.model ?? this.character);
    this.updateLabel();
    this.rival.visible = this.demo === "strafe" || this.demo === "duel";
    this.rival.visible = this.rival.visible && !this.rivalSkin?.model;
    if (this.rivalSkin?.model) this.rivalSkin.model.visible = this.demo === "strafe" || this.demo === "duel";
    this.poseDirty = true;
    this.withOwnFov(() => this.controller.applyProfile(profile, { immediate: immediate || !this.isPlaying }));
  }

  /** Reuse the player's current appearance through the existing isolated preview clone. */
  setSubjectAppearance(glbSource?: any, skinUrl?: string) {
    this.glbSource = glbSource ?? null;
    if (skinUrl) this.skin?.setSkinUrl(skinUrl);
  }

  /** A fixed camera preview must use the selected map camera and the live map scene. */
  setRuntimeCameraContext(scene: THREE.Scene | null, anchor: THREE.Object3D | null, cameraDirector: PreviewCameraDirector | null = null, runtimePoseProvider: (() => RuntimeCameraPose | null) | null = null) {
    const sceneChanged = this.mapScene !== scene;
    this.mapScene = scene;
    this.anchorCamera = anchor;
    this.cameraDirector = cameraDirector;
    this.runtimePoseProvider = runtimePoseProvider;
    this.mapPreviewVehicle = null;
    this.mapPreviewVehicleSearched = false;
    this.lastPreviewVehicleLoaded = null;
    this.lastRenderedRuntimePose = null;
    this.runtimePoseSeeded = false;
    if (sceneChanged) this.mapPreviewWarmUntil = performance.now() + 5_000;
    this.nextMapPreviewRenderAt = 0;
    this.previewFrameState.position = null;
    this.previewFrameState.target = null;
    this.lastRenderScene = null;
    this.poseDirty = true;
  }

  stop(expectedHost?: HTMLElement) {
    if (expectedHost && this.canvas?.parentElement !== expectedHost) return;
    this.profile = null;
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
    this.overlay?.remove(); this.overlay = null; this.label = null;
  }

  dispose() {
    this.stop();
    this.disposables.forEach((item) => item.dispose());
    this.disposables = [];
    if (this.skin?.model) { this.scene.remove(this.skin.model); this.skin.model.traverse((o: any) => { o.geometry?.dispose?.(); const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach((m: any) => { m?.map?.dispose?.(); m?.dispose?.(); }); }); }
    this.disposeSkin(this.rivalSkin);
    if (this.glbModel) { this.scene.remove(this.glbModel); this.glbModel.traverse((o: any) => { const materials = Array.isArray(o.material) ? o.material : [o.material]; materials.forEach((material: THREE.Material) => material.dispose()); }); }
    this.glbModel = null; this.glbRig = null; this.glbMixer = null; this.glbActions = {};
    if (this.bike) { this.scene.remove(this.bike); this.disposeObject(this.bike); this.bike = null; }
    this.skin = null;
    this.rivalSkin = null;
    this.scene.clear();
  }

  /** Called by the game loop before its own clear. */
  render(dt: number) {
    const renderStarted = performance.now();
    if (!this.profile || !this.canvas || !this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || !this.canvas.isConnected) return;
    // Keep the live-map inset cheaper than the main viewport so the editor
    // remains responsive while a large authored scene is previewed.
    const width = Math.min(640, Math.round(rect.width));
    const requestedHeight = Math.max(1, Math.round(width * rect.height / rect.width));
    const widthChanged = this.canvas.width !== width;
    const heightChanged = Math.abs(this.canvas.height - requestedHeight) > 2;
    if (widthChanged || heightChanged) {
      const height = requestedHeight;
      this.canvas.width = width; this.canvas.height = height;
      this.poseDirty = true;
    }
    const height = this.canvas.height;
    const step = dt > 0.25 ? 1 / 60 : Math.min(Math.max(dt, 0), 0.1);
    if (this.isPlaying) this.time += step;
    const rivalBefore = this.rival.position.clone();
    const runtimePose = this.runtimePoseProvider?.() ?? null;
    const usingRuntimeScene = !!(runtimePose && this.mapScene && this.profile.style !== "fixed");
    const rendersMapScene = this.profile.style === "fixed" ? this.usingRuntimeMapCamera : usingRuntimeScene;
    const runtimePoseChanged = !!(runtimePose && this.lastRenderedRuntimePose &&
      (runtimePose.position.distanceTo(this.lastRenderedRuntimePose.position) > 0.12 ||
        Math.abs(Math.atan2(Math.sin(runtimePose.heading - this.lastRenderedRuntimePose.heading), Math.cos(runtimePose.heading - this.lastRenderedRuntimePose.heading))) > 0.06));
    const driveVehicle = usingRuntimeScene && this.demo === "drive" && runtimePose && this.mapScene
      ? this.findMapPreviewVehicle(runtimePose.position, this.mapScene)
      : null;
    const driveVehicleLoaded = driveVehicle ? driveVehicle.userData?.motorbikeLoaded === true : null;
    if (driveVehicleLoaded !== this.lastPreviewVehicleLoaded && this.lastPreviewVehicleLoaded !== null) {
      this.poseDirty = true;
      this.runtimePoseSeeded = false;
    }
    this.lastPreviewVehicleLoaded = driveVehicleLoaded;
    // Keep passive full-map rendering under a frame budget, but never make an
    // explicit style/parameter edit wait. A still map needs only one frame;
    // moving subjects refresh at a bounded rate.
    const previewNow = performance.now();
    const warmingScene = previewNow < this.mapPreviewWarmUntil;
    if (rendersMapScene && !this.poseDirty && ((!runtimePoseChanged && !warmingScene) || previewNow < this.nextMapPreviewRenderAt)) return;
    const drivePosition = driveVehicle?.getWorldPosition(new THREE.Vector3()) ?? null;
    const driveRotation = driveVehicle?.getWorldQuaternion(new THREE.Quaternion()) ?? null;
    const { position, heading, speed } = runtimePose
      ? { position: drivePosition ?? runtimePose.position, heading: driveRotation ? new THREE.Euler().setFromQuaternion(driveRotation, "YXZ").y : runtimePose.heading, speed: 0 }
      : this.animate(this.time);
    if (usingRuntimeScene && runtimePose && !this.runtimePoseSeeded) {
      this.controller.seedFollowTarget(position);
      // Begin an auto/locked chase behind the real subject immediately. The stage
      // may render a full map only a few times per second, so waiting for the
      // normal recenter timer leaves the subject outside the first live frames.
      if (this.profile?.style === "first-person") {
        this.controller.fpYaw = heading;
      } else if (this.profile?.orientationMode !== "free" && typeof this.profile?.yawLock !== "number") {
        this.controller.theta = heading + Math.PI;
      }
      this.runtimePoseSeeded = true;
    }
    if (!usingRuntimeScene) {
    this.character.position.copy(position);
    this.character.rotation.y = heading;
    this.syncGlbAvatar(position, heading, this.isPlaying ? step : 0, speed > 0.05);
    if (this.skin?.model) {
      this.skin.model.position.copy(position); this.skin.model.rotation.y = heading;
      this.skin.model.visible = !this.glbModel && this.demo !== "drive";
      this.character.visible = !this.glbModel && this.demo !== "drive";
      if (this.isPlaying) this.skin.update(step, speed > 0.05, false, false, position.y <= 0.01, position.y > 0 ? 2 : 0, false, false, speed > 4);
    } else {
      this.character.visible = !this.glbModel && this.demo !== "drive";
    }
    if (this.demo === "drive" && this.bike) {
      // Motorbike physics treats the object origin as the collider center; keep
      // the fitted visual above the road just as the gameplay collider does.
      this.bike.position.copy(position).add(new THREE.Vector3(0, 0.6, 0)); this.bike.rotation.y = heading;
      const distance = this.driveDistance(this.time);
      this.bike.animateMotorbike(Math.max(0, distance - this.bikeLastDistance), this.driveSteering(this.time), this.driveLean(this.time));
      this.bikeLastDistance = distance;
      this.updateLabel();
    }
    if (this.rivalSkin?.model && (this.demo === "strafe" || this.demo === "duel")) {
      this.rivalSkin.model.position.copy(this.rival.position); this.rivalSkin.model.rotation.y = this.rival.rotation.y;
      this.rivalSkin.model.visible = true;
      const rivalSpeed = step > 0 ? rivalBefore.distanceTo(this.rival.position) / step : 0;
      if (this.isPlaying) this.rivalSkin.update(step, rivalSpeed > 0.05, false, false, true, 0, false, false, rivalSpeed > 4);
    }
    } else if (this.overlay && this.label) {
      this.label.textContent = `En vivo · ${runtimePose?.mapName || "mapa actual"}`;
      this.overlay.querySelector<HTMLElement>('[data-preview-control="play"]')!.hidden = true;
      this.overlay.querySelector<HTMLElement>('[data-preview-control="restart"]')!.hidden = true;
    }
    if (!usingRuntimeScene && this.overlay) {
      this.overlay.querySelector<HTMLElement>('[data-preview-control="play"]')!.hidden = false;
      this.overlay.querySelector<HTMLElement>('[data-preview-control="restart"]')!.hidden = false;
    }
    // Collision queries run before WebGL render; refresh moving meshes so the boom tests this frame's poses.
    this.scene.updateMatrixWorld(true);
    this.camera.aspect = width / height;
    if (this.profile.style === "fixed") this.camera.fov = this.profile.fov;
    this.camera.updateProjectionMatrix();
    let renderScene = this.scene;
    if (this.profile.style === "fixed") {
      const anchor = this.anchorCamera;
      const mapScene = this.mapScene;
      if (!anchor || !mapScene || !this.cameraDirector?.applyPreviewCameraTransform) {
        this.lastRenderScene = null;
        this.drawAnchorPrompt(width, height);
        this.poseDirty = false;
        this.frames++;
        return;
      }
      mapScene.updateMatrixWorld(true);
      this.cameraDirector.applyPreviewCameraTransform(this.camera, anchor, this.previewFrameState, step);
      this.camera.updateMatrixWorld(true);
      renderScene = mapScene;
    } else if (usingRuntimeScene && runtimePose && this.mapScene) {
      if (this.controller.character !== runtimePose.character) this.controller.character = runtimePose.character ?? null;
      this.setCollisionIgnoreRoot(driveVehicle ?? runtimePose.subjectRoot ?? null);
      this.camera.far = 1000;
      this.mapScene.updateMatrixWorld(true);
      const collisionContext = this.previewCollisionContext(this.mapScene, position);
      this.withOwnFov(() => this.controller.update(position, heading, step, runtimePose.gravity ?? null, collisionContext as unknown as THREE.Scene));
      this.camera.fov = this.previewFov;
      this.camera.updateProjectionMatrix();
      renderScene = this.mapScene;
    } else if (this.isPlaying || this.poseDirty) {
      if (this.controller.character !== null) this.controller.character = null;
      this.setCollisionIgnoreRoot(this.demo === "drive" ? this.bike : this.glbModel ?? this.skin?.model ?? this.character);
      this.camera.far = 200;
      this.withOwnFov(() => this.controller.update(position, heading, this.isPlaying ? step : 0, null, this.scene));
      this.camera.fov = this.previewFov;
      this.camera.updateProjectionMatrix();
    }
    this.poseDirty = false;
    const saved = {
      scissorTest: this.renderer.getScissorTest(),
      scissor: this.renderer.getScissor(new THREE.Vector4()),
      viewport: this.renderer.getViewport(new THREE.Vector4()),
      color: this.renderer.getClearColor(new THREE.Color()),
      alpha: this.renderer.getClearAlpha(),
      shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
    };
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, width, height);
    this.renderer.setViewport(0, 0, width, height);
    this.renderer.setClearColor(0x0d1117, 1);
    this.lastRenderScene = renderScene;
    // The game loop updates map shadows on its normal frame. Recomputing every
    // light's shadow atlas for the inset can stall the editor on complex maps.
    if (renderScene === this.mapScene) this.renderer.shadowMap.autoUpdate = false;
    const anchorWasVisible = this.profile.style === "fixed" && this.anchorCamera ? this.anchorCamera.visible : null;
    if (anchorWasVisible !== null && this.anchorCamera) this.anchorCamera.visible = false;
    const editorAids: Array<{ object: THREE.Object3D; visible: boolean }> = [];
    const subjectVisibility = usingRuntimeScene && this.profile.style === "first-person" && runtimePose?.subjectRoot
      ? { object: runtimePose.subjectRoot, visible: runtimePose.subjectRoot.visible } : null;
    if (subjectVisibility) subjectVisibility.object.visible = false;
    if (renderScene === this.mapScene) renderScene.traverse((object: any) => {
      if (object.userData?.isEditorVisualAid && object.visible) {
        editorAids.push({ object, visible: object.visible });
        object.visible = false;
      }
    });
    try {
      this.renderer.clear();
      this.renderer.render(renderScene, this.camera);
      const source = this.renderer.domElement;
      const ratio = this.renderer.getPixelRatio();
      // WebGL's origin is bottom-left; the region sits at the bottom of the drawing buffer.
      this.ctx.drawImage(source, 0, source.height - height * ratio, width * ratio, height * ratio, 0, 0, width, height);
    } finally {
      if (anchorWasVisible !== null && this.anchorCamera) this.anchorCamera.visible = anchorWasVisible;
      if (subjectVisibility) subjectVisibility.object.visible = subjectVisibility.visible;
      editorAids.forEach(({ object, visible }) => { object.visible = visible; });
      this.renderer.setScissorTest(saved.scissorTest);
      this.renderer.setScissor(saved.scissor);
      this.renderer.setViewport(saved.viewport);
      this.renderer.setClearColor(saved.color, saved.alpha);
      this.renderer.shadowMap.autoUpdate = saved.shadowAutoUpdate;
    }
    if (rendersMapScene) {
      // Rendering a full authored map into the inset can be expensive on software GPUs.
      // Keep the preview responsive by letting the frame budget set a safe refresh rate.
      const renderCost = performance.now() - renderStarted;
      this.nextMapPreviewRenderAt = performance.now() + Math.max(1000, renderCost * 3);
      if (runtimePose) this.lastRenderedRuntimePose = { position: runtimePose.position.clone(), heading: runtimePose.heading };
    }
    this.frames++;
    const elapsed = performance.now() - renderStarted;
    this.samples.push(elapsed); if (this.samples.length > 120) this.samples.shift();
  }

  private drawAnchorPrompt(width: number, height: number) {
    if (!this.ctx) return;
    this.ctx.fillStyle = "#1b2140";
    this.ctx.fillRect(0, 0, width, height);
    this.ctx.strokeStyle = "rgba(90, 216, 255, 0.55)";
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(14, 14, width - 28, height - 28);
    this.ctx.fillStyle = "#f5f6ff";
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "middle";
    this.ctx.font = "800 18px Fredoka, Nunito, system-ui, sans-serif";
    this.ctx.fillText("Elige una cámara del mapa para ver el encuadre real", width / 2, height / 2 - 12, width - 44);
    this.ctx.fillStyle = "#aeb8df";
    this.ctx.font = "600 13px Nunito, system-ui, sans-serif";
    this.ctx.fillText("La plantilla sigue siendo un borrador", width / 2, height / 2 + 17, width - 44);
  }

  private setCollisionIgnoreRoot(root: THREE.Object3D | null) {
    if (this.collisionIgnoreRoot === root) return;
    this.collisionIgnoreRoot = root;
    this.controller.setCollisionIgnoreRoot(root);
  }

  /** Use an authored map vehicle for race previews when the player is not mounted. */
  private findMapPreviewVehicle(origin: THREE.Vector3, scene: THREE.Scene): THREE.Object3D | null {
    if (this.mapPreviewVehicleSearched) return this.mapPreviewVehicle;
    this.mapPreviewVehicleSearched = true;
    let nearest: THREE.Object3D | null = null;
    let nearestDistance = Infinity;
    scene.traverse((object: any) => {
      if (object.userData?.mapObjectType !== "motorbike" || !object.visible) return;
      const position = object.getWorldPosition(new THREE.Vector3());
      const distance = position.distanceToSquared(origin);
      if (distance < nearestDistance) { nearestDistance = distance; nearest = object; }
    });
    this.mapPreviewVehicle = nearest;
    return nearest;
  }

  /** Keep the live preview's obstruction rays local to the camera boom. */
  private previewCollisionContext(scene: THREE.Scene, subject: THREE.Vector3) {
    return {
      traverse: (visit: (object: THREE.Object3D) => void) => {
        scene.traverse((object: any) => {
          if (!(object instanceof THREE.Mesh) || !object.visible) return;
          const position = object.getWorldPosition(new THREE.Vector3());
          let radius = 0;
          const geometry = object.geometry as THREE.BufferGeometry | undefined;
          if (geometry) {
            if (!geometry.boundingSphere) geometry.computeBoundingSphere();
            const scale = object.getWorldScale(new THREE.Vector3());
            radius = (geometry.boundingSphere?.radius ?? 0) * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
          }
          if (position.distanceTo(subject) <= 28 + radius) visit(object);
        });
      },
    };
  }

  private syncGlbAvatar(position: THREE.Vector3, heading: number, dt: number, moving: boolean) {
    const source = this.glbSource?.model as THREE.Object3D | null | undefined;
    if (!this.glbModel && source) {
      this.glbModel = new THREE.Group();
      this.glbRig = cloneSkinned(source);
      this.glbRig.position.set(0, 0, 0);
      this.glbRig.rotation.set(0, 0, 0);
      this.glbRig.scale.set(1, 1, 1);
      // The gameplay GLB may be hidden because another player model is active;
      // its isolated preview clone must still be rendered.
      this.glbRig.visible = true;
      this.glbRig.traverse((node: any) => {
        node.visible = true;
        if (!node.isMesh) return;
        node.castShadow = true;
        node.frustumCulled = false;
        node.material = Array.isArray(node.material) ? node.material.map((material: THREE.Material) => material.clone()) : node.material.clone();
      });
      this.glbModel.add(this.glbRig);
      const bounds = new THREE.Box3().setFromObject(this.glbRig);
      const height = Math.max(0.01, bounds.max.y - bounds.min.y);
      this.glbRig.scale.setScalar(1.8 / height);
      const scaledBounds = new THREE.Box3().setFromObject(this.glbRig);
      this.glbRig.position.y = -scaledBounds.min.y;
      this.scene.add(this.glbModel);
      this.glbMixer = new THREE.AnimationMixer(this.glbRig);
      for (const [name, action] of Object.entries(this.glbSource.animations ?? {})) {
        const clip = (action as THREE.AnimationAction)?.getClip?.();
        if (clip) this.glbActions[name.toLowerCase()] = this.glbMixer.clipAction(clip);
      }
      this.glbModel.visible = true;
      this.character.visible = false;
      if (this.skin?.model) this.skin.model.visible = false;
      if (this.demo !== "drive") this.setCollisionIgnoreRoot(this.glbModel);
      this.setGlbMotion(false);
    }
    if (!this.glbModel) return;
    this.glbModel.position.set(position.x, position.y, position.z);
    this.glbModel.rotation.y = heading;
    this.glbModel.visible = this.demo !== "drive";
    this.setGlbMotion(moving);
    this.glbMixer?.update(dt);
  }

  private setGlbMotion(moving: boolean) {
    if (this.glbMoving === moving) return;
    this.glbMoving = moving;
    const next = this.glbActions[moving ? "run" : "idle"] ?? this.glbActions[moving ? "walk" : "idle"];
    if (!next) return;
    Object.values(this.glbActions).forEach(action => { if (action !== next) action.fadeOut(0.12); });
    next.reset().fadeIn(0.12).play();
  }

  /** Keep the preview controller's scope FOV separate from the game's. */
  private withOwnFov(fn: () => void) {
    const gameFov = ScopeSettings.defaultFov;
    ScopeSettings.defaultFov = this.previewFov;
    try {
      fn();
      this.previewFov = ScopeSettings.defaultFov;
    } finally {
      ScopeSettings.defaultFov = gameFov;
    }
  }

  private animate(t: number): { position: THREE.Vector3; heading: number; speed: number } {
    const p = new THREE.Vector3();
    if (this.demo === "drive") return this.drivePose(t);
    if (this.demo === "jump-run") {
      // Side view (yaw 90 looks along +X): run along Z and jump.
      const z = ((t * 3.5) % 24) - 12;
      const jump = z > -2.5 && z < 1.5 ? Math.max(0, Math.sin((z + 2.5) / 4 * Math.PI)) : 0;
      p.set(0, jump * 1.15, z);
      return { position: p, heading: 0, speed: 3.5 };
    }
    if (this.demo === "duel") {
      // Two fighters on the Z axis that close in and separate.
      p.set(0, 0, -1.5 - (Math.sin(t * 0.7) + 1) * 2.5);
      this.rival.position.set(0, 0, 1.5 + (Math.sin(t * 0.5 + 1) + 1));
      this.rival.rotation.y = Math.PI;
      return { position: p, heading: 0, speed: 1.5 };
    }
    if (this.demo === "fixed-cross") { p.set(((t * 2.2) % 24) - 12, 0, -8); return { position: p, heading: Math.PI / 2, speed: 2.2 }; }
    if (this.demo === "cinematic") {
      const phase = t % 12;
      const progress = phase / 12;
      p.set(Math.sin(progress * Math.PI * 2) * 3, 0, progress * 12 - 6);
      return { position: p, heading: Math.atan2(Math.cos(progress * Math.PI * 2) * 3, 1), speed: 1.5 };
    }
    if (this.demo === "first-look") { p.set(Math.sin(t * 0.4) * 3, 0, t * 1.3 % 18 - 9); return { position: p, heading: Math.sin(t * 0.7) * 0.7, speed: 1.3 }; }
    if (this.demo === "turn") { const angle = t * 0.5; p.set(Math.sin(angle) * 8, 0, Math.cos(angle) * 8); return { position: p, heading: angle + Math.PI / 2 + Math.sin(t) * 0.5, speed: 4 }; }
    if (this.demo === "strafe") {
      const phase = t % 9;
      const lateral = phase < 4 ? phase * 1.25 : phase < 5 ? 5 : phase < 8 ? 5 - (phase - 5) * 1.25 : 1.25;
      p.set(lateral - 2.5, 0, 0);
      this.rival.position.set(0, 0, 8);
      const turn = phase >= 4 && phase < 5 ? (phase - 4) * Math.PI / 2 : phase >= 8 ? (phase - 8) * Math.PI / 2 : 0;
      return { position: p, heading: turn, speed: phase >= 4 && phase < 5 || phase >= 8 ? 0 : 1.25 };
    }
    if (this.demo === "roam") {
      const legDuration = 24 / 3.6, leg = Math.floor(t / legDuration), u = (t % legDuration) / legDuration, speed = 3.6;
      const points = [[-12,-12], [12,-12], [12,12], [-12,12], [-12,-12]];
      const a = points[leg % 4], b = points[(leg + 1) % 4];
      p.set(a[0] + (b[0] - a[0]) * u, 0, a[1] + (b[1] - a[1]) * u);
      const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
      return { position: p, heading, speed };
    }
    const angle = t * 0.35;
    p.set(Math.sin(angle) * 6, 0, Math.cos(angle) * 6);
    return { position: p, heading: angle + Math.PI / 2, speed: 2.1 };
  }

  private buildScene() {
    const make = <T extends { dispose(): void }>(item: T) => { this.geometryCreations++; return item; };
    const track = <T extends { dispose(): void }>(item: T) => { this.disposables.push(item); return make(item); };
    this.scene.background = new THREE.Color(0x1a2230);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x334155, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(8, 14, 6);
    this.scene.add(sun);
    const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(60, 60)), track(new THREE.MeshStandardMaterial({ color: 0x3b4a5e })));
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);
    this.scene.add(this.drivingSet, this.walkingSet, this.arenaSet);
    const cyan = track(new THREE.MeshBasicMaterial({ color: 0x56dbf3 }));
    const amber = track(new THREE.MeshBasicMaterial({ color: 0xffb86b }));
    const stripe = track(new THREE.BoxGeometry(3, 0.018, 0.065));
    for (const z of [-9, 2, 13]) {
      for (let x = -15; x <= 15; x += 5) {
        const marking = new THREE.Mesh(stripe, z === 2 ? amber : cyan);
        marking.position.set(x, 0.02, z);
        this.drivingSet.add(marking);
      }
    }
    const archGeometry = track(new THREE.TorusGeometry(10.8, 0.09, 6, 24, Math.PI));
    for (const x of [-19, -12, -5, 2, 9, 16, 23]) {
      const arch = new THREE.Mesh(archGeometry, x % 2 ? cyan : amber);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x, 0.06, 2);
      this.drivingSet.add(arch);
    }

    const hasImageDom = typeof document !== "undefined" && typeof document.createElementNS === "function";
    const concrete = hasImageDom ? track(new THREE.TextureLoader().load("/assets/textures/obj/concrete.png")) : null;
    if (concrete) concrete.colorSpace = THREE.SRGBColorSpace;
    const wallMaterial = track(new THREE.MeshStandardMaterial({ color: 0xa0b7bd, map: concrete, roughness: 0.9 }));
    const partition = track(new THREE.BoxGeometry(4.8, 3.4, 0.25));
    for (const x of [-8, 0, 8]) {
      const wall = new THREE.Mesh(partition, wallMaterial);
      wall.position.set(x, 1.7, -12);
      this.walkingSet.add(wall);
      const lamp = new THREE.Mesh(stripe, cyan);
      lamp.position.set(x, 2.65, -11.86);
      this.walkingSet.add(lamp);
    }
    // Readable landmarks on either initial heading so first-person previews show a world, not sky.
    const gatePost = track(new THREE.BoxGeometry(0.32, 1.2, 0.32));
    const gateBeam = track(new THREE.BoxGeometry(4.8, 0.3, 0.32));
    // The authored first-person path starts near z=-9; place landmarks close on both travel directions.
    for (const z of [-13, -5]) {
      for (const x of [-2.25, 2.25]) {
        const post = new THREE.Mesh(gatePost, x < 0 ? cyan : amber);
        post.position.set(x, 0.6, z);
        this.walkingSet.add(post);
      }
      const beam = new THREE.Mesh(gateBeam, cyan);
      beam.position.set(0, 1.2, z);
      this.walkingSet.add(beam);
      const panel = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.72, 0.18)), wallMaterial);
      panel.position.set(0, 0.55, z);
      this.walkingSet.add(panel);
    }
    const ringGeometry = track(new THREE.RingGeometry(6.2, 6.28, 48));
    const arenaRing = new THREE.Mesh(ringGeometry, cyan);
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.025;
    this.arenaSet.add(arenaRing);
    for (const x of [-7, 7]) {
      const marker = new THREE.Mesh(stripe, x < 0 ? cyan : amber);
      marker.rotation.y = Math.PI / 2;
      marker.position.set(x, 0.025, 0);
      this.arenaSet.add(marker);
    }
    try { this.skin = new PolygonModelSkin(this.scene, false); if (this.skin.model) this.skin.model.visible = true; this.skin.setVisible(true); this.character.visible = !this.skin.model; }
    catch { this.skin = null; }
    try { this.rivalSkin = new PolygonModelSkin(this.scene, false); this.rivalSkin.setVisible(true); this.rivalSkin.model && (this.rivalSkin.model.visible = false); }
    catch { this.rivalSkin = null; }
    const body = track(new THREE.CapsuleGeometry(0.35, 1, 4, 10));
    const nose = track(new THREE.BoxGeometry(0.2, 0.2, 0.4));
    const makeFigure = (group: THREE.Group, color: number) => {
      const mat = track(new THREE.MeshStandardMaterial({ color }));
      const mesh = new THREE.Mesh(body, mat);
      mesh.position.y = 0.85;
      const face = new THREE.Mesh(nose, mat);
      face.position.set(0, 1.4, 0.4);
      group.add(mesh, face);
      this.scene.add(group);
    };
    makeFigure(this.character, 0xf59e0b);
    makeFigure(this.rival, 0x38bdf8);
    this.rival.visible = false;
    // This stage demonstrates framing, not obstacle response. Keep its sample
    // set dressing from shortening the camera boom; real map meshes still
    // participate when the profile is tested in the map.
    this.scene.traverse((object: any) => { if (object.isMesh && object !== this.character && object !== this.rival) object.userData.ignoreRaycast = true; });
  }

  private ensureBike() {
    if (this.bike) return;
    try { this.bike = createMotorbikeModel({ x: 0.8, y: 1.2, z: 2.2 }); this.bike.userData.previewBike = true; this.scene.add(this.bike); }
    catch { this.bike = null; }
  }

  private bikeFailed() {
    if (!this.bike || this.bike.userData.motorbikeLoaded) return false;
    let failed = false;
    this.bike.traverse((node: any) => {
      if (node.isMesh && node.material?.color?.getHex?.() === 0xef4444) failed = true;
    });
    return failed;
  }

  private updateLabel() {
    if (!this.label) return;
    this.label.textContent = this.demo === "drive"
      ? (this.bikeFailed() ? "Vista simplificada: sin vehículo" : this.bike?.userData.motorbikeLoaded ? (this.fallback ? "Vista simplificada" : "") : "Cargando vehículo…")
      : (this.fallback ? "Vista simplificada" : "");
  }

  /** Closed loop: 30 m straight, broad quarter turns, return straight, then repeat. */
  private driveDistance(t: number) { const elapsed = Math.max(0, t); return elapsed < 4 ? 3.125 * elapsed * elapsed : 25 * (elapsed - 2); }
  private drivePose(t: number) {
    const distance = this.driveDistance(t), speed = Math.min(25, Math.max(0, t * 6.25));
    const loop = 30 + Math.PI * 10 + 30 + Math.PI * 10, s = distance % loop;
    const p = new THREE.Vector3(); let heading: number;
    if (s < 30) { p.set(-15 + s, 0, -8); heading = Math.PI / 2; }
    else if (s < 30 + Math.PI * 10) { const a = (s - 30) / 10; p.set(15 + Math.sin(a) * 10, 0, 2 - Math.cos(a) * 10); heading = Math.PI / 2 - a; }
    else if (s < 60 + Math.PI * 10) { const back = s - (30 + Math.PI * 10); p.set(15 - back, 0, 12); heading = -Math.PI / 2; }
    else { const a = (s - (60 + Math.PI * 10)) / 10 + Math.PI / 2; p.set(-15 + Math.cos(a) * 10, 0, 2 + Math.sin(a) * 10); heading = -Math.atan2(Math.sin(a), Math.cos(a)); }
    return { position: p, heading, speed };
  }
  private driveSteering(t: number) { const s = this.driveDistance(t) % (60 + Math.PI * 20); return (s > 30 && s < 30 + Math.PI * 10) || s > 60 + Math.PI * 10 ? -0.65 : 0; }
  private driveLean(t: number) { return -this.driveSteering(t) * Math.min(0.4, this.drivePose(t).speed / 60); }

  private disposeSkin(skin: PolygonModelSkin | null) {
    if (!skin?.model) return;
    this.scene.remove(skin.model);
    skin.model.traverse((node: any) => {
      node.geometry?.dispose?.();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat: any) => { if (mat?.map) mat.map.dispose?.(); mat?.dispose?.(); });
    });
  }
  private disposeObject(root: THREE.Object3D) {
    root.traverse((node: any) => {
      node.geometry?.dispose?.();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat: any) => { if (mat?.map) mat.map.dispose?.(); mat?.dispose?.(); });
    });
  }
}

function percentile(sorted: number[], fraction: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}
