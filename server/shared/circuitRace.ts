import type { Participant } from "./MatchFlow.js"

export const startId = (id: string) => "raceStart:" + id
export const lapId = (id: string) => "lap:" + id
export const lapNumberId = (id: string, n: number) => lapId(id) + "/" + n
export const finishId = (id: string) => "finish:" + id
export const winId = (id: string) => "win:" + id
export const teamWinId = (id: string) => "teamWin:" + id
export const teamAllId = (id: string) => "teamAll:" + id
export const forRole = (signal: string, role: string) => signal + "/" + role
export const victoryId = (id: string, mode?: string) =>
  mode === "team" ? teamWinId(id) : mode === "all" ? teamAllId(id) : winId(id)

export interface RacePlan {
  id: string
  goal: number
  gates: string[]
  onGate?: Record<string, string>
  onLap?: string
  ordered: boolean
  loop: boolean
  wait: boolean
}

export function validRaces(list?: RacePlan[]) {
  return list == null || Array.isArray(list) && list.length <= 256 && list.every(r =>
    r && typeof r.id === "string" && !!r.id && r.id.length <= 128 &&
    (r.onLap == null || typeof r.onLap === "string" && r.onLap.length <= 256) &&
    (r.onGate == null || typeof r.onGate === "object" && !Array.isArray(r.onGate) &&
      Object.values(r.onGate).every(value => typeof value === "string" && value.length <= 256)) &&
    Number.isInteger(r.goal) && r.goal >= 0 && r.goal <= 9999 &&
    [r.ordered,r.loop,r.wait].every(b => typeof b === "boolean") &&
    Array.isArray(r.gates) && r.gates.length > 0 && r.gates.length <= 2048 &&
    r.gates.every(g => typeof g === "string" && g && g.length <= 256) &&
    new Set(r.gates).size === r.gates.length) && new Set(list.map(r => r.id)).size === list.length
}

interface Runner {
  role:string
  laps: number
  visited: Set<string>
  place?: number
}

// Contacts come from Rapier on the client. The room owns gate order, lap
// counts, the photo finish and team results. A new start invalidates old packets.
class Race {
  readonly session = crypto.randomUUID()
  private runners = new Map<string, Runner>()
  private places = 0
  private completed = new Set<string>()
  private gates: Set<string>

  constructor(private plan: RacePlan) {
    this.gates = new Set(plan.gates)
  }

  cross(player: string, gate: string, laps: number, players: Participant[]) {
    const { id, goal, ordered, loop, gates } = this.plan
    const actor = players.find(p => p.id === player)
    if (!actor || !this.gates.has(gate)) return
    const runner: Runner = this.runners.get(player) ?? { role:actor.role || "default", laps: 0, visited: new Set() }
    const { visited } = runner
    const returning = loop && visited.size === gates.length && gate === gates[0]
    if (runner.place || !returning && (visited.has(gate) ||
        (ordered || loop && !visited.size) && gates[visited.size] !== gate)) return
    const completed = loop ? returning : visited.size + 1 === gates.length
    if (laps !== runner.laps + Number(completed)) return
    runner.role=actor.role || "default"
    this.runners.set(player, runner)
    const signals: string[] = []
    if (!completed) visited.add(gate)
    else {
      runner.laps++
      visited.clear()
      if (loop && laps !== goal) visited.add(gate)
      signals.push(lapId(id))
      if (laps <= 9999) signals.push(lapNumberId(id, laps))
      if (goal && laps === goal) {
        runner.place = ++this.places
        signals.push(finishId(id))
        const role = actor.role || "default"
        if (runner.place === 1) signals.push(winId(id), teamWinId(id), forRole(teamWinId(id), role))
        // Evaluate only on an actual finish. Disconnects cannot trigger victory.
        if (!this.completed.has(role) && players.every(p =>
          (p.role || "default") !== role || this.runners.get(p.id)?.place)) {
          if (!this.completed.size) signals.push(teamAllId(id))
          this.completed.add(role)
          signals.push(forRole(teamAllId(id), role))
        }
      }
    }
    return { completed, finishPlace: runner.place, role:actor.role || "default", signals }
  }

  read():import("./flowData.js").Reading {
    const roles=new Map<string,{runners:number; finishers:number; laps:number; winner:number; complete:number}>()
    let laps=0
    for (const r of this.runners.values()) {
      const team=roles.get(r.role) ?? {runners:0,finishers:0,laps:0,winner:0,complete:Number(this.completed.has(r.role))}
      team.runners++
      if (r.place) team.finishers++
      if (r.place===1) team.winner=1
      team.laps=Math.max(team.laps,r.laps)
      laps=Math.max(laps,r.laps)
      roles.set(r.role,team)
    }
    return {values:{started:1,goal:this.plan.goal,runners:this.runners.size,finishers:this.places,laps},roles:[...roles]}
  }

  resume(player: string) {
    const row = this.runners.get(player)
    if (row) return { id:this.plan.id, laps:row.laps, visited:[...row.visited], finishPlace:row.place }
  }
}

export type RaceResume = NonNullable<ReturnType<Race["resume"]>>

export class CircuitRaces {
  private starts = new Map<string, RacePlan>()
  private active = new Map<string, Race>()
  changed = false

  private inputs: Set<string>

  constructor(plans: RacePlan[], inputs?: string[]) {
    this.inputs = new Set(inputs)
    for (const plan of plans) {
      this.starts.set(startId(plan.id), plan)
      if (!plan.wait) this.active.set(plan.id, new Race(plan))
    }
  }

  start(signal: string) {
    const plan = this.starts.get(signal)
    if (!plan) return
    this.active.set(plan.id, new Race(plan))
    this.changed = true
  }

  read(id:string):import("./flowData.js").Reading|undefined {
    const plan=this.starts.get(startId(id))
    if (plan) return this.active.get(id)?.read() ??
      {values:{started:0,goal:plan.goal,runners:0,finishers:0,laps:0},roles:[]}
  }

  hasResult(signal: string) {
    const parts = /^(?:lap|win|finish|teamWin|teamAll):(.+?)(?:\/[^/]*)?$/.exec(signal)
    return !!parts && this.has(parts[1]!)
  }

  has(id: string) { return this.starts.has(startId(id)) }

  sessions(): [string,string][] {
    return Array.from(this.active, ([id,race]) => [id, race.session])
  }

  resume(player: string) {
    return [...this.active.values()].flatMap(r => r.resume(player) ?? [])
  }

  cross(player: string, id: string, session: string, gate: string, laps: number, players: Participant[]) {
    const race = this.active.get(id)
    if (!race || race.session !== session) return
    const result = race.cross(player, gate, laps, players)
    if (!result) return
    // Route subscribed aliases in the same tick, even on the very last lap.
    const plan = this.starts.get(startId(id))!
    const extra = [gate, plan.onGate?.[gate], result.completed ? plan.onLap : undefined]
      .filter((s): s is string => !!s && this.inputs.has(s) && !this.hasResult(s))
    if (extra.length) result.signals = [...new Set([...extra, ...result.signals])]
    return result
  }
}
