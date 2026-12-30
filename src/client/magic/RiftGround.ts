import clipping, { type Pair } from 'polygon-clipping';
import { footprint, triangles, finish } from './RiftBasin';
import { partitionRoad } from '../roads/RoadSpatial';
import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { bankSteps, riftWidth, riftStart, riftPoint, type RiftCast } from '../../../server/shared/rift';

// Split only faces touched by the eight planes of a convex trench. Preserve UVs,
// hard edges and original winding, including the underside of thin platforms.
type V = number[];
type Plane = (v: V) => number;
function planes(c: RiftCast): Plane[] {
  const along = (v: V) => (v[0] - c.x) * c.dx + (v[2] - c.z) * c.dz - riftStart;
  const across = (v: V) => (v[2] - c.z) * c.dx - (v[0] - c.x) * c.dz;
  if (c.round) {
    const r = c.width / 2;
    return Array.from({ length: 24 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 12,
        x = Math.cos(a),
        z = Math.sin(a);
      return (v: V) => r * Math.cos(Math.PI / 24) - (along(v) - r) * x - across(v) * z;
    });
  }
  const sides = [-1, 1].flatMap((sign) => [
    (v: V) => c.width * 0.5 - sign * across(v),
    (v: V) => c.width * 0.235 + along(v) * (0.265 / 0.38) - sign * across(v),
    (v: V) => c.width * 0.235 + (c.length - along(v)) * (0.265 / 0.38) - sign * across(v),
  ]);
  return [along, (v) => c.length - along(v), ...sides];
}
// Concave cuts are split into non-overlapping trapezoids. Avoid clipping each
// triangle against the entire outline (or its convex hull).
function strips(c: RiftCast) {
  const n = bankSteps(c),
    len = c.length / n;
  const along = (v: V) => (v[0] - c.x) * c.dx + (v[2] - c.z) * c.dz - riftStart;
  const across = (v: V) => (v[2] - c.z) * c.dx - (v[0] - c.x) * c.dz;
  return Array.from({ length: n }, (_, i) => {
    const a = i * len,
      b = (i + 1) * len;
    const edges: Plane[] = [(v) => along(v) - a, (v) => b - along(v)];
    for (const side of [-1, 1]) {
      const r = riftWidth(c, a, side),
        slope = (riftWidth(c, b, side) - r) / len;
      edges.push((v) => r + (along(v) - a) * slope - side * across(v));
    }
    return edges;
  });
}
function subtract(poly: V[], edges: Plane[], out: V[][]) {
  for (const edge of edges)
    if (poly.every((v) => edge(v) <= 0)) {
      out.push(poly);
      return;
    }
  for (const edge of edges) {
    const outer: V[] = [],
      inner: V[] = [];
    let a = poly[poly.length - 1],
      sa = edge(a);
    for (const b of poly) {
      const sb = edge(b);
      if (sa * sb < 0) {
        const k = sa / (sa - sb),
          intersection = a.map((x, i) => x + (b[i] - x) * k);
        outer.push(intersection);
        inner.push(intersection);
      }
      if (sb <= 0) outer.push(b);
      if (sb >= 0) inner.push(b);
      a = b;
      sa = sb;
    }
    if (outer.length >= 3) out.push(outer);
    if (inner.length < 3) return;
    poly = inner;
  }
}
export function cutFloor(source: T.BufferGeometry, cuts: RiftCast[]) {
  return finish(clipGround(source, cuts));
}
function* clipGround(source: T.BufferGeometry, cuts: RiftCast[]) {
  const { position: p, normal: n, uv } = source.attributes;
  const vert = (i: number) => [
    p.getX(i),
    p.getY(i),
    p.getZ(i),
    n?.getX(i) ?? 0,
    n?.getY(i) ?? 1,
    n?.getZ(i) ?? 0,
    uv?.getX(i) ?? 0,
    uv?.getY(i) ?? 0,
  ];
  const points: number[] = [],
    normals: number[] = [],
    tex: number[] = [];
  const put = (v: V) => {
    points.push(v[0], v[1], v[2]);
    normals.push(v[3], v[4], v[5]);
    tex.push(v[6], v[7]);
  };
  const edges = cuts.map((c) => {
      const start = riftPoint(c, 0),
        end = riftPoint(c, c.length),
        r = c.width * (c.destruction === 2 ? 0.65 : 0.5);
      return {
        outline: footprint(c),
        planes: c.destruction === 2 ? strips(c) : [planes(c)],
        minX: Math.min(start.x, end.x) - r,
        maxX: Math.max(start.x, end.x) + r,
        minZ: Math.min(start.z, end.z) - r,
        maxZ: Math.max(start.z, end.z) + r,
      };
    }),
    index = source.index;
  const vertex = (i: number) => vert(index ? index.getX(i) : i);
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    if (i % 288 === 0) yield;
    const a = vertex(i),
      b = vertex(i + 1),
      c = vertex(i + 2);
    const minX = Math.min(a[0], b[0], c[0]),
      maxX = Math.max(a[0], b[0], c[0]);
    const minZ = Math.min(a[2], b[2], c[2]),
      maxZ = Math.max(a[2], b[2], c[2]);
    // A single boolean subtraction for the entire visible opening. Successive
    // half-plane splits produced hairline triangles across neighboring strips.
    // Keep the source winding, UVs and normals via barycentric interpolation.
    const ux = b[0] - a[0],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vz = c[2] - a[2];
    const det = ux * vz - uz * vx;
    if (Math.abs(det) > 1e-8) {
      const local = edges.filter(
        (cut) => !(maxX < cut.minX || minX > cut.maxX || maxZ < cut.minZ || minZ > cut.maxZ),
      );
      if (!local.length) {
        put(a);
        put(b);
        put(c);
        continue;
      }
      const at = ([x, z]: Pair) => {
        const u = ((x - a[0]) * vz - (z - a[2]) * vx) / det;
        const v = ((z - a[2]) * ux - (x - a[0]) * uz) / det;
        const data = a.map((n, i) => n + (b[i] - n) * u + (c[i] - n) * v);
        data[0] = x;
        data[2] = z;
        return data;
      };
      yield;
      const pieces = clipping.difference(
        [
          [
            [a[0], a[2]],
            [b[0], b[2]],
            [c[0], c[2]],
          ],
        ],
        ...local.map((e) => e.outline),
      );
      for (const piece of pieces)
        triangles(piece, (p, q, r) => {
          put(at(p));
          put(at(det < 0 ? q : r));
          put(at(det < 0 ? r : q));
        });
      continue;
    }
    // Vertical side faces have no projected area.
    let faces = [[a, b, c]];
    for (const cut of edges) {
      if (maxX < cut.minX || minX > cut.maxX || maxZ < cut.minZ || minZ > cut.maxZ) continue;
      for (const group of cut.planes) {
        const parts: V[][] = [];
        for (const face of faces) subtract(face, group, parts);
        faces = parts;
        if (!faces.length) break;
      }
    }
    for (const face of faces)
      for (let k = 1; k + 1 < face.length; k++) {
        put(face[0]);
        put(face[k]);
        put(face[k + 1]);
      }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  return geo;
}
export function colliderShape(geo: T.BufferGeometry) {
  const p = geo.getAttribute('position');
  if (!p.count) return;
  const indices = geo.index
    ? new Uint32Array(geo.index.array)
    : Uint32Array.from({ length: p.count }, (_, i) => i);
  // Filter after Float32 conversion. Rapier can collide even with a collapsed
  // triangle's long edge. This also covers the bottom and walls of the basin.
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  let count = 0;
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(p, indices[i]);
    b.fromBufferAttribute(p, indices[i + 1]).sub(a);
    c.fromBufferAttribute(p, indices[i + 2]).sub(a);
    const l = Math.max(b.lengthSq(), c.lengthSq(), b.distanceToSquared(c));
    if (b.cross(c).lengthSq() <= l * 1e-10) continue;
    indices[count++] = indices[i];
    indices[count++] = indices[i + 1];
    indices[count++] = indices[i + 2];
  }
  if (!count) return;
  return RAPIER.ColliderDesc.trimesh(
    p.array as Float32Array,
    indices.subarray(0, count),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
  );
}
export function meshCollider(game: any, geo: T.BufferGeometry, body?: RAPIER.RigidBody) {
  const shape = colliderShape(geo);
  if (shape) return game.world.createCollider(shape, body) as RAPIER.Collider;
}

export type PreparedGround = Map<
  T.Mesh,
  { original: T.BufferGeometry; geo: T.BufferGeometry; shape?: RAPIER.ColliderDesc }
>;

// The detached geometry and descriptors have no Rapier handles until commit.
// Temporary floor layer. Original map geometry and collider handles survive
// the preview, including custom cells. Ceiling colliders are left untouched.
export class RiftGround {
  private originals = new Map<T.Mesh, { original: T.BufferGeometry; restore: () => void }>();
  private disabled: RAPIER.Collider[] = [];
  private extras: RAPIER.Collider[] = [];
  floorCount?: number;
  constructor(private game: any) {}
  reset() {
    for (const { restore } of this.originals.values()) restore();
    for (const c of this.disabled) if (c.isValid()) c.setEnabled(true);
    for (const c of this.extras) if (c.isValid()) this.game.world.removeCollider(c, true);
    this.originals.clear();
    this.extras = [];
    this.disabled = [];
  }
  *prepare(cuts: RiftCast[], result: PreparedGround) {
    const meshes: T.Mesh[] = [];
    this.game.groundGroup.traverse((mesh: T.Mesh) => {
      if (mesh.isMesh && mesh.userData.mapObjectType === 'environment_ground') meshes.push(mesh);
    });
    for (const mesh of meshes) {
      const original = this.originals.get(mesh)?.original ?? mesh.geometry;
      const geo = yield* clipGround(original, cuts);
      result.set(mesh, { original, geo, shape: colliderShape(geo) });
      yield;
    }
  }
  rebuild(cuts: RiftCast[], prepared?: PreparedGround) {
    this.reset();
    const g = this.game;
    if (!cuts.length || g.proceduralTerrain.settings.enabled) return;
    g.groundGroup.traverse((mesh: T.Mesh) => {
      if (!mesh.isMesh || mesh.userData.mapObjectType !== 'environment_ground') return;
      const plan = prepared?.get(mesh);
      const ready = plan && plan.original === mesh.geometry ? plan : undefined;
      const geo = ready?.geo ?? cutFloor(mesh.geometry, cuts);
      if (ready) prepared!.delete(mesh);
      const original = mesh.geometry,
        raycast = mesh.raycast;
      const sectors = mesh.children.filter((o) => o.userData.isRoadSector && o.visible);
      for (const sector of sectors) sector.visible = false;
      mesh.geometry = geo;
      mesh.raycast = T.Mesh.prototype.raycast;
      if (g.environmentConfig.shapeType === 'custom') partitionRoad(mesh);
      this.originals.set(mesh, {
        original,
        restore: () => {
          geo.dispose();
          mesh.geometry = original;
          mesh.raycast = raycast;
          for (const sector of sectors) sector.visible = true;
        },
      });
      const collider = ready?.shape
        ? g.world.createCollider(ready.shape, g.groundBody)
        : meshCollider(g, geo, g.groundBody);
      if (collider) this.extras.push(collider);
    });
    if (!this.originals.size) return;
    for (const col of g.groundColliders.slice(0, this.floorCount)) {
      if (col.isValid() && col.isEnabled()) {
        col.setEnabled(false);
        this.disabled.push(col);
      }
    }
  }
}
