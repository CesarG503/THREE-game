import * as THREE from "three";
import type { ActorShotFrame, ActorVec3 } from "../../../server/shared/actorContract";

type Subject = { position: ActorVec3; yaw: number; scale: number };
type Pose = { position: ActorVec3; quaternion: { x: number; y: number; z: number; w: number }; fov: number };

export function captureFrame(pose: Pose, anchor: ActorShotFrame["anchor"], subject: Subject | null): ActorShotFrame | null {
 if (anchor !== "world" && (!subject || (anchor === "actor" && subject.scale <= 0))) return null;
 const position = new THREE.Vector3().copy(pose.position);
 const look = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().copy(pose.quaternion)).add(position);
 const local = (point: THREE.Vector3) => {
  if (anchor !== "world" && subject) point.sub(subject.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), -subject.yaw).divideScalar(anchor === "actor" ? subject.scale : 1);
  return { x: point.x, y: point.y, z: point.z };
 };
 return { anchor, pos: local(position), look: local(look), fov: pose.fov };
}

export function resolveFrame(frame: ActorShotFrame, subject: Subject | null): { position: THREE.Vector3; target: THREE.Vector3; fov: number } | null {
 if (frame.anchor !== "world" && (!subject || (frame.anchor === "actor" && subject.scale <= 0))) return null;
 const world = (point: ActorVec3) => {
  const result = new THREE.Vector3().copy(point);
  if (frame.anchor !== "world" && subject) result.multiplyScalar(frame.anchor === "actor" ? subject.scale : 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), subject.yaw).add(subject.position);
  return result;
 };
 return { position: world(frame.pos), target: world(frame.look), fov: frame.fov };
}
