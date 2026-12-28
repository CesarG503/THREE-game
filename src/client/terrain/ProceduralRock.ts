import * as THREE from 'three';
import { rockFaces } from '../weather/BiomeManager';
import type { Mixture } from '../weather/BiomeManager';

// Displace by direction, not by vertex index. Adjacent triangles and both LODs
// sample the same surface, even at UV seams. Keep the origin buried in the soil.
export function proceduralRock(seed: number, p: Mixture['rock'], small: boolean, mid: boolean) {
  const detail = Math.max(0, rockFaces.indexOf(p.faces) - (small ? 1 : 0) - (mid ? 2 : 0));
  const g = new THREE.IcosahedronGeometry(1, detail);
  const a = g.getAttribute('position'),
    phase = (seed % 103) + (small ? 3 : 0);
  const rough = p.irregularity / 100,
    worn = p.erosion / 100;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    const facet = Math.pow(Math.pow(Math.abs(x), 4) + Math.pow(Math.abs(y), 4) + Math.pow(Math.abs(z), 4), -0.25);
    const ridges =
      Math.sin(3 * x + phase + 2 * z) * Math.cos(y * 4 - phase) + 0.48 * Math.sin(z * 8 - x * 6 + y * 3 + phase);
    const radius = 1 + (1 - worn) * 0.69 * (facet - 1) + rough * (0.24 - 0.14 * worn) * ridges;
    const h = y * radius;
    a.setXYZ(
      i,
      (x * radius + y * 0.12 * rough) * 1.14,
      (h - 0.16 * worn * Math.max(0, h) ** 2) * (1 - p.flatten / 100) * (small ? 0.65 : 1),
      z * radius * 0.85,
    );
  }
  g.computeVertexNormals();
  return g;
}
