import * as THREE from "three";

/**
 * Blend factor that eases toward a target at `rate` per second, whatever the frame time. `rate * dt` overshoots
 * once a frame is longer than 2/rate (0.2 s at rate 10) and the pose then grows without bound every frame.
 */
export function easeFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * Math.max(0, dt));
}

export interface LimbParts {
  headGroup: THREE.Group;
  body: THREE.Mesh;
  upperBodyGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightLegGroup: THREE.Group;
  leftLegGroup: THREE.Group;
  pivotGroup: THREE.Group;
  backItemMesh: THREE.Object3D | null;
  heldItemMesh: THREE.Object3D | null;
}

export interface AnimationState {
  dt: number;
  isMoving: boolean;
  isCrouching: boolean;
  isAttacking: boolean;
  isGrounded: boolean;
  verticalVelocity: number;
  isSuperman: boolean;
  noPitchTilt: boolean;
  attackWeight: number;
  airTime: number;
  targetHeadPitch: number;
  targetHeadYaw: number;
  isHoldingWeapon: boolean;
  currentWeaponHand: "left" | "right";
  heldItem: any;
  isFirstPerson: boolean;
  jumpAnimationType: string;
  fallAnimationType: string;
  isRunning?: boolean;
}

// Share a frame-rate-independent grip across animation styles. The body already
// follows the local camera, so only the small pose offsets need damping.
export function poseWeaponArms(parts: LimbParts, state: AnimationState, pitch: number, yaw: number, roll: number,
  bob: number, freePitch: number, freeRoll: number) {
  const left = state.currentWeaponHand === "left";
  const grip = (left ? parts.leftArmGroup : parts.rightArmGroup).rotation;
  const free = (left ? parts.rightArmGroup : parts.leftArmGroup).rotation;
  const neck = state.targetHeadYaw || 0;
  const dt = Math.max(0, state.dt);
  const follow = 1 - Math.exp(-(state.isFirstPerson ? 38 : 14) * dt);
  const turn = 1 - Math.exp(-31 * dt);
  const release = 1 - Math.exp(-14 * dt);
  parts.upperBodyGroup.rotation.y += (neck - parts.upperBodyGroup.rotation.y) * turn;
  grip.x += (pitch + bob * (state.isFirstPerson ? 0.12 : 1) - grip.x) * follow;
  grip.y += (yaw + neck * 0.3 - grip.y) * turn;
  grip.z += (roll - neck * 0.4 - grip.z) * follow;
  free.x += (freePitch - free.x) * release;
  free.y *= 1 - release;
  free.z += (freeRoll - free.z) * release;
}

export interface AnimationInfo {
  name: string;
  description: string;
}

export interface IAnimationSystem {
  id: string;
  name: string;
  getAnimations(): AnimationInfo[];
  update(parts: LimbParts, state: AnimationState, model: any): void;
}

export class AnimationRegistry {
  private static systems = new Map<string, IAnimationSystem>();

  static register(system: IAnimationSystem) {
    this.systems.set(system.id, system);
    console.log(`Registered Animation System: [${system.id}] ${system.name}`);
  }

  static get(id: string): IAnimationSystem | undefined {
    return this.systems.get(id);
  }

  static list(): IAnimationSystem[] {
    return Array.from(this.systems.values());
  }
}
