import type { TerrainBounds, TerrainSettings, TerrainStroke } from './TerrainSettings';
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
      const rectangular = stroke.tool === 'rect_flatten' || stroke.tool === 'ramp';
      const extent = rectangular ? stroke.blend ?? 8 : stroke.radius;
      const x2 = rectangular ? stroke.x2 ?? stroke.x : stroke.x, z2 = rectangular ? stroke.z2 ?? stroke.z : stroke.z;
      for (let x = Math.floor((Math.min(stroke.x,x2) - extent) / 64); x <= Math.floor((Math.max(stroke.x,x2) + extent) / 64); x++) {
        for (let z = Math.floor((Math.min(stroke.z,z2) - extent) / 64); z <= Math.floor((Math.max(stroke.z,z2) + extent) / 64); z++) {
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
    let grassMask: number | null = null;
    for (const stroke of this.buckets.get(`${Math.floor(x / 64)},${Math.floor(z / 64)}`) || []) {
      if (stroke.tool === 'rect_flatten' || stroke.tool === 'ramp') {
        const x2=stroke.x2??stroke.x,z2=stroke.z2??stroke.z;
        const dx=Math.max(Math.min(stroke.x,x2)-x,0,x-Math.max(stroke.x,x2));
        const dz=Math.max(Math.min(stroke.z,z2)-z,0,z-Math.max(stroke.z,z2));
        const weight=1-smooth(Math.hypot(dx,dz)/(stroke.blend??8));
        let target=stroke.height;
        if(stroke.tool==='ramp') {
          const vx=x2-stroke.x,vz=z2-stroke.z;
          const t=Math.max(0,Math.min(1,((x-stroke.x)*vx+(z-stroke.z)*vz)/Math.max(0.0001,vx*vx+vz*vz)));
          target=lerp(target,stroke.endHeight??target,t);
        }
        height=lerp(height,target,weight);
        continue;
      }
      const distance = Math.hypot(x - stroke.x, z - stroke.z) / stroke.radius;
      if (distance >= 1) continue;
      const falloff = smooth(1 - distance), influence = falloff * Math.min(1, stroke.strength / 10);
      switch (stroke.tool) {
        case 'mountain': height += stroke.strength * falloff * falloff; break;
        case 'lake':
          height=lerp(height,Math.min(height,stroke.height-Math.max(0.1,stroke.strength)),1-smooth((distance-0.55)/0.45));
          water=Math.max(water,falloff); grassMask=lerp(grassMask??1,0,falloff); break;
        case 'raise': height += falloff * stroke.strength; break;
        case 'lower': height -= falloff * stroke.strength; break;
        case 'flatten': height = lerp(height, stroke.height, influence); break;
        case 'water': water = lerp(water, 1, influence); break;
        case 'dry': water = lerp(water, 0, influence); break;
        case 'no_grass':
          grassMask = lerp(grassMask ?? 1, 0, influence);
          break;
        case 'grass':
          grass = lerp(grass, 1, influence);
          rock = lerp(rock, 0, influence);
          snow = lerp(snow, 0, influence);
          grassMask = lerp(grassMask ?? 0.5, 1, influence);
          break;
        case 'rock':
        case 'snow':
          grass = lerp(grass, 0, influence);
          rock = lerp(rock, stroke.tool === 'rock' ? 1 : 0, influence);
          snow = lerp(snow, stroke.tool === 'snow' ? 1 : 0, influence);
          grassMask = lerp(grassMask ?? 0.5, 0, influence);
          break;
        default:
          grass = lerp(grass, 0, influence);
          rock = lerp(rock, 0, influence);
          snow = lerp(snow, 0, influence);
          if (influence > 0.35) grassMask = null;
      }
    }
    return { height, water, grass, rock, snow, grassMask };
  }
  grassDensity(
    x: number,
    z: number,
    slope: number,
    bounds: TerrainBounds | null,
    cachedSample?: ReturnType<TerrainField['sample']>
  ): number {
    const s = this.settings;
    if (!s.grassEnabled) return 0;
    const p = cachedSample ?? this.sample(x, z);

    // Underwater never grows grass (unless dried)
    if (s.waterEnabled && p.water > 0.25 && p.height < s.waterLevel + 0.05) return 0;

    // 1. Shoreline fade: sparse near water, gradually denser inland
    let shoreFactor = 1;
    if (s.waterEnabled && p.water > 0.05) {
      const aboveWater = p.height - (s.waterLevel + s.grassShoreMargin);
      shoreFactor = lerp(1, smooth(aboveWater / Math.max(0.1, s.grassShoreFade)), p.water);
    }

    // 2. Slope fade: sparse on steep hills, none on cliffs
    const slopeStart = Math.max(0, s.grassSlopeMax - s.grassSlopeFade);
    const slopeFactor = 1 - smooth((slope - slopeStart) / Math.max(0.05, s.grassSlopeFade));

    // 3. Snow/altitude fade: sparse near snow line, none in snow
    let snowFactor = 1;
    if (s.snowEnabled) {
      snowFactor = 1 - smooth((p.height - (s.snowLine - s.grassSnowFade)) / Math.max(0.1, s.grassSnowFade));
    }

    // 4. Map border fade: natural tapering at finite terrain edges
    let edgeFactor = 1;
    if (bounds && s.grassEdgeFade > 0) {
      const edgeDist = Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z);
      edgeFactor = smooth(edgeDist / s.grassEdgeFade);
    }

    // 5. Procedural Perlin patchiness: natural clearings and lush meadows
    let patchFactor = 1;
    if (s.grassPatchContrast > 0.01) {
      const n = perlin(x / Math.max(1, s.grassPatchScale) + 41.7, z / Math.max(1, s.grassPatchScale) - 13.2, s.seed + 777)[0];
      const rawPatch = smooth((n + 0.35 - s.grassPatchContrast * 0.35) / Math.max(0.15, 0.75 - s.grassPatchContrast * 0.35));
      patchFactor = lerp(1, rawPatch, s.grassPatchContrast);
    }

    let density = shoreFactor * slopeFactor * snowFactor * edgeFactor * patchFactor;
    if (p.grassMask !== null) {
      density = p.grassMask > 0.5 ? Math.max(density, p.grassMask) : Math.min(density, p.grassMask);
    }
    return Math.max(0, Math.min(1, density));
  }
  height(x: number, z: number) { return this.sample(x, z).height; }
}
