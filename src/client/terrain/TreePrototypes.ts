import * as THREE from 'three';
import { Tree, TreePreset } from '../vendor/ez-tree/index';

export type Species = 'fir' | 'tree' | 'acacia' | 'cypress' | 'autumn';

// Small local cutout texture with a stem, paired leaves and fine serration.
// Shared by the whole forest, including shadow passes.
export function leafTexture() {
  const size = 128,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size,
        k = 4 * (y * size + x);
      let shade = Math.abs(u) < 0.015 * (1 - v) ? 0.54 : 0;
      for (let j = 0; j < 5; j++) {
        const a = 0.36 + j * 0.095,
          dx = Math.abs(u),
          dy = v - 0.035 - j * 0.16 - (u > 0 ? 0.035 : 0);
        const t = (dx * Math.cos(a) + dy * Math.sin(a)) / (0.52 - j * 0.047);
        const side = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
        if (t > 0 && t < 1 && side < Math.sin(Math.PI * t) ** 0.7 * (0.107 + 0.006 * Math.sin(t * 59))) {
          shade = 0.65 + t * 0.19 + v * 0.12 + (side < 0.007 ? 0.065 : 0);
        }
      }
      data[k] = shade * 250;
      data[k + 1] = shade * 255;
      data[k + 2] = shade * 218;
      data[k + 3] = shade ? 255 : 0;
    }
  const map = new THREE.DataTexture(data, size, size);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Grow once per seed/species. Re-mesh that skeleton at two resolutions, then instance it.
export function ezPrototype(species: Species, seed: number) {
  const pine = species === 'fir',
    flat = species === 'acacia',
    tall = species === 'cypress';
  const tree = new Tree();
  tree.options.copy(
    TreePreset[pine ? 'Pine Medium' : tall ? 'Ash Medium' : species === 'autumn' ? 'Aspen Medium' : 'Oak Medium'],
  );
  const { branch, leaves } = tree.options;
  tree.options.seed = 1 + (seed % 900001) + species.charCodeAt(0) * 31;
  branch.levels = pine ? 1 : 2;
  branch.children[0] = pine ? 26 : tall ? 8 : 7;
  branch.children[1] = 5;
  branch.sections[0] = 9;
  branch.sections[1] = 4;
  branch.sections[2] = 2;
  branch.segments[0] = 7;
  branch.segments[1] = 4;
  branch.segments[2] = 3;
  leaves.count = pine ? 14 : tall ? 5 : 10;
  leaves.size = pine ? 4.3 : tall ? 3.5 : 6.3;
  leaves.sizeVariance = 0.4;
  if (flat) {
    branch.angle[1] = 73;
    branch.start[1] = 0.69;
    branch.length[1] = 18;
    branch.length[2] = 9;
  }
  if (tall) {
    branch.gnarliness[0] = 0.19;
    branch.radius[0] = 2.1;
    branch.start[1] = 0.38;
  }
  const near = tree.createGeometry();
  const mid = tree.createGeometry({
    sectionStride: 3,
    segmentFactor: 0.54,
    leafStride: 3,
    leafScale: 1.62,
    billboard: 'single',
  });
  near.leaves.computeBoundingBox();
  const h = near.leaves.boundingBox!.max.y;
  const sy = (pine ? 7.8 : tall ? 9.5 : flat ? 5.2 : 6.6) / h;
  const sx = sy * (flat ? 1.88 : tall ? 0.78 : 1);
  for (const geom of [near.branches, near.leaves, mid.branches, mid.leaves]) geom.scale(sx, sy, sx).translate(0, -0.16, 0);
  return { near, mid };
}
