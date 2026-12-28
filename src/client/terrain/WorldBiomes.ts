import type { TerrainSettings, TerrainStroke } from './TerrainSettings';
import { smooth, perlin } from './TerrainNoise';

export interface WorldBiomes {
  enabled: boolean;
  previous?: { grassEnabled: boolean; waterEnabled: boolean };
  weights: Record<string, number>;
  scale: number;
  transition: number;
  warp: number;
  oasis: number;
  flora: number;
  tumbleweeds: boolean;
}
export const worldDefaults: WorldBiomes = {
  enabled: false,
  weights: { Desierto: 30, 'Bosque templado': 40, Sabana: 30 },
  scale: 48,
  transition: 55,
  warp: 45,
  oasis: 12,
  flora: 35,
  tumbleweeds: true,
};
// Keep the single-landscape switches independent of the mixed world's layer switches.
export function toggleWorld(s: TerrainSettings, enabled: boolean): Partial<TerrainSettings> {
  if (enabled === s.world.enabled) return {};
  const { previous, ...world } = s.world;
  if (!enabled) return { ...previous, world: { ...world, enabled } };
  return {
    enabled: true,
    grassEnabled: true,
    waterEnabled: true,
    world: { ...world, enabled, previous: { grassEnabled: s.grassEnabled, waterEnabled: s.waterEnabled } },
  };
}
export function normalizeWorld(input: Partial<WorldBiomes> | undefined, names: string[]): WorldBiomes {
  const weights: Record<string, number> = {};
  for (const name of names) {
    const n = input?.weights?.[name];
    if (Number.isFinite(n) && n! > 0) weights[name] = Math.min(100, Math.max(1, Math.round(n!)));
  }
  const bound = (n: number | undefined, d: number, min = 0, max = 100) =>
    Number.isFinite(n) ? Math.min(max, Math.max(min, n!)) : d;
  return {
    enabled: input?.enabled === true,
    ...(input?.enabled === true &&
    typeof input.previous?.grassEnabled === 'boolean' &&
    typeof input.previous.waterEnabled === 'boolean'
      ? { previous: { grassEnabled: input.previous.grassEnabled, waterEnabled: input.previous.waterEnabled } }
      : {}),
    weights: Object.keys(weights).length ? weights : { ...worldDefaults.weights },
    scale: bound(input?.scale, 48, 16, 1200),
    transition: bound(input?.transition, 55, 8),
    warp: bound(input?.warp, 45),
    oasis: bound(input?.oasis, 12),
    flora: bound(input?.flora, 35),
    tumbleweeds: input?.tumbleweeds !== false,
  };
}

export type Region = { profile: TerrainSettings; weight: number };
export function chooseRegion(regions: Region[], t: number) {
  for (const r of regions) if ((t -= r.weight) <= 0) return r.profile;
  return regions[regions.length - 1]!.profile;
}

// Bounded, seed-stable lattice. The same corners are evaluated on both sides of a tile edge.
export class WorldSampler {
  private total = 0;
  private entries: { profile: TerrainSettings; threshold: number }[] = [];
  private cache = new Map<number, TerrainSettings>();
  constructor(
    private world: WorldBiomes,
    private seed: number,
    private profiles: Map<string, TerrainSettings>,
  ) {
    for (const [name, profile] of profiles) {
      this.total += world.weights[name]!;
      this.entries.push({ profile, threshold: this.total });
    }
  }
  private corner(i: number, j: number) {
    const key = i * 4294967296 + j;
    let profile = this.cache.get(key);
    if (!profile) {
      let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(this.seed, 1442695041);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const v = (((h ^ (h >>> 16)) >>> 0) / 4294967296) * this.total;
      profile = this.entries.find((e) => e.threshold > v)!.profile;
      if (this.cache.size >= 512) this.cache.clear();
      this.cache.set(key, profile);
    }
    return profile;
  }
  at(x: number, z: number, strokes?: TerrainStroke[]): Region[] {
    if (this.entries.length === 1) return [{ profile: this.entries[0]!.profile, weight: 1 }];
    const { scale, warp, transition } = this.world;
    const u = x / scale + 0.37,
      v = z / scale + 0.51;
    const a = u + warp * 0.009 * perlin(u * 1.27, v * 1.27, this.seed + 151)[0];
    const b = v + warp * 0.009 * perlin(u * 1.27, v * 1.27, this.seed + 213)[0];
    const i = Math.floor(a),
      j = Math.floor(b);
    const tx = smooth(0.5 + ((a - i - 0.5) * 100) / transition),
      tz = smooth(0.5 + ((b - j - 0.5) * 100) / transition);
    const regions: Region[] = [];
    const add = (profile: TerrainSettings, weight: number) => {
      for (const r of regions)
        if (r.profile === profile) {
          r.weight += weight;
          return;
        }
      regions.push({ profile, weight });
    };
    if (tx < 1 && tz < 1) add(this.corner(i, j), (1 - tx) * (1 - tz));
    if (tx > 0 && tz < 1) add(this.corner(i + 1, j), tx * (1 - tz));
    if (tx < 1 && tz > 0) add(this.corner(i, j + 1), (1 - tx) * tz);
    if (tx > 0 && tz > 0) add(this.corner(i + 1, j + 1), tx * tz);
    if (strokes)
      for (const s of strokes) {
        if (s.tool !== 'biome') continue;
        const profile = this.profiles.get(s.landscape!);
        if (!profile) continue;
        const t = smooth((1 - Math.hypot(x - s.x, z - s.z) / s.radius) / 0.68) * Math.min(1, s.strength / 10);
        if (!t) continue;
        if (t === 1) regions.length = 0;
        else for (const r of regions) r.weight *= 1 - t;
        add(profile, t);
      }
    return regions;
  }
}

// Basin and palm ring fit inside a single cell, even on negative world coordinates.
export function oasisRadius(s: TerrainSettings, x: number, z: number) {
  if (!s.world.oasis || !s.waterEnabled || s.waterMode === 'painted') return Infinity;
  const i = Math.floor(x / 66),
    j = Math.floor(z / 66);
  let h = Math.imul(i, 196613) ^ Math.imul(j, 230003) ^ Math.imul(s.seed + 23, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x7feb352d);
  if ((h >>> 0) % 100 >= s.world.oasis) return Infinity;
  const dx = x - 66 * i - 21 - ((h >>> 8) & 23),
    dz = z - 66 * j - 21 - ((h >>> 16) & 23);
  return (
    Math.hypot(dx + 0.27 * dz, 0.78 * dz) / (6 + (h >>> 29) * 0.41) + 0.13 * perlin(x * 0.14, z * 0.14, s.seed + 17)[0]
  );
}
export function desertHeight(s: TerrainSettings, x: number, z: number, n: number) {
  const u = (x * 0.84 + z * 0.54) / s.scale,
    v = (z * 0.84 - x * 0.54) / s.scale;
  const crest = u + 0.29 * perlin(u * 0.87, v * 0.93, s.seed + 69)[0] + 0.115 * Math.sin(v * 4.2 + 2.1 * n);
  const t = crest - Math.floor(crest);
  const flank = t < 0.72 ? t / 0.72 : (1 - t) / 0.28;
  const dune = Math.pow(flank, 1.68) * (0.46 + 0.22 * Math.sin(3 * v + 1.7 * u) + 0.18 * n);
  const h = s.baseHeight + s.height * (0.15 + 0.18 * n + dune + 0.035 * Math.sin(9 * u - 6 * v + n * 3));
  const r = oasisRadius(s, x, z);
  return r < 1.7
    ? s.waterLevel - 1.45 + 1.8 * smooth((r - 0.26) / 0.72) + (h - s.waterLevel - 0.35) * smooth((r - 1) / 0.7)
    : h;
}
