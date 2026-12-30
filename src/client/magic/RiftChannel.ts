import { terrainSurfaceSampler } from '../terrain/TerrainVolume';
import { prepareBasin, triangles, groundBounds, finish } from './RiftBasin';
import { rubbleMaterial } from './RiftSurface';
import * as T from 'three';
import { riftPoint, riftWidth, riftStart, type RiftCast } from '../../../server/shared/rift';
import { colliderShape } from './RiftGround';

type Point = [number, number, number];
function buffer(positions: number[], idx: number[]) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(idx);
  return geo;
}
export function flatSurface(cuts: RiftCast[], x: number, z: number) {
  let y = 0;
  for (const cut of cuts) {
    const along = (x - cut.x) * cut.dx + (z - cut.z) * cut.dz - riftStart;
    const side = (z - cut.z) * cut.dx - (x - cut.x) * cut.dz;
    if (along > 0 && along < cut.length && Math.abs(side) < riftWidth(cut, along, side))
      y = Math.min(y, -cut.depth);
  }
  return y;
}
// The crater and its replacement share the same PBR programs. A discarded
// preview releases geometry, never the materials still used by the world.
export class ChannelMaterials {
  readonly pieces = rubbleMaterial(0xffffff);
  readonly walls = rubbleMaterial(0xffffff, true);
  dispose() {
    this.pieces.dispose();
    this.walls.dispose();
  }
}
export function makeChannel(g: any, input: RiftCast | RiftCast[], materials?: ChannelMaterials) {
  return finish(
    prepareChannel(g, Array.isArray(input) ? input : [input], g.proceduralTerrain, materials),
  ).attach();
}
export function* prepareChannel(
  g: any,
  cuts: RiftCast[],
  terrain = g.proceduralTerrain,
  materials?: ChannelMaterials,
) {
  const { walls } = yield* prepareBasin(g, cuts);
  const procedural = terrain.settings.enabled;
  yield;
  const root = new T.Group();
  root.name = 'RIFT · cauce';
  const inMap = groundBounds(g);
  const land = (x: number, z: number) => {
    if (!procedural) return 0;
    const p = terrain.field.sample(x, z);
    return p.height + p.fracture;
  };
  const pos: number[] = [],
    colors: number[] = [],
    idx: number[] = [];
  function quad(out: number[], ids: number[], corners: Point[], shade: number) {
    const base = out.length / 3;
    for (const pt of corners) {
      out.push(...pt);
      if (out === pos) colors.push(shade * 1.12, shade * 0.85, shade * 0.71);
    }
    ids.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // Triangulate each horizontal layer once, including holes (intact islands).
  for (const layer of walls) {
    const { top, bottom } = layer;
    for (const floor of layer.floor)
      triangles(floor, (a, b, c) => {
        for (const [x, z] of [a, b, c]) {
          idx.push(pos.length / 3);
          pos.push(x, bottom, z);
          colors.push(0.094, 0.061, 0.045);
        }
      });
    const rows = Math.max(1, Math.ceil((top - bottom) / 1.5));
    for (const polygon of layer.outline)
      for (const ring of polygon) {
        for (let j = 1; j < ring.length; j++) {
          if (j % 24 === 1) yield;
          const [x, z] = ring[j - 1],
            dx = ring[j][0] - x,
            dz = ring[j][1] - z;
          const len = Math.hypot(dx, dz);
          if (len < 0.000001) continue;
          const steps = Math.ceil(len / 0.86);
          const at = (i: number, row: number): Point => {
            const t = i / steps,
              f = row / rows;
            const u = x + dx * t,
              v = z + dz * t;
            // Endpoints of adjacent panels and the horizontal seams stay welded.
            const k = Math.sin(u * 8.33 + v * 13.1 + row * 2.46);
            const amp =
              i === 0 || i === steps || !row || row === rows ? 0 : Math.sin(Math.PI * f) * (0.26 + 0.22 * k);
            return [
              u - (dz * amp) / len,
              T.MathUtils.lerp(top, bottom, f) + amp * 0.54 * k,
              v + (dx * amp) / len,
            ];
          };
          for (let i = 0; i < steps; i++)
            for (let r = 0; r < rows; r++) {
              const shade =
                0.13 +
                0.052 * Math.sin(x * 0.92 + z * 0.5 + i * 1.7 + r * 4.2) +
                0.06 * Math.exp((top - ((top - bottom) * r) / rows) * 0.23) +
                0.034 * Math.sin(r * 12.14 + x + i * 0.62);
              quad(pos, idx, [at(i, r), at(i + 1, r), at(i + 1, r + 1), at(i, r + 1)], shade);
            }
        }
      }
  }
  // A scorched groove wraps the union, including islands. Only the outer
  // perimeter receives a berm, so a crossing never grows an internal ridge.
  const perimeter = walls.at(-1);
  if (perimeter) {
    const height = Math.min(0.18, -perimeter.bottom * 0.23);
    for (const polygon of perimeter.outline)
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          if (i % 24 === 1) yield;
          const [x, z] = ring[i - 1],
            dx = ring[i][0] - x,
            dz = ring[i][1] - z,
            len = Math.hypot(dx, dz);
          if (len < 0.0001) continue;
          const steps = Math.ceil(len / 0.58);
          const bank = (n: number): Point[] => {
            const a = x + (dx * n) / steps,
              b = z + (dz * n) / steps;
            const jitter = 0.6 + 0.23 * Math.sin(a * 3.1 + b * 2.3) + 0.17 * Math.sin(b * 6.5 - a * 4.3);
            return [
              [0, 0.006],
              [0.11, height * 0.21],
              [0.23, 0.008],
              [0.52, height * jitter + 0.016],
              [0.9 + jitter * 0.5, 0.004],
            ].map(([w, y]) => [a + (dz * w) / len, y, b - (dx * w) / len] as Point);
          };
          let last = bank(0);
          for (let n = 1; n <= steps; n++) {
            const next = bank(n);
            for (let j = 0; j < 4; j++) {
              const pts = [last[j], last[j + 1], next[j + 1], next[j]];
              if (pts.every(([u, , v]) => inMap(u, v))) quad(pos, idx, pts, [0.043, 0.027, 0.092, 0.138][j]);
            }
            last = next;
          }
        }
      }
  }
  // Rock ledges are decorative and share one draw, including on flat ground.
  // Clusters combine dust, chips, slabs and isolated boulders. Cap the
  // contribution of a single long trench regardless of its length.
  const extra = (c: RiftCast) =>
    c.destruction === 2
      ? Math.min(680, Math.floor((c.scree ?? 100) * 0.01 * (42 + 5.8 * c.length + 2.1 * c.width)))
      : 0;
  // The second layer sits outside the break in scattered fans. Both
  // decorative layers share the same geometry, material and draw call.
  const bankCount = (c: RiftCast) =>
    c.destruction === 2
      ? Math.min(320, Math.round(c.rocks.bank * 0.01 * (36 + 2.7 * c.length + 1.2 * c.width)))
      : 0;
  const sample = procedural ? terrainSurfaceSampler(terrain.field, terrain.bounds) : null;
  const pieces = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    materials?.pieces ?? rubbleMaterial(0xffffff),
    cuts.reduce((sum, c) => sum + extra(c) + bankCount(c) + 2 * Math.ceil(c.length * 1.6), 0),
  );
  // The pieces have never reached the renderer before attach. Only release
  // GPU resources for a complete plan that was handed to the shader warmup.
  const block = new T.Object3D();
  let count = 0;
  // Coincident casts share a single decorative rim.
  const rims = new Map<string, RiftCast>();
  for (const c of cuts) {
    const key = [c.x, c.z, c.dx, c.dz, c.width, c.length].join(',');
    if (!rims.has(key) || rims.get(key)!.depth < c.depth) rims.set(key, c);
  }
  const distinct = [...rims.values()];
  for (const c of distinct) {
    const occupied = (x: number, z: number, pad: number) =>
      distinct.some((other) => {
        if (c === other) return false;
        const d = (x - other.x) * other.dx + (z - other.z) * other.dz - riftStart;
        const side = (z - other.z) * other.dx - (x - other.x) * other.dz;
        return d >= -pad && d <= other.length + pad && Math.abs(side) <= riftWidth(other, d, side) + pad;
      });
    const sections = Math.ceil(c.length * 1.6);
    // Broken strata sit just inside the lip. Sample once and batch all visible faces.
    for (let i = 0; i < sections; i++)
      for (const side of [-1, 1]) {
        if (i % 24 === 0 && side === -1) yield;
        const d = ((i + 0.5) * c.length) / sections;
        if (d < 1.4 || c.length - d < 1.4) continue;
        const variation = Math.sin((i + 31 * side) * 3.89 + c.x) * 0.5 + 0.5;
        if (variation < (procedural ? 0.13 : 0.28)) continue;
        const lip = riftPoint(
          c,
          d,
          side * (riftWidth(c, d, side) - (procedural ? 0.72 : 0.08) + 0.34 * variation),
        );
        if (!inMap(lip.x, lip.z) || occupied(lip.x, lip.z, 1.4)) continue;
        const floor = land(lip.x, lip.z);
        const h = Math.min(c.depth * 0.47, procedural ? 1.7 + variation * 4 : 0.85 + 1.85 * variation);
        block.position.set(
          lip.x,
          floor - h * (procedural ? 1 : 0.81) + Math.min(0.21, c.depth * 0.15) * variation,
          lip.z,
        );
        block.rotation.set(
          0.26 * Math.sin(i * 2.89),
          Math.atan2(c.dx, c.dz) + 0.3 * variation,
          side * (0.08 + 0.15 * Math.cos(i * 4.35)),
          'YXZ',
        );
        const size = Math.min(1, 0.13 + c.depth * 0.45);
        block.scale.set((0.61 + 0.57 * variation) * size, h, (0.72 + Math.cos(i) * 0.33) * size);
        block.updateMatrix();
        pieces.setMatrixAt(count, block.matrix);
        pieces.setColorAt(count++, new T.Color(0x655450).multiplyScalar(0.62 + 0.79 * variation));
      }
    const original = extra(c),
      amount = original + bankCount(c);
    if (!amount) continue;
    let seed = 0x1f317;
    for (const ch of c.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    const bankSeed = seed ^ 0x7e3af12;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const tone = new T.Color();
    let d = 0,
      across = 0;
    for (let i = 0; i < amount; i++) {
      if (i % 48 === 0) yield;
      // Changing the inner density must not reshuffle the outer bank.
      if (i === original) seed = bankSeed;
      const outer = i >= original;
      const j = (outer ? i - original : i) % 5;
      const shape = c.rocks;
      if (!j) {
        d = random() * c.length;
        const side = random() < 0.5 ? -1 : 1;
        const w = riftWidth(c, d, side);
        across =
          side *
          (outer
            ? w + 0.35 + Math.sqrt(random()) * shape.scatter
            : random() < 0.52
              ? w + 0.24 + Math.pow(random(), 1.6) * shape.scatter
              : random() * w);
      }
      const p = riftPoint(c, d + (random() - 0.5) * 2.7, across + (random() - 0.5) * 2.3);
      const large = random(),
        aspect = random(),
        rot = random() * Math.PI * 2,
        shade = random();
      if (!inMap(p.x, p.z)) continue;
      const y = sample ? sample(p.x, p.z).height : flatSurface(cuts, p.x, p.z);
      const r =
        (outer
          ? j
            ? 0.07 + large ** 2 * 0.36
            : 0.36 + large ** 2 * 0.62
          : j === 0
            ? 0.23 + large ** 2 * 0.63
            : 0.044 + large ** 3 * 0.29) *
        Math.min(1, 0.45 + c.depth * 0.42) *
        (outer ? shape.outerSize * 0.01 : 1) *
        shape.chips *
        0.01;
      const h = (r * (0.33 + shade * 0.44) * shape.thickness) / 65;
      block.position.set(p.x, y + h * (0.5 - 0.005 * shape.embed), p.z);
      block.rotation.set(0.52 * (shade - 0.5), rot, 0.8 * (aspect - 0.5), 'YXZ');
      block.scale.set(r * (0.86 + 0.54 * aspect), h, (r * (0.62 + large * 0.52) * shape.breadth) / 85);
      block.updateMatrix();
      pieces.setMatrixAt(count, block.matrix);
      pieces.setColorAt(
        count++,
        tone
          .set(outer ? (j ? 0x92715b : 0x74574a) : j ? 0x795749 : 0x584743)
          .multiplyScalar(0.52 + shade * 0.96),
      );
    }
  }
  if (count) {
    pieces.count = count;
    pieces.receiveShadow = true;
    root.add(pieces);
  } else {
    pieces.geometry.dispose();
    if (!materials) pieces.material.dispose();
    pieces.dispose();
  }
  pieces.userData.riftDecoration = true;
  let shape: ReturnType<typeof colliderShape>;
  let collider: import('@dimforge/rapier3d-compat').Collider | undefined;
  if (pos.length) {
    const geo = buffer(pos, idx);
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const rock = new T.Mesh(geo, materials?.walls ?? rubbleMaterial(0xffffff, true));
    rock.receiveShadow = true;
    root.add(rock);
    rock.userData.riftWalls = () => collider;
    shape = colliderShape(geo);
  }
  root.traverse((m) => {
    m.userData.ignorePlacementRaycast = true;
    m.raycast = () => {};
  });
  const dispose = () => {
    if (collider?.isValid()) g.world.removeCollider(collider, true);
    root.removeFromParent();
    root.children.forEach((obj: T.Mesh) => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      obj.geometry.dispose();
      if (!materials) (obj.material as T.Material).dispose();
    });
  };
  return {
    root,
    dispose,
    attach() {
      if (shape) collider = g.world.createCollider(shape);
      g.sceneManager.scene.add(root);
      return dispose;
    },
  };
}
export type PreparedChannel = ReturnType<typeof prepareChannel> extends Generator<void, infer V> ? V : never;
