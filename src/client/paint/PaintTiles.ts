import { halo } from "./PaintContour";
import { wetPaint } from "./WetPaint";
import * as THREE from "three";
import { terrainPatch } from "./TerrainPaint";
import type { ProceduralTerrain } from "../terrain/ProceduralTerrain";
import { density, side, tileSize, type Tile, type PaintGrid, type Spot } from "../../../server/shared/PaintGrid";

// One texel per ownership cell. A tile is uploaded at most once per frame,
// regardless of how many overlapping shots landed in it.
const stride = side + halo * 2;
export class PaintTiles {
  private readonly geometry = new THREE.PlaneGeometry(tileSize, tileSize).rotateX(-Math.PI / 2);
  private readonly meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  private readonly dirty = new Map<string, Tile>();
  private chunks = new Map<string, THREE.Mesh>();
  private terrain: ProceduralTerrain | null = null;
  constructor(
    private scene: THREE.Scene,
    private grid: PaintGrid,
  ) {}
  private drop(key: string) {
    const mesh = this.meshes.get(key);
    if (!mesh) return;
    mesh.removeFromParent();
    if (mesh.geometry !== this.geometry) mesh.geometry.dispose();
    mesh.material.map?.dispose();
    mesh.material.dispose();
    this.meshes.delete(key);
  }
  syncTerrain(terrain: ProceduralTerrain | null, grid: PaintGrid) {
    if (!this.terrain && !terrain) return;
    if (terrain !== this.terrain) {
      this.terrain = terrain;
      this.chunks.clear();
      for (const key of this.meshes.keys()) this.drop(key);
      for (const tile of grid.tiles.values()) this.mark(tile);
    }
    if (!terrain) return;
    // Only rebuild painted patches when their underlying sector streams in/out.
    const invalidate = (key: string) => {
      const [x, z] = key.split(",").map(Number),
        scale = terrain.settings.chunkSize / tileSize;
      for (let i = Math.floor(x * scale); i < (x + 1) * scale; i++)
        for (let j = Math.floor(z * scale); j < (z + 1) * scale; j++) {
          const id = i + "," + j;
          this.drop(id);
          const tile = grid.tiles.get(id);
          if (tile) this.mark(tile);
        }
    };
    for (const key of this.chunks.keys())
      if (!terrain.chunks.has(key)) {
        this.chunks.delete(key);
        invalidate(key);
      }
    for (const [key, chunk] of terrain.chunks)
      if (this.chunks.get(key) !== chunk.mesh) {
        this.chunks.set(key, chunk.mesh);
        invalidate(key);
      }
  }
  mark = (tile: Tile, spot?: Spot) => {
    this.dirty.set(tile.x + "," + tile.z, tile);
    // Neighbours read the outer two rows. Refresh them on an edge edit only.
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        if (spot) {
          const reach = spot.radius + halo / density;
          const x = spot.x - tile.x * tileSize,
            z = spot.z - tile.z * tileSize;
          if (
            (dx < 0 && x > reach) ||
            (dx > 0 && tileSize - x > reach) ||
            (dz < 0 && z > reach) ||
            (dz > 0 && tileSize - z > reach)
          )
            continue;
        }
        const key = tile.x + dx + "," + (tile.z + dz);
        const neighbour = this.grid.tiles.get(key);
        if (neighbour && this.meshes.has(key)) this.dirty.set(key, neighbour);
      }
  };
  flush(contains: (x: number, z: number) => boolean) {
    let budget = 16;
    for (const [key, t] of this.dirty) {
      if (!budget--) break;
      this.dirty.delete(key);
      let mesh = this.meshes.get(key);
      if (!mesh && !t.cells.some((c) => c?.floor)) continue;
      if (!mesh) {
        const geometry = this.terrain ? terrainPatch(this.terrain, t) : this.geometry;
        if (!geometry) continue;
        const tex = new THREE.DataTexture(new Uint8Array(stride * stride * 4), stride, stride);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = tex.minFilter = THREE.NearestFilter;
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.45,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -3,
          toneMapped: false,
        });
        wetPaint(mat, true, !!this.terrain);
        mesh = new THREE.Mesh(geometry, mat);
        mesh.position.set((t.x + 0.5) * tileSize, 0, (t.z + 0.5) * tileSize);
        mesh.renderOrder = 1;
        mesh.name = "Territorio pintado";
        mesh.raycast = () => {};
        mesh.userData.ignoreRaycast = mesh.userData.ignorePlacementRaycast = true;
        this.meshes.set(key, mesh);
        this.scene.add(mesh);
      }
      const texture = mesh.material.map as THREE.DataTexture;
      const data = texture.image.data as Uint8Array;
      data.fill(0);
      let visible = false;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const source = dx || dz ? this.grid.tiles.get(t.x + dx + "," + (t.z + dz)) : t;
          if (!source) continue;
          const x0 = dx < 0 ? -halo : dx * side,
            z0 = dz < 0 ? -halo : dz * side;
          const x1 = x0 + (dx ? halo : side),
            z1 = z0 + (dz ? halo : side);
          for (let j = z0; j < z1; j++)
            for (let i = x0; i < x1; i++) {
              const ink = source.cells[(j - dz * side) * side + i - dx * side];
              if (!ink?.floor || !contains(t.x * side + i, t.z * side + j)) continue;
              const offset = ((side - 1 - j + halo) * stride + i + halo) * 4;
              const rgb = parseInt(ink.color.slice(1), 16);
              data[offset] = rgb >> 16;
              data[offset + 1] = (rgb >> 8) & 255;
              data[offset + 2] = rgb & 255;
              data[offset + 3] = 255;
              if (!dx && !dz) visible = true;
            }
        }
      if (visible) texture.needsUpdate = true;
      else {
        this.drop(key);
      }
    }
  }
  dispose() {
    for (const key of this.meshes.keys()) this.drop(key);
    this.chunks.clear();
    this.geometry.dispose();
    this.meshes.clear();
    this.dirty.clear();
  }
}
