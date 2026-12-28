import { Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { readIdentity } from "./GameIdentity.js"

export const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

async function load(only?: string) {
  const mapId = only
  const [maps, favorites, opinions, players] = await Promise.all([
    prisma.gameMap.findMany({ where: mapId ? { id: mapId } : { isPublished: true }, select: {
      id: true, slug: true, name: true, description: true, ownerId: true, isPublished: true, publishedAt: true, createdAt: true, updatedAt: true,
      genre: true, tags: true, languages: true, playMode: true, maxPlayers: true, difficulty: true, durationMinutes: true, contentRating: true,
      owner: { select: { id: true, username: true, displayName: true } }, coverAsset: { select: { id: true, publicUrl: true } },
      versions: { orderBy: { version: "desc" }, take: 1, select: { version: true } },
    } }),
    prisma.mapFavorite.groupBy({ by: ["mapId"], where: { mapId }, _count: { _all: true } }),
    prisma.mapFeedback.groupBy({ by: ["mapId", "choice"], where: { mapId }, _count: { _all: true } }),
    prisma.$queryRaw<Array<{ mapId: string; count: bigint }>>(Prisma.sql`
      SELECT m."mapId", COUNT(DISTINCT (p."userId", date_trunc('day', p."joinedAt"))) AS count
      FROM "MatchPlayer" p JOIN "Match" m ON m.id = p."matchId" JOIN "GameMap" g ON g.id = m."mapId"
      WHERE p."userId" IS NOT NULL AND p."joinedAt" >= NOW() - INTERVAL '7 days'
        AND COALESCE(p."leftAt", NOW()) >= p."joinedAt" + INTERVAL '30 seconds' AND p."userId" IS DISTINCT FROM g."ownerId"
        ${mapId ? Prisma.sql`AND m."mapId" = ${mapId}` : Prisma.empty}
      GROUP BY m."mapId"`),
  ])
  const fav = new Map(favorites.map((x) => [x.mapId, x._count._all]))
  const votes = new Map<string, { total: number; liked: number }>()
  for (const x of opinions) {
    const v = votes.get(x.mapId) ?? { total: 0, liked: 0 }
    v.total += x._count._all
    if (x.choice === "liked") v.liked += x._count._all
    votes.set(x.mapId, v)
  }
  const recent = new Map(players.map((x) => [x.mapId, Number(x.count)]))
  return maps.map((map) => {
    const identity = readIdentity(map)
    const creator = map.owner ? { ...map.owner, displayName: map.owner.displayName ?? map.owner.username } : null
    return { id: map.id, slug: map.slug, isPublished: map.isPublished, name: map.name, description: map.description, ownerId: map.ownerId, creator,
      coverUrl: map.coverAsset ? map.coverAsset.publicUrl || `/api/assets/${encodeURIComponent(map.coverAsset.id)}/file` : null,
      publishedAt: (map.publishedAt ?? map.createdAt).toISOString(), updatedAt: map.updatedAt.toISOString(), identity,
      version: map.versions[0]?.version ?? 0, favorites: fav.get(map.id) ?? 0, opinions: votes.get(map.id)?.total ?? 0,
      liked: votes.get(map.id)?.liked ?? 0, recentPlayers: recent.get(map.id) ?? 0,
      searchName: normalizeSearch(map.name), searchTags: normalizeSearch([...identity.tags, identity.genre ?? ""].join(" ")),
      searchCreator: normalizeSearch(creator?.displayName ?? ""), searchDescription: normalizeSearch(map.description ?? ""),
    }
  })
}
export type CatalogGame = Awaited<ReturnType<typeof load>>[number]
let cached: CatalogGame[] | null = null
let expires = 0
let pending: Promise<CatalogGame[]> | null = null
let generation = 0
export function forgetCatalog() { generation++; expires = 0; cached = null }
export function catalogSnapshot(): Promise<CatalogGame[]> {
  if (cached && Date.now() < expires) return Promise.resolve(cached)
  if (!pending) {
    const current = generation
    const loading = load().then((games) => { if (current === generation) { cached = games; expires = Date.now() + 15_000 }; return games })
    pending = loading.finally(() => { pending = null })
    void pending.catch(() => {})
  }
  // A slightly old list is fine while the new one loads; one from a quiet hour ago is not.
  return cached && Date.now() < expires + 45_000 ? Promise.resolve(cached) : pending.then((games) => cached === games ? games : catalogSnapshot())
}

export async function catalogGameById(identifier: string) {
  const found = await prisma.gameMap.findFirst({ where: { OR: [{ id: identifier }, { slug: identifier }] }, select: { id: true } })
  return found ? (await load(found.id))[0] ?? null : null
}
