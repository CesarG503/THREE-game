import "dotenv/config"

// WebSocket Server – Multiplayer Game
// Run with: node dist/index.js  (or: tsx src/index.ts)

import { createServer } from "node:http"
import { WebSocketServer } from "ws"
import type { ExtendedWebSocket, IncomingMessage, JoinRoomMessage } from "./types.js"
import { RoomManager }    from "./managers/RoomManager.js"
import { MessageRouter }  from "./handlers/MessageRouter.js"
import { registerHandlers } from "./handlers/Handlers.js"
import { getSavedMapMatchConfig } from "./services/MapService.js"
import { handleJoinRoom } from "./handlers/Joinroom.js"
import { buildContext }   from "./middleware/Session.js"
import { logger }         from "./utils/Logger.js"
import { connectRedis, disconnectRedis } from "./cache/redis.js"
import { prisma } from "./db/prisma.js"
import { handleHttpRequest, isAllowedBrowserOrigin } from "./http/ApiServer.js"
import { getUserBySessionToken } from "./services/AuthService.js"
import { addIncludedMaps } from "./services/IncludedMaps.js"
import { sanitizeLabel } from "./game/deathSchema.js"
import { decideRoomJoin, findRoomMap, type RoomMap } from "./platform/roomAccess.js"
import { presenceHub } from "./platform/PresenceHub.js"
import { attachSocialSocket } from "./platform/socialSocket.js"
import { playLog } from "./platform/PlayLog.js"
import { catalog } from "./platform/CatalogService.js"
import { telemetry } from "./platform/TelemetryService.js"
import type { JoinRejection } from "./shared/platformContract.js"

// ── Bootstrap ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 8085
const HOST = process.env.API_HOST?.trim() || "127.0.0.1"

const roomManager = new RoomManager()
setInterval(() => roomManager.tickMatches(), 1000)

const router = new MessageRouter()
registerHandlers(router)

logger.info("Server", `Registered handlers: ${router.registeredTypes().join(", ")}`)
void connectRedis()

// ── Platform: who is where, play history and counters ──────────────────────
presenceHub.roomSize = (roomId) => roomManager.playingOnMap(roomId)
catalog.playersIn = (slug, id) => roomManager.playingOnMap(slug) + (slug === id ? 0 : roomManager.playingOnMap(id))
void playLog.closeOrphans().catch((err) => logger.warn("PlayLog", "Could not close matches left open", err))
telemetry.start()

// ── HTTP + WebSocket Server ────────────────────────────────────────────────

const httpServer = createServer((req, res) => {
  void handleHttpRequest(req, res)
})

const wss = new WebSocketServer({ noServer: true })
const socialWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 })
socialWss.on("connection", (ws) => attachSocialSocket(ws))

// The existing root WebSocket URL remains supported. `/ws` is the same-origin
// route used by the Vite proxy and by deployments with a reverse proxy.
httpServer.on("upgrade", (req, socket, head) => {
	const pathname = (req.url ?? "/").split("?", 1)[0]
	const origin = req.headers.origin
	const target = pathname === "/ws/social" ? socialWss : pathname === "/" || pathname === "/ws" ? wss : null
	if (!target || (origin && !isAllowedBrowserOrigin(origin))) {
		socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
		socket.destroy()
		return
	}
	target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req))
})

httpServer.on("listening", () => {
	logger.info("Server", `WebSocket server running on ws://${HOST}:${PORT}`)
	logger.info("Server", `HTTP API running on http://${HOST}:${PORT}/api`)
})

/** Checks who may enter before the room gives away anything. Fails closed: with no answer from the database, nobody enters. */
async function admit(ws: ExtendedWebSocket, message: JoinRoomMessage): Promise<void> {
  // One socket is one player: a second join would leave the first one in the room forever.
  if (ws.playerId || ws.joining) return
  ws.joining = true
  try {
    const roomId = sanitizeLabel(message.roomId, 64) ?? "lobby"
    let map: RoomMap | null = null
    let userId: string | null = null
    try {
      const token = typeof message.token === "string" ? message.token : ""
      ;[map, userId] = await Promise.all([
        findRoomMap(roomId),
        // An expired session plays as a guest: it only loses what a guest cannot open.
        token ? getUserBySessionToken(token).then((user) => user?.id ?? null).catch(() => null) : null,
      ])
    } catch (err) {
      logger.warn(`Room:${roomId}`, "Join refused: room access could not be checked", err)
      return reject(ws, "unavailable")
    }
    if (ws.readyState !== ws.OPEN) return
    // Read the size only now: nothing awaits between this check and entering the room.
    const rejection = decideRoomJoin(map, userId, message.play ? roomManager.playingOnMap(roomId) : roomManager.getRoomSize(roomId))
    if (rejection) return reject(ws, rejection)

    const joined = handleJoinRoom(ws, message, roomManager, map ? getSavedMapMatchConfig : undefined)
    const { playerId } = ws
    if (playerId) {
      ws.userId = userId
      if (map && !ws.editor) playLog.enter({ roomId, map, playerId, userId })
      if (userId) presenceHub.enterRoom(userId, playerId, roomId, map, ws.editor === true)
    }
    await joined
  } finally {
    ws.joining = false
  }
}

function reject(ws: ExtendedWebSocket, reason: JoinRejection): void {
  roomManager.send(ws, { type: "joinRejected", reason })
  ws.close(4403, reason)
}

wss.on("connection", (ws: ExtendedWebSocket) => {

  ws.on("message", async (data) => {
    let message: IncomingMessage

    // ── Parse ────────────────────────────────────────────────────────────
    try {
      message = JSON.parse(data.toString()) as IncomingMessage
    } catch {
      logger.warn("Server", "Malformed JSON received — dropped")
      return
    }

    // ── joinRoom bypasses session middleware ──────────────────────────────
    if (message.type === "joinRoom") {
      await admit(ws, message)
      return
    }

    // ── All other messages go through session guard + router ─────────────
    const ctx = buildContext(ws, message, roomManager)
    if (!ctx) return

    await router.dispatch(ctx, message)
  })

  ws.on("close", () => {
    const { playerId, roomId } = ws
    if (!playerId || !roomId) return

    logger.info(`Room:${roomId}`, `Player disconnected: ${playerId}`)

    const roomDeleted = roomManager.removePlayer(roomId, playerId)
    if (!ws.editor) playLog.leave(ws.mapKey ?? roomId, playerId)
    if (ws.userId) presenceHub.leaveRoom(ws.userId, playerId)

    if (!roomDeleted) {
      roomManager.broadcast(roomId, { type: "playerLeft", playerId })
    }
  })

  ws.on("error", (err) => {
    logger.error("Server", "WebSocket error", err)
  })
})

// ── Optional: periodic stats ───────────────────────────────────────────────
if (process.env.LOG_STATS === "true") {
  setInterval(() => {
    logger.debug("Stats", "Server stats", roomManager.stats())
  }, 30_000)
}

httpServer.listen(PORT, HOST)
void addIncludedMaps()

let stopping = false
async function shutdown(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  logger.info("Server", `Received ${signal}; shutting down`)
  wss.close()
  socialWss.close()
  httpServer.close()
  // Closing the sockets records when each person left; both steps have their own time limit.
  for (const ws of wss.clients) ws.terminate()
  for (const ws of socialWss.clients) ws.terminate()
  await new Promise((resolve) => setTimeout(resolve, 50))
  await Promise.race([
    Promise.allSettled([playLog.flush(), telemetry.stop()]),
    new Promise((resolve) => setTimeout(resolve, 4_000)),
  ])
  await disconnectRedis()
  await prisma.$disconnect()
  process.exit(0)
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))
