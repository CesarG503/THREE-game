/**
 * deathSchema.ts — bounded, server-built death data.
 *
 * Everything a death screen may show about a kill is produced here, from
 * server-side records. Clients never supply killer identity directly; they
 * only reference a server-issued projectile id. All values are ids, enums,
 * booleans or clamped numbers. Display labels are sanitized and length-capped.
 *
 * MIRRORED in src/client/network/deathEventSchema.ts (the server build cannot
 * import from src/). tests/deathKilledEvent.test.mjs checks both stay in sync.
 */

export const DEATH_SCHEMA_VERSION = 1

export const DEATH_CAUSES = ["projectile", "fall", "environment", "vehicle", "self", "unknown"] as const
export type DeathEventCause = (typeof DEATH_CAUSES)[number]

export const DEATH_LIMITS = {
  playerNameMax: 24,
  weaponLabelMax: 32,
  catalogIdMax: 48,
  maxAssists: 3,
  maxDamagePerHit: 500,
  maxProjectileSpeed: 2000,
  maxDistance: 5000,
  /** A shot can be credited for this long after it was fired. */
  shotTtlMs: 10_000,
  /** Damage older than this no longer counts for kill credit or assists. */
  creditWindowMs: 10_000,
  /** Max shots accepted per player per second (rate limit). */
  maxShotsPerSecond: 30,
  /** Max shots remembered per room. */
  maxTrackedShots: 512,
} as const

const CATALOG_ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g

export interface PlayerKilledEvent {
  type: "playerKilled"
  v: typeof DEATH_SCHEMA_VERSION
  victimId: string
  killerId: string | null
  assistIds: string[]
  cause: DeathEventCause
  weaponId: string | null
  weaponLabel: string | null
  /** Damage the victim received from the killer during the credit window. */
  killerDamage: number
  /** Total damage the victim received from players during the credit window. */
  damageTaken: number
  distance: number | null
  headshot: boolean
  serverTime: number
}

export function clampNumber(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/** Strips control/invisible characters, collapses whitespace and caps the length. */
export function sanitizeLabel(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null
  const cleaned = value.replace(CONTROL_CHARS_RE, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim()
  if (!cleaned) return null
  return Array.from(cleaned).slice(0, maxLen).join("")
}

export function sanitizePlayerName(value: unknown, fallback: string): string {
  return sanitizeLabel(value, DEATH_LIMITS.playerNameMax) ?? fallback
}

export function sanitizeCatalogId(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > DEATH_LIMITS.catalogIdMax) return null
  return CATALOG_ID_RE.test(trimmed) ? trimmed : null
}

/** Maps a client-reported cause to the bounded enum. */
export function normalizeDeathCause(value: unknown): DeathEventCause {
  switch (value) {
    case "damage":
    case "projectile":
      return "projectile"
    case "fall":
      return "fall"
    case "vehicle":
      return "vehicle"
    case "logic":
    case "environment":
      return "environment"
    case "self":
      return "self"
    default:
      return "unknown"
  }
}
