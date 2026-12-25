import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { worldMuzzle, type MuzzleOffset } from "./Muzzle";
import type { ItemContext } from "../types";

export const flightLife = 5;
export function recoilKick(recoil: number) {
  const pitch = recoil * 0.005;
  return { pitch, yawLimit: Math.abs(pitch) * 0.4 };
}
export const shotSpeed = (value: number) => Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 2000) : 50;
export const dropScale = (value: number) => Number.isFinite(value) ? THREE.MathUtils.clamp(value, -100, 100) : 1;
export const flightSpeed = (type: string, speed: number) => shotSpeed(speed) * (type === "bullet" ? 3 : 1);
export const radiusFor = (type: string) => type === "bullet" ? 0.05 : 0.1;
export const projectileColliders = new WeakSet<RAPIER.Collider>();
const solid = (c: RAPIER.Collider) => !projectileColliders.has(c);
const identity = new THREE.Quaternion();
const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export function sweepShot(world: RAPIER.World, start: THREE.Vector3, delta: THREE.Vector3, shape: RAPIER.Ball, owner?: RAPIER.Collider) {
  if (delta.lengthSq() <= 1e-12) return null;
  return world.castShape(start, identity, delta, shape, 0, 1, true, flags, undefined, owner, undefined, solid);
}

export function displacement(out: THREE.Vector3, velocity: THREE.Vector3, gravity: THREE.Vector3, t: number) {
  return out.copy(velocity).multiplyScalar(t).addScaledVector(gravity, 0.5 * t * t);
}

// Solve |offset - gravity*t²/2|² = speed²*t² for the earliest valid intersection.
// Unreachable targets retain natural drop instead of snapping to a high arc.
export function launchDirection(offset: THREE.Vector3, gravity: THREE.Vector3, speed: number, compensate: boolean) {
  const b = speed * speed + offset.dot(gravity);
  const d2 = offset.lengthSq();
  const discriminant = b * b - gravity.lengthSq() * d2;
  if (compensate && b > 0 && discriminant >= 0) {
    const timeSquared = 2 * d2 / (b + Math.sqrt(discriminant));
    if (timeSquared <= flightLife ** 2) offset.addScaledVector(gravity, -0.5 * timeSquared);
  }
  return offset.normalize();
}

type Weapon = {
  muzzleOffset?: MuzzleOffset;
  model: THREE.Object3D | null; equipGroup: THREE.Group; equippedHand: string; projectileType: string;
  shotSpeed: number; bulletDrop: number; compensateDrop: boolean;
};

export function aimShot(context: ItemContext, weapon: Weapon) {
  const { camera, character, origin } = context;
  const world = context.world as RAPIER.World;
  const eye = camera ? camera.getWorldPosition(new THREE.Vector3()) : origin.clone();
  const forward = camera ? new THREE.Vector3(0, 0, 0.5).unproject(camera).sub(eye).normalize() : context.direction.clone().normalize();
  const speed = flightSpeed(weapon.projectileType, weapon.shotSpeed);
  const gravity = new THREE.Vector3().copy(world.gravity).multiplyScalar(dropScale(weapon.bulletDrop));
  const shape = new RAPIER.Ball(radiusFor(weapon.projectileType));
  const owner = character?.collider;
  const muzzle = new THREE.Vector3();
  if (weapon.model && weapon.equipGroup?.parent) {
    if (weapon.muzzleOffset) worldMuzzle(weapon.model, weapon.muzzleOffset, muzzle);
    else weapon.model.getWorldPosition(muzzle).addScaledVector(forward, 0.8);
  } else {
    const right = new THREE.Vector3(weapon.equippedHand === "left" ? -0.3 : 0.3, -0.15, 0);
    if (camera) right.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    muzzle.copy(origin).add(right).add(forward);
  }

  // Keep the muzzle on the player's side of nearby cover, including in third person.
  const reach = muzzle.clone().sub(origin);
  if (reach.lengthSq() > 1e-8) {
    const cover = world.castShape(origin, identity, reach, shape, 0.002, 1, true, flags, undefined, owner, undefined, solid);
    if (cover) muzzle.copy(origin).addScaledVector(reach, Math.max(0, cover.time_of_impact - 0.005));
  }
  const range = Math.max(100, speed * flightLife);
  const hit = world.castRay(new RAPIER.Ray(eye, forward), range, true, flags, undefined, owner, undefined, solid);
  const offset = eye.addScaledVector(forward, hit?.timeOfImpact ?? range).sub(muzzle);
  // A third-person camera can see a wall *behind* the gun.
  const direction = offset.dot(forward) > 0.001
    ? launchDirection(offset, gravity, speed, !!hit && weapon.compensateDrop)
    : forward;
  return { muzzle, direction, speed, gravity, shape, owner, world };
}

// Sphere sweeps follow the same arc and radius as the shot. Stop at first contact:
// subsequent rebounds depend on the solver, friction and the other body's velocity.
export function predictShot(shot: ReturnType<typeof aimShot>, segment: (a: THREE.Vector3, b: THREE.Vector3, hit: boolean) => void) {
  const { muzzle, direction, speed, gravity, shape, owner, world } = shot;
  const velocity = direction.clone().multiplyScalar(speed);
  const start = muzzle.clone(), delta = new THREE.Vector3(), end = new THREE.Vector3();
  const duration = Math.min(flightLife, 250 / Math.max(1, speed));
  const steps = Math.min(64, Math.max(1, Math.ceil(duration * Math.sqrt(gravity.length() / (4 * shape.radius)))));
  const dt = duration / steps;
  for (let i = 0; i < steps; i++) {
    displacement(delta, velocity, gravity, dt);
    const hit = sweepShot(world, start, delta, shape, owner);
    end.copy(start).addScaledVector(delta, hit ? hit.time_of_impact : 1);
    segment(start, end, !!hit);
    if (hit) break;
    start.copy(end);
    velocity.addScaledVector(gravity, dt);
  }
}
