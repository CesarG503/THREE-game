import { DaySchedule, type ScheduleProfile, type StateSignal } from "../shared/daySchedule.js"
import type { DayControl, DayPlan, DaySignal, DayState } from "../shared/daySync.js"

const validName = (s: unknown) => s == null || typeof s === "string" && s.length <= 256
const validIntervals = (items?: StateSignal[]) => items == null || Array.isArray(items) && items.every(
  item => Number.isFinite(item?.time) && item.time >= 0 && typeof item.signal === "string" && validName(item.signal)
)

function validPlan(p?: DayPlan): p is DayPlan {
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
  return ids.has(p.activeId) && p.blocks.every(b => typeof b?.type === "string" &&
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
  private index = 0
  private timer = 0
  private total = 0
  private interval?: ReturnType<typeof setInterval>

  constructor(private broadcast: (msg: DayState | DaySignal) => void) {}

  dispose() {
    clearInterval(this.interval)
    this.interval = undefined
  }

  private emit = (signal: string, action?: DaySignal["action"]) => {
    this.broadcast({ type: "daySignal", run: this.run, sequence: ++this.sequence, signal, action })
  }

  private state(full: boolean): DayState {
    return {
      type: "dayState", revision: this.revision, run: this.run, sequence: this.sequence,
      status: this.status, serverTime: this.at, seed: this.clock.seed, day: this.clock.day, hour: this.clock.hour,
      profileId: this.clock.pick(this.clock.day).id, currentIndex: this.index, timer: this.timer,
      totalTime: this.total, ...(full ? { plan: this.plan } : {})
    }
  }

  // Called before attaching a newcomer, so even events due this tick go only to existing peers.
  snapshot(now = Date.now()) {
    if (!this.plan) return
    this.tick(now)
    return this.state(true)
  }

  private publish(full = false) {
    this.lastUpdate = this.at
    this.broadcast(this.state(full))
  }

  control(msg: DayControl, editor: boolean, now = Date.now()) {
    if (!editor && msg.action !== "open") return
    this.tick(now)
    if (msg.revision !== this.revision || msg.action === "open" && this.plan) return
    const { plan, action } = msg
    if (action === "open" || action === "edit" || action === "play" && plan) {
      if (!validPlan(plan) || (action === "edit" && plan.linked)) return
      if (action === "play" && this.status !== "stopped" && this.plan.linked === plan.linked) return
      this.dispose()
      this.plan = plan
      for (const b of plan.blocks) b.intervalSignals?.sort((a, b) => a.time - b.time)
      this.clock = new DaySchedule(plan.profiles, action === "edit" ? "single" : plan.mode, plan.activeId, plan.startHour)
      this.status = action === "edit" ? "stopped" : "playing"
      this.run++
      this.at = now
      this.index = this.timer = this.total = 0
      this.revision++
      this.publish(true)
      if (action !== "edit") {
        this.clock.start(this.emit)
        this.interval = setInterval(() => this.tick(), 40).unref()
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
      this.interval = setInterval(() => this.tick(), 40).unref()
    } else if (action === "pause" && this.status === "playing") {
      this.status = "paused"
      this.dispose()
    } else if (action === "stop") {
      this.stop()
      return
    } else if (action === "step" && this.plan.linked && (msg.dir === 1 || msg.dir === -1)) {
      this.index = Math.max(0, Math.min(this.plan.blocks.length, this.index + msg.dir))
      this.timer = 0
    } else return
    this.revision++
    this.publish(action === "visual")
  }

  private stop() {
    this.dispose()
    this.status = "stopped"
    this.index = this.timer = this.total = 0
    this.clock.seek(0, this.plan.linked ? this.plan.startHour : 12)
    this.revision++
    this.publish()
  }

  private advance(seconds: number) {
    this.clock.advance(seconds, this.plan.speed, this.emit)
    this.total += seconds
  }

  tick(now = Date.now()) {
    if (this.status !== "playing" || now <= this.at) return
    let dt = (now - this.at) / 1000
    this.at = now
    const blocks = this.plan.blocks
    const previous = this.index
    if (!this.plan.linked || !blocks.length) {
      this.advance(dt)
    } else {
      // Consume time across wait boundaries. Bound instantaneous loops even for an invalid sequence.
      let loopStart = previous === 0 ? dt : undefined
      let budget = 1024
      let looped = false
      while (dt > 0 && budget-- > 0) {
        const block = blocks[this.index]
        if (!block) return this.stop()
        if (block.type === "time_wait") {
          const duration = block.duration!
          if (this.timer === 0 && block.signalStart) this.emit(block.signalStart)
          const until = Math.min(duration, this.timer + dt)
          dt -= until - this.timer
          const from = this.timer
          for (const item of block.intervalSignals ?? []) {
            if (item.time > until) break
            if (item.time <= from) continue
            this.advance(item.time - this.timer)
            this.timer = item.time
            this.emit(item.signal)
          }
          this.advance(until - this.timer)
          this.timer = until
          if (until < duration) break
          if (block.signalEnd) this.emit(block.signalEnd)
        } else if (block.type === "start_signal" || block.type === "emit_signal") {
          this.emit(block.signalName || "signal")
        } else if (block.type === "kill_player" || block.type === "trap_kill") {
          this.emit(block.message || "Eliminado por lógica de mapa", "kill_player")
        } else if (block.type === "checkpoint" || block.type === "set_checkpoint") {
          this.emit("", "checkpoint")
        } else if (block.type === "end_game") {
          this.emit("", "end_game")
          return this.stop()
        }
        this.timer = 0
        if (block.type === "loop_game") {
          if (loopStart === dt) return this.stop()
          looped = true
          loopStart = dt
          this.index = 0
        } else this.index++
        if (this.index >= blocks.length) return this.stop()
      }
      if (budget < 0) return this.stop()
      if (looped) return this.publish()
    }
    if (previous !== this.index || now - this.lastUpdate >= 5000) this.publish()
  }
}
