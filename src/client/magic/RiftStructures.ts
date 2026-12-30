import * as T from 'three';
import clipping, { type Pair, type MultiPolygon } from 'polygon-clipping';
import { riftPoint, type RiftCast } from '../../../server/shared/rift';
import { shardTemplate } from './RiftFracture';
import { finish, footprint } from './RiftBasin';

export const constructionTypes = new Set([
  'wall',
  'ladder',
  'camera_prop',
  'grass',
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
export type Break = {
  object: T.Object3D;
  bounds: T.Box3;
  owner: RiftCast;
  collapse: boolean;
  prefab?: string;
  solid?: boolean;
  remain?: RiftCast[];
  source?: T.Box3;
  fallSpeed?: number;
  supported?: MultiPolygon;
  detached?: MultiPolygon;
};
type Part = {
  object: T.Object3D;
  bounds: T.Box3;
  base?: number;
  axes: Pair[];
  hull: Pair[];
  fixed: boolean;
  owner?: RiftCast;
  solid: boolean;
  area?: MultiPolygon;
  over?: RiftCast;
  supports?: Part[];
  carries?: boolean;
  hit?: Break;
  prefab?: string;
};

// Projection of the three oriented box axes onto the ground. Ignore editor borders and gizmos.
function part(object: T.Object3D): Part | undefined {
  const mesh = object as T.Mesh;
  object.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  if (geo && !geo.boundingBox) geo.computeBoundingBox();
  const local = geo?.boundingBox as T.Box3 | undefined;
  const bounds = local ? local.clone().applyMatrix4(object.matrixWorld) : new T.Box3().setFromObject(object);
  if (
    bounds.isEmpty() ||
    ![...bounds.min, ...bounds.max].every((x) => Number.isFinite(x) && Math.abs(x) < 1e8)
  )
    return;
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
    for (const x of [bounds.min.x, bounds.max.x])
      for (const z of [bounds.min.z, bounds.max.z]) hull.push([x, z]);
    axes.push([1, 0], [0, 1]);
  }
  const data = object.userData;
  const body = data.rigidBody;
  const solid =
    !data.logicProperties?.isTraversable &&
    !data.isSensor &&
    (!body?.isValid() ||
      Array.from({ length: body.numColliders() }, (_, i) => body.collider(i)).some((c) => !c.isSensor()));
  return { object, bounds, axes, hull, solid, fixed: !!data.logicProperties?.indestructible };
}

// Order the projected corners before boolean subtraction. A box tilted about
// more than one axis may have a hexagonal ground projection.
function outline(p: Part) {
  const sorted = p.hull.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Pair[]) => {
    const result: Pair[] = [];
    for (const q of list) {
      while (result.length > 1) {
        const a = result[result.length - 2],
          b = result[result.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-7) break;
        result.pop();
      }
      result.push(q);
    }
    result.pop();
    return result;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
function grounded(p: Part, base: (x: number, z: number) => number, area = p.area) {
  const { min, max } = p.bounds;
  if (!area && min.y <= base((min.x + max.x) / 2, (min.z + max.z) / 2) + 0.12) return true;
  for (const poly of area ?? [[p.hull]])
    for (const [x, z] of poly[0]) {
      if (min.y <= base(x, z) + 0.12) return true;
    }
  return false;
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
export function structuralBreaks(...args: Parameters<typeof planBreaks>) {
  return finish(planBreaks(...args));
}

export function* planBreaks(
  scene: T.Scene,
  cuts: RiftCast[],
  base: (x: number, z: number) => number,
  instance: (obj: T.Object3D) => string | undefined = (o) => o.userData.prefabInstanceId,
) {
  const result: Break[] = [];
  const shapes = cuts
    .filter((c) => c.breakProps)
    .map((owner) => {
      // Buildings have their own reach, independent of the size of the hole.
      const reach = owner.vortexReach;
      const hull =
        reach && owner.round
          ? footprint(owner, (2 * reach) / owner.width)[0]
          : footprint(reach ? { ...owner, width: reach * 2 } : owner)[0];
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
  const crushed = new Map<string, RiftCast>();
  for (const { owner } of shapes)
    for (const id of owner.crushed ?? []) if (!crushed.has(id)) crushed.set(id, owner);
  const parts: Part[] = [];
  const prefabs = new Map<string, Part[]>();
  const objects: T.Object3D[] = [];
  // Prefab instances normally expand into editable scene siblings. Traverse
  // nested groups too, but never count their border helpers or proxy pivots.
  scene.traverse((o) => {
    const data = o.userData;
    if (data.isEditableMapObject && constructionTypes.has(data.mapObjectType)) objects.push(o);
  });
  let processed = 0;
  for (const o of objects) {
    if (++processed % 12 === 0) yield;
    const p = part(o);
    if (!p) continue;
    parts.push(p);
    p.prefab = instance(o);
    if (p.prefab) {
      if (!prefabs.has(p.prefab)) prefabs.set(p.prefab, []);
      prefabs.get(p.prefab)!.push(p);
    }
    // Fracture foundations. Higher storeys depend on their remaining supports.
    if (p.fixed) continue;
    const collision = crushed.get(o.userData.uuid);
    if (collision) {
      p.owner = p.over = collision;
      p.hit = { object: o, bounds: p.bounds, owner: collision, collapse: false, solid: p.solid };
      result.push(p.hit);
      continue;
    }
    const { min, max } = p.bounds;
    const hits = shapes.filter(
      (s) =>
        max.x > s.x0 &&
        min.x < s.x1 &&
        max.z > s.z0 &&
        min.z < s.z1 &&
        overlaps(p.hull, s.hull, s.axes) &&
        overlaps(p.hull, s.hull, p.axes) &&
        (s.owner.destruction !== 2 || clipping.intersection([outline(p)], [s.hull]).length > 0),
    );
    if (!hits.length) continue;
    p.over = hits.find((s) => s.owner.structuralGravity)?.owner;
    p.base = base((min.x + max.x) / 2, (min.z + max.z) / 2);
    if (min.y > p.base + 2.2 || max.y < p.base - 15) {
      const nearby = hits.filter((s) => s.owner.vortex && min.y <= s.owner.y + 14 && max.y >= s.owner.y - 12);
      if (!nearby.length) continue;
      hits.splice(0, hits.length, ...nearby);
    }
    const owner = hits[hits.length - 1].owner;
    p.owner = owner;
    const item: Break = { object: o, bounds: p.bounds, owner, collapse: false, solid: p.solid };
    p.hit = item;
    result.push(item);
    // Only cut material which still exists. A second cast on the same
    // opening must neither produce new bodies nor change the original owner.
    if (
      hits.length === 1 &&
      (!owner.keepRemnants ||
        p.hull.every(([x, z]) =>
          hits[0].hull.every(([a, b], i) => {
            const [u, v] = hits[0].hull[(i + 1) % hits[0].hull.length];
            return (u - a) * (z - b) - (v - b) * (x - a) >= -1e-6;
          }),
        ))
    )
      continue;
    const ring = outline(p);
    if (ring.length < 3) continue;
    let remaining: MultiPolygon = [[ring]];
    const applied: RiftCast[] = [];
    for (const s of hits) {
      const removed = clipping.intersection(remaining, [s.hull]);
      if (!removed.length) continue;
      item.owner = p.owner = s.owner;
      applied.push(s.owner);
      remaining = s.owner.keepRemnants ? clipping.difference(remaining, [s.hull]) : [];
      // Emit chips from the material removed, never from the surviving ends.
      const source = new T.Box3();
      for (const poly of removed)
        for (const [x, z] of poly[0]) {
          source.expandByPoint(new T.Vector3(x, min.y, z));
          source.expandByPoint(new T.Vector3(x, max.y, z));
        }
      if (!source.isEmpty()) item.source = source;
      if (!remaining.length) break;
    }
    if (remaining.length) {
      item.remain = applied;
      p.area = remaining;
    }
  }
  if (!shapes.some((s) => s.owner.structuralGravity)) return result;
  // Index top faces once per change. Fixtures, sensors and touching side faces
  // do not support a storey. An authored air gap is distinct from a lost support.
  parts.sort((a, b) => a.bounds.min.y - b.bounds.min.y);
  const tops = new Map<number, { all: Part[]; large: Part[]; cells: Map<string, Part[]> }>(),
    bucket = (y: number) => Math.floor(y * 2);
  for (const p of parts) {
    if (++processed % 32 === 0) yield;
    const { min, max } = p.bounds;
    const x0 = Math.floor(min.x / 10),
      x1 = Math.floor(max.x / 10),
      z0 = Math.floor(min.z / 10),
      z1 = Math.floor(max.z / 10);
    const cells: string[] = [];
    // Large platforms never fan out into an unbounded number of cells.
    if ((x1 - x0 + 1) * (z1 - z0 + 1) <= 64) {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) cells.push(x + ',' + z);
    }
    if (!p.fixed)
      for (let i = bucket(min.y - 0.1); i <= bucket(min.y + 0.25); i++) {
        const layer = tops.get(i);
        if (!layer) continue;
        const candidates = new Set(cells.length ? layer.large : layer.all);
        for (const key of cells) for (const q of layer.cells.get(key) ?? []) candidates.add(q);
        for (const q of candidates) {
          const b = q.bounds;
          if (
            b.min.y >= min.y - 0.01 ||
            b.max.y < min.y - 0.1 ||
            b.max.y > min.y + Math.min(0.25, (b.max.y - b.min.y) * 0.35, (max.y - min.y) * 0.35) ||
            b.max.x <= min.x ||
            b.min.x >= max.x ||
            b.max.z <= min.z ||
            b.min.z >= max.z
          )
            continue;
          if (!overlaps(p.hull, q.hull, p.axes) || !overlaps(p.hull, q.hull, q.axes)) continue;
          (p.supports ??= []).push(q);
          q.carries = true;
        }
      }
    if (p.solid) {
      const key = bucket(max.y);
      if (!tops.has(key)) tops.set(key, { all: [], large: [], cells: new Map() });
      const layer = tops.get(key)!;
      layer.all.push(p);
      if (!cells.length) layer.large.push(p);
      for (const k of cells) {
        if (!layer.cells.has(k)) layer.cells.set(k, []);
        layer.cells.get(k)!.push(p);
      }
    }
  }
  // A prefab is a single load-bearing node. Trace the *remaining* contacts
  // downwards, including external columns and other prefabs. Cycles alone do
  // not count as support. A cut part never supports a beam through empty space.
  const unit = (p: Part) => (p.prefab ? prefabs.get(p.prefab)! : [p]);
  const present = (p: Part) => !p.owner || !!p.area || !p.owner.structuralGravity;
  const contact = (p: Part, q: Part) =>
    present(q) &&
    ((!p.area && !q.area) ||
      clipping.intersection(p.area ?? [[outline(p)]], q.area ?? [[outline(q)]]).length > 0);
  const anchored = (members: Part[]) => {
    const pending = members.slice(),
      seen = new Set<Part>(),
      expanded = new Set<string>();
    if (members[0].prefab) expanded.add(members[0].prefab);
    while (pending.length) {
      const p = pending.pop()!;
      if (seen.has(p) || !present(p)) continue;
      seen.add(p);
      if (p.fixed || (p.solid && grounded(p, base))) return true;
      for (const q of p.supports ?? []) {
        if (seen.has(q) || (q.prefab && expanded.has(q.prefab)) || !contact(p, q)) continue;
        if (q.prefab) expanded.add(q.prefab);
        for (const m of unit(q)) pending.push(m);
      }
    }
    return false;
  };
  // A footing just outside the opening may be the only remaining support of
  // an affected beam. Trace that path down to actual terrain or a fixed anchor.
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.over) for (const q of p.supports ?? []) if (!q.fixed) q.over ??= p.over;
  }
  const affected = new Map<Part, RiftCast>();
  const queue: Part[] = [];
  const touch = (part: Part, cause: RiftCast) => {
    const prior = affected.get(part);
    if (!prior || prior.time < cause.time) {
      affected.set(part, cause);
      queue.push(part);
    }
  };
  const loads = new Map<Part, Part[]>();
  for (const p of parts) {
    if (++processed % 32 === 0) yield;
    if (p.over) touch(p, p.over);
    if (p.owner?.structuralGravity) touch(p, p.owner);
    for (const q of p.supports ?? []) {
      if (!loads.has(q)) loads.set(q, []);
      loads.get(q)!.push(p);
    }
  }
  const instances = new Map<string, RiftCast>();
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i],
      cause = affected.get(p)!;
    if (p.prefab && (!instances.has(p.prefab) || instances.get(p.prefab)!.time < cause.time)) {
      instances.set(p.prefab, cause);
      for (const m of prefabs.get(p.prefab)!) touch(m, cause);
    }
    for (const m of loads.get(p) ?? []) touch(m, cause);
  }
  // A very close prefab loses even its still anchored pieces. Test the centre
  // of its combined bounding box against the swept core, not an outlying wall.
  const cores = shapes.filter((s) => s.owner.vortexCore);
  const center = new T.Vector3(),
    box = new T.Box3();
  for (const [id, members] of prefabs) {
    if (++processed % 12 === 0) yield;
    let cause = instances.get(id),
      engulfed = false;
    if (cores.length) {
      box.makeEmpty();
      for (const p of members) box.union(p.bounds);
      box.getCenter(center);
      for (const { owner: c } of cores) {
        const start = riftPoint(c, 0);
        const d = c.round
          ? c.length / 2
          : T.MathUtils.clamp((center.x - start.x) * c.dx + (center.z - start.z) * c.dz, 0, c.length);
        const x = start.x + c.dx * d - center.x,
          z = start.z + c.dz * d - center.z;
        if (x * x + z * z <= c.vortexCore! ** 2 && box.min.y <= c.y + 16 && box.max.y >= c.y - 12) {
          cause = c;
          engulfed = true;
          break;
        }
      }
    }
    if (!cause || (!engulfed && anchored(members))) continue;
    for (const p of members) {
      if (p.fixed) continue;
      // A previously destroyed base must not reappear or deal damage twice.
      if (p.hit && !p.area && p.owner !== cause) continue;
      const hit = p.hit ?? {
        object: p.object,
        bounds: p.bounds,
        owner: cause,
        collapse: true,
        solid: p.solid,
      };
      if (!p.hit) result.push(hit);
      hit.owner = p.owner = cause;
      hit.collapse = true;
      hit.prefab = id;
      hit.remain = undefined;
      hit.source = undefined;
      p.area = undefined;
    }
  }
  for (const p of parts) {
    if (++processed % 32 === 0) yield;
    if (p.fixed || p.prefab) continue;
    if (p.area && p.over) {
      // A bridge cut in two must not use the grounded end as an anchor
      // for the separated half on the other side of the opening.
      const kept: MultiPolygon = [],
        detached: MultiPolygon = [];
      for (const region of p.area) {
        const held =
          grounded(p, base, [region]) ||
          p.supports?.some((q) => {
            if (q.owner?.structuralGravity && !q.area) return false;
            return clipping.intersection([region], q.area ?? [[outline(q)]]).length > 0;
          });
        (held ? kept : detached).push(region);
      }
      const hit = p.hit!;
      if (!kept.length) {
        hit.remain = undefined;
        hit.collapse = true;
        hit.source = undefined;
        p.area = undefined;
      } else if (detached.length) {
        hit.supported = p.area = kept;
        hit.detached = detached;
      }
      continue;
    }
    if (p.owner && !p.area) {
      if (p.owner.structuralGravity && p.carries && !p.supports && !grounded(p, base)) p.hit!.collapse = true;
      continue;
    }
    let lost: RiftCast | undefined,
      stable = false;
    for (const q of p.supports ?? []) {
      if (
        !q.owner ||
        !q.owner.structuralGravity ||
        (q.area && clipping.intersection(q.area, p.area ?? [[outline(p)]]).length)
      ) {
        stable = true;
        break;
      }
      if (!lost || q.owner.time > lost.time) lost = q.owner;
    }
    if (stable) continue;
    // A stack floating over the opening falls from its foundation upward.
    // Standalone suspended decorations elsewhere never trigger a global collapse.
    const cause = lost ?? (p.carries ? p.over : undefined);
    if (!cause || grounded(p, base)) continue;
    result.push({ object: p.object, bounds: p.bounds, owner: cause, collapse: true, solid: p.solid });
    p.owner = cause;
  }
  return result;
}

// Local-only debris. One instance buffer per cast, no extra dynamic collision bodies.
export class RiftDebris {
  readonly mesh: T.InstancedMesh;
  private chunks: { start: T.Vector3; velocity: T.Vector3; scale: T.Vector3; delay: number; spin: number }[] =
    [];
  private dummy = new T.Object3D();
  constructor(
    scene: T.Scene,
    cut: RiftCast,
    parts: Break[],
    limit = Math.min(parts.length * cut.chips, 180),
  ) {
    this.mesh = new T.InstancedMesh(
      shardTemplate(true),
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
      const piece = parts[i % parts.length];
      const { object, collapse } = piece,
        bounds = piece.source ?? piece.bounds;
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
      const kick = collapse
        ? 0.9 + (piece.fallSpeed ?? 0) * (0.18 + 0.12 * Math.cos(id))
        : 4 + Math.cos(id) * 3;
      const velocity = new T.Vector3(
        -cut.dz * sign * kick,
        collapse ? -0.4 - (piece.fallSpeed ?? 0) * (0.22 + 0.28 * Math.sin(id)) : 6 + Math.sin(id) * 5,
        cut.dx * sign * kick,
      ).addScaledVector(new T.Vector3(cut.dx, 0, cut.dz), 1 + Math.sin(id));
      this.chunks.push({
        start,
        velocity,
        scale:
          collapse && i < parts.length
            ? size.multiplyScalar(0.77).clampScalar(0.1, 3.6)
            : size.multiplyScalar(0.13 + 0.055 * Math.cos(id)).clampScalar(0.055, 0.72),
        delay: piece.prefab ? 0 : T.MathUtils.clamp(d / cut.length, 0, 1) * 0.35 + (collapse ? 0.2 : 0),
        spin: sign * (1.1 + Math.cos(id) * 0.83) * (collapse ? 0.46 : 1),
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
