import { GENRE_LABELS } from "../shared/platformContract.js"
import type { Genre } from "../shared/platformContract.js"
import type { CatalogGame } from "./catalogSnapshot.js"

export function trendingScore(game: CatalogGame) {
  return game.recentPlayers < 3 ? 0 : Math.sqrt(game.recentPlayers) * ((game.liked + 3) / (game.opinions + 5))
}
export function spreadCreators<T extends { ownerId: string | null }>(list: T[], limit = list.length): T[] {
  const remaining = [...list], result: T[] = []
  while (remaining.length && result.length < limit) {
    const previous = result[result.length - 1]
    let index = previous?.ownerId ? remaining.findIndex((g) => g.ownerId !== previous.ownerId) : 0
    if (index < 0) index = 0
    result.push(remaining.splice(index, 1)[0]!)
  }
  return result
}
export function rankForYou(games: CatalogGame[], signals: { likedGenres: string[]; favorites: CatalogGame[]; day?: string }) {
  const day = signals.day ?? new Date().toISOString().slice(0, 10)
  const hash = (s: string) => { let n = 2166136261; for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return (n >>> 0) / 4294967296 }
  const ranked = games.map((game) => {
    const genre = game.identity.genre
    const chosen = genre && signals.likedGenres.includes(genre) ? 4 : 0
    let similarity = 0, favorite: CatalogGame | undefined
    for (const f of signals.favorites) {
      const score = (genre && genre === f.identity.genre ? 2 : 0) + game.identity.tags.filter((tag) => f.identity.tags.includes(tag)).length
      if (score > similarity && f.id !== game.id) { similarity = score; favorite = f }
    }
    // Whole days: milliseconds must not decide the order before the daily tie-break does.
    const age = Math.floor(Math.max(0, Date.now() - Date.parse(game.publishedAt)) / 86400000)
    const novelty = Math.max(0, 1 - age / 30)
    const reason = chosen >= similarity && chosen > 0 ? `Porque te gustan ${GENRE_LABELS[genre as Genre].toLowerCase() === "carreras" ? "las carreras" : GENRE_LABELS[genre as Genre].toLowerCase()}` : favorite ? `Parecido a ${favorite.name}, que está en tus favoritos` : "Nuevo en VIPER IO"
    return { game, score: chosen + similarity + novelty + Math.log1p(game.recentPlayers) * 0.25, reason, tie: hash(day + game.id) }
  }).sort((a, b) => b.score - a.score || b.tie - a.tie || a.game.id.localeCompare(b.game.id))
  const creators = new Map<string, number>(), genres = new Map<string, number>()
  return ranked.filter(({ game }) => {
    const creator = game.ownerId, genre = game.identity.genre
    if (creator && (creators.get(creator) ?? 0) >= 2 || genre && (genres.get(genre) ?? 0) >= 3) return false
    if (creator) creators.set(creator, (creators.get(creator) ?? 0) + 1)
    if (genre) genres.set(genre, (genres.get(genre) ?? 0) + 1)
    return true
  })
}
