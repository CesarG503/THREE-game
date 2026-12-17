import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { LoopSpan } from "./RoadLoops";

const guides = new WeakMap<RAPIER.Collider, { points: THREE.Vector3[]; width: number }[]>();

/** Use the same sampled strip as the wheel contacts, including the road's map transform. */
export function registerLoopAssist(collider: RAPIER.Collider, mesh: THREE.Mesh) {
    const spans: LoopSpan[] = mesh.geometry.userData.loopSpans;
    if (!spans?.length) return;
    const pos = mesh.geometry.getAttribute("position");
    const last = pos.count / 4 - 1, spacing = mesh.geometry.userData.roadLength / last;
    const segments = spans.filter(s => s.loop.assist !== false).map(({ start, end, loop }) => {
        const from = Math.max(0, Math.floor((start - loop.entry) / spacing));
        const to = Math.min(last, Math.ceil((end + loop.exit) / spacing));
        const points: THREE.Vector3[] = [];
        for (let i = from; i <= to; i++) {
            points.push(new THREE.Vector3().fromBufferAttribute(pos, 4 * i)
                .lerp(new THREE.Vector3().fromBufferAttribute(pos, 4 * i + 1), 0.5));
        }
        const width = new THREE.Vector3().fromBufferAttribute(pos, 4 * from).distanceTo(new THREE.Vector3().fromBufferAttribute(pos, 4 * from + 1));
        return { points, width };
    });
    guides.set(collider, segments);
}

/** A mild steering correction only while accelerating on the loop's own surface.
 * No teleportation or changes to airborne motion, collisions, jumping or braking. */
export function loopHeading(collider: RAPIER.Collider, position: THREE.Vector3, normal: THREE.Vector3, forward: THREE.Vector3) {
    const segments = guides.get(collider);
    if (!segments?.length) return;
    const rotation = new THREE.Quaternion().copy(collider.rotation());
    const local = position.clone().sub(collider.translation()).applyQuaternion(rotation.clone().invert());
    let best = Infinity, path: THREE.Vector3[] | undefined, index = 0;
    for (const { points, width } of segments) {
        for (let i = 0; i < points.length; i++) {
            const d = points[i]!.distanceToSquared(local);
            if (d < best && d < (width / 2) ** 2 + 3) { best = d; index = i; path = points; }
        }
    }
    if (!path || index === 0 || index === path.length - 1) return;
    const direction = path[index + 1]!.clone().sub(path[index - 1]!).normalize().applyQuaternion(rotation);
    const dot = direction.dot(forward);
    if (Math.abs(dot) < 0.55) return;
    const ahead = path[THREE.MathUtils.clamp(index + Math.sign(dot) * 6, 0, path.length - 1)]!;
    return ahead.clone().sub(local).applyQuaternion(rotation).projectOnPlane(normal).normalize();
}
