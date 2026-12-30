import type { Vector3 } from '../types.js';
import { blastTime, vortexPoint, type Vortex } from './vortex.js';

// No collision bodies for fire. Clients and server share the same staggered
// lattice and ignition clock. Heights are in decimetres relative to the impact.
export type FireCell = Vector3 & { at: number };
export type FireLook = Pick<
  Vortex['options'],
  | 'fireStyle'
  | 'fireMix'
  | 'fireHeight'
  | 'fireSpeedFX'
  | 'fireTurbulence'
  | 'fireWind'
  | 'fireFade'
  | 'fireSmoke'
  | 'fireSparks'
> & {
  windX: number;
  windZ: number;
};
// Wind sampled at ignition travels once. Players in different biomes see the
// same drift and gust phase even after coming back from a hidden tab.
export function fireLook(o: Vortex['options'], wind?: unknown): FireLook {
  const component = (i: number) =>
    Array.isArray(wind) && Number.isFinite(wind[i])
      ? Math.round(Math.max(-30, Math.min(30, wind[i])) * 10) / 10
      : 0;
  const { fireStyle, fireMix, fireHeight, fireSpeedFX, fireTurbulence, fireWind, fireSmoke, fireSparks } = o;
  return {
    fireStyle,
    fireMix,
    fireHeight,
    fireSpeedFX,
    fireTurbulence,
    fireWind,
    fireFade: o.fireFade,
    fireSmoke,
    fireSparks,
    windX: component(0),
    windZ: component(1),
  };
}
export type FireField = {
  pillar?: boolean;
  descent?: Pick<NonNullable<Vortex['descent']>, 'center'>;
  look: FireLook;
  id: string;
  owner: string;
  origin: Vector3;
  start: number;
  end: number;
  radius: number;
  size: number;
  damage: number;
  interval: number;
  self: boolean;
  cells: FireCell[];
};
export function fireGrid(v: Vortex) {
  const o = v.options,
    center = vortexPoint(v, blastTime(v));
  const base = o.ground * 1.12;
  const radius = base + o.fireSpread;
  const step = radius / 6;
  const sites = [];
  for (let i = 0; i <= 6; i++) {
    const count = Math.max(1, 6 * i);
    for (let j = 0; j < count; j++) {
      const angle = ((j + 0.31 * i) * 2 * Math.PI) / count;
      const r = step * i;
      sites.push({ x: center.x + Math.cos(angle) * r, z: center.z + Math.sin(angle) * r, r });
    }
  }
  return { center, base, radius, step, sites };
}
export function buildFire(v: Vortex, samples: unknown, wind?: unknown): FireField | undefined {
  const o = v.options;
  if (!o.fire || !Array.isArray(samples)) return;
  const { sites, base, step, radius, center } = fireGrid(v);
  if (
    samples.length !== sites.length * 2 ||
    !samples.every((y) => y === null || (Number.isSafeInteger(y) && Math.abs(y) <= 480))
  )
    return;
  const cells: FireCell[] = [];
  const start = blastTime(v),
    end = start + o.fire * 1000;
  // The impact lights the exposed bowl and its lip. Beyond them each step
  // requires a burning neighbour at a reachable elevation, including roofs.
  for (const [i, p] of sites.entries()) {
    for (let layer = 0; layer < (o.fireStructures ? 2 : 1); layer++) {
      const h = samples[i * 2 + layer];
      if (h === null) continue;
      const y = v.landingY + h * 0.1;
      let delay = Infinity;
      if (p.r <= base + step * 0.5 && (!layer || Math.abs(h) <= 10 * o.fireClimb))
        delay = 220 + (140 * p.r) / base;
      else if (o.fireSpread > 0 || layer) {
        for (const c of cells) {
          const dx = c.x - p.x,
            dz = c.z - p.z,
            dy = c.y - y;
          const d = dx * dx + dz * dz;
          if (d > step * step * 1.75 || Math.abs(dy) > o.fireClimb + 0.05) continue;
          delay = Math.min(delay, c.at + (Math.sqrt(d + dy * dy) * 1000) / o.fireSpeed);
        }
      }
      if (start + delay >= end) continue;
      cells.push({
        x: Math.round(p.x * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        y: Math.round(y * 100) / 100,
        at: Math.round(delay),
      });
    }
  }
  return {
    id: v.id + '-burn',
    ...(v.pillar ? { pillar: true } : {}),
    ...(v.descent ? { descent: { center: v.descent.center } } : {}),
    look: fireLook(o, wind),
    owner: v.owner,
    origin: { x: center.x, y: v.landingY, z: center.z },
    start,
    end,
    radius,
    size: step * 0.79,
    damage: o.fireDamage,
    interval: Math.round(o.fireInterval * 1000),
    self: o.fireSelf,
    cells,
  };
}

export function burning(field: FireField, p: Vector3, now: number) {
  const age = now - field.start;
  const dx = p.x - field.origin.x,
    dz = p.z - field.origin.z;
  if (now >= field.end || age < 0 || dx * dx + dz * dz > (field.radius + field.size) ** 2) return false;
  return field.cells.some(
    (c) =>
      c.at <= age && Math.abs(p.y - c.y) <= 0.75 && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 <= field.size ** 2,
  );
}

// Per player, even at the intersection of several fires. No backfill.
export function fireContact(
  fields: Iterable<FireField>,
  cooldowns: Map<string, number>,
  id: string,
  p: Vector3,
  now: number,
) {
  if (now < (cooldowns.get(id) ?? 0)) return;
  let hit: FireField | undefined;
  for (const f of fields) {
    if (f.damage <= (hit?.damage ?? 0) || (id === f.owner && !f.self) || !burning(f, p, now)) continue;
    hit = f;
  }
  if (hit) cooldowns.set(id, now + hit.interval);
  return hit;
}
