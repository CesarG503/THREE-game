// Keep the clock and signal boundaries identical in local and room simulations.
export type DayCycleMode = "single" | "ordered" | "random" | "weighted";
export type StateSignal = { time: number; signal: string; mode?: string };
export interface ScheduleState {
  time: number;
  signalStart?: string;
  signalEnd?: string;
  intervalSignals?: StateSignal[];
}
export interface ScheduleProfile {
  id: string;
  enabled?: boolean;
  weight?: number;
  signalStart?: string;
  signalEnd?: string;
  timeline: ScheduleState[];
}

const DAY = 86400;
const wrap = (s: number) => ((s % DAY) + DAY) % DAY;

export function currentStateIndex(sorted: ScheduleState[], hour: number) {
  const next = sorted.findIndex(k => k.time > hour + 1e-9);
  return next <= 0 ? sorted.length - 1 : next - 1;
}

export function chances(profiles: ScheduleProfile[], mode: DayCycleMode, activeId: string): number[] {
  if (mode === "single") return profiles.map(p => p.id === activeId ? 1 : 0);
  let weights = profiles.map(p => p.enabled === false ? 0 : mode === "weighted" ? (p.weight ?? 1) : 1);
  if (!weights.some(Boolean)) weights = profiles.map(p => p.enabled === false ? 0 : 1);
  if (!weights.some(Boolean)) return chances(profiles, "single", activeId);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map(w => w / sum);
}

export function cycleRate(speed = 0.05) {
  return Number.isFinite(speed) ? Math.max(0, Math.min(1, speed)) * 4 : 0.2;
}

export function intervalOffset(item: StateSignal, startHour: number) {
  return item.mode === "Activar en el momento" ? wrap(item.time - Math.round(startHour * 3600)) : item.time;
}

// At a shared boundary finish the old interval and state before entering the next.
const END_INTERVAL = 0, EXIT = 1, ENTER = 2, INTERVAL = 3;
type DayEvent = { at: number; signal: string; order: number };
function dayEvents(timeline: ScheduleState[]) {
  const events: DayEvent[] = [];
  const add = (at: number, signal: string | undefined, order: number) => {
    if (signal) events.push({ at, signal, order });
  };
  timeline.forEach((state, index) => {
    const next = timeline[(index + 1) % timeline.length]!;
    const start = Math.round(state.time * 3600);
    const end = Math.round(next.time * 3600);
    const duration = wrap(end - start) || DAY;
    add(start, state.signalStart, ENTER);
    for (const item of state.intervalSignals ?? []) {
      const offset = intervalOffset(item, state.time);
      if (offset > duration) continue;
      add(wrap(start + offset), item.signal, offset === duration ? END_INTERVAL : INTERVAL);
    }
    add(end, state.signalEnd, EXIT);
  });
  return events.sort((a, b) => a.at - b.at || a.order - b.order);
}

// A seeded draw per calendar day lets clients preview tomorrow's blend and resume
// on the same profile without drawing again on pause or on every rendered frame.

export class DaySchedule<P extends ScheduleProfile> {
  day = 0;
  private seconds: number;
  readonly first: number;
  private probabilities: number[];
  private events: DayEvent[];

  constructor(private profiles: P[], private mode: DayCycleMode, activeId: string, hour: number,
    readonly seed = Math.floor(Math.random() * 0x100000000)) {
    this.probabilities = chances(profiles, mode, activeId);
    this.first = this.seconds = Number.isFinite(hour) ? wrap(hour * 3600) : 0;
    this.events = dayEvents(this.pick(0).timeline);
  }

  get hour() { return this.seconds / 3600; }

  pick(day: number): P {
    if (this.mode === "ordered") {
      const enabled = this.profiles.filter((_, i) => this.probabilities[i]! > 0);
      return enabled[day % enabled.length]!;
    }
    let value = (this.seed + Math.imul(day + 1, 0x6D2B79F5)) | 0;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    let random = ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
    const index = this.probabilities.findIndex(p => (random -= p) < 0);
    return this.profiles[index] ?? this.profiles[0]!;
  }

  private currentState() {
    const timeline = this.pick(this.day).timeline;
    return timeline[currentStateIndex(timeline, this.hour)]!;
  }

  start(emit: (signal: string) => void) {
    const profile = this.pick(this.day);
    const state = this.currentState();
    if (profile.signalStart) emit(profile.signalStart);
    if (state.signalStart) emit(state.signalStart);
    for (const e of this.events) if (e.at === this.seconds && e.order === INTERVAL) emit(e.signal);
  }

  seek(day: number, hour: number) {
    if (!Number.isSafeInteger(day) || day < 0 || !Number.isFinite(hour)) return;
    if (day !== this.day) this.events = dayEvents(this.pick(day).timeline);
    this.day = day;
    this.seconds = wrap(hour * 3600);
  }

  untilBoundary(speed: number) {
    const rate = cycleRate(speed) * 3600;
    if (!rate) return Infinity;
    const next = this.events.find(e => e.at > this.seconds);
    return ((next?.at ?? DAY) - this.seconds) / rate;
  }

  advance(dt: number, speed: number | undefined, emit: (signal: string) => void) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    let remaining = dt * cycleRate(speed) * 3600;
    while (remaining > 0) {
      const span = Math.min(DAY - this.seconds, remaining);
      const from = this.seconds;
      const to = from + span;
      for (const event of this.events) {
        if (event.at <= from || event.at > to) continue;
        this.seconds = event.at;
        emit(event.signal);
      }
      remaining -= span;
      this.seconds = to;
      if (to < DAY) break;

      const old = this.pick(this.day);
      const changed = old !== this.pick(this.day + 1);
      for (const event of this.events) if (event.at === 0 && event.order < ENTER) emit(event.signal);
      if (changed && old.timeline[0]!.time !== 0) {
        const last = old.timeline[old.timeline.length - 1]!;
        if (last.signalEnd) emit(last.signalEnd);
      }
      if (old.signalEnd) emit(old.signalEnd);
      this.day++;
      this.seconds = 0;
      this.events = dayEvents(this.pick(this.day).timeline);
      const profile = this.pick(this.day);
      if (profile.signalStart) emit(profile.signalStart);
      const state = this.currentState();
      if ((changed || state.time === 0) && state.signalStart) emit(state.signalStart);
      for (const e of this.events) if (e.at === 0 && e.order === INTERVAL) emit(e.signal);
    }
  }
}
