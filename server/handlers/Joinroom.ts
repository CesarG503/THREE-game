import { lobbyRoom } from "./EditorSpace.js"
import { PlayRoom } from "../game/PlayRoom.js"
import { validRules } from "../shared/playRoom.js"
import { randomUUID } from "node:crypto"
import type { RoomManager } from "../managers/RoomManager.js"
import type { ExtendedWebSocket, JoinRoomMessage } from "../types.js"
import { logger } from "../utils/Logger.js"
import { sanitizeLabel, sanitizePlayerName } from "../game/deathSchema.js"
import { validateMatchConfig } from "../game/MatchTracker.js"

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
  loadSavedMatchConfig?: (mapIdentifier: string) => Promise<unknown>,
): Promise<void> {
  const key = sanitizeLabel(message.roomId, 64) ?? "lobby"
  let roomId = message.play ? "<Play>"+key : key
  if (ws.playerId && ws.roomId) return
  if(message.editor===true && !message.play){
    ws.editorRoot=key
    if(message.editingLobby)roomId=lobbyRoom(key)
  }
  let resume = room.resume?.(roomId, message.resumeToken)
  let session = room.sessions?.get(roomId)
  if (message.play) {
    if (!resume && message.resumeToken && session?.matches) {
      for (const match of session.matches) {
        const record=room.resume(match.id,message.resumeToken)
        if (!record) continue
        roomId=match.id
        session=match
        resume=record
        break
      }
    }
    const reason = !validRules(message.play) ? "Configuración de sala inválida." :
      session?.canJoin(message.play.version,resume?.id)
    if (reason) {
      room.send(ws,{type:"playDenied",reason})
      ws.close(4001,reason)
      return
    }
    if (!session) {
      session = new PlayRoom(room,roomId,message.play)
      room.sessions.set(roomId,session)
    }
  }
  const playerId  = resume?.id ?? generatePlayerId()
  ws.resumeToken = randomUUID()
  const playerName = sanitizePlayerName(message.playerName, playerId.slice(-4))
  const position  = resume?.position ?? randomSpawn()

  ws.editor = !session && message.editor === true
  ws.playerId = playerId
  ws.roomId   = roomId
  ws.mapKey   = key

  // Snapshot existing players BEFORE adding the new one
  const existingPlayers = room.getRoomPlayers(roomId)
  const groundItems = room.getGroundItems(roomId)

  const dayState = session ? undefined : room.days?.get(roomId)?.snapshot(Date.now(), playerId)
  room.addPlayer(roomId, playerId, playerName, position, ws)

  // Somebody may have taken the seat meanwhile: whoever comes back is then on foot.
  if (resume) room.updatePlayer(roomId, playerId, { state: room.claimSeat?.(roomId, playerId, resume.state?.motorbike) === false ? { ...resume.state, motorbike: null } : resume.state })

  // 1. Welcome the newcomer
  room.send(ws, {
    type: "welcome", playerId, playerName, raceSession: room.getRaceSession(roomId), circuitTestSessions: true,
    resumePosition: resume?.position, resumeToken: ws.resumeToken, daySync: true, matchSync: true, flowVersion: 8, serverTime: Date.now(), dayState,
  })

  session?.join(playerId,resume?.position)
  if (resume?.state?.motorbike && !room.getPlayer?.(roomId, playerId)?.state?.motorbike) room.claimSeat?.(roomId, playerId, null)
  room.paint?.get(roomId)?.snapshot(m=>room.send(ws,m))
  room.sendSeats?.(roomId, playerId)
  // Whoever edits takes the map as it is saved, not as somebody left it while playing.
  if (!ws.editor) room.sendVehicles?.(roomId, playerId)

  // 2. Send them the current game state
  if (existingPlayers.length > 0) {
    room.send(ws, { type: "gameState", players: existingPlayers })
  }

  // 3. Prefer an editor to sync the map to the newcomer
  if (!session) {
    const other=roomId===key?lobbyRoom(key):key
    const peer=existingPlayers.find(p=>room.getSocket?.(roomId,p.id)?.editor) ??
        (ws.editorRoot?room.getRoomPlayers(other).find(p=>room.getSocket(other,p.id)?.editor):undefined) ?? existingPlayers[0]
    if(peer){
      const firstPeerId=peer.id
      const source=existingPlayers.includes(peer)?roomId:other
      const sent = room.sendToPlayer(source, firstPeerId, {
        type:     "requestMapSync",
        targetId: playerId,
      })
      if (sent) logger.info(`Room:${roomId}`, `Map sync requested from ${firstPeerId} for ${playerId}`)
    }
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
    position: session ? room.getPlayer(roomId,playerId)!.position : position,
    rotation: 0,
  }, playerId)

  // Register the seat and send welcome synchronously, even on maps whose
  // optional scoreboard must be read from storage.
  if (!existingPlayers.length && !session?.parent && loadSavedMatchConfig) {
    try {
      const matchConfig = validateMatchConfig(await loadSavedMatchConfig(key))
      if (session) {
        if (room.sessions.get(roomId) === session) session.setScoring(matchConfig)
        return
      }
      if (ws.roomId !== roomId || !room.getPlayer(roomId, playerId)) return
      const matchUpdate = room.configureMatch(roomId, matchConfig)
      if (matchUpdate) room.broadcast(roomId, matchUpdate, playerId)
    } catch {
      logger.warn(`Room:${roomId}`, "Saved map match configuration ignored (invalid or unavailable)")
    }
  }
  const match = room.getMatchSnapshot?.(roomId)
  if (match) room.send(ws, match)

  logger.info(`Room:${roomId}`, `Room size: ${room.getRoomSize(roomId)}`)
}
