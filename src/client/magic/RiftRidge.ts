import * as T from 'three';
import { riftStart, riftWidth, type RiftCast } from '../../../server/shared/rift';
import { rubbleMaterial } from './RiftSurface';

const cell = 0.84;
const radius = (c: RiftCast) => Math.min(1.84, c.width * 0.35);
const hash = (x: number, z: number) => T.MathUtils.euclideanModulo(Math.sin(x * 47.51 + z * 77.31) * 32174.79, 1);

// Motion belongs to the advancing edge, not to the stone. Solid plates heave
// vertically at fixed world coordinates and sink back as the fault moves on.
export function ridgeLift(c: RiftCast, x: number, z: number, time: number, power: number) {
  const d = (x - c.x) * c.dx + (z - c.z) * c.dz - riftStart;
  if (d <= 0 || d >= c.length || !c.ridgeHeight) return 0;
  const cross = (z - c.z) * c.dx - (x - c.x) * c.dz;
  const dist = Math.abs(cross) - riftWidth(c, d,cross) - 0.11;
  const lateral = Math.abs(dist) / radius(c);
  if (lateral >= 1) return 0;
  const edge = T.MathUtils.smoothstep(Math.min(d, c.length - d), 0, 1.4);
  const advance = T.MathUtils.smoothstep(power, (0.68 * d) / c.length, 0.24 + (0.7 * d) / c.length);
  const stress = 0.95 + 0.045 * Math.sin(d * 1.35 - time * 7) + 0.016 * Math.sin(36 * time + cross * 3);
  return c.ridgeHeight * edge * advance * stress * (1 - T.MathUtils.smoothstep(lateral, 0.1, 1));
}

// Jagged flanks, a weathered upper layer and a raised fractured cap.
function plate() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const rim = [
    [-0.51, -0.34],
    [-0.34, -0.53],
    [0.33, -0.5],
    [0.54, -0.24],
    [0.46, 0.4],
    [0.18, 0.54],
    [-0.42, 0.48],
  ];
  const n = rim.length;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < n; i++) {
      const [x, z] = rim[i],
        v = hash(i, 11);
      const width = [0.91, 1, 0.96, 0.75][j];
      const h = [-1.35, -0.18, -0.12, 0.01][j] + v * 0.095;
      positions.push(x * width, h, z * width);
      const l = [0.21, 0.42, 0.25, 0.86][j] * (0.71 + v * 0.45);
      colors.push(l, l * (j === 3 ? 0.91 : 0.69), l * (j === 3 ? 0.79 : 0.52));
      const k = j * n + i,
        m = j * n + ((i + 1) % n);
      if (j > 0) indices.push(k - n, k, m, m, m - n, k - n);
      if (j === 3) indices.push(k, 4 * n, m);
    }
  }
  positions.push(0.12, 0.17, -0.18);
  colors.push(0.98, 0.89, 0.76);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

type Slab = { i: number; j: number; floor: number; rise: number; target: number; seed: number };
const key = (x: number, z: number) => x * 16777216 + z;
const capacity = 1650;
export class RiftRidge {
  readonly mesh = new T.InstancedMesh(plate(), rubbleMaterial(0xab8869, true), capacity);
  private slabs = new Map<number, Slab>();
  private dummy = new T.Object3D();
  private last = -Infinity;
  private stamp = -Infinity;
  constructor() {
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.name = 'RIFT · surco de carga';
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  lift(x: number, z: number) {
    if (!this.mesh.visible) return 0;
    const sx = x / cell,
      sz = z / cell,
      i = Math.floor(sx),
      j = Math.floor(sz);
    const sample = (a: number, b: number) => this.slabs.get(key(a, b))?.rise ?? 0;
    const lerp = T.MathUtils.lerp;
    return lerp(
      lerp(sample(i, j), sample(i + 1, j), sx - i),
      lerp(sample(i, j + 1), sample(i + 1, j + 1), sx - i),
      sz - j,
    );
  }
  update(c: RiftCast, terrain: any, base: number, time: number, power: number) {
    const dt = Math.abs(time - this.last);
    this.last = time;
    if (power <= 0.003 || !c.ridgeHeight || dt > 0.32) this.slabs.clear();
    if (power <= 0.003 || !c.ridgeHeight) {
      this.mesh.visible = false;
      this.mesh.count = 0;
      return;
    }
    const x0 = c.x + c.dx * riftStart,
      z0 = c.z + c.dz * riftStart;
    // Counter-transform the parent once. No sliding or turning at the old location.
    this.mesh.rotation.y = -Math.atan2(c.dx, c.dz);
    this.mesh.position.set(-x0, -base, -z0).applyQuaternion(this.mesh.quaternion);
    const refresh = Math.abs(time - this.stamp) > 0.32;
    if (refresh) this.stamp = time;
    for (const slab of this.slabs.values()) slab.target = 0;
    for (let d = 0; d < c.length + cell; d += cell * 0.65)
      for (const side of [-1, 1]) {
        const offset = side * (riftWidth(c, Math.min(d, c.length),side) + 0.11);
        for (let q = -radius(c); q <= radius(c) + cell * 0.5; q += cell * 0.68) {
          const i = Math.round((x0 + d * c.dx - (offset + q) * c.dz) / cell),
            j = Math.round((z0 + d * c.dz + (offset + q) * c.dx) / cell);
          const id = key(i, j);
          let s = this.slabs.get(id);
          if (s?.target) continue;
          const x = i * cell,
            z = j * cell;
          const height = ridgeLift(c, x, z, time, power);
          if (height < 0.015) continue;
          if (!s) {
            if (this.slabs.size >= capacity) continue;
            s = {
              i,
              j,
              floor: terrain?.settings.enabled ? terrain.field.height(x, z) : 0,
              seed: hash(i, j),
              target: 0,
              rise: 0,
            };
            this.slabs.set(id, s);
          } else if (refresh && terrain?.settings.enabled) s.floor = terrain.field.height(x, z);
          s.target = height * (0.87 + 0.26 * s.seed);
        }
      }
    let n = 0;
    const o = this.dummy;
    for (const [id, s] of this.slabs) {
      const rate = s.target > s.rise ? 13 : 10;
      s.rise += T.MathUtils.clamp(s.target - s.rise, -dt * rate, dt * rate);
      if (s.rise <= 0.002 && !s.target) {
        this.slabs.delete(id);
        continue;
      }
      const tilt = s.seed - 0.5;
      const strength = T.MathUtils.smoothstep(s.rise, 0, 0.61);
      o.position.set(s.i * cell, s.floor + s.rise - 0.1 - 0.34 * (1 - strength), s.j * cell);
      o.rotation.set(tilt * 0.35, s.seed * 8, 0.28 * Math.sin(s.i + s.j * 3.8), 'YXZ');
      o.scale.set(cell * (1.2 + tilt * 0.24), Math.max(0.66, s.rise * 0.94), cell * (1.14 - tilt * 0.31));
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.clearUpdateRanges();
    if (n) this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
