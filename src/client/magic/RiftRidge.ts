import * as T from 'three';
import { riftPoint, riftStart, riftWidth, type RiftCast } from '../../../server/shared/rift';
import { rubbleMaterial } from './RiftSurface';

const sections = 64,
  lanes = 10;
const radius = (c: RiftCast) => Math.min(1.55, c.width * 0.29);
function curve(c: RiftCast, d: number, time: number, side: number) {
  return (
    side * (riftWidth(c, d) + 0.12 + 0.12 * Math.sin(1.6 * d - 4 * time) + 0.042 * Math.sin(5.6 * d + 14 * time))
  );
}
function crest(c: RiftCast, d: number, time: number, power: number) {
  const edge = T.MathUtils.smoothstep(Math.min(d, c.length - d), 0, 1.65);
  const advance = T.MathUtils.smoothstep(power, 0.004, 0.24 + (0.72 * d) / c.length);
  return (
    c.ridgeHeight *
    advance *
    edge *
    (0.89 +
      0.14 * Math.sin(d * 1.7 - 6 * time) +
      0.06 * Math.sin(d * 4.31 - 20 * time) +
      0.033 * Math.cos(d * 9 + 35 * time))
  );
}
function profile(f: number) {
  return Math.sqrt(Math.max(0, 1 - f * f)) * (1 - f * f * 0.55);
}

export function ridgeLift(c: RiftCast, x: number, z: number, time: number, power: number) {
  const d = (x - c.x) * c.dx + (z - c.z) * c.dz - riftStart;
  if (d <= 0 || d >= c.length || !c.ridgeHeight) return 0;
  const lateral = (z - c.z) * c.dx - (x - c.x) * c.dz;
  const f = (lateral - curve(c, d, time, Math.sign(lateral) || 1)) / radius(c);
  return Math.abs(f) >= 1 ? 0 : profile(f) * crest(c, d, time, power);
}

// Two moving half-tubes. Mesh and character support share an analytic profile,
// so aiming never cooks a trimesh, mutates map data or creates physics packets.
export class RiftRidge {
  readonly mesh: T.Mesh;
  private cut?: RiftCast;
  private clock = 0;
  private power = 0;
  private floors = new Float32Array(2 * (sections + 1));
  private sampled = -Infinity;
  constructor() {
    const geo = new T.BufferGeometry(),
      indices: number[] = [],
      colors: number[] = [];
    let n = 0;
    for (let side = 0; side < 2; side++)
      for (let j = 0; j <= sections; j++)
        for (let k = 0; k <= lanes; k++, n++) {
          const grain = 0.54 + 0.23 * Math.sin(j * 7 + k * 11) + 0.2 * Math.cos(j * 3 + k * 5);
          colors.push(grain, grain * 0.83, grain * 0.71);
          if (k < lanes && j < sections)
            indices.push(n, n + 1, n + lanes + 1, n + 1, n + lanes + 2, n + lanes + 1);
        }
    geo.setIndex(indices);
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    this.mesh = new T.Mesh(geo, rubbleMaterial(0x967054, true));
    this.mesh.receiveShadow = true;
    this.mesh.name = 'RIFT · surco de carga';
    this.mesh.visible = false;
  }
  lift(x: number, z: number) {
    return this.cut && this.mesh.visible ? ridgeLift(this.cut, x, z, this.clock, this.power) : 0;
  }
  update(c: RiftCast, terrain: any, base: number, time: number, power: number) {
    this.cut = c;
    this.power = power;
    this.clock = time;
    this.mesh.visible = power > 0.004 && c.ridgeHeight > 0;
    if (!this.mesh.visible) return;
    const sample = terrain?.settings.enabled && Math.abs(this.sampled - time) > 0.075;
    if (sample) this.sampled = time;
    const pos = this.mesh.geometry.getAttribute('position');
    let n = 0,
      row = 0;
    for (const side of [-1, 1])
      for (let j = 0; j <= sections; j++, row++) {
        const d = (j * c.length) / sections;
        const offset = curve(c, d, time, side);
        const height = crest(c, d, time, power);
        if (sample) {
          const p = riftPoint(c, d, offset);
          this.floors[row] = terrain.field.height(p.x, p.z);
        }
        const ground = this.floors[row] - base;
        for (let k = 0; k <= lanes; k++) {
          const f = (k * 2) / lanes - 1;
          const crack = 0.074 * Math.sin(j * 36.7 + k * 9.41) + 0.035 * Math.cos(j * 8.2 + k * 5.32 + time * 15);
          pos.setXYZ(n++, -offset - f * radius(c), ground + height * profile(f) * (1 + crack) - 0.036, d);
        }
      }
    pos.needsUpdate = true;
  }
}
