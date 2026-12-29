import { basin, triangles } from './RiftBasin';
import { rubbleMaterial } from './RiftSurface';
import * as T from 'three';
import { riftPoint, riftWidth, riftStart, type RiftCast } from '../../../server/shared/rift';
import { meshCollider } from './RiftGround';

type Point = [number, number, number];
function buffer(positions: number[], idx: number[]) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(idx);
  return geo;
}
export function makeChannel(g: any, input: RiftCast | RiftCast[]) {
  const cuts = Array.isArray(input) ? input : [input];
  const { walls } = basin(g, cuts);
  const terrain = g.proceduralTerrain,
    procedural = terrain.settings.enabled;
  const root = new T.Group();
  root.name = 'RIFT · cauce';
  const e = g.environmentConfig,
    cell = e.customCellSize || 10;
  const grid = e.shapeType === 'custom' ? new Set(e.customGrid) : null;
  const inMap = (x: number, z: number) => {
    if (procedural) {
      const b = terrain.bounds;
      return !b || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
    }
    if (grid) return grid.has(Math.round(x / cell) + ',' + Math.round(z / cell));
    if (e.shapeType === 'circle') return Math.hypot(x, z) <= (e.mapSizeX || 100) / 2;
    return Math.abs(x) <= (e.mapSizeX || 100) / 2 && Math.abs(z) <= (e.mapSizeZ || 100) / 2;
  };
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
  const pieces = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    rubbleMaterial(0xffffff),
    cuts.reduce((sum, c) => sum + (c.destruction === 2 ? 8 : 2) * Math.ceil(c.length * 1.6), 0),
  );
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
        if (c.destruction !== 2) continue;
        // Batched scree on the top rim and down inside the crater. No rigid bodies.
        for (let j = 0; j < 3; j++) {
          const k = (i + side * 13) * 6.73 + j * 61.41;
          const s = 0.06 + 0.34 * Math.pow(0.5 + 0.5 * Math.sin(k), 2);
          const offset =
            j === 0 ? 0.62 + s + variation * 1.4 : -(0.48 + Math.abs(Math.sin(k * 2.71)) * c.width * 0.22);
          const p = riftPoint(c, d + 0.3 * Math.cos(k), side * (riftWidth(c, d, side) + offset));
          if (!inMap(p.x, p.z) || occupied(p.x, p.z, 0)) continue;
          const y = procedural ? land(p.x, p.z) : offset < 0 ? -c.depth : 0;
          block.position.set(p.x, y + s * 0.25, p.z);
          block.rotation.set(k, k * 0.23, k * 7.1);
          block.scale.set(s * (1 + variation), s * 0.58, s * 0.92);
          block.updateMatrix();
          pieces.setMatrixAt(count, block.matrix);
          pieces.setColorAt(
            count++,
            new T.Color(j === 0 ? 0x624339 : 0x493939).multiplyScalar(0.75 + 0.46 * Math.sin(k)),
          );
        }
      }
  }
  if (count) {
    pieces.count = count;
    pieces.receiveShadow = true;
    root.add(pieces);
  } else {
    pieces.geometry.dispose();
    pieces.material.dispose();
    pieces.dispose();
  }
  let collider: ReturnType<typeof meshCollider>;
  if (pos.length) {
    const geo = buffer(pos, idx);
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const rock = new T.Mesh(geo, rubbleMaterial(0xffffff, true));
    rock.receiveShadow = true;
    root.add(rock);
    collider = meshCollider(g, geo);
  }
  root.traverse((m) => {
    m.userData.ignorePlacementRaycast = true;
    m.raycast = () => {};
  });
  g.sceneManager.scene.add(root);
  return () => {
    if (collider?.isValid()) g.world.removeCollider(collider, true);
    root.removeFromParent();
    root.children.forEach((obj: T.Mesh) => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      obj.geometry.dispose();
      (obj.material as T.Material).dispose();
    });
  };
}
