import { RoomPaint } from "../game/RoomPaint.js"
import { randomUUID } from "node:crypto"
import { WebSocket } from "ws"
import type { ExtendedWebSocket, GroundItemRecord, OutgoingMessage, PlayerData, Vector3 } from "../types.js"
import { logger } from "../utils/Logger.js"
import { CombatTracker } from "../game/CombatTracker.js"
import { ActorRoom } from "../game/ActorRoom.js"
import { MatchTracker, type MatchConfig, type MatchSnapshot } from "../game/MatchTracker.js"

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
  readonly paint = new Map<string,RoomPaint>()
  private races = new Map<string, { session: string; finishers: Map<string, Map<string, number>> }>()
  private rooms       = new Map<string, Map<string, PlayerData>>()
  private roomSockets = new Map<string, Map<string, ExtendedWebSocket>>()
  private roomGroundItems = new Map<string, Map<string, GroundItemRecord>>()
  private roomGroundItemUids = new Map<string, Set<string>>()
  /** Server-side shots, hits and alive/dead state used for verified death data. */
  readonly combat = new CombatTracker()
  private matches = new Map<string, MatchTracker>()
  private actorRooms = new Map<string, ActorRoom>()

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

  private match(roomId: string): MatchTracker {
    let match = this.matches.get(roomId)
    if (!match) { match = new MatchTracker(); this.matches.set(roomId, match) }
    return match
  }

  /** The room's characters. Exists while someone is playing with them. */
  actors(roomId: string): ActorRoom {
    let actors = this.actorRooms.get(roomId)
    if (!actors) {
      actors = new ActorRoom({
        send: (playerId, op) => { this.sendToPlayer(roomId, playerId, { type: "actor", ...op }) },
        playing: (playerId) => !!this.getPlayer(roomId, playerId) && !this.combat.isDead(roomId, playerId),
        position: (playerId) => this.getPlayer(roomId, playerId)?.position ?? null,
      })
      this.actorRooms.set(roomId, actors)
    }
    return actors
  }

  configureMatch(roomId: string, config: MatchConfig | null): MatchSnapshot | null {
    return this.match(roomId).configure(config)
  }

  getMatchSnapshot(roomId: string): MatchSnapshot | null {
    const match = this.matches.get(roomId)
    return match?.isActive ? match.snapshot() : null
  }

  recordMatchKill(roomId: string, killerId: string | null, victimId: string): MatchSnapshot | null {
    return this.matches.get(roomId)?.recordKill(killerId, victimId) ?? null
  }

  tickMatches(): void {
    for (const actors of this.actorRooms.values()) actors.sweep()
    for (const [roomId, match] of this.matches) {
      const update = match.tick()
      if (update) this.broadcast(roomId, update, null)
    }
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

  addPlayer(
    roomId: string,
    playerId: string,
    playerName: string,
    position: Vector3,
    ws: ExtendedWebSocket,
  ): void {
    const room    = this.getOrCreateRoom(roomId)
    const sockets = this.getOrCreateSockets(roomId)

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

    room?.delete(playerId)
    sockets?.delete(playerId)
    this.combat.removePlayer(roomId, playerId)
    const actors = this.actorRooms.get(roomId)
    actors?.leave(playerId)
    if (actors?.size === 0) this.actorRooms.delete(roomId)

    if (room?.size === 0) {
      this.rooms.delete(roomId)
      this.paint.delete(roomId)
      this.races.delete(roomId)
      this.roomSockets.delete(roomId)
      this.roomGroundItems.delete(roomId)
      this.roomGroundItemUids.delete(roomId)
      this.combat.removeRoom(roomId)
      this.matches.delete(roomId)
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

    const payload = JSON.stringify(message)
    for (const [id, client] of sockets) {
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
