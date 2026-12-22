import * as THREE from "three";

export type MuzzleOffset = { x: number; y: number; z: number };

// Centers of the barrel openings in the original GLB coordinate systems.
// Keep these in model space so changing the hand, pose or scale moves them too.
const sockets: Record<string, MuzzleOffset> = {
  "Pistol.glb": { x: 493.64, y: 241.77, z: -0.78 },
  "P90.glb": { x: 0.34, y: -5.09, z: -625.33 },
  "Rifle.glb": { x: -0.05, y: 54.35, z: -474.93 },
  "Shotgun.glb": { x: 0.32, y: 38.26, z: -671.45 },
  "SniperRifle.glb": { x: 3.11, y: 21.15, z: -470.44 },
};

const asset = (path?: string | null) => path?.split(/[?#]/)[0].split("/").pop() ?? "";

export function muzzleForward(path?: string | null) {
  return asset(path) === "Pistol.glb" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, -1);
}

export function muzzleOffset(path?: string | null, custom?: MuzzleOffset) {
  if (custom && [custom.x, custom.y, custom.z].every(Number.isFinite)) {
    return { x: custom.x, y: custom.y, z: custom.z };
  }
  const preset = sockets[asset(path)];
  return preset ? { ...preset } : undefined;
}

export function worldMuzzle(model: THREE.Object3D, offset: MuzzleOffset, out = new THREE.Vector3()) {
  return model.localToWorld(out.set(offset.x, offset.y, offset.z));
}
