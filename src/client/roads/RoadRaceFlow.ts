import { startId, victoryId } from "../../../server/shared/circuitRace"
import { flowGraph, MAX_THREADS } from "../../../server/shared/flowGraph"
import type { DayBlock } from "../../../server/shared/daySync"
import type { RoadCheckpointSettings } from "./RoadCheckpoints"
import type { RoadTrackObject } from "./RoadTrackObject"
import { requiredForLap } from "../checkpoints/CheckpointCircuit"

// Only the three owned nodes are managed. Copies made in the flow editor
// lose the owner tag, so removing a track never deletes the user's copies.
export function raceBlocks(source: DayBlock[], id: string, enabled: boolean, mode?: string): DayBlock[] {
  const own = source.filter(b => b.autoCircuit === id)
  if (!enabled) {
    if (!own.length) return source
    const removed = new Set(own.map(b => b.id))
    const keep = source.filter(b => b.autoCircuit !== id).map(b => ({
      ...b, next: b.next && removed.has(b.next) ? null : b.next,
      alternate: b.alternate && removed.has(b.alternate) ? null : b.alternate
    }))
    // Never promote an unrelated, disconnected node when the primary is removed.
    if (source[0]?.autoCircuit === id && keep.length) {
      const next = keep.findIndex(b => b.playStart)
      if (next < 0) keep.unshift({ id: crypto.randomUUID(), type:"end_thread", next:null, alternate:null })
      else keep.unshift({ ...keep.splice(next,1)[0]!, playStart:undefined })
    }
    return keep
  }
  const listen = victoryId(id,mode)
  if (own.length) {
    const condition = own.find(b => b.type === "condition")
    if (!condition || !mode || condition.listen === listen) return source
    return source.map(b => b === condition ? { ...b, listen } : b)
  }
  const graph = flowGraph(source)
  if (graph.starts.length >= MAX_THREADS || source.length > 509) return source
  const y = source.length ? Math.max(...source.map(b => b.y ?? 0)) + 186 : 0
  const x = source.length ? Math.min(...source.map((b,i) => b.x ?? i*246)) : 0
  const common = { y, autoCircuit:id, alternate:null }
  const condition = crypto.randomUUID(), end = crypto.randomUUID()
  return [...graph.blocks,
    { ...common, id:crypto.randomUUID(), type:"emit_signal", x, playStart:!!source.length,
      label:"Inicio de carrera", signalName:startId(id), next:condition },
    { ...common, id:condition, type:"condition", x:x+280, condition:"heard",
      conditionMode:"wait", history:false, listen, next:end },
    { ...common, id:end, type:"end_game", x:x+560, next:null }]
}

export function syncRaceFlow(game:any, roadId:string, cfg?:RoadCheckpointSettings, updateMode=false) {
  if (game.gameMode !== "editor" || game._isApplyingRemoteEdit) return
  const logic = game.constructionMenu?.logicSystem
  const config = logic?.gameConfig
  if (!config) return
  const id = "road:" + roadId
  const enabled = !!(cfg?.enabled && cfg.autoFlow && cfg.lapsToWin &&
    game.sceneManager.scene.children.some(o => o.userData.logicProperties?.circuitId === id && requiredForLap(o)))
  let changed = false
  for (const target of [config, ...config.serverSettings?.matchProfiles ?? []]) {
    // All variants inherit the main automatic lane. Only a specifically
    // targeted lane belongs in the local graph. Race presets own their finish.
    if (target !== config && target.raceRoadId===roadId && cfg) continue
    const source: DayBlock[] = target.sequences ?? []
    const include = enabled && (target===config ? !cfg?.flowProfile || cfg.flowProfile==="*" : cfg?.flowProfile===target.id)
    const next = raceBlocks(source, id, include, updateMode || !source.some(b => b.autoCircuit === id) ? cfg?.victory ?? "first" : undefined)
    if (next === source) {
      if (include && !source.some(b => b.autoCircuit === id)) game.showToast?.("No queda espacio para otro hilo de carrera.", "warning")
      continue
    }
    changed = true
    if (target.flowEdits && next.length && (!source.length || source[0]?.autoCircuit===id && !include))
      next[0]!.playStart=true
    target.sequences = next
  }
  if (changed) {
    logic.configPanel?.syncConfig()
    logic.configPanel?.render()
  }
}

export function roadRaceChanged(road: RoadTrackObject, previous?: RoadCheckpointSettings | null) {
  const cfg = road.roadSettings.checkpoints
  if (!cfg?.autoFlow && !previous?.autoFlow) return
  syncRaceFlow(road.game, road.userData.uuid, cfg ?? undefined, previous?.victory !== cfg?.victory)
}
