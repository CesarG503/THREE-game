import { randomUUID } from "node:crypto"
import type { RoomManager } from "../managers/RoomManager.js"
import type { ExtendedWebSocket, JoinRoomMessage } from "../types.js"
import { logger } from "../utils/Logger.js"
import { sanitizeLabel, sanitizePlayerName } from "../game/deathSchema.js"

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

export function handleJoinRoom(
  ws: ExtendedWebSocket,
  message: JoinRoomMessage,
  room: RoomManager,
): void {
  const roomId    = sanitizeLabel(message.roomId, 64) ?? "lobby"
  if (ws.playerId && ws.roomId) return
  const resume = room.resume?.(roomId, message.resumeToken)
  const playerId  = resume?.id ?? generatePlayerId()
  ws.resumeToken = randomUUID()
  const playerName = sanitizePlayerName(message.playerName, playerId.slice(-4))
  const position  = resume?.position ?? randomSpawn()

  ws.editor = message.editor === true
  ws.playerId = playerId
  ws.roomId   = roomId

  // Snapshot existing players BEFORE adding the new one
  const existingPlayers = room.getRoomPlayers(roomId)
  const groundItems = room.getGroundItems(roomId)

  const dayState = room.days?.get(roomId)?.snapshot()
  room.addPlayer(roomId, playerId, playerName, position, ws)

  if (resume) room.updatePlayer(roomId, playerId, { state: resume.state })

  // 1. Welcome the newcomer
  room.send(ws, {
    type: "welcome", playerId, playerName, raceSession: room.getRaceSession(roomId), circuitTestSessions: true,
    resumePosition: resume?.position, resumeToken: ws.resumeToken, daySync: true, matchSync: true, flowVersion: 2, serverTime: Date.now(), dayState,
  })

  room.paint?.get(roomId)?.snapshot(m=>room.send(ws,m))

  // 2. Send them the current game state
  if (existingPlayers.length > 0) {
    room.send(ws, { type: "gameState", players: existingPlayers })

    // 3. Prefer an editor to sync the map to the newcomer
    const firstPeerId = existingPlayers.find(p => room.getSocket?.(roomId, p.id)?.editor)?.id ?? existingPlayers[0]!.id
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
