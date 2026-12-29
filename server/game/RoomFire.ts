import { buildFire, fireContact, type FireField } from '../shared/vortexFire.js';
import { blastTime, type Vortex } from '../shared/vortex.js';
import type { Vector3 } from '../types.js';

// One room clock, independent of who remains connected after the explosion.
export class RoomFire {
  private pending = new Map<string, { v: Vortex; driver: string }>();
  private fields = new Map<string, FireField>();
  private cooldowns = new Map<string, number>();
  private timer?: ReturnType<typeof setInterval>;
  queue(v: Vortex, now: number) {
    this.expire(now);
    if (
      !v.options.fire ||
      this.pending.size + this.fields.size >= 8 ||
      now < blastTime(v) ||
      now >= blastTime(v) + v.options.fire * 1000
    )
      return;
    this.pending.set(v.id, { v, driver: v.owner });
    return true;
  }
  // Reassign only an outstanding probe. Late answers from the old driver
  // cannot change an active field or restart its clock.
  transfer(id: string, driver: string, now: number) {
    this.expire(now);
    const probe = this.pending.get(id);
    if (!probe) return false;
    probe.driver = driver;
    return true;
  }
  accept(id: string, owner: string, samples: unknown, now: number, wind?: unknown) {
    this.expire(now);
    const probe = this.pending.get(id);
    if (!probe || probe.driver !== owner) return;
    const v = probe.v;
    const field = buildFire(v, samples, wind);
    if (!field) return;
    this.pending.delete(id);
    if (!field.cells.length) return;
    this.fields.set(field.id, field);
    return field;
  }
  private expire(now: number) {
    for (const [id, { v }] of this.pending)
      if (now >= blastTime(v) + v.options.fire * 1000) this.pending.delete(id);
    for (const [id, f] of this.fields) if (now >= f.end) this.fields.delete(id);
    for (const [id, until] of this.cooldowns) if (now >= until) this.cooldowns.delete(id);
  }
  contact(id: string, p: Vector3, now: number) {
    return fireContact(this.fields.values(), this.cooldowns, id, p, now);
  }
  snapshot(now: number) {
    this.expire(now);
    return [...this.fields.values()];
  }
  run(tick: (now: number) => boolean) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const now = Date.now();
      this.expire(now);
      if (!this.fields.size || !tick(now)) {
        clearInterval(this.timer);
        this.timer = undefined;
      }
    }, 100);
    this.timer.unref();
  }
  clear() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.fields.clear();
    this.pending.clear();
    this.cooldowns.clear();
  }
}
