import { skies } from './BiomeManager';
import type { BiomeClimateProfile, Sky } from './BiomeManager';
const kinds = Object.keys(skies) as Sky[];
export function weatherRandom(seed: number, slot: number) {
  let v = Math.imul(slot, 0x9e3779b1) ^ seed;
  v = Math.imul(v ^ (v >>> 16), 0x21f0aaad);
  v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
  return ((v ^ (v >>> 15)) >>> 0) / 4294967296;
}
function choose(p: BiomeClimateProfile, seed: number, slot: number): Sky {
  if (p.mode !== 'auto') return p.mode;
  let sum = 0;
  for (const k of kinds) sum += p.probabilities[k];
  let at = weatherRandom(seed, slot) * sum;
  for (const k of kinds) if ((at -= p.probabilities[k]) < 0) return k;
  return 'clear';
}
const saturate = (x: number) => Math.max(0, Math.min(1, x));

// Constant work on seek, resume or late join. Slot zero starts on its own weather.
export function sampleWeather(p: BiomeClimateProfile, seed: number, seconds: number, sunY: number) {
  const index = Math.floor(seconds / p.period);
  const prev = choose(p, seed, Math.max(0, index - 1)),
    mode = choose(p, seed, index);
  const transition = Math.min(p.transition, p.period * 0.8);
  const t = transition ? saturate((seconds - index * p.period) / transition) : 1,
    blend = t * t * (3 - 2 * t);
  const strength = p.enabled ? p.intensity / 100 : 0;
  const amount = (kind: Sky) => strength * ((prev === kind ? 1 - blend : 0) + (mode === kind ? blend : 0));
  const storm = amount('storm'),
    gale = amount('blizzard'),
    sand = amount('sand'),
    ash = amount('ash');
  const rain = storm + amount('rain') * 0.75,
    snow = gale + amount('snow') * 0.76;
  const temperature = p.temperature + p.swing * sunY - 5 * rain - 8 * snow + 6 * ash;
  const humidity = saturate(p.humidity / 100 + 0.32 * rain + 0.24 * amount('fog') - 0.2 * sand);
  const cloudCover = saturate(
    p.clouds / 100 +
      0.78 * rain +
      0.66 * snow +
      0.58 * amount('cloudy') +
      0.35 * amount('fog') +
      0.52 * ash +
      0.42 * sand,
  );
  const fog = saturate(
    (p.mist / 100) * (0.35 + humidity) +
      0.82 * amount('fog') +
      0.34 * rain +
      0.44 * snow +
      0.37 * gale +
      0.96 * sand +
      0.49 * ash,
  );
  const speed = p.wind * (1 + 1.85 * storm + 2.2 * gale + 2.5 * sand + 0.34 * rain);
  const strike = Math.floor(seconds / p.lightningInterval);
  const delay =
    (seconds % p.lightningInterval) - p.lightningInterval * (0.15 + 0.66 * weatherRandom(seed + 673, strike));
  const flash =
    !p.lightning || delay < 0 || delay > 0.62
      ? 0
      : storm * (Math.exp(-delay * 9) + 0.46 * Math.exp(-Math.abs(delay - 0.17) * 27));
  return {
    mode,
    prev,
    blend,
    rain,
    snow,
    sand,
    ash,
    storm,
    gale,
    temperature,
    humidity,
    cloudCover,
    fog,
    speed,
    flash,
    strike,
    wet: p.wetSurfaces ? rain : 0,
    daylight: saturate((sunY + 0.13) * 3.65),
    heat: saturate((temperature - 30) / 25),
  };
}
export type Weather = ReturnType<typeof sampleWeather>;

// Sample each climate at the same absolute instant before mixing. Storms and wind
// have their own schedules, even when the neighbouring region is clear.
export function regionalWeather(
  regions: import('../terrain/WorldBiomes').Region[],
  climates: Record<string, BiomeClimateProfile>,
  seed: number,
  seconds: number,
  sun: number,
) {
  const strongest = regions.reduce((a, b) => (a.weight >= b.weight ? a : b));
  const p = { ...climates[strongest.profile.landscapeName]! };
  const w = sampleWeather(p, seed, seconds, sun);
  const fields = [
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
  for (const key of fields) w[key] = 0;
  p.particles = p.leaves = p.wind = p.gust = 0;
  p.lighting = p.atmosphere = p.wetSurfaces = false;
  let dx = 0,
    dz = 0,
    active = 0,
    lighting = 0,
    sky = 0;
  for (const { weight, profile } of regions) {
    const climate = climates[profile.landscapeName]!;
    if (!climate?.enabled) continue;
    active += weight;
    const local = sampleWeather(climate, seed, seconds, sun);
    for (const key of fields) w[key] += local[key] * weight;
    for (const key of ['particles', 'leaves', 'wind', 'gust'] as const) p[key] += climate[key] * weight;
    const angle = (climate.direction * Math.PI) / 180;
    dx += Math.cos(angle) * weight * local.speed;
    dz += Math.sin(angle) * weight * local.speed;
    if (climate.lighting) lighting += weight;
    if (climate.atmosphere) sky += weight;
    p.wetSurfaces ||= climate.wetSurfaces;
    if (local.flash > 0) w.strike = local.strike;
  }
  p.direction = (Math.atan2(dz, dx) * 180) / Math.PI;
  p.lighting = lighting > 0;
  p.atmosphere = sky > 0;
  return { p, w, active, lighting, sky };
}
