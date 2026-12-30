import { impactClimate, rockShape, type ImpactClimate, type RockShape } from './impactEnvironment.js';
// The cut and its optional physical debris are separate. Cosmetic particles stay local.
export interface RiftSettings {
  destruction: 1 | 2;
  impactClimate: ImpactClimate;
  rocks: RockShape;
  rockCount: number;
  rockForce: number;
  scree: number;
  length: number;
  width: number;
  depth: number;
  cooldown: number;
  damage: number;
  walkSlow: number;
  turnSlow: number;
  shake: number;
  shakeRadius: number;
  aura: number;
  fallDensity: number;
  fallMinHeight: number;
  fallDamage: number;
  fallMaxDamage: number;
  fallStrength: number;
  fallBodies: number;
  chainBreak: boolean;
  fallPhysics: boolean;
  fallPlayers: boolean;
  ridgeHeight: number;
  breakProps: boolean;
  flash: number;
  pulse: number;
  lightning: number;
  structuralGravity: boolean;
  keepRemnants: boolean;
  chips: number;
  impactDamage: number;
  impactPush: number;
  impactSpeed: number;
  impactMaxDamage: number;
  impactMaxPush: number;
  impactInterval: number;
  impactSelf: boolean;
  debrisPhysics: boolean;
  debrisPlayers: boolean;
  debrisCount: number;
  debrisLife: number;
  debrisSize: number;
  debrisForce: number;
  debrisBounce: number;
  debrisMass: number;
  debrisFriction: number;
}
export const RIFT_ID = 'magic_rift';
export const MAX_RIFTS = 10;
export const RIFT_IMPACT_MS = 510;
export const riftRanges = {
  length: [12, 65, 40],
  width: [4, 16, 10],
  depth: [0.1, 18, 11],
  ridgeHeight: [0, 4, 2.1],
  cooldown: [4, 60, 7],
  damage: [0, 500, 100],
  walkSlow: [0, 100, 45],
  turnSlow: [0, 100, 35],
  shake: [0, 100, 48],
  shakeRadius: [1, 100, 38],
  aura: [0, 150, 100],
  fallDensity: [5, 500, 85],
  fallMinHeight: [0.1, 12, 0.6],
  fallDamage: [0, 300, 100],
  fallMaxDamage: [0, 500, 150],
  fallStrength: [1, 500, 30],
  fallBodies: [1, 12, 8],
  flash: [0, 100, 70],
  pulse: [0, 100, 65],
  lightning: [0, 100, 85],
  rockCount: [0, 24, 16],
  rockForce: [0, 180, 100],
  scree: [0, 180, 100],
  chips: [0, 16, 7],
  impactDamage: [0, 300, 100],
  impactPush: [0, 300, 100],
  impactSpeed: [1, 25, 4],
  impactMaxDamage: [0, 150, 35],
  impactMaxPush: [0, 30, 10],
  impactInterval: [0, 1000, 180],
  debrisCount: [1, 24, 12],
  debrisLife: [2, 20, 7],
  debrisSize: [30, 150, 90],
  debrisForce: [0, 180, 90],
  debrisBounce: [0, 90, 28],
  debrisMass: [1, 30, 4],
  debrisFriction: [0, 100, 72],
} as const;
export function riftSettings(o?: Partial<RiftSettings>): RiftSettings {
  const num = (k: keyof typeof riftRanges) => {
    const [lo, hi, d] = riftRanges[k],
      v = o?.[k];
    const step = k === 'depth' || k === 'ridgeHeight' || k === 'fallMinHeight' ? 10 : 1;
    return typeof v === 'number' && Number.isFinite(v)
      ? Math.min(hi, Math.max(lo, Math.round(v * step) / step))
      : d;
  };
  return {
    destruction: o?.destruction === 2 ? 2 : 1,
    rocks: rockShape(o?.rocks),
    impactClimate: impactClimate(o?.impactClimate, false),
    length: num('length'),
    width: num('width'),
    depth: num('depth'),
    cooldown: num('cooldown'),
    damage: num('damage'),
    walkSlow: num('walkSlow'),
    turnSlow: num('turnSlow'),
    shake: num('shake'),
    shakeRadius: num('shakeRadius'),
    aura: num('aura'),
    fallDensity: num('fallDensity'),
    fallMinHeight: num('fallMinHeight'),
    fallDamage: num('fallDamage'),
    fallMaxDamage: num('fallMaxDamage'),
    fallStrength: num('fallStrength'),
    fallBodies: num('fallBodies'),
    chainBreak: o?.chainBreak !== false,
    fallPhysics: o?.fallPhysics !== false,
    fallPlayers: o?.fallPlayers !== false,
    flash: num('flash'),
    pulse: num('pulse'),
    lightning: num('lightning'),
    structuralGravity: o?.structuralGravity !== false,
    keepRemnants: o?.keepRemnants !== false,
    impactSelf: o?.impactSelf === true,
    rockCount: num('rockCount'),
    rockForce: num('rockForce'),
    scree: num('scree'),
    chips: num('chips'),
    impactDamage: num('impactDamage'),
    impactPush: num('impactPush'),
    impactSpeed: num('impactSpeed'),
    impactMaxDamage: num('impactMaxDamage'),
    impactMaxPush: num('impactMaxPush'),
    impactInterval: num('impactInterval'),
    debrisPhysics: o?.debrisPhysics !== false,
    debrisPlayers: o?.debrisPlayers !== false,
    debrisCount: num('debrisCount'),
    debrisLife: num('debrisLife'),
    debrisSize: num('debrisSize'),
    debrisForce: num('debrisForce'),
    debrisBounce: num('debrisBounce'),
    debrisMass: num('debrisMass'),
    debrisFriction: num('debrisFriction'),
    ridgeHeight: num('ridgeHeight'),
    breakProps: o?.breakProps !== false,
  };
}
export interface RiftCast extends RiftSettings {
  id: string;
  pillar?: boolean;
  vortex?: string;
  vortexReach?: number;
  vortexCore?: number;
  round?: boolean;
  crushed?: string[];
  projectileId?: string;
  debrisDriver?: string;
  owner: string;
  time: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  tilt: number;
}
// Ground ejecta share the debris codec and ownership transfer, but have
// their own budget. Their last pose survives as long as the underlying cut.
export const MAX_ROCKS = 24;
export const ROCK_SECONDS = 5;
export function throwsRocks(c: RiftCast) {
  return c.destruction === 2 && c.rockCount > 0;
}
export function rockCast(c: RiftCast): RiftCast {
  return {
    ...c,
    id: c.id + '/rocks',
    projectileId: undefined,
    breakProps: true,
    debrisPhysics: true,
    debrisCount: c.rockCount,
    debrisLife: ROCK_SECONDS,
    debrisBounce: c.rocks?.bounce ?? 20,
    impactDamage: 0,
    impactPush: 0,
  };
}
export function debrisCast(cuts: RiftCast[], id: unknown) {
  if (typeof id !== 'string') return;
  if (!id.endsWith('/rocks')) return cuts.find((c) => c.id === id);
  const cut = cuts.find((c) => c.id === id.slice(0, -6));
  return cut && throwsRocks(cut) ? rockCast(cut) : undefined;
}
export const MAX_RIFT_BODIES = 36;
export const RIFT_FRAME_MS = 100;
export const debrisEnd = (c: RiftCast) => c.time + RIFT_IMPACT_MS + c.debrisLife * 1000;
// Pose = xyz centimetres relative to the cast, quaternion x/y/z/w in thousandths.
// A retired shard is represented by seven zeros. Shape = full dimensions in cm and linear-material color encoded as sRGB hex.
export interface DebrisFrame {
  type: 'riftDebris';
  id: string;
  driver: string;
  stamp: number;
  pose: number[];
  shape?: number[];
  velocity?: number[];
}
export type RiftSync = {
  type: 'riftState';
  pastAreas?: import('./impactEnvironment.js').ClimateArea[];
  fires?: import('./vortexFire.js').FireField[];
  pillars?: import('./sword.js').BladeCue[];
  echoes?: import('./clockEcho.js').ClockEcho[];
  vortices?: import('./vortex.js').Vortex[];
  cuts: RiftCast[];
  live?: string;
  debris?: DebrisFrame[];
  falls?: FallFrame[];
};
export function makeRift(
  id: string,
  owner: string,
  time: number,
  p: { x: number; y: number; z: number },
  input: any,
  config?: Partial<RiftSettings>,
): RiftCast | null {
  if (
    !p ||
    ![p.x, p.y, p.z, input?.dx, input?.dz, input?.tilt].every(
      (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6,
    )
  )
    return null;
  const l = Math.hypot(input.dx, input.dz);
  if (l < 0.01) return null;
  return {
    id,
    owner,
    time,
    ...riftSettings(config),
    x: p.x,
    y: p.y,
    z: p.z,
    dx: input.dx / l,
    dz: input.dz / l,
    tilt: Math.max(-1, Math.min(1, input.tilt)),
  };
}
// A player-sized shelf stays intact under the caster. Distances use the cast's local frame.
export const riftStart = 3.6;
export function riftPoint(c: RiftCast, d: number, side = 0) {
  return { x: c.x + c.dx * (d + riftStart) - c.dz * side, z: c.z + c.dz * (d + riftStart) + c.dx * side };
}
// Only the final vortex scar carries an enabled climate. The time includes
// wind-up and the configured pause at the landing site.
export function climateArea(c: RiftCast) {
  const o = c.impactClimate;
  if (!o?.profile.enabled) return;
  return { ...o, ...riftPoint(c, c.length * 0.5), id: c.id, start: c.time + RIFT_IMPACT_MS + 1000 * o.delay };
}
// The outline is a pair of piecewise linear banks. The same samples drive
// procedural terrain, floor clipping, the wall mesh and support testing.
export const bankSteps = (c: RiftCast) => Math.max(14, Math.min(40, Math.ceil(c.length / 1.45)));
function bank(c: RiftCast, i: number, count: number, sign: number) {
  const d = (c.length * i) / count;
  const seed = c.x * 0.71 + c.z * 0.43 + c.dx * 8 + c.dz * 17 + sign * 23;
  const grain = Math.sin(seed * 7 + i * 81.73) * 18743.31;
  const noise =
    Math.sin(seed + i * 0.81) * 0.105 +
    Math.sin(seed * 2 + i * 1.97) * 0.058 +
    (grain - Math.floor(grain) - 0.5) * 0.25;
  const radius = c.round ? (c.width * Math.sqrt(Math.max(0, i * (count - i)))) / count : classicWidth(c, d);
  return radius * (1 + noise * 0.94);
}
export function riftWidth(c: RiftCast, d: number, side = 1) {
  if (c.destruction !== 2) return classicWidth(c, d);
  const n = bankSteps(c),
    u = Math.max(0, Math.min(n, (d / c.length) * n)),
    i = Math.min(n - 1, Math.floor(u)),
    sign = side < 0 ? -1 : 1;
  const a = bank(c, i, n, sign);
  return a + (bank(c, i + 1, n, sign) - a) * (u - i);
}
function classicWidth(c: RiftCast, d: number) {
  if (c.round) return Math.sqrt(Math.max(0, d * (c.length - d)));
  const edge = Math.max(0, Math.min(1, Math.min(d, c.length - d) / (c.width * 0.38)));
  return c.width * 0.5 * (0.47 + 0.53 * edge);
}
export function riftMask(c: RiftCast, x: number, z: number) {
  const d = (x - c.x) * c.dx + (z - c.z) * c.dz - riftStart;
  if (d <= 0 || d >= c.length) return 0;
  const lateral = (z - c.z) * c.dx - (x - c.x) * c.dz;
  const w = riftWidth(c, d, lateral);
  const shift =
    c.round || c.destruction === 2 ? 0 : 0.32 * Math.sin(d * 0.59 + c.x) + 0.19 * Math.sin(d * 1.79 + c.z);
  const border = Math.min(d, c.length - d, w - Math.abs(lateral - shift));
  const t = Math.min(1, Math.max(0, border / Math.min(1.95, c.width * 0.32)));
  return t * t * (3 - 2 * t);
}

// The physics driver reports a solver contact and pre-contact velocity in cm/s.
// Damage, impulse, shooter and projectile identity never come from that packet.
export interface DebrisContact {
  id: string;
  shard: number;
  victim: string;
  velocity: number[];
}
export interface DebrisImpact {
  type: 'riftImpact';
  fall?: boolean;
  id: string;
  shard: number;
  stamp: number;
  damage: number;
  impulse: { x: number; y: number; z: number };
}

// Shared by the room and offline play. Energy above the speed floor controls
// damage. Momentum controls knockback, with a small upward deflection on landing.
export function debrisImpact(c: RiftCast, hit: DebrisContact, stamp: number): DebrisImpact | undefined {
  if (!c.debrisPlayers || !c.debrisPhysics || !c.breakProps || (hit.victim === c.owner && !c.impactSelf))
    return;
  const [x, y, z] = hit.velocity.map((v) => v * 0.01);
  const speed = Math.hypot(x!, y!, z!);
  if (!Number.isFinite(speed) || speed <= c.impactSpeed || speed > 55) return;
  const energy = 0.5 * c.debrisMass * (speed * speed - c.impactSpeed * c.impactSpeed);
  const damage = Math.min(c.impactMaxDamage, Math.round((energy * c.impactDamage) / 1400));
  const push = Math.min(c.impactMaxPush, (c.debrisMass * speed * c.impactPush) / 950);
  if (!damage && !push) return;
  const up = Math.max(0.25 * speed, y!);
  const k = push / Math.hypot(x!, up, z!);
  return {
    type: 'riftImpact',
    id: c.id,
    shard: hit.shard,
    stamp,
    damage,
    impulse: { x: x! * k, y: up * k, z: z! * k },
  };
}

// Single-use slots separate structural collisions from the later small shards.
// Origin, half-extents and solid volume are fixed at release. Units are SI.
export const FALL_MS = 5500;
export interface FallFrame {
  type: 'riftFall';
  id: string;
  slot: number;
  key: string;
  driver: string;
  stamp: number;
  pose: number[];
  shape: number[];
  done: boolean;
  vortex?: string;
  round?: boolean;
  crushed?: string[];
}
export type FallReport = Pick<FallFrame, 'id' | 'slot' | 'key' | 'pose' | 'shape' | 'done'> & {
  contacts?: { player?: string; object?: string; point: number[] }[];
};
export function fallEnergy(c: RiftCast, frame: Pick<FallFrame, 'shape' | 'pose'>) {
  const height = Math.max(0, frame.shape[1]! - frame.pose[1]!);
  const mass = Math.min(60000, c.fallDensity * frame.shape[6]!);
  return height < c.fallMinHeight ? 0 : (mass * 9.81 * height) / 1000;
}
export function crushImpact(c: RiftCast, frame: FallFrame, victim: string): DebrisImpact | undefined {
  if (!c.fallPlayers || !c.fallPhysics || !c.structuralGravity || (c.owner === victim && !c.impactSelf))
    return;
  const energy = fallEnergy(c, frame);
  const damage = Math.min(c.fallMaxDamage, Math.round((energy * c.fallDamage) / 55));
  if (!damage) return;
  return {
    type: 'riftImpact',
    id: c.id,
    fall: true,
    shard: frame.slot,
    stamp: frame.stamp,
    damage,
    impulse: { x: 0, y: 0, z: 0 },
  };
}
