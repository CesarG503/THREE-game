import type * as THREE from "three";

/** Models are loaded once and shared by every copy: their shapes stay. */
const SHARED = new Set(["viper_actor", "vehicle", "motorbike", "bike"]);

/** The renderer keeps the buffers of a removed piece until told otherwise. If something still draws one, it is uploaded again. */
export function releaseGeometry(object: THREE.Object3D): void {
	if (SHARED.has(object.userData?.mapObjectType)) return;
	object.traverse((child) => { (child as THREE.Mesh).geometry?.dispose?.(); });
}
