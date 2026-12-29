import type { Vector3 } from '../types.js';

export const SWORD_ID = 'magic_astral_blade';
export type BladeMove = 'cut' | 'heavy' | 'rain' | 'dash';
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
};
export type BladeHit = {
  type: 'bladeHit';
  owner: string;
  move: BladeMove;
  step: BladeStep;
  id: string;
  stamp: number;
  victim: string;
  damage: number;
  point: Vector3;
};
export const BLADE_MOVES = {
  cut: { recovery: 310, windup: 125, range: 3.3, damage: 18, cos: 0.23, max: 2 },
  heavy: { recovery: 940, windup: 340, range: 4, damage: 42, cos: 0.48, max: 3 },
  rain: { recovery: 11000, windup: 680, range: 5.5, damage: 68, cos: -1, max: 12 },
  dash: { recovery: 1550, windup: 0, range: 0, damage: 0, cos: 1, max: 0 },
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
  return (
    rule.max > 0 &&
    Math.abs(p.y - c.y) < (a.move === 'rain' ? 4 : 1.8) + margin &&
    d <= rule.range + margin &&
    (d < 0.45 || a.dx * x + a.dz * z >= d * rule.cos - margin)
  );
}
export function moveLock(move: BladeMove, step: BladeStep) {
  return move === 'rain' ? 1100 : move === 'dash' ? 210 : strike(move, step).recovery;
}
