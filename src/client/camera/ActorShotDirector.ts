import * as THREE from "three";
import type { ActorShot } from "../../../server/shared/actorContract";
import { resolveFrame } from "./shotFrame";
import { frameSubjects } from "./CameraFraming";
import { ScopeSettings } from "./scope/ScopeSettings";
import { createCameraRaycast } from "./CameraRaycast";

export interface ShotSubjects {
 actor(): { position: THREE.Vector3; yaw: number; height: number; scale: number; model: THREE.Object3D | null } | null;
 player(): { position: THREE.Vector3; yaw: number; height: number; model: THREE.Object3D | null } | null;
 object(uuid: string): THREE.Object3D | null;
}
type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number };
type Reason = "done" | "cancelled" | "lost";
const pose = (camera: THREE.PerspectiveCamera): Pose => ({ position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov });
const smooth = (n: number) => { n = THREE.MathUtils.clamp(n, 0, 1); return n * n * (3 - 2 * n); };

export class ActorShotDirector {
 private current: { shot: ActorShot; subjects: ShotSubjects; duration: number | null; blend: number; elapsed: number; exiting: boolean; exitElapsed: number; exitWeight: number; from: Pose | null; blind?: boolean; side?: number } | null = null;
 private visible: Pose | null = null;
 private hidden: { model: THREE.Object3D; visible: boolean } | null = null;
 private owner: THREE.Object3D | null = null;
 private playerFov: number | null = null;
 onEnd: ((reason: Reason) => void) | null = null;
 constructor(private game: any) {}
 get active(): boolean { return this.current !== null; }
 static eyes(actor: NonNullable<ReturnType<ShotSubjects["actor"]>>, eye: ActorShot["eye"]): THREE.Vector3 {
  return actor.position.clone().add(new THREE.Vector3(Math.sin(actor.yaw), 0, Math.cos(actor.yaw)).multiplyScalar((0.18 + eye.forward) * actor.scale)).add(new THREE.Vector3(0, 0.9 * actor.height + eye.up * actor.scale, 0));
 }
 play(shot: ActorShot, subjects: ShotSubjects, seconds: number | null): boolean {
  const camera: THREE.PerspectiveCamera | undefined = this.game?.sceneManager?.camera;
  if (shot.view === "frame" && (!shot.frame || (shot.frame.anchor === "object" && !subjects.object(shot.objectId)))) return false;
  if (!camera || !subjects.actor() || !subjects.player() || (shot.view === "object" && !subjects.object(shot.objectId))) return false;
  if (this.game?.character?.isDead || this.game?.logicCameraSystem?.isViewingLogicCamera || this.game?.deathManager?.isDeathCameraActive) return false;
  this.afterRender();
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const blend = shot.transition === "cut" || reduced ? 0 : Math.min(0.45, seconds === null ? 0.45 : Math.max(0, seconds) / 3);
  this.current = { shot, subjects, duration: seconds === null ? null : Math.max(0, seconds), blend, elapsed: 0, exiting: false, exitElapsed: 0, exitWeight: 1, from: this.current && this.visible ? this.visible : null };
  return true;
 }
 stop(): void {
  const c = this.current;
  if (!c || c.exiting) return;
  if (!c.blend) { this.finish("done"); return; }
  c.exiting = true; c.exitElapsed = 0; c.exitWeight = smooth(c.elapsed / c.blend);
 }
 cancel(): void { if (this.current) this.finish("cancelled"); }
 private finish(reason: Reason): void {
  if (!this.current) return;
  this.current = null; this.owner = null; this.afterRender();
  const camera: THREE.PerspectiveCamera | undefined = this.game?.sceneManager?.camera;
  if (camera && this.playerFov !== null && camera.fov !== this.playerFov) { camera.fov = this.playerFov; camera.updateProjectionMatrix(); }
  this.playerFov = null; this.visible = null;
  this.onEnd?.(reason);
 }
 beforeRender(): void {
  this.afterRender();
  if (this.current && this.owner) { this.hidden = { model: this.owner, visible: this.owner.visible }; this.owner.visible = false; }
 }
 afterRender(): void { if (this.hidden) { this.hidden.model.visible = this.hidden.visible; this.hidden = null; } }
 /** `clear` = how far from the target the ray starts, so the target itself never counts as a wall. */
 private wall(target: THREE.Vector3, position: THREE.Vector3, clear = 0.5): number {
  const ray = createCameraRaycast(this.game), delta = position.clone().sub(target), length = delta.length();
  if (!ray || length <= clear) return length;
  delta.normalize();
  const hit = ray(target.clone().addScaledVector(delta, clear), delta, length - clear);
  if (hit !== null && hit < length - clear) position.copy(target).addScaledVector(delta, clear + Math.max(0, hit - 0.25));
  return position.distanceTo(target);
 }
 /** Whether nothing solid stands between a point and an object. */
 private sees(from: THREE.Vector3, object: THREE.Object3D): boolean {
  const ray = createCameraRaycast(this.game), box = new THREE.Box3().setFromObject(object), delta = box.getCenter(new THREE.Vector3()).sub(from);
  if (!ray || delta.length() < 0.1) return true;
  const direction = delta.normalize(), entry = new THREE.Ray(from, direction).intersectBox(box, new THREE.Vector3());
  const reach = entry ? entry.distanceTo(from) - 0.08 : 0;
  return reach <= 0 || ray(from, direction, reach) === null;
 }
 update(dt: number): boolean {
  const c = this.current, camera: THREE.PerspectiveCamera | undefined = this.game?.sceneManager?.camera;
  if (!c || !camera) return false;
  this.afterRender();
  // The game eases the lens towards this value every frame, starting from ours: read where it is going, not where it is.
  this.playerFov = ScopeSettings.defaultFov;
  if (this.game?.character?.isDead || this.game?.logicCameraSystem?.isViewingLogicCamera || this.game?.deathManager?.isDeathCameraActive) { this.finish("cancelled"); return false; }
  const actor = c.subjects.actor(), player = c.subjects.player();
  const object = c.shot.objectId ? c.subjects.object(c.shot.objectId) : null;
  if (!actor || !player || (c.shot.view === "object" && !object)) { this.finish("lost"); return false; }
  const base = { ...pose(camera), fov: this.playerFov }, shot = c.shot;
  let target: THREE.Vector3, position: THREE.Vector3;
  this.owner = null;
  // Eyes behind a partition would show the partition: then the object is framed from a clear spot, for the whole shot.
  if (c.blind === undefined) c.blind = shot.view === "actor_pov" && !!object && !this.sees(ActorShotDirector.eyes(actor, shot.eye), object);
  const view = c.blind ? "object" : shot.view;
  let frameFov = 50;
  if (view === "frame") {
   const frame = shot.frame;
   const objectSubject = object ? { position: object.getWorldPosition(new THREE.Vector3()), yaw: new THREE.Euler().setFromQuaternion(object.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y, scale: 1 } : null;
   const resolved = frame && resolveFrame(frame, frame.anchor === "actor" ? actor : objectSubject);
   if (!resolved) { this.finish("lost"); return false; }
   position = resolved.position; target = resolved.target; frameFov = resolved.fov;
  } else if (view === "actor_pov" || view === "player_pov") {
   const subject = shot.view === "actor_pov" ? actor : { ...player, scale: 1 };
   position = ActorShotDirector.eyes(subject, shot.view === "actor_pov" ? shot.eye : { up: 0, forward: 0 });
   target = shot.view === "actor_pov" && object ? new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()) : (shot.view === "actor_pov" ? player.position.clone().add(new THREE.Vector3(0, player.height * 0.75, 0)) : actor.position.clone().add(new THREE.Vector3(0, actor.height * 0.75, 0)));
   this.owner = subject.model;
   // Eyes never leave the head: only what they would poke through pushes them back.
   this.wall(subject.position.clone().setY(position.y), position, 0);
  } else {
   const subject = view === "player" ? player : actor;
   const box = view === "object" && object ? new THREE.Box3().setFromObject(object) : new THREE.Box3(subject.position.clone().add(new THREE.Vector3(-0.3, 0, -0.3)), subject.position.clone().add(new THREE.Vector3(0.3, subject.height, 0.3)));
   const center = box.getCenter(new THREE.Vector3());
   const reference = view === "object" ? (c.blind ? actor.position : player.position) : view === "player" ? actor.position : player.position;
   let front = reference.clone().sub(center); front.y = 0;
   if (view !== "object" && (front.length() >= 6 || front.lengthSq() < 1e-6)) front.set(Math.sin(subject.yaw), 0, Math.cos(subject.yaw));
   if (front.lengthSq() < 1e-6) front.set(0, 0, 1);
   front.normalize();
   const clear = (from: THREE.Vector3, to: THREE.Vector3) => {
    if (view !== "object") return 0.5;
    const exit = new THREE.Ray(to, from.clone().sub(to).normalize()).intersectBox(box, new THREE.Vector3());
    return exit ? exit.distanceTo(from) + 0.05 : 0.5;
   };
   const make = (side: number) => frameSubjects([box], { shot: view === "object" ? "full" : "torso", fov: 50, aspect: camera.aspect, direction: front.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), side * Math.PI / 4).negate() })!;
   // The first side with room for the framing wins and is kept: changing sides mid-shot would be a cut nobody asked for.
   const attempt = (side: number) => { const framing = make(side), wanted = framing.position.distanceTo(framing.target); return { side, target: framing.target, position: framing.position, room: this.wall(framing.target, framing.position, clear(framing.target, framing.position)) / Math.max(0.01, wanted) }; };
   let best = attempt(c.side ?? 1);
   if (c.side === undefined || best.room < 0.35) for (const side of [-1, 0, 2, -2, 3, -3, 4]) { if (best.room >= 0.8) break; const other = attempt(side); if (other.room > best.room + 0.05) best = other; }
   c.side = best.side; position = best.position; target = best.target;
  }
  const rotation = new THREE.Matrix4().lookAt(position, target, camera.up);
  const desired: Pose = { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(rotation), fov: view === "frame" ? frameFov : view.endsWith("_pov") ? 60 : 50 };
  c.elapsed += Math.max(0, Number.isFinite(dt) ? dt : 0);
  let weight = c.blend ? smooth(c.elapsed / c.blend) : 1;
  if (c.exiting) { c.exitElapsed += Math.max(0, dt); weight = c.exitWeight * (1 - smooth(c.exitElapsed / c.blend)); }
  else if (c.duration !== null && c.blend) weight = Math.min(weight, smooth((c.duration - c.elapsed) / c.blend));
  if ((c.exiting && c.exitElapsed >= c.blend) || (c.duration !== null && c.elapsed >= c.duration)) { this.finish("done"); return false; }
  const start = c.from && !c.exiting && c.elapsed < c.blend ? c.from : base;
  camera.position.copy(start.position).lerp(desired.position, weight);
  camera.quaternion.copy(start.quaternion).slerp(desired.quaternion, weight);
  camera.fov = THREE.MathUtils.lerp(start.fov, desired.fov, weight); camera.updateProjectionMatrix();
  // Names and bubbles are placed with this camera before it is drawn.
  camera.updateMatrixWorld();
  this.visible = pose(camera);
  return true;
 }
 dispose(): void { this.cancel(); this.afterRender(); this.onEnd = null; }
}

