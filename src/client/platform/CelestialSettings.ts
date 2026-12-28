export const celestialStyles = { realistic: 'Realista', poly: 'Low poly', fantasy: 'Fantasía', anime: 'Anime' };
export type CelestialStyle = keyof typeof celestialStyles;
export interface CelestialSettings {
  sun: CelestialStyle;
  moon: CelestialStyle;
  autoPhase: boolean;
  phase: number;
  period: number;
  tilt: number;
  rays: boolean;
  rayStrength: number;
  rayLength: number;
  rayCount: number;
  stars: number;
  twinkle: number;
}
export function celestialSettings(input?: Partial<CelestialSettings>): CelestialSettings {
  const style = (s: CelestialStyle | undefined): CelestialStyle =>
    s && Object.hasOwn(celestialStyles, s) ? s : 'realistic';
  const n = (v: number | undefined, d: number, lo: number, hi: number) =>
    Number.isFinite(v) ? Math.max(lo, Math.min(hi, v!)) : d;
  return {
    sun: style(input?.sun),
    moon: style(input?.moon),
    autoPhase: input?.autoPhase !== false,
    phase: n(input?.phase, 50, 0, 100),
    period: n(input?.period, 29.53, 1, 365),
    tilt: n(input?.tilt, 0, -180, 180),
    rays: input?.rays !== false,
    rayStrength: n(input?.rayStrength, 35, 0, 100),
    rayLength: n(input?.rayLength, 12, 2, 40),
    rayCount: Math.round(n(input?.rayCount, 12, 4, 40)),
    stars: n(input?.stars, 100, 0, 100),
    twinkle: n(input?.twinkle, 28, 0, 100),
  };
}
export function moonPhase(s: CelestialSettings, day: number, hour: number) {
  const t = s.phase / 100 + (s.autoPhase ? (day + hour / 24) / s.period : 0);
  return t - Math.floor(t);
}

// Positive azimuth runs from north towards east, matching Three's spherical coordinates.
// Construct a tangent perpendicular to the actual Sun, including custom solar paths.
export function lunarPosition(x: number, y: number, z: number, phase: number, azimuth: number) {
  const c = Math.cos(azimuth),
    s = Math.sin(azimuth);
  let dx = s * y,
    dy = -s * x - c * z,
    dz = c * y;
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-7) {
    dx = dz = 0;
    dy = 1;
  } else {
    dx /= length;
    dy /= length;
    dz /= length;
  }
  const arc = phase * Math.PI * 2,
    a = Math.cos(arc),
    b = Math.sin(arc);
  return { x: x * a + dx * b, y: y * a + dy * b, z: z * a + dz * b, dx, dy, dz };
}
