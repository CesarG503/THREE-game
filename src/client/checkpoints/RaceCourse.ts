import * as THREE from "three";
import type { RoadTrackObject } from "../roads/RoadTrackObject";

export type CourseMap = { path: string; width: number; height: number };
type Projection = { x: number; y: number; u: number; distance: number };

// One polyline per road revision. Search in 3D to distinguish bridges from
// underpasses, then project onto the same top-down path used by the HUD.
export class RaceCourse {
    readonly map: CourseMap;
    readonly transform: THREE.Matrix4;
    private samples: THREE.Vector3[] = [];
    private blocks: THREE.Box3[] = [];
    private origin = new THREE.Vector3();
    private scale: number;
    private static cache = new WeakMap<THREE.BufferGeometry, RaceCourse>();

    static for(road: RoadTrackObject) {
        road.updateWorldMatrix(true, false);
        let course = this.cache.get(road.geometry);
        if (!course || !course.transform.equals(road.matrixWorld)) {
            course = new RaceCourse(road);
            this.cache.set(road.geometry, course);
        }
        return course;
    }

    private constructor(road: RoadTrackObject) {
        this.transform = road.matrixWorld.clone();
        const geometry = road.geometry, pos = geometry.getAttribute("position");
        const last = geometry.userData.roadRings - 1;
        const count = Math.min(last, 2048);
        const bounds = new THREE.Box3();
        const gaps: {first:number; last:number}[] = geometry.userData.jumpGaps ?? [];
        const outline: {point:THREE.Vector3; move:boolean}[] = [];
        let move = true;
        for (let i = 0; i <= count; i++) {
            const index = Math.round(i * last / count) * 4;
            const point = new THREE.Vector3().fromBufferAttribute(pos, index)
                .lerp(new THREE.Vector3().fromBufferAttribute(pos, index + 1), 0.5).applyMatrix4(this.transform);
            bounds.expandByPoint(point);
            this.samples.push(point);
            // Keep the virtual centreline for airborne players, but interrupt
            // the minimap stroke wherever the physical deck is missing.
            if (gaps.some(g=>index/4>g.first && index/4<g.last)) move = true;
            else {
                outline.push({point,move});
                move = false;
            }
            if (i % 32 === 0 && i < count) this.blocks.push(new THREE.Box3().expandByPoint(point));
            if (i) this.blocks[Math.floor((i - 1) / 32)]!.expandByPoint(point);
        }
        this.origin.copy(bounds.min);
        const size = bounds.getSize(new THREE.Vector3());
        this.scale = 84 / Math.max(1, size.x, size.z);
        this.map = {
            width: size.x * this.scale + 16, height: size.z * this.scale + 16,
            path: outline.map(({point:{x,z},move}) => (move ? "M" : "L") +
                ((x - bounds.min.x) * this.scale + 8).toFixed(2) + " " +
                ((z - bounds.min.z) * this.scale + 8).toFixed(2)).join("")
        };
    }

    tangentAt(u: number) {
        const i = Math.min(this.samples.length - 2, Math.floor(u * (this.samples.length - 1)));
        return this.samples[i + 1]!.clone().sub(this.samples[i]!).normalize();
    }

    project(position: THREE.Vector3): Projection {
        const delta = new THREE.Vector3(), offset = new THREE.Vector3(), nearest = new THREE.Vector3();
        let best = Infinity, u = 0;
        const last = this.samples.length - 1;
        for (let b = 0; b < this.blocks.length; b++) {
            if (this.blocks[b]!.distanceToPoint(position) ** 2 > best) continue;
            for (let i = b * 32; i < Math.min(last, (b + 1) * 32); i++) {
                const a = this.samples[i]!;
                delta.subVectors(this.samples[i + 1]!, a);
                const t = THREE.MathUtils.clamp(offset.subVectors(position, a).dot(delta) / (delta.lengthSq() || 1), 0, 1);
                const d = offset.addScaledVector(delta, -t).lengthSq();
                if (d >= best) continue;
                best = d;
                u = (i + t) / last;
                nearest.copy(a).addScaledVector(delta, t);
            }
        }
        nearest.sub(this.origin).multiplyScalar(this.scale);
        return { u, x: nearest.x + 8, y: nearest.z + 8, distance: Math.sqrt(best) };
    }
}
