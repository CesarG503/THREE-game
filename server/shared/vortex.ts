import type { Vector3 } from '../types.js';
import { riftSettings, riftStart, RIFT_IMPACT_MS, type RiftCast } from './rift.js';
import type { BladeCue } from './sword.js';

export const CHARGE_MS = 3200,
  FLIGHT_MS = 1450,
  MIN_CHARGE = 850,
  PULSE_MS = 300;
export type Vortex = {
  id: string;
  owner: string;
  origin: Vector3;
  stamp: number;
  launch: number;
  dx: number;
  dz: number;
  radius: number;
  factor: number;
};
export function createVortex(a: BladeCue, radius: number): Vortex {
  return {
    id: a.id,
    owner: a.owner,
    origin: { ...a.origin },
    stamp: a.stamp,
    launch: a.stamp + CHARGE_MS,
    dx: a.dx,
    dz: a.dz,
    radius,
    factor: a.factor ?? 1,
  };
}
export function throwVortex(v: Vortex, now: number, dx: number, dz: number) {
  if (now < v.stamp + MIN_CHARGE || now >= v.launch) return false;
  v.launch = now;
  v.dx = dx;
  v.dz = dz;
  return true;
}
export function vortexPoint(v: Vortex, now: number) {
  const t = Math.max(0, Math.min(1, (now - v.launch) / FLIGHT_MS));
  const rise = Math.min(1, Math.max(0, (Math.min(now, v.launch) - v.stamp) / 1700));
  const d = 32 * t * (0.6 + 0.4 * t);
  return {
    x: v.origin.x + v.dx * d,
    y: v.origin.y + 1.2 + (2 + 6.55 * rise * (2 - rise)) * (1 - t * t),
    z: v.origin.z + v.dz * d,
  };
}
export function vortexHit(v: Vortex, now: number, p: Vector3, blast: boolean) {
  const c = vortexPoint(v, now),
    x = c.x - p.x,
    z = c.z - p.z,
    y = c.y - p.y - 1;
  const dist = Math.hypot(x, z, y * 0.55),
    radius = v.radius * (blast ? 1.35 : 1);
  if (!Number.isFinite(dist) || dist > radius) return;
  const strength = 1 - dist / radius;
  const magnitude =
    ((blast ? -1 : 1) * (blast ? 5 + strength * 11 : 1.8 + strength * 3.7)) / Math.max(1, Math.hypot(x, z));
  return {
    damage: Math.max(1, Math.round(v.factor * (blast ? 110 * (0.22 + 0.78 * strength) : 2 + 4 * strength))),
    impulse: {
      x: x * magnitude,
      y: blast ? 4 + 6 * strength : Math.max(-3, Math.min(5, y * 1.9)),
      z: z * magnitude,
    },
  };
}
// Three bounded changes to the shared fracture history, never one cut per frame.
export function scarTime(v: Vortex, phase: number) {
  return [v.stamp + 460, v.launch + 620, v.launch + FLIGHT_MS][phase]!;
}
export function vortexScar(v: Vortex, phase: number): RiftCast {
  const path = phase === 1,
    final = phase === 2;
  const width = path ? v.radius * 0.96 : final ? v.radius * 2 : v.radius * 0.82;
  const length = path ? 27 : width;
  const d = (final ? 32 : path ? 13.5 : 0) - length * 0.5 - riftStart;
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
    time: scarTime(v, phase) - RIFT_IMPACT_MS,
    dx: v.dx,
    dz: v.dz,
    x: v.origin.x + v.dx * d,
    z: v.origin.z + v.dz * d,
    y: v.origin.y,
    tilt: 0,
    width,
    length,
    depth: final ? v.radius * 0.7 : path ? 4 : 2.2,
    round: !path,
  };
}
