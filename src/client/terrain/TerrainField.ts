import type { TerrainSettings, TerrainStroke } from './TerrainSettings';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };

/** Seeded gradient Perlin with analytic derivatives, without a repeating permutation table. */
export function perlin(x: number, z: number, seed: number): [number, number, number] {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const derivative = (t: number) => 30 * t * t * (t - 1) * (t - 1);
  const u = fade(fx), v = fade(fz), du = derivative(fx), dv = derivative(fz);
  const gradient = (a: number, b: number): [number, number] => {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    const angle = (h & 7) * Math.PI / 4;
    return [Math.cos(angle), Math.sin(angle)];
  };
  const g00 = gradient(ix, iz), g10 = gradient(ix + 1, iz), g01 = gradient(ix, iz + 1), g11 = gradient(ix + 1, iz + 1);
  const a = g00[0] * fx + g00[1] * fz, b = g10[0] * (fx - 1) + g10[1] * fz;
  const c = g01[0] * fx + g01[1] * (fz - 1), d = g11[0] * (fx - 1) + g11[1] * (fz - 1);
  return [lerp(lerp(a, b, u), lerp(c, d, u), v),
    lerp(lerp(g00[0], g10[0], u) + (b - a) * du, lerp(g01[0], g11[0], u) + (d - c) * du, v),
    lerp(lerp(g00[1], g10[1], u), lerp(g01[1], g11[1], u), v) + (lerp(c, d, u) - lerp(a, b, u)) * dv];
}
export class TerrainField {
  private buckets = new Map<string, TerrainStroke[]>();
  constructor(public settings: TerrainSettings) {
    for (const stroke of settings.strokes) {
      for (let x = Math.floor((stroke.x - stroke.radius) / 64); x <= Math.floor((stroke.x + stroke.radius) / 64); x++) {
        for (let z = Math.floor((stroke.z - stroke.radius) / 64); z <= Math.floor((stroke.z + stroke.radius) / 64); z++) {
          const key = `${x},${z}`;
          if (!this.buckets.has(key)) this.buckets.set(key, []);
          this.buckets.get(key)!.push(stroke);
        }
      }
    }
  }
  base(x: number, z: number): number {
    const s = this.settings;
    let sum = 0, weight = 0, amplitude = 1, frequency = 1, dx = 0, dz = 0;
    for (let i = 0; i < s.octaves; i++) {
      const [n, nx, nz] = perlin(x / s.scale * frequency + 19.3, z / s.scale * frequency - 7.1, s.seed + i * 101);
      const damping = 1 / (1 + s.erosion * (dx * dx + dz * dz));
      const value = lerp(n * 1.4, 1 - Math.abs(n) * 4, s.ridges);
      sum += value * amplitude * damping;
      weight += amplitude;
      dx += nx * amplitude; dz += nz * amplitude;
      amplitude *= s.persistence; frequency *= s.lacunarity;
    }
    let height = s.baseHeight + (0.5 + sum / weight * 0.5) * s.height;
    if (s.spawnPlateau > 0) height = lerp(s.spawnHeight, height, smooth((Math.hypot(x, z) - s.spawnPlateau * 0.65) / (s.spawnPlateau * 0.35)));
    return height;
  }
  sample(x: number, z: number) {
    let height = this.base(x, z), water = this.settings.waterMode === 'sea' ? 1 : 0;
    let grass = 0, rock = 0, snow = 0;
    for (const stroke of this.buckets.get(`${Math.floor(x / 64)},${Math.floor(z / 64)}`) || []) {
      const distance = Math.hypot(x - stroke.x, z - stroke.z) / stroke.radius;
      if (distance >= 1) continue;
      const falloff = smooth(1 - distance), influence = falloff * Math.min(1, stroke.strength / 10);
      switch (stroke.tool) {
        case 'raise': height += falloff * stroke.strength; break;
        case 'lower': height -= falloff * stroke.strength; break;
        case 'flatten': height = lerp(height, stroke.height, influence); break;
        case 'water': water = lerp(water, 1, influence); break;
        case 'dry': water = lerp(water, 0, influence); break;
        default:
          grass = lerp(grass, stroke.tool === 'grass' ? 1 : 0, influence);
          rock = lerp(rock, stroke.tool === 'rock' ? 1 : 0, influence);
          snow = lerp(snow, stroke.tool === 'snow' ? 1 : 0, influence);
      }
    }
    return { height, water, grass, rock, snow };
  }
  height(x: number, z: number) { return this.sample(x, z).height; }
}
