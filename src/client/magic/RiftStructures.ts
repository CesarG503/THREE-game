import * as T from 'three';
import type { Pair } from 'polygon-clipping';
import type { RiftCast } from '../../../server/shared/rift';
import { footprint } from './RiftBasin';

const supportedTypes = new Set([
  'wall',
  'pillar',
  'ramp',
  'stairs',
  'sphere',
  'cylinder',
  'cone',
  'circle',
  'tube',
  'spiked_floor',
]);
export type Break = { object: T.Object3D; bounds: T.Box3; owner: RiftCast; collapse: boolean };
type Part = {
  object: T.Object3D;
  bounds: T.Box3;
  base?: number;
  axes: Pair[];
  hull: Pair[];
  fixed: boolean;
  owner?: RiftCast;
};

// Projection of the three oriented box axes onto the ground. Ignore editor borders and gizmos.
function part(object: T.Object3D): Part | undefined {
  const mesh = object as T.Mesh;
  object.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  if (geo && !geo.boundingBox) geo.computeBoundingBox();
  const local = geo?.boundingBox as T.Box3 | undefined;
  const bounds = local ? local.clone().applyMatrix4(object.matrixWorld) : new T.Box3().setFromObject(object);
  if (bounds.isEmpty()) return;
  const hull: Pair[] = [],
    axes: Pair[] = [];
  if (local) {
    const p = new T.Vector3();
    for (const x of [local.min.x, local.max.x])
      for (const y of [local.min.y, local.max.y])
        for (const z of [local.min.z, local.max.z]) {
          p.set(x, y, z).applyMatrix4(object.matrixWorld);
          hull.push([p.x, p.z]);
        }
    const m = object.matrixWorld.elements;
    for (const i of [0, 4, 8]) {
      const x = m[i],
        z = m[i + 2],
        l = Math.hypot(x, z);
      if (l > 1e-6) axes.push([-z / l, x / l]);
    }
  } else {
    for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) hull.push([x, z]);
    axes.push([1, 0], [0, 1]);
  }
  return { object, bounds, axes, hull, fixed: !!object.userData.logicProperties?.indestructible };
}

function overlaps(a: Pair[], b: Pair[], axes: Pair[]) {
  for (const [x, z] of axes) {
    let lo = Infinity,
      hi = -Infinity,
      min = Infinity,
      max = -Infinity;
    for (const p of a) {
      const v = p[0] * x + p[1] * z;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (const p of b) {
      const v = p[0] * x + p[1] * z;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    if (hi <= min + 0.001 || max <= lo + 0.001) return false;
  }
  return true;
}
export function structuralBreaks(scene: T.Scene, cuts: RiftCast[], base: (x: number, z: number) => number) {
  const result: Break[] = [];
  const shapes = cuts
    .filter((c) => c.breakProps)
    .map((owner) => {
      const hull = footprint(owner)[0];
      const axes: Pair[] = hull
        .map(([x, z], i) => {
          const end = hull[(i + 1) % hull.length],
            dx = end[0] - x,
            dz = end[1] - z;
          const length = Math.hypot(dx, dz) || 1;
          return [-dz / length, dx / length];
        })
        .filter(([x, z]) => x !== 0 || z !== 0) as Pair[];
      const xs = hull.map((v) => v[0]),
        zs = hull.map((v) => v[1]);
      return {
        owner,
        hull,
        axes,
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        z0: Math.min(...zs),
        z1: Math.max(...zs),
      };
    });
  if (!shapes.length) return result;
  const parts: Part[] = [];
  for (const o of scene.children) {
    const data = o.userData;
    if (!data.isEditableMapObject || !supportedTypes.has(data.mapObjectType)) continue;
    const p = part(o);
    if (!p) continue;
    parts.push(p);
    // Fracture foundations. Higher storeys depend on their remaining supports.
    if (p.fixed) continue;
    const { min, max } = p.bounds;
    for (const s of shapes) {
      if (max.x <= s.x0 || min.x >= s.x1 || max.z <= s.z0 || min.z >= s.z1) continue;
      if (!overlaps(p.hull, s.hull, s.axes) || !overlaps(p.hull, s.hull, p.axes)) continue;
      p.base = base(o.position.x, o.position.z);
      if (min.y > p.base + 2.2 || max.y < p.base - 15) break;
      p.owner = s.owner;
      result.push({ object: o, bounds: p.bounds, owner: s.owner, collapse: false });
      break;
    }
  }
  if (!result.length) return result;
  // Bottom-up pass on the authored supports. A floating prop with no original contacts
  // must stay floating. A beam resting on two columns falls only after losing both.
  parts.sort((a, b) => a.bounds.min.y - b.bounds.min.y);
  const tops = new Map<number, Part[]>();
  const lostTops = new Set<number>();
  // Authored walls can be embedded slightly in the floor below them. Allow a
  // deeper overlap than an air gap and never count flush side-by-side panels.
  const bucket = (height: number) => Math.floor(height * 2);
  const gap = 0.1,
    maxInset = 0.25;
  for (const p of parts) {
    const { min, max } = p.bounds;
    const lo = bucket(min.y - gap),
      hi = bucket(min.y + maxInset);
    if (!p.owner && !p.fixed && (lostTops.has(lo) || lostTops.has(hi))) {
      let lost: RiftCast | undefined,
        stable = false;
      for (let i = lo; !stable && i <= hi; i++) {
        for (const q of tops.get(i) ?? []) {
          const b = q.bounds;
          if (
            b.min.y >= min.y - 0.01 ||
            b.max.y < min.y - gap ||
            b.max.y > min.y + Math.min(maxInset, (b.max.y - b.min.y) * 0.35, (max.y - min.y) * 0.35) ||
            b.max.x <= min.x ||
            b.min.x >= max.x ||
            b.max.z <= min.z ||
            b.min.z >= max.z
          )
            continue;
          if (!overlaps(p.hull, q.hull, p.axes) || !overlaps(p.hull, q.hull, q.axes)) continue;
          if (!q.owner) {
            stable = true;
            break;
          }
          if (!lost || q.owner.time > lost.time) lost = q.owner;
        }
      }
      if (lost && !stable && min.y > (p.base ?? base(p.object.position.x, p.object.position.z)) + 0.12) {
        p.owner = lost;
        result.push({ object: p.object, bounds: p.bounds, owner: lost, collapse: true });
      }
    }
    const key = bucket(max.y);
    if (p.owner) lostTops.add(key);
    if (!tops.has(key)) tops.set(key, []);
    tops.get(key)!.push(p);
  }
  return result;
}

// Local-only debris. One instance buffer per cast, no extra dynamic collision bodies.
export class RiftDebris {
  readonly mesh: T.InstancedMesh;
  private chunks: { start: T.Vector3; velocity: T.Vector3; scale: T.Vector3; delay: number; spin: number }[] = [];
  private dummy = new T.Object3D();
  constructor(scene: T.Scene, cut: RiftCast, parts: Break[]) {
    const limit = Math.min(parts.length * 8, 240);
    this.mesh = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ roughness: 0.91, flatShading: true }),
      limit,
    );
    this.mesh.name = 'RIFT · derrumbe';
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.userData.ignorePlacementRaycast = true;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const brown = new T.Color(0x917e71);
    // Sort by location so the visual budget also works for maps loaded in another order.
    parts.sort(
      (a, b) =>
        a.bounds.min.x - b.bounds.min.x || a.bounds.min.z - b.bounds.min.z || a.bounds.min.y - b.bounds.min.y,
    );
    for (let i = 0; i < limit; i++) {
      const { bounds, object, collapse } = parts[i % parts.length];
      const size = bounds.getSize(new T.Vector3());
      const id = i * 31.78,
        sign = i % 2 ? 1 : -1;
      const start = bounds
        .getCenter(new T.Vector3())
        .add(
          new T.Vector3(
            0.24 * Math.sin(id) * size.x,
            0.26 * Math.sin(id * 2) * size.y,
            0.23 * Math.cos(id) * size.z,
          ),
        );
      const d = (start.x - cut.x) * cut.dx + (start.z - cut.z) * cut.dz;
      const kick = collapse ? 0.9 : 4 + Math.cos(id) * 3;
      const velocity = new T.Vector3(
        -cut.dz * sign * kick,
        collapse ? -0.4 : 6 + Math.sin(id) * 5,
        cut.dx * sign * kick,
      ).addScaledVector(new T.Vector3(cut.dx, 0, cut.dz), 1 + Math.sin(id));
      this.chunks.push({
        start,
        velocity,
        scale: size.multiplyScalar(0.41).clampScalar(0.12, 1.65),
        delay: T.MathUtils.clamp(d / cut.length, 0, 1) * 0.35 + (collapse ? 0.2 : 0),
        spin: sign * (1.1 + Math.cos(id) * 0.83),
      });
      const mat = (object as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material;
      this.mesh.setColorAt(i, (mat?.color ?? brown).clone().multiplyScalar(0.76 + 0.21 * Math.sin(id)));
    }
    scene.add(this.mesh);
    this.update(0);
  }
  update(age: number) {
    const o = this.dummy;
    for (const [i, c] of this.chunks.entries()) {
      const t = Math.max(0, age - c.delay);
      o.position.copy(c.start).addScaledVector(c.velocity, t);
      o.position.y -= 7.5 * t * t;
      o.rotation.set(c.spin * t, 3 * c.spin * t, 1.7 * c.spin * t);
      o.scale.copy(c.scale).multiplyScalar(1 - T.MathUtils.smoothstep(t, 1.1, 1.85));
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as T.Material).dispose();
    this.mesh.dispose();
  }
}
