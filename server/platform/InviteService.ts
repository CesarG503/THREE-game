import { randomUUID } from "node:crypto"
import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { SOCIAL_LIMITS } from "../shared/platformContract.js"
import { areBlocked } from "./blocks.js"
import { rateLimit } from "./rateLimit.js"
import { presenceHub } from "./PresenceHub.js"
import { getSettings } from "./SettingsService.js"

type Invite = { id: string; fromId: string; toId: string; roomId: string; slug: string; expires: number; timer: ReturnType<typeof setTimeout> }
const invites = new Map<string, Invite>()
const gone = new Map<string, { toId: string; until: number }>()
function remove(invite: Invite, expired = false) {
  clearTimeout(invite.timer)
  invites.delete(invite.id)
  for (const [id, old] of gone) if (old.until <= Date.now()) gone.delete(id)
  if (expired) gone.set(invite.id, { toId: invite.toId, until: Date.now() + 60000 })
  presenceHub.notify(invite.toId, { type: "inviteGone", inviteId: invite.id })
}
export function cancelBetween(a: string, b: string) {
  for (const invite of invites.values()) if ((invite.fromId === a && invite.toId === b) || (invite.fromId === b && invite.toId === a)) remove(invite)
}
export async function invite(fromId: string, toId: string) {
  rateLimit(`invite:${fromId}`, 12, 60_000)
  if (fromId === toId || await areBlocked(fromId, toId)) throw new AuthError(404, "No encontramos a esa persona")
  const [friend, settings, from] = await Promise.all([
    prisma.friendship.findUnique({ where: { userId_friendId: { userId: fromId, friendId: toId } }, select: { userId: true } }),
    getSettings(toId), prisma.user.findUnique({ where: { id: fromId }, select: { id: true, username: true, displayName: true } }),
  ])
  if (!friend || !from) throw new AuthError(404, "No encontramos a esa persona")
  const room = presenceHub.playingRoom(fromId)
  if (!room?.map?.isPublished) throw new AuthError(404, "No encontramos la sala")
  const targetPresence = await presenceHub.visiblePresence(fromId, toId)
  if (!settings.allowInvites || targetPresence.status === "offline" || targetPresence.status === "dnd") return { ok: true }
  const join = await presenceHub.roomOf(toId, fromId)
  if (!join) throw new AuthError(400, "No podés invitar a esta sala")
  cancelBetween(fromId, toId)
  const id = randomUUID()
  const expires = Date.now() + SOCIAL_LIMITS.inviteSeconds * 1000
  const entry: Invite = { id, fromId, toId, roomId: room.roomId, slug: room.map.slug, expires, timer: setTimeout(() => { const current = invites.get(id); if (current) remove(current, true) }, SOCIAL_LIMITS.inviteSeconds * 1000) }
  entry.timer.unref()
  invites.set(id, entry)
  presenceHub.notify(toId, { type: "invite", invite: { id, from: { ...from, displayName: from.displayName ?? from.username }, game: { slug: room.map.slug, name: room.map.name }, expiresAt: new Date(expires).toISOString() } })
  return { ok: true }
}
export async function accept(userId: string, id: string) {
  const entry = invites.get(id)
  if (!entry) {
    const expired = gone.get(id)
    if (expired && expired.toId === userId && expired.until > Date.now()) throw new AuthError(410, "La invitación venció")
    throw new AuthError(404, "No encontramos la invitación")
  }
  if (entry.toId !== userId) throw new AuthError(404, "No encontramos la invitación")
  if (entry.expires <= Date.now()) { remove(entry, true); throw new AuthError(410, "La invitación venció") }
  invites.delete(id)
  clearTimeout(entry.timer)
  const [room, settings, visible] = await Promise.all([presenceHub.roomOf(userId, entry.fromId), getSettings(userId), presenceHub.visiblePresence(entry.fromId, userId)])
  if (!room || room.roomId !== entry.roomId || room.map?.slug !== entry.slug || !settings.allowInvites || visible.status === "offline" || visible.status === "dnd") throw new AuthError(404, "No encontramos la sala")
  presenceHub.notify(userId, { type: "inviteGone", inviteId: id })
  return { slug: entry.slug, roomId: entry.roomId }
}
export async function decline(userId: string, id: string) {
  const entry = invites.get(id)
  if (!entry || entry.toId !== userId) throw new AuthError(404, "No encontramos la invitación")
  remove(entry)
  return { ok: true }
}
export async function joinFriend(userId: string, friendId: string) {
  const room = await presenceHub.roomOf(userId, friendId)
  if (!room?.map) throw new AuthError(404, "No encontramos la sala")
  return { slug: room.map.slug, roomId: room.roomId }
}
