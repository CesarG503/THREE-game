import type { IncomingMessage as HttpIncomingMessage, ServerResponse } from "node:http"
import { Readable } from "node:stream"
import Busboy from "busboy"
import { AuthError, getUserBySessionToken, loginUser, registerUser, requireUserBySessionToken, type AuthInput } from "../services/AuthService.js"
import { createAsset, getAsset, getAssetObject, listAssets, type UploadedAssetFile } from "../services/AssetService.js"
import { MAX_MAP_BYTES, createMap, deleteMap, getMap, listMaps, updateMap, type MapWriteInput } from "../services/MapService.js"
import { deleteEmoteFromLibrary, listEmoteLibrary, saveEmoteToLibrary, type EmoteLibraryWriteInput } from "../services/EmoteLibraryService.js"
import {
  deleteUiPack,
  getMyUiPack,
  getUiPacksForMap,
  listMyUiPacks,
  saveUiPack,
  type UiPackWriteInput,
} from "../services/UiPackService.js"
import { createPrefab, deletePrefab, getPrefab, listPrefabs, updatePrefab, type PrefabWriteInput } from "../services/PrefabService.js"
import {
  createScreenPreset,
  createScreenPresetVersion,
  deleteScreenPreset,
  getScreenPreset,
  listScreenPresets,
  updateScreenPreset,
  type ScreenPresetVersionInput,
  type ScreenPresetWriteInput,
} from "../services/ScreenPresetService.js"
import { logger } from "../utils/Logger.js"
import { serveStatic } from "./StaticServer.js"
import { handlePlatformRequest } from "./platformRoutes.js"

const MAX_BODY_BYTES = 1024 * 1024 * 2
// Room for the name, settings and cover next to the content that each service limits.
const MAX_MAP_BODY_BYTES = MAX_MAP_BYTES + 1024 * 1024
const MAX_PREFAB_BODY_BYTES = 11 * 1024 * 1024

export async function handleHttpRequest(
  req: HttpIncomingMessage,
  res: ServerResponse,
): Promise<void> {
  setCorsHeaders(req, res)

  if (req.method === "OPTIONS") {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "viper.invalid"}`)

  if (!url.pathname.startsWith("/api")) {
    await serveStatic(req, res, url.pathname)
    return
  }

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true })
    return
  }

  if (req.method === "POST" && url.pathname === "/api/auth/register") {
    return withJsonBody(req, res, async (body) => {
      const result = await registerUser(body as AuthInput)
      sendJson(res, 201, result)
    })
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    return withJsonBody(req, res, async (body) => {
      const result = await loginUser(body as AuthInput)
      sendJson(res, 200, result)
    })
  }

  if (req.method === "GET" && url.pathname === "/api/assets") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const result = await listAssets(url.searchParams.get("scope"), user?.id ?? null, url.searchParams.get("kind"))
      sendJson(res, 200, { assets: result })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/assets") {
    return withMultipartBody(req, res, async ({ fields, file }) => {
      const user = await getRequiredRequestUser(req)
      const result = await createAsset({
        kind: fields.kind,
        visibility: fields.visibility,
        name: fields.name,
        description: fields.description,
        metadata: fields.metadata,
        file,
      }, user.id)
      sendJson(res, 201, result)
    })
  }

  const assetFileMatch = /^\/api\/assets\/([^/]+)\/file$/.exec(url.pathname)
  if (assetFileMatch && req.method === "GET") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const identifier = decodeURIComponent(assetFileMatch[1] ?? "")
      const result = await getAssetObject(identifier, user?.id ?? null)
      await sendAssetFile(res, result.asset, result.object)
    })
  }

  const assetMatch = /^\/api\/assets\/([^/]+)$/.exec(url.pathname)
  if (assetMatch && req.method === "GET") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const identifier = decodeURIComponent(assetMatch[1] ?? "")
      const result = await getAsset(identifier, user?.id ?? null)
      sendJson(res, 200, result)
    })
  }

  if (req.method === "GET" && url.pathname === "/api/maps") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const result = await listMaps(url.searchParams.get("scope"), user?.id ?? null)
      sendJson(res, 200, { maps: result })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/maps") {
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      const result = await createMap(body as MapWriteInput, user.id)
      sendJson(res, 201, result)
    }, undefined, MAX_MAP_BODY_BYTES)
  }

  const mapMatch = /^\/api\/maps\/([^/]+)$/.exec(url.pathname)
  if (mapMatch) {
    const identifier = decodeURIComponent(mapMatch[1] ?? "")

    if (req.method === "GET") {
      return withApiError(res, async () => {
        const user = await getOptionalRequestUser(req)
        const result = await getMap(identifier, user?.id ?? null)
        sendJson(res, 200, result)
      })
    }

    if (req.method === "PUT") {
      return withJsonBody(req, res, async (body) => {
        const user = await getRequiredRequestUser(req)
        const result = await updateMap(identifier, body as MapWriteInput, user.id)
        sendJson(res, 200, result)
      }, "PUT /api/maps", MAX_MAP_BODY_BYTES)
    }

    if (req.method === "DELETE") {
      return withApiError(res, async () => {
        const user = await getRequiredRequestUser(req)
        const result = await deleteMap(identifier, user.id)
        sendJson(res, 200, result)
      })
    }
  }

  if (req.method === "GET" && url.pathname === "/api/prefabs") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const includeData = url.searchParams.get("includeData") === "true"
      const result = await listPrefabs(
        url.searchParams.get("scope"),
        user?.id ?? null,
        url.searchParams.get("category"),
        includeData,
      )
      sendJson(res, 200, { prefabs: result })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/prefabs") {
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      const result = await createPrefab(body as PrefabWriteInput, user.id)
      sendJson(res, 201, result)
    }, undefined, MAX_PREFAB_BODY_BYTES)
  }

  const prefabMatch = /^\/api\/prefabs\/([^/]+)$/.exec(url.pathname)
  if (prefabMatch) {
    const identifier = decodeURIComponent(prefabMatch[1] ?? "")
    const versionParam = url.searchParams.get("version")
    const versionNumber = versionParam ? parseInt(versionParam, 10) : undefined

    if (req.method === "GET") {
      return withApiError(res, async () => {
        const user = await getOptionalRequestUser(req)
        const result = await getPrefab(identifier, user?.id ?? null, versionNumber)
        sendJson(res, 200, result)
      })
    }

    if (req.method === "PUT") {
      return withJsonBody(req, res, async (body) => {
        const user = await getRequiredRequestUser(req)
        const result = await updatePrefab(identifier, body as PrefabWriteInput, user.id)
        sendJson(res, 200, result)
      }, undefined, MAX_PREFAB_BODY_BYTES)
    }

    if (req.method === "DELETE") {
      return withApiError(res, async () => {
        const user = await getRequiredRequestUser(req)
        const result = await deletePrefab(identifier, user.id)
        sendJson(res, 200, result)
      })
    }
  }

  if (req.method === "GET" && url.pathname === "/api/emote-library") {
    return withApiError(res, async () => {
      const user = await getRequiredRequestUser(req)
      sendJson(res, 200, { emotes: await listEmoteLibrary(user.id) })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/emote-library") {
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      sendJson(res, 200, await saveEmoteToLibrary(body as EmoteLibraryWriteInput, user.id))
    })
  }

  if (req.method === "GET" && url.pathname === "/api/ui-packs") {
    return withApiError(res, async () => {
      const user = await getRequiredRequestUser(req)
      sendJson(res, 200, { uiPacks: await listMyUiPacks(user.id) })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/ui-packs") {
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      sendJson(res, 200, await saveUiPack(body as UiPackWriteInput, user.id))
    })
  }

  const uiPackMatch = /^\/api\/ui-packs\/([^/]+)$/.exec(url.pathname)
  if (uiPackMatch) {
    const idOrSlug = decodeURIComponent(uiPackMatch[1] ?? "")
    if (req.method === "GET") {
      return withApiError(res, async () => {
        const user = await getRequiredRequestUser(req)
        sendJson(res, 200, { uiPack: await getMyUiPack(idOrSlug, user.id) })
      })
    }
    if (req.method === "DELETE") {
      return withApiError(res, async () => {
        const user = await getRequiredRequestUser(req)
        sendJson(res, 200, await deleteUiPack(idOrSlug, user.id))
      })
    }
  }

  const mapUiPacksMatch = /^\/api\/maps\/([^/]+)\/ui-packs$/.exec(url.pathname)
  if (mapUiPacksMatch && req.method === "GET") {
    const mapId = decodeURIComponent(mapUiPacksMatch[1] ?? "")
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      sendJson(res, 200, { uiPacks: await getUiPacksForMap(mapId, user?.id ?? null) })
    })
  }

  const emoteLibraryMatch = /^\/api\/emote-library\/([^/]+)$/.exec(url.pathname)
  if (emoteLibraryMatch && req.method === "DELETE") {
    const id = decodeURIComponent(emoteLibraryMatch[1] ?? "")
    return withApiError(res, async () => {
      const user = await getRequiredRequestUser(req)
      sendJson(res, 200, await deleteEmoteFromLibrary(id, user.id))
    })
  }

  if (req.method === "GET" && url.pathname === "/api/screen-presets") {
    return withApiError(res, async () => {
      const user = await getOptionalRequestUser(req)
      const includeData = url.searchParams.get("includeData") === "true"
      const result = await listScreenPresets(
        url.searchParams.get("scope"),
        user?.id ?? null,
        url.searchParams.get("kind"),
        includeData,
      )
      sendJson(res, 200, { screenPresets: result })
    })
  }

  if (req.method === "POST" && url.pathname === "/api/screen-presets") {
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      const result = await createScreenPreset(body as ScreenPresetWriteInput, user.id)
      sendJson(res, 201, result)
    })
  }

  const screenPresetVersionMatch = /^\/api\/screen-presets\/([^/]+)\/versions$/.exec(url.pathname)
  if (screenPresetVersionMatch && req.method === "POST") {
    const identifier = decodeURIComponent(screenPresetVersionMatch[1] ?? "")
    return withJsonBody(req, res, async (body) => {
      const user = await getRequiredRequestUser(req)
      const result = await createScreenPresetVersion(identifier, body as ScreenPresetVersionInput, user.id)
      sendJson(res, 201, result)
    })
  }

  const screenPresetMatch = /^\/api\/screen-presets\/([^/]+)$/.exec(url.pathname)
  if (screenPresetMatch) {
    const identifier = decodeURIComponent(screenPresetMatch[1] ?? "")
    const versionParam = url.searchParams.get("version")
    const parsedVersion = versionParam ? parseInt(versionParam, 10) : undefined
    const versionNumber = parsedVersion !== undefined && Number.isInteger(parsedVersion) && parsedVersion > 0 ? parsedVersion : undefined
    const mapId = url.searchParams.get("mapId")?.trim() || null

    if (req.method === "GET") {
      return withApiError(res, async () => {
        const user = await getOptionalRequestUser(req)
        const result = await getScreenPreset(identifier, user?.id ?? null, versionNumber, mapId)
        sendJson(res, 200, result)
      })
    }

    if (req.method === "PUT") {
      return withJsonBody(req, res, async (body) => {
        const user = await getRequiredRequestUser(req)
        const result = await updateScreenPreset(identifier, body as ScreenPresetWriteInput, user.id)
        sendJson(res, 200, result)
      })
    }

    if (req.method === "DELETE") {
      return withApiError(res, async () => {
        const user = await getRequiredRequestUser(req)
        const result = await deleteScreenPreset(identifier, user.id)
        sendJson(res, 200, result)
      })
    }
  }

  if (url.pathname.startsWith("/api/")) {
    return withApiError(res, async () => {
      const handled = await handlePlatformRequest({
        req,
        res,
        url,
        method: req.method ?? "GET",
        path: url.pathname.slice("/api".length),
        user: () => getOptionalRequestUser(req),
        requireUser: () => getRequiredRequestUser(req),
        body: async (maxBytes) => {
          const body = await readJson(req, maxBytes)
          if (!body || typeof body !== "object" || Array.isArray(body)) throw new AuthError(400, "JSON invalido")
          return body as Record<string, unknown>
        },
        json: (status, payload) => sendJson(res, status, payload),
      })
      if (!handled) sendJson(res, 404, { error: "Not found" })
    })
  }

  sendJson(res, 404, { error: "Not found" })
}

async function withApiError(
  res: ServerResponse,
  handler: () => Promise<void>,
): Promise<void> {
  try {
    await handler()
  } catch (err) {
    handleApiError(res, err)
  }
}

async function withJsonBody(
  req: HttpIncomingMessage,
  res: ServerResponse,
  handler: (body: unknown) => Promise<void>,
  diagnosticLabel?: string,
  maxBytes = MAX_BODY_BYTES,
): Promise<void> {
  try {
    const startedAt = performance.now()
    const body = await readJson(req, maxBytes)
    const parsedAt = performance.now()
    await handler(body)
    if (diagnosticLabel) {
      console.info(`[MapSave] API parse=${(parsedAt - startedAt).toFixed(1)}ms handler+response=${(performance.now() - parsedAt).toFixed(1)}ms`)
    }
  } catch (err) {
    handleApiError(res, err)
  }
}

function readJson(req: HttpIncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let chunks: Buffer[] = []
    let bytes = 0

    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes <= maxBytes) {
        chunks.push(chunk)
        return
      }
      // The rest is read and dropped so the answer reaches the browser; a sender that never stops is cut off.
      chunks = []
      reject(new AuthError(413, "Payload demasiado grande"))
      if (bytes > maxBytes * 4) req.destroy()
    })

    req.on("end", () => {
      if (bytes > maxBytes) return
      // Decoded once and whole: a letter with an accent can arrive split between two chunks.
      const body = Buffer.concat(chunks).toString("utf8")
      if (!body.trim()) {
        resolve({})
        return
      }

      try {
        resolve(JSON.parse(body))
      } catch {
        reject(new AuthError(400, "JSON invalido"))
      }
    })

    req.on("error", reject)
  })
}

function handleApiError(res: ServerResponse, err: unknown): void {
  if (res.headersSent) return

  if (err instanceof AuthError) {
    sendJson(res, err.status, { error: err.message })
    return
  }

  if (isDatabaseConnectionError(err)) {
    logger.error("HTTP", "Database connection unavailable", err)
    sendJson(res, 503, { error: "Base de datos no disponible" })
    return
  }

  logger.error("HTTP", "Unhandled API error", err)
  sendJson(res, 500, { error: "Error interno del servidor" })
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
  res.end(JSON.stringify(payload))
}

export function isAllowedBrowserOrigin(origin: string): boolean {
  const allowedOrigins = new Set(
    (process.env.CORS_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  )
  return allowedOrigins.has(origin)
}

function setCorsHeaders(req: HttpIncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin
  res.setHeader("Vary", "Origin")
  if (typeof origin !== "string" || !isAllowedBrowserOrigin(origin)) return

  res.setHeader("Access-Control-Allow-Origin", origin)
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization")
}

async function withMultipartBody(
  req: HttpIncomingMessage,
  res: ServerResponse,
  handler: (body: { fields: Record<string, unknown>; file: UploadedAssetFile }) => Promise<void>,
): Promise<void> {
  try {
    const body = await readMultipartAsset(req)
    await handler(body)
  } catch (err) {
    handleApiError(res, err)
  }
}

function readMultipartAsset(req: HttpIncomingMessage): Promise<{ fields: Record<string, unknown>; file: UploadedAssetFile }> {
  return new Promise((resolve, reject) => {
    const contentType = req.headers["content-type"]
    if (!contentType || !contentType.includes("multipart/form-data")) {
      reject(new AuthError(415, "Se requiere multipart/form-data"))
      return
    }

    const maxFileSize = Number(process.env.ASSET_MAX_UPLOAD_BYTES || 50 * 1024 * 1024)
    const fields: Record<string, unknown> = {}
    let uploadedFile: UploadedAssetFile | null = null
    let rejected = false

    const busboy = Busboy({
      headers: req.headers,
      limits: {
        files: 1,
        fileSize: Number.isFinite(maxFileSize) && maxFileSize > 0 ? maxFileSize : 50 * 1024 * 1024,
        fields: 12,
      },
    })

    const fail = (err: Error) => {
      if (rejected) return
      rejected = true
      reject(err)
    }

    busboy.on("field", (name, value) => {
      if (name === "metadata") {
        try {
          fields[name] = value.trim() ? JSON.parse(value) : undefined
        } catch {
          fail(new AuthError(400, "Metadata invalida"))
        }
        return
      }
      fields[name] = value
    })

    busboy.on("file", (_fieldName, file, info) => {
      const chunks: Buffer[] = []
      let fileTooLarge = false

      file.on("data", (chunk: Buffer) => chunks.push(chunk))
      file.on("limit", () => {
        fileTooLarge = true
        fail(new AuthError(413, "Archivo demasiado grande"))
      })
      file.on("error", fail)
      file.on("end", () => {
        if (fileTooLarge || rejected) return
        uploadedFile = {
          filename: info.filename || "asset.bin",
          mimeType: info.mimeType || "application/octet-stream",
          buffer: Buffer.concat(chunks),
        }
      })
    })

    busboy.on("error", fail)
    busboy.on("finish", () => {
      if (rejected) return
      if (!uploadedFile) {
        reject(new AuthError(400, "Archivo requerido"))
        return
      }
      resolve({ fields, file: uploadedFile })
    })

    req.pipe(busboy)
  })
}

const INLINE_ASSET_TYPES = /^(image\/(png|jpeg|webp|gif)|audio\/(mpeg|wav|wave|x-wav|ogg)|application\/ogg|video\/(mp4|webm)|model\/gltf-binary)$/

async function sendAssetFile(
  res: ServerResponse,
  asset: { name: string; mimeType: string; sizeBytes: number },
  object: { Body?: unknown; ContentLength?: number },
): Promise<void> {
  if (!object.Body) throw new AuthError(404, "Archivo no encontrado")

  // Files come from users and are served from the app's own origin: a document type (HTML, SVG, XML, script)
  // must never run there. Only media the engine plays inline is shown inline; the rest downloads, sandboxed.
  const inline = INLINE_ASSET_TYPES.test(asset.mimeType)
  res.writeHead(200, {
    "Content-Type": inline ? asset.mimeType : "application/octet-stream",
    "Content-Length": String(object.ContentLength ?? asset.sizeBytes),
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${sanitizeDownloadName(asset.name)}"`,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  })

  const body = object.Body
  if (body instanceof Readable) {
    body.on("error", (err) => {
      logger.error("HTTP", "Asset stream failed", err)
      if (!res.destroyed) res.destroy(err)
    })
    body.pipe(res)
    return
  }

  if (typeof (body as { transformToByteArray?: unknown }).transformToByteArray === "function") {
    const bytes = await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray()
    res.end(Buffer.from(bytes))
    return
  }

  res.end(Buffer.from(String(body)))
}

function sanitizeDownloadName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "asset"
}

async function getOptionalRequestUser(req: HttpIncomingMessage) {
  const token = getBearerToken(req)
  if (!token) return null
  return getUserBySessionToken(token)
}

async function getRequiredRequestUser(req: HttpIncomingMessage) {
  const token = getBearerToken(req)
  if (!token) throw new AuthError(401, "Sesion requerida")
  return requireUserBySessionToken(token)
}

function getBearerToken(req: HttpIncomingMessage) {
  const header = req.headers.authorization
  if (typeof header !== "string") return null
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match?.[1]?.trim() || null
}

function isDatabaseConnectionError(err: unknown) {
  if (!err || typeof err !== "object") return false
  const code = "code" in err ? String(err.code) : ""
  const message = err instanceof Error ? err.message : ""
  return code === "ECONNREFUSED" || message.includes("ECONNREFUSED")
}
