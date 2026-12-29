import { CONTENT_RATINGS, DIFFICULTIES, GENRES, IDENTITY_LIMITS, LANGUAGES, PLAY_MODES, isOneOf } from "../shared/platformContract.js"
import type { GameIdentity } from "../shared/platformContract.js"
import { AuthError } from "../services/AuthService.js"

const lists = { genre: GENRES, playMode: PLAY_MODES, difficulty: DIFFICULTIES, contentRating: CONTENT_RATINGS } as const

export function parseIdentity(input: unknown): Partial<GameIdentity> {
  if (input === null) return { genre: null, tags: [], languages: [], playMode: null, maxPlayers: null, difficulty: null, durationMinutes: null, contentRating: null }
  if (typeof input !== "object" || Array.isArray(input)) throw new AuthError(400, "Identidad de juego inválida")
  const source = input as Record<string, unknown>
  const result: Record<string, unknown> = {}
  for (const [key, list] of Object.entries(lists)) {
    const value = source[key]
    if (value === undefined) continue
    if (value !== null && !isOneOf(list, value)) throw new AuthError(400, `Valor inválido para ${key}`)
    result[key] = value
  }
  for (const [key, max] of [["maxPlayers", IDENTITY_LIMITS.maxPlayers], ["durationMinutes", IDENTITY_LIMITS.maxDurationMinutes]] as const) {
    const value = source[key]
    if (value === undefined) continue
    if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > max)) throw new AuthError(400, `Valor inválido para ${key}`)
    result[key] = value
  }
  if (source.languages !== undefined) {
    if (source.languages === null) result.languages = []
    else if (!Array.isArray(source.languages) || source.languages.some((v) => !isOneOf(LANGUAGES, v))) throw new AuthError(400, "Idiomas inválidos")
    else result.languages = [...new Set(source.languages)]
  }
  if (source.tags !== undefined) {
    if (source.tags === null) result.tags = []
    else {
      if (!Array.isArray(source.tags) || source.tags.some((v) => typeof v !== "string")) throw new AuthError(400, "Etiquetas inválidas")
      const tags = [...new Set((source.tags as string[]).map((v) => v.trim().toLowerCase().normalize("NFC")))]
      if (tags.length > IDENTITY_LIMITS.maxTags || tags.some((v) => !v || v.length > IDENTITY_LIMITS.tagLength || !/^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u.test(v))) throw new AuthError(400, "Etiquetas inválidas")
      result.tags = tags
    }
  }
  return result as Partial<GameIdentity>
}

export function readIdentity(row: Partial<Record<keyof GameIdentity, unknown>>): GameIdentity {
  return {
    genre: isOneOf(GENRES, row.genre) ? row.genre : null,
    tags: Array.isArray(row.tags) ? row.tags.filter((v): v is string => typeof v === "string") : [],
    languages: Array.isArray(row.languages) ? row.languages.filter((v) => isOneOf(LANGUAGES, v)) : [],
    playMode: isOneOf(PLAY_MODES, row.playMode) ? row.playMode : null,
    maxPlayers: typeof row.maxPlayers === "number" ? row.maxPlayers : null,
    difficulty: isOneOf(DIFFICULTIES, row.difficulty) ? row.difficulty : null,
    durationMinutes: typeof row.durationMinutes === "number" ? row.durationMinutes : null,
    contentRating: isOneOf(CONTENT_RATINGS, row.contentRating) ? row.contentRating : null,
  }
}
