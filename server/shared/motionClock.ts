// Only the timing of each route goes over the wire. Position, rotation and
// scale are sampled from the map's waypoints at the room's absolute time.
export interface MotionPlan {
  object: string
  index: number
  active: boolean
  loop: boolean
  start: string[]
  toggle: string[]
  steps: { hold: number; travel: number; wait: string[] }[]
}
export interface MotionState {
  active: boolean
  at: number
  offset: number
  gate: number
  limit: number | null
}

export function validMotion(m: MotionPlan) {
  const names = (v: string[]) => Array.isArray(v) && v.every(s => typeof s === "string" && s.length <= 256)
  return typeof m?.object === "string" && Number.isInteger(m.index) && names(m.start) && names(m.toggle) &&
    Array.isArray(m.steps) && m.steps.every(s => Number.isFinite(s?.hold) && s.hold >= 0 &&
      Number.isFinite(s.travel) && s.travel >= 0 && names(s.wait))
}

export class MotionClock {
  private ends: number[] = []
  private gates: number[] = []
  private duration = 0
  state: MotionState

  constructor(readonly plan: MotionPlan) {
    plan.steps.forEach((step, i) => {
      if (step.wait.length) this.gates.push(i)
      this.duration += step.hold + step.travel
      this.ends.push(this.duration)
    })
    this.state = this.initial(0)
    this.state.active = plan.active
  }

  private initial(at: number): MotionState {
    const gate = this.gates[0] ?? -1
    return { at, active: true, offset: 0, gate, limit: gate < 0 ? null : this.gateTime(gate) }
  }

  private gateTime(i: number) {
    return (this.ends[i - 1] ?? 0) + this.plan.steps[i]!.hold
  }

  private progress(t: number) {
    const s = this.state
    return Math.min(s.offset + (s.active ? Math.max(0, t - s.at) : 0), s.limit ?? Infinity)
  }

  pulse(id: string, time: number) {
    const start = this.plan.start.includes(id)
    const toggle = this.plan.toggle.includes(id)
    if (start) this.state = this.initial(time)
    else if (toggle) {
      this.state.offset = this.progress(time)
      this.state.at = time
      this.state.active = !this.state.active
    }
    const s = this.state
    if (!s.active || s.limit == null || this.progress(time) < s.limit || !this.plan.steps[s.gate]!.wait.includes(id)) return start || toggle
    const next = this.gates.find(i => i > s.gate)
    const origin = s.limit - this.gateTime(s.gate)
    s.at = time
    s.offset = s.limit
    s.gate = next ?? (this.plan.loop ? this.gates[0]! : -1)
    s.limit = s.gate < 0 ? null : origin + (next == null ? this.duration : 0) + this.gateTime(s.gate)
    return true
  }

  sample(time: number) {
    let t = this.progress(time)
    if (this.state.limit !== null && t >= this.state.limit) return { index: this.state.gate, alpha: 0 }
    if (this.plan.loop && this.duration) t %= this.duration
    let lo = 0, hi = this.ends.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this.ends[mid]! > t) hi = mid
      else lo = mid + 1
    }
    const travel = this.plan.steps[lo]?.travel ?? 0
    return { index: lo, alpha: travel ? Math.max(0, Math.min(1, 1 - (this.ends[lo]! - t) / travel)) : 0 }
  }
}
