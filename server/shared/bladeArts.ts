import { createVortex, vortexOptions, type VortexOptions } from './vortex.js';
import type { Vector3 } from '../types.js';
import type { BladeCue, BladeStep } from './sword.js';
import { riftSettings, riftStart, RIFT_IMPACT_MS, type RiftCast } from './rift.js';

// Label, unit, minimum, maximum, step and initial value. The editor and the
// room use the same limits, including on old or transferred swords.
export const artFields = {
  flying: {
    range: ['Alcance', 'm', 5, 22, 1, 18],
    radius: ['Semiancho', 'm', 2, 5, 0.1, 2.6],
    travel: ['Vuelo', 'ms', 250, 1500, 50, 550],
    interval: ['Entre cortes', 'ms', 280, 800, 20, 380],
    combo: ['Margen del combo', 'ms', 850, 3000, 50, 1500],
    damage: ['Daño por corte', '', 1, 150, 1, 20],
    finisher: ['Daño del tercero', '', 1, 250, 1, 38],
    push: ['Empuje final', 'm/s', 0, 16, 1, 5],
    cooldown: ['Recarga final', 's', 1, 30, 0.5, 5],
  },
  wave: {
    range: ['Distancia de salto', 'm', 4, 30, 1, 16],
    height: ['Arco del salto', 'm', 1, 10, 0.5, 4],
    jump: ['Duración del salto', 'ms', 450, 1500, 50, 800],
    radius: ['Radio al caer', 'm', 1, 9, 0.5, 4],
    damage: ['Daño al caer', '', 1, 200, 1, 35],
    delay: ['Pausa antes de la onda', 'ms', 50, 1000, 50, 200],
    reach: ['Alcance de la onda', 'm', 6, 30, 1, 18],
    angle: ['Apertura', '°', 15, 120, 5, 60],
    blades: ['Hojas en abanico', '', 1, 5, 1, 5],
    travel: ['Avance de la onda', 'ms', 500, 2000, 50, 1100],
    echo: ['Daño de la onda', '', 1, 200, 1, 28],
    push: ['Empuje', 'm/s', 0, 16, 1, 5],
    cooldown: ['Recarga', 's', 2, 45, 0.5, 9],
  },
  pillar: {
    height: ['Altura sobre el pilar', 'm', 1, 18, 0.5, 7],
    aim: ['Ascenso', 'ms', 250, 1500, 50, 450],
    range: ['Distancia de la mira', 'm', 4, 35, 1, 18],
    length: ['Recorrido del fuego', 'm', 12, 40, 1, 24],
    radius: ['Radio de la columna', 'm', 2, 7, 0.5, 3],
    travel: ['Avance del fuego', 'ms', 900, 3400, 100, 2100],
    damage: ['Daño por jugador', '', 1, 300, 1, 75],
    push: ['Impulso', 'm/s', 0, 20, 1, 8],
    depth: ['Profundidad', 'm', 0.1, 12, 0.1, 2.5],
    rocks: ['Escombros físicos', '', 0, 24, 1, 10],
    cooldown: ['Recarga', 's', 4, 60, 0.5, 15],
    field: ['Radio de atracción', 'm', 3, 30, 1, 8],
    burstDamage: ['Daño del estallido', 'PV', 0, 300, 1, 35],
  },
} as const;
export type ArtName = keyof typeof artFields;
type Values<K extends ArtName> = { -readonly [P in keyof (typeof artFields)[K]]: number };
export type ArtOptions = {
  flying: Values<'flying'>;
  wave: Values<'wave'>;
  pillar: Values<'pillar'> & {
    destroy: boolean;
    props: boolean;
    rough: boolean;
    burst: boolean;
    impact: VortexOptions;
  };
};
export const isArt = (name: string): name is ArtName =>
  name === 'flying' || name === 'wave' || name === 'pillar';
// Preserve legacy trench depth (tenths of a metre) and the original total
// rock budget. The optional finisher uses the same settings as other impacts.
export function pillarOptions(raw?: Partial<VortexOptions>) {
  return vortexOptions({
    ground: 4,
    structures: 5,
    core: 2,
    pull: 75,
    pause: 0.55,
    fire: 3,
    fireSpread: 3,
    shake: 48,
    ...raw,
  });
}
export function artOptions(input?: Partial<ArtOptions>): ArtOptions {
  function read<K extends ArtName>(key: K): Values<K> {
    const values = input?.[key] as Record<string, unknown> | undefined;
    return Object.fromEntries(
      Object.entries(artFields[key]).map(([name, [, , min, max, step, base]]) => {
        const v = values?.[name];
        const value =
          typeof v === 'number' && Number.isFinite(v)
            ? Math.min(max, Math.max(min, Math.round(v / step) * step))
            : base;
        return [name, Math.round(value * 10) / 10];
      }),
    ) as Values<K>;
  }
  return {
    flying: read('flying'),
    wave: read('wave'),
    pillar: {
      ...read('pillar'),
      destroy: input?.pillar?.destroy !== false,
      props: input?.pillar?.props !== false,
      rough: input?.pillar?.rough !== false,
      burst: input?.pillar?.burst === true,
      impact: pillarOptions(input?.pillar?.impact),
    },
  };
}
export type Art = (
  | { kind: 'flying'; o: ArtOptions['flying']; pitch: number; distance: number }
  | { kind: 'wave'; o: ArtOptions['wave']; target: Vector3 }
  | { kind: 'pillar'; o: ArtOptions['pillar']; target: Vector3 }
) & { start: number };
export const DRAW = 180;

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export function validTarget(p: Vector3, q: Vector3, range: number) {
  return (
    !!q &&
    [q.x, q.y, q.z].every(Number.isFinite) &&
    Math.hypot(p.x - q.x, p.z - q.z) <= range + 0.8 &&
    q.y >= p.y - 32 &&
    q.y <= p.y + 16
  );
}
export function makeArt(
  name: ArtName,
  options: ArtOptions,
  p: Vector3,
  grounded: boolean,
  input: { target: Vector3; pitch?: number; distance?: number },
): Art | undefined {
  if (name === 'flying') {
    const o = options.flying;
    if (!Number.isFinite(input.pitch) || !Number.isFinite(input.distance)) return;
    return {
      kind: name,
      o,
      start: DRAW,
      pitch: grounded ? 0 : Math.max(-1.56, Math.min(1.56, input.pitch!)),
      distance: Math.max(0, Math.min(input.distance!, o.range)),
    };
  }
  if (!validTarget(p, input.target, options[name].range)) return;
  const { x, y, z } = input.target;
  const target = { x, y, z };
  return name === 'wave'
    ? { kind: name, o: options.wave, target, start: options.wave.jump }
    : { kind: name, o: options.pillar, target: { ...p }, start: options.pillar.aim };
}
export function artEnd(a: Art) {
  if (a.kind === 'flying') return a.start + (a.o.travel * a.distance) / a.o.range;
  return a.start + a.o.travel + (a.kind === 'wave' ? a.o.delay : 0);
}
export function peakDamage(a: Art, step: BladeStep) {
  if (a.kind === 'flying' && step === 3) return a.o.finisher;
  return a.kind === 'wave' ? Math.max(a.o.damage, a.o.echo) : a.o.damage;
}
export function artProgress(a: Art, age: number) {
  const t = clamp01((age - a.start - (a.kind === 'wave' ? a.o.delay : 0)) / a.o.travel);
  return a.kind === 'pillar' ? t * t * (3 - 2 * t) : a.kind === 'wave' ? 1 - Math.pow(1 - t, 1.52) : t;
}
export function jumpPoint(p: Vector3, q: Vector3, height: number, t: number, out: Vector3) {
  t = clamp01(t);
  out.x = p.x + (q.x - p.x) * t;
  out.z = p.z + (q.z - p.z) * t;
  out.y = p.y + (q.y - p.y) * t + 4 * height * t * (1 - t);
  return out;
}
// Swept wave fronts. Each call visits just the elapsed segment. The room
// counts the landing and the fan as separate hits, never one per blade.
export function contactPhase(c: BladeCue, a: Art, p: Vector3, prev: number, age: number): number | undefined {
  if (age < a.start || prev > artEnd(a)) return;
  const b = a.kind === 'flying' ? c.origin : a.target;
  const x = p.x - b.x,
    y = p.y - b.y,
    z = p.z - b.z;
  const along = x * c.dx + z * c.dz,
    side = x * c.dz - z * c.dx;
  const u = artProgress(a, prev),
    v = artProgress(a, age);
  if (a.kind === 'flying') {
    const co = Math.cos(a.pitch),
      si = Math.sin(a.pitch),
      d = along * co + y * si;
    if (
      Math.abs(side) <= a.o.radius + 0.3 &&
      Math.abs(y * co - along * si) < 1.45 &&
      d >= u * a.o.range - 0.45 &&
      d <= Math.min(a.distance + 0.08, v * a.o.range + 0.45)
    )
      return 0;
  } else if (a.kind === 'wave') {
    if (Math.abs(y) > 2.5) return;
    if (prev < a.start && Math.hypot(x, z) <= a.o.radius + 0.3) return 0;
    if (age < a.start + a.o.delay) return;
    const fan = (a.o.angle * Math.PI) / 180;
    for (let i = 0; i < a.o.blades; i++) {
      const angle = a.o.blades === 1 ? 0 : fan * (i / (a.o.blades - 1) - 0.5);
      const co = Math.cos(angle),
        si = Math.sin(angle),
        d = along * co + side * si;
      if (d >= u * a.o.reach - 0.65 && d <= v * a.o.reach + 0.65 && Math.abs(side * co - along * si) < 1.2)
        return 1;
    }
  }
}
export function artDamage(a: Art, step: BladeStep, phase: number) {
  return a.kind === 'wave' ? (phase === 0 ? a.o.damage : a.o.echo) : peakDamage(a, step);
}
type Pillar = Extract<Art, { kind: 'pillar' }>;

// The room derives this stationary impact from the last validated segment.
// It is neither a new player action nor a second moving projectile.
export function pillarFinish(c: BladeCue, a: Pillar, point: Vector3) {
  const o = a.o;
  if (!o.burst) return;
  const v = createVortex(c, o.field, o.impact);
  v.id = c.id + '-finish';
  v.origin = { ...point };
  v.baseY = v.landingY = point.y;
  v.stamp = v.launch = c.stamp + artEnd(a);
  v.targeted = true;
  v.distance = 0;
  v.pillar = { damage: o.burstDamage, destroy: o.destroy, props: o.props };
  v.options.destruction = o.rough ? 2 : 1;
  v.options.rockCount = Math.floor(o.rocks / 3);
  return v;
}

// Follow actual capsule positions (including turns and obstructions), not the
// initial crosshair. Budget displacement by elapsed travel, never by packet count.
export function pillarTrail(origin: Vector3) {
  return { point: { ...origin }, anchor: { ...origin }, used: 0, cuts: 0 };
}
export function advancePillar(
  trail: ReturnType<typeof pillarTrail>,
  c: BladeCue,
  a: Pillar,
  pos: Vector3,
  age: number,
) {
  const from = trail.point,
    o = a.o;
  const t = artProgress(a, age),
    available = Math.max(0, o.length * t - trail.used);
  const x = pos.x - from.x,
    z = pos.z - from.z,
    d = Math.hypot(x, z);
  const step = Number.isFinite(d) ? Math.min(available, d) : 0;
  const to = step > 0 ? { x: from.x + (x * step) / d, y: from.y, z: from.z + (z * step) / d } : from;
  trail.point = to;
  trail.used += step;
  // Five bounded terrain changes per default ride. Overlap the ends so a
  // turn never leaves a thin wall across the trench, even on height fields.
  const count = Math.min(7, Math.max(3, Math.ceil(o.length / 5)));
  const final = age >= artEnd(a);
  let cut: RiftCast | undefined;
  if (o.destroy && trail.cuts < count && (final || t >= (trail.cuts + 1) / count)) {
    const anchor = trail.anchor;
    const len = Math.hypot(to.x - anchor.x, to.z - anchor.z);
    if (len > 0.2 || !trail.cuts) {
      const stage = trail.cuts++;
      const dx = len > 0.001 ? (to.x - anchor.x) / len : c.dx,
        dz = len > 0.001 ? (to.z - anchor.z) / len : c.dz;
      const pad = o.radius * 0.88;
      const total = o.burst ? o.rocks - Math.floor(o.rocks / 3) : o.rocks;
      const rocks =
        Math.floor(total * (final ? 1 : (stage + 1) / count)) - Math.floor((total * stage) / count);
      cut = {
        ...riftSettings({
          damage: 0,
          destruction: o.rough ? 2 : 1,
          depth: o.depth,
          width: o.radius * 2,
          rockCount: rocks,
          rockForce: o.impact.rockForce,
          rocks: o.impact.rocks,
          scree: o.impact.scree,
          breakProps: o.props,
          structuralGravity: o.props,
          shake: 22,
          flash: 0,
          lightning: 0,
          chips: 4,
          debrisCount: 5,
          impactDamage: 0,
          fallDamage: 0,
        }),
        pillar: true,
        id: c.id + '-fire-' + stage,
        owner: c.owner,
        time: c.stamp + age - RIFT_IMPACT_MS,
        x: anchor.x - dx * (pad + riftStart),
        y: anchor.y,
        z: anchor.z - dz * (pad + riftStart),
        dx,
        dz,
        tilt: 0,
        length: len + 2 * pad,
      };
      trail.anchor = to;
    }
  }
  return { cut, from, to };
}
export function pillarTouches(a: Pillar, segment: ReturnType<typeof advancePillar>, p: Vector3) {
  const { from, to } = segment;
  const dx = to.x - from.x,
    dz = to.z - from.z,
    x = p.x - from.x,
    z = p.z - from.z;
  const t = clamp01((x * dx + z * dz) / Math.max(0.00001, dx * dx + dz * dz));
  return (
    p.y >= from.y - a.o.depth - 2 &&
    p.y <= from.y + a.o.height + 1 &&
    Math.hypot(x - t * dx, z - t * dz) <= a.o.radius + 0.3
  );
}
