import type { PlayRoom } from './PlayRoom.js';
import {
  type DebrisFrame,
  RIFT_FRAME_MS,
  MAX_RIFT_BODIES,
  RIFT_IMPACT_MS,
  debrisEnd,
  riftSettings,
  MAX_RIFTS,
  makeRift,
  type RiftSync,
  type RiftCast,
  type RiftSettings,
} from '../shared/rift.js';
import type { Vector3 } from '../types.js';

// Per-room, bounded, newest cuts replace the oldest. A snapshot is inert on arrival.
export class RoomRifts {
  private history: RiftCast[] = [];
  private ready = new Map<string, number>();
  private serial = 0;
  // A transferred wand keeps the settings of the original kit, even in another slot.
  private carried = new Map<string, { owner: string; settings: RiftSettings }>();
  settingsFor(session: PlayRoom, playerId: string, uid: unknown, slot: unknown) {
    if (session.stage !== 'game' || !session.isReady(playerId)) return;
    const carried = typeof uid === 'string' ? this.carried.get(uid) : undefined;
    if (carried) return carried.owner === playerId ? carried.settings : undefined;
    const role = session.seats.get(playerId)?.role;
    const kit = session.rules.riftKits?.find((k) => k.role === role && k.slot === slot);
    if (kit) return riftSettings(kit.settings);
  }
  drop(uid: string) {
    this.carried.delete(uid);
  }
  pickup(uid: string, owner: string, settings: Partial<RiftSettings>) {
    if (this.carried.size >= 2048) this.carried.delete(this.carried.keys().next().value!);
    this.carried.set(uid, { owner, settings: riftSettings(settings) });
  }
  // One Rapier world drives each batch. Receivers never race to publish transforms.
  private frames = new Map<string, DebrisFrame>();
  private expire(now: number) {
    for (const [id] of this.frames)
      if (!this.history.some((c) => c.id === id && now < debrisEnd(c))) this.frames.delete(id);
  }
  snapshot(live?: string, now = Date.now()): RiftSync {
    this.expire(now);
    return {
      type: 'riftState',
      cuts: this.history.slice(),
      live,
      ...(!live ? { debris: [...this.frames.values()] } : {}),
    };
  }
  // Transfer only the last confirmed poses, never a replay of all previous frames.
  transfer(from: string, to: string, now = Date.now()) {
    this.expire(now);
    const updates: DebrisFrame[] = [];
    for (const [id, frame] of this.frames)
      if (frame.driver === from && from !== to) {
        const next = { ...frame, driver: to, stamp: now, velocity: now - frame.stamp > 450 ? [] : frame.velocity };
        this.frames.set(id, next);
        updates.push(next);
      }
    // If the caster leaves during the wind-up, another present peer can still
    // create the bodies at impact. Empty poses are server-only driver notices.
    if (from !== to)
      for (const cut of this.history) {
        if (this.frames.has(cut.id) || !cut.debrisPhysics || !cut.breakProps || now - cut.time > 2100) continue;
        if ((cut.debrisDriver ?? cut.owner) !== from) continue;
        cut.debrisDriver = to;
        updates.push({ type: 'riftDebris', id: cut.id, stamp: now, driver: to, pose: [] });
      }
    return updates;
  }
  debris(sender: string, data: unknown, now = Date.now()): DebrisFrame | undefined {
    if (!data || typeof data !== 'object') return;
    const { id, pose, shape } = data as Partial<DebrisFrame>;
    const cut = this.history.find((c) => c.id === id);
    if (
      !cut ||
      !cut.debrisPhysics ||
      !cut.breakProps ||
      now < cut.time + RIFT_IMPACT_MS - 100 ||
      now >= debrisEnd(cut)
    )
      return;
    const prev = this.frames.get(cut.id);
    if (
      sender !== (prev?.driver ?? cut.debrisDriver ?? cut.owner) ||
      (prev && now - prev.stamp < RIFT_FRAME_MS * 0.65)
    )
      return;
    if (
      !Array.isArray(pose) ||
      !pose.length ||
      pose.length % 7 ||
      pose.length > cut.debrisCount * 7 ||
      !pose.every(Number.isSafeInteger)
    )
      return;
    if (prev && pose.length !== prev.pose.length) return;
    const size = prev?.shape ?? shape;
    if (!Array.isArray(size) || size.length !== (pose.length / 7) * 4) return;
    if (!prev) {
      if (
        now - cut.time > 2100 ||
        !size.every(
          (n, i) => Number.isSafeInteger(n) && (i % 4 === 3 ? n >= 0 && n <= 0xffffff : n >= 10 && n <= 165),
        )
      )
        return;
    }
    const velocity: number[] = [];
    for (let i = 0; i < pose.length; i += 7) {
      const x = pose[i]! * 0.01,
        y = pose[i + 1]! * 0.01,
        z = pose[i + 2]! * 0.01;
      const norm = Math.hypot(pose[i + 3]!, pose[i + 4]!, pose[i + 5]!, pose[i + 6]!);
      if (prev && norm === 0 && x === 0 && y === 0 && z === 0) {
        velocity.push(0, 0, 0);
        continue;
      }
      if (prev && !prev.pose[i + 3] && !prev.pose[i + 4] && !prev.pose[i + 5] && !prev.pose[i + 6]) return;
      if (norm < 998 || norm > 1002 || Math.abs(y) > 160 || Math.hypot(x, z) > cut.length + 85) return;
      if (!prev) {
        const axial = x * cut.dx + z * cut.dz;
        if (axial < -10 || axial > cut.length + 16 || Math.abs(z * cut.dx - x * cut.dz) > cut.width / 2 + 14)
          return;
      } else {
        const dt = (now - prev.stamp) * 0.001;
        const delta = [0, 1, 2].map((j) => (pose[i + j]! - prev.pose[i + j]!) * 0.01);
        if (Math.hypot(...delta) > 3 + 65 * dt) return;
        velocity.push(...delta.map((v) => Math.round(Math.max(-50, Math.min(50, v / dt)) * 100)));
      }
    }
    const frame: DebrisFrame = { type: 'riftDebris', id: cut.id, driver: sender, stamp: now, pose };
    this.frames.set(cut.id, { ...frame, shape: size, velocity });
    return prev ? frame : { ...frame, shape: size };
  }
  cast(
    owner: string,
    position: Vector3,
    aim: unknown,
    config: Partial<RiftSettings>,
    now: number,
    track: (cut: RiftCast) => string | undefined,
  ) {
    if ((this.ready.get(owner) ?? 0) > now) return;
    const cut = makeRift('', owner, now, position, aim, config);
    if (!cut) return;
    const shot = track(cut);
    if (!shot) return;
    cut.id = now.toString(36) + '-' + ++this.serial;
    cut.projectileId = shot;
    this.ready.set(owner, now + cut.cooldown * 1000);
    for (const [id, until] of this.ready) if (until <= now) this.ready.delete(id);
    if (cut.debrisPhysics && cut.breakProps) {
      // A miss releases its unused reservation after the initial packet deadline.
      let free = MAX_RIFT_BODIES;
      for (const c of this.history) {
        if (!c.debrisPhysics || !c.breakProps || now >= debrisEnd(c)) continue;
        const frame = this.frames.get(c.id);
        free -= frame ? frame.pose.length / 7 : now - c.time <= 2100 ? c.debrisCount : 0;
      }
      if (free < 1) cut.debrisPhysics = false;
      else cut.debrisCount = Math.min(free, cut.debrisCount);
    }
    this.history.push(cut);
    if (this.history.length > MAX_RIFTS) this.history.shift();
    return this.snapshot(cut.id, now);
  }
  clear() {
    this.history = [];
    this.frames.clear();
    this.carried.clear();
    this.ready.clear();
    return this.snapshot();
  }
}
