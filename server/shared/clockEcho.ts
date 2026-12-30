import type { Vector3 } from '../types.js';
import type { BladeCue } from './sword.js';

export type EchoSettings = { radius: number; field: number; push: number };
export type ClockEcho = Pick<BladeCue, 'id' | 'owner' | 'origin' | 'stamp' | 'dx' | 'dz'> &
  EchoSettings & {
    damage: number;
    start?: number;
    witnesses?: string[];
    stride: number;
    revived?: boolean;
  };

// Milliseconds relative to the end of the role's death animation.
export const MARK_MS = 12000,
  PILLAR_MS = 1450,
  WALK_MS = PILLAR_MS + 3000,
  REVIVE_MS = WALK_MS + 2200,
  WAVE_MS = REVIVE_MS + 320,
  END_MS = WAVE_MS + 820;
export function markClock(cue: BladeCue, settings: EchoSettings, damage: number): ClockEcho {
  const { id, owner, stamp, origin, dx, dz } = cue;
  return { id, owner, stamp, origin: { ...origin }, dx, dz, ...settings, damage, stride: 0 };
}
export function armed(e: ClockEcho, now: number) {
  return e.start === undefined && now >= e.stamp && now < e.stamp + MARK_MS;
}
export function startReturn(e: ClockEcho, now: number, delay: unknown, stride: unknown) {
  if (!armed(e, now)) return false;
  e.start =
    now +
    (typeof delay === 'number' && Number.isFinite(delay)
      ? Math.round(Math.max(900, Math.min(8000, delay)))
      : 2000);
  e.stride = typeof stride === 'number' && Number.isFinite(stride) ? Math.min(2.6, Math.max(0, stride)) : 0;
  return true;
}
export function echoEnd(e: ClockEcho) {
  return e.start === undefined ? e.stamp + MARK_MS : e.start + END_MS;
}
export function watchingEcho(e: ClockEcho, id: string, now: number) {
  return e.start !== undefined && now >= e.start && now < e.start + WAVE_MS && !!e.witnesses?.includes(id);
}
export function echoDistance(e: ClockEcho, p: Vector3) {
  return Math.hypot(p.x - e.origin.x, p.y - e.origin.y, p.z - e.origin.z);
}
// A short acceleration and brake, with an even walking speed between them.
// The same distance drives footfalls on the caster and every spectator.
export function walkProgress(age: number) {
  const t = Math.max(0, Math.min(1, (age - WALK_MS) / (REVIVE_MS - WALK_MS)));
  const ramp = 0.15;
  if (t < ramp) return (t * t) / (2 * ramp * (1 - ramp));
  if (t > 1 - ramp) return 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp));
  return (t - ramp * 0.5) / (1 - ramp);
}
export function exitPoint(e: ClockEcho, age: number) {
  const d = e.stride * walkProgress(age);
  return { x: e.origin.x + e.dx * d, y: e.origin.y, z: e.origin.z + e.dz * d };
}
export function echoImpulse(e: ClockEcho, p: Vector3) {
  const x = p.x - e.origin.x,
    z = p.z - e.origin.z,
    d = Math.hypot(x, z);
  const speed = e.push * (1 - 0.48 * Math.min(1, d / e.radius));
  return { x: (d > 0.01 ? x / d : e.dx) * speed, y: speed * 0.42, z: (d > 0.01 ? z / d : e.dz) * speed };
}
