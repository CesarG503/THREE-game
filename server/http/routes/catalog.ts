import type { PlatformRoute } from "../platformRoutes.js"
import { catalog } from "../../platform/CatalogService.js"
import { rateLimit } from "../../platform/rateLimit.js"
import type { FeedbackChoice } from "../../shared/platformContract.js"

export const catalogRoute: PlatformRoute = async (ctx) => {
  if (ctx.method === "GET" && ctx.path === "/discover/home") {
    ctx.json(200, await catalog.home((await ctx.user())?.id ?? null))
    return true
  }
  if (ctx.method === "GET" && ctx.path === "/discover/search") {
    const query = ctx.url.searchParams
    ctx.json(200, await catalog.search((await ctx.user())?.id ?? null, { q: query.get("q"), genre: query.get("genre"), mode: query.get("mode"), sort: query.get("sort"), cursor: query.get("cursor"), limit: query.has("limit") ? Number(query.get("limit")) : undefined }))
    return true
  }
  if (ctx.method === "DELETE" && ctx.path === "/discover/personalization") {
    const user = await ctx.requireUser()
    rateLimit(`catalog:${user.id}`, 60, 60_000)
    ctx.json(200, await catalog.forgetPersonalization(user.id))
    return true
  }
  const match = /^\/games\/([^/]+)(?:\/(favorite|hidden|feedback))?$/.exec(ctx.path)
  if (!match) return false
  const id = decodeURIComponent(match[1]!)
  const action = match[2]
  if (!action && ctx.method === "GET") {
    ctx.json(200, await catalog.detail((await ctx.user())?.id ?? null, id))
    return true
  }
  if (!action || ctx.method !== "PUT" && ctx.method !== "DELETE") return false
  const user = await ctx.requireUser()
  rateLimit(`catalog:${user.id}`, 60, 60_000)
  const value = ctx.method === "PUT"
  const result = action === "favorite" ? await catalog.setFavorite(user.id, id, value)
    : action === "hidden" ? await catalog.setHidden(user.id, id, value)
      : await catalog.setFeedback(user.id, id, value ? (await ctx.body()).choice as FeedbackChoice : null)
  ctx.json(200, result)
  return true
}
