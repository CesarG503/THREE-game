import { createMario } from "./MarioRig";
import type { AvatarMotion } from "../animations/ProceduralAnimationSystem";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { ICharacterModel } from "../../../types";
import type { EmotePlayer } from "../../emotes/EmotePlayer";
import { GLBEmoteRig } from "../../emotes/GLBEmoteRig";

export class GLBModel implements ICharacterModel {
  scene: THREE.Scene;
  isLocal: boolean;
  private original: THREE.Group | null = null;
  private mario?: Awaited<ReturnType<typeof createMario>>;
  private request = 0;
  get model() { return this.mario?.root ?? this.original; }
  get isMario() { return !!this.mario; }
  private get emoteRig() { return this.mario?.rig ?? this.originalRig; }
  mixer: THREE.AnimationMixer | null;
  animations: Record<string, THREE.AnimationAction>;
  currentAction: THREE.AnimationAction | null;
  isVisible: boolean;
  /** Shared with the block character (CharacterController sets it), so the wheel drives whichever model is shown. */
  emotePlayer: EmotePlayer | null = null;
  private originalRig: GLBEmoteRig | null = null;

  capabilities = { emotes: false, idle: false, move: false };
  private disposed = false;
  private options: { url?: string; markPlayer?: boolean; onReady?: () => void; onError?: (error: unknown) => void };

  constructor(scene: THREE.Scene, isLocal = true, options: { url?: string; markPlayer?: boolean; onReady?: () => void; onError?: (error: unknown) => void } = {}) {
    this.options = options;
    this.scene = scene;
    this.isLocal = isLocal;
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
      this.original = gltf.scene as THREE.Group;
      if (this.options.markPlayer !== false) {
        this.original.userData.isPlayer = true;
        this.original.userData.isLocalPlayer = this.isLocal;
      }
      this.scene.add(this.original);

      this.original.traverse((o: any) => {
        if (o.isMesh) o.castShadow = true;
      });

      const rig = new GLBEmoteRig(this.original);
      this.originalRig = rig.ok ? rig : null;

      this.mixer = new THREE.AnimationMixer(this.original);
      for (const name of ["Idle", "Walk", "Run"]) {
        const wanted = name.toLowerCase();
        const clip = THREE.AnimationClip.findByName(gltf.animations, name)
          ?? gltf.animations.find((item: THREE.AnimationClip) => item.name.toLowerCase().split(/[^a-z]+/).includes(wanted));
        if (clip) this.animations[name] = this.mixer.clipAction(clip);
      }
      this.capabilities = { emotes: rig.ok, idle: !!this.animations.Idle, move: !!(this.animations.Walk || this.animations.Run) };

      this.original.visible = !this.mario && this.isVisible;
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

  // The normal GLB may finish loading while a different avatar is selected.
  // Keep its animation mixer bound only to the original file.
  selectMario(enabled: boolean, show: () => void) {
    const request = ++this.request;
    if (enabled && !this.mario) {
      return createMario(this.isLocal).then(instance => {
        if (this.disposed || request !== this.request) {
          instance.dispose();
          return;
        }
        if (this.original) {
          this.original.visible = false;
          instance.root.position.copy(this.original.position);
          instance.root.quaternion.copy(this.original.quaternion);
        }
        this.mario = instance;
        this.scene.add(instance.root);
        show();
      });
    }
    if (!enabled && this.mario) {
      if (this.original) {
        this.original.position.copy(this.mario.root.position);
        this.original.quaternion.copy(this.mario.root.quaternion);
      }
      this.mario.dispose();
      this.mario = undefined;
    }
    show();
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
    this.mario?.dispose();
    this.mario = undefined;
    if (this.original) { this.scene.remove(this.original); this.disposeObject(this.original); this.original = null; }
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
    if (this.mario || !this.mixer || !this.animations[name]) return;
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
    if (!this.mario && this.mixer) this.mixer.update(dt);

    if (motion) {
      this.emoteRig?.apply(motion, 1);
      this.mario?.adjust(motion.sword);
    }

    // Emote layer on top of the clip, same player and styles as the block character.
    const frame = this.emotePlayer?.step(dt);
    if (frame && this.emoteRig) this.emoteRig.apply(frame.pose, frame.w);
  }
}

// All existing systems (camera, vehicles, sword, death, etc.) use "glb" as the
// renderer family. The menu selection is separate from that family.
export function selectPlayerModel(actor: {
  currentType: string;
  glbModel: Pick<ICharacterModel, "setVisible"> & Partial<Pick<GLBModel, "selectMario">>;
  polygonModel: Pick<ICharacterModel, "setVisible">;
  polygonModelSkin: Pick<ICharacterModel, "setVisible"> & { motion?: AvatarMotion };
  isDead?: boolean;
}, selection: string) {
  const mario = selection === "mario";
  const type = mario ? "glb" : selection;
  if (type !== "glb" && type !== "skin" && type !== "polygon") return;
  const show = () => {
    actor.currentType = type;
    if (actor.polygonModelSkin.motion) actor.polygonModelSkin.motion.needsPose = mario;
    actor.glbModel.setVisible(!actor.isDead && type === "glb");
    actor.polygonModel.setVisible(!actor.isDead && type === "polygon");
    actor.polygonModelSkin.setVisible(!actor.isDead && type === "skin");
  };
  if (actor.glbModel.selectMario) return actor.glbModel.selectMario(mario, show);
  if (!mario) show();
}
