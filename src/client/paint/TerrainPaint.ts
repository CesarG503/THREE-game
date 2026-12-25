import * as THREE from "three";
import type { ProceduralTerrain } from "../terrain/ProceduralTerrain";
import { tileSize, type Tile } from "../../../server/shared/PaintGrid";

// Reuse the exact land triangles. The UV clip keeps triangles spanning
// several tiles from stretching the last texel across a neighbouring tile.
export function terrainPatch(terrain: ProceduralTerrain, t: Tile) {
  const x = t.x * tileSize,
    z = t.z * tileSize;
  const step = terrain.settings.chunkSize / terrain.settings.resolution;
  const points: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const size = terrain.settings.chunkSize;
  for (let cx = Math.floor(x / size); cx < Math.ceil((x + tileSize) / size); cx++) {
    for (let cz = Math.floor(z / size); cz < Math.ceil((z + tileSize) / size); cz++) {
      const chunk = terrain.chunks.get(cx + "," + cz);
      if (!chunk) continue;
      const attr = chunk.mesh.geometry.getAttribute("position");
      const x0 = attr.getX(0),
        z0 = attr.getZ(0);
      // Partial sectors at map borders may have fewer columns than rows.
      let columns = 1;
      while (columns < attr.count && attr.getZ(columns) === z0) columns++;
      const rows = attr.count / columns;
      const startI = Math.max(0, Math.floor((x - x0) / step) - 1),
        startJ = Math.max(0, Math.floor((z - z0) / step) - 1);
      const endI = Math.min(columns - 1, Math.ceil((x + tileSize - x0) / step) + 1);
      const endJ = Math.min(rows - 1, Math.ceil((z + tileSize - z0) / step) + 1);
      for (let j = startJ; j <= endJ; j++)
        for (let i = startI; i <= endI; i++) {
          const k = i + j * columns,
            px = attr.getX(k) - x,
            pz = attr.getZ(k) - z;
          const a = points.length / 3,
            c = a + endI - startI + 1;
          points.push(px - tileSize / 2, attr.getY(k), pz - tileSize / 2);
          uv.push(px / tileSize, 1 - pz / tileSize);
          if (i < endI && j < endJ) indices.push(a, c, a + 1, a + 1, c, c + 1);
        }
    }
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
