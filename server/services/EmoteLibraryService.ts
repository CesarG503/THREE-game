import { type Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { AuthError } from "./AuthService.js"

/**
 * Personal emote library: each account keeps its own emotes and can bring them into any of its maps.
 * The client normalizes clips (same rules as map emotes) before it plays or saves them; here we only
 * check the shape and the size so nobody can store junk or huge blobs.
 */
export const EMOTE_LIBRARY_LIMITS = {
  maxItems: 100,
  maxBytes: 24_000,
  maxName: 32,
  maxIcon: 8,
  maxKeys: 48,
}

export interface EmoteLibraryWriteInput {
  clip?: unknown
}

export async function listEmoteLibrary(ownerId: string) {
  const items = await prisma.emoteLibraryItem.findMany({
    where: { ownerId },
    orderBy: { updatedAt: "desc" },
  })
  return items.map(toDto)
}

/** Saves a clip under its name: the same name again updates the stored copy. */
export async function saveEmoteToLibrary(input: EmoteLibraryWriteInput, ownerId: string) {
  const clip = readClip(input?.clip)
  const name = clip.name as string
  const existing = await prisma.emoteLibraryItem.findUnique({ where: { ownerId_name: { ownerId, name } } })
  if (!existing) {
    const count = await prisma.emoteLibraryItem.count({ where: { ownerId } })
    if (count >= EMOTE_LIBRARY_LIMITS.maxItems) {
      throw new AuthError(400, `Tu biblioteca ya tiene ${EMOTE_LIBRARY_LIMITS.maxItems} emotes`)
    }
  }
  const data = clip as Prisma.InputJsonValue
  const icon = clip.icon as string
  const item = existing
    ? await prisma.emoteLibraryItem.update({ where: { id: existing.id }, data: { icon, data } })
    : await prisma.emoteLibraryItem.create({ data: { ownerId, name, icon, data } })
  return { ...toDto(item), updated: !!existing }
}

export async function deleteEmoteFromLibrary(id: string, ownerId: string) {
  const existing = await prisma.emoteLibraryItem.findFirst({ where: { id, ownerId }, select: { id: true } })
  if (!existing) throw new AuthError(404, "Ese emote no está en tu biblioteca")
  await prisma.emoteLibraryItem.delete({ where: { id: existing.id } })
  return { ok: true }
}

function readClip(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AuthError(400, "Emote inválido")
  const clip = raw as Record<string, unknown>
  const name = typeof clip.name === "string" ? clip.name.trim().slice(0, EMOTE_LIBRARY_LIMITS.maxName) : ""
  if (!name) throw new AuthError(400, "El emote necesita un nombre")
  const icon = typeof clip.icon === "string" && clip.icon.trim() ? clip.icon.trim().slice(0, EMOTE_LIBRARY_LIMITS.maxIcon * 2) : "✨"
  if (!Array.isArray(clip.keys) || clip.keys.length === 0 || clip.keys.length > EMOTE_LIBRARY_LIMITS.maxKeys) {
    throw new AuthError(400, "El emote necesita entre 1 y 48 poses")
  }
  if (typeof clip.duration !== "number" || !Number.isFinite(clip.duration)) throw new AuthError(400, "Duración inválida")
  const out: Record<string, unknown> = { ...clip, name, icon }
  delete out.builtin
  if (Buffer.byteLength(JSON.stringify(out), "utf8") > EMOTE_LIBRARY_LIMITS.maxBytes) {
    throw new AuthError(400, "El emote es demasiado grande")
  }
  return out
}

function toDto(item: { id: string; name: string; icon: string; data: Prisma.JsonValue; updatedAt: Date }) {
  return { id: item.id, name: item.name, icon: item.icon, clip: item.data, updatedAt: item.updatedAt.toISOString() }
}
