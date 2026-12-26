import { RoomDayCycle } from "../game/RoomDayCycle.js"
import { RoomPaint } from "../game/RoomPaint.js"
import { randomUUID } from "node:crypto"
import { WebSocket } from "ws"
import type { ExtendedWebSocket, GroundItemRecord, OutgoingMessage, PlayerData, Vector3 } from "../types.js"
import { logger } from "../utils/Logger.js"
import { CombatTracker } from "../game/CombatTracker.js"

/**
 * RoomManager centralizes all mutable state:
 *  - rooms:       roomId → (playerId → PlayerData)
 *  - roomSockets: roomId → (playerId → ExtendedWebSocket)
 *
 * All operations go through this class so no raw Maps
 * are ever touched outside of it.
 */
export class RoomManager {
  // A room name may be reused. Finite races belong to one lifetime of the room.
  private resumes = new Map<string, Map<string, Pick<PlayerData, "id" | "position" | "state">>>()
  readonly sessions = new Map<string,import("../game/PlayRoom.js").PlayRoom>()
  readonly days = new Map<string, RoomDayCycle>()
  readonly paint = new Map<string,RoomPaint>()
  private races = new Map<string, { session: string; finishers: Map<string, Map<string, number>> }>()
  private rooms       = new Map<string, Map<string, PlayerData>>()
  private roomSockets = new Map<string, Map<string, ExtendedWebSocket>>()
  private roomGroundItems = new Map<string, Map<string, GroundItemRecord>>()
  private roomGroundItemUids = new Map<string, Set<string>>()
  /** Server-side shots, hits and alive/dead state used for verified death data. */
  readonly combat = new CombatTracker()

  // ── Getters (lazy-init) ────────────────────────────────────────────────

  private getOrCreateRoom(roomId: string): Map<string, PlayerData> {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Map())
    return this.rooms.get(roomId)!
  }

  private getOrCreateSockets(roomId: string): Map<string, ExtendedWebSocket> {
    if (!this.roomSockets.has(roomId)) this.roomSockets.set(roomId, new Map())
    return this.roomSockets.get(roomId)!
  }

  private getOrCreateGroundItems(roomId: string): Map<string, GroundItemRecord> {
    if (!this.roomGroundItems.has(roomId)) this.roomGroundItems.set(roomId, new Map())
    return this.roomGroundItems.get(roomId)!
  }

  private getOrCreateGroundItemUids(roomId: string): Set<string> {
    if (!this.roomGroundItemUids.has(roomId)) this.roomGroundItemUids.set(roomId, new Set())
    return this.roomGroundItemUids.get(roomId)!
  }

  getPlayer(roomId: string, playerId: string): PlayerData | undefined {
    return this.rooms.get(roomId)?.get(playerId)
  }

  getSocket(roomId: string, playerId: string): ExtendedWebSocket | undefined {
    return this.roomSockets.get(roomId)?.get(playerId)
  }

  getRoomPlayers(roomId: string): PlayerData[] {
    return Array.from(this.rooms.get(roomId)?.values() ?? [], (player) => ({
      ...player,
      alive: !this.combat.isDead(roomId, player.id),
    }))
  }

  resetStage(roomId:string) {
    this.paint.set(roomId,new RoomPaint())
    this.races.get(roomId)?.finishers.clear()
    this.roomGroundItems.delete(roomId)
    this.roomGroundItemUids.delete(roomId)
    this.combat.removeRoom(roomId)
  }

  getRaceSession(roomId: string) {
    return this.races.get(roomId)?.session
  }

  recordFinish(roomId: string, circuitId: string, playerId: string) {
    const circuits = this.races.get(roomId)?.finishers
    if (!circuits) return
    let places = circuits.get(circuitId)
    if (!places) {
      places = new Map()
      circuits.set(circuitId, places)
    }
    if (!places.has(playerId)) places.set(playerId, places.size + 1)
    return places.get(playerId)
  }

  getRoomSize(roomId: string): number {
    return this.rooms.get(roomId)?.size ?? 0
  }

  getGroundItems(roomId: string): GroundItemRecord[] {
    return Array.from(this.roomGroundItems.get(roomId)?.values() ?? [])
  }

  getGroundItem(roomId: string, dropId: string): GroundItemRecord | undefined {
    return this.roomGroundItems.get(roomId)?.get(dropId)
  }

  addGroundItem(roomId: string, item: GroundItemRecord): boolean {
    const drops = this.getOrCreateGroundItems(roomId)
    const itemUids = this.getOrCreateGroundItemUids(roomId)

    if (drops.has(item.dropId)) return false
    if (item.itemUid && itemUids.has(item.itemUid)) return false

    drops.set(item.dropId, item)
    if (item.itemUid) itemUids.add(item.itemUid)
    return true
  }

  removeGroundItem(roomId: string, dropId: string): boolean {
    const drops = this.roomGroundItems.get(roomId)
    if (!drops) return false

    const item = drops.get(dropId)
    if (!item) return false

    drops.delete(dropId)
    if (item.itemUid) this.roomGroundItemUids.get(roomId)?.delete(item.itemUid)
    return true
  }

  updateGroundItemState(roomId: string, dropId: string, state: Record<string, unknown>, ownerId: string): boolean {
    const item = this.roomGroundItems.get(roomId)?.get(dropId)
    if (!item) return false

    item.state = state
    item.ownerId = ownerId
    item.updatedAt = Date.now()

    const position = state.position as Vector3 | undefined
    if (position) item.position = position

    return true
  }

  // ── Join / Leave ───────────────────────────────────────────────────────

  resume(roomId: string, token?: string) {
    const entries = this.resumes.get(roomId)
    if (!entries || !token) return
    const record = entries.get(token)
    if (!record || this.getSocket(roomId, record.id)) return
    entries.delete(token)
    return record
  }

  addPlayer(
    roomId: string,
    playerId: string,
    playerName: string,
    position: Vector3,
    ws: ExtendedWebSocket,
  ): void {
    const room    = this.getOrCreateRoom(roomId)
    const sockets = this.getOrCreateSockets(roomId)

    if (!room.size) {
      this.resumes.set(roomId, new Map())
      this.days.set(roomId, new RoomDayCycle(msg => this.broadcast(roomId, msg), () => {
        const session = this.sessions.get(roomId)
        return Array.from(room.values()).filter(p => !session || session.isReady(p.id)).map(p => {
          const seat = session?.seats.get(p.id)
          return { id:p.id, role:seat?.role || p.state?.roleId, team:seat?.team, position:p.position,
            alive:!this.combat.isDead(roomId,p.id) }
        })
      }))
    }
    if (!room.size) this.paint.set(roomId,new RoomPaint())
    if (!room.size) this.races.set(roomId, { session: randomUUID(), finishers: new Map() })
    room.set(playerId, {
      id: playerId,
      name: playerName,
      position,
      rotation: 0,
      state: {
        modelType: "skin",
        isMoving: false,
        isCrouching: false,
        isAttacking: false,
        isGrounded: true,
        verticalVelocity: 0,
        action: "Idle",
      },
    })

    sockets.set(playerId, ws)
    logger.info(`Room:${roomId}`, `Player added: ${playerId} as "${playerName}" (total: ${room.size})`)
  }

  /**
   * Returns true if the room was deleted (was empty after removal).
   */
  removePlayer(roomId: string, playerId: string): boolean {
    const room    = this.rooms.get(roomId)
    const sockets = this.roomSockets.get(roomId)

    const token = sockets?.get(playerId)?.resumeToken
    const player = room?.get(playerId)
    const entries = this.resumes.get(roomId)
    if (token && player && entries) {
      if (entries.size >= 512) entries.delete(entries.keys().next().value!)
      entries.set(token, { id: player.id, position: player.position, state: player.state })
    }
    room?.delete(playerId)
    sockets?.delete(playerId)
    this.combat.removePlayer(roomId, playerId)
    this.sessions.get(roomId)?.leave(playerId)

    if (room?.size === 0) {
      this.rooms.delete(roomId)
      this.days.get(roomId)?.dispose()
      this.days.delete(roomId)
      this.sessions.delete(roomId)
      this.resumes.delete(roomId)
      this.paint.delete(roomId)
      this.races.delete(roomId)
      this.roomSockets.delete(roomId)
      this.roomGroundItems.delete(roomId)
      this.roomGroundItemUids.delete(roomId)
      this.combat.removeRoom(roomId)
      logger.info(`Room:${roomId}`, "Room closed (empty)")
      return true
    }

    return false
  }

  updatePlayer(
    roomId: string,
    playerId: string,
    patch: Partial<Pick<PlayerData, "position" | "rotation" | "state">>,
  ): boolean {
    const player = this.rooms.get(roomId)?.get(playerId)
    if (!player) return false
    Object.assign(player, patch)
    return true
  }

  // ── Messaging ──────────────────────────────────────────────────────────

  send(ws: ExtendedWebSocket, message: OutgoingMessage): void {
    if (ws.readyState !== WebSocket.OPEN) return
    ws.send(JSON.stringify(message))
  }

  sendToPlayer(roomId: string, playerId: string, message: OutgoingMessage): boolean {
    const ws = this.getSocket(roomId, playerId)
    if (!ws) return false
    this.send(ws, message)
    return true
  }

  broadcast(
    roomId: string,
    message: OutgoingMessage,
    excludeId: string | null = null,
  ): void {
    const sockets = this.roomSockets.get(roomId)
    if (!sockets) return

    if (message.type === "daySignal" && message.action === "return") {
      for (const [id, position] of message.points ?? []) {
        if (position) this.updatePlayer(roomId, id, { position })
      }
    }
    const payload = JSON.stringify(message)
    for (const [id, client] of sockets) {
      if (client.matchHidden && (message.type === "daySignal" || message.type === "dayState" ||
        message.type === "playerUpdate" || message.type === "playerShoot" ||
        message.type === "playerAction" && message.actionType === "spawn-effect")) continue
      if (id !== excludeId && client.readyState === WebSocket.OPEN) {
        client.send(payload)
      }
    }
  }

  // ── Diagnostics ────────────────────────────────────────────────────────

  stats(): { rooms: number; players: number } {
    let players = 0
    for (const room of this.rooms.values()) players += room.size
    return { rooms: this.rooms.size, players }
  }
}
