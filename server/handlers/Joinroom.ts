import type { RoomManager } from "../managers/RoomManager.js"
import type { ExtendedWebSocket, JoinRoomMessage } from "../types.js"
import { logger } from "../utils/Logger.js"
import { sanitizeLabel, sanitizePlayerName } from "../game/deathSchema.js"
import { validateMatchConfig } from "../game/MatchTracker.js"
import { getSavedMapMatchConfig } from "../services/MapService.js"

function generatePlayerId(): string {
  return "player_" + Math.random().toString(36).substring(2, 9)
}

function randomSpawn() {
  return {
    x: Math.random() * 10 - 5,
    y: 0,
    z: Math.random() * 10 - 5,
  }
}

export async function handleJoinRoom(
  ws: ExtendedWebSocket,
  message: JoinRoomMessage,
  room: RoomManager,
  loadSavedMatchConfig: (mapIdentifier: string) => Promise<unknown> = getSavedMapMatchConfig,
): Promise<void> {
  const roomId    = sanitizeLabel(message.roomId, 64) ?? "lobby"
  const playerId  = generatePlayerId()
  const playerName = sanitizePlayerName(message.playerName, playerId.slice(-4))
  const position  = randomSpawn()

  ws.editor = message.editor === true
  ws.playerId = playerId
  ws.roomId   = roomId

  // Snapshot existing players BEFORE adding the new one
  const existingPlayers = room.getRoomPlayers(roomId)
  const groundItems = room.getGroundItems(roomId)

  room.addPlayer(roomId, playerId, playerName, position, ws)

  if (existingPlayers.length === 0) {
    try {
      const matchConfig = validateMatchConfig(await loadSavedMatchConfig(roomId))
      const matchUpdate = room.configureMatch(roomId, matchConfig)
      if (matchUpdate) room.broadcast(roomId, matchUpdate, playerId)
    } catch (error) {
      logger.warn(`Room:${roomId}`, "Saved map match configuration ignored (invalid or unavailable)")
    }
  }

  // 1. Welcome the newcomer
  room.send(ws, { type: "welcome", playerId, playerName, raceSession: room.getRaceSession(roomId), circuitTestSessions: true })

  room.paint?.get(roomId)?.snapshot(m=>room.send(ws,m))

  // 2. Send them the current game state
  if (existingPlayers.length > 0) {
    room.send(ws, { type: "gameState", players: existingPlayers })

    // 3. Ask first peer to sync the map to the newcomer
    const firstPeerId = existingPlayers[0]!.id
    const sent = room.sendToPlayer(roomId, firstPeerId, {
      type:     "requestMapSync",
      targetId: playerId,
    })
    if (sent) logger.info(`Room:${roomId}`, `Map sync requested from ${firstPeerId} for ${playerId}`)
  }

  if (groundItems.length > 0) {
    room.send(ws, { type: "groundItemsSync", items: groundItems })
    logger.info(`Room:${roomId}`, `Ground item sync sent to ${playerId} (${groundItems.length})`)
  }

  const match = room.getMatchSnapshot(roomId)
  if (match) room.send(ws, match)

  // 4. Notify everyone else
  room.broadcast(roomId, {
    type:     "playerJoined",
    playerId,
    name:     playerName,
    position,
    rotation: 0,
  }, playerId)

  logger.info(`Room:${roomId}`, `Room size: ${room.getRoomSize(roomId)}`)
}
