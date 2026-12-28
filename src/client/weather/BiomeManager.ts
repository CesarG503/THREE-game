import type { TerrainSettings } from '../terrain/TerrainSettings';

export const skies = {
  clear: 'Despejado',
  cloudy: 'Nublado',
  rain: 'Lluvia',
  storm: 'Tormenta eléctrica',
  snow: 'Nieve',
  blizzard: 'Ventisca',
  fog: 'Niebla',
  sand: 'Tormenta de arena',
  ash: 'Ceniza volcánica',
};
export type Sky = keyof typeof skies;
export const climateRanges = {
  temperature: [-35, 65],
  humidity: [0, 100],
  swing: [0, 25],
  wind: [0, 30],
  direction: [0, 360],
  gust: [0, 100],
  intensity: [0, 100],
  clouds: [0, 100],
  mist: [0, 100],
  period: [10, 1800],
  transition: [0, 120],
  particles: [0, 100],
  leaves: [0, 100],
  lightningInterval: [5, 60],
} as const;
export type BiomeClimateProfile = Record<keyof typeof climateRanges, number> & {
  enabled: boolean;
  atmosphere: boolean;
  lighting: boolean;
  wetSurfaces: boolean;
  lightning: boolean;
  mode: 'auto' | Sky;
  probabilities: Record<Sky, number>;
};
export const plants = {
  trees: 'Árboles',
  bamboo: 'Bambú',
  rocks: 'Rocas',
  pebbles: 'Piedras pequeñas',
  flowers: 'Flores',
  moss: 'Musgo',
};
export const rockFaces = [20, 80, 180, 320, 500];
export const rockRanges = {
  size: [0.2, 4],
  irregularity: [0, 100],
  erosion: [0, 100],
  flatten: [0, 90],
  variation: [0, 100],
} as const;
export type Mixture = Record<keyof typeof plants, number> & {
  enabled: boolean;
  grass: number;
  rock: Record<keyof typeof rockRanges, number> & { faces: number };
};

type Zone = [number, number, number, number, number, Partial<Record<Sky, number>>];
// Mean temperature, humidity, prevailing wind, cloud floor, deciduous litter and weather weights.
const meadow: Zone = [18, 54, 3, 16, 14, { clear: 48, cloudy: 24, rain: 18, storm: 6, fog: 4 }];
const alpine: Zone = [-3, 65, 6, 18, 0, { clear: 32, cloudy: 22, snow: 31, blizzard: 15 }];
const coast: Zone = [23, 79, 7, 21, 6, { clear: 38, cloudy: 22, rain: 19, storm: 14, fog: 7 }];
const arid: Zone = [34, 12, 6, 5, 0, { clear: 61, cloudy: 12, sand: 27 }];
const zones: Record<string, Zone> = {
  'Selva tropical': [28, 94, 3, 36, 52, { rain: 37, storm: 21, fog: 16, cloudy: 14, clear: 12 }],
  Desierto: arid,
  'Mesetas y altiplanos': arid,
  'Montañas alpinas': alpine,
  'Valle de montaña': [13, 63, 3, 18, 16, { clear: 46, cloudy: 20, rain: 16, storm: 7, fog: 7, snow: 4 }],
  'Costa y acantilados': coast,
  Archipiélago: coast,
  Sabana: [29, 33, 4, 9, 8, { clear: 56, cloudy: 14, rain: 12, storm: 8, sand: 10 }],
  'Bosque templado': [15, 72, 4, 23, 75, { clear: 30, cloudy: 27, rain: 20, fog: 17, storm: 6 }],
  'Pantano y humedales': [24, 96, 1.5, 33, 17, { fog: 40, rain: 26, storm: 11, cloudy: 12, clear: 11 }],
  'Cuevas y cavernas': [12, 80, 1, 25, 0, { fog: 48, cloudy: 32, clear: 20 }],
  'Terreno volcánico': [42, 17, 5, 32, 0, { ash: 68, cloudy: 22, clear: 10 }],
};
const clamp = (n: number, fallback: number, [lo, hi]: readonly number[]) =>
  Number.isFinite(n) ? Math.min(hi!, Math.max(lo!, n)) : fallback;
function bounded<T extends object>(ranges: Record<string, readonly number[]>, defaults: T, input?: Partial<T>) {
  for (const key of Object.keys(ranges) as (keyof T & string)[]) {
    defaults[key] = clamp(Number(input?.[key] ?? NaN), Number(defaults[key]), ranges[key]!) as T[typeof key];
  }
  return defaults;
}
export function climateFor(name: string, input?: Partial<BiomeClimateProfile>): BiomeClimateProfile {
  const [temperature, humidity, wind, clouds, leaves, weights] = zones[name] ?? meadow;
  const probabilities = {} as Record<Sky, number>;
  for (const sky of Object.keys(skies) as Sky[])
    probabilities[sky] = clamp(input?.probabilities?.[sky], weights[sky] ?? 0, [0, 100]);
  const p: BiomeClimateProfile = {
    enabled: true,
    mode: input?.mode && Object.hasOwn(skies, input.mode) ? input.mode : 'auto',
    probabilities,
    temperature,
    humidity,
    wind,
    clouds,
    leaves,
    swing: humidity < 30 ? 12 : 5,
    direction: 55,
    gust: 46,
    mist: humidity > 85 ? 29 : 10,
    intensity: 82,
    period: 150,
    transition: 16,
    particles: 65,
    lightning: true,
    lightningInterval: 13,
    atmosphere: true,
    lighting: true,
    wetSurfaces: true,
  };
  for (const k of ['enabled', 'lightning', 'atmosphere', 'lighting', 'wetSurfaces'] as const)
    if (typeof input?.[k] === 'boolean') p[k] = input[k];
  return bounded(climateRanges, p, input);
}
export function mixtureFor(name: string, input?: Partial<Mixture>): Mixture {
  const tropical = name === 'Selva tropical',
    dry = (zones[name] ?? meadow)[1] < 25;
  const mix: Mixture = {
    enabled:
      typeof input?.enabled === 'boolean'
        ? input.enabled
        : tropical || name === 'Desierto' || name === 'Montañas alpinas',
    trees: dry ? 0 : tropical ? 23 : 19,
    bamboo: dry || name === 'Montañas alpinas' ? 0 : tropical ? 21 : 5,
    rocks: name==='Desierto'?2:dry ? 20 : 9,
    pebbles: name==='Desierto'?8:dry ? 34 : 14,
    flowers: dry ? 0 : 15,
    moss: dry ? 0 : tropical ? 28 : 12,
    grass: 100,
    rock: bounded(
      rockRanges,
      {
        size: 1,
        irregularity: 46,
        erosion: 30,
        flatten: 22,
        variation: 32,
        faces: rockFaces.includes(input?.rock?.faces) ? input.rock.faces : 80,
      },
      input?.rock,
    ),
  };
  for (const key of [...Object.keys(plants), 'grass'] as (keyof typeof plants | 'grass')[])
    mix[key] = clamp(input?.[key], mix[key], [0, 100]);
  return mix;
}
export const profileKey = (s: TerrainSettings) => s.landscapeName || 'custom';
export const activeClimate = (s: TerrainSettings) => s.climates?.[profileKey(s)];
export const activeMix = (s: TerrainSettings) => s.mixtures?.[profileKey(s)];
