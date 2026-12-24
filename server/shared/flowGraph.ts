import type { DayBlock } from "./daySync.js"

export const TRACE_LIMIT = 48

export function waitsForInput(b: DayBlock) {
  return b.type === "wait_signal" || b.type === "condition" && b.conditionMode === "wait"
}

function exits(b: DayBlock) {
  if (b.type === "fork" || b.type === "condition" && !waitsForInput(b) || waitsForInput(b) && b.timeout)
    return [b.next, b.alternate]
  if (b.type === "loop_game") return b.loopMode === "count" || b.loopMode === "until" ? [b.next, b.alternate] : [b.alternate]
  return [b.next]
}

const legacyTypes = new Set(["time_wait", "start_signal", "emit_signal", "kill_player", "trap_kill",
  "checkpoint", "set_checkpoint", "loop_game", "end_game"])

// Only maps saved before the visual editor had an implicit list order.
// Normalize them once, before either the canvas or the interpreter reads the links.
export function flowGraph(source: DayBlock[]) {
  const legacy = source.every(b => legacyTypes.has(b.type) && b.id == null && b.x == null && b.y == null &&
    b.next === undefined && b.alternate === undefined)
  const blocks = source.map((b, i) => {
    const end = b.type === "end_game" || b.type === "end_thread"
    return {
      ...b, id: b.id ?? String(i),
      next: end ? null : legacy && i + 1 < source.length ? String(i + 1) : b.next ?? null,
      alternate: legacy && b.type === "loop_game" ? "0" : b.alternate ?? null
    }
  })
  const ids = new Map(blocks.map((b, i) => [b.id, i]))
  const reachable = new Set<number>()
  const pending = blocks.length ? [0] : []
  while (pending.length) {
    const i = pending.pop()!
    if (reachable.has(i)) continue
    reachable.add(i)
    const b = blocks[i]!
    for (const id of exits(b)) {
      const target = id == null ? undefined : ids.get(id)
      if (target != null) pending.push(target)
    }
  }
  return { blocks, ids, reachable }
}

// A nested parallel can feed the same join as its parent, or finish at a
// separate inner join. Do not follow a back edge into another iteration.
export function commonJoins(blocks: DayBlock[], ids: Map<string, number>, fork: number) {
  function collect(start?: string | null) {
    const found = new Set<number>()
    const seen = new Set([fork])
    const pending = [start]
    while (pending.length) {
      const id = pending.pop()
      const index = id == null ? undefined : ids.get(id)
      if (index == null || seen.has(index)) continue
      seen.add(index)
      const block = blocks[index]!
      if (block.type === "join") found.add(index)
      pending.push(...exits(block))
    }
    return found
  }
  const a = collect(blocks[fork]!.next)
  const b = collect(blocks[fork]!.alternate)
  return new Set([...a].filter(i => b.has(i)))
}
