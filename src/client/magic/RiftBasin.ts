import clipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping';
import * as T from 'three';
import { riftPoint, riftWidth, type RiftCast } from '../../../server/shared/rift';

// Same eight half-planes as cutFloor. Use one footprint for the bed, the water and the collider.
export function footprint(c: RiftCast, scale = 1): Polygon {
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
// Associate each source with the connected water polygon containing its interior.
// Never intersect a computed union with its own inputs (coincident floating edges).
function contains(poly: Polygon, x: number, z: number) {
  let inside = false;
  for (const ring of poly)
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1],
        [bx, bz] = ring[i];
      if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
    }
  return inside;
}
function insidePoint(poly: Polygon): Pair {
  let largest = 0;
  let point = poly[0][0];
  triangles(poly, (a, b, c) => {
    const size = Math.abs((a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0]));
    if (size > largest) {
      largest = size;
      point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    }
  });
  return point;
}
export function basin(g: any, cuts: RiftCast[]) {
  const procedural = g.proceduralTerrain.settings.enabled;
  const footprints = cuts.map((c) => ({ c, area: limits(g, footprint(c)) })).filter((v) => v.area.length);
  const walls: { top: number; bottom: number; outline: MultiPolygon; floor: MultiPolygon }[] = [];
  // A deeper channel contributes only the submerged step below the shallower bed.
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
    }
  }
  const wet = footprints
    .filter((f) => f.c.cascade)
    .map(({ c, area }) => ({ c, area: procedural ? limits(g, footprint(c, 0.88)) : area }))
    .filter((w) => w.area.length);
  const merged =
    !procedural && wet.length === footprints.length && walls.length
      ? walls[walls.length - 1].outline
      : join(wet.map((w) => w.area));
  const points = merged.length > 1 ? wet.map((w) => w.area.map(insidePoint)) : [];
  const water = merged.flatMap((poly) => {
    const members =
      merged.length === 1 ? wet : wet.filter((_, i) => points[i].some(([x, z]) => contains(poly, x, z)));
    if (!members.length) return [];
    const depth = Math.min(...members.map((w) => w.c.depth));
    return [{ poly, level: -depth + Math.min(2, depth * 0.27), sources: members.map((w) => w.c) }];
  });
  return { walls, water };
}
