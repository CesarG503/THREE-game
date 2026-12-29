import { prisma } from "../db/prisma.js"

const TTL_MS = 10_000
const MAX_ENTRIES = 5_000
const cache = new Map<string, { until: number; ids: Promise<Set<string>> }>()

/**
 * Everyone this person must not meet: who they blocked and who blocked them. Blocks work in both
 * directions on every surface, and the blocked person can never tell (they just "do not exist").
 */
export function blockedIds(userId: string): Promise<Set<string>> {
  const now = Date.now()
  const hit = cache.get(userId)
  if (hit && hit.until > now) return hit.ids
  if (cache.size >= MAX_ENTRIES) cache.clear()
  const ids = prisma.userBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  }).then((rows) => new Set(rows.map((row) => (row.blockerId === userId ? row.blockedId : row.blockerId))))
  cache.set(userId, { until: now + TTL_MS, ids })
  ids.catch(() => cache.delete(userId))
  return ids
}

/** Call it after committing any block change, with both people. */
export function forgetBlocks(...userIds: string[]): void {
  for (const id of userIds) cache.delete(id)
}

export async function areBlocked(a: string, b: string): Promise<boolean> {
  return (await blockedIds(a)).has(b)
}
