import type { DayBlock } from "./daySync.js"

export const TRACE_LIMIT = 48
export const MAX_THREADS = 32

export function isSignalTrap(b: DayBlock) {
  return (b.type === "logic_trap" || b.type === "kill_player" || b.type === "trap_kill") &&
    (b.target === "inactive" || b.trapSignal === true)
}

// The editor, HUD and room all use the same three states. Older listeners
// without a timeout wait indefinitely. Conditions and traps default to check.
export function waitLimit(b: DayBlock): number | undefined {
  if (b.type !== "wait_signal" && b.type !== "condition" && !isSignalTrap(b)) return 0
  if (b.conditionMode === "check") return 0
  if (b.type !== "wait_signal" && !b.conditionMode && b.timeout == null) return 0
  return b.timeout
}

export function waitsForInput(b: DayBlock) {
  return waitLimit(b) !== 0
}

function exits(b: DayBlock, includeDormant = false) {
  // Keep the negative wire on the canvas, but don't run validation, register
  // inputs or discover parallel joins through a deadline that cannot expire.
  if (!includeDormant && waitLimit(b) == null) return [b.next]
  if (b.type === "fork" || b.type === "condition" || b.type === "wait_signal" ||
      isSignalTrap(b) && b.target !== "inactive") return [b.next, b.alternate]
  if (b.type === "loop_game") return b.loopMode === "count" || b.loopMode === "until" ? [b.next, b.alternate] : [b.alternate]
  return [b.next]
}

const legacyTypes = new Set(["camera_profile", "time_wait", "start_signal", "emit_signal", "kill_player", "trap_kill",
  "checkpoint", "set_checkpoint", "loop_game", "end_game"])

// Only maps saved before the visual editor had an implicit list order.
// Normalize them once, before either the canvas or the interpreter reads the links.
export function flowGraph(source: DayBlock[], { includeDormant = false } = {}) {
  const legacy = source.every(b => legacyTypes.has(b.type) && b.id == null && b.x == null && b.y == null &&
    b.next === undefined && b.alternate === undefined && !b.playStart)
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
  // The primary start remains the first block of existing maps. Additional
  // starts are roots only at Play, never when a loop returns to the primary.
  const starts = blocks.flatMap((b,i) => i === 0 || b.playStart === true ? [i] : [])
  const pending = starts.slice()
  while (pending.length) {
    const i = pending.pop()!
    if (reachable.has(i)) continue
    reachable.add(i)
    const b = blocks[i]!
    for (const id of exits(b, includeDormant)) {
      const target = id == null ? undefined : ids.get(id)
      if (target != null) pending.push(target)
    }
  }
  return { blocks, ids, reachable, starts }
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
