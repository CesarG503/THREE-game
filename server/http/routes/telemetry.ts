import type { PlatformRoute } from "../platformRoutes.js"
import { prisma } from "../../db/prisma.js"
import { AuthError } from "../../services/AuthService.js"
import { TELEMETRY_LIMITS } from "../../shared/platformContract.js"
import { telemetry } from "../../platform/TelemetryService.js"
import { engineHealth, insights, period } from "../../platform/InsightsService.js"
import { requireModerator } from "../../platform/ReportService.js"

export const telemetryRoute: PlatformRoute = async (ctx) => {
  if (ctx.path === "/telemetry" && ctx.method === "POST") {
    const body = await ctx.body(TELEMETRY_LIMITS.maxBytes)
    if (process.env.TELEMETRY_ENABLED === "false") { ctx.json(202, { accepted: 0 }); return true }
    const token = /^Bearer\s+(.+)$/i.exec(ctx.req.headers.authorization ?? "")?.[1]?.trim()
    const session = token ? await prisma.userSession.findFirst({ where: { token, expiresAt: { gt: new Date() } }, select: { id: true } }) : null
    const result = await telemetry.accept(body, session ? `session:${session.id}` : `remote:${ctx.req.socket.remoteAddress ?? "unknown"}`)
    ctx.json(202, result)
    return true
  }
  const match = /^\/insights\/([^/]+)$/.exec(ctx.path)
  if (match && ctx.method === "GET") {
    const user = await ctx.requireUser()
    const raw = ctx.url.searchParams.get("version")
    if (raw !== null && !/^[1-9]\d*$/.test(raw)) throw new AuthError(400, "Versión inválida")
    ctx.json(200, await insights(user.id, decodeURIComponent(match[1]!), period(ctx.url.searchParams.get("days")), raw === null ? null : Number(raw)))
    return true
  }
  if (ctx.path === "/engine-health" && ctx.method === "GET") {
    const user = await ctx.requireUser()
    await requireModerator(user.id)
    ctx.json(200, await engineHealth(period(ctx.url.searchParams.get("days"))))
    return true
  }
  return false
}
