import type { IncomingMessage, ServerResponse } from "node:http"
import type { getUserBySessionToken } from "../services/AuthService.js"
import { catalogRoute } from "./routes/catalog.js"
import { reportsRoute } from "./routes/reports.js"
import { socialRoute } from "./routes/social.js"
import { telemetryRoute } from "./routes/telemetry.js"

export type RequestUser = NonNullable<Awaited<ReturnType<typeof getUserBySessionToken>>>

/** What a platform route receives. Identity always comes from the session, never from the body. */
export interface PlatformContext {
  req: IncomingMessage
  res: ServerResponse
  url: URL
  method: string
  /** Path without the /api prefix, for example "/social/requests". */
  path: string
  user(): Promise<RequestUser | null>
  requireUser(): Promise<RequestUser>
  /** Parsed JSON body. Rejects with 413 above maxBytes (2 MB by default). */
  body(maxBytes?: number): Promise<Record<string, unknown>>
  json(status: number, payload: unknown): void
}

/** Returns true when it answered the request. Errors are thrown as AuthError(status, message). */
export type PlatformRoute = (ctx: PlatformContext) => Promise<boolean>

const routes: PlatformRoute[] = [socialRoute, catalogRoute, telemetryRoute, reportsRoute]

export async function handlePlatformRequest(ctx: PlatformContext): Promise<boolean> {
  for (const route of routes) if (await route(ctx)) return true
  return false
}
