/**
 * Camera plumbing shared by camera modules: wall-aware placement and track
 * keyframes on the camera / look target.
 */

import * as THREE from "three";
import type { ModuleContext } from "./ModuleRegistry";
import type { Keyframe } from "./DeathExperienceTypes";
import { applyTrackKeyframes } from "./ModuleHelpers";

export function cameraKeyframes(ctx: ModuleContext, keyframes: Keyframe[], offset: number): void {
  const { camera, cameraTarget } = ctx.scene;
  applyTrackKeyframes(ctx, { camera, target: cameraTarget }, keyframes, offset, () => {
    camera.updateProjectionMatrix();
    camera.lookAt(cameraTarget);
  }, ["camera", "target"]);
}

const CAMERA_WALL_MARGIN = 0.25;
const _desired = new THREE.Vector3();
const _probe = new THREE.Vector3();
/** Closer than this to the target, a wall-pressed camera rises instead of filling the screen with the body. */
const CAMERA_MIN_CLEAR = 1.6;
const CAMERA_LIFTS = [0, 1.2, 2.4];
/** Current rise per stage, eased so the camera never jumps when a wall comes and goes. */
const cameraLift = new WeakMap<object, number>();

/** Distance the camera can keep from the target towards `to` (the full distance when nothing is in the way). */
export function clearDistance(stage: ModuleContext["scene"], to: THREE.Vector3): number {
  const full = to.distanceTo(stage.cameraTarget);
  const free = stage.clipCamera ? stage.clipCamera(stage.cameraTarget, to) : full;
  return free < full ? Math.max(0.3, free - CAMERA_WALL_MARGIN) : full;
}

/**
 * Puts the camera at `x,y,z`, pulled in front of walls when the stage reports
 * collisions. When a wall would push it right against the character, it
 * cranes up over the obstacle (eased) so the shot stays readable.
 */
export function placeCamera(stage: ModuleContext["scene"], x: number, y: number, z: number): void {
  _desired.set(x, y, z);
  if (stage.clipCamera) {
    let wanted = 0;
    let best = -1;
    for (const lift of CAMERA_LIFTS) {
      _probe.set(x, y + lift, z);
      const clear = clearDistance(stage, _probe);
      if (clear > best + 0.3) {
        best = clear;
        wanted = lift;
      }
      if (clear >= CAMERA_MIN_CLEAR) break;
    }
    const lift = cameraLift.get(stage) ?? 0;
    const eased = lift + (wanted - lift) * 0.08;
    cameraLift.set(stage, eased);
    _desired.y += eased;
    const keep = clearDistance(stage, _desired);
    if (keep < _desired.distanceTo(stage.cameraTarget)) {
      _desired.sub(stage.cameraTarget).setLength(keep).add(stage.cameraTarget);
    }
  }
  stage.camera.position.copy(_desired);
}
