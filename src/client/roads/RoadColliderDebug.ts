import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { MIN_ROAD_FACES, roadCells } from "./RoadSpatial";

// Only fixed road trimeshes built by RoadMeshBuilder are immutable. Keep the
// regular Rapier overlay for characters, vehicles, sensors and small objects.
const roads = new WeakSet<RAPIER.Collider>();
export function registerRoadDebug(collider: RAPIER.Collider, triangleCount: number) {
    if (triangleCount >= MIN_ROAD_FACES) roads.add(collider);
}

function roadWireframe(collider: RAPIER.Collider) {
    const group = new THREE.Group();
    const material = new THREE.LineBasicMaterial({ color: new THREE.Color(0.8, 0.4, 0) });
    // Use the actual collider, including the degeneracy filter and Rapier's
    // vertex remapping. It may differ from the editor's uncommitted preview.
    const position = new THREE.BufferAttribute(collider.vertices(), 3);
    for (const { indices, box } of roadCells(position, collider.indices()).values()) {
        const edges = new Uint32Array(indices.length * 2);
        for (let i = 0; i < indices.length; i += 3) {
            const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
            const k = 2 * i;
            edges[k] = edges[k + 5] = a;
            edges[k + 1] = edges[k + 2] = b;
            edges[k + 3] = edges[k + 4] = c;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", position);
        geometry.setIndex(new THREE.BufferAttribute(edges, 1));
        geometry.boundingBox = box;
        geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const lines = new THREE.LineSegments(geometry, material);
        lines.raycast = () => {};
        lines.matrixAutoUpdate = false;
        group.add(lines);
    }
    return { group, dispose() {
        group.removeFromParent();
        for (const lines of group.children) (lines as THREE.LineSegments).geometry.dispose();
        material.dispose();
    } };
}

const overlays = new WeakMap<THREE.LineSegments, Map<RAPIER.Collider, ReturnType<typeof roadWireframe>>>();

export function roadDebugBuffers(world: RAPIER.World, root: THREE.LineSegments, enabled: boolean) {
    let cache = overlays.get(root);
    if (!enabled && !cache) return;
    if (!cache) overlays.set(root, cache = new Map());
    const active = new Set<RAPIER.Collider>();
    const buffers = enabled ? world.debugRender(undefined, collider => {
        if (!roads.has(collider)) return true;
        active.add(collider);
        return false;
    }) : undefined;
    for (const [collider, entry] of cache) {
        if (active.has(collider)) continue;
        entry.dispose();
        cache.delete(collider);
    }
    if (!enabled) overlays.delete(root);
    for (const collider of active) {
        let entry = cache.get(collider);
        if (!entry) {
            entry = roadWireframe(collider);
            root.add(entry.group);
            cache.set(collider, entry);
        }
        entry.group.position.copy(collider.translation());
        entry.group.quaternion.copy(collider.rotation());
    }
    return buffers;
}
