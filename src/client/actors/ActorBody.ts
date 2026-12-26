import * as THREE from "three";
import { ACTOR_GROUPS } from "../utils/Doors";
import RAPIER from "@dimforge/rapier3d-compat";
import { ActorVisual } from "./ActorVisual";
import type { EmoteClip } from "../character/emotes/emote.types";
import type { ActorAppearance, ActorGait } from "../../../server/shared/actorContract";

const TURN_SPEED = 7;
/** Actors are characters: they collide with the map, not with players or each other, so nobody gets shoved or trapped. */
const GROUPS = ACTOR_GROUPS;
/** Highest step an actor of scale 1 climbs, and how far down it stays glued to the floor. */
export const ACTOR_STEP = 0.5;
const MAX_SLOPE_Y = Math.cos((46 * Math.PI) / 180);
const CLIMB_SPEED = 4;

/** One character on screen and in the physics world. It moves, turns and poses; it never decides. */
export class ActorBody {
  readonly position = new THREE.Vector3();
  yaw = 0;
  private scale = 1;
  private moving = false;
  /** False until solid ground was found under the feet: a map may still be building its floor. */
  grounded = false;
  private visual: ActorVisual | null;
  readonly rigidBody: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private disposed = false;
  private resolved = false;
  private fallSpeed = 1;
  private scratch = new THREE.Vector3();

  /** Without a scene it is only a body, for checking routes. */
  constructor(scene: THREE.Scene | null, private world: RAPIER.World) {
    this.visual = scene && new ActorVisual(scene);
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
  get capabilities() { return this.visual?.capabilities ?? { emotes: false, idle: false, move: false }; }
  get loading() { return !!this.visual?.loading; }
  get emotePlayer() { return this.visual?.emotePlayer; }
  get emoteActive() { return !!this.emotePlayer?.active; }
  set onLoadError(callback: () => void) { if (this.visual) this.visual.onLoadError = callback; }
  setAppearance(appearance: ActorAppearance) { this.visual?.setAppearance(appearance); this.syncVisual(); }
  setScale(scale: number) {
    if (scale === this.scale || !Number.isFinite(scale) || scale <= 0) return;
    this.scale = scale;
    this.world.removeCollider(this.collider, true);
    this.collider = this.makeCollider();
    this.visual?.setScale(scale);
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
  get model(): THREE.Object3D | null { return this.visual?.model ?? null; }
  get ready() { return !!this.visual?.ready; }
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
    if (this.moving) {
      const yaw = Math.atan2(target.x - fromX, target.z - fromZ);
      const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
      this.yaw = Math.abs(d) <= 10 * dt ? yaw : this.yaw + Math.sign(d) * 10 * dt;
    }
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
  /** Shows a position decided by someone else: glides to it, and jumps only when it is far. */
  follow(target: { x: number; y: number; z: number; yaw: number }, dt: number) {
    const dx = target.x - this.position.x, dz = target.z - this.position.z, distance = Math.hypot(dx, dz);
    const blend = distance > 4 || Math.abs(target.y - this.position.y) > 4 ? 1 : 1 - Math.exp(-10 * dt);
    this.position.set(this.position.x + dx * blend, this.position.y + (target.y - this.position.y) * blend, this.position.z + dz * blend);
    this.yaw += Math.atan2(Math.sin(target.yaw - this.yaw), Math.cos(target.yaw - this.yaw)) * blend;
    this.moving = distance > 0.06;
    this.rigidBody.setNextKinematicTranslation(this.position);
    this.grounded = true; this.resolved = true;
  }
  /** Held at a spot of its own, off the floor, while it sits. */
  hold(at: THREE.Vector3) {
    this.position.copy(at);
    this.rigidBody.setNextKinematicTranslation(at);
    this.fallSpeed = 1; this.grounded = true; this.resolved = true; this.moving = false;
  }
  /** Turns at a steady rate; true once it faces `yaw`. */
  turnTowards(yaw: number, dt: number): boolean {
    const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    const step = TURN_SPEED * dt;
    if (Math.abs(d) <= Math.max(step, 0.02)) { this.yaw = yaw; return true; }
    this.yaw += Math.sign(d) * step;
    return false;
  }
  playEmote(clip: EmoteClip, loop: boolean) { this.emotePlayer?.play({ ...clip, loop }); }
  stopEmote() { this.emotePlayer?.stop(); }
  setVisible(visible: boolean) { this.visual?.setVisible(visible); this.syncVisual(); }
  setGait(gait: ActorGait, speed: number) { this.visual?.setGait(gait, speed); }
  private syncVisual() { this.visual?.place(this.position, this.yaw); }
  /** `physics` false = standing still at home (editing) or waiting for the floor to exist. */
  update(dt: number, physics = true) {
    if (physics && !this.resolved) this.resolve(this.scratch.set(0, 0, 0), dt);
    this.resolved = false;
    this.syncVisual();
    this.visual?.animate(dt, this.moving);
    this.moving = false;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.visual?.dispose();
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.rigidBody);
  }
}
