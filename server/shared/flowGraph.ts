import type { DayBlock } from "./daySync.js"

export const TRACE_LIMIT = 48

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
    const follow = (id: string | null) => {
      const target = id == null ? undefined : ids.get(id)
      if (target != null) pending.push(target)
    }
    if (b.type !== "loop_game" || b.loopMode === "count" || b.loopMode === "until") follow(b.next)
    if (b.type === "condition" || b.type === "fork" || b.type === "loop_game" ||
        b.type === "wait_signal" && b.timeout) follow(b.alternate)
  }
  return { blocks, ids, reachable }
}
