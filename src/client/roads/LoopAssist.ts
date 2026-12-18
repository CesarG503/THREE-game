import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { LoopSpan } from "./RoadLoops";

interface Strip {
    centers: THREE.Vector3[];
    across: THREE.Vector3[];
    up: THREE.Vector3[];
    half: number;
    step: number;
    modes: Uint8Array;
}
const guides = new WeakMap<RAPIER.Collider, Strip>();

/** Use the rendered strip in collider space. The map gizmo can move it after creation. */
export function registerLoopAssist(collider: RAPIER.Collider, mesh: THREE.Mesh) {
    const { loopSpans, bankSpans, roadLength, roadRings } = mesh.geometry.userData;
    const spans = ((loopSpans ?? []) as LoopSpan[]).map(({ start, end, loop }) =>
        ({ start: start - loop.entry, end: end + loop.exit, assist: loop.assist }));
    spans.push(...(bankSpans ?? []));
    const edgeAssist = mesh.geometry.userData.edgeAssist;
    if (!edgeAssist && !spans.some(s => s.assist !== false)) return;
    const pos = mesh.geometry.getAttribute("position");
    const last = (roadRings ?? pos.count / 4) - 1, step = roadLength / last;
    const centers: THREE.Vector3[] = [], across: THREE.Vector3[] = [], up: THREE.Vector3[] = [];
    // 0 manual, 1 edge protection only, 2 assisted steering and climbing.
    const modes = new Uint8Array(last + 1).fill(edgeAssist ? 1 : 0);
    for (const span of spans) {
        modes.fill(span.assist === false ? 0 : 2, Math.max(0, Math.floor(span.start / step)), Math.ceil(span.end / step) + 1);
    }
    for (let i = 0; i <= last; i++) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, 4 * i);
        const b = new THREE.Vector3().fromBufferAttribute(pos, 4 * i + 1);
        across.push(b.clone().sub(a).normalize());
        const underside = new THREE.Vector3().fromBufferAttribute(pos, 4 * i + 2);
        up.push(a.clone().sub(underside).normalize());
        centers.push(a.lerp(b, 0.5));
    }
    const half = new THREE.Vector3().fromBufferAttribute(pos, 0).distanceTo(centers[0]!);
    guides.set(collider, { centers, across, up, half, step, modes });
}

/** Follow the rider's current lane, including its twist. Only attenuate steering
 * toward the outer edge. An inward steering command always remains available. */
export function loopHeading(collider: RAPIER.Collider, position: THREE.Vector3, normal: THREE.Vector3,
    forward: THREE.Vector3, speed: number, steering: number, bikeWidth: number) {
    const path = guides.get(collider);
    if (!path) return;
    const { centers, across, up, half, step, modes } = path;
    const rotation = new THREE.Quaternion().copy(collider.rotation());
    const local = position.clone().sub(collider.translation()).applyQuaternion(rotation.clone().invert());
    let best = half * half + 3, index = -1;
    for (let i = 0; i < centers.length; i++) {
        const d = centers[i]!.distanceToSquared(local);
        if (d < best) { best = d; index = i; }
    }
    if (index < 0 || !modes[index]) return;
    const assisted = modes[index] === 2;
    index = THREE.MathUtils.clamp(index, 1, centers.length - 2);
    const dir = centers[index + 1]!.clone().sub(centers[index - 1]!).normalize().applyQuaternion(rotation);
    const dot = dir.dot(forward);
    if (Math.abs(dot) < 0.1) return;
    const sign = Math.sign(dot);
    const lateral = local.sub(centers[index]!).dot(across[index]!);
    const right = across[index]!.clone().applyQuaternion(rotation);
    const limit = Math.max(0, half - bikeWidth / 2 - 0.35);
    const margin = Math.min(limit * 0.5, Math.max(0.9, speed * 0.085));
    const distance = limit - Math.abs(lateral);
    const input = -sign * THREE.MathUtils.clamp(steering, -1, 1);
    if (!assisted) {
        const outward = Math.sign(lateral) * forward.dot(right);
        // Leave normal steering alone until the bike approaches a shoulder.
        if (distance > margin + Math.max(0, outward) * speed * 0.12 || outward < -0.1) return;
    }
    const attenuation = input * lateral > 0 ? THREE.MathUtils.smoothstep(distance, 0, margin) : 1;
    const correction = Math.sign(lateral) * THREE.MathUtils.clamp(-distance / Math.max(1, speed * 0.1), 0, 0.55);
    const shift = input * attenuation * Math.min(0.4, 6 / speed) - correction;
    // Aim along the offset curve, never at a point on the centerline.
    const look = THREE.MathUtils.clamp(index + sign * Math.max(1, Math.round(speed * 0.09 / step)), 0, centers.length - 1);
    // The chassis rides above the deck. On a roll its path also follows
    // the rotating surface normal, otherwise every turn drifts one lane.
    const height = local.dot(up[index]!);
    const heading = centers[look]!.clone().sub(centers[index]!)
        .addScaledVector(up[look]!, height).addScaledVector(up[index]!, -height)
        .addScaledVector(across[look]!, lateral).addScaledVector(across[index]!, -lateral)
        .applyQuaternion(rotation).normalize();
    return { heading: heading.addScaledVector(right, shift).projectOnPlane(normal).normalize(), assisted };
}
