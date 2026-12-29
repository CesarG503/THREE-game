import {
  FALL_MS,
  RIFT_IMPACT_MS,
  crushImpact,
  fallEnergy,
  type RiftCast,
  type FallFrame,
  type FallReport,
  type DebrisImpact,
} from '../shared/rift.js';
import type { Vector3 } from '../types.js';

const validKey = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 150;
const numbers = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e7);

// The driver runs Rapier against the live map. Only the room commits terminal
// contacts. Terminal slots stay sealed through hand-off and are never replayed.
export class RoomFalls {
  private frames = new Map<string, FallFrame>();
  expire(history: RiftCast[], now: number) {
    for (const [key, f] of this.frames)
      if (!history.some((c) => c.id === f.id && now < c.time + FALL_MS)) this.frames.delete(key);
  }
  has(id: string) {
    return [...this.frames.values()].some((f) => f.id === id);
  }
  snapshot() {
    return [...this.frames.values()].filter((f) => !f.done);
  }
  clear() {
    this.frames.clear();
  }
  transfer(from: string, to: string, now: number) {
    const out: FallFrame[] = [];
    for (const f of this.frames.values())
      if (!f.done && f.driver === from && to !== from) {
        f.driver = to;
        f.stamp = now;
        out.push({ ...f });
      }
    return out;
  }
  accept(c: RiftCast, sender: string, msg: FallReport, player: (id: string) => Vector3 | undefined, now: number) {
    if (
      !c.structuralGravity ||
      !c.breakProps ||
      !c.fallPhysics ||
      now < c.time + RIFT_IMPACT_MS - 100 ||
      now >= c.time + FALL_MS
    )
      return;
    const { id, slot, key, pose, shape, done, contacts } = msg;
    if (
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= c.fallBodies ||
      !validKey(key) ||
      typeof done !== 'boolean' ||
      !numbers(pose, 10) ||
      !numbers(shape, 7)
    )
      return;
    const token = id + ':' + slot;
    const old = this.frames.get(token);
    if (sender !== (old?.driver ?? c.debrisDriver ?? c.owner) || old?.done) return;
    if (old && (old.key !== key || old.shape.some((v, i) => v !== shape[i]) || (!done && now - old.stamp < 55)))
      return;
    if (!old) {
      if (
        done ||
        this.frames.size >= 48 ||
        Array.from(this.frames.values()).some((f) => f.id === id && f.key === key)
      )
        return;
      const x = shape[0]! - c.x,
        z = shape[2]! - c.z;
      if (
        Math.abs(x * c.dz - z * c.dx) > c.width / 2 + 36 ||
        Math.abs(x * c.dx + z * c.dz - c.length * 0.5) > c.length * 0.5 + 40 ||
        Math.abs(shape[1]! - c.y) > 160
      )
        return;
      if (
        shape.slice(3, 6).some((v) => v <= 0 || v > 80) ||
        shape[6]! <= 0 ||
        shape[6]! > 8.01 * shape[3]! * shape[4]! * shape[5]!
      )
        return;
    }
    const norm = Math.hypot(...pose.slice(3, 7));
    if (norm < 0.99 || norm > 1.01 || Math.hypot(...pose.slice(7)) > 110) return;
    const prior = old?.pose ?? shape,
      dt = old ? Math.max(0, now - old.stamp) * 0.001 : 0;
    const delta = Math.hypot(...pose.slice(0, 3).map((v, i) => v - prior[i]!));
    if (
      delta > (old ? 1 + dt * 105 : 0.3) ||
      pose[1]! > shape[1]! + 2 ||
      shape[1]! - pose[1]! > Math.min(180, 1 + 30 * ((now - c.time - RIFT_IMPACT_MS) / 1000) ** 2)
    )
      return;
    const frame: FallFrame = { type: 'riftFall', id, key, slot, pose, shape, done, stamp: now, driver: sender };
    const victims = new Map<string, DebrisImpact>(),
      crushed = new Set<string>();
    if (done && old && Array.isArray(contacts) && contacts.length <= 48) {
      const energy = fallEnergy(c, frame);
      for (const hit of contacts) {
        if (!numbers(hit?.point, 3)) continue;
        const [x, y, z] = hit.point as [number, number, number];
        const dx = x - pose[0]!,
          dy = y - pose[1]!,
          dz = z - pose[2]!;
        // Inverse-rotate the contact into the rigid body's local bounds.
        const [a, b, d, w] = pose.slice(3, 7) as [number, number, number, number];
        const tx = 2 * (d * dy - b * dz),
          ty = 2 * (a * dz - d * dx),
          tz = 2 * (b * dx - a * dy);
        if (
          Math.abs(dx + w * tx - b * tz + d * ty) > shape[3]! + 0.65 ||
          Math.abs(dy + w * ty - d * tx + a * tz) > shape[4]! + 0.65 ||
          Math.abs(dz + w * tz - a * ty + b * tx) > shape[5]! + 0.65
        )
          continue;
        if (validKey(hit.player)) {
          const p = player(hit.player);
          if (!p || Math.hypot(p.x - x, p.z - z) > 1.2 || y < p.y - 0.3 || y > p.y + 2.6) continue;
          const event = crushImpact(c, frame, hit.player);
          if (event) victims.set(hit.player, event);
        } else if (
          c.chainBreak &&
          energy >= c.fallStrength &&
          validKey(hit.object) &&
          (c.crushed?.length ?? 0) + crushed.size < 96
        ) {
          crushed.add(hit.object);
        }
      }
    }
    if (crushed.size) {
      frame.crushed = [...crushed];
      c.crushed = [...new Set([...(c.crushed ?? []), ...crushed])];
    }
    this.frames.set(token, frame);
    return { frame, victims };
  }
}
