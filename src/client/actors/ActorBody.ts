import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { PolygonModelSkin } from "../character/models/polygon/PolygonModelSkin";
import { GLBModel } from "../character/models/glb/GLBModel";
import { EmotePlayer } from "../character/emotes/EmotePlayer";
import type { EmoteClip } from "../character/emotes/emote.types";
import type { ActorAppearance } from "../../../server/shared/actorContract";
import { getAssetFileUrl } from "../platform/api";

const TURN_SPEED = 7;
/** Actors are characters: they collide with the map, not with players or each other, so nobody gets shoved or trapped. */
const GROUPS = (0x0002 << 16) | 0xfffd;
/** Highest step an actor of scale 1 climbs, and how far down it stays glued to the floor. */
export const ACTOR_STEP = 0.5;
const MAX_SLOPE_Y = Math.cos((46 * Math.PI) / 180);
const CLIMB_SPEED = 4;

/** One character on screen and in the physics world. It moves, turns and poses; it never decides. */
export class ActorBody {
  readonly position = new THREE.Vector3();
  yaw = 0;
  private scale = 1;
  private visual: PolygonModelSkin | GLBModel | null = null;
  private appearanceKey = "";
  private visible = true;
  private moving = false;
  private gait: "walk" | "run" = "walk";
  private speed = 1.8;
  loading = false;
  /** False until solid ground was found under the feet: a map may still be building its floor. */
  grounded = false;
  onLoadError?: () => void;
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
  }

  /**
   * The capsule hovers one step above the floor: it only meets walls. The floor is followed by a probe
   * (`floorAt`). A capsule that drags along the ground catches on flat floors and slowly sinks.
   */
  private makeCollider() {
    const radius = 0.4 * this.scale, bottom = ACTOR_STEP * this.scale, half = (this.height - bottom) / 2 - radius;
    return this.world.createCollider(RAPIER.ColliderDesc.capsule(half, radius)
      .setTranslation(0, bottom + half + radius, 0).setCollisionGroups(GROUPS), this.rigidBody);
  }
  /** Floor height under a spot, from one step above the feet to `reach` below them. */
  private floorAt(x: number, z: number, reach: number): { y: number; steep: boolean } | null {
    const step = ACTOR_STEP * this.scale, radius = 0.15 * this.scale;
    const from = { x, y: this.position.y + step + radius, z }, down = { x: 0, y: -1, z: 0 };
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
    const hit = this.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, down, new RAPIER.Ball(radius), 0, step + reach, true, flags, GROUPS, undefined, this.rigidBody);
    if (!hit) return null;
    const ray = this.world.castRayAndGetNormal(new RAPIER.Ray(from, down), step + radius + reach, true, flags, GROUPS, undefined, this.rigidBody);
    return { y: from.y - hit.time_of_impact - radius, steep: !!ray && ray.normal.y < MAX_SLOPE_Y };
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
      this.loading = true;
      const model: GLBModel = new GLBModel(this.scene, false, {
        url,
        markPlayer: false,
        onReady: () => { this.loading = false; this.syncVisual(); },
        // onError can fire inside the constructor, so the fallback waits until `visual` is set.
        onError: () => queueMicrotask(() => {
          if (this.disposed || this.visual !== model) return;
          this.setAppearance({ kind: "skin", assetId: null });
          this.appearanceKey = key;
          this.onLoadError?.();
        }),
      });
      model.emotePlayer = this.emotePlayer;
      this.visual = model;
    } else {
      this.loading = false;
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
    this.fallSpeed = 1; this.grounded = false; this.resolved = false; this.moving = false;
    this.syncVisual();
  }
  /** Stands on the floor below (one step above the feet to 2 m under them). False while there is none. */
  settle(): boolean {
    if (this.grounded) return true;
    const floor = this.floorAt(this.position.x, this.position.z, 2);
    if (!floor) return false;
    this.position.y = floor.y;
    this.rigidBody.setTranslation(this.position, true);
    this.rigidBody.setNextKinematicTranslation(this.position);
    this.grounded = true;
    return true;
  }
  get ready() { return !!this.visual?.model && !this.loading; }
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
    if (this.moving) this.yaw = Math.atan2(target.x - fromX, target.z - fromZ);
    return { arrived: left < 0.05, moved: this.moving, blocked: advance < amount * 0.25 };
  }
  private resolve(delta: THREE.Vector3, dt: number) {
    const base = this.rigidBody.translation();
    let { x, z } = this.position;
    if (delta.x || delta.z) {
      this.controller.computeColliderMovement(this.collider, { x: x + delta.x - base.x, y: this.position.y - base.y, z: z + delta.z - base.z },
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS);
      const swept = this.controller.computedMovement();
      x = base.x + swept.x; z = base.z + swept.z;
    }
    const step = ACTOR_STEP * this.scale;
    let floor = this.floorAt(x, z, step);
    if (floor?.steep && floor.y > this.position.y + 0.02) { x = this.position.x; z = this.position.z; floor = this.floorAt(x, z, step); }
    let y = this.position.y;
    if (floor) {
      y += Math.max(-CLIMB_SPEED * dt, Math.min(CLIMB_SPEED * dt, floor.y - y));
      this.fallSpeed = 1;
    } else {
      this.fallSpeed = Math.min(20, this.fallSpeed + 20 * dt);
      y -= this.fallSpeed * dt;
    }
    this.position.set(x, y, z);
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
    this.visual.setPosition(this.position); 
    // The block character is modelled facing -Z, GLB models face +Z.
    this.visual.setRotation(this.visual instanceof GLBModel ? this.yaw : this.yaw + Math.PI); this.visual.setVisible(this.visible);
  }
  setGait(gait: "still" | "walk" | "run", speed: number) { this.gait = gait === "run" ? "run" : "walk"; this.speed = speed; }
  /** `physics` false = standing still at home (editing) or waiting for the floor to exist. */
  update(dt: number, physics = true) {
    if (physics && !this.resolved) this.resolve(this.scratch.set(0, 0, 0), dt);
    this.resolved = false;
    this.syncVisual();
    if (this.visual instanceof GLBModel) {
      this.visual.actorGait = this.gait;
      this.visual.actorSpeedScale = this.speed / this.scale / (this.gait === "run" ? 4 : 1.8);
      this.visual.update(dt, this.moving);
    } else this.visual?.update(dt, this.moving, false, false, true, 0, false, false, this.gait === "run");
    this.moving = false;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.visual?.dispose(); this.visual = null;
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.rigidBody);
  }
}
