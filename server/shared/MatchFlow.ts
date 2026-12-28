import { FlowData, dataValue, validAreas, validDataBlock, type Reading } from "./flowData.js"
import { compareCount, countPlayers, validPredicate, validTeams } from "./playerConditions.js"
import { PlacementState, validPlacements } from "./randomPlacement.js"
import { commonJoins, flowGraph, MAX_THREADS, TRACE_LIMIT, isSignalTrap, waitLimit } from "./flowGraph.js"
import type { DayBlock, DayPlan, DaySignal, FlowPatch, FlowVisit, FlowView, Point } from "./daySync.js"
import { MotionClock, validMotion } from "./motionClock.js"

export interface Participant { id: string; role?: string | null; team?: string; position: Point; alive?: boolean }
export type Output = Omit<DaySignal, "type" | "run" | "sequence" | "serverTime">
// One shared object per execution of a fork, including repeated loop iterations.
interface Group {
  joins: Set<number>
  closedAt?: number
}
interface Thread {
  thread: number
  held?: number
  index: number
  at: number
  actor?: string
  groups: Group[]
  loops: Map<number, number>
  entered: boolean
  nextInterval: number
  consumed: number
  roundStart: number
  checked: Map<number, number>
  safe?: Set<string>
  measured?: number
  armed?: boolean
}

const kinds = new Set(["camera_profile", "query", "start_signal", "emit_signal", "time_wait", "wait_signal", "condition", "fork", "join",
  "loop_game", "kill_player", "trap_kill", "logic_trap", "checkpoint", "set_checkpoint", "property", "end_game", "end_thread"])
const name = (s: unknown) => s == null || typeof s === "string" && s.length <= 256
const point = (p: Point) => p && [p.x, p.y, p.z].every(n => Number.isFinite(n) && Math.abs(n) <= 1e6)

export function validFlow(p: DayPlan) {
  if (!validTeams(p.teams) || !validAreas(p.paintAreas)) return false
  if (p.placements != null && !validPlacements(p.placements)) return false
  if (p.logicDeath != null && (typeof p.logicDeath.enabled !== "boolean" ||
    !p.logicDeath.roles || typeof p.logicDeath.roles !== "object" || Array.isArray(p.logicDeath.roles) ||
    !Object.entries(p.logicDeath.roles).every(([role, enabled]) => name(role) && typeof enabled === "boolean"))) return false
  if (p.blocks.length > 512 || ![p.inputs, p.once].every(list => list == null || Array.isArray(list) && list.every(name)) ||
    p.motions != null && (!Array.isArray(p.motions) || p.motions.length > 2048 || !p.motions.every(validMotion))) return false
  if (!p.blocks.every(b => b && typeof b.type === "string" && name(b.id))) return false
  const { ids, reachable, starts } = flowGraph(p.blocks)
  if (starts.length > MAX_THREADS || p.blocks.some(b => b.playStart != null && typeof b.playStart !== "boolean")) return false
  return ids.size === p.blocks.length && p.blocks.every((b, i) => !reachable.has(i) || kinds.has(b.type) && validDataBlock(b) &&
    [b.id, b.next, b.alternate, b.listen, b.flag, b.role, b.result, b.pointId].every(name) &&
    (b.type !== "camera_profile" || b.profileId == null || typeof b.profileId === "string" && b.profileId.length <= 64) &&
    (b.trapSignal == null || typeof b.trapSignal === "boolean") &&
    (b.history == null || typeof b.history === "boolean") &&
    (b.conditionMode == null || ["check","wait"].includes(b.conditionMode)) &&
    (b.joinMode == null || ["all","any","count"].includes(b.joinMode)) &&
    (b.remaining == null || ["cancel","continue"].includes(b.remaining)) &&
    (b.joinMode !== "count" || Number.isInteger(b.count) && b.count! >= 1 && b.count! <= 32) &&
    ((b.type !== "condition" && b.type !== "loop_game") || validPredicate(b)) &&
    [b.count, b.timeout, b.delay].every(n => n == null || Number.isFinite(n) && n >= 0) &&
    (!b.point || point(b.point)) && (!b.target || ["all","role","random","actor","missing","inactive","marked"].includes(b.target)))
}

// Each lane parks on a deadline or a signal. Only the authority evaluates the
// graph. A client needs the current cursors and the accumulated durable state.
export class MatchFlow {
  private threads: Thread[] = []
  private joinTargets = new Map<number, Set<number>>()
  private threadId = 0
  private serial = 0
  private ids: Map<string, number>
  private trace: FlowVisit[] = []
  private pendingVisits = 0
  private cameraProfileId?: string | null
  private cameraChanged = false
  private heard = new Map<string, { count: number; at: number; actor?: string; serial: number }>()
  private actions = new Map<string, Map<string, number>>()
  private flags = new Map<string, Set<string>>()
  private checkpoints = new Map<string, Point | null>()
  private eliminated = new Map<string, number>()
  private motions: MotionClock[]
  private subscriptions = new Map<string, Set<number>>()
  private dirtyRoutes = new Set<number>()
  private dirtySignals = new Set<string>()
  private readings = new Map<string,Reading>()
  private dirtyReadings = new Set<string>()
  private nextRead = new Map<string,number>()
  private dirtyPlayers = false
  private inputs: Set<string>
  private once: Set<string>
  private teams: DayPlan["teams"]
  private roster?: Participant[]
  private logicDeath: DayPlan["logicDeath"]
  private placements: PlacementState
  private blocks: DayBlock[]
  private busy = false
  private started = false
  private error?: string
  changed = true
  time = 0

  constructor(plan: DayPlan, private players: () => Participant[], private send: (event: Output) => void,
    private data = new FlowData(plan.paintAreas)) {
    const graph = flowGraph(plan.blocks)
    this.blocks = graph.blocks
    this.ids = graph.ids
    for (const i of graph.reachable) {
      const b = this.blocks[i]!
      if (b.intervalSignals) b.intervalSignals = [...b.intervalSignals].sort((a, b) => a.time - b.time)
    }
    this.placements = new PlacementState(plan.placements ?? [])
    this.inputs = new Set(plan.inputs)
    this.once = new Set(plan.once)
    this.teams = plan.teams
    this.logicDeath = plan.logicDeath
    this.motions = (plan.motions ?? []).map(m => new MotionClock(m))
    this.motions.forEach(({ plan: m }, i) => {
      for (const id of [...m.start, ...m.toggle, ...m.steps.flatMap(step => step.wait)]) {
        if (!this.subscriptions.has(id)) this.subscriptions.set(id, new Set())
        this.subscriptions.get(id)!.add(i)
      }
    })
    for (const index of graph.starts) this.threads.push({ thread: ++this.threadId, index, at: 0,
      groups: [], loops: new Map(), entered: false, nextInterval: 0, consumed: 0, roundStart: 0, checked: new Map() })
    // Arm observers against the starting roster before a sibling can eliminate
    // players at time zero. Routing still happens in the normal execution pass.
    for (const t of this.threads) {
      const b = this.blocks[t.index]!
      if (b.type === "condition" && b.condition === "players") this.matches(b, t)
    }
  }

  get finished() { return !!this.blocks.length && !this.threads.length }
  get current() { return this.threads.find(t => this.blocks[t.index]?.showTimer) ?? this.threads[0] }

  get lastIndex() { return this.trace[this.trace.length - 1]?.index ?? 0 }

  private visit(t: Thread, to = -1, alternate = false) {
    this.trace.push({ thread: t.thread, index: t.index, at: this.time, alternate, to })
    if (this.trace.length > TRACE_LIMIT) this.trace.shift()
    this.pendingVisits++
  }

  private cursors() {
    return this.threads.map(t => {
      const b = this.blocks[t.index]!
      const state = b.type === "join" ? this.joinState(t, b) : undefined
      return { thread: t.thread, held: t.held, index: t.index, at: t.at, iteration: t.loops.get(t.index) ?? 0,
        ...(t.measured == null ? {} : { measured:t.measured, armed:t.armed }),
        join: state && { arrived: state.arrived.length, required: state.required } }
    })
  }

  private playerState(): Pick<FlowView,"flags"|"checkpoints"|"eliminated"> {
    return {
      flags: Array.from(this.flags, ([id, f]) => [id, [...f]]),
      checkpoints: [...this.checkpoints], eliminated: [...this.eliminated]
    }
  }

  patch(): FlowPatch {
    return {
      ...(this.cameraChanged ? {cameraProfileId:this.cameraProfileId} : {}),
      ...(this.dirtyReadings.size ? {readings:[...this.readings].filter(([id])=>this.dirtyReadings.has(id))} : {}),
      picks: this.placements.patch(),
      ...(this.pendingVisits ? { trace: this.trace.slice(-this.pendingVisits) } : {}),
      threads: this.cursors(), error: this.error,
      routes: Array.from(this.dirtyRoutes, i => [i, { ...this.motions[i]!.state }]),
      heard: Array.from(this.dirtySignals, id => {
        const s = this.heard.get(id)!
        return [id, s.count, s.at]
      }),
      ...(this.dirtyPlayers ? this.playerState() : {})
    }
  }

  published() {
    this.cameraChanged = false
    this.pendingVisits = 0
    this.changed = this.dirtyPlayers = false
    this.placements.published()
    this.dirtyReadings.clear()
    this.dirtyRoutes.clear()
    this.dirtySignals.clear()
  }

  view(): FlowView {
    return {
      ...(this.cameraProfileId !== undefined ? {cameraProfileId:this.cameraProfileId} : {}),
      ...(this.readings.size ? {readings:[...this.readings]} : {}),
      picks: this.placements.snapshot(), trace: this.trace.slice(), threads: this.cursors(), ...this.playerState(),
      heard: Array.from(this.heard, ([k, v]) => [k, v.count, v.at]),
      motions: this.motions.map(m => ({ ...m.state })), error: this.error
    }
  }

  controlThread(id: number, action: "hold" | "release" | "cancelThread") {
    const t = this.threads.find(lane => lane.thread === id)
    if (!t) return false
    if (action === "cancelThread") this.threads.splice(this.threads.indexOf(t), 1)
    else if (action === "hold" && t.held === undefined) t.held = this.time
    else if (action === "release" && t.held !== undefined) {
      t.at += this.time - t.held
      t.held = undefined
      t.consumed = this.serial
    } else return false
    this.changed = true
    return true
  }

  input(id: string, actor: string) {
    if (!this.inputs.has(id) || this.once.has(id) && this.heard.has(id)) return false
    this.signal(id, actor)
    return true
  }

  savePoint(id: string, pos: Point) {
    if (!point(pos)) return
    this.checkpoints.set(id, { x: pos.x, y: pos.y, z: pos.z })
    this.changed = this.dirtyPlayers = true
  }

  respawn(id: string) {
    if (this.eliminated.delete(id)) this.changed = this.dirtyPlayers = true
  }

  // Lap, arrival and winner describe a single crossing. Deliver all its
  // signals before a matching lane can end or restart the race.
  raceSignals(signals: string[], actor: string, role: string) {
    this.busy = true
    try {
      for (const id of signals) this.signal(id, actor, role)
    } finally { this.busy = false }
    this.settle()
  }

  signal(id: string, actor?: string, raceRole?: string) {
    if (!id) return
    this.heard.set(id, { count: (this.heard.get(id)?.count ?? 0) + 1, at: this.time, actor, serial: ++this.serial })
    if (actor) {
      if (!this.actions.has(actor)) this.actions.set(actor, new Map())
      this.actions.get(actor)!.set(id, this.serial)
      for (const t of this.threads) {
        if (t.safe && t.held == null && this.blocks[t.index]?.listen === id) t.safe.add(actor)
      }
    }
    this.placements.pulse(id, this.players)
    this.dirtySignals.add(id)
    for (const i of this.subscriptions.get(id) ?? []) {
      if (this.motions[i]!.pulse(id, this.time)) this.dirtyRoutes.add(i)
    }
    this.changed = true
    this.send({ signal: id, actor, ...(raceRole ? {raceRole} : {}) })
    if (!this.busy && this.started) this.settle()
  }

  private read(b:DayBlock) {
    if (!b.query || !b.id) return
    const reading=this.data.read(b.query)
    if (!reading) return
    this.nextRead.set(b.id,this.time+0.2)
    if (JSON.stringify(this.readings.get(b.id)) !== JSON.stringify(reading)) {
      this.readings.set(b.id,reading)
      this.dirtyReadings.add(b.id)
      this.changed=true
    }
    return reading
  }

  private matches(b: DayBlock, t: Thread) {
    if (b.condition === "query") {
      const id=b.queryId ?? ""
      const source=this.blocks[this.ids.get(id) ?? -1]
      if (!source?.query || !this.readings.has(id) || !b.field) return false
      const limit=waitLimit(b)
      const live=b.type==="loop_game" || limit!==0
      if (live && (source.query.source==="race" || this.time >= (this.nextRead.get(id) ?? 0) ||
          (limit && this.time-t.at+1e-9>=limit))) this.read(source)
      const value=dataValue(source.query.source,this.readings.get(id),b.field,b.role)
      t.measured=value
      return value!=null && compareCount(value,b.compare ?? ">=",b.count ?? 1)
    }
    if (b.condition === "players") {
      // Share one room snapshot across all the watchers in this step. A trap
      // can still change the eliminated set before the next lane evaluates.
      const {value,alive} = countPlayers(b, this.roster ??= this.players(), this.eliminated, this.teams)
      const armed = t.armed === true || alive >= (b.minContenders ?? 0)
      if (t.measured !== value || t.armed !== armed) this.changed = true
      t.measured = value
      t.armed = armed
      return armed && compareCount(value, b.compare ?? ">=", b.count ?? 1)
    }
    if (b.condition === "flag") return this.players().some(p =>
      (!t.actor || t.actor === p.id) && this.flags.get(p.id)?.has(b.flag ?? ""))
    return this.heard.has(b.listen ?? "")
  }

  private targets(b: DayBlock, actor?: string, safe?: Set<string>) {
    const candidates = this.players().filter(p => {
      if (b.type === "logic_trap" || b.type === "kill_player" || b.type === "trap_kill") {
        if (p.alive === false || this.eliminated.has(p.id)) return false
        const policy = this.logicDeath
        if (policy) {
          const enabled = p.role && Object.prototype.hasOwnProperty.call(policy.roles, p.role) ? policy.roles[p.role] : policy.enabled
          if (!enabled) return false
        }
      }
      switch (b.target) {
        case "role": return !!b.role && p.role === b.role
        case "actor": return p.id === actor
        case "missing": return !!b.flag && !this.flags.get(p.id)?.has(b.flag)
        case "marked": return !!b.flag && this.flags.get(p.id)?.has(b.flag)
        case "inactive": return !!b.listen && !(safe ? safe.has(p.id) : this.actions.get(p.id)?.has(b.listen))
        default: return true
      }
    })
    if (b.target !== "random") return candidates
    const count = Math.min(candidates.length, Math.floor(b.count ?? 1))
    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(Math.random() * (candidates.length - i))
      const first = candidates[i]!
      candidates[i] = candidates[j]!
      candidates[j] = first
    }
    return candidates.slice(0, count)
  }

  private action(b: DayBlock, actor?: string, players = this.targets(b, actor)) {
    this.dirtyPlayers = true
    if (b.type === "property") {
      if (!b.flag) return
      for (const { id } of players) {
        if (!this.flags.has(id)) this.flags.set(id, new Set())
        if (b.remove) this.flags.get(id)!.delete(b.flag)
        else this.flags.get(id)!.add(b.flag)
      }
    } else if (b.type === "checkpoint" || b.type === "set_checkpoint") {
      const points: [string, Point | null][] = []
      for (const p of players) {
        const pos = b.checkpointMode === "return" ? this.checkpoints.get(p.id) :
          b.checkpointMode === "clear" ? null : b.checkpointMode === "fixed" || b.checkpointMode === "object" ? b.point : p.position
        if (pos === undefined || pos !== null && !point(pos)) continue
        if (b.checkpointMode !== "return") this.checkpoints.set(p.id, pos)
        points.push([p.id, pos])
      }
      if (points.length) this.send({ action: b.checkpointMode === "return" ? "return" : "checkpoint", points, signal: "" })
    } else if (players.length) {
      const targets = players.map(p => p.id)
      for (const id of targets) this.eliminated.set(id, this.time)
      this.send({ action: "kill_player", targets, elapsed: this.time, signal: b.message || "Eliminado por trampa lógica" })
      if (this.inputs.has("player_death")) for (const id of targets) this.signal("player_death", id)
    }
    if (b.result) this.signal(b.result, actor)
  }

  private route(t: Thread, alternate = false) {
    const b = this.blocks[t.index]!
    const dest = alternate ? b.alternate : b.next
    const next = dest == null ? -1 : this.ids.get(dest) ?? -1
    this.visit(t, next, alternate)
    if (b.type === "condition" || b.type === "wait_signal" || isSignalTrap(b)) t.checked.set(t.index, this.serial)
    t.measured = t.armed = undefined
    t.safe = undefined
    t.index = next
    t.consumed = this.serial
    t.at = this.time
    t.entered = false
    t.nextInterval = 0
    if (!this.blocks[next]) this.threads.splice(this.threads.indexOf(t), 1)
    this.changed = true
    return true
  }

  private joinState(t: Thread, b: DayBlock) {
    // Use the outermost fork converging here. A lone surviving branch can
    // also finish a fork whose other path ended without reaching a join.
    const last = t.groups[t.groups.length - 1]
    const group = t.groups.find(g => g.closedAt != null ? g.closedAt === t.index : g.joins.has(t.index)) ??
      (last && last.closedAt == null && !last.joins.size ? last : undefined)
    const members = group ? this.threads.filter(p => p.groups.includes(group)) : [t]
    const arrived = members.filter(p => p.index === t.index && p.held === undefined)
    const required = b.joinMode === "any" ? 1 : b.joinMode === "count" ? b.count! : members.length
    return { group, members, arrived, required }
  }

  private join(t: Thread, b: DayBlock) {
    const { group, members, arrived, required } = this.joinState(t, b)
    if (group?.closedAt === t.index) {
      // A lane kept running after the threshold. Its work ends at this barrier.
      this.threads.splice(this.threads.indexOf(t), 1)
      this.changed = true
      return true
    }
    if (arrived.length < required) {
      if (arrived.length === members.length)
        return this.fail("Unir necesita " + required + " hilos y solo han llegado " + arrived.length + ". Revisa la cantidad o las conexiones.")
      return false
    }
    if (group) {
      group.closedAt = t.index
      t.groups = t.groups.slice(0, t.groups.indexOf(group))
      for (const p of members) {
        if (p === t) continue
        if (arrived.includes(p)) {
          t.actor ??= p.actor
          for (const [block, serial] of p.checked) t.checked.set(block, Math.max(serial, t.checked.get(block) ?? 0))
        } else if (b.remaining === "continue") {
          // Detached work cannot hold up a later join in an enclosing parallel.
          p.groups = p.groups.slice(p.groups.indexOf(group))
          continue
        }
        this.threads.splice(this.threads.indexOf(p), 1)
      }
    }
    if (b.result) this.signal(b.result, t.actor)
    return this.route(t)
  }

  private listen(t: Thread, b: DayBlock, elapsed: number) {
    const limit = waitLimit(b)
    const expired = limit != null && elapsed + 1e-9 >= limit
    const trap = isSignalTrap(b)
    // A check or an explicit history lookup may see earlier pulses in this
    // iteration, but cannot spend the same pulse again on a return visit.
    const since = limit === 0 || b.history
      ? Math.max(t.roundStart, t.checked.get(t.index) ?? 0)
      : t.consumed

    if (trap && b.target === "inactive") {
      if (!b.listen) return expired && this.route(t)
      // Preserve players already safe across a hold, and ignore pulses while held.
      if (!t.safe) {
        t.safe = new Set()
        for (const [id, actions] of this.actions) {
          if ((actions.get(b.listen) ?? 0) > since) t.safe.add(id)
        }
      }
      const victims = this.targets(b, t.actor, t.safe)
      if (victims.length && !expired) return false
      this.action(b, t.actor, victims)
      return this.route(t)
    }

    if (b.type === "condition" && (b.condition === "players" || b.condition === "flag" || b.condition === "query")) {
      if (this.matches(b, t)) return this.route(t)
    } else {
      const pulse = this.heard.get(b.listen ?? "")
      if (pulse && pulse.serial > since) {
        if (b.type !== "condition" || limit !== 0) t.actor = pulse.actor
        if (trap) this.action(b, t.actor)
        return this.route(t)
      }
    }
    if (!expired) return false
    if (limit !== 0) t.actor = undefined
    return this.route(t, true)
  }

  private run(t: Thread) {
    const b = this.blocks[t.index]!
    const elapsed = this.time - t.at
    switch (b.type) {
      case "time_wait": {
        if (!t.entered) {
          t.entered = true
          if (b.signalStart) this.signal(b.signalStart, t.actor)
        }
        const items = b.intervalSignals ?? []
        while (t.nextInterval < items.length && items[t.nextInterval]!.time <= elapsed + 1e-9) {
          const item = items[t.nextInterval++]!
          if (item.time <= (b.duration ?? 0)) this.signal(item.signal, t.actor)
        }
        if (elapsed + 1e-9 < (b.duration ?? 0)) return false
        if (b.signalEnd) this.signal(b.signalEnd, t.actor)
        break
      }
      case "condition":
      case "wait_signal": return this.listen(t, b, elapsed)
      case "logic_trap": case "kill_player": case "trap_kill":
        if (isSignalTrap(b)) return this.listen(t, b, elapsed)
        this.action(b, t.actor)
        break
      case "fork": {
        // Detaching one output to make it a Play root leaves a pass-through.
        // Do not accumulate empty fork groups each time a loop comes back.
        const hasFirst = b.next != null && this.ids.has(b.next)
        const hasSecond = b.alternate != null && this.ids.has(b.alternate)
        if (!hasFirst || !hasSecond) return this.route(t, hasSecond)
        if (this.threads.length >= MAX_THREADS || t.groups.length >= MAX_THREADS) return this.fail("Máximo de 32 hilos simultáneos")
        let joins = this.joinTargets.get(t.index)
        if (!joins) {
          joins = commonJoins(this.blocks, this.ids, t.index)
          this.joinTargets.set(t.index, joins)
        }
        t.groups.push({ joins })
        const sibling = { ...t, thread: ++this.threadId, groups: t.groups.slice(), loops: new Map(t.loops), checked: new Map(t.checked) }
        this.threads.push(sibling)
        this.route(sibling, true)
        break
      }
      case "join": return this.join(t, b)
      case "loop_game": {
        const n = t.loops.get(t.index) ?? 0
        if (b.loopMode === "count" && n >= (b.count ?? 1) || b.loopMode === "until" && this.matches(b, t)) {
          t.loops.delete(t.index)
          break
        }
        if (elapsed + 1e-9 < this.loopDelay(b)) return false
        t.loops.set(t.index, n + 1)
        t.roundStart = this.serial
        return this.route(t, true)
      }
      case "camera_profile":
        // A camera is durable state. A snapshot needs only the last choice,
        // even after a long absence or several changes in the same tick.
        this.cameraProfileId = b.profileId || null
        this.cameraChanged = true
        break
      case "end_thread":
        this.visit(t)
        this.threads.splice(this.threads.indexOf(t), 1)
        this.changed = true
        return true
      case "end_game":
        this.visit(t)
        this.threads.length = 0
        this.changed = true
        this.send({ action: "end_game", signal: "" })
        return true
      case "query":
        if (!this.read(b)) return this.fail("Consulta sin origen. Revisa la pista o el área de pintura.")
        break
      case "emit_signal": case "start_signal":
        if (b.paint && !this.data.clear(b.paint)) return this.fail("El área de pintura no está disponible.")
        this.signal(b.signalName || "signal", t.actor)
        break
      default: this.action(b, t.actor)
    }
    return this.route(t)
  }

  private loopDelay(b: DayBlock) {
    return Math.max(b.loopMode === "count" ? 0 : 0.05, b.delay ?? 0)
  }

  private fail(message: string) {
    this.threads = []
    this.error = message
    this.changed = true
    return true
  }

  private settle() {
    this.roster = undefined
    this.started = this.busy = true
    try {
      let budget = 512
      let changed: boolean
      do {
        changed = false
        const serial = this.serial
        for (const t of [...this.threads]) {
          if (t.held !== undefined || !this.threads.includes(t)) continue
          if (this.run(t)) {
            changed = true
            if (--budget <= 0 && this.threads.length) return this.fail("Bucle sin espera. Añade un tiempo o un listener.")
          }
        }
        if (serial !== this.serial) changed = true
      } while (changed)
    } finally { this.busy = false }
  }

  advance(seconds: number, clock: (dt: number) => void, boundary: () => number) {
    const end = this.time + seconds
    this.settle()
    let budget = 4096
    while (!this.finished && end - this.time > 1e-9) {
      if (--budget <= 0) { this.fail("Demasiados cambios en un solo paso"); break }
      let next = Math.min(end, this.time + Math.max(1e-8, boundary()))
      for (const t of this.threads) {
        if (t.held !== undefined) continue
        const b = this.blocks[t.index]!
        if (b.type === "time_wait") next = Math.min(next, t.at + Math.min(b.duration!, b.intervalSignals?.[t.nextInterval]?.time ?? Infinity))
        const limit = waitLimit(b)
        if (limit) next = Math.min(next, t.at + limit)
        if (b.type === "loop_game") next = Math.min(next, t.at + this.loopDelay(b))
      }
      const dt = next - this.time
      this.time = next
      this.busy = true
      try { clock(dt) } finally { this.busy = false }
      this.settle()
    }
  }
}
