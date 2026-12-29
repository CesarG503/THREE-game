/**
 * DeathStage.ts — What a death-experience module is allowed to touch.
 *
 * Modules used to receive the whole DeathLabScene, so they only worked in
 * /dev/death-lab. They now receive this interface instead. The lab scene
 * implements it today; the in-game player (M3) will implement it over the
 * real SceneManager and character, with `anchor` set to the death point.
 *
 * Rules for module authors:
 *  - Positions are relative to `anchor` (use `stageVec`), never world origin.
 *  - Everything in `fx`, `killerRig`, `lights` and `setParticles` is optional:
 *    skip the effect when it is missing instead of throwing.
 *  - Objects a module creates go through `spawnTemp`, which returns the
 *    function that removes them (or `spawnOwned` in ModuleHelpers, which also
 *    frees their GPU memory).
 *  - `onFrame` and `overlay` are optional too: a module that needs them does
 *    nothing on a stage without them.
 */

import * as THREE from "three";
import type { Timeline } from "animejs";
import type { CameraAnimationParams } from "../AnimeThreeAdapter";
import type { DeathOverlayPass } from "./DeathOverlayPass";

/** The parts of a character body that modules animate. */
export interface CharacterRig {
  root: THREE.Object3D;
  /** Body pivot; `setPose(0)` must restore it to the standing pose. */
  pelvis: THREE.Object3D;
  materials: {
    armor?: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    visor?: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  };
  /** Collapse progress: 0 = standing, 1 = on the ground. */
  setPose(progress: number): void;
  /** Local axis the character's face looks along. Game skins face +z (the default); the lab mannequin faces -z. */
  readonly faceAxis?: "+z" | "-z";
}

/** Optional set pieces. A stage without one simply skips that effect. */
export interface DeathStageFx {
  shockwave?: THREE.Mesh;
  droppedWeapon?: THREE.Object3D;
  glitchGhostR?: THREE.Object3D;
  glitchGhostC?: THREE.Object3D;
}

export interface DeathStageLights {
  ambient?: THREE.AmbientLight;
  directional?: THREE.DirectionalLight;
  accent?: THREE.PointLight;
}

export type DeathStageParticles = "embers" | "confetti" | "sparks" | "warp" | "matrix" | "none";

export interface DeathStage {
  /** Scene graph root where temporary objects are added. */
  readonly root: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Point the camera looks at; modules mutate it and call `camera.lookAt`. */
  readonly cameraTarget: THREE.Vector3;
  /** World position of the death. Module positions are offsets from here. */
  readonly anchor: THREE.Vector3;
  readonly victimRig: CharacterRig;
  readonly killerRig?: THREE.Object3D;
  readonly fx: DeathStageFx;
  readonly lights?: DeathStageLights;
  setParticles?(type: DeathStageParticles): void;
  /** Adds an object to the stage; the returned function removes it. */
  spawnTemp(obj: THREE.Object3D): () => void;
  /**
   * Optional camera collision: how far from `from` toward `to` the camera can
   * go before hitting world geometry (≤ the full distance). Stages without
   * collision (the death lab) leave it out.
   */
  clipCamera?(from: THREE.Vector3, to: THREE.Vector3): number;
  /**
   * Optional per-frame tick in real seconds, independent of the experience's
   * slow motion or freeze (particles, spinning emblems). Returns unsubscribe.
   */
  onFrame?(fn: (dtSeconds: number) => void): () => void;
  /**
   * Optional 3D layer drawn over the world but under the DOM HUD (trophies,
   * skulls, medals). Its camera never moves: place objects in screen terms
   * with `overlay.screenPoint`.
   */
  readonly overlay?: DeathOverlayPass;
  /**
   * Optional live feet position of whoever killed the player, or null when
   * unknown (kill not verified yet, killer gone, environment death). Read it
   * every frame: the killer keeps moving. Never mutate the returned vector.
   */
  killerPosition?(): THREE.Vector3 | null;
}

/** Audio cues the built-in modules can trigger. All optional on other stages. */
export interface DeathStageAudio {
  playTactical?(): void;
  playBattleRoyale?(): void;
  playCyberpunk?(): void;
}

/** Camera helper used by modules (implemented by AnimeThreeAdapter). */
export interface DeathStageAdapter {
  animateCamera(
    camera: THREE.PerspectiveCamera,
    targetLookAt: THREE.Vector3,
    params: CameraAnimationParams,
    timeline?: Timeline,
    positionOffset?: number | string,
  ): void;
}

/** Reads a `[x, y, z]` param, falling back to `fallback` for bad input. */
export function vec3Param(value: unknown, fallback: readonly [number, number, number]): [number, number, number] {
  if (Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === "number" && Number.isFinite(n))) {
    return [value[0], value[1], value[2]];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

/** Converts an anchor-relative offset into a world-space `{x,y,z}`. */
export function stageVec(stage: DeathStage, offset: readonly [number, number, number]): { x: number; y: number; z: number } {
  return { x: stage.anchor.x + offset[0], y: stage.anchor.y + offset[1], z: stage.anchor.z + offset[2] };
}
