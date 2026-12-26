import type { WebSocket } from "ws"
import { prisma } from "../db/prisma.js"
import type { SocialServerMessage, VisiblePresence } from "../shared/platformContract.js"
import { areBlocked } from "./blocks.js"
import { decideRoomJoin } from "./roomAccess.js"
import type { RoomMap } from "./roomAccess.js"
import { getSettings } from "./SettingsService.js"

const offline: VisiblePresence = { status: "offline", game: null, joinable: false }
type Room = { playerId: string; roomId: string; map: RoomMap | null; editing: boolean }
class PresenceHub {
  private sockets = new Map<string, Set<WebSocket>>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private rooms = new Map<string, Map<string, Room>>()
  private last = new Map<string, string>()
  private revisions = new Map<string, number>()
  private settings = new Map<string, { until: number; value: ReturnType<typeof getSettings> }>()
  private friends = new Map<string, { until: number; value: Promise<boolean> }>()
  roomSize: (roomId: string) => number = () => 0

  connect(userId: string, socket: WebSocket) {
    const timer = this.timers.get(userId)
    if (timer) clearTimeout(timer)
    this.timers.delete(userId)
    const sockets = this.sockets.get(userId) ?? new Set<WebSocket>()
    sockets.add(socket)
    this.sockets.set(userId, sockets)
    this.refresh(userId)
  }
  disconnect(userId: string, socket: WebSocket) {
    const sockets = this.sockets.get(userId)
    sockets?.delete(socket)
    if (sockets?.size) return
    const timer = setTimeout(() => { this.timers.delete(userId); this.sockets.delete(userId); this.refresh(userId) }, 4000)
    timer.unref()
    this.timers.set(userId, timer)
  }
  socketCount(userId: string) { return this.sockets.get(userId)?.size ?? 0 }
  connected(userId: string) { return this.sockets.has(userId) }
  enterRoom(userId: string, playerId: string, roomId: string, map: RoomMap | null, editing: boolean) {
    const rooms = this.rooms.get(userId) ?? new Map<string, Room>()
    rooms.set(playerId, { playerId, roomId, map, editing })
    this.rooms.set(userId, rooms)
    this.refresh(userId)
  }
  leaveRoom(userId: string, playerId: string) { this.rooms.get(userId)?.delete(playerId); this.refresh(userId) }
  playingRoom(userId: string): Room | null { return [...(this.rooms.get(userId)?.values() ?? [])].find((room) => !room.editing) ?? null }
  async visiblePresence(viewerId: string, targetId: string): Promise<VisiblePresence> {
    try {
      if (!this.connected(targetId) || await areBlocked(viewerId, targetId)) return { ...offline }
      const key = `${viewerId}:${targetId}`
      let friend = this.friends.get(key)
      if (!friend || friend.until <= Date.now()) {
        friend = { until: Date.now() + 5000, value: prisma.friendship.findUnique({ where: { userId_friendId: { userId: viewerId, friendId: targetId } }, select: { userId: true } }).then(Boolean) }
        this.friends.set(key, friend)
        friend.value.catch(() => this.friends.delete(key))
      }
      if (!await friend.value) return { ...offline }
      let cached = this.settings.get(targetId)
      if (!cached || cached.until <= Date.now()) {
        cached = { until: Date.now() + 5000, value: getSettings(targetId) }
        this.settings.set(targetId, cached)
        cached.value.catch(() => this.settings.delete(targetId))
      }
      const settings = await cached.value
      if (settings.presence === "INVISIBLE") return { ...offline }
      if (settings.presence === "DND") return { status: "dnd", game: null, joinable: false }
      const room = this.playingRoom(targetId)
      if (!room || !settings.showGame) return { status: "online", game: null, joinable: false }
      if (!room.map?.isPublished) return { status: "playing", game: null, joinable: false }
      const current = await prisma.gameMap.findUnique({ where: { id: room.map.id }, select: { id: true, slug: true, name: true, ownerId: true, isPublished: true, maxPlayers: true } })
      if (!current?.isPublished) return { status: "playing", game: null, joinable: false }
      return { status: "playing", game: { slug: current.slug, name: current.name }, joinable: decideRoomJoin({ ...current, version: room.map.version }, viewerId, this.roomSize(room.roomId)) === null }
    } catch { return { ...offline } }
  }
  async roomOf(viewerId: string, targetId: string): Promise<Room | null> {
    const visible = await this.visiblePresence(viewerId, targetId)
    return visible.joinable ? this.playingRoom(targetId) : null
  }
  notify(userId: string, message: SocialServerMessage) {
    for (const socket of this.sockets.get(userId) ?? []) try { if (socket.readyState === 1) socket.send(JSON.stringify(message)) } catch { /* A closed socket must not affect other tabs. */ }
  }
  settingsChanged(userId: string) { this.settings.delete(userId); this.notify(userId, { type: "changed" }); this.refresh(userId) }
  relationsChanged(...userIds: string[]) {
    this.friends.clear()
    for (const id of userIds) { this.settings.delete(id); this.notify(id, { type: "changed" }); this.refresh(id) }
  }
  private refresh(userId: string) {
    const revision = (this.revisions.get(userId) ?? 0) + 1
    this.revisions.set(userId, revision)
    void (async () => {
      const friends = await prisma.friendship.findMany({ where: { friendId: userId }, select: { userId: true } })
      for (const { userId: viewer } of friends) {
        if (!this.connected(viewer)) continue
        const presence = await this.visiblePresence(viewer, userId)
        if (this.revisions.get(userId) !== revision) return
        const key = `${viewer}:${userId}`
        const value = JSON.stringify(presence)
        if (this.last.get(key) === value || (!this.last.has(key) && presence.status === "offline")) continue
        this.last.set(key, value)
        this.notify(viewer, { type: "presence", userId, presence })
      }
    })().catch(() => {})
  }
}
export const presenceHub = new PresenceHub()
