import type { PlatformRoute } from "../platformRoutes.js"
import { createReport, listReports, requireModerator, resolveReport } from "../../platform/ReportService.js"

export const reportsRoute: PlatformRoute = async (ctx) => {
  if (ctx.path === "/reports" && ctx.method === "POST") {
    const user = await ctx.requireUser()
    ctx.json(201, await createReport(user.id, await ctx.body()))
    return true
  }
  if (ctx.path === "/moderation/reports" && ctx.method === "GET") {
    const user = await ctx.requireUser()
    ctx.json(200, await listReports(user.id, ctx.url.searchParams.get("status"), ctx.url.searchParams.get("cursor")))
    return true
  }
  const match = /^\/moderation\/reports\/([^/]+)$/.exec(ctx.path)
  if (match && ctx.method === "POST") {
    const user = await ctx.requireUser()
    await requireModerator(user.id)
    const body = await ctx.body()
    ctx.json(200, await resolveReport(user.id, decodeURIComponent(match[1]!), body.status, body.resolution))
    return true
  }
  return false
}
