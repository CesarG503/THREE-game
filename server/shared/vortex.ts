import { impactClimate, rockShape, type ImpactClimate, type RockShape } from './impactEnvironment.js';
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
  airSpeed: [0, 24, 0.1, 7],
  range: [8, 80, 1, 55],
  destruction: [1, 2, 1, 2],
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
  rockCount: [0, 24, 1, 16],
  rockForce: [0, 180, 5, 100],
  scree: [0, 180, 5, 100],
  fireHeight: [35, 220, 5, 100],
  fireSpeedFX: [25, 200, 5, 100],
  fireTurbulence: [0, 175, 5, 100],
  fireWind: [0, 200, 5, 100],
  fireFade: [0.25, 5, 0.25, 1.75],
  fireSmoke: [0, 180, 5, 90],
  fireSparks: [0, 8, 1, 4],
  fireMix: [5, 95, 5, 40],
  fire: [0, 12, 0.5, 5],
  fireSpread: [0, 14, 0.5, 6],
  fireSpeed: [1, 15, 0.5, 6],
  fireDamage: [0, 100, 1, 8],
  fireInterval: [0.25, 3, 0.05, 0.75],
  fireClimb: [0, 10, 0.25, 4],
  shake: [0, 150, 5, 85],
  heat: [0, 150, 5, 90],
} as const;
export type VortexOptions = Record<keyof typeof vortexControls, number> & {
  fireStyle: 'realistic' | 'stylized' | 'hybrid';
  impactClimate: ImpactClimate;
  rocks: RockShape;
  hold: boolean;
  fireStructures: boolean;
  fireSelf: boolean;
};
export function vortexOptions(raw?: Partial<VortexOptions>): VortexOptions {
  const result = {
    fireStyle: raw?.fireStyle === 'realistic' || raw?.fireStyle === 'stylized' ? raw.fireStyle : 'hybrid',
    rocks: rockShape(raw?.rocks),
    impactClimate: impactClimate(raw?.impactClimate),
    hold: raw?.hold === true,
    fireStructures: raw?.fireStructures !== false,
    fireSelf: raw?.fireSelf === true,
  } as VortexOptions;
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
export type DescentSettings = {
  radius: number;
  duration: number;
  scale: number;
  field: number;
  options: VortexOptions;
};
export type Witness = { id: string; position: Vector3; team?: string };
export type Descent = {
  center: Vector3;
  sampled?: boolean;
  target?: string;
  witnesses: string[];
  duration: number;
  scale: number;
};
export type Vortex = {
  descent?: Descent;
  pillar?: { damage: number; destroy: boolean; props: boolean };
  id: string;
  owner: string;
  origin: Vector3;
  baseY: number;
  distance: number;
  targeted?: boolean;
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
    baseY: a.origin.y,
    distance: Math.min(32, options.range),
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
// Select once at activation. Allies watch the same shot but never win the
// target search. The focus remains fixed even if someone leaves the room.
export function summonSword(c: BladeCue, settings: DescentSettings, players: Witness[]) {
  const team = players.find((p) => p.id === c.owner)?.team;
  const witnesses: string[] = [c.owner];
  let target: Witness | undefined,
    best = Infinity;
  for (const p of players) {
    if (p.id === c.owner) continue;
    const d = Math.hypot(p.position.x - c.origin.x, p.position.y - c.origin.y, p.position.z - c.origin.z);
    if (!Number.isFinite(d) || d > settings.radius) continue;
    witnesses.push(p.id);
    if (team && team === p.team) continue;
    if (d < best || (d === best && target && p.id < target.id)) {
      target = p;
      best = d;
    }
  }
  const v = createVortex(c, settings.field, settings.options);
  v.origin = { ...(target?.position ?? c.origin) };
  v.baseY = v.landingY = v.origin.y;
  v.distance = 0;
  v.targeted = true;
  v.launch = c.stamp;
  v.descent = {
    center: { ...c.origin },
    target: target?.id,
    witnesses,
    duration: settings.duration,
    scale: settings.scale / 100,
  };
  return v;
}
export function watchingDescent(v: Vortex, id: string, now: number) {
  return !!v.descent && now >= v.stamp && now < blastTime(v) && v.descent.witnesses.includes(id);
}
// Only the camera can pick a face. Derive the launch vector from the current
// room position, bound the pick and freeze it once the flight starts.
export function aimVortex(v: Vortex, target?: Vector3) {
  if (!target || ![target.x, target.y, target.z].every(Number.isFinite)) return false;
  const x = target.x - v.origin.x,
    z = target.z - v.origin.z,
    d = Math.hypot(x, z);
  if (!Number.isFinite(d)) return false;
  if (d > 0.00001) {
    v.dx = x / d;
    v.dz = z / d;
  }
  v.targeted = true;
  v.distance = Math.min(v.options.range, d);
  v.landingY = landingHeight(v.origin.y, target.y);
  return true;
}
// A tap can queue a throw before the minimum lift time. Freeze both ends
// of the arc on release, even while the caster is finishing that animation.
export function aimingVortex(v: Vortex, now: number) {
  return !v.descent && !v.pillar && now < v.launch && (!v.options.hold || v.launch === HELD);
}
export function followCaster(v: Vortex, p: Vector3, now: number) {
  if (!aimingVortex(v, now) || ![p.x, p.y, p.z].every(Number.isFinite)) return;
  v.origin.x = p.x;
  v.origin.z = p.z;
  if (now - v.stamp > 1700) v.origin.y = p.y - v.options.height;
}
export type Trail = { x: number; z: number; stage: number; stamp: number; seq: number };
export function trailScar(v: Vortex, now: number, t: Trail) {
  const stage = crackStage(v, now);
  if (!stage) return;
  const moved =
    t.stage > 0 &&
    Math.hypot(v.origin.x - t.x, v.origin.z - t.z) > Math.max(2, v.options.ground * 0.64) &&
    now - t.stamp >= 550 &&
    now < v.launch;
  if (!moved && stage <= t.stage) return;
  if (moved) t.seq++;
  Object.assign(t, { stage, x: v.origin.x, z: v.origin.z, stamp: now });
  const cut = vortexScar(v, 0, stage);
  if (t.seq) cut.id += '-' + t.seq;
  cut.time = now - RIFT_IMPACT_MS;
  return cut;
}
export const newTrail = (): Trail => ({ x: 0, z: 0, stamp: 0, stage: 0, seq: 0 });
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
export const landingTime = (v: Vortex) => v.launch + (v.pillar ? 0 : (v.descent?.duration ?? FLIGHT_MS));
export const blastTime = (v: Vortex) => landingTime(v) + Math.round(v.options.pause * 1000);
export const endTime = (v: Vortex) => blastTime(v) + Math.max(2150, v.options.fire * 1000 + 600);
export function vortexPoint(v: Vortex, now: number) {
  if (v.pillar) return v.origin;
  if (v.descent) {
    // Sample the exported #89 sword tip during emergence and final dive.
    const s = 6.25 * Math.max(0, Math.min(1, (now - v.stamp) / v.descent.duration));
    const u = Math.max(0, (s - 3.5) / 2.75);
    const y =
      s < 3
        ? 26.5 + 24 * Math.min(1, (3 - s) / 1.05) ** 3
        : 26.5 * (1 - (u < 0.25 ? 2 * u * u : u - 0.125) / 0.875);
    return { x: v.origin.x, y: v.landingY + v.descent.scale * y, z: v.origin.z };
  }
  const t = Math.max(0, Math.min(1, (now - v.launch) / FLIGHT_MS));
  return flightPoint(v, t, Math.min(now, v.launch));
}
export function flightPoint(v: Vortex, t: number, launch: number, out: Vector3 = { x: 0, y: 0, z: 0 }) {
  const rise = Math.min(1, Math.max(0, (launch - v.stamp) / 1700));
  const d = v.distance * t * (0.6 + 0.4 * t);
  out.x = v.origin.x + v.dx * d;
  out.z = v.origin.z + v.dz * d;
  const initial = v.origin.y + 3.2 + (v.options.height + 2.3) * rise * (2 - rise);
  const destination = v.landingY + (v.targeted ? 0 : 1.2);
  out.y = initial * (1 - t * t) + destination * t * t;
  return out;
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
      v.pillar ? 0 : 1,
      Math.round(
        v.factor * (blast ? (v.pillar?.damage ?? 110) * (0.22 + 0.78 * f.strength) : 2 + 4 * f.strength),
      ),
    ),
    impulse: { x: f.x, y: f.y, z: f.z },
  };
}
// Expand the same opening at most twice. Never append per-frame terrain edits.
export const CRACK_TIMES = [460, 1320, 2400] as const;
export function crackStage(v: Vortex, now: number) {
  const t = Math.min(v.launch, now) - v.stamp;
  return t >= CRACK_TIMES[2] ? 3 : t >= CRACK_TIMES[1] ? 2 : t >= CRACK_TIMES[0] ? 1 : 0;
}
export function scarTime(v: Vortex, phase: number) {
  return phase === 0 ? v.stamp + CRACK_TIMES[0] : phase === 1 ? v.launch + 620 : blastTime(v);
}
export function vortexScar(v: Vortex, phase: number, stage = 3): RiftCast {
  const path = phase === 1,
    final = phase === 2,
    o = v.options;
  const growth = phase === 0 ? [0, 0.48, 0.76, 1][stage]! : 1;
  const width = path ? o.ground * 1.2 : 2 * o.ground * growth * (final ? 1.12 : 1);
  const length = path ? Math.max(0.2, v.distance * 0.875) : width;
  const d = (final ? v.distance : path ? length * 0.5 : 0) - length * 0.5 - riftStart;
  return {
    ...riftSettings({
      damage: 0,
      rocks: o.rocks,
      impactClimate: final ? o.impactClimate : undefined,
      rockCount: final ? o.rockCount : 0,
      rockForce: o.rockForce,
      scree: o.scree,
      destruction: o.destruction === 1 ? 1 : 2,
      breakProps: v.pillar?.props ?? true,
      structuralGravity: v.pillar?.props ?? true,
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
    depth: o.depth * growth * (final && !v.pillar ? 1.7 : 1),
    round: !path,
  };
}
