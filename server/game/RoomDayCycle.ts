import { FlowData } from "../shared/flowData.js"
import { CircuitRaces, validRaces } from "../shared/circuitRace.js"
import { flowGraph } from "../shared/flowGraph.js"
import { MatchFlow, validFlow, type Participant, type Output } from "../shared/MatchFlow.js"
import { DaySchedule, type ScheduleProfile, type StateSignal } from "../shared/daySchedule.js"
import type { DayControl, DayPlan, DaySignal, DayState, Point } from "../shared/daySync.js"

const validName = (s: unknown) => s == null || typeof s === "string" && s.length <= 256
const validIntervals = (items?: StateSignal[]) => items == null || Array.isArray(items) && items.every(
  item => Number.isFinite(item?.time) && item.time >= 0 && typeof item.signal === "string" && validName(item.signal)
)

export function validPlan(p?: DayPlan): p is DayPlan {
  if (!p || typeof p.linked !== "boolean" || !Number.isFinite(p.startHour) || p.startHour < 0 || p.startHour >= 24 ||
    !Number.isFinite(p.speed) || p.speed < 0 || p.speed > 1 || !p.visual || typeof p.visual !== "object" ||
    !["single", "ordered", "weighted", "random"].includes(p.mode) ||
    !Array.isArray(p.blocks) || !Array.isArray(p.profiles) || !p.profiles.length ||
    JSON.stringify(p).length > 4_000_000) return false
  const ids = new Set<string>()
  for (const profile of p.profiles) {
    if (typeof profile?.id !== "string" || !profile.id || ids.has(profile.id) ||
      !validName(profile.signalStart) || !validName(profile.signalEnd) ||
      (profile.weight != null && (!Number.isFinite(profile.weight) || profile.weight < 0 || profile.weight > 100)) ||
      !Array.isArray(profile.timeline) || !profile.timeline.length || profile.timeline.length > 1440) return false
    ids.add(profile.id)
    let previous = -1
    for (const k of profile.timeline) {
      if (!Number.isFinite(k?.time) || k.time < 0 || k.time >= 24 || k.time <= previous ||
        Math.abs(k.time * 60 - Math.round(k.time * 60)) > 1e-6 ||
        !validName(k.signalStart) || !validName(k.signalEnd) || !validIntervals(k.intervalSignals)) return false
      previous = k.time
    }
  }
  if (!ids.has(p.activeId) || !validRaces(p.races) || !validFlow(p)) return false
  const { reachable } = flowGraph(p.blocks)
  return p.blocks.every((b, i) => !reachable.has(i) ||
    validName(b.signalName) && validName(b.signalStart) && validName(b.signalEnd) && validName(b.message) &&
    validIntervals(b.intervalSignals) && (b.type !== "time_wait" || Number.isFinite(b.duration) && b.duration! >= 0))
}

// One authority per room. The renderer never has to replay elapsed time or past signals.
export class RoomDayCycle {
  private plan!: DayPlan
  private clock!: DaySchedule<ScheduleProfile>
  private run = 0
  private revision = 0
  private sequence = 0
  private status: DayState["status"] = "stopped"
  private at = 0
  private lastUpdate = 0
  private races?: CircuitRaces
  private flow?: MatchFlow
  private total = 0
  private interval?: ReturnType<typeof setInterval>

  constructor(private broadcast: (msg: DayState | DaySignal) => void,
    private players: () => Participant[] = () => [], private automatic = true,
    private paint?:import("../shared/areaPaint.js").PaintAccess) {}

  private schedule() {
    if (!this.automatic) return
    this.interval = setInterval(() => this.tick(), 40)
    this.interval.unref?.()
  }

  dispose() {
    clearInterval(this.interval)
    this.interval = undefined
  }

  private output = (event: Output) => {
    if (!event.action) this.races?.start(event.signal)
    this.broadcast({ type: "daySignal", run: this.run, sequence: ++this.sequence, serverTime: this.at, ...event })
  }

  private emit = (signal: string) => {
    if (this.flow) this.flow.signal(signal)
    else this.output({ signal })
  }

  private state(full: boolean): DayState {
    const main = this.flow?.current
    return {
      type: "dayState", revision: this.revision, run: this.run, sequence: this.sequence,
      status: this.status, serverTime: this.at, seed: this.clock.seed, day: this.clock.day, hour: this.clock.hour,
      profileId: this.clock.pick(this.clock.day).id, currentIndex: main?.index ?? this.flow?.lastIndex ?? 0, timer: main ? (main.held ?? this.total) - main.at : 0,
      raceSessions: full || this.races?.changed ? this.races?.sessions() : undefined,
      flow: full ? this.flow?.view() : undefined,
      patch: !full && this.flow?.changed ? this.flow.patch() : undefined,
      totalTime: this.total, ...(full ? { plan: this.plan } : {})
    }
  }

  // Called before attaching a newcomer, so even events due this tick go only to existing peers.
  snapshot(now = Date.now(), player?: string) {
    if (!this.plan) return
    this.tick(now)
    const state = this.state(true)
    if (player && this.races) state.raceResume = this.races.resume(player)
    return state
  }

  private publish(full = false) {
    this.lastUpdate = this.at
    this.broadcast(this.state(full))
    if (this.races) this.races.changed = false
    this.flow?.published()
  }

  control(msg: DayControl, editor: boolean, now = Date.now()) {
    if (!editor && msg.action !== "open") return
    this.tick(now)
    if (msg.revision !== this.revision || msg.action === "open" && this.plan) return
    const { plan, action } = msg
    if (action === "open" || action === "edit" || action === "play" && plan) {
      if (!validPlan(plan) || (action === "edit" && plan.linked)) return
      if (action === "play" && (this.status === "paused" || this.status === "playing") && this.plan.linked === plan.linked) return
      this.dispose()
      this.plan = plan
      this.races = plan.linked && plan.races?.length ? new CircuitRaces(plan.races, plan.inputs) : undefined
      this.flow = plan.linked ? new MatchFlow(plan, this.players, this.output, new FlowData(plan.paintAreas,this.paint,this.races)) : undefined
      this.clock = new DaySchedule(plan.profiles, action === "edit" ? "single" : plan.mode, plan.activeId, plan.startHour)
      this.status = action === "edit" ? "stopped" : "playing"
      this.run++
      this.at = now
      this.total = 0
      this.revision++
      this.publish(true)
      if (action !== "edit") {
        if (plan.cycleEnabled !== false) this.clock.start(this.emit)
        this.schedule()
      }
      return
    }
    if (!this.plan) return
    if (action === "visual" && validPlan(plan)) {
      // Preserve the original random draw, day counter and event cursor when editing speed or shaders.
      this.plan = { ...this.plan, visual: plan.visual, speed: plan.speed }
    } else if (action === "play" && this.status === "paused") {
      this.at = now
      this.status = "playing"
      this.schedule()
    } else if (action === "pause" && this.status === "playing") {
      this.status = "paused"
      this.dispose()
    } else if (action === "stop") {
      this.stop()
      return
    } else if ((action === "hold" || action === "release" || action === "cancelThread") && msg.thread != null) {
      if (!this.flow?.controlThread(msg.thread, action)) return
      if (this.flow.finished) {
        this.flush()
        return
      }
    } else return
    this.revision++
    this.publish(action === "visual")
  }

  startStage(plan: DayPlan) {
    this.control({type:"dayControl",action:"play",plan,revision:this.revision},true)
  }

  stopStage() {
    if (this.plan && this.status !== "stopped") this.stop()
  }

  private stop() {
    this.dispose()
    this.status = "stopped"
    this.flow = this.races = undefined
    this.total = 0
    this.clock.seek(0, this.plan.linked ? this.plan.startHour : 12)
    this.revision++
    this.publish()
  }

  managesRace(id: string) { return this.races?.has(id) === true }

  crossGate(player: string, id: string, session: string, gate: string, laps: number,
            receipt: (completed: boolean, place?: number) => void, now = Date.now()) {
    if (this.status !== "playing" || !this.races || !this.flow) return
    this.tick(now)
    if (this.status !== "playing") return
    const result = this.races.cross(player, id, session, gate, laps, this.players())
    if (!result) return
    // Deliver the official rank before the victory path can end the match.
    receipt(result.completed, result.finishPlace)
    if (result.signals.length) {
      this.flow.raceSignals(result.signals, player, result.role)
      this.flush()
    }
  }

  pulse(signal: string, playerId: string, run: number, now = Date.now()) {
    if (this.races?.hasResult(signal) || this.run !== run || this.status !== "playing" || !this.flow) return
    this.tick(now)
    if (this.status === "playing" && this.flow.input(signal, playerId)) this.flush()
  }

  savePoint(playerId: string, point: Point, run: number) {
    if (this.run === run && this.status === "playing") this.flow?.savePoint(playerId, point)
  }

  respawn(playerId: string) { this.flow?.respawn(playerId) }

  private flush() {
    if (this.flow?.finished) {
      this.status = "finished"
      this.dispose()
      this.revision++
    }
    if (this.flow?.changed || this.at - this.lastUpdate >= 5000) this.publish()
  }

  tick(now = Date.now()) {
    if (this.status !== "playing" || now <= this.at) return
    const dt = (now - this.at) / 1000
    this.at = now
    const calendar = this.plan.cycleEnabled !== false
    const advance = (seconds: number) => {
      if (calendar) this.clock.advance(seconds, this.plan.speed, this.emit)
    }
    if (this.flow) {
      this.flow.advance(dt, advance, () => calendar ? this.clock.untilBoundary(this.plan.speed) : Infinity)
      this.total = this.flow.time
    } else {
      advance(dt)
      this.total += dt
    }
    this.flush()
  }
}
