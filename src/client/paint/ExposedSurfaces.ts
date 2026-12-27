import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { density, side, type Spot } from "../../../server/shared/PaintGrid";
import { paintMask } from "../../../server/shared/PaintShape";
import type { paintBounds } from "./PaintBounds";

type Bounds = ReturnType<typeof paintBounds>;
type Piece = {
  id: string;
  mesh: THREE.Mesh;
  world: THREE.Matrix4;
  inverse: THREE.Matrix4;
  local: THREE.Box3;
  box: THREE.Box3;
  cuboid: boolean;
  collider?: RAPIER.Collider;
};
type Sample = { x: number; y: number; z: number; nx: number; ny: number; nz: number; weight: number; owner?: Spot };
const supported = new Set([
  "wall",
  "pillar",
  "floor",
  "platform",
  "stairs",
  "ramp",
  "sphere",
  "cylinder",
  "circle",
  "cone",
  "tube",
  "spiked_floor",
  "camera_prop",
]);
const gap = 0.05;
const key = (x: number, z: number) => x + "," + z;
const sector = (v: number) => Math.floor(v / 8);
const bucket = (x: number, y: number, z: number) => x + "," + y + "," + z;
const axis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

export function constructionObjects(objects: THREE.Object3D[]) {
  return objects.filter((o) => {
    const d = o.userData;
    return (
      !!o.parent &&
      supported.has(d.mapObjectType) &&
      !d.invisible &&
      d.opacity !== 0 &&
      d.rigidBody?.isValid() &&
      d.rigidBody.isFixed()
    );
  });
}

export function constructionKey(roots: THREE.Object3D[]) {
  return roots
    .map((o) => {
      const { position: p, quaternion: q, scale: s, userData: d } = o;
      return [
        o.id,
        d.uuid,
        p.x,
        p.y,
        p.z,
        q.x,
        q.y,
        q.z,
        q.w,
        s.x,
        s.y,
        s.z,
        (o as THREE.Mesh).geometry?.id,
        d.rigidBody.handle,
        d.originalScale?.x,
        d.originalScale?.y,
        d.originalScale?.z,
      ].join("/");
    })
    .join("|");
}

// The floor stays in the original sparse grid. For construction we only keep
// exposed samples, grouped by object and 1 m neighbourhood for local impacts.
export class ExposedSurfaces {
  private samples = new Map<string, Map<string, Sample[]>>();
  private covered = new Map<string, Uint8Array>();
  private weights = new Map<Spot, number>();
  readonly areaByObject = new Map<string, number>();
  total = 0;
  hidden = 0;
  private revision = -1;
  private nextExpiry = Infinity;
  readonly scores = new Map<string, number>();

  blocked(i: number, j: number) {
    const x = Math.floor(i / side),
      z = Math.floor(j / side);
    return !!this.covered.get(key(x, z))?.[(j - z * side) * side + i - x * side];
  }
  private cover(i: number, j: number) {
    const x = Math.floor(i / side),
      z = Math.floor(j / side),
      id = key(x, z);
    let tile = this.covered.get(id);
    if (!tile) this.covered.set(id, (tile = new Uint8Array(side * side)));
    const idx = (j - z * side) * side + i - x * side;
    if (!tile[idx]) {
      tile[idx] = 1;
      this.hidden++;
    }
  }

  *build(roots: THREE.Object3D[], zone: Bounds, ground: (x: number, z: number) => number | null) {
    if (!zone.total) return;
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (const [j, row] of zone.rows) {
      if (!row.length) continue;
      minX = Math.min(minX, row[0][0] / density);
      maxX = Math.max(maxX, row[row.length - 1][1] / density);
      minZ = Math.min(minZ, j / density);
      maxZ = Math.max(maxZ, (j + 1) / density);
    }
    const pieces: Piece[] = [];
    const sectors = new Map<string, Piece[]>();
    let estimate = 0;
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      const body = root.userData.rigidBody as RAPIER.RigidBody;
      // Editing may have replaced a body since the last frame of the survey.
      if (!body?.isValid()) continue;
      let part = 0;
      root.traverse((node) => {
        if (
          !(node instanceof THREE.Mesh) ||
          node.userData.isMapBorder ||
          node.userData.isSpike || // Decorative spikes share only the base collider.
          node.userData.ignoreRaycast ||
          node instanceof THREE.InstancedMesh
        )
          return;
        const collider = part < body.numColliders() ? body.collider(part++) : undefined;
        if (!collider || collider.isSensor()) return;
        const geo = node.geometry;
        if (!geo.attributes.position) return;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const local = geo.boundingBox!,
          world = node.matrixWorld.clone(),
          box = local.clone().applyMatrix4(world);
        if (
          box.isEmpty() ||
          box.max.x < minX - gap ||
          box.min.x > maxX + gap ||
          box.max.z < minZ - gap ||
          box.min.z > maxZ + gap
        )
          return;
        const piece = {
          mesh: node,
          world,
          local,
          box,
          id: root.userData.uuid,
          inverse: world.clone().invert(),
          cuboid: geo.type === "BoxGeometry",
          collider,
        };
        pieces.push(piece);
        const size = box.getSize(new THREE.Vector3());
        estimate += 2 * (size.x * size.y + size.x * size.z + size.z * size.y);
        for (let x = sector(Math.max(minX, box.min.x - gap)); x <= sector(Math.min(maxX, box.max.x + gap)); x++)
          for (let z = sector(Math.max(minZ, box.min.z - gap)); z <= sector(Math.min(maxZ, box.max.z + gap)); z++) {
            const id = key(x, z);
            let list = sectors.get(id);
            if (!list) sectors.set(id, (list = []));
            list.push(piece);
          }
      });
      if (pieces.length % 32 === 0) yield;
    }

    // Adaptive spacing bounds the amount of work on dense maps. A sample
    // carries real face area, including fractional cells at the ends.
    const spacing = Math.max(0.125, Math.sqrt(estimate / 180000));
    const p = new THREE.Vector3(),
      probe = new THREE.Vector3(),
      localPoint = new THREE.Vector3();
    function solid(part: Piece, point: THREE.Vector3) {
      if (!part.box.containsPoint(point)) return false;
      if (part.cuboid) return part.local.containsPoint(localPoint.copy(point).applyMatrix4(part.inverse));
      return part.collider?.isValid() && part.collider.containsPoint(point);
    }
    let steps = 0;
    for (const piece of pieces) {
      const { box, world, local, id, mesh } = piece;
      const start = Math.floor(Math.max(minZ, box.min.z) * density),
        end = Math.ceil(Math.min(maxZ, box.max.z) * density);
      // Only visit floor rows under this object's footprint.
      for (let j = start; j < end; j++) {
        if (++steps % 512 === 0) yield;
        const row = zone.rows.get(j);
        if (!row) continue;
        const z = (j + 0.5) / density;
        for (const [a, b] of row) {
          const lo = Math.max(a, Math.floor(box.min.x * density)),
            hi = Math.min(b, Math.ceil(box.max.x * density));
          for (let i = lo; i < hi; i++) {
            if (++steps % 512 === 0) yield;
            const x = (i + 0.5) / density,
              y = ground(x, z);
            if (y === null || box.min.y > y + gap || box.max.y < y - 0.0001) continue;
            if (
              solid(piece, p.set(x, y, z)) ||
              solid(piece, p.set(x, y + 0.001, z)) ||
              solid(piece, p.set(x, y + gap, z)) ||
              solid(piece, p.set(x, Math.max(y + 0.001, box.min.y + 0.0001), z))
            )
              this.cover(i, j);
          }
        }
      }
      let chunks = this.samples.get(id);
      if (!chunks) this.samples.set(id, (chunks = new Map()));
      const add = (normal: THREE.Vector3, weight: number) => {
        if (
          !zone.contains(Math.floor((p.x - normal.x * 1e-6) * density), Math.floor((p.z - normal.z * 1e-6) * density))
        )
          return;
        const height = ground(p.x, p.z);
        if (
          height !== null &&
          p.y <= height + gap &&
          p.y >= height - 1 - gap &&
          (p.y < height - 0.001 || normal.y < -0.5)
        )
          return;
        const nearby = sectors.get(key(sector(p.x), sector(p.z)));
        if (nearby)
          for (const other of nearby) {
            if (other === piece) continue;
            // Coplanar overlaps have one owner even if two builders placed the same slab.
            if (other.id < piece.id && solid(other, probe.copy(p).addScaledVector(normal, -0.0001))) return;
            if (
              solid(other, probe.copy(p).addScaledVector(normal, 0.001)) ||
              solid(other, probe.copy(p).addScaledVector(normal, gap))
            )
              return;
          }
        const k = bucket(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
        let cells = chunks!.get(k);
        if (!cells) chunks!.set(k, (cells = []));
        cells.push({ x: p.x, y: p.y, z: p.z, nx: normal.x, ny: normal.y, nz: normal.z, weight });
        this.total += weight;
        this.areaByObject.set(id, (this.areaByObject.get(id) ?? 0) + weight);
      };

      if (piece.cuboid) {
        const centre = local.getCenter(new THREE.Vector3()).applyMatrix4(world);
        const size = local.getSize(new THREE.Vector3());
        const basis = axis.map((v, i) =>
          v.clone().multiplyScalar(size.getComponent(i)).applyMatrix3(new THREE.Matrix3().setFromMatrix4(world)),
        );
        for (let k = 0; k < 3; k++)
          for (const sign of [-1, 1]) {
            const normal = basis[k].clone().normalize().multiplyScalar(sign);
            const u = basis[(k + 1) % 3],
              v = basis[(k + 2) % 3];
            const nu = Math.max(1, Math.ceil(u.length() / spacing)),
              nv = Math.max(1, Math.ceil(v.length() / spacing));
            const centreFace = centre.clone().addScaledVector(basis[k], sign * 0.5);
            const area = (u.length() * v.length()) / (nu * nv);
            for (let i = 0; i < nu; i++)
              for (let j = 0; j < nv; j++) {
                if (++steps % 512 === 0) yield;
                p.copy(centreFace)
                  .addScaledVector(u, (i + 0.5) / nu - 0.5)
                  .addScaledVector(v, (j + 0.5) / nv - 0.5);
                add(normal, area);
              }
          }
      } else {
        const { index, attributes } = mesh.geometry;
        const pos = attributes.position,
          count = index?.count ?? pos.count;
        const a = new THREE.Vector3(),
          u = new THREE.Vector3(),
          v = new THREE.Vector3(),
          n = new THREE.Vector3();
        const read = (out: THREE.Vector3, i: number) =>
          out.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(world);
        for (let i = 0; i + 2 < count; i += 3) {
          read(a, i);
          read(u, i + 1).sub(a);
          read(v, i + 2).sub(a);
          const area = n.crossVectors(u, v).length() * 0.5;
          if (area < 1e-10) continue;
          n.normalize();
          const count = Math.max(1, Math.ceil(area / (spacing * spacing)));
          for (let j = 0; j < count; j++) {
            if (++steps % 512 === 0) yield;
            const r = count === 1 ? 2 / 3 : Math.sqrt((j + 0.5) / count),
              s = (0.5 + j * 0.61803398875) % 1;
            p.copy(a)
              .addScaledVector(u, r * (1 - s))
              .addScaledVector(v, r * s);
            add(n, area / count);
          }
        }
      }
    }
  }

  private stamp(s: Spot) {
    const chunks = s.objectId ? this.samples.get(s.objectId) : undefined;
    if (!chunks) return;
    const { radius: r, x, y, z, nx, ny, nz } = s;
    const normal = new THREE.Vector3(nx, ny, nz);
    const wall = Math.abs(ny) < 0.55;
    const tangent = new THREE.Vector3().crossVectors(wall ? axis[1] : axis[0], normal).normalize();
    const bitangent = normal.clone().cross(tangent);
    const mask = paintMask(Math.round(s.splatter * 3) / 3);
    const variant = Math.floor(x * 31 + y * 7 + z * 13) & 3;
    const delta = new THREE.Vector3();
    let weight = 0;
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++)
      for (let j = Math.floor(y - r); j <= Math.floor(y + r); j++)
        for (let k = Math.floor(z - r); k <= Math.floor(z + r); k++) {
          const cells = chunks.get(bucket(i, j, k));
          if (!cells) continue;
          for (const cell of cells) {
            const dot = cell.nx * nx + cell.ny * ny + cell.nz * nz;
            if (dot < 0.32) continue;
            delta.set(cell.x - x, cell.y - y, cell.z - z);
            if (Math.abs(delta.dot(normal)) > 0.025 + r * (1 - dot)) continue;
            let u = delta.dot(tangent) / r,
              v = delta.dot(bitangent) / r;
            if (!wall && variant >= 2) [u, v] = [v, -u];
            if (variant & 1) u = -u;
            if (!mask.contains(u, -v)) continue;
            const prev = cell.owner;
            if (prev && this.weights.has(prev)) this.weights.set(prev, this.weights.get(prev)! - cell.weight);
            cell.owner = s;
            weight += cell.weight;
          }
        }
    this.weights.set(s, weight);
  }
  // A selective clear can expose older ink under the removed marks.
  invalidatePaint() {
    this.weights.clear();
    this.revision = -1;
  }

  update(spots: Spot[], revision: number, now: number) {
    if (revision === this.revision && now < this.nextExpiry) return false;
    this.revision = revision;
    const current = new Set(spots);
    for (const old of this.weights.keys()) if (!current.has(old)) this.weights.delete(old);
    for (const spot of spots) if (!this.weights.has(spot)) this.stamp(spot);
    this.scores.clear();
    this.nextExpiry = Infinity;
    for (const [spot, area] of this.weights) {
      if (area < 1e-8 || (spot.expires && spot.expires <= now)) continue;
      if (spot.expires) this.nextExpiry = Math.min(this.nextExpiry, spot.expires);
      this.scores.set(spot.role, (this.scores.get(spot.role) ?? 0) + area);
    }
    return true;
  }
}
