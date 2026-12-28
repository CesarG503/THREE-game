import type * as THREE from "three";

interface Index { frame: number; length: number; kinds: Map<string, THREE.Object3D[]> }
const indexes = new WeakMap<THREE.Object3D[], Index>();
const NONE: THREE.Object3D[] = [];

/**
 * The map objects of a type inside a list. Several systems ask in every frame, and in a map with thousands of pieces
 * each answer used to walk them all: the list is sorted once per `frame` (the id of the animation frame) and shared.
 * Without a frame, or when something was added or removed, it is sorted again. Callers must not change the result.
 */
export function byKind(list: THREE.Object3D[], kind: string, frame?: number | null): THREE.Object3D[] {
	let index = indexes.get(list);
	if (!index || frame == null || index.frame !== frame || index.length !== list.length) {
		index = { frame: frame ?? -1, length: list.length, kinds: new Map() };
		for (const object of list) {
			const type = object.userData?.mapObjectType;
			if (!type) continue;
			const same = index.kinds.get(type);
			if (same) same.push(object); else index.kinds.set(type, [object]);
		}
		indexes.set(list, index);
	}
	return index.kinds.get(kind) ?? NONE;
}
