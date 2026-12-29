import type { TerrainSettings } from './TerrainSettings';
import { lerp, perlin, smooth } from './TerrainNoise';

const wrap = (x: number, size: number) => x - size * Math.floor(x / size + 0.5);
export const hasRiver = (s: TerrainSettings) => s.biome === 'fields' || s.biome === 'jungle' || s.biome === 'caves';
export const RIVER_PERIOD = 96;
export const FALL_Z = -16;
export const riverWidth = (s: TerrainSettings) => (s.biome === 'caves' ? 1.9 : 3.35);

// Uniform Catmull-Rom spline. Repeat the control points, including the tangent at the seam.
// The terrain, the flow texture and the foam all evaluate this same centerline.
export function riverX(s: TerrainSettings, z: number) {
  const t = wrap(z, RIVER_PERIOD) / (RIVER_PERIOD / 8),
    i = Math.floor(t),
    u = t - i;
  const point = (index: number) => {
    const k = index & 7;
    return Math.sin((k * Math.PI) / 4) * 4 + Math.sin((k * Math.PI) / 2 + s.seed * 0.37) * 2.2;
  };
  const a = point(i - 1),
    b = point(i),
    c = point(i + 1),
    d = point(i + 2);
  const bend = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  return s.biome === 'caves' ? 4.6 + bend * 0.68 : 9 + bend * 1.65;
}

export function plot(s: TerrainSettings, x: number, z: number) {
  const u = x + 0.18 * z,
    v = z - 0.18 * x;
  const edge = Math.min(10 - Math.abs(wrap(u + 6, 20)), 7 - Math.abs(wrap(v + 4, 14)));
  const planted = (Math.floor((u + 16) / 20) + Math.floor((v + 11) / 14) + s.seed) % 3 !== 0;
  return planted ? smooth((edge - 0.55) / 0.9) * smooth((Math.abs(x - riverX(s, z)) - 5.2) / 2.5) : 0;
}

function riverBed(s: TerrainSettings, x: number, z: number, bank: number) {
  const dist = Math.abs(x - riverX(s, z)),
    width = riverWidth(s);
  const floor = s.baseHeight - (s.biome === 'fields' || s.biome === 'jungle' ? 2.6 : 0);
  const bed = lerp(floor - 1.12, bank, smooth((dist - 0.47 * width) / (width * 1.03)));
  if (Math.abs(z - FALL_Z) > 3.8) return bed;
  // Short outcrop feeding the river on the right bank.
  const dx = x - riverX(s, FALL_Z) - width;
  const shelf = smooth((dx + 0.45) / 0.76) * smooth((5 - dx) / 2.7) * smooth((3.5 - Math.abs(z - FALL_Z)) / 2);
  return lerp(bed, Math.max(bed, floor + 4.2), shelf);
}

export type Cavity = { floor: number; roof: number };
export function caveSection(s: TerrainSettings, x: number, z: number): Cavity | null {
  if (s.biome !== 'caves') return null;
  const river = riverX(s, z);
  const n = perlin(x / 6, z / 5, s.seed + 23)[0];
  const width = 10.6 + 2 * Math.sin(z * 0.3) + n * 2.4;
  const lateral = (x - river + 2.5) / width;
  if (Math.abs(lateral) >= 1) return null;
  const arch = Math.sqrt(1 - lateral * lateral);
  const floor = riverBed(s, x, z, s.baseHeight + 0.76 + 0.67 * n + 1.2 * (1 - arch));
  const roof =
    s.baseHeight +
    0.6 +
    arch * (s.height * 0.53 + 1.65 * Math.sin(z * 0.21) + n * 3) +
    perlin(x * 0.6, z * 0.6, s.seed + 71)[0] * 1.25;
  return roof > floor ? { floor, roof } : null;
}

// Seed-jittered, anisotropic cells. Look across cell boundaries before picking a
// feature so a dry pan or plateau cannot be cut off at a chunk/grid edge.
function formation(x: number, z: number, seed: number, spacing: number, mesa = false) {
  const ix = Math.round(x / spacing),
    iz = Math.round(z / spacing);
  let nearest = Infinity;
  for (let j = iz - 1; j <= iz + 1; j++)
    for (let i = ix - 1; i <= ix + 1; i++) {
      let key = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801) ^ Math.imul(seed, 2246822519);
      key = Math.imul(key ^ (key >>> 16), 0x7feb352d);
      key ^= key >>> 15;
      const dx = x - spacing * (i + ((key & 255) / 255 - 0.5) * 0.39);
      const dz = z - spacing * (j + (((key >>> 8) & 255) / 255 - 0.5) * 0.46);
      const scale = 0.76 + ((key >>> 16) & 255) / 528;
      const a = (dx + dz * (((key >>> 24) & 15) / 18 - 0.4)) / scale;
      const b = dz * (0.74 + (key >>> 28) * 0.047);
      const d = mesa ? Math.sqrt(Math.sqrt(a * a * a * a + b * b * b * b)) : Math.sqrt(a * a + b * b);
      nearest = Math.min(nearest, d);
    }
  return nearest;
}

export function biomeHeight(s: TerrainSettings, x: number, z: number, noise: number) {
  const { height: h, baseHeight: y, seed, scale } = s;
  const n = perlin(x / 9, z / 9, seed + 37)[0];
  switch (s.biome) {
    case 'jungle':
      return riverBed(s,x,z,Math.max(y-2, y+h*(noise*0.83+n*0.2)));
    case 'wetlands':
      return y + h * (0.7 * noise + 0.33 * n + 0.065 * Math.sin(x * 0.62 + z * 0.29));
    case 'savanna': {
      const pan = formation(x - 17 + 4 * n, z + 12 + 4 * noise, seed, scale);
      return y + h * (noise * 0.52 + n * 0.07 - 0.32 * (1 - smooth((pan - 1.8) / 4.8)));
    }
    case 'fields': {
      const pasture = y + h * (0.6 * noise + 0.052 * n + 0.085 * Math.sin(z * 0.22));
      return riverBed(s, x, z, Math.max(y - 1.7, pasture));
    }
    case 'coast': {
      const inland = 8 - x + 5.6 * Math.sin(z * 0.108 + seed) + 1.8 * Math.sin(z * 0.39) + 2 * n;
      const dune = lerp(inland * 0.16, 2.9, smooth((inland - 5) / 13)) + 0.38 * n;
      const cliff = inland + noise * 13 + n * 3;
      const headland = smooth((cliff - 14) / 3.6) * (0.43 + noise * 0.56 + 0.13 * Math.sin(z * 0.27));
      const stack = smooth((4.2 - formation(x - 15 + 2 * n, z + 15 + noise * 4, seed, 44)) / 1.6) * smooth((3 - inland) / 4);
      return y + dune + h * (headland + stack * 0.28 + 0.035 * n * smooth(inland / 10));
    }
    case 'caves': {
      // A daylight opening around spawn, with the tunnel running in both directions.
      const bank = y + 0.75 + 0.54 * n;
      const mountain = smooth((Math.hypot(x * 0.72, z) + n * 2.5 - 5) / 6);
      return lerp(riverBed(s, x, z, bank), y + h * (0.91 + 0.42 * noise + 0.07 * n), mountain);
    }
    case 'mesas': {
      const r = formation(x + scale * 0.77 + 2 * n, (z - 10) * 1.13 + noise * 4, seed, scale * 1.62, true);
      const edge = r / scale - 0.49 + 0.21 * noise + 0.13 * n + 0.047 * Math.sin(z * 0.42);
      const talus = smooth((0.23 - edge) / 0.29);
      const upper = smooth((-edge - 0.12 + 0.055 * Math.sin(x * 0.28)) / 0.068);
      const elevation = 0.51 + 0.18 * Math.sin((x / scale) * 1.69 + z / scale + seed);
      return y + h * (0.06 * noise + 0.027 * n + 0.18 * talus + elevation * smooth(-edge / 0.052) + 0.16 * upper);
    }
    case 'temperate': {
      const lake = Math.hypot(x - 14 + 3 * n, (z + 9) * 0.73);
      return y + h * (noise * 0.84 + n * 0.052 - 0.3 * (1 - smooth((lake - 4) / 9)));
    }
    case 'volcanic': {
      const r = formation(x + 9 + n * 3, z + scale * 0.55 + noise * 4, seed, scale * 1.73) / scale;
      const cone = smooth((0.73 - r) / 0.65);
      const caldera = 1 - smooth((r + n * 0.034 - 0.105) / 0.083);
      return y + h * (0.91 * cone - 0.62 * caldera + 0.33 * noise + 0.14 * n + cone * 0.07 * Math.cos(x * 1.4 + n * 3));
    }
    default:
      return y + h * (0.5 + 0.5 * noise);
  }
}

// Replace only natural weights. Snow, hand painting and exposed cuts are applied afterward.
export function biomeWeights(
  s: TerrainSettings,
  x: number,
  z: number,
  base: number[],
  rock: number,
  shore: number,
  moisture: number,
  n: number,
) {
  const flat = 1 - rock,
    dry = flat * (1 - shore),
    bank = flat * shore;
  const variation = smooth(0.46 + 1.65 * n);
  switch (s.biome) {
    case 'desert': {
      const stone=rock*.75, gravel=flat*Math.pow(variation,5)*.1;
      const clay=flat*.12*moisture, green=bank*.39;
      return [clay,green,stone,1-stone-clay-gravel-green,gravel,0,0,0];
    }
    case 'jungle':
    case 'wetlands':
      return [0, dry * 0.32, rock, 0, 0, bank + dry * 0.24 * moisture, 0, dry * (0.68 - 0.24 * moisture)];
    case 'coast':
      return [0, dry * 0.76, rock, bank * 0.94, bank * 0.06, 0, 0, dry * 0.24];
    case 'savanna':
      return [dry * variation * 0.65, dry * (0.85 - variation * 0.65), rock, bank * 0.4, 0, bank * 0.6, 0, dry * 0.15];
    case 'caves':
      return [dry * 0.14, 0, rock + dry * 0.36, 0, dry * 0.5, bank, 0, 0];
    case 'mesas':
      return [flat * 0.65, flat * 0.08, rock, 0, flat * 0.27, 0, 0, 0];
    case 'temperate':
      return [dry * variation * 0.53, dry * 0.12, rock, 0, 0, bank, 0, dry * (0.88 - variation * 0.53)];
    case 'volcanic':
      return [flat * variation, 0, rock, 0, flat * (1 - variation), 0, 0, 0];
    case 'fields': {
      const crop = plot(s, x, z) * (base[1]! + base[7]!);
      base[1] = base[1]! + base[7]! - crop;
      base[7] = crop;
      return base;
    }
    default:
      return base;
  }
}
