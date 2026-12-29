// The cut and its optional physical debris are separate. Cosmetic particles stay local.
export interface RiftSettings {
  length: number;
  width: number;
  depth: number;
  cooldown: number;
  damage: number;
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
  ridgeHeight: [0, 2.5, 1.3],
  cooldown: [4, 60, 7],
  damage: [0, 150, 65],
  flash: [0, 100, 70],
  pulse: [0, 100, 65],
  lightning: [0, 100, 85],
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
    const step = k === 'depth' || k === 'ridgeHeight' ? 10 : 1;
    return typeof v === 'number' && Number.isFinite(v)
      ? Math.min(hi, Math.max(lo, Math.round(v * step) / step))
      : d;
  };
  return {
    length: num('length'),
    width: num('width'),
    depth: num('depth'),
    cooldown: num('cooldown'),
    damage: num('damage'),
    flash: num('flash'),
    pulse: num('pulse'),
    lightning: num('lightning'),
    structuralGravity: o?.structuralGravity !== false,
    keepRemnants: o?.keepRemnants !== false,
    impactSelf: o?.impactSelf === true,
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
export type RiftSync = { type: 'riftState'; cuts: RiftCast[]; live?: string; debris?: DebrisFrame[] };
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
export function riftWidth(c: RiftCast, d: number) {
  const edge = Math.max(0, Math.min(1, Math.min(d, c.length - d) / (c.width * 0.38)));
  return c.width * 0.5 * (0.47 + 0.53 * edge);
}
export function riftMask(c: RiftCast, x: number, z: number) {
  const d = (x - c.x) * c.dx + (z - c.z) * c.dz - riftStart;
  if (d <= 0 || d >= c.length) return 0;
  const lateral = (z - c.z) * c.dx - (x - c.x) * c.dz;
  const w = riftWidth(c, d);
  const shift = 0.32 * Math.sin(d * 0.59 + c.x) + 0.19 * Math.sin(d * 1.79 + c.z);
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
  id: string;
  shard: number;
  stamp: number;
  damage: number;
  impulse: { x: number; y: number; z: number };
}

// Shared by the room and offline play. Energy above the speed floor controls
// damage. Momentum controls knockback, with a small upward deflection on landing.
export function debrisImpact(c: RiftCast, hit: DebrisContact, stamp: number): DebrisImpact | undefined {
  if (!c.debrisPlayers || !c.debrisPhysics || !c.breakProps || (hit.victim === c.owner && !c.impactSelf)) return;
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
