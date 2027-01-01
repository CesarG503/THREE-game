import { artOptions, isArt, type Art, type ArtOptions } from './bladeArts.js';
import { riftSettings, type RiftSettings } from './rift.js';
import { chargeDuration, vortexOptions, type DescentSettings, type VortexOptions } from './vortex.js';
import type { Vector3 } from '../types.js';

export const SWORD_ID = 'magic_astral_blade';
// Inventory IDs keep the material, while combat messages use one blade protocol.
export function javaSwordKey(key: unknown) {
  return typeof key === 'string' && /^(wooden|stone|copper|iron|golden|diamond|netherite)_sword$/.test(key);
}
export function isSwordItem(item?: {id?:string;type?:string;key?:string}|null) {
  return item?.id === SWORD_ID || (item?.type === 'java_item' && javaSwordKey(item.key));
}
export const SKILLS = [
  'cut',
  'guard',
  'dash',
  'rain',
  'heavy',
  'vortex',
  'rift',
  'flying',
  'wave',
  'pillar',
  'descent',
  'echo',
] as const;
export type Skill = (typeof SKILLS)[number];
export type BladeMove = Skill | 'barrage';
export const DEFAULT_KEYS = [
  'Mouse0',
  'Mouse2',
  'ShiftLeft',
  'KeyZ',
  'KeyV',
  'KeyG',
  'KeyR',
  'KeyX',
  'KeyC',
  'KeyB',
  'KeyY',
  'KeyU',
];
export function validBinding(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    /^(Mouse[0-4]|WheelUp|WheelDown|Key[B-CE-RT-VX-Z]|Digit[0-9]|Numpad[0-9]|ShiftLeft|BracketLeft|BracketRight|Comma|Period|Slash|Minus|Equal|Semicolon|Quote)$/.test(
      code,
    )
  );
}
const labels: Record<string, string> = {
  Mouse0: 'IZQ',
  Mouse2: 'DER',
  Mouse1: 'MED',
  Mouse3: 'M4',
  Mouse4: 'M5',
  ShiftLeft: 'SHIFT',
  WheelUp: '↑ RUEDA',
  WheelDown: '↓ RUEDA',
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
};
export function keyLabel(key: string) {
  return labels[key] ?? key.replace(/^(Key|Digit)/, '').replace('Numpad', 'N');
}
export type SkillTuning = { chain: boolean; damage: number; cooldown: number };

export type TimingMode = 'off' | 'bonus' | 'require';
export type SkillSlot = { skill: Skill | null; mode: TimingMode };
export type Rhythm = { passMs: number; width: number; good: number; miss: number };
export type SkillKit = {
  slots: SkillSlot[];
  rhythm: Rhythm;
  keys: string[];
  tuning: Record<Skill, SkillTuning>;
  push: number;
  runSpeed: number;
  vortexRadius: number;
  vortex: VortexOptions;
  echo: import('./clockEcho.js').EchoSettings;
  descent: DescentSettings;
  rift: RiftSettings;
  arts: ArtOptions;
};
export const DEFENSE_MS = 3000,
  RUN_MS = 2300,
  ROLL_MS = 490,
  GUARD_FACTOR = 0.2;
export const BARRAGE = { count: 8, start: 168, flight: 348, spacing: 120, range: 19, width: 1.55, lanes: 9 };
export const RHYTHMS = {
  Fácil: { passMs: 1180, width: 36, good: 140, miss: 85 },
  Normal: { passMs: 1000, width: 24, good: 150, miss: 65 },
  Experto: { passMs: 780, width: 14, good: 175, miss: 45 },
};
export function defaultMode(skill: Skill | null): TimingMode {
  return skill === 'cut' || skill === 'guard' ? 'bonus' : 'off';
}
export function skillKit(raw?: Partial<SkillKit> | null): SkillKit {
  const r = raw?.rhythm;
  const field = (key: keyof Rhythm, min: number, max: number) =>
    Math.round(Number.isFinite(r?.[key]) ? Math.max(min, Math.min(max, r![key])) : RHYTHMS.Normal[key]);
  const seen = new Set<Skill>();
  const count = Array.isArray(raw?.slots) ? Math.min(SKILLS.length, Math.max(1, raw.slots.length)) : 4;
  const slots = DEFAULT_KEYS.slice(0, count).map((_, index): SkillSlot => {
    const o = Array.isArray(raw?.slots) ? raw.slots[index] : undefined;
    const skill =
      o === undefined
        ? SKILLS[index]!
        : o?.skill && SKILLS.includes(o.skill) && !seen.has(o.skill)
          ? o.skill
          : null;
    if (!skill || seen.has(skill)) return { skill: null, mode: 'off' };
    seen.add(skill);
    const mode: TimingMode = o && ['off', 'bonus', 'require'].includes(o.mode) ? o.mode : defaultMode(skill);
    return {
      skill,
      mode: skill === 'rift' ? 'off' : skill === 'dash' && mode === 'bonus' ? 'require' : mode,
    };
  });
  const keys = bindings(raw?.keys, count);
  const index = slots.findIndex((s) => s.skill === 'rift');
  if (keys[index]?.startsWith('Wheel')) keys[index] = DEFAULT_KEYS.find((k) => !keys.includes(k))!;
  const vortex = vortexOptions(raw?.vortex);
  if (keys[slots.findIndex((s) => s.skill === 'vortex')]?.startsWith('Wheel')) vortex.hold = false;
  return {
    slots,
    keys,
    vortex,
    echo: {
      radius: bounded(raw?.echo?.radius, 5, 120, 50),
      field: Math.min(bounded(raw?.echo?.radius, 5, 120, 50), bounded(raw?.echo?.field, 1, 25, 8)),
      push: bounded(raw?.echo?.push, 0, 35, 16),
    },
    descent: {
      radius: bounded(raw?.descent?.radius, 5, 120, 50),
      field: bounded(raw?.descent?.field, 6, 30, 16),
      duration: bounded(raw?.descent?.duration, 1800, 9000, 4500),
      scale: bounded(raw?.descent?.scale, 50, 175, 100),
      options: vortexOptions({ ...raw?.descent?.options, hold: false }),
    },
    arts: artOptions(raw?.arts),
    rift: riftSettings(raw?.rift),
    tuning: Object.fromEntries(
      SKILLS.map((id) => {
        const o = raw?.tuning?.[id];
        return [
          id,
          {
            chain: o?.chain === true,
            damage: bounded(o?.damage, 10, 200, 100),
            cooldown: bounded(o?.cooldown, 60, 250, 100),
          },
        ];
      }),
    ) as SkillKit['tuning'],
    push: bounded(raw?.push, 0, 14, 5),
    runSpeed: bounded(raw?.runSpeed, 60, 150, 100),
    vortexRadius: bounded(raw?.vortexRadius, 6, 30, 16),
    rhythm: {
      passMs: field('passMs', 400, 1800),
      width: field('width', 8, 65),
      good: field('good', 100, 250),
      miss: field('miss', 0, 100),
    },
  };
}
function bounded(x: unknown, min: number, max: number, fallback: number) {
  return typeof x === 'number' && Number.isFinite(x) ? Math.round(Math.max(min, Math.min(x, max))) : fallback;
}
export function bindings(keys: unknown, count: number) {
  const used = new Set<string>();
  return DEFAULT_KEYS.slice(0, count).map((d, i) => {
    const k = Array.isArray(keys) ? keys[i] : undefined;
    const key =
      validBinding(k) && !used.has(k) ? k : !used.has(d) ? d : DEFAULT_KEYS.find((x) => !used.has(x))!;
    used.add(key);
    return key;
  });
}
export function cooldown(kit: SkillKit, move: BladeMove, step: BladeStep = 1) {
  const skill = move === 'barrage' ? 'guard' : move;
  if (move === 'flying' && step !== 3) return kit.arts.flying.interval;
  if (isArt(move)) return kit.arts[move].cooldown * 1000;
  if (move === 'rift') return kit.rift.cooldown * 1000;
  const rule = strike(move, step);
  return Math.max(rule.windup + 80, Math.round((rule.recovery * kit.tuning[skill].cooldown) / 100));
}
export function timingAt(elapsed: number, r: Rhythm) {
  const x = 1 - Math.abs(1 - ((Math.max(0, elapsed) / r.passMs) % 2));
  return { x, green: Math.abs(x - 0.5) <= r.width / 200 + 1e-9 };
}
export type BeatWindow = { skill: Skill; start: number; end: number; mode: TimingMode };
export type BladeClock = {
  lock: number;
  runUntil?: number;
  flying?: { step: BladeStep; end: number };
  ready: Partial<Record<BladeMove, number>>;
  last: number;
  step: BladeStep;
  window?: BeatWindow;
  defense?: BeatWindow;
};
export function bladeClock(): BladeClock {
  return { lock: 0, ready: {}, last: -Infinity, step: 3 };
}
export function guarding(clock: BladeClock, now: number) {
  return !!clock.defense && now < clock.defense.end;
}

export type BladeStep = 1 | 2 | 3;
export type BladeCue = {
  type: 'bladeCue';
  owner: string;
  move: BladeMove;
  step: BladeStep;
  id: string;
  stamp: number;
  origin: Vector3;
  dx: number;
  dz: number;
  tracking?: boolean;
  art?: Art;
  echo?: import('./clockEcho.js').ClockEcho;
  vortex?: import('./vortex.js').Vortex;
  roll?: boolean;
  cancelled?: boolean;
  grade?: 'good' | 'miss';
  factor?: number;
  push?: number;
};
export type BladeHit = {
  type: 'bladeHit';
  owner: string;
  move: BladeMove;
  step: BladeStep;
  id: string;
  stamp: number;
  victim: string;
  wave?: number;
  blocked?: boolean;
  impulse?: Vector3;
  counter?: Vector3;
  damage: number;
  point: Vector3;
};
export const BLADE_MOVES = {
  flying: { recovery: 380, windup: 135, range: 18, damage: 20, cos: 0, max: 12 },
  wave: { recovery: 900, windup: 750, range: 18, damage: 35, cos: -1, max: 16 },
  pillar: { recovery: 1800, windup: 400, range: 24, damage: 75, cos: -1, max: 16 },
  cut: { recovery: 310, windup: 125, range: 3.3, damage: 18, cos: 0.23, max: 2 },
  heavy: { recovery: 940, windup: 340, range: 4, damage: 42, cos: 0.48, max: 3 },
  rain: { recovery: 11000, windup: 680, range: 5.5, damage: 68, cos: -1, max: 12 },
  guard: { recovery: 5000, windup: 0, range: 0, damage: 0, cos: 1, max: 0 },
  barrage: { recovery: 1450, windup: BARRAGE.start, range: BARRAGE.range, damage: 10, cos: 0, max: 8 },
  rift: { recovery: 7000, windup: 0, range: 0, damage: 0, cos: 1, max: 0 },
  echo: { recovery: 45000, windup: 0, range: 0, damage: 65, cos: -1, max: 0 },
  descent: { recovery: 30000, windup: 0, range: 0, damage: 110, cos: -1, max: 0 },
  vortex: { recovery: 24000, windup: 0, range: 0, damage: 110, cos: -1, max: 0 },
  dash: { recovery: 3200, windup: 0, range: 0, damage: 0, cos: 1, max: 0 },
};
export function strike(move: BladeMove, step: BladeStep) {
  const base = BLADE_MOVES[move];
  if (move !== 'cut' || step === 1) return base;
  return step === 2
    ? { ...base, damage: 21 }
    : { ...base, damage: 32, cos: -0.28, windup: 178, recovery: 570, range: 3.8, max: 4 };
}
export function nextCombo(last: number, previous: BladeStep, now: number): BladeStep {
  return now - last <= 930 && now >= last && previous !== 3 ? (previous === 1 ? 2 : 3) : 1;
}
export function strikeCenter(a: BladeCue) {
  const advance = a.move === 'rain' ? 3 : 0;
  return { x: a.origin.x + a.dx * advance, y: a.origin.y, z: a.origin.z + a.dz * advance };
}
export function inReach(a: BladeCue, p: Vector3, margin = 0) {
  const rule = strike(a.move, a.step),
    c = strikeCenter(a);
  const x = p.x - c.x,
    z = p.z - c.z,
    d = Math.hypot(x, z);
  if (a.move === 'barrage') {
    const dist = a.dx * x + a.dz * z;
    return (
      Math.abs(p.y - c.y) < 2.2 + margin &&
      dist >= -margin &&
      dist <= BARRAGE.range + margin &&
      Math.abs(a.dz * x - a.dx * z) <= BARRAGE.width + margin
    );
  }
  return (
    rule.max > 0 &&
    Math.abs(p.y - c.y) < (a.move === 'rain' ? 4 : 1.8) + margin &&
    d <= rule.range + margin &&
    (d < 0.45 || a.dx * x + a.dz * z >= d * rule.cos - margin)
  );
}
export function moveLock(move: BladeMove, step: BladeStep) {
  return move === 'rain'
    ? 1100
    : move === 'dash'
      ? RUN_MS
      : move === 'guard'
        ? DEFENSE_MS
        : strike(move, step).recovery;
}

// One state transition for local prediction and the server. Only the server
// issues projectile IDs. A focus is consumed even on a failed gated release.
type Result =
  | { kind: 'focus' }
  | { kind: 'miss' }
  | { kind: 'cast'; move: BladeMove; step: BladeStep; grade?: 'good' | 'miss'; factor: number };
export function advanceBlade(
  s: BladeClock,
  kit: SkillKit,
  requested: BladeMove,
  now: number,
  grace = 0,
  elapsed?: number,
): Result | undefined {
  // RIFT is committed by releasing the existing terrain spell, never a melee contact.
  if (requested === 'rift') return;
  const w = s.window && now < s.window.end ? s.window : undefined;
  const release = requested === 'barrage';
  const skill = release ? 'guard' : requested;
  const slot = kit.slots.find((a) => a.skill === skill);
  if (!slot) return;
  const tune = kit.tuning[skill];
  const active = release ? (guarding(s, now) ? s.defense : undefined) : w?.skill === skill ? w : undefined;
  if (release) {
    if (!active) return;
    s.defense = undefined;
  } else {
    if (now + grace < Math.max(s.lock, s.ready[skill] ?? 0) || (guarding(s, now) && !kit.tuning.guard.chain))
      return;
    if (skill === 'guard') {
      s.defense = s.window = { skill, start: now, end: now + DEFENSE_MS, mode: slot.mode };
      s.lock = now + (tune.chain ? 180 : DEFENSE_MS);
      s.ready.guard = now + cooldown(kit, skill);
      s.last = -Infinity;
      return { kind: 'cast', move: skill, step: 1, factor: 1 };
    }
    if (slot.mode !== 'off' && !active && (slot.mode === 'require' || skill !== 'cut')) {
      s.window = { skill, start: now, end: now + DEFENSE_MS, mode: slot.mode };
      s.lock = now + 100;
      return { kind: 'focus' };
    }
  }
  const step: BladeStep =
    skill === 'cut'
      ? nextCombo(s.last, s.step, now)
      : skill === 'flying' && s.flying && now <= s.flying.end && s.flying.step !== 3
        ? s.flying.step === 1
          ? 2
          : 3
        : 1;
  let grade: 'good' | 'miss' | undefined;
  s.window = guarding(s, now) ? s.defense : undefined;
  if (active && active.mode !== 'off') {
    const age = now - active.start;
    // Allow bounded network jitter between two ordered input messages.
    const offset = typeof elapsed === 'number' && Math.abs(age - elapsed) <= 65 ? elapsed : age;
    grade = timingAt(offset, kit.rhythm).green ? 'good' : 'miss';
    if (grade === 'miss' && active.mode === 'require') {
      s.lock = now + 350;
      s.last = -Infinity;
      return { kind: 'miss' };
    }
  }
  if (skill !== 'echo') {
    s.step = step;
    s.last = skill === 'cut' ? now : -Infinity;
  }
  const cd = cooldown(kit, requested, step);
  if (skill === 'flying') s.flying = { step, end: now + (step === 3 ? 550 : kit.arts.flying.combo) };
  const airborne =
    skill === 'wave'
      ? kit.arts.wave.jump
      : skill === 'pillar'
        ? kit.arts.pillar.aim + kit.arts.pillar.travel
        : 0;
  let lock = moveLock(requested, step);
  if (skill === 'echo') lock = 0;
  else if (airborne) lock = airborne + 120;
  else if (skill === 'flying') lock = kit.arts.flying.interval;
  else if (skill === 'descent') lock = kit.descent.duration + kit.descent.options.pause * 1000;
  else if (skill === 'vortex') lock = chargeDuration(kit.vortex);
  else if (skill === 'cut' || skill === 'heavy') lock = cd;
  s.lock = now + (tune.chain ? Math.min(lock, Math.max(150, strike(requested, step).windup + 60)) : lock);
  if (skill === 'dash') s.runUntil = now + RUN_MS;
  s.ready[requested] = now + cd + (skill === 'dash' ? RUN_MS : airborne);
  if (skill === 'cut' && step !== 3 && slot.mode !== 'off') {
    s.window = {
      skill,
      mode: slot.mode,
      start: now,
      end: now + (slot.mode === 'require' ? DEFENSE_MS : 930),
    };
  }
  return {
    kind: 'cast',
    move: requested,
    step,
    grade,
    factor: ((grade ? kit.rhythm[grade] / 100 : 1) * tune.damage) / 100,
  };
}
export function barrageBlocked(a: BladeCue, p: Vector3, clearance: number[]) {
  const x = p.x - a.origin.x,
    z = p.z - a.origin.z;
  const lateral = a.dz * x - a.dx * z;
  const lane = Math.round((BARRAGE.lanes - 1) * (0.5 + lateral / (2 * BARRAGE.width)));
  return x * a.dx + z * a.dz > (clearance[lane] ?? 0) + 0.05;
}
export function waveTime(a: BladeCue, p: Vector3, wave: number) {
  const distance = Math.max(
    0,
    Math.min(BARRAGE.range, (p.x - a.origin.x) * a.dx + (p.z - a.origin.z) * a.dz),
  );
  return BARRAGE.start + BARRAGE.spacing * wave + (BARRAGE.flight * distance) / BARRAGE.range;
}
export function bladeDamage(a: BladeCue, p: Vector3, blocked = false) {
  const distance = Math.hypot(p.x - a.origin.x, p.z - a.origin.z);
  const falloff = a.move === 'barrage' ? 1 - 0.5 * Math.min(1, distance / BARRAGE.range) : 1;
  return Math.round(strike(a.move, a.step).damage * (a.factor ?? 1) * falloff * (blocked ? GUARD_FACTOR : 1));
}
