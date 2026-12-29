import { prisma } from "../db/prisma.js"
import { AuthError } from "../services/AuthService.js"
import { SOCIAL_LIMITS } from "../shared/platformContract.js"
import type { Prisma } from "@prisma/client"
import { forgetBlocks } from "./blocks.js"
import { getSettings } from "./SettingsService.js"
import { presenceHub } from "./PresenceHub.js"
import { cancelBetween } from "./InviteService.js"

const select = { id: true, username: true, displayName: true } as const
const publicUser = (user: { id: string; username: string; displayName: string | null }) => ({ ...user, displayName: user.displayName ?? user.username })
const pair = (a: string, b: string) => [a, b].sort().join(":")
/** What the sender still sees as sent. A rejection looks exactly like a pending request until its cooldown ends. */
const looksSent = (r: { status: string; updatedAt: Date; withdrawnAt: Date | null }) => r.status === "PENDING" || (!r.withdrawnAt && r.updatedAt >= cutoff())
const missing = () => new AuthError(404, "No encontramos a esa persona")
const cutoff = () => new Date(Date.now() - SOCIAL_LIMITS.rejectionCooldownDays * 86400000)
type Tx = Prisma.TransactionClient
async function locked<T>(a: string, b: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    for (const id of [a, b].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`social-user:${id}`}, 0))`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pair(a, b)}, 0))`
    return fn(tx)
  })
}
async function available(tx: Tx, a: string, b: string) {
  if (!b || a === b) throw missing()
  const [user, blocks] = await Promise.all([
    tx.user.findUnique({ where: { id: b }, select: { id: true, platformSettings: { select: { allowRequests: true } } } }),
    tx.userBlock.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } }),
  ])
  if (!user || blocks || user.platformSettings?.allowRequests === false) throw missing()
}
async function makeFriends(tx: Tx, a: string, b: string) {
  const [ac, bc] = await Promise.all([tx.friendship.count({ where: { userId: a } }), tx.friendship.count({ where: { userId: b } })])
  if (ac >= SOCIAL_LIMITS.maxFriends || bc >= SOCIAL_LIMITS.maxFriends) throw new AuthError(400, "Se alcanzó el límite de amistades")
  await tx.friendship.createMany({ data: [{ userId: a, friendId: b }, { userId: b, friendId: a }], skipDuplicates: true })
  await tx.friendRequest.deleteMany({ where: { pairKey: pair(a, b) } })
}
export async function searchUsers(viewer: string, q: unknown) {
  if (typeof q !== "string" || q.trim().length < SOCIAL_LIMITS.searchMinLength) throw new AuthError(400, "Escribí al menos 3 caracteres")
  const text = q.trim().replace(/[\\%_]/g, "\\$&")
  const [blocks, friends, requests] = await Promise.all([
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: viewer }, { blockedId: viewer }] } }),
    prisma.friendship.findMany({ where: { userId: viewer }, select: { friendId: true } }),
    prisma.friendRequest.findMany({ where: { OR: [{ senderId: viewer }, { receiverId: viewer }] } }),
  ])
  const excluded = [viewer, ...blocks.map((b) => b.blockerId === viewer ? b.blockedId : b.blockerId)]
  const users = await prisma.user.findMany({ where: { id: { notIn: excluded }, OR: [{ username: { startsWith: text, mode: "insensitive" } }, { displayName: { startsWith: text, mode: "insensitive" } }] }, select, take: SOCIAL_LIMITS.searchResults, orderBy: { username: "asc" } })
  return users.map((u) => {
    const request = requests.find((r) => (r.senderId === u.id || r.receiverId === u.id) && (r.senderId === viewer ? looksSent(r) : r.status === "PENDING"))
    return { ...publicUser(u), relation: friends.some((f) => f.friendId === u.id) ? "friend" : request ? request.senderId === viewer ? "outgoing" : "incoming" : "none", requestId: request?.id ?? null }
  })
}
export async function snapshot(userId: string) {
  const [friends, requests, blocks, settings, user] = await Promise.all([
    prisma.friendship.findMany({ where: { userId }, select: { friend: { select } } }),
    prisma.friendRequest.findMany({ where: { OR: [{ senderId: userId }, { receiverId: userId }] }, include: { sender: { select }, receiver: { select } } }),
    prisma.userBlock.findMany({ where: { blockerId: userId }, select: { blocked: { select } } }), getSettings(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { isModerator: true } }),
  ])
  const dto = (r: typeof requests[number], incoming: boolean) => ({ id: r.id, user: publicUser(incoming ? r.sender : r.receiver), createdAt: r.createdAt.toISOString() })
  return { friends: await Promise.all(friends.map(async (f) => ({ ...publicUser(f.friend), presence: await presenceHub.visiblePresence(userId, f.friend.id) }))), incoming: requests.filter((r) => r.receiverId === userId && r.status === "PENDING").map((r) => dto(r, true)), outgoing: requests.filter((r) => r.senderId === userId && looksSent(r)).map((r) => dto(r, false)), blocked: blocks.map((b) => publicUser(b.blocked)), settings, isModerator: user?.isModerator ?? false }
}
export async function sendRequest(userId: string, targetId: string) {
  await locked(userId, targetId, async (tx) => {
    await available(tx, userId, targetId)
    if (await tx.friendship.findUnique({ where: { userId_friendId: { userId, friendId: targetId } } })) return
    const request = await tx.friendRequest.findUnique({ where: { pairKey: pair(userId, targetId) } })
    if (request?.status === "PENDING" && request.senderId !== userId) return makeFriends(tx, userId, targetId)
    if (request && request.senderId === userId && (request.status === "PENDING" || request.updatedAt >= cutoff())) {
      if (request.withdrawnAt) await tx.friendRequest.update({ where: { id: request.id }, data: { withdrawnAt: null, createdAt: new Date() } })
      return
    }
    const count = await tx.friendRequest.count({ where: { senderId: userId, OR: [{ status: "PENDING" }, { status: "REJECTED", updatedAt: { gte: cutoff() } }] } })
    if (count >= SOCIAL_LIMITS.maxPendingSent) throw new AuthError(400, "Alcanzaste el límite de solicitudes")
    await tx.friendRequest.upsert({ where: { pairKey: pair(userId, targetId) }, create: { pairKey: pair(userId, targetId), senderId: userId, receiverId: targetId }, update: { senderId: userId, receiverId: targetId, status: "PENDING", withdrawnAt: null, createdAt: new Date() } })
  })
  presenceHub.relationsChanged(userId, targetId)
  return { ok: true }
}
async function requestAction(userId: string, id: string, action: "accept" | "reject" | "cancel") {
  const found = await prisma.friendRequest.findUnique({ where: { id }, select: { senderId: true, receiverId: true } })
  if (!found) throw missing()
  await locked(found.senderId, found.receiverId, async (tx) => {
    const r = await tx.friendRequest.findUnique({ where: { id } })
    if (action === "cancel" && r?.status === "REJECTED" && r.senderId === userId && looksSent(r)) {
      await tx.friendRequest.update({ where: { id }, data: { withdrawnAt: new Date() } })
      return
    }
    if (!r || r.status !== "PENDING" || (action === "cancel" ? r.senderId !== userId : r.receiverId !== userId)) throw missing()
    if (action === "accept") {
      const blocked = await tx.userBlock.count({ where: { OR: [{ blockerId: r.senderId, blockedId: r.receiverId }, { blockerId: r.receiverId, blockedId: r.senderId }] } })
      if (blocked) throw missing()
      await makeFriends(tx, r.senderId, r.receiverId)
    } else if (action === "reject") await tx.friendRequest.update({ where: { id }, data: { status: "REJECTED" } })
    else await tx.friendRequest.delete({ where: { id } })
  })
  presenceHub.relationsChanged(...(action === "reject" ? [userId] : [found.senderId, found.receiverId]))
  return { ok: true }
}
export const acceptRequest = (userId: string, id: string) => requestAction(userId, id, "accept")
export const rejectRequest = (userId: string, id: string) => requestAction(userId, id, "reject")
export const cancelRequest = (userId: string, id: string) => requestAction(userId, id, "cancel")
export async function removeFriend(userId: string, targetId: string) {
  await locked(userId, targetId, (tx) => tx.friendship.deleteMany({ where: { OR: [{ userId, friendId: targetId }, { userId: targetId, friendId: userId }] } }))
  cancelBetween(userId, targetId)
  presenceHub.relationsChanged(userId, targetId)
  return { ok: true }
}
export async function block(userId: string, targetId: string) {
  if (!targetId || userId === targetId) throw missing()
  const changed = await locked(userId, targetId, async (tx) => {
    if (!await tx.user.findUnique({ where: { id: targetId }, select: { id: true } })) throw missing()
    const friends = await tx.friendship.deleteMany({ where: { OR: [{ userId, friendId: targetId }, { userId: targetId, friendId: userId }] } })
    const requests = await tx.friendRequest.deleteMany({ where: { pairKey: pair(userId, targetId) } })
    await tx.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } }, create: { blockerId: userId, blockedId: targetId }, update: {} })
    return friends.count > 0 || requests.count > 0
  })
  forgetBlocks(userId, targetId)
  cancelBetween(userId, targetId)
  presenceHub.relationsChanged(...(changed ? [userId, targetId] : [userId]))
  return { ok: true }
}
export async function unblock(userId: string, targetId: string) {
  await locked(userId, targetId, (tx) => tx.userBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } }))
  forgetBlocks(userId, targetId)
  presenceHub.relationsChanged(userId)
  return { ok: true }
}
