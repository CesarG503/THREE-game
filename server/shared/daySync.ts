import type { DayCycleMode, ScheduleProfile, StateSignal } from "./daySchedule.js"

export interface DayBlock {
  type: string
  duration?: number
  signalName?: string
  signalStart?: string
  signalEnd?: string
  intervalSignals?: StateSignal[]
  showTimer?: boolean
  timerStyle?: string
  timerPosition?: string
  message?: string
}

export const dayVisualKeys = [
  "cameraLayers", "enableSolarVisual", "solarPathEnabled", "solarPathSunriseTime", "solarPathSunsetTime",
  "solarPathMaxElevation", "solarPathNightDepth", "solarPathAzimuthStart", "solarPathAzimuthEnd",
  "solarVisualTimeline", "solarVisualSunriseSize", "solarVisualNoonSize", "solarVisualSunsetSize",
  "solarVisualMoonSize", "solarVisualSunGlowIntensity", "solarVisualSunGlowSize", "solarVisualMoonGlowIntensity",
  "solarVisualMoonGlowSize", "solarVisualSunriseColor", "solarVisualNoonColor", "solarVisualSunsetColor", "solarVisualMoonColor"
] as const

export interface DayPlan {
  linked: boolean
  startHour: number
  speed: number
  mode: DayCycleMode
  activeId: string
  profiles: ScheduleProfile[]
  visual: Partial<Record<typeof dayVisualKeys[number], unknown>>
  blocks: DayBlock[]
}

export interface DayControl {
  type: "dayControl"
  action: "open" | "play" | "pause" | "stop" | "step" | "edit" | "visual"
  revision: number
  plan?: DayPlan
  dir?: number
}

// Plans travel on initial sync and edits. Routine clock corrections stay small.
export interface DayState {
  type: "dayState"
  revision: number
  run: number
  sequence: number
  status: "playing" | "paused" | "stopped"
  serverTime: number
  seed: number
  day: number
  hour: number
  profileId: string
  currentIndex: number
  timer: number
  totalTime: number
  plan?: DayPlan
}

export interface DaySignal {
  type: "daySignal"
  run: number
  sequence: number
  signal: string
  action?: "end_game" | "kill_player" | "checkpoint"
}
