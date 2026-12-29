import type { AvatarMotion } from "../animations/ProceduralAnimationSystem";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { ICharacterModel } from "../../../types";
import type { EmotePlayer } from "../../emotes/EmotePlayer";
import { GLBEmoteRig } from "../../emotes/GLBEmoteRig";

export class GLBModel implements ICharacterModel {
  scene: THREE.Scene;
  isLocal: boolean;
  model: THREE.Group | null;
  mixer: THREE.AnimationMixer | null;
  animations: Record<string, THREE.AnimationAction>;
  currentAction: THREE.AnimationAction | null;
  isVisible: boolean;
  /** Shared with the block character (CharacterController sets it), so the wheel drives whichever model is shown. */
  emotePlayer: EmotePlayer | null = null;
  private emoteRig: GLBEmoteRig | null = null;

  capabilities = { emotes: false, idle: false, move: false };
  private disposed = false;
  private options: { url?: string; markPlayer?: boolean; onReady?: () => void; onError?: (error: unknown) => void };

  constructor(scene: THREE.Scene, isLocal = true, options: { url?: string; markPlayer?: boolean; onReady?: () => void; onError?: (error: unknown) => void } = {}) {
    this.options = options;
    this.scene = scene;
    this.isLocal = isLocal;
    this.model = null;
    this.mixer = null;
    this.animations = {};
    this.currentAction = null;
    this.isVisible = false;

    this.loadModel();
  }

  loadModel() {
    const modelUrl = this.options.url || (import.meta as any).env?.VITE_CHARACTER_MODEL_URL?.trim();
    if (!modelUrl) {
      console.warn("VITE_CHARACTER_MODEL_URL no está configurado.");
      this.options.onError?.(new Error("Missing GLB model URL"));
      return;
    }
    const loader = new GLTFLoader();
    loader.load(modelUrl, (gltf: any) => {
      if (this.disposed) { this.disposeObject(gltf.scene); return; }
      this.model = gltf.scene;
      if (this.options.markPlayer !== false) {
        this.model!.userData.isPlayer = true;
        this.model!.userData.isLocalPlayer = this.isLocal;
      }
      this.scene.add(this.model);

      this.model.traverse((o: any) => {
        if (o.isMesh) o.castShadow = true;
      });

      const rig = new GLBEmoteRig(this.model);
      this.emoteRig = rig.ok ? rig : null;

      this.mixer = new THREE.AnimationMixer(this.model);
      for (const name of ["Idle", "Walk", "Run"]) {
        const wanted = name.toLowerCase();
        const clip = THREE.AnimationClip.findByName(gltf.animations, name)
          ?? gltf.animations.find((item: THREE.AnimationClip) => item.name.toLowerCase().split(/[^a-z]+/).includes(wanted));
        if (clip) this.animations[name] = this.mixer.clipAction(clip);
      }
      this.capabilities = { emotes: rig.ok, idle: !!this.animations.Idle, move: !!(this.animations.Walk || this.animations.Run) };

      this.model.visible = this.isVisible;
      if (this.isVisible) {
        this.switchAnimation("Idle");
      }

      if (this.options.markPlayer !== false) {
        const loading = document.getElementById("loading");
        if (loading) loading.style.display = "none";
      }
      this.options.onReady?.();
    }, undefined, (error) => { if (!this.disposed) this.options.onError?.(error); });
  }

  private disposeObject(root: THREE.Object3D) {
    root.traverse((node: any) => {
      node.geometry?.dispose();
      for (const material of (Array.isArray(node.material) ? node.material : node.material ? [node.material] : [])) {
        for (const value of Object.values(material) as any[]) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
  }

  dispose() {
    this.disposed = true;
    this.mixer?.stopAllAction();
    if (this.model) { this.scene.remove(this.model); this.disposeObject(this.model); this.model = null; }
    this.mixer = null;
  }

  get swordHand() {
    return this.emoteRig?.rightHand;
  }

  setVisible(visible: boolean) {
    this.isVisible = visible;
    if (this.model) {
      this.model.visible = visible;
      if (visible && !this.currentAction) {
        this.switchAnimation("Idle");
      }
    }
  }

  setPosition(pos: THREE.Vector3) {
    if (this.model) {
      this.model.position.copy(pos);
    }
  }

  setRotation(rot: number) {
    if (this.model) {
      this.model.rotation.y = rot;
    }
  }

  getPosition(): THREE.Vector3 {
    return this.model ? this.model.position.clone() : new THREE.Vector3();
  }

  setHeldItem(item: any) {
    void item;
  }

  switchAnimation(name: string) {
    if (!this.mixer || !this.animations[name]) return;
    const action = this.animations[name];
    if (this.currentAction === action) return;
    if (this.currentAction) this.currentAction.fadeOut(0.2);
    action.reset().fadeIn(0.2).play();
    this.currentAction = action;
  }

  actorGait: "walk" | "run" = "run";
  actorSpeedScale = 1;
  avatarMotion?: AvatarMotion;

  update(dt: number, isMoving: boolean) {
    const motion = this.avatarMotion?.frame;
    if (!this.model || !this.isVisible) return;

    if (isMoving && !(motion && this.emoteRig && this.animations.Idle)) {
      this.switchAnimation(this.actorGait === "walk" ? (this.animations.Walk ? "Walk" : "Run") : (this.animations.Run ? "Run" : "Walk"));
    } else {
      this.switchAnimation("Idle");
    }

    if (this.currentAction) this.currentAction.timeScale = isMoving ? this.actorSpeedScale : 1;
    this.emoteRig?.restore();
    if (this.mixer) this.mixer.update(dt);

    if (motion) this.emoteRig?.apply(motion, 1);

    // Emote layer on top of the clip, same player and styles as the block character.
    const frame = this.emotePlayer?.step(dt);
    if (frame && this.emoteRig) this.emoteRig.apply(frame.pose, frame.w);
  }
}
