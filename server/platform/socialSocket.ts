import type { WebSocket } from "ws"
import { getUserBySessionToken } from "../services/AuthService.js"
import { presenceHub } from "./PresenceHub.js"
import { snapshot } from "./SocialService.js"

export function attachSocialSocket(ws: WebSocket) {
  let userId: string | null = null
  let token = ""
  let authenticating = false
  let alive = true
  // 4408, not 4401: a slow page is not an expired session, so the client tries again.
  const authTimer = setTimeout(() => ws.close(4408, "Tardó en identificarse"), 15000)
  const heartbeat = setInterval(() => {
    try { if (!alive) return ws.terminate(); alive = false; ws.ping() } catch { ws.terminate() }
  }, 30000)
  const revalidate = setInterval(() => {
    if (!userId) return
    void getUserBySessionToken(token).then((user) => { if (!user || user.id !== userId) ws.close(4401, "Entrá a tu cuenta") }).catch(() => ws.close(4401, "Entrá a tu cuenta"))
  }, 300000)
  ws.on("pong", () => { alive = true })
  ws.on("error", () => {})
  ws.on("close", () => { clearTimeout(authTimer); clearInterval(heartbeat); clearInterval(revalidate); if (userId) presenceHub.disconnect(userId, ws) })
  ws.on("message", (data) => {
    void (async () => {
      if (Buffer.byteLength(data.toString()) > 4096) return ws.close(1009)
      let message: { type?: unknown; token?: unknown }
      try { message = JSON.parse(data.toString()) } catch { return ws.close(1007) }
      if (!userId) {
        if (authenticating || message?.type !== "auth" || typeof message.token !== "string") return ws.close(4401, "Entrá a tu cuenta")
        authenticating = true
        clearTimeout(authTimer)
        token = message.token
        const user = await getUserBySessionToken(token)
        if (!user || presenceHub.socketCount(user.id) >= 8 || ws.readyState !== 1) return ws.close(4401, "Entrá a tu cuenta")
        const data = await snapshot(user.id)
        if (ws.readyState !== 1 || presenceHub.socketCount(user.id) >= 8) return ws.close(4401, "Entrá a tu cuenta")
        userId = user.id
        presenceHub.connect(userId, ws)
        ws.send(JSON.stringify({ type: "ready", snapshot: data }))
      } else if (message?.type === "ping") ws.send(JSON.stringify({ type: "pong" }))
    })().catch(() => { try { ws.close(1011) } catch {} })
  })
}
