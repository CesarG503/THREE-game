import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { FEEDBACK_CHOICES, GENRES, MIN_PEOPLE, PLAY_MODES, SEARCH_SORTS, isOneOf } from "../shared/platformContract.js"
import type { DiscoverSection, GameCard, FeedbackChoice } from "../shared/platformContract.js"
import { blockedIds } from "./blocks.js"
import { catalogSnapshot, catalogGameById, normalizeSearch } from "./catalogSnapshot.js"
import type { CatalogGame } from "./catalogSnapshot.js"
import { rankForYou, spreadCreators, trendingScore } from "./ranking.js"
import { presenceHub } from "./PresenceHub.js"

const DAY = 86400000
const genresOf = (games: CatalogGame[]) => GENRES.map((genre) => ({ genre, count: games.filter((g) => g.identity.genre === genre).length })).filter((x) => x.count)

class CatalogService {
  playersIn: (slug: string, id: string) => number = () => 0
  private card(game: CatalogGame, favorites: Set<string>): GameCard {
    return { id: game.id, slug: game.slug, name: game.name, description: game.description, coverUrl: game.coverUrl, creator: game.creator,
      genre: game.identity.genre, playMode: game.identity.playMode, tags: game.identity.tags, publishedAt: game.publishedAt,
      updatedAt: game.updatedAt, playing: Math.max(0, this.playersIn(game.slug, game.id)), favorite: favorites.has(game.id) }
  }
  private async personal(viewerId: string | null) {
    if (!viewerId) return { blocked: new Set<string>(), favorites: new Set<string>(), hidden: new Set<string>(), likedGenres: [] as string[], personalization: false }
    const [blocked, favorites, hidden, settings] = await Promise.all([
      blockedIds(viewerId), prisma.mapFavorite.findMany({ where: { userId: viewerId }, select: { mapId: true } }),
      prisma.mapHidden.findMany({ where: { userId: viewerId }, select: { mapId: true } }),
      prisma.userPlatformSettings.findUnique({ where: { userId: viewerId }, select: { likedGenres: true, personalization: true } }),
    ])
    return { blocked, favorites: new Set(favorites.map((x) => x.mapId)), hidden: new Set(hidden.map((x) => x.mapId)), likedGenres: settings?.likedGenres ?? [], personalization: settings?.personalization ?? false }
  }
  private async accessible(viewerId: string | null, identifier: string) {
    const [game, blocked] = await Promise.all([catalogGameById(identifier), viewerId ? blockedIds(viewerId) : Promise.resolve(new Set<string>())])
    if (!game || game.ownerId && blocked.has(game.ownerId) || !game.isPublished && (!viewerId || game.ownerId !== viewerId)) throw new AuthError(404, "Juego no encontrado")
    return game
  }
  private async friends(viewerId: string | null, games: CatalogGame[]) {
    if (!viewerId) return new Map<string, Array<{ id: string; username: string; displayName: string }>>()
    const friends = await prisma.friendship.findMany({ where: { userId: viewerId }, select: { friendId: true, friend: { select: { id: true, username: true, displayName: true } } } })
    const blocked = await blockedIds(viewerId)
    const visible = await Promise.all(friends.filter((f) => !blocked.has(f.friendId)).map(async (f) => ({ f, presence: await presenceHub.visiblePresence(viewerId, f.friendId) })))
    const bySlug = new Map(games.map((g) => [g.slug, g.id]))
    const result = new Map<string, Array<{ id: string; username: string; displayName: string }>>()
    for (const { f, presence } of visible) {
      const id = presence.game && bySlug.get(presence.game.slug)
      if (!id || presence.status !== "playing") continue
      const list = result.get(id) ?? []
      list.push({ ...f.friend, displayName: f.friend.displayName ?? f.friend.username })
      result.set(id, list)
    }
    return result
  }
  async home(viewerId: string | null) {
    const [snapshot, personal] = await Promise.all([catalogSnapshot(), this.personal(viewerId)])
    const allowed = snapshot.filter((g) => !g.ownerId || !personal.blocked.has(g.ownerId))
    const visible = allowed.filter((g) => !personal.hidden.has(g.id))
    const sections: DiscoverSection[] = []
    const add = (id: DiscoverSection["id"], games: CatalogGame[], reasons?: Record<string, string>) => {
      if (games.length) sections.push({ id, games: games.map((g) => this.card(g, personal.favorites)), ...(reasons ? { reasons } : {}) })
    }
    if (viewerId) {
      const recent = await prisma.matchPlayer.findMany({ where: { userId: viewerId, joinedAt: { gte: new Date(Date.now() - 60 * DAY) }, match: { mapId: { not: null } } }, select: { match: { select: { mapId: true } } }, orderBy: { joinedAt: "desc" } })
      const byId = new Map(visible.map((g) => [g.id, g])), ids = [...new Set(recent.map((x) => x.match.mapId))]
      add("continue", ids.flatMap((id) => id && byId.has(id) ? [byId.get(id)!] : []).slice(0, 5))
      const friends = await this.friends(viewerId, visible)
      add("friends", visible.filter((g) => friends.has(g.id)).slice(0, 10))
      add("favorites", visible.filter((g) => personal.favorites.has(g.id)).slice(0, 10))
    }
    const trending = [...visible].filter((g) => trendingScore(g) > 0).sort((a, b) => trendingScore(b) - trendingScore(a) || a.id.localeCompare(b.id))
    const newest = [...visible].filter((g) => Date.parse(g.publishedAt) >= Date.now() - 30 * DAY).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
    if (allowed.length <= 12) add("all", [...visible].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)))
    else {
      const used = new Set<string>()
      const take = (games: CatalogGame[], limit: number) => { const selected = spreadCreators(games.filter((g) => !used.has(g.id)), limit); selected.forEach((g) => used.add(g.id)); return selected }
      if (personal.personalization && (personal.likedGenres.length || personal.favorites.size)) {
        const ranked = rankForYou(visible, { likedGenres: personal.likedGenres, favorites: allowed.filter((g) => personal.favorites.has(g.id)) })
        const selected = take(ranked.map((x) => x.game), 10)
        add("forYou", selected, Object.fromEntries(ranked.filter((x) => selected.includes(x.game)).map((x) => [x.game.id, x.reason])))
      }
      if (trending.filter((g) => !used.has(g.id)).length >= 4) add("trending", take(trending, 10))
      if (newest.filter((g) => !used.has(g.id)).length >= 4) add("new", take(newest, 10))
      add("more", take(visible, 20))
    }
    const heroPool = visible.some((g) => g.coverUrl) ? visible.filter((g) => g.coverUrl) : visible
    const heroIds = new Set(heroPool.map((g) => g.id)), seen = new Set<string>()
    const heroOrder = [...trending, ...newest, ...heroPool].filter((g) => { if (!heroIds.has(g.id) || seen.has(g.id)) return false; seen.add(g.id); return true })
    const trendingIds = new Set(trending.map((g) => g.id)), newIds = new Set(newest.map((g) => g.id))
    const hero = spreadCreators(heroOrder, 4).map((g) => ({ game: this.card(g, personal.favorites), reason: trendingIds.has(g.id) ? "trending" as const : newIds.has(g.id) ? "new" as const : "catalog" as const, text: trendingIds.has(g.id) ? "Jugado esta semana" : newIds.has(g.id) ? "Recién publicado" : "Del catálogo" }))
    return { hero, sections, total: allowed.length, genres: genresOf(allowed) }
  }
  async search(viewerId: string | null, input: { q?: string | null; genre?: string | null; mode?: string | null; sort?: string | null; cursor?: string | null; limit?: number }) {
    if (input.genre && !isOneOf(GENRES, input.genre) || input.mode && !isOneOf(PLAY_MODES, input.mode) || input.sort && !isOneOf(SEARCH_SORTS, input.sort)) throw new AuthError(400, "Filtro de búsqueda inválido")
    const [snapshot, personal] = await Promise.all([catalogSnapshot(), this.personal(viewerId)])
    const allowed = snapshot.filter((g) => !g.ownerId || !personal.blocked.has(g.ownerId))
    const words = normalizeSearch(input.q ?? "").trim().split(/\s+/).filter(Boolean)
    const scored = allowed.filter((g) => (words.length > 0 || !personal.hidden.has(g.id)) && (!input.genre || g.identity.genre === input.genre) && (!input.mode || g.identity.playMode === input.mode)).map((game) => {
      let score = 0
      for (const word of words) {
        const n = (game.searchName.includes(word) ? 8 : 0) + (game.searchTags.includes(word) ? 4 : 0) + (game.searchCreator.includes(word) ? 2 : 0) + (game.searchDescription.includes(word) ? 1 : 0)
        if (!n) return null
        score += n
      }
      return { game, score }
    }).filter((x): x is { game: CatalogGame; score: number } => x !== null)
    scored.sort((a, b) => (input.sort === "new" ? b.game.publishedAt.localeCompare(a.game.publishedAt) : input.sort === "popular" ? b.game.recentPlayers - a.game.recentPlayers : input.sort === "name" ? a.game.searchName.localeCompare(b.game.searchName) : b.score - a.score || b.game.recentPlayers - a.game.recentPlayers || b.game.publishedAt.localeCompare(a.game.publishedAt)) || a.game.id.localeCompare(b.game.id))
    let start = 0
    if (input.cursor) {
      let id: string
      try { id = Buffer.from(input.cursor, "base64url").toString("utf8") } catch { throw new AuthError(400, "Cursor inválido") }
      const index = scored.findIndex((x) => x.game.id === id)
      if (index < 0) throw new AuthError(400, "Cursor inválido")
      start = index + 1
    }
    const limit = Math.min(40, Math.max(1, Number.isFinite(input.limit) ? Math.floor(input.limit!) : 20))
    const page = scored.slice(start, start + limit)
    return { games: page.map(({ game }) => this.card(game, personal.favorites)), total: scored.length, nextCursor: start + limit < scored.length ? Buffer.from(page[page.length - 1]!.game.id).toString("base64url") : null, genres: genresOf(allowed) }
  }
  private async played(viewerId: string, mapId: string) {
    const rows = await prisma.matchPlayer.findMany({ where: { userId: viewerId, match: { mapId } }, select: { joinedAt: true, leftAt: true } })
    return rows.some((r) => (r.leftAt?.getTime() ?? Date.now()) - r.joinedAt.getTime() >= 30000)
  }
  async detail(viewerId: string | null, id: string) {
    const [game, personal] = await Promise.all([this.accessible(viewerId, id), this.personal(viewerId)])
    const [feedback, canGiveFeedback, friends] = await Promise.all([
      viewerId ? prisma.mapFeedback.findUnique({ where: { userId_mapId: { userId: viewerId, mapId: game.id } }, select: { choice: true } }) : null,
      viewerId ? this.played(viewerId, game.id) : false, this.friends(viewerId, [game]),
    ])
    return { ...this.card(game, personal.favorites), identity: game.identity, version: game.version, favorites: game.favorites,
      likedShare: game.opinions < MIN_PEOPLE ? null : game.liked / game.opinions, opinions: game.opinions < MIN_PEOPLE ? null : game.opinions,
      hidden: personal.hidden.has(game.id), isOwner: !!viewerId && game.ownerId === viewerId,
      myFeedback: feedback && isOneOf(FEEDBACK_CHOICES, feedback.choice) ? feedback.choice : null, canGiveFeedback, friendsPlaying: friends.get(game.id) ?? [] }
  }
  async setFavorite(viewerId: string, id: string, value: boolean) {
    const game = await this.accessible(viewerId, id)
    if (value) await prisma.mapFavorite.upsert({ where: { userId_mapId: { userId: viewerId, mapId: game.id } }, create: { userId: viewerId, mapId: game.id }, update: {} })
    else await prisma.mapFavorite.deleteMany({ where: { userId: viewerId, mapId: game.id } })
    return { ok: true }
  }
  async setHidden(viewerId: string, id: string, value: boolean) {
    const game = await this.accessible(viewerId, id)
    if (value) await prisma.mapHidden.upsert({ where: { userId_mapId: { userId: viewerId, mapId: game.id } }, create: { userId: viewerId, mapId: game.id }, update: {} })
    else await prisma.mapHidden.deleteMany({ where: { userId: viewerId, mapId: game.id } })
    return { ok: true }
  }
  async setFeedback(viewerId: string, id: string, choice: FeedbackChoice | null) {
    const game = await this.accessible(viewerId, id)
    if (choice !== null && !isOneOf(FEEDBACK_CHOICES, choice)) throw new AuthError(400, "Opinión inválida")
    if (choice !== null) {
      if (!await this.played(viewerId, game.id)) throw new AuthError(403, "Jugá al menos 30 segundos antes de opinar")
      await prisma.mapFeedback.upsert({ where: { userId_mapId: { userId: viewerId, mapId: game.id } }, create: { userId: viewerId, mapId: game.id, mapVersion: game.version, choice }, update: { mapVersion: game.version, choice } })
    } else await prisma.mapFeedback.deleteMany({ where: { userId: viewerId, mapId: game.id } })
    return { ok: true }
  }
  async forgetPersonalization(viewerId: string) {
    await prisma.$transaction([prisma.mapHidden.deleteMany({ where: { userId: viewerId } }), prisma.userPlatformSettings.upsert({ where: { userId: viewerId }, create: { userId: viewerId, personalization: false, likedGenres: [] }, update: { personalization: false, likedGenres: [] } })])
    return { ok: true }
  }
}
export const catalog = new CatalogService()
