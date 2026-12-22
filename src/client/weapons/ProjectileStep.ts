import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Projectile } from "./Projectile";

// Never borrow the WASM world from a Rapier callback.
export class ProjectileStep implements RAPIER.PhysicsHooks {
  readonly shots = new Map<number, Projectile>();

  prepare(projectiles: Projectile[], dt: number, physicsDt: number) {
    this.shots.clear();
    for (const p of projectiles) {
      if (p.isDead) continue;
      if (!p.rigidBody?.isValid()) {
        p.destroy();
        continue;
      }
      this.shots.set(p.colliderHandle, p);
      p.prepareStep(dt, physicsDt);
    }
  }

  filterContactPair(a: number, b: number) {
    const first = this.shots.get(a), second = this.shots.get(b);
    if ((first && second) || first?.ownerColliderHandle === b || second?.ownerColliderHandle === a) return null;
    return RAPIER.SolverFlags.COMPUTE_IMPULSE;
  }

  filterIntersectionPair() { return true; }

  finish(pairs: { handle1: number; handle2: number }[]) {
    for (const p of this.shots.values()) {
      p.finishStep();
      if (p.contactHandle != null) pairs.push({ handle1: p.colliderHandle, handle2: p.contactHandle });
    }
  }
}

// Score only actual contacts with a target cylinder, even when a single step
// covers several metres. No per-projectile scan of the render scene.
export const targetBodies = new WeakMap<RAPIER.RigidBody, THREE.Object3D>();
export function scoreTarget(target: THREE.Object3D, point: THREE.Vector3, damage: number) {
  const props = target.userData.logicProperties || {};
  const radius = props.radius || target.userData.radius || 1;
  const local = target.worldToLocal(point.clone());
  const rings = Math.max(1, props.rings || 3);
  const ring = Math.max(0, rings - 1 - Math.floor(Math.hypot(local.x, local.z) * rings / radius));
  const multiplier = (props.ringMultipliers || [0.25, 0.5, 1])[ring] ?? 1;
  return {
    damage: Math.round((props.useProjectileDamage ? damage : (props.baseDamage ?? 10)) * multiplier),
    color: ring === rings - 1 ? "#FF2222" : multiplier >= 0.5 ? "#FFCC00" : "#FFFFFF",
  };
}
