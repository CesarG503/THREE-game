import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { DEFAULT_PLATFORM_SETTINGS, GENRES, PRESENCE_CHOICES, isOneOf } from "../shared/platformContract.js"
import type { PlatformSettings } from "../shared/platformContract.js"
import { presenceHub } from "./PresenceHub.js"

export async function getSettings(userId: string): Promise<PlatformSettings> {
  const row = await prisma.userPlatformSettings.findUnique({ where: { userId } })
  if (!row) return { ...DEFAULT_PLATFORM_SETTINGS, likedGenres: [] }
  return { presence: isOneOf(PRESENCE_CHOICES, row.presence) ? row.presence : "INVISIBLE", showGame: row.showGame, allowRequests: row.allowRequests, allowInvites: row.allowInvites, personalization: row.personalization, likedGenres: row.likedGenres.filter((v) => isOneOf(GENRES, v)) }
}

export async function updateSettings(userId: string, patch: unknown): Promise<PlatformSettings> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new AuthError(400, "Ajustes inválidos")
  const data = patch as Record<string, unknown>
  for (const [key, value] of Object.entries(data)) {
    if (key === "presence" ? !isOneOf(PRESENCE_CHOICES, value) : key === "likedGenres" ? !Array.isArray(value) || !value.every((v) => isOneOf(GENRES, v)) : !["showGame", "allowRequests", "allowInvites", "personalization"].includes(key) || typeof value !== "boolean") throw new AuthError(400, "Ajustes inválidos")
  }
  const update = data as Partial<PlatformSettings>
  await prisma.userPlatformSettings.upsert({ where: { userId }, create: { userId, ...update }, update })
  presenceHub.settingsChanged(userId)
  return getSettings(userId)
}
