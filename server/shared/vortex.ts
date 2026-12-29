import type { Vector3 } from '../types.js';
import { riftSettings, riftStart, RIFT_IMPACT_MS, type RiftCast } from './rift.js';
import type { BladeCue } from './sword.js';

export const CHARGE_MS = 3200,
  FLIGHT_MS = 1450,
  MIN_CHARGE = 850,
  PULSE_MS = 300;
// Finite sentinel survives JSON snapshots. Only a release schedules the flight.
export const HELD = Number.MAX_SAFE_INTEGER;
export const vortexControls = {
  airSpeed: [0, 8, 0.1, 1.7],
  height: [1, 12, 0.25, 4.25],
  charge: [1, 30, 0.1, CHARGE_MS / 1000],
  ground: [3, 24, 1, 13],
  structures: [3, 28, 1, 16],
  core: [0, 14, 1, 7],
  depth: [0.5, 12, 0.5, 4],
  pull: [0, 200, 5, 100],
  gravity: [0, 100, 5, 20],
  resistance: [0, 100, 5, 65],
  objects: [0, 200, 5, 100],
  pause: [0, 2, 0.05, 0.45],
  push: [0, 200, 5, 100],
  fire: [0, 12, 0.5, 5],
  shake: [0, 150, 5, 85],
  heat: [0, 150, 5, 90],
} as const;
export type VortexOptions = Record<keyof typeof vortexControls, number> & { hold: boolean };
export function vortexOptions(raw?: Partial<VortexOptions>): VortexOptions {
  const result = { hold: raw?.hold === true } as VortexOptions;
  for (const key of Object.keys(vortexControls) as (keyof typeof vortexControls)[]) {
    const [min, max, step, base] = vortexControls[key],
      n = raw?.[key];
    result[key] =
      typeof n === 'number' && Number.isFinite(n)
        ? Number((Math.round(Math.max(min, Math.min(max, n)) / step) * step).toFixed(2))
        : base;
  }
  result.core = Math.min(result.core, result.structures);
  return result;
}
export function chargeDuration(o: VortexOptions) {
  return o.hold ? HELD : Math.round(o.charge * 1000);
}
export type Vortex = {
  id: string;
  owner: string;
  origin: Vector3;
  stamp: number;
  launch: number;
  dx: number;
  dz: number;
  landingY: number;
  radius: number;
  factor: number;
  options: VortexOptions;
};
export function createVortex(
  a: BladeCue,
  radius: number,
  settings?: VortexOptions,
  elevation?: unknown,
): Vortex {
  const options = vortexOptions(settings);
  return {
    id: a.id,
    owner: a.owner,
    origin: { ...a.origin },
    stamp: a.stamp,
    landingY: landingHeight(a.origin.y, elevation),
    launch: options.hold ? HELD : a.stamp + chargeDuration(options),
    dx: a.dx,
    dz: a.dz,
    radius,
    factor: a.factor ?? 1,
    options,
  };
}
// The editor terrain sampler lives on the client. Accept only a bounded
// elevation hint, never a destination, a target list or a damage value.
function landingHeight(origin: number, hint: unknown) {
  return typeof hint === 'number' && Number.isFinite(hint)
    ? Math.min(origin + 32, Math.max(origin - 32, hint))
    : origin;
}
export function throwVortex(v: Vortex, now: number, dx: number, dz: number, elevation?: unknown) {
  if (now >= v.launch || (v.options.hold ? v.launch !== HELD : now < v.stamp + MIN_CHARGE)) return false;
  v.launch = Math.max(now, v.stamp + MIN_CHARGE);
  v.landingY = landingHeight(v.origin.y, elevation);
  v.dx = dx;
  v.dz = dz;
  return true;
}
export const blastTime = (v: Vortex) => v.launch + FLIGHT_MS + Math.round(v.options.pause * 1000);
export const endTime = (v: Vortex) => blastTime(v) + Math.max(2150, v.options.fire * 1000 + 600);
export function vortexPoint(v: Vortex, now: number) {
  const t = Math.max(0, Math.min(1, (now - v.launch) / FLIGHT_MS));
  const rise = Math.min(1, Math.max(0, (Math.min(now, v.launch) - v.stamp) / 1700));
  const d = 32 * t * (0.6 + 0.4 * t);
  return {
    x: v.origin.x + v.dx * d,
    y:
      v.origin.y +
      (v.landingY - v.origin.y) * t * t +
      1.2 +
      (2 + (v.options.height + 2.3) * rise * (2 - rise)) * (1 - t * t),
    z: v.origin.z + v.dz * d,
  };
}
// A smooth local force for each motion step. The server samples the same field
// for damage. No accumulated velocity to replay after resuming a hidden tab.
export function vortexField(v: Vortex, now: number, p: Vector3, offset = 1, blast = false) {
  const c = vortexPoint(v, now),
    x = c.x - p.x,
    z = c.z - p.z,
    y = c.y - p.y - offset;
  const dist = Math.hypot(x, z, y * 0.55),
    radius = v.radius * (blast ? 1.35 : 1);
  if (!Number.isFinite(dist) || dist >= radius) return;
  const strength = 1 - dist / radius;
  const intensity = strength * Math.min(1, Math.max(0, (now - v.stamp) / 600));
  const magnitude =
    (blast ? (-(5 + strength * 11) * v.options.push) / 100 : (11 * intensity * v.options.pull) / 100) /
    Math.max(1.5, Math.hypot(x, z));
  return {
    strength,
    intensity,
    x: x * magnitude,
    z: z * magnitude,
    y: blast
      ? ((4 + 6 * strength) * v.options.push) / 100
      : (Math.max(-6, Math.min(9, y * 1.8)) * intensity * v.options.pull) / 100,
  };
}
export function vortexHit(v: Vortex, now: number, p: Vector3, blast: boolean) {
  const f = vortexField(v, now, p, 1, blast);
  if (!f) return;
  return {
    damage: Math.max(
      1,
      Math.round(v.factor * (blast ? 110 * (0.22 + 0.78 * f.strength) : 2 + 4 * f.strength)),
    ),
    impulse: { x: f.x, y: f.y, z: f.z },
  };
}
// Expand the same opening at most twice. Never append per-frame terrain edits.
export function crackStage(v: Vortex, now: number) {
  const t = Math.min(v.launch, now) - v.stamp;
  return t >= 2400 ? 3 : t >= 1320 ? 2 : t >= 460 ? 1 : 0;
}
export function scarTime(v: Vortex, phase: number) {
  return phase === 0 ? v.stamp + 460 : phase === 1 ? v.launch + 620 : blastTime(v);
}
export function vortexScar(v: Vortex, phase: number, stage = 3): RiftCast {
  const path = phase === 1,
    final = phase === 2,
    o = v.options;
  const growth = phase === 0 ? [0, 0.48, 0.76, 1][stage]! : 1;
  const width = path ? o.ground * 1.2 : 2 * o.ground * growth * (final ? 1.12 : 1);
  const length = path ? 28 : width;
  const d = (final ? 32 : path ? 14 : 0) - length * 0.5 - riftStart;
  return {
    ...riftSettings({
      damage: 0,
      breakProps: true,
      structuralGravity: true,
      keepRemnants: false,
      fallPhysics: false,
      debrisPhysics: false,
      chips: 0,
      shake: 0,
    }),
    vortex: v.id,
    id: v.id + '-scar-' + phase,
    owner: v.owner,
    vortexReach: o.structures * growth * (path ? 0.65 : 1),
    vortexCore: o.core * growth,
    time: scarTime(v, phase) - RIFT_IMPACT_MS,
    dx: v.dx,
    dz: v.dz,
    x: v.origin.x + v.dx * d,
    z: v.origin.z + v.dz * d,
    y: final ? v.landingY : v.origin.y,
    tilt: 0,
    width,
    length,
    depth: o.depth * growth * (final ? 1.7 : 1),
    round: !path,
  };
}
