import { climateFor, type BiomeClimateProfile } from './biomeClimate.js';

// min, max, step, default. One set of limits for both weapons and the server.
export const rockControls = {
  small: [0.12, 1.65, 0.01, 0.26],
  large: [0.12, 1.65, 0.01, 1.52],
  thickness: [20, 120, 5, 65],
  breadth: [30, 140, 5, 85],
  embed: [0, 75, 5, 20],
  scatter: [0, 12, 0.25, 5],
  outerShare: [0, 100, 5, 40],
  outerSize: [25, 175, 5, 100],
  bank: [0, 200, 5, 100],
  solids: [0, 8, 1, 4],
  chips: [20, 200, 5, 100],
  bounce: [0, 75, 5, 20],
} as const;
export const zoneControls = {
  radius: [3, 200, 1, 42],
  feather: [1, 100, 1, 32],
  delay: [0, 60, 0.25, 0.25],
  fadeIn: [0, 30, 0.25, 2],
  hold: [0.5, 300, 0.5, 18],
  fadeOut: [0, 60, 0.25, 6],
} as const;
type Limits = Record<string, readonly [number, number, number, number]>;
function read<T extends Limits>(limits: T, raw?: Partial<Record<keyof T, number>>) {
  const result = {} as Record<keyof T, number>;
  for (const k of Object.keys(limits) as (keyof T & string)[]) {
    const [lo, hi, step, initial] = limits[k]!,
      n = raw?.[k];
    result[k] =
      typeof n === 'number' && Number.isFinite(n)
        ? Number((Math.round(Math.max(lo, Math.min(hi, n)) / step) * step).toFixed(2))
        : initial;
  }
  return result;
}
export type RockShape = Record<keyof typeof rockControls, number>;
export type ImpactClimate = Record<keyof typeof zoneControls, number> & { profile: BiomeClimateProfile };
export function rockShape(raw?: Partial<RockShape>): RockShape {
  const o = read(rockControls, raw);
  o.large = Math.max(o.large, o.small);
  return o;
}
export function impactClimate(raw?: Partial<ImpactClimate>, enabled = true): ImpactClimate {
  return {
    ...read(zoneControls, raw),
    profile: climateFor('Terreno volcánico', {
      enabled,
      mode: 'ash',
      mist: 26,
      particles: 85,
      ...raw?.profile,
    }),
  };
}
export type ClimateArea = ImpactClimate & { id: string; x: number; z: number; start: number };
export const MAX_CLIMATE_AREAS = 16;
export function endOfClimate(a: ClimateArea) {
  return a.start + (a.fadeIn + a.hold + a.fadeOut) * 1000;
}
const ease = (v: number) => (v >= 1 ? 1 : v <= 0 ? 0 : v * v * (3 - 2 * v));
export function climateWeight(a: ClimateArea, now: number, x: number, z: number) {
  const end = endOfClimate(a);
  if (!a.profile.enabled || now < a.start || now >= end) return 0;
  const distance = Math.hypot(x - a.x, z - a.z);
  if (distance >= a.radius) return 0;
  const strength =
    a.fadeIn && now < a.start + a.fadeIn * 1000
      ? ease((now - a.start) / (a.fadeIn * 1000))
      : a.fadeOut
        ? ease((end - now) / (a.fadeOut * 1000))
        : 1;
  return strength * ease(((1 - distance / a.radius) * 100) / a.feather);
}
