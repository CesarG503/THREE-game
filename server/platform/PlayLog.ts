import { prisma } from "../db/prisma.js"
import type { RoomMap } from "./roomAccess.js"

class PlayLog {
  private queues = new Map<string, Promise<void>>()
  private rooms = new Map<string, { id: string; mapId: string; version: number; players: Set<string> }>()
  private reported = false
  private startup: Promise<void> = Promise.resolve()

  private enqueue(roomId: string, work: () => Promise<void>) {
    const next = (this.queues.get(roomId) ?? Promise.resolve()).then(() => this.startup).then(work).catch((error: unknown) => {
      if (!this.reported) {
        this.reported = true
        console.error("[PlayLog] Database write failed", error)
      }
      this.rooms.delete(roomId)
    })
    this.queues.set(roomId, next)
    void next.then(() => { if (this.queues.get(roomId) === next) this.queues.delete(roomId) })
  }

  enter({ roomId, map, playerId, userId }: { roomId: string; map: RoomMap | null; playerId: string; userId: string | null }) {
    if (!map || !map.isPublished) return
    this.enqueue(roomId, async () => {
      let room = this.rooms.get(roomId)
      if (room && (room.mapId !== map.id || room.version !== map.version)) {
        const now = new Date()
        await prisma.matchPlayer.updateMany({ where: { matchId: room.id, leftAt: null }, data: { leftAt: now } })
        await prisma.match.update({ where: { id: room.id }, data: { status: "FINISHED", endedAt: now } })
        this.rooms.delete(roomId)
        room = undefined
      }
      if (!room) {
        const match = await prisma.match.create({ data: { roomId, mapId: map.id, mapVersion: map.version, status: "RUNNING" }, select: { id: true } })
        room = { id: match.id, mapId: map.id, version: map.version, players: new Set() }
        this.rooms.set(roomId, room)
      }
      if (room.players.has(playerId)) return
      await prisma.matchPlayer.upsert({ where: { matchId_playerId: { matchId: room.id, playerId } }, create: { matchId: room.id, playerId, userId, playerName: "player" }, update: { userId, joinedAt: new Date(), leftAt: null } })
      room.players.add(playerId)
    })
  }

  leave(roomId: string, playerId: string) {
    this.enqueue(roomId, async () => {
      const room = this.rooms.get(roomId)
      if (!room || !room.players.has(playerId)) return
      const now = new Date()
      await prisma.matchPlayer.updateMany({ where: { matchId: room.id, playerId, leftAt: null }, data: { leftAt: now } })
      room.players.delete(playerId)
      if (!room.players.size) {
        await prisma.match.update({ where: { id: room.id }, data: { status: "FINISHED", endedAt: now } })
        this.rooms.delete(roomId)
      }
    })
  }

  closeOrphans() {
    this.startup = this.startup.then(async () => {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`UPDATE "MatchPlayer" SET "leftAt" = "joinedAt" WHERE "leftAt" IS NULL AND "matchId" IN (SELECT id FROM "Match" WHERE status = 'RUNNING')`
          await tx.match.updateMany({ where: { status: "RUNNING" }, data: { status: "FINISHED", endedAt: new Date() } })
        })
      } catch (error) {
        if (!this.reported) { this.reported = true; console.error("[PlayLog] Database write failed", error) }
      }
    })
    return this.startup
  }

  async flush() { await this.startup; while (this.queues.size) await Promise.all(this.queues.values()) }
}
export const playLog = new PlayLog()
