import type { TerrainSettings } from '../terrain/TerrainSettings';

import { bounded, clamp, meadow, zones } from '../../../server/shared/biomeClimate';
export { climateFor, climateRanges, skies, type BiomeClimateProfile, type Sky } from '../../../server/shared/biomeClimate';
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
