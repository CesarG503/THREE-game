/**
 * Shared contract of VIPER Platform (Discover, Social, telemetry, Insights, reports).
 * Server and client import it from here: closed lists, limits and the shape of every answer.
 * It has no dependencies, so it is safe in the browser.
 */

// ── Game identity ──────────────────────────────────────────────────────────
export const GENRES = ["racing", "adventure", "horror", "parkour", "building", "exploration", "roleplay", "shooter", "puzzle", "sports", "casual"] as const
export type Genre = (typeof GENRES)[number]
export const GENRE_LABELS: Record<Genre, string> = {
  racing: "Carreras", adventure: "Aventura", horror: "Terror", parkour: "Parkour", building: "Construcción",
  exploration: "Exploración", roleplay: "Roleplay", shooter: "Disparos", puzzle: "Ingenio", sports: "Deportes", casual: "Casual",
}

export const PLAY_MODES = ["solo", "cooperative", "competitive", "social"] as const
export type PlayMode = (typeof PLAY_MODES)[number]
export const PLAY_MODE_LABELS: Record<PlayMode, string> = { solo: "Para una persona", cooperative: "Cooperativo", competitive: "Competitivo", social: "Social" }

export const DIFFICULTIES = ["easy", "medium", "hard"] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: "Fácil", medium: "Media", hard: "Difícil" }

export const CONTENT_RATINGS = ["everyone", "teen", "mature"] as const
export type ContentRating = (typeof CONTENT_RATINGS)[number]
export const CONTENT_RATING_LABELS: Record<ContentRating, string> = { everyone: "Para todo público", teen: "Adolescentes", mature: "Público adulto" }

export const LANGUAGES = ["es", "en", "pt", "fr", "none"] as const
export type GameLanguage = (typeof LANGUAGES)[number]
export const LANGUAGE_LABELS: Record<GameLanguage, string> = { es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés", none: "Sin texto" }

export const IDENTITY_LIMITS = { maxTags: 6, tagLength: 24, maxPlayers: 100, maxDurationMinutes: 600 } as const

/** What the creator declares about the game. Never a measurement; null or empty means "not declared". */
export interface GameIdentity {
  genre: Genre | null
  tags: string[]
  languages: GameLanguage[]
  playMode: PlayMode | null
  maxPlayers: number | null
  difficulty: Difficulty | null
  durationMinutes: number | null
  contentRating: ContentRating | null
}

// ── People and presence ────────────────────────────────────────────────────
/** The only fields of a person that other people may receive. Never add email, dates or sessions here. */
export interface PublicUser { id: string; username: string; displayName: string }

/** What a person chooses. INVISIBLE must look exactly like being disconnected. */
export const PRESENCE_CHOICES = ["ONLINE", "DND", "INVISIBLE"] as const
export type PresenceChoice = (typeof PRESENCE_CHOICES)[number]
/** What others see. */
export type VisibleStatus = "offline" | "online" | "playing" | "dnd"
export interface VisiblePresence {
  status: VisibleStatus
  /** Only when the friend shares it, the game is published and the viewer may open it. */
  game: { slug: string; name: string } | null
  /** The viewer can join that room right now. */
  joinable: boolean
}

export interface PlatformSettings {
  presence: PresenceChoice
  showGame: boolean
  allowRequests: boolean
  allowInvites: boolean
  personalization: boolean
  likedGenres: Genre[]
}
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  presence: "ONLINE", showGame: true, allowRequests: true, allowInvites: true, personalization: false, likedGenres: [],
}

export interface Friend extends PublicUser { presence: VisiblePresence }
export interface FriendRequestDto { id: string; user: PublicUser; createdAt: string }
export interface SocialSnapshot {
  friends: Friend[]
  incoming: FriendRequestDto[]
  outgoing: FriendRequestDto[]
  blocked: PublicUser[]
  settings: PlatformSettings
  isModerator: boolean
}
/** Relation of a search result with the viewer. A blocked person is simply never returned. */
export type Relation = "none" | "friend" | "incoming" | "outgoing"
export interface UserSearchResult extends PublicUser { relation: Relation; requestId: string | null }

export const SOCIAL_LIMITS = {
  searchMinLength: 3, searchResults: 10, maxFriends: 200, maxPendingSent: 50, rejectionCooldownDays: 7, inviteSeconds: 60,
} as const

export interface GameInvite { id: string; from: PublicUser; game: { slug: string; name: string }; expiresAt: string }

/** Messages of /ws/social. The token travels in the first message, never in the address. */
export type SocialClientMessage = { type: "auth"; token: string } | { type: "ping" }
export type SocialServerMessage =
  | { type: "ready"; snapshot: SocialSnapshot }
  | { type: "presence"; userId: string; presence: VisiblePresence }
  | { type: "changed" } // friendships, requests, blocks or settings changed: read GET /social again
  | { type: "invite"; invite: GameInvite }
  | { type: "inviteGone"; inviteId: string }
  | { type: "pong" }
  | { type: "error"; error: string }

/** Why the game server refused a room. */
export type JoinRejection = "private" | "full" | "unavailable"

// ── Discover ───────────────────────────────────────────────────────────────
export interface GameCard {
  id: string
  slug: string
  name: string
  description: string | null
  coverUrl: string | null
  creator: PublicUser | null
  genre: Genre | null
  playMode: PlayMode | null
  tags: string[]
  publishedAt: string
  updatedAt: string
  /** People inside right now, counted by the server. 0 is never shown. */
  playing: number
  favorite: boolean
}

export const SECTION_IDS = ["continue", "friends", "favorites", "forYou", "trending", "new", "more", "all"] as const
export type SectionId = (typeof SECTION_IDS)[number]
export interface DiscoverSection {
  id: SectionId
  games: GameCard[]
  /** forYou only: why each game is there, by game id. */
  reasons?: Record<string, string>
}
export type HeroReason = "trending" | "new" | "forYou" | "catalog"
export interface DiscoverHome {
  /** Featured games, best first. Up to 4, only with a cover unless none has one. */
  hero: Array<{ game: GameCard; reason: HeroReason; text: string }>
  sections: DiscoverSection[]
  total: number
  /** Genres that really exist in the catalog, with their amount. */
  genres: Array<{ genre: Genre; count: number }>
}

export const SEARCH_SORTS = ["relevance", "new", "popular", "name"] as const
export type SearchSort = (typeof SEARCH_SORTS)[number]
export interface DiscoverSearchResult {
  games: GameCard[]
  total: number
  nextCursor: string | null
  genres: Array<{ genre: Genre; count: number }>
}

export const FEEDBACK_CHOICES = ["liked", "unexpected", "technical", "confusing"] as const
export type FeedbackChoice = (typeof FEEDBACK_CHOICES)[number]
export const FEEDBACK_LABELS: Record<FeedbackChoice, string> = {
  liked: "Me gustó", unexpected: "No era lo que esperaba", technical: "Tuve problemas técnicos", confusing: "No entendí qué hacer",
}

export interface GameDetail extends GameCard {
  identity: GameIdentity
  version: number
  favorites: number
  /** Share of "liked" among opinions; null below MIN_PEOPLE opinions. */
  likedShare: number | null
  opinions: number | null
  hidden: boolean
  isOwner: boolean
  myFeedback: FeedbackChoice | null
  /** Only after playing at least 30 seconds. */
  canGiveFeedback: boolean
  friendsPlaying: PublicUser[]
}

// ── Telemetry ──────────────────────────────────────────────────────────────
export const TELEMETRY_VERSION = 1
/** Below this many people, creators see "not enough yet" instead of a number. */
export const MIN_PEOPLE = 5
export const METRIC_RETENTION_DAYS = 90
export const TELEMETRY_LIMITS = { maxEvents: 40, maxBytes: 16 * 1024, maxDurationMs: 10 * 60_000 } as const

export const MAP_METRICS = ["impression", "open", "join_attempt", "join_ok", "join_fail", "dismiss"] as const
export type MapMetric = (typeof MAP_METRICS)[number]

export const ENGINE_AREAS = ["editor", "save", "preview", "actors", "emotes", "camera", "prefabs", "shaders", "network"] as const
export type EngineArea = (typeof ENGINE_AREAS)[number]
export const ENGINE_AREA_LABELS: Record<EngineArea, string> = {
  editor: "Editor", save: "Guardado", preview: "Vista previa", actors: "Personajes", emotes: "Emotes",
  camera: "Cámaras", prefabs: "Prefabs", shaders: "Shaders", network: "Conexión",
}
/** Known failures by area. A code outside this list is discarded: no messages, traces or names ever travel. */
export const ENGINE_CODES: Record<EngineArea, readonly string[]> = {
  editor: ["open_failed", "load_incomplete", "operation_failed"],
  save: ["save_failed", "save_rejected", "too_large"],
  preview: ["preview_failed", "cover_failed"],
  actors: ["preview_failed", "route_blocked", "invalid_reference", "action_failed"],
  emotes: ["load_failed", "play_failed", "save_failed"],
  camera: ["transition_failed", "restore_failed", "invalid_state"],
  prefabs: ["import_failed", "broken_reference", "save_failed"],
  shaders: ["compile_failed", "invalid_config", "rebuild_failed"],
  network: ["connect_failed", "disconnected", "sync_failed"],
}

export type TelemetryEvent =
  | { kind: "map"; metric: MapMetric; mapId: string; version?: number; ms?: number }
  | { kind: "engine"; area: EngineArea; code: string }
/** `id` identifies one batch, so a retry is not counted twice. It says nothing about the person. */
export interface TelemetryBatch { v: typeof TELEMETRY_VERSION; id: string; events: TelemetryEvent[] }

export interface EngineHealthReport {
  days: number
  areas: Array<{ area: EngineArea; total: number; codes: Array<{ code: string; count: number }> }>
  daily: Array<{ day: string; count: number }>
}

// ── Insights ───────────────────────────────────────────────────────────────
export const INSIGHT_PERIODS = [7, 28, 90] as const
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number]
export interface GameInsights {
  mapId: string
  name: string
  days: InsightPeriod
  /** null = every version. */
  version: number | null
  versions: number[]
  funnel: Record<Exclude<MapMetric, "dismiss">, number>
  dismissed: number
  avgLoadMs: number | null
  matches: number
  favorites: number
  /** null while fewer than MIN_PEOPLE people are behind the number. */
  uniquePlayers: number | null
  medianMinutes: number | null
  opinions: Record<FeedbackChoice, number> | null
  daily: Array<{ day: string; open: number; join_ok: number }>
  /** Plain observations about the numbers. They never claim a cause. */
  notes: string[]
}

// ── Reports ────────────────────────────────────────────────────────────────
export const REPORT_REASONS = ["inappropriate", "harassment", "impersonation", "spam", "broken", "other"] as const
export type ReportReason = (typeof REPORT_REASONS)[number]
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  inappropriate: "Contenido inapropiado", harassment: "Acoso o insultos", impersonation: "Se hace pasar por otra persona",
  spam: "Spam o engaño", broken: "No funciona o está roto", other: "Otro motivo",
}
export type ReportState = "OPEN" | "RESOLVED" | "DISMISSED"
export interface ReportInput { targetType: "user" | "map"; targetId: string; reason: ReportReason; details?: string }
/** Seen only by moderation. Whoever is reported never learns who did it. */
export interface ReportDto {
  id: string
  targetType: "user" | "map"
  targetId: string | null
  targetLabel: string
  targetSlug: string | null
  reason: ReportReason
  details: string | null
  status: ReportState
  resolution: string | null
  reporter: PublicUser | null
  createdAt: string
  resolvedAt: string | null
}

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value)
}
