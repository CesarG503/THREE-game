import clipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping';
import * as T from 'three';
import { bankSteps, riftPoint, riftWidth, type RiftCast } from '../../../server/shared/rift';

// One footprint for clipping, exposed ground and the collider.
export function footprint(c: RiftCast, scale = 1): Polygon {
  if (c.destruction === 2) {
    const n = bankSteps(c);
    const bank = (i: number, side: number): Pair => {
      const d = (c.length * i) / n;
      const { x, z } = riftPoint(
        c,
        c.round ? c.length * 0.5 + (d - c.length * 0.5) * scale : d,
        side * riftWidth(c, d, side) * scale,
      );
      return [x, z];
    };
    const outline: Pair[] = [];
    for (let i = 0; i <= n; i++) outline.push(bank(i, -1));
    for (let i = c.round ? n - 1 : n; i >= (c.round ? 1 : 0); i--) outline.push(bank(i, 1));
    return [outline];
  }
  if (c.round) {
    const r = c.width / 2;
    return [
      Array.from({ length: 24 }, (_, i): Pair => {
        const a = (i * Math.PI) / 12,
          p = riftPoint(c, r + r * scale * Math.cos(a), r * scale * Math.sin(a));
        return [p.x, p.z];
      }),
    ];
  }
  const taper = Math.min(c.length * 0.5, c.width * 0.38);
  const at = (d: number, s: number): Pair => {
    const { x, z } = riftPoint(c, d, s * riftWidth(c, d) * scale);
    return [x, z];
  };
  const ds = [0, taper, c.length - taper, c.length];
  return [[...ds.map((d) => at(d, -1)), ...ds.reverse().map((d) => at(d, 1))]];
}

function rect(x: number, z: number, x1: number, z1: number): Polygon {
  return [
    [
      [x, z],
      [x1, z],
      [x1, z1],
      [x, z1],
    ],
  ];
}
// Shared by the decorative banks and the settled collision bodies. Respect
// clipped corners of custom map tiles, too.
export function groundBounds(game: any) {
  const terrain = game.proceduralTerrain;
  const map = game.environmentConfig;
  if (terrain?.settings.enabled) {
    const b = terrain.bounds;
    return (x: number, z: number) => !b || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  }
  if (!map) return () => true;
  const halfX = (map.mapSizeX || 100) / 2,
    halfZ = (map.mapSizeZ || 100) / 2;
  if (map.shapeType === 'circle') return (x: number, z: number) => Math.hypot(x, z) <= halfX;
  if (map.shapeType !== 'custom')
    return (x: number, z: number) => Math.abs(x) <= halfX && Math.abs(z) <= halfZ;
  const grid = new Set(map.customGrid),
    size = map.customCellSize || 10;
  return (x: number, z: number) => {
    const i = Math.round(x / size),
      j = Math.round(z / size),
      key = i + ',' + j;
    if (!grid.has(key)) return false;
    const dx = x - i * size,
      dz = z - j * size;
    switch (map.customGridShapes?.[key]) {
      case 'ne':
        return dz <= dx;
      case 'se':
        return dz >= -dx;
      case 'sw':
        return dz >= dx;
      case 'nw':
        return dz <= -dx;
      default:
        return true;
    }
  };
}
function limits(game: any, shape: Polygon): MultiPolygon {
  const e = game.environmentConfig;
  const t = game.proceduralTerrain;
  if (t.settings.enabled) {
    const b = t.bounds;
    return b ? clipping.intersection(shape, rect(b.minX, b.minZ, b.maxX, b.maxZ)) : clipping.union(shape);
  }
  const x = (e.mapSizeX || 100) / 2,
    z = (e.mapSizeZ || 100) / 2;
  if (e.shapeType === 'circle') {
    return clipping.intersection(shape, [
      Array.from(
        { length: 64 },
        (_, i): Pair => [x * Math.sin((i * Math.PI) / 32), x * Math.cos((i * Math.PI) / 32)],
      ),
    ]);
  }
  if (e.shapeType !== 'custom') return clipping.intersection(shape, rect(-x, -z, x, z));
  const grid = new Set(e.customGrid),
    size = e.customCellSize || 10,
    h = size * 0.5;
  const xs = shape[0].map((pt) => pt[0]),
    zs = shape[0].map((pt) => pt[1]);
  const cells: Polygon[] = [];
  const missing: Record<string, number> = { ne: 3, se: 0, sw: 1, nw: 2 };
  const right = Math.floor((Math.max(...xs) + h) / size),
    bottom = Math.floor((Math.max(...zs) + h) / size);
  for (let i = Math.ceil((Math.min(...xs) - h) / size); i <= right; i++)
    for (let j = Math.ceil((Math.min(...zs) - h) / size); j <= bottom; j++) {
      const key = i + ',' + j;
      if (!grid.has(key)) continue;
      const cell = rect(i * size - h, j * size - h, i * size + h, j * size + h);
      const skip = missing[e.customGridShapes?.[key]];
      if (skip != null) cell[0].splice(skip, 1);
      cells.push(cell);
    }
  return cells.length ? clipping.intersection(shape, clipping.union(cells[0], ...cells.slice(1))) : [];
}
function join(shapes: MultiPolygon[]): MultiPolygon {
  if (!shapes.length) return [];
  return clipping.union(shapes[0], ...shapes.slice(1));
}
export function triangles(polygon: Polygon, emit: (a: Pair, b: Pair, c: Pair) => void) {
  const rings = polygon.map((r) => r.slice(0, -1).map(([x, z]) => new T.Vector2(x, z)));
  const faces = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
  const points = rings.flat().map((v) => v.toArray() as Pair);
  for (const [a, b, c] of faces) emit(points[a], points[c], points[b]);
}
// Synchronous callers (painting, RIFT, late joins) use the identical algorithm.
export function finish<T>(work: Generator<void, T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
export function basin(g: any, cuts: RiftCast[]) {
  return finish(prepareBasin(g, cuts));
}
export function* prepareBasin(g: any, cuts: RiftCast[]) {
  const procedural = g.proceduralTerrain.settings.enabled;
  const footprints: { c: RiftCast; area: MultiPolygon }[] = [];
  if (!procedural)
    for (const c of cuts) {
      const area = limits(g, footprint(c));
      if (area.length) footprints.push({ c, area });
      yield;
    }
  const walls: { top: number; bottom: number; outline: MultiPolygon; floor: MultiPolygon }[] = [];
  // Deeper cuts add a step below the shallower floor.
  if (!procedural) {
    const depths = [...new Set(footprints.map((f) => f.c.depth))].sort((a, b) => b - a);
    let deeper: MultiPolygon = [];
    for (const [i, depth] of depths.entries()) {
      const band = footprints.filter((f) => f.c.depth === depth).map((f) => f.area);
      const current = band.length === 1 ? band[0] : join(band);
      const outline = deeper.length ? clipping.union(current, deeper) : current;
      walls.push({
        top: -(depths[i + 1] ?? 0),
        bottom: -depth,
        outline,
        floor: deeper.length ? clipping.difference(current, deeper) : outline,
      });
      deeper = outline;
      yield;
    }
  }
  return { walls };
}
