import { DaySchedule } from "../../../server/shared/daySchedule";
import type { DayNightProfile, EnvironmentConfig } from "../types/game.types";
import { currentStateIndex, DEFAULT_DAY_NIGHT_PROFILES, interpolateTimelineState, normalizeTimeline, type TimelineKeyframe } from "./timelineDefaults";
import { sampleCameraLayers } from "../fx/DayCameraLayers";

export { chances, cycleRate, intervalOffset } from "../../../server/shared/daySchedule";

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

export class DayCycle {
  private clock: DaySchedule<DayNightProfile>;
  private displayedDay = -1;
  nextMidnight?: TimelineKeyframe;

  constructor(private config: EnvironmentConfig, hour: number, readonly linked: boolean, seed?: number) {
    if (!config.dayNightProfiles?.length) normalizeDayProfiles(config);
    this.clock = new DaySchedule(config.dayNightProfiles, config.dayCycleMode ?? "single", config.activeTimelineProfileId, hour, seed);
    this.sync();
  }

  get day() { return this.clock.day; }
  get seed() { return this.clock.seed; }

  private selectDay() {
    const current = this.clock.pick(this.day);
    const next = this.clock.pick(this.day + 1);
    this.config.activeTimelineProfileId = current.id;
    this.config.dayNightTimeline = current.timeline;
    this.displayedDay = this.day;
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
  }

  private sync() {
    if (this.day !== this.displayedDay) this.selectDay();
    const timeline = this.config.dayNightTimeline;
    this.config.timeOfDay = this.clock.hour;
    const active = timeline[currentStateIndex(timeline, this.config.timeOfDay)];
    this.config.selectedEnvironmentStateId = active.id;
  }

  start(emit: (signal: string) => void) {
    this.clock.start(emit);
  }

  initialView() {
    const profile = this.clock.pick(0);
    const hour = this.clock.first / 3600;
    return {
      enableDayNightCycle: false, isCycleSimulating: false,
      timeOfDay: hour, activeTimelineProfileId: profile.id, dayNightTimeline: profile.timeline,
      selectedEnvironmentStateId: profile.timeline[currentStateIndex(profile.timeline, hour)].id
    };
  }

  seek(day: number, hour: number) {
    this.clock.seek(day, hour);
    this.sync();
  }

  reset() {
    this.seek(0, this.clock.first / 3600);
  }

  advance(dt: number, emit: (signal: string) => void) {
    this.clock.advance(dt, this.config.cycleSpeed, signal => {
      this.sync();
      emit(signal);
    });
    this.sync();
  }
}
