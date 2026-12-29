import { rubbleMaterial } from './RiftSurface';
import * as T from 'three';
import { DestructibleMesh, FractureOptions } from '@dgreenheck/three-pinata';
import { riftStart, riftWidth, type RiftCast } from '../../../server/shared/rift';
import { footprint } from './RiftBasin';
import { cutFloor, meshCollider } from './RiftGround';
import type { MultiPolygon } from 'polygon-clipping';
import type { Break } from './RiftStructures';

// Fracture canonical blocks once. Only the visual shells use Voronoi. Their
// inexpensive, stable physics proxies and dimensions are shared by all peers.
const templates = new Map<string, T.BufferGeometry>();
export function shardTemplate(flat: boolean) {
  const mode = flat ? '2.5D' : '3D';
  let result = templates.get(mode);
  if (!result) {
    const box = new T.BoxGeometry(1, 1, flat ? 0.24 : 1);
    const cells = new DestructibleMesh(box).fracture(
      new FractureOptions({
        seed: flat ? 171 : 725,
        fragmentCount: 7,
        voronoiOptions: { mode },
      }),
    );
    const cell = cells.sort((a, b) => b.geometry.index!.count - a.geometry.index!.count)[
      Math.floor(cells.length / 2)
    ];
    result = cell.geometry.clone();
    result.clearGroups();
    result.center();
    result.computeBoundingBox();
    const s = result.boundingBox!.getSize(new T.Vector3());
    result.scale(1 / s.x, 1 / s.y, 1 / s.z);
    for (const m of cells) m.geometry.dispose();
    box.dispose();
    templates.set(mode, result);
  }
  return result.clone();
}

type Edge = { a: T.Vector3; along: T.Vector3; normal: T.Vector3; length: number };
function edges(c: RiftCast) {
  const ring = footprint(c)[0];
  return ring
    .map(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length],
        a = new T.Vector3(x, 0, z),
        along = new T.Vector3(u - x, 0, v - z);
      const length = along.length();
      along.normalize();
      return { a, along, normal: new T.Vector3(-along.z, 0, along.x), length };
    })
    .filter((e) => e.length > 0.0001);
}

// Cross-section of a solid on a vertical cut plane. Project triangle/plane
// crossings onto tangent and height, then trim both ends to the actual trench.
// Each solid of a composite (e.g. stairs) is processed separately.
function section(source: T.BufferGeometry, e: Edge) {
  const p = source.getAttribute('position'),
    index = source.index;
  const coord = (i: number) => new T.Vector3().fromBufferAttribute(p, i).sub(e.a);
  const points: T.Vector2[] = [];
  if (!source.boundingBox) source.computeBoundingBox();
  const bounds = source.boundingBox!;
  const extents = bounds.getSize(new T.Vector3()).multiplyScalar(0.5);
  const center = bounds.getCenter(new T.Vector3()).sub(e.a);
  const radius = (axis: T.Vector3) => Math.abs(axis.x) * extents.x + Math.abs(axis.z) * extents.z;
  if (
    Math.abs(center.dot(e.normal)) >= radius(e.normal) - 1e-5 ||
    Math.abs(center.dot(e.along) - e.length / 2) > radius(e.along) + e.length / 2
  )
    return [];
  const verts = Array.from({ length: p.count }, (_, i) => coord(i));
  const dist = verts.map((v) => v.dot(e.normal));
  let min = Infinity,
    max = -Infinity;
  for (const d of dist) {
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  if (min >= -1e-5 || max <= 1e-5) return [];
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    for (let k = 0; k < 3; k++) {
      const j = i + k,
        l = i + ((k + 1) % 3),
        a = index ? index.getX(j) : j,
        b = index ? index.getX(l) : l;
      if (dist[a] * dist[b] > 0 || dist[a] === dist[b]) continue;
      const q = verts[a].clone().lerp(verts[b], dist[a] / (dist[a] - dist[b]));
      points.push(new T.Vector2(q.dot(e.along), q.y));
    }
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (pts: T.Vector2[]) => {
    const chain: T.Vector2[] = [];
    for (const q of pts) {
      while (chain.length > 1) {
        const a = chain[chain.length - 2],
          b = chain[chain.length - 1];
        if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 1e-6) break;
        chain.pop();
      }
      chain.push(q);
    }
    chain.pop();
    return chain;
  };
  let hull = half(points).concat(half(points.reverse()));
  for (const end of [0, e.length]) {
    const next: T.Vector2[] = [];
    let prev = hull[hull.length - 1];
    for (const q of hull) {
      if ((prev.x - end) * (q.x - end) < 0) next.push(prev.clone().lerp(q, (end - prev.x) / (q.x - prev.x)));
      if (end === 0 ? q.x >= end : q.x <= end) next.push(q);
      prev = q;
    }
    hull = next;
  }
  return hull.map((q) => e.a.clone().addScaledVector(e.along, q.x).setY(q.y));
}

// Chisel the cut face into shallow tetrahedral facets. The outside perimeter
// stays exactly on the clipping plane so no cracks open at the UV seam.
function capGeometry(source: T.BufferGeometry, c: RiftCast) {
  const vertices: number[] = [];
  for (const edge of edges(c)) {
    const corners = section(source, edge);
    if (corners.length < 3) continue;
    const loop: T.Vector3[] = [];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i],
        b = corners[(i + 1) % corners.length];
      const count = Math.min(32, Math.ceil(a.distanceTo(b) / 0.36));
      for (let j = 0; j < count; j++) loop.push(a.clone().lerp(b, j / count));
    }
    if (loop.length < 3) continue;
    const center = loop.reduce((a, q) => a.add(q), new T.Vector3()).multiplyScalar(1 / loop.length);
    const amplitude = Math.min(0.46, 0.24 * new T.Box3().setFromPoints(corners).getSize(new T.Vector3()).length());
    const inner = loop.map((p, i) => {
      const t = Math.sin(p.x * 13.17 + p.y * 8.37 + p.z * 3.51 + i * 1.79);
      const tooth = 0.52 + 0.31 * t + 0.16 * Math.cos(p.y * 4.6 + p.z * 2.1 + p.x);
      return p
        .clone()
        .lerp(center, Math.min(0.28, 0.1 / Math.max(0.001, center.distanceTo(p))))
        .addScaledVector(edge.normal, amplitude * tooth);
    });
    center.addScaledVector(edge.normal, amplitude * 0.5);
    const tri = (a: T.Vector3, b: T.Vector3, d: T.Vector3) =>
      vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      tri(loop[i], loop[j], inner[i]);
      tri(inner[i], loop[j], inner[j]);
      tri(inner[i], inner[j], center);
    }
  }
  if (!vertices.length) return;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

export function cutSolid(source: T.BufferGeometry, cuts: RiftCast[]) {
  const outer = cutFloor(source, cuts);
  const count = outer.getAttribute('position').count;
  if (!count) return outer;
  const caps: T.BufferGeometry[] = [];
  for (const c of cuts) {
    let cap = capGeometry(source, c);
    if (!cap) continue;
    if (cuts.length > 1) {
      const trimmed = cutFloor(
        cap,
        cuts.filter((o) => o !== c),
      );
      cap.dispose();
      cap = trimmed;
    }
    caps.push(cap);
  }
  const total = caps.reduce((n, g) => n + g.getAttribute('position').count, count);
  if (total !== count) {
    for (const key of ['position', 'normal', 'uv']) {
      const attr = outer.getAttribute(key);
      const values = new Float32Array(total * attr.itemSize);
      values.set(attr.array);
      let offset = attr.array.length;
      for (const cap of caps) {
        const src = cap.getAttribute(key);
        if (src) values.set(src.array, offset);
        offset += cap.getAttribute('position').count * attr.itemSize;
      }
      outer.setAttribute(key, new T.BufferAttribute(values, attr.itemSize));
    }
  }
  for (const cap of caps) cap.dispose();
  // Signed distance to the freshly exposed edge, interpolated across each
  // original face. The material adds a cracked scorch band without changing UVs.
  const positions = outer.getAttribute('position');
  const distance = new Float32Array(total);
  for (let i = 0; i < count; i++) {
    const x = positions.getX(i),
      z = positions.getZ(i);
    let nearest = Infinity;
    for (const c of cuts) {
      const d = (x - c.x) * c.dx + (z - c.z) * c.dz - riftStart;
      const side = (z - c.z) * c.dx - (x - c.x) * c.dz;
      nearest = Math.min(nearest, Math.max(-d, d - c.length, Math.abs(side) - riftWidth(c, d, side)));
    }
    distance[i] = Math.max(0, nearest);
  }
  outer.setAttribute('scarDistance', new T.BufferAttribute(distance, 1));
  outer.addGroup(0, count, 0);
  if (total > count) outer.addGroup(count, total - count, 1);
  return outer;
}

// cutFloor already splits faces at each opening. When gravity drops just one
// side, strip its triangles from BOTH the visible surface and the trimesh.
// The nearest boundary also assigns the raised facets on the edge of the cut.
function distanceToArea(x: number, z: number, area: MultiPolygon) {
  let nearest = Infinity;
  for (const region of area) {
    let inside = false;
    for (const loop of region)
      for (let i = 0; i < loop.length; i++) {
        const [a, b] = loop[i],
          [u, v] = loop[(i + 1) % loop.length],
          dx = u - a,
          dz = v - b;
        if (b > z !== v > z && x < a + ((z - b) * dx) / dz) inside = !inside;
        const t = T.MathUtils.clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        nearest = Math.min(nearest, (x - a - dx * t) ** 2 + (z - b - dz * t) ** 2);
      }
    if (inside) return 0;
  }
  return nearest;
}
function detach(geo: T.BufferGeometry, part: Break) {
  if (!part.detached || !part.supported) return;
  const pos = geo.getAttribute('position');
  const groups = geo.groups.slice();
  geo.clearGroups();
  const index: number[] = [];
  for (const { start, count, materialIndex } of groups) {
    const first = index.length;
    for (let i = start; i < start + count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      if (distanceToArea(x, z, part.supported) <= distanceToArea(x, z, part.detached)) index.push(i, i + 1, i + 2);
    }
    if (index.length > first) geo.addGroup(first, index.length - first, materialIndex);
  }
  geo.setIndex(index);
  const b = new T.Box3(),
    v = new T.Vector3();
  for (const i of index) b.expandByPoint(v.fromBufferAttribute(pos, i));
  geo.boundingBox = b;
}

type Remnant = { key: string; group: T.Group; releaseColliders: () => void; dispose: () => void };
export class RiftRemnants {
  private pieces = new Map<T.Object3D, Remnant>();
  private owners = new Map<number, string>();
  ownerOf(handle: number) {
    return this.owners.get(handle);
  }
  separated(part: Break) {
    // Invert the triangle selection of a bridge split by a cut. Keep the
    // supported surface in its original place and move only the loose side.
    return this.create({ ...part, solid: false, detached: part.supported, supported: part.detached }, 'fall-only');
  }
  constructor(private g: any) {}
  canBreak(obj: T.Object3D, id: string) {
    const old = this.pieces.get(obj);
    return !!old && !old.key.split(',').includes(id);
  }
  // Transfer the *cut* surface to the falling assembly. Its old static body
  // must vanish now, while geometry and materials live until the shatter.
  takeForFall(obj: T.Object3D) {
    const piece = this.pieces.get(obj);
    if (!piece) return;
    this.pieces.delete(obj);
    piece.releaseColliders();
    return piece;
  }
  reconcile(parts: Break[]) {
    const keep = new Set<T.Object3D>();
    for (const part of parts) {
      if (!part.remain?.length) continue;
      const obj = part.object;
      const key =
        part.remain.map((c) => c.id).join(',') + (part.detached ? ',' + JSON.stringify(part.detached) : '');
      keep.add(obj);
      const old = this.pieces.get(obj);
      if (old?.key === key) continue;
      old?.dispose();
      this.pieces.set(obj, this.create(part, key));
    }
    for (const [obj, piece] of this.pieces)
      if (!keep.has(obj)) {
        piece.dispose();
        this.pieces.delete(obj);
      }
  }
  private create(part: Break, key: string): Remnant {
    const obj = part.object,
      group = new T.Group();
    const release: (() => void)[] = [];
    const colliders: (() => void)[] = [];
    const releaseColliders = () => {
      for (const remove of colliders.splice(0)) remove();
    };
    group.name = 'RIFT · restos de construcción';
    group.userData.ignorePlacementRaycast = true;
    obj.updateWorldMatrix(true, true);
    const add = (mesh: T.Mesh) => {
      if (!mesh.isMesh || !mesh.geometry?.getAttribute('position') || (mesh as T.InstancedMesh).isInstancedMesh)
        return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat || !mat.visible || mat.opacity === 0) return;
      const source = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const geo = cutSolid(source, part.remain!);
      source.dispose();
      detach(geo, part);
      if (!(geo.index?.count ?? geo.getAttribute('position').count)) {
        geo.dispose();
        return;
      }
      const color = (mat as T.MeshStandardMaterial).color?.clone() ?? new T.Color(0xb59679);
      const face = rubbleMaterial(color.lerp(new T.Color(0x754330), 0.52).multiplyScalar(0.42));
      let exterior = mat;
      if (
        (mat as T.MeshStandardMaterial).isMeshStandardMaterial ||
        (mat as T.MeshBasicMaterial).isMeshBasicMaterial
      ) {
        exterior = mat.clone();
        const previous = mat.onBeforeCompile;
        exterior.customProgramCacheKey = () => mat.customProgramCacheKey() + '-rift-edge';
        exterior.onBeforeCompile = (shader, renderer) => {
          previous.call(exterior, shader, renderer);
          shader.vertexShader =
            'attribute float scarDistance; varying vec4 vFracture;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `
            #include <begin_vertex>
            vFracture=vec4(position,scarDistance);`,
            );
          shader.fragmentShader =
            'varying vec4 vFracture;\n' +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              `
            #include <color_fragment>
            vec3 f=vFracture.xyz;
            float layer=sin(6.*f.y+2.*sin(4.*f.x+f.z*2.)+sin(10.*f.y+f.x));
            float noise=sin(31.*f.y+19.*f.x+17.*f.z)*sin(16.*f.y-f.z*23.);
            float edge=vFracture.w+.085*layer+.035*noise;
            float burn=1.-smoothstep(.04,.47,edge);
            float split=1.-smoothstep(.014,.088,abs(layer+noise*.12));
            float fracture=max(burn,split*(1.-smoothstep(.22,1.1,edge)));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.023,.015)*(1.+.51*noise),fracture*.91);
          `,
            );
        };
        release.push(() => exterior.dispose());
      }
      const piece = new T.Mesh(geo, [exterior, face]);
      piece.castShadow = mesh.castShadow;
      piece.receiveShadow = true;
      piece.userData.ignorePlacementRaycast = true;
      group.add(piece);
      const collider = part.solid && meshCollider(this.g, geo);
      if (collider) {
        if (obj.userData.uuid) this.owners.set(collider.handle, obj.userData.uuid);
        colliders.push(() => {
          this.owners.delete(collider.handle);
          if (collider.isValid()) this.g.world.removeCollider(collider, true);
        });
      }
      release.push(() => {
        geo.dispose();
        face.dispose();
      });
    };
    if ((obj as T.Mesh).isMesh) add(obj as T.Mesh);
    else
      for (const child of obj.children)
        child.traverseVisible((node) => {
          if (
            (node as T.Mesh).isMesh &&
            !node.userData.ignorePlacementRaycast &&
            !node.userData.isEditableMapObject
          )
            add(node as T.Mesh);
        });
    this.g.sceneManager.scene.add(group);
    return {
      key,
      group,
      releaseColliders,
      dispose: () => {
        releaseColliders();
        group.removeFromParent();
        for (const fn of release) fn();
      },
    };
  }
}
