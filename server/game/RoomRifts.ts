import { endOfClimate, MAX_CLIMATE_AREAS, type ClimateArea } from '../shared/impactEnvironment.js';
import { RoomFire } from './RoomFire.js';
import { RoomFalls } from './RoomFalls.js';
import { FALL_MS, type FallReport, type FallFrame } from '../shared/rift.js';
import type { PlayRoom } from './PlayRoom.js';
import {
  type DebrisFrame,
  type DebrisContact,
  debrisImpact,
  RIFT_FRAME_MS,
  MAX_RIFT_BODIES,
  MAX_ROCKS,
  ROCK_SECONDS,
  debrisCast,
  throwsRocks,
  RIFT_IMPACT_MS,
  debrisEnd,
  riftSettings,
  MAX_RIFTS,
  makeRift,
  climateArea,
  type RiftSync,
  type RiftCast,
  type RiftSettings,
} from '../shared/rift.js';
import type { Vector3 } from '../types.js';

// Per-room, bounded, newest cuts replace the oldest. A snapshot is inert on arrival.
export class RoomRifts {
  readonly fire = new RoomFire();
  private falls = new RoomFalls();
  readonly pillars=new Map<string,import('../shared/sword.js').BladeCue>();
  readonly echoes = new Map<string, import('../shared/clockEcho.js').ClockEcho>();
  readonly vortices = new Map<string, import('../shared/vortex.js').Vortex>();
  private reserveRocks(cut: RiftCast, now: number) {
    if (!throwsRocks(cut)) return;
    let free = MAX_ROCKS;
    for (const c of this.history)
      if (throwsRocks(c) && now < c.time + RIFT_IMPACT_MS + ROCK_SECONDS * 1000) free -= c.rockCount;
    cut.rockCount = Math.max(0, Math.min(cut.rockCount, free));
  }
  scar(cut: RiftCast, now: number) {
    const existing = this.history.find((c) => c.id === cut.id);
    if (existing) {
      if (!cut.vortex || existing.vortex !== cut.vortex || existing.width >= cut.width) return;
      this.history[this.history.indexOf(existing)] = cut;
      return this.snapshot(cut.id, now);
    }
    this.reserveRocks(cut, now);
    this.append(cut);
    return this.snapshot(cut.id, now);
  }
  private history: RiftCast[] = [];
  // A long-lived climate can outlast its crater. Only send those extra zones on resync.
  private pastAreas: ClimateArea[] = [];
  private append(cut: RiftCast) {
    this.history.push(cut);
    if (this.history.length <= MAX_RIFTS) return;
    const area = climateArea(this.history.shift()!);
    if (area) {
      this.pastAreas.push(area);
      if (this.pastAreas.length > MAX_CLIMATE_AREAS) this.pastAreas.shift();
    }
  }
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
  // Stays in the room across a driver change, never included in late-join snapshots.
  private hits = new Map<string, Map<string, { seen: number; last: number }>>();
  fall(sender: string, msg: FallReport, player: (id: string) => Vector3 | undefined, now = Date.now()) {
    const cut = this.history.find((c) => c.id === msg?.id);
    if (!cut) return;
    this.expire(now);
    const result = this.falls.accept(cut, sender, msg, player, now);
    return result && { cut, ...result };
  }
  private expire(now: number) {
    this.falls.expire(this.history, now);
    for (const [id] of this.frames)
      if (
        !this.history.some(
          (c) => (c.id === id && now < debrisEnd(c)) || (throwsRocks(c) && id === c.id + '/rocks'),
        )
      ) {
        this.frames.delete(id);
        this.hits.delete(id);
      }
  }
  snapshot(live?: string, now = Date.now()): RiftSync {
    this.expire(now);
    this.pastAreas = this.pastAreas.filter((a) => endOfClimate(a) > now);
    return {
      type: 'riftState',
      ...(!live && this.pastAreas.length ? { pastAreas: this.pastAreas.slice() } : {}),
      cuts: this.history.slice(),
      ...(!live ? { echoes: [...this.echoes.values()] } : {}),
      vortices: [...this.vortices.values()],
      ...(!live && this.pillars.size ? {pillars:[...this.pillars.values()]}:{}),
      live,
      ...(!live
        ? { fires: this.fire.snapshot(now), debris: [...this.frames.values()], falls: this.falls.snapshot() }
        : {}),
    };
  }
  // Transfer only the last confirmed poses, never a replay of all previous frames.
  transfer(from: string, to: string, now = Date.now()) {
    this.expire(now);
    const updates: (DebrisFrame | FallFrame)[] = this.falls.transfer(from, to, now);
    for (const [id, frame] of this.frames)
      if (frame.driver === from && from !== to) {
        const cast = debrisCast(this.history, id);
        if (!cast || now >= debrisEnd(cast)) continue;
        const next = {
          ...frame,
          driver: to,
          stamp: now,
          velocity: now - frame.stamp > 450 ? [] : frame.velocity,
        };
        this.frames.set(id, next);
        updates.push(next);
      }
    // If the caster leaves during the wind-up, another present peer can still
    // create the bodies at impact. Empty poses are server-only driver notices.
    if (from !== to)
      for (const cut of this.history) {
        if ((!cut.breakProps && !throwsRocks(cut)) || now - cut.time > FALL_MS) continue;
        if ((cut.debrisDriver ?? cut.owner) !== from) continue;
        cut.debrisDriver = to;
        if (throwsRocks(cut) && now < cut.time + 1900 && !this.frames.has(cut.id + '/rocks'))
          updates.push({ type: 'riftDebris', id: cut.id + '/rocks', stamp: now, driver: to, pose: [] });
        if (this.frames.has(cut.id) || !cut.breakProps) continue;
        updates.push({ type: 'riftDebris', id: cut.id, stamp: now, driver: to, pose: [] });
      }
    return updates;
  }
  debris(sender: string, data: unknown, now = Date.now()): DebrisFrame | undefined {
    if (!data || typeof data !== 'object') return;
    const { id, pose, shape } = data as Partial<DebrisFrame>;
    const cut = debrisCast(this.history, id);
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
        now - cut.time > (this.falls.has(cut.id) ? FALL_MS : 2100) ||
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
  contact(sender: string, data: unknown, position: Vector3, now = Date.now()) {
    if (!data || typeof data !== 'object') return;
    const hit = data as DebrisContact;
    const { id, shard, victim, velocity } = hit;
    const frame = this.frames.get(id);
    if (
      !frame ||
      sender !== frame.driver ||
      now - frame.stamp > 450 ||
      now < frame.stamp ||
      typeof victim !== 'string' ||
      !victim ||
      victim.length > 128 ||
      !Number.isSafeInteger(shard) ||
      shard < 0 ||
      shard >= frame.pose.length / 7 ||
      !Array.isArray(velocity) ||
      velocity.length !== 3 ||
      !velocity.every(Number.isSafeInteger)
    )
      return;
    const cut = this.history.find((c) => c.id === id);
    if (!cut || !cut.projectileId || now < cut.time + RIFT_IMPACT_MS - 100 || now >= debrisEnd(cut)) return;
    const i = shard * 7,
      j = shard * 4;
    if (!frame.pose[i + 3] && !frame.pose[i + 4] && !frame.pose[i + 5] && !frame.pose[i + 6]) return;
    const seen = this.hits.get(id) ?? new Map<string, { seen: number; last: number }>();
    const entry = seen.get(victim) ?? { seen: 0, last: -Infinity };
    if (entry.seen & (1 << shard)) return;
    const event = debrisImpact(cut, hit, now);
    if (!event) return;

    // Compare the solver velocity with observed motion. Allow for gravity, rounding
    // and jitter between 10 Hz poses. Never accept a stopped piece as a fast projectile.
    const speed = Math.hypot(...velocity) / 100;
    const observed = frame.velocity?.length
      ? Math.hypot(...frame.velocity.slice(shard * 3, shard * 3 + 3)) / 100
      : undefined;
    const dt = Math.min(0.25, (now - frame.stamp) / 1000 + 0.05);
    const ceiling = observed === undefined ? (14 * cut.debrisForce) / 100 + 3 : observed * 1.6 + 2;
    if (speed > ceiling + dt * 24) return;
    // Check closest approach to the standing capsule from the last published pose.
    const x = cut.x + frame.pose[i]! / 100 - position.x,
      y = cut.y + frame.pose[i + 1]! / 100 - position.y,
      z = cut.z + frame.pose[i + 2]! / 100 - position.z;
    const vx = velocity[0]! / 100,
      vy = velocity[1]! / 100,
      vz = velocity[2]! / 100;
    const t = Math.max(0, Math.min(dt, -(x * vx + (y - 0.9) * vy + z * vz) / (speed * speed)));
    const radius = Math.hypot(...frame.shape!.slice(j, j + 3)) / 200;
    const distance = Math.hypot(x + t * vx, Math.max(0, Math.abs(y + t * vy - 0.9) - 0.5), z + t * vz);
    if (!Number.isFinite(distance) || distance > radius + 0.4 + 0.65) return;
    entry.seen |= 1 << shard;
    seen.set(victim, entry);
    this.hits.set(id, seen);
    if (now - entry.last < cut.impactInterval) return;
    entry.last = now;
    return { cut, event };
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
    if (cut.fallPhysics && cut.structuralGravity && cut.breakProps) {
      const used = this.history.reduce(
        (n, c) =>
          n +
          (c.fallPhysics && c.breakProps && c.structuralGravity && now < c.time + FALL_MS ? c.fallBodies : 0),
        0,
      );
      if (used >= 24) cut.fallPhysics = false;
      else cut.fallBodies = Math.min(cut.fallBodies, 24 - used);
    }
    if (cut.debrisPhysics && cut.breakProps) {
      // A miss releases its unused reservation after the initial packet deadline.
      let free = MAX_RIFT_BODIES;
      for (const c of this.history) {
        if (!c.debrisPhysics || !c.breakProps || now >= debrisEnd(c)) continue;
        const frame = this.frames.get(c.id);
        free -= frame
          ? frame.pose.length / 7
          : now - c.time <= (this.falls.has(c.id) ? FALL_MS : 2100)
            ? c.debrisCount
            : 0;
      }
      if (free < 1) cut.debrisPhysics = false;
      else cut.debrisCount = Math.min(free, cut.debrisCount);
    }
    this.reserveRocks(cut, now);
    this.append(cut);
    return this.snapshot(cut.id, now);
  }
  clear() {
    this.fire.clear();
    this.echoes.clear();
    this.vortices.clear();
    this.pillars.clear();
    this.history = [];
    this.pastAreas = [];
    this.falls.clear();
    this.frames.clear();
    this.hits.clear();
    this.carried.clear();
    this.ready.clear();
    return this.snapshot();
  }
}
