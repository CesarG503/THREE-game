import type { Vector3 } from '../types.js';

export const SWORD_ID = 'magic_astral_blade';
export const SKILLS = ['cut', 'guard', 'dash', 'rain', 'heavy'] as const;
export type Skill = (typeof SKILLS)[number];
export type BladeMove = Skill | 'barrage';
export const BINDINGS = ['IZQ', 'DER', 'SHIFT', 'Z'] as const;
export type TimingMode = 'off' | 'bonus' | 'require';
export type SkillSlot = { skill: Skill | null; mode: TimingMode };
export type Rhythm = { passMs: number; width: number; good: number; miss: number };
export type SkillKit = { slots: SkillSlot[]; rhythm: Rhythm };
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
  const slots = BINDINGS.map((_, index): SkillSlot => {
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
    return { skill, mode: skill === 'dash' && mode === 'bonus' ? 'require' : mode };
  });
  return {
    slots,
    rhythm: {
      passMs: field('passMs', 400, 1800),
      width: field('width', 8, 65),
      good: field('good', 100, 250),
      miss: field('miss', 0, 100),
    },
  };
}
export function timingAt(elapsed: number, r: Rhythm) {
  const x = 1 - Math.abs(1 - ((Math.max(0, elapsed) / r.passMs) % 2));
  return { x, green: Math.abs(x - 0.5) <= r.width / 200 + 1e-9 };
}
export type BeatWindow = { skill: Skill; start: number; end: number; mode: TimingMode };
export type BladeClock = {
  lock: number;
  ready: Partial<Record<BladeMove, number>>;
  last: number;
  step: BladeStep;
  window?: BeatWindow;
};
export function bladeClock(): BladeClock {
  return { lock: 0, ready: {}, last: -Infinity, step: 3 };
}
export function guarding(clock: BladeClock, now: number) {
  return clock.window?.skill === 'guard' && now < clock.window.end;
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
  roll?: boolean;
  cancelled?: boolean;
  grade?: 'good' | 'miss';
  factor?: number;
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
  damage: number;
  point: Vector3;
};
export const BLADE_MOVES = {
  cut: { recovery: 310, windup: 125, range: 3.3, damage: 18, cos: 0.23, max: 2 },
  heavy: { recovery: 940, windup: 340, range: 4, damage: 42, cos: 0.48, max: 3 },
  rain: { recovery: 11000, windup: 680, range: 5.5, damage: 68, cos: -1, max: 12 },
  guard: { recovery: 5000, windup: 0, range: 0, damage: 0, cos: 1, max: 0 },
  barrage: { recovery: 1450, windup: BARRAGE.start, range: BARRAGE.range, damage: 10, cos: 0, max: 8 },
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
  const w = s.window && now < s.window.end ? s.window : undefined;
  const release = requested === 'barrage';
  const skill = release ? 'guard' : requested;
  const slot = kit.slots.find((a) => a.skill === skill);
  if (!slot) return;
  const active = w?.skill === skill ? w : undefined;
  if (release) {
    if (!active) return;
  } else {
    if (now + grace < Math.max(s.lock, s.ready[skill] ?? 0) || guarding(s, now)) return;
    if (skill === 'guard') {
      s.window = { skill, start: now, end: now + DEFENSE_MS, mode: slot.mode };
      s.lock = now + DEFENSE_MS;
      s.ready.guard = now + BLADE_MOVES.guard.recovery;
      s.last = -Infinity;
      return { kind: 'cast', move: skill, step: 1, factor: 1 };
    }
    if (slot.mode !== 'off' && !active && (slot.mode === 'require' || skill !== 'cut')) {
      s.window = { skill, start: now, end: now + DEFENSE_MS, mode: slot.mode };
      s.lock = now + 100;
      return { kind: 'focus' };
    }
  }
  const step = skill === 'cut' ? nextCombo(s.last, s.step, now) : 1;
  let grade: 'good' | 'miss' | undefined;
  s.window = undefined;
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
  s.step = step;
  s.last = skill === 'cut' ? now : -Infinity;
  s.lock = now + moveLock(requested, step);
  s.ready[requested] = now + strike(requested, step).recovery + (skill === 'dash' ? RUN_MS : 0);
  if (skill === 'cut' && step !== 3 && slot.mode !== 'off') {
    s.window = {
      skill,
      mode: slot.mode,
      start: now,
      end: now + (slot.mode === 'require' ? DEFENSE_MS : 930),
    };
  }
  return { kind: 'cast', move: requested, step, grade, factor: grade ? kit.rhythm[grade] / 100 : 1 };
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
