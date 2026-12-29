import type { PlatformRoute } from "../platformRoutes.js"
import { AuthError } from "../../services/AuthService.js"
import { rateLimit } from "../../platform/rateLimit.js"
import * as social from "../../platform/SocialService.js"
import * as invites from "../../platform/InviteService.js"
import { updateSettings } from "../../platform/SettingsService.js"

export const socialRoute: PlatformRoute = async (ctx) => {
  if (ctx.path !== "/social" && !ctx.path.startsWith("/social/")) return false
  const user = await ctx.requireUser()
  rateLimit(`social:${user.id}`, 120, 60000)
  const parts = ctx.path.split("/").slice(2).map(decodeURIComponent)
  const [section, id, action] = parts
  const bodyId = async () => {
    const body = await ctx.body()
    if (typeof body.userId !== "string" || !body.userId) throw new AuthError(400, "Elegí una persona")
    return body.userId
  }
  let result: unknown
  if (!section && ctx.method === "GET") result = await social.snapshot(user.id)
  else if (section === "users" && !id && ctx.method === "GET") result = await social.searchUsers(user.id, ctx.url.searchParams.get("q"))
  else if (section === "settings" && !id && ctx.method === "PUT") result = await updateSettings(user.id, await ctx.body())
  else if (section === "requests" && !id && ctx.method === "POST") result = await social.sendRequest(user.id, await bodyId())
  else if (section === "requests" && id && !action && ctx.method === "DELETE") result = await social.cancelRequest(user.id, id)
  else if (section === "requests" && id && action === "accept" && ctx.method === "POST") result = await social.acceptRequest(user.id, id)
  else if (section === "requests" && id && action === "reject" && ctx.method === "POST") result = await social.rejectRequest(user.id, id)
  else if (section === "friends" && id && !action && ctx.method === "DELETE") result = await social.removeFriend(user.id, id)
  else if (section === "friends" && id && action === "join" && ctx.method === "POST") result = await invites.joinFriend(user.id, id)
  else if (section === "blocks" && !id && ctx.method === "POST") result = await social.block(user.id, await bodyId())
  else if (section === "blocks" && id && !action && ctx.method === "DELETE") result = await social.unblock(user.id, id)
  else if (section === "invites" && !id && ctx.method === "POST") result = await invites.invite(user.id, await bodyId())
  else if (section === "invites" && id && action === "accept" && ctx.method === "POST") result = await invites.accept(user.id, id)
  else if (section === "invites" && id && action === "decline" && ctx.method === "POST") result = await invites.decline(user.id, id)
  else return false
  ctx.json(200, result)
  return true
}
