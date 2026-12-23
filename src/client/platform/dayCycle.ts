import type { DayCycleMode, DayNightProfile, EnvironmentConfig } from "../types/game.types";
import { currentStateIndex, DEFAULT_DAY_NIGHT_PROFILES, interpolateTimelineState, normalizeTimeline, type StateSignal, type TimelineKeyframe } from "./timelineDefaults";
import { sampleCameraLayers } from "../fx/DayCameraLayers";

const DAY = 86400;
const wrap = (s: number) => ((s % DAY) + DAY) % DAY;
const name = (value: unknown) => typeof value === "string" ? value.trim() : "";

export const dayModes = {
  single: "Un solo ciclo",
  ordered: "En orden · repetir",
  random: "Aleatorio · igual probabilidad",
  weighted: "Aleatorio · por porcentaje"
};

export function normalizeDayProfiles(config: EnvironmentConfig) {
  const source: DayNightProfile[] = config.dayNightProfiles?.length ? config.dayNightProfiles : DEFAULT_DAY_NIGHT_PROFILES;
  const profiles = source.map((p, index): DayNightProfile => ({
    id: p.id || "day_" + index,
    name: name(p.name) || "Ciclo de Día " + (index + 1),
    isDefault: !!p.isDefault,
    enabled: p.enabled !== false,
    weight: Number.isFinite(p.weight) ? Math.min(100, Math.max(0, p.weight)) : 1,
    signalStart: name(p.signalStart),
    signalEnd: name(p.signalEnd),
    timeline: normalizeTimeline(p.timeline)
  }));
  const active = profiles.find(p => p.id === config.activeTimelineProfileId) ?? profiles[0];
  if (config.dayNightTimeline?.length) active.timeline = normalizeTimeline(config.dayNightTimeline);
  config.dayNightProfiles = profiles;
  config.activeTimelineProfileId = active.id;
  config.dayNightTimeline = active.timeline;
  if (!Object.hasOwn(dayModes, config.dayCycleMode ?? "")) config.dayCycleMode = "single";
  if (!active.timeline.some(k => k.id === config.selectedEnvironmentStateId)) {
    config.selectedEnvironmentStateId = active.timeline[currentStateIndex(active.timeline, config.timeOfDay ?? 12)].id;
  }
}

export function chances(profiles: DayNightProfile[], mode: DayCycleMode, activeId: string) {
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

export function environmentSignals(config: EnvironmentConfig) {
  const result = new Map<string, string>();
  for (const p of config?.dayNightProfiles ?? []) {
    for (const signal of [p.signalStart, p.signalEnd]) if (signal) result.set(signal, p.name);
    for (const k of p.timeline) {
      for (const signal of [k.signalStart, ...(k.intervalSignals ?? []).map(item => item.signal), k.signalEnd]) {
        if (signal) result.set(signal, p.name + " · " + k.label);
      }
    }
  }
  return result;
}

// At a shared boundary finish the old interval and state before entering the next.
const END_INTERVAL = 0, EXIT = 1, ENTER = 2, INTERVAL = 3;
type DayEvent = { at: number; signal: string; order: number };
function dayEvents(timeline: TimelineKeyframe[]) {
  const events: DayEvent[] = [];
  const add = (at: number, signal: string | undefined, order: number) => {
    if (signal) events.push({ at, signal, order });
  };
  timeline.forEach((state, index) => {
    const next = timeline[(index + 1) % timeline.length];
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
export class DayCycle {
  day = 0;
  private seconds: number;
  private first: number;
  private profiles: DayNightProfile[];
  private probabilities: number[];
  private events: DayEvent[];
  private mode: DayCycleMode;
  nextMidnight?: TimelineKeyframe;

  constructor(private config: EnvironmentConfig, hour: number, readonly linked: boolean,
    readonly seed = Math.floor(Math.random() * 0x100000000)) {
    if (!config.dayNightProfiles?.length) normalizeDayProfiles(config);
    this.profiles = config.dayNightProfiles;
    this.mode = config.dayCycleMode ?? "single";
    this.probabilities = chances(this.profiles, this.mode, config.activeTimelineProfileId);
    this.first = this.seconds = Number.isFinite(hour) ? wrap(hour * 3600) : 0;
    this.selectDay();
  }

  private pick(day: number) {
    if (this.mode === "ordered") {
      const enabled = this.profiles.filter((_, i) => this.probabilities[i] > 0);
      return enabled[day % enabled.length];
    }
    let value = (this.seed + Math.imul(day + 1, 0x6D2B79F5)) | 0;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    let random = ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
    const index = this.probabilities.findIndex(p => (random -= p) < 0);
    return this.profiles[index] ?? this.profiles[0];
  }

  private selectDay() {
    const current = this.pick(this.day);
    const next = this.pick(this.day + 1);
    this.config.activeTimelineProfileId = current.id;
    this.config.dayNightTimeline = current.timeline;
    this.events = dayEvents(current.timeline);
    this.nextMidnight = undefined;
    if (next !== current) {
      const first = next.timeline[0];
      if (first.time === 0) this.nextMidnight = first;
      else {
        // A profile may span midnight. Meet its actual appearance at 00:00.
        const sample = interpolateTimelineState(next.timeline, 0, undefined, true);
        this.nextMidnight = { ...first, ...sample, time: 0, cameraLayers: sampleCameraLayers(this.config.cameraLayers ?? [], sample) };
      }
    }
    this.sync();
  }

  private sync() {
    const timeline = this.config.dayNightTimeline;
    this.config.timeOfDay = this.seconds / 3600;
    const active = timeline[currentStateIndex(timeline, this.config.timeOfDay)];
    this.config.selectedEnvironmentStateId = active.id;
    return active;
  }

  start(emit: (signal: string) => void) {
    const profile = this.pick(this.day);
    const state = this.sync();
    if (profile.signalStart) emit(profile.signalStart);
    if (state.signalStart) emit(state.signalStart);
    for (const e of this.events) if (e.at === this.seconds && e.order === INTERVAL) emit(e.signal);
  }

  initialView() {
    const profile = this.pick(0);
    const hour = this.first / 3600;
    return {
      enableDayNightCycle: false, isCycleSimulating: false,
      timeOfDay: hour, activeTimelineProfileId: profile.id, dayNightTimeline: profile.timeline,
      selectedEnvironmentStateId: profile.timeline[currentStateIndex(profile.timeline, hour)].id
    };
  }

  seek(day: number, hour: number) {
    if (!Number.isSafeInteger(day) || day < 0 || !Number.isFinite(hour)) return;
    this.day = day;
    this.seconds = wrap(hour * 3600);
    this.selectDay();
  }

  reset() {
    this.day = 0;
    this.seconds = this.first;
    this.selectDay();
  }

  advance(dt: number, emit: (signal: string) => void) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    let remaining = dt * cycleRate(this.config.cycleSpeed) * 3600;
    while (remaining > 0) {
      const span = Math.min(DAY - this.seconds, remaining);
      const from = this.seconds;
      const to = from + span;
      for (const event of this.events) {
        if (event.at <= from || event.at > to) continue;
        this.seconds = event.at;
        this.sync();
        emit(event.signal);
      }
      remaining -= span;
      this.seconds = to;
      if (to < DAY) break;

      const old = this.pick(this.day);
      const changed = old !== this.pick(this.day + 1);
      for (const event of this.events) if (event.at === 0 && event.order < ENTER) emit(event.signal);
      if (changed && old.timeline[0].time !== 0) {
        const last = old.timeline[old.timeline.length - 1];
        if (last.signalEnd) emit(last.signalEnd);
      }
      if (old.signalEnd) emit(old.signalEnd);
      this.day++;
      this.seconds = 0;
      this.selectDay();
      const profile = this.pick(this.day);
      if (profile.signalStart) emit(profile.signalStart);
      const state = this.sync();
      if ((changed || state.time === 0) && state.signalStart) emit(state.signalStart);
      for (const e of this.events) if (e.at === 0 && e.order === INTERVAL) emit(e.signal);
    }
    this.sync();
  }
}
