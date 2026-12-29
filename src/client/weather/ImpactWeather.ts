import { climateWeight, type ClimateArea } from '../../../server/shared/impactEnvironment';
import { climateFor, type BiomeClimateProfile } from './BiomeManager';
import { sampleWeather, type Weather } from './DynamicWeather';

const calm = climateFor('custom', {
  enabled: false,
  atmosphere: false,
  lighting: false,
  wetSurfaces: false,
  wind: 0,
  clouds: 0,
  mist: 0,
  leaves: 0,
  mode: 'clear',
});
type WeatherLayer = { p: BiomeClimateProfile; w: Weather; lighting: number; sky: number };
const amounts = [
  'rain',
  'snow',
  'sand',
  'ash',
  'storm',
  'gale',
  'temperature',
  'humidity',
  'cloudCover',
  'fog',
  'speed',
  'flash',
  'wet',
  'heat',
] as const;

// Evaluate only at the observer. Each layer starts at the collision's server time,
// independent of the day clock. Newer zones fade over older ones, never add light.
export function impactWeather(
  areas: readonly ClimateArea[],
  now: number,
  x: number,
  z: number,
  sun: number,
  base?: WeatherLayer,
) {
  let result: WeatherLayer | undefined;
  let boundary: ClimateArea | undefined;
  let dominant = 0;
  for (const a of areas) {
    const t = climateWeight(a, now, x, z);
    if (!t) continue;
    const q = a.profile;
    const sample = sampleWeather(
      q,
      Math.floor(a.start) ^ Math.round(a.x * 31 + a.z * 71),
      (now - a.start) * 0.001,
      sun,
    );
    if (!result)
      result = {
        p: { ...(base?.p ?? calm) },
        w: base ? { ...base.w } : sampleWeather(calm, 0, 0, sun),
        lighting: base?.lighting ?? 0,
        sky: base?.sky ?? 0,
      };
    const { p, w } = result;
    const mix = (v: number, target: number) => v + (target - v) * t;
    for (const k of amounts) w[k] = mix(w[k], sample[k]);
    for (const k of ['particles', 'leaves', 'wind', 'gust'] as const) p[k] = mix(p[k], q[k]);
    p.direction = (p.direction + (((q.direction - p.direction + 540) % 360) - 180) * t + 360) % 360;
    p.enabled = true;
    p.wetSurfaces ||= q.wetSurfaces;
    result.lighting = mix(result.lighting, Number(q.lighting));
    result.sky = mix(result.sky, Number(q.atmosphere));
    p.lighting = result.lighting > 0;
    p.atmosphere = result.sky > 0;
    if (sample.flash > 0) w.strike = sample.strike;
    dominant *= 1 - t;
    if (t >= dominant) {
      dominant = t;
      boundary = a;
      if (t >= 0.5 || !base) {
        w.mode = sample.mode;
        w.prev = sample.prev;
        w.blend = sample.blend;
      }
    }
  }
  return result && { ...result, boundary };
}
