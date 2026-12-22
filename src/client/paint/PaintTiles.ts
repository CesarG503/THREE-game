import { wetPaint } from "./WetPaint";
import * as THREE from "three";
import { terrainPatch } from "./TerrainPaint";
import type { ProceduralTerrain } from "../terrain/ProceduralTerrain";
import { side, tileSize, type Tile, type PaintGrid } from "../../../server/shared/PaintGrid";

// One texel per ownership cell. A tile is uploaded at most once per frame,
// regardless of how many overlapping shots landed in it.
export class PaintTiles {
  private readonly geometry = new THREE.PlaneGeometry(tileSize, tileSize).rotateX(-Math.PI / 2);
  private readonly meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  private readonly dirty = new Map<string, Tile>();
  private chunks = new Map<string, THREE.Mesh>();
  private terrain: ProceduralTerrain | null = null;
  constructor(private scene: THREE.Scene) {}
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
  mark = (tile: Tile) => {
    this.dirty.set(tile.x + "," + tile.z, tile);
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
        const tex = new THREE.DataTexture(new Uint8Array(side * side * 4), side, side);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = tex.minFilter = THREE.LinearFilter;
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
      t.cells.forEach((ink, k) => {
        if (!ink?.floor) return;
        const i = k % side,
          j = Math.floor(k / side);
        if (!contains(t.x * side + i, t.z * side + j)) return;
        const offset = ((side - 1 - j) * side + i) * 4;
        const rgb = parseInt(ink.color.slice(1), 16);
        data[offset] = rgb >> 16;
        data[offset + 1] = (rgb >> 8) & 255;
        data[offset + 2] = rgb & 255;
        data[offset + 3] = 255;
        visible = true;
      });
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
