import { RoomDayCycle } from "../game/RoomDayCycle.js"
import { RoomPaint } from "../game/RoomPaint.js"
import { randomUUID } from "node:crypto"
import { WebSocket } from "ws"
import type { ExtendedWebSocket, GroundItemRecord, OutgoingMessage, PlayerData, Vector3 } from "../types.js"
import { logger } from "../utils/Logger.js"
import { CombatTracker } from "../game/CombatTracker.js"
import { VehicleSeats, type SeatClaim } from "../game/VehicleSeats.js"
import { VehicleMemory } from "../game/VehicleMemory.js"
import { ActorRoom } from "../game/ActorRoom.js"
import { MatchTracker, type MatchConfig, type MatchSnapshot } from "../game/MatchTracker.js"

function initialPlayerState(): PlayerData["state"] {
  return {
    modelType: "skin",
    isMoving: false,
    isCrouching: false,
    isAttacking: false,
    isGrounded: true,
    verticalVelocity: 0,
    action: "Idle",
  }
}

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
  private matches = new Map<string, MatchTracker>()
  private actorRooms = new Map<string, ActorRoom>()
  private vehicleSeats = new Map<string, VehicleSeats>()
  private vehicleMemory = new Map<string, VehicleMemory>()

  /** Decides who sits where. False: that seat belongs to somebody else and the claim must not reach the others. */
  claimSeat(roomId: string, playerId: string, state: SeatClaim | null | undefined): boolean {
    let seats = this.vehicleSeats.get(roomId)
    if (!seats) {
      if (!state || !this.rooms.has(roomId)) return true
      this.vehicleSeats.set(roomId, seats = new VehicleSeats())
    }
    const { ok, changed, answer } = seats.claim(playerId, state)
    if (changed) this.broadcast(roomId, { type: "vehicleSeats", vehicles: seats.snapshot() }, answer ? playerId : null)
    if (answer) this.sendToPlayer(roomId, playerId, { type: "vehicleSeats", vehicles: seats.snapshot(), answer })
    return ok
  }
  mayMoveVehicle(roomId: string, playerId: string, uuid: string) { return this.vehicleSeats.get(roomId)?.mayMove(playerId, uuid) ?? true }
  seatOf(roomId: string, playerId: string) { return this.vehicleSeats.get(roomId)?.vehicleOf(playerId) }
  /** What the room knows of the vehicles nobody drives, for whoever arrives later. */
  vehiclesOf(roomId: string) {
    let memory = this.vehicleMemory.get(roomId)
    if (!memory) this.vehicleMemory.set(roomId, memory = new VehicleMemory())
    return memory
  }
  sendVehicles(roomId: string, playerId: string) {
    const driven = this.vehicleSeats.get(roomId)?.snapshot() ?? {}
    for (const told of this.vehicleMemory.get(roomId)?.tell((uuid) => !!driven[uuid]?.driver) ?? [])
      this.sendToPlayer(roomId, playerId, { type: "playerAction", playerId: "", ...told })
  }
  sendSeats(roomId: string, playerId: string) {
    this.sendToPlayer(roomId, playerId, { type: "vehicleSeats", vehicles: this.vehicleSeats.get(roomId)?.snapshot() ?? {} })
  }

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
    this.vehicleMemory.delete(roomId)
    if(this.vehicleSeats.delete(roomId))this.broadcast(roomId,{type:"vehicleSeats",vehicles:{}})
    this.matches.delete(roomId)
    this.actorRooms.delete(roomId)
    this.paint.set(roomId,new RoomPaint())
    this.races.set(roomId, { session: randomUUID(), finishers: new Map() })
    this.resumes.get(roomId)?.clear()
    for(const player of this.rooms.get(roomId)?.values()??[]) {
      player.state=initialPlayerState()
      player.rotation=0
    }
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

  // The platform identifies a map by name, while Play routes each party to a separate room.
  playingOnMap(key: string) {
    const root = "<Play>" + key
    let count = this.getRoomSize(root)
    for (const match of this.sessions.get(root)?.matches ?? []) count += this.getRoomSize(match.id)
    for (const ws of this.roomSockets.get(key)?.values() ?? []) if (!ws.editor) count++
    return count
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
        mayTell: (playerId, uuid) => this.vehicleSeats.get(roomId)?.mayTell(playerId, uuid) ?? true,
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

    if (!this.days.has(roomId)) {
      this.resumes.set(roomId, new Map())
      this.days.set(roomId, new RoomDayCycle(msg => {
        this.broadcast(roomId, msg)
        if (msg.type==="dayState" && msg.status==="finished" && !msg.patch?.error && !msg.flow?.error) {
          this.sessions.get(roomId)?.finished()
        }
      }, () => {
        const session = this.sessions.get(roomId)
        return Array.from(room.values()).filter(p => !session || session.isReady(p.id)).map(p => {
          const seat = session?.seats.get(p.id)
          return { id:p.id, role:seat?.role || p.state?.roleId, team:seat?.team, position:p.position,
            alive:!this.combat.isDead(roomId,p.id) }
        })
      },true,{grid:()=>this.paint.get(roomId)?.grid, changed:patch=>this.broadcast(roomId,patch)}))
    }
    if (!room.size) this.paint.set(roomId,new RoomPaint())
    if (!room.size) this.races.set(roomId, { session: randomUUID(), finishers: new Map() })
    room.set(playerId, {
      id: playerId,
      name: playerName,
      position,
      rotation: 0,
      state: initialPlayerState(),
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
    // Whoever loses the connection at the wheel never gets to say where the vehicle stayed.
    const driven = player?.state.motorbike
    if (driven && (driven.seat ?? "driver") === "driver" && this.seatOf(roomId, playerId) === driven.uuid) this.vehiclesOf(roomId).left({ ...driven, speed: 0, verticalSpeed: 0 })
    this.claimSeat(roomId, playerId, null)
    this.combat.removePlayer(roomId, playerId)
    this.sessions.get(roomId)?.leave(playerId)
    const actors = this.actorRooms.get(roomId)
    actors?.leave(playerId)
    if (actors?.size === 0) this.actorRooms.delete(roomId)

    return this.closeIfEmpty(roomId)
  }

  closeIfEmpty(roomId:string) {
    if (this.rooms.get(roomId)?.size === 0 && !this.sessions.get(roomId)?.matches.size) {
      this.rooms.delete(roomId)
      this.days.get(roomId)?.dispose()
      this.days.delete(roomId)
      this.sessions.delete(roomId)
      this.resumes.delete(roomId)
      this.vehicleSeats.delete(roomId)
      this.vehicleMemory.delete(roomId)
      this.paint.delete(roomId)
      this.races.delete(roomId)
      this.roomSockets.delete(roomId)
      this.roomGroundItems.delete(roomId)
      this.roomGroundItemUids.delete(roomId)
      this.combat.removeRoom(roomId)
      this.matches.delete(roomId)
      this.actorRooms.delete(roomId)
      logger.info(`Room:${roomId}`, "Room closed (empty)")
      return true
    }

    return false
  }

  // Transfer the live sockets as a batch. All routing (including chat,
  // projectiles and snapshots) follows ws.roomId on the next message.
  moveParty(from:string,to:string,ids:string[]) {
    const players=this.rooms.get(from)!
    const sockets=this.roomSockets.get(from)!
    const party=ids.map(id=>({id,name:players.get(id)!.name,ws:sockets.get(id)!}))
    for(const {id,name,ws} of party) {
      players.delete(id)
      sockets.delete(id)
      this.claimSeat(from,id,null)
      this.combat.removePlayer(from,id)
      this.actorRooms.get(from)?.leave(id)
      ws.roomId=to
      this.addPlayer(to,id,name,{x:0,y:0,z:0},ws)
    }
    if (!this.actorRooms.get(from)?.size) this.actorRooms.delete(from)
    for(const {id} of party) this.broadcast(from,{type:"playerLeft",playerId:id})
  }

  syncParty(roomId:string,ids:string[]) {
    const party=new Set(ids)
    const players=this.getRoomPlayers(roomId)
    const joined=players.filter(p=>party.has(p.id))
    for(const player of players) {
      if (party.has(player.id)) {
        this.sendToPlayer(roomId,player.id,{type:"gameState",players})
        this.sendSeats(roomId,player.id)
        const ws=this.getSocket(roomId,player.id)!
        this.paint.get(roomId)?.snapshot(msg=>this.send(ws,msg))
        const items=this.getGroundItems(roomId)
        if(items.length) this.send(ws,{type:"groundItemsSync",items})
      } else {
        this.sendToPlayer(roomId,player.id,{type:"gameState",players:joined})
      }
    }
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
    editorsOnly = false,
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
      if (editorsOnly && !client.editor) continue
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
