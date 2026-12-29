import type { DayBlock, DayPlan } from "./daySync.js"
import type { Participant } from "./MatchFlow.js"

export const metrics = {
  players: "Jugadores en partida",
  alive: "Jugadores vivos",
  dead: "Jugadores muertos",
  teams: "Equipos en partida",
  aliveTeams: "Equipos vivos",
  deadTeams: "Equipos eliminados"
}
export const comparisons = {
  ">=": "≥  Mayor o igual", "<=": "≤  Menor o igual", "==": "=  Igual",
  "!=": "≠  Distinto", ">": ">  Mayor", "<": "<  Menor"
}
export type Metric = keyof typeof metrics
export type Comparison = keyof typeof comparisons
export const countsTeams = (metric?: Metric) => metric === "teams" || metric === "aliveTeams" || metric === "deadTeams"

export function compareCount(n:number, op: Comparison, threshold:number) {
  switch (op) {
    case "==": return n === threshold
    case "!=": return n !== threshold
    case ">": return n > threshold
    case "<": return n < threshold
    case ">=": return n >= threshold
    case "<=": return n <= threshold
  }
}

const validKey = (s:unknown) => typeof s === "string" && s.length > 0 && s.length <= 256
const natural = (n:unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0

export function validTeams(teams:DayPlan["teams"]) {
  return teams == null || typeof teams === "object" && !Array.isArray(teams) &&
    [teams.players,teams.roles].every(map => map != null && typeof map === "object" && !Array.isArray(map) &&
      Object.entries(map).every(([key,value]) => validKey(key) && validKey(value)))
}

export function validPredicate(b:DayBlock) {
  if (b.condition == null || b.condition === "heard" || b.condition === "flag") return true
  if (b.condition === "query") return (b.queryId==null || validKey(b.queryId)) && (b.field==null || validKey(b.field)) &&
    (b.compare==null || Object.prototype.hasOwnProperty.call(comparisons,b.compare))
  return b.condition === "players" &&
    (b.metric == null || typeof b.metric === "string" && Object.prototype.hasOwnProperty.call(metrics,b.metric)) &&
    (b.compare == null || typeof b.compare === "string" && Object.prototype.hasOwnProperty.call(comparisons,b.compare)) &&
    (b.groupBy == null || b.groupBy === "team" || b.groupBy === "role") &&
    (b.team == null || typeof b.team === "string" && b.team.length <= 256) &&
    (b.count == null || natural(b.count)) && (b.minContenders == null || natural(b.minContenders))
}

// An explicit assignment takes precedence. Only a unique role → team mapping
// can identify a team without an assignment. Ignore missing or ambiguous teams.
export function teamAssignments(assignments?: {playerTeams?: Record<string,string>; teamProfiles?: Record<string,string>}) {
  const roles = new Map<string,string>()
  for (const [team,role] of Object.entries(assignments?.teamProfiles ?? {})) {
    if (validKey(team) && validKey(role)) roles.set(role,roles.has(role) ? "" : team)
  }
  const players = Object.entries(assignments?.playerTeams ?? {}).filter(([id,team])=>validKey(id) && validKey(team))
  return {players:Object.fromEntries(players),roles:Object.fromEntries([...roles].filter(([,team])=>team))}
}

function lookup(map:Record<string,string> | undefined, id?:string | null) {
  return map && id && Object.prototype.hasOwnProperty.call(map,id) ? map[id] : undefined
}

export function countPlayers(block:DayBlock, players:Participant[], eliminated:ReadonlyMap<string,number>, teams?:DayPlan["teams"]) {
  const grouped = countsTeams(block.metric)
  const groups = grouped ? new Map<string,boolean>() : undefined
  let total = 0, alive = 0
  for (const p of players) {
    const team = lookup(teams?.players,p.id) ?? p.team ?? lookup(teams?.roles,p.role)
    const living = p.alive !== false && !eliminated.has(p.id)
    if (groups) {
      const id = block.groupBy === "role" ? p.role : team
      if (id) groups.set(id,living || !!groups.get(id))
    } else {
      if (block.role && p.role !== block.role || block.team && team !== block.team) continue
      total++
      if (living) alive++
    }
  }
  if (groups) {
    total = groups.size
    for (const living of groups.values()) if (living) alive++
  }
  const value = block.metric === "alive" || block.metric === "aliveTeams" ? alive :
    block.metric === "dead" || block.metric === "deadTeams" ? total - alive : total
  return {value,alive}
}
