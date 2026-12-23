import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { PolygonModelSkin } from "../character/models/polygon/PolygonModelSkin";
import { GLBModel } from "../character/models/glb/GLBModel";
import { EmotePlayer } from "../character/emotes/EmotePlayer";
import type { EmoteClip } from "../character/emotes/emote.types";
import type { ActorAppearance } from "../../../server/shared/actorContract";
import { getAssetFileUrl } from "../platform/api";

const TURN_SPEED = 7;

/** One character on screen and in the physics world. It moves, turns and poses; it never decides. */
export class ActorBody {
  readonly position = new THREE.Vector3();
  yaw = 0;
  private scale = 1;
  private visual: PolygonModelSkin | GLBModel | null = null;
  private appearanceKey = "";
  private visible = true;
  private moving = false;
  readonly emotePlayer = new EmotePlayer();
  readonly rigidBody: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private disposed = false;
  private resolved = false;
  private fallSpeed = 1;
  private scratch = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private world: RAPIER.World) {
    this.rigidBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = this.makeCollider();
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.6, 0.25, true);
    this.controller.enableSnapToGround(0.5);
    this.controller.setMaxSlopeClimbAngle(Math.PI / 4);
    this.controller.setMinSlopeSlideAngle(Math.PI / 4);
  }

  private makeCollider() {
    return this.world.createCollider(RAPIER.ColliderDesc.capsule(0.5 * this.scale, 0.4 * this.scale)
      .setTranslation(0, 0.9 * this.scale, 0).setCollisionGroups((0x0002 << 16) | 0xfffd), this.rigidBody);
  }
  get height() { return 1.8 * this.scale; }
  get capabilities() { return this.visual instanceof GLBModel ? this.visual.capabilities : { emotes: !!this.visual, idle: !!this.visual, move: !!this.visual }; }
  get emoteActive() { return this.emotePlayer.active; }
  setAppearance(appearance: ActorAppearance) {
    const key = JSON.stringify(appearance);
    if (key === this.appearanceKey) return;
    this.appearanceKey = key;
    this.visual?.dispose();
    const url = appearance.assetId ? getAssetFileUrl(appearance.assetId) : undefined;
    if (appearance.kind === "glb") {
      const model = new GLBModel(this.scene, false, { url, markPlayer: false, onReady: () => this.syncVisual() });
      model.emotePlayer = this.emotePlayer;
      this.visual = model;
    } else {
      const model = new PolygonModelSkin(this.scene, false);
      if (model.model) { delete model.model.userData.isPlayer; delete model.model.userData.isLocalPlayer; model.model.userData.isActor = true; }
      model.emotePlayer = this.emotePlayer;
      if (url) model.setSkinUrl(url);
      this.visual = model;
    }
    this.syncVisual();
  }
  setScale(scale: number) {
    if (scale === this.scale || !Number.isFinite(scale) || scale <= 0) return;
    this.scale = scale;
    this.world.removeCollider(this.collider, true);
    this.collider = this.makeCollider();
    this.syncVisual();
  }
  placeAt(pos: THREE.Vector3, yaw: number) {
    this.position.copy(pos); this.yaw = yaw;
    this.rigidBody.setTranslation(pos, true);
    this.rigidBody.setNextKinematicTranslation(pos);
    this.fallSpeed = 1;
    this.syncVisual();
  }
  /**
   * Walks one step. Several steps in the same frame are resolved together from the last physics position,
   * so a slow frame can never skip through a wall.
   */
  moveTowards(target: THREE.Vector3, speed: number, dt: number) {
    const delta = this.scratch.subVectors(target, this.position); delta.y = 0;
    const distance = delta.length();
    if (distance < 0.05) return { arrived: true, moved: false, blocked: false };
    const amount = Math.min(distance, speed * dt);
    const fromX = this.position.x, fromZ = this.position.z;
    this.resolve(delta.multiplyScalar(amount / distance), dt);
    const advance = Math.hypot(this.position.x - fromX, this.position.z - fromZ);
    const left = Math.hypot(target.x - this.position.x, target.z - this.position.z);
    this.moving = advance > 0.0001;
    return { arrived: left < 0.05, moved: this.moving, blocked: advance < amount * 0.25 };
  }
  private resolve(delta: THREE.Vector3, dt: number) {
    const base = this.rigidBody.translation();
    this.fallSpeed = Math.min(20, this.fallSpeed + 20 * dt);
    this.controller.computeColliderMovement(this.collider, {
      x: this.position.x + delta.x - base.x,
      y: this.position.y - this.fallSpeed * dt - base.y,
      z: this.position.z + delta.z - base.z,
    });
    const actual = this.controller.computedMovement();
    this.position.set(base.x + actual.x, base.y + actual.y, base.z + actual.z);
    if (this.controller.computedGrounded()) this.fallSpeed = 1;
    this.rigidBody.setNextKinematicTranslation(this.position);
    this.resolved = true;
  }
  /** Turns at a steady rate; true once it faces `yaw`. */
  turnTowards(yaw: number, dt: number): boolean {
    const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    const step = TURN_SPEED * dt;
    if (Math.abs(d) <= Math.max(step, 0.02)) { this.yaw = yaw; return true; }
    this.yaw += Math.sign(d) * step;
    return false;
  }
  playEmote(clip: EmoteClip, loop: boolean) { this.emotePlayer.play({ ...clip, loop }); }
  stopEmote() { this.emotePlayer.stop(); }
  setVisible(visible: boolean) { this.visible = visible; this.visual?.setVisible(visible); }
  private syncVisual() {
    if (!this.visual) return;
    const root = this.visual.model;
    if (root) { root.scale.setScalar(this.scale); root.userData.isActor = true; }
    this.visual.setPosition(this.position); this.visual.setRotation(this.yaw); this.visual.setVisible(this.visible);
  }
  update(dt: number) {
    if (!this.resolved) this.resolve(this.scratch.set(0, 0, 0), dt);
    this.resolved = false;
    this.syncVisual(); this.visual?.update(dt, this.moving); this.moving = false;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.visual?.dispose(); this.visual = null;
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.rigidBody);
  }
}
