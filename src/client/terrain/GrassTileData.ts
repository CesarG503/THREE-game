import { TerrainField } from './TerrainField';
import type { TerrainBounds } from './TerrainSettings';

export const GRASS_TILE_SIZE = 8;
export interface GrassTileData { roots: Float32Array; normals: Float32Array; minY: number; maxY: number }
export function grassHash(x: number, z: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Yield once per row for the cooperative fallback. Workers drain this off the render thread. */
export function* grassTileData(field: TerrainField, bounds: TerrainBounds | null, tx: number, tz: number): Generator<void, GrassTileData> {
  const s = field.settings, size = GRASS_TILE_SIZE, spacing = s.grassSpacing;
  const roots: number[] = [], normals: number[] = [];
  let minY = Infinity, maxY = -Infinity;
  const surfaceCache = new Map<string, number>();
  // Match the terrain triangles, including clipped border sectors, instead of floating above their low-resolution mesh.
  const step = s.chunkSize / s.resolution;
  const heightAt = (x: number, z: number) => {
    const key = `${x},${z}`;
    let h = surfaceCache.get(key);
    if (h === undefined) { h = field.height(x, z); surfaceCache.set(key, h); }
    return h;
  };
  for (let iz = Math.floor(tz * size / spacing); iz * spacing < (tz + 1) * size; iz++) {
    for (let ix = Math.floor(tx * size / spacing); ix * spacing < (tx + 1) * size; ix++) {
      // Each lattice cell belongs to exactly one tile, including negative coordinates.
      if (ix * spacing < tx * size || iz * spacing < tz * size) continue;
      const x = (ix + 0.15 + grassHash(ix, iz, s.seed + 11) * 0.7) * spacing;
      const z = (iz + 0.15 + grassHash(ix, iz, s.seed + 29) * 0.7) * spacing;
      if (bounds && (x < bounds.minX || x >= bounds.maxX || z < bounds.minZ || z >= bounds.maxZ)) continue;
      const x0 = Math.max(Math.floor(x / step) * step, bounds?.minX ?? -Infinity);
      const z0 = Math.max(Math.floor(z / step) * step, bounds?.minZ ?? -Infinity);
      const x1 = Math.min((Math.floor(x / step) + 1) * step, bounds?.maxX ?? Infinity);
      const z1 = Math.min((Math.floor(z / step) + 1) * step, bounds?.maxZ ?? Infinity);
      const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0);
      const a = heightAt(x0,z0), b = heightAt(x1,z0), c = heightAt(x0,z1), d = heightAt(x1,z1);
      const dx = (u + v <= 1 ? b-a : d-c) / (x1-x0), dz = (u + v <= 1 ? c-a : d-b) / (z1-z0);
      const height = u + v <= 1 ? a+(b-a)*u+(c-a)*v : d+(c-d)*(1-u)+(b-d)*(1-v);
      const sample = field.sample(x,z); sample.height = height;
      const density = field.grassDensity(x,z,Math.hypot(dx,dz),bounds,sample);
      if (density <= 0.03) continue;
      const length = Math.hypot(dx,1,dz);
      roots.push(x-tx*size,height,z-tz*size,density);
      normals.push(-dx/length,1/length,-dz/length,grassHash(ix,iz,s.seed+83));
      minY = Math.min(minY,height); maxY = Math.max(maxY,height);
    }
    yield;
  }
  return { roots: new Float32Array(roots), normals: new Float32Array(normals), minY, maxY };
}
