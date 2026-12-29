import { teamAssignments } from "../../../server/shared/playerConditions"
import { placementPlan, RANDOM_AREA } from "../placement/RandomArea"
import { flowGraph, isSignalTrap } from "../../../server/shared/flowGraph"
import type { DayBlock, DayPlan } from "../../../server/shared/daySync"
import type { MotionPlan } from "../../../server/shared/motionClock"
import type { RacePlan } from "../../../server/shared/circuitRace"
import { checkpointSignals, circuits, requiredForLap } from "../checkpoints/CheckpointCircuit"
import { environmentSignals } from "./dayCycle"

export interface MatchSignal { id: string; name: string; group: string; input: boolean; start?: boolean; once?: boolean }

export function matchSignals(game: any, blocks: DayBlock[] = []) {
  const list = new Map<string, MatchSignal>()
  const add = (id: string | undefined, name: string, group: string, input = false, once = false) => {
    if (id && !list.has(id)) list.set(id, { id, name, group, input, once })
  }
  const scene = game.sceneManager?.scene
  const custom = new Set<string>()
  scene?.traverse((obj: any) => {
    const d = obj.userData, p = d.logicProperties ?? {}
    const label = p.name || d.customName || p.signalName || obj.name || d.uuid?.slice(0, 8)
    if (d.mapObjectType === RANDOM_AREA && p.placementSignal) custom.add(p.placementSignal)
    // What a vehicle tells the map starts at a player, like a button: undeclared, a match run by the server would drop it.
    for (const signal of Object.values(p.vehicle?.events ?? {})) if (typeof signal === "string") add(signal, signal, "Vehículos", true)
    if (d.mapObjectType === "interaction_button") add(d.uuid, label, "Botones", true, p.oneShot)
    if (d.mapObjectType === "gravity_sphere") add(d.uuid, label, "Gravedad", true, p.oneShot)
    if (d.mapObjectType === "interactive_collision") {
      add(d.uuid, label + " · Entrada", "Colisiones", true)
      add(d.uuid + ":exit", label + " · Salida", "Colisiones", true)
    }
    if (d.mapObjectType === "checkpoint_collision") {
      add(p.pointSignal, p.pointSignal, "Circuitos", true)
      add(p.lapSignal, p.lapSignal, "Circuitos", true)
    }
  })
  if (scene) for (const s of checkpointSignals(scene, game.playerConfigManager?.profiles)) {
    list.set(s.id, { ...s, name: s.start ? "Iniciar · " + s.name : s.name, group: "Circuitos", input:true })
  }
  for (const [id, name] of [["player_death", "Muerte"], ["death_report","Reporte"], ["death_switch_loadout","Cambio de equipo"], ["player_respawn","Reaparición"]]) {
    add(id, name, "Jugador", true)
  }
  for (const [id, name] of environmentSignals(game.environmentConfig)) add(id, name, "Entorno")
  for (const b of blocks) {
    if (b.type === "emit_signal" || b.type === "start_signal") add(b.signalName, b.label || "Emitir", "Señales globales")
    add(b.result, b.label || "Resultado", "Señales globales")
    add(b.signalStart, "Inicio del tiempo", "Señales globales")
    for (const item of b.intervalSignals ?? []) add(item.signal, item.time + " s", "Señales globales")
    add(b.signalEnd, "Fin del tiempo", "Señales globales")
  }
  for (const id of custom) add(id, id, "Personalizadas", true)
  for (const b of blocks) add(b.listen, b.listen, "Personalizadas", true)
  return [...list.values()]
}

function names(ids: any[], single?: string) {
  return (ids?.length ? ids.flatMap(v => typeof v === "string" ? [v] : [v?.id, v?.name]) : [single])
    .filter(v => typeof v === "string" && v.length)
}

export function paintTargets(game:any) {
  const zones:(import("../../../server/shared/areaPaint").PaintZone & {name:string})[]=[]
  for (const obj of game.editableMapObjects ?? game.sceneManager?.scene?.children ?? []) {
    const {mapObjectType,uuid,logicProperties:p,originalScale:size,customName}=obj.userData
    if (mapObjectType!=="paint_area" || !uuid || p?.enabled===false || !size) continue
    zones.push({id:uuid,name:customName || p?.name || "Área de pintura "+(zones.length+1),
      x:obj.position.x,z:obj.position.z,w:size.x,d:size.z,yaw:obj.rotation.y})
  }
  return zones
}

export function matchPlan(game: any, blocks: DayBlock[]): Pick<DayPlan, "paintAreas" | "races" | "teams" | "inputs" | "once" | "motions" | "placements" | "blocks" | "logicDeath"> {
  const graph = flowGraph(blocks)
  const active = graph.blocks.filter((_, i) => graph.reachable.has(i))
  const signals = matchSignals(game, active)
  const areaIds=new Set(active.map(b=>b.paint?.area ?? (b.query?.source==="paint" ? b.query.id : undefined)))
  const areas=paintTargets(game).filter(a=>areaIds.has(a.id)).map(({name,...zone})=>zone)
  const motions: MotionPlan[] = []
  const scene = game.sceneManager?.scene
  const races: RacePlan[] = []
  const scheduled = active.some(b => (b.type === "emit_signal" || b.type === "start_signal") && b.signalName?.startsWith("raceStart:"))
  if (scene) for (const [id,group] of circuits(scene)) {
    const route = group.filter(requiredForLap)
    if (!route.length) continue
    const props = route[0]!.userData.logicProperties
    const aliases = route.filter(p => !!p.userData.logicProperties.pointSignal)
    races.push({ id, onLap:props.lapSignal || undefined,
      onGate:aliases.length ? Object.fromEntries(aliases.map(p => [p.userData.uuid,p.userData.logicProperties.pointSignal])) : undefined,
      gates:route.map(p => p.userData.uuid), goal:props.lapsToWin, ordered:props.ordered,
      loop:!!props.startFinish, wait:scheduled })
  }
  const points = new Map<string, {x: number; y: number; z: number}>()
  for (const obj of scene?.children ?? []) {
    const { uuid, logicProperties: p } = obj.userData
    if (!uuid) continue
    const { x, y, z } = obj.position
    points.set(uuid, { x, y: y + 0.5, z })
    if (!p) continue
    const toggle = names([p.targetUuid, p.triggerButtonUuid])
    if (toggle.length && !p.sequences?.length && p.active !== undefined) {
      motions.push({ object: uuid, index: -1, active: !!p.active, loop: false, start: [], toggle, steps: [] })
    }
    p.sequences?.forEach((seq: any, index: number) => {
      const path = seq.waypoints
      if (!path?.length) return
      let anchor = obj.position
      const steps = path.map((wp: any, i: number) => {
        if (wp.x != null) anchor = wp
        const next = path[(i + 1) % path.length]
        const distance = next.x == null || next.teleport || !seq.loop && i === path.length - 1 ? 0 :
          Math.hypot(next.x - anchor.x, next.y - anchor.y, next.z - anchor.z)
        return { hold: Math.max(0, Number(wp.delay) || 0), travel: distance < 0.05 ? 0 : distance / Math.max(0.01, seq.speed || 2),
          wait: wp.type === "wait_signal" ? names(wp.signalIds, wp.signalId) : [] }
      })
      motions.push({ object: uuid, index, active: !!seq.active, loop: !!seq.loop, steps,
        start: seq.triggerType === "signal" ? names(seq.triggerSignals, seq.triggerSignal) : [], toggle: index === 0 ? toggle : [] })
    })
  }
  const wanted = new Set(active.filter(b => b.type !== "logic_trap" || isSignalTrap(b)).map(b => b.listen))
  const placements = placementPlan(scene)
  for (const item of placements) wanted.add(item.signal)
  const baseMode = game.deathManager?.getBaseActiveMode?.()
  const logicDeath = baseMode && {
    enabled: !!baseMode.enabledCauses.logic,
    roles: Object.fromEntries(Object.keys(baseMode.roleModeAssignments ?? {}).map(role =>
      [role, !!game.deathManager.getActiveMode(role).enabledCauses.logic]))
  }
  for (const m of motions) for (const id of [...m.toggle,...m.start,...m.steps.flatMap(s => s.wait)]) wanted.add(id)
  return {
    paintAreas: areas.length ? areas : undefined,
    races: races.length ? races : undefined,
    teams: active.some(b => b.condition === "players") ? teamAssignments(game.playerConfigManager?.assignments) : undefined,
    logicDeath, placements: placements.length ? placements : undefined,
    inputs: signals.filter(s => s.input && (s.once || wanted.has(s.id)) && !["kill_player","trap_kill","checkpoint","set_checkpoint"].includes(s.id)).map(s => s.id),
    once: signals.filter(s => s.once).map(s => s.id), motions,
    blocks: graph.blocks.map((b, i) => graph.reachable.has(i) && b.checkpointMode === "object" && b.pointId ? { ...b, point: points.get(b.pointId) } : b)
  }
}
