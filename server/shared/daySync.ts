import type { DayCycleMode, ScheduleProfile, StateSignal } from "./daySchedule.js"

export interface Point { x: number; y: number; z: number }
export interface DayBlock {
  id?: string
  label?: string
  x?: number
  y?: number
  next?: string | null
  alternate?: string | null
  type: string
  playStart?: boolean
  autoCircuit?: string
  profileId?: string
  listen?: string
  // A missing timeout in wait mode is unlimited. Zero always checks immediately.
  timeout?: number
  trapSignal?: boolean
  savedTimeout?: number
  history?: boolean
  conditionMode?: "check" | "wait"
  joinMode?: "all" | "any" | "count"
  remaining?: "cancel" | "continue"
  condition?: "heard" | "flag" | "players" | "query"
  query?: import("./flowData.js").Query
  queryId?:string
  field?:string
  paint?:import("./areaPaint.js").PaintOrder
  metric?: import("./playerConditions.js").Metric
  compare?: import("./playerConditions.js").Comparison
  groupBy?: "team" | "role"
  team?: string
  minContenders?: number
  loopMode?: "forever" | "count" | "until"
  count?: number
  delay?: number
  target?: "all" | "role" | "random" | "actor" | "missing" | "inactive" | "marked"
  role?: string
  flag?: string
  remove?: boolean
  checkpointMode?: "current" | "fixed" | "object" | "clear" | "return"
  point?: Point
  pointId?: string
  result?: string
  duration?: number
  signalName?: string
  signalStart?: string
  signalEnd?: string
  intervalSignals?: StateSignal[]
  showTimer?: boolean
  timerLabel?: string
  timerStyle?: string
  timerPosition?: string
  message?: string
}

export const dayVisualKeys = [
  "celestial", "cameraLayers", "enableSolarVisual", "solarPathEnabled", "solarPathSunriseTime", "solarPathSunsetTime",
  "solarPathMaxElevation", "solarPathNightDepth", "solarPathAzimuthStart", "solarPathAzimuthEnd",
  "solarVisualTimeline", "solarVisualSunriseSize", "solarVisualNoonSize", "solarVisualSunsetSize",
  "solarVisualMoonSize", "solarVisualSunGlowIntensity", "solarVisualSunGlowSize", "solarVisualMoonGlowIntensity",
  "solarVisualMoonGlowSize", "solarVisualSunriseColor", "solarVisualNoonColor", "solarVisualSunsetColor", "solarVisualMoonColor"
] as const

export interface DayPlan {
  linked: boolean
  cycleEnabled?: boolean
  paintAreas?: import("./areaPaint.js").PaintZone[]
  races?: import("./circuitRace.js").RacePlan[]
  inputs?: string[]
  once?: string[]
  teams?: { players: Record<string,string>; roles: Record<string,string> }
  logicDeath?: { enabled: boolean; roles: Record<string, boolean> }
  placements?: import("./randomPlacement.js").Placement[]
  motions?: import("./motionClock.js").MotionPlan[]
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
  action: "open" | "play" | "pause" | "stop" | "edit" | "visual" | "hold" | "release" | "cancelThread"
  revision: number
  plan?: DayPlan
  actor?: { position: Point; role?: string }
  thread?: number
}

// Plans travel on initial sync and edits. Routine clock corrections stay small.
export interface DayState {
  type: "dayState"
  revision: number
  run: number
  sequence: number
  status: "playing" | "paused" | "stopped" | "finished"
  flow?: FlowView
  patch?: FlowPatch
  raceSessions?: [string,string][]
  raceResume?: import("./circuitRace.js").RaceResume[]
  syncId?: number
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

export interface FlowVisit {
  thread: number
  index: number
  at: number
  alternate: boolean
  to: number
}

export interface FlowView {
  cameraProfileId?: string | null
  readings?:[string,import("./flowData.js").Reading][]
  picks?: import("./randomPlacement.js").Picks
  trace?: FlowVisit[]
  threads: { thread: number; held?: number; index: number; at: number; iteration: number; measured?: number; armed?: boolean; join?: { arrived: number; required: number } }[]
  flags: [string, string[]][]
  checkpoints: [string, Point | null][]
  eliminated: [string, number][]
  heard: [string, number, number][]
  motions?: import("./motionClock.js").MotionState[]
  error?: string
}

export interface FlowPatch extends Partial<Omit<FlowView, "motions">> {
  routes: [number, import("./motionClock.js").MotionState][]
}

export interface MatchPulse {
  type: "matchPulse"
  run: number
  serial: number
  signal: string
}
export interface MatchSync {
  type: "matchSync"
  id: number
  hidden?: boolean
}
export interface DaySignal {
  type: "daySignal"
  run: number
  sequence: number
  signal: string
  action?: "end_game" | "kill_player" | "checkpoint" | "return"
  serverTime?: number
  elapsed?: number
  targets?: string[]
  points?: [string, Point | null][]
  actor?: string
  raceRole?: string
}
