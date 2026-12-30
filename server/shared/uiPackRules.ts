export const BUILTIN_UI_PACK_IDS = new Set([
  "vanilla",
])

export const UI_PACK_LIMITS = {
  schemaVersion: 1,
  maxPacksPerUser: 50,
  maxTotalBytes: 256 * 1024,
  maxCssBytes: 128 * 1024,
  maxTemplateBytes: 32 * 1024,
  maxTemplates: 40,
} as const

const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,47}$/
const TOKEN_KEY_PATTERN = /^--vp-[a-z0-9-]+$/

export interface ServerUiPackValidation {
  ok: boolean
  errors: string[]
  warnings: string[]
}

export function validateServerUiPack(input: unknown): ServerUiPackValidation {
  const errors: string[] = []
  const warnings: string[] = []

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["UiPack must be a JSON object."], warnings }
  }

  const doc = input as Record<string, unknown>

  if (doc.schemaVersion !== UI_PACK_LIMITS.schemaVersion) {
    errors.push(
      `Unsupported schemaVersion: expected ${UI_PACK_LIMITS.schemaVersion}, got ${String(doc.schemaVersion)}.`,
    )
  }

  if (typeof doc.id !== "string" || !PACK_ID_PATTERN.test(doc.id)) {
    errors.push(`Invalid pack id "${String(doc.id)}".`)
  } else if (BUILTIN_UI_PACK_IDS.has(doc.id)) {
    errors.push(`Pack id "${doc.id}" is reserved by a built-in theme.`)
  }

  if (typeof doc.name !== "string" || !doc.name.trim()) {
    errors.push("UiPack must include a non-empty name.")
  }

  if (doc.tokens !== undefined) {
    if (!doc.tokens || typeof doc.tokens !== "object" || Array.isArray(doc.tokens)) {
      errors.push("tokens must be a plain object mapping --vp-* keys to strings.")
    } else {
      for (const [key, value] of Object.entries(doc.tokens as Record<string, unknown>)) {
        if (!TOKEN_KEY_PATTERN.test(key)) {
          errors.push(`Invalid token "${key}": must start with "--vp-".`)
        }
        if (typeof value !== "string") {
          errors.push(`Token "${key}" value must be a string.`)
        } else if (/expression\s*\(|javascript\s*:/i.test(value)) {
          errors.push(`Token "${key}" contains an unsafe CSS expression.`)
        }
      }
    }
  }

  if (doc.styles !== undefined) {
    if (typeof doc.styles !== "string") {
      errors.push("styles must be a string.")
    } else if (Buffer.byteLength(doc.styles, "utf8") > UI_PACK_LIMITS.maxCssBytes) {
      errors.push(`styles exceeds maximum size (${UI_PACK_LIMITS.maxCssBytes} bytes).`)
    }
  }

  if (doc.templates !== undefined) {
    if (!doc.templates || typeof doc.templates !== "object" || Array.isArray(doc.templates)) {
      errors.push("templates must be an object keyed by component type.")
    } else {
      const entries = Object.entries(doc.templates as Record<string, unknown>)
      if (entries.length > UI_PACK_LIMITS.maxTemplates) {
        errors.push(`Too many templates (${entries.length}); max is ${UI_PACK_LIMITS.maxTemplates}.`)
      }
      for (const [type, tpl] of entries) {
        if (!tpl || typeof tpl !== "object" || Array.isArray(tpl)) {
          errors.push(`Template "${type}" must be an object.`)
          continue
        }
        const html = (tpl as Record<string, unknown>).html
        if (typeof html !== "string" || !html.trim()) {
          errors.push(`Template "${type}" must include a non-empty html string.`)
        } else if (Buffer.byteLength(html, "utf8") > UI_PACK_LIMITS.maxTemplateBytes) {
          errors.push(`Template "${type}" html exceeds ${UI_PACK_LIMITS.maxTemplateBytes} bytes.`)
        }
      }
    }
  }

  const serializedBytes = Buffer.byteLength(JSON.stringify(doc), "utf8")
  if (serializedBytes > UI_PACK_LIMITS.maxTotalBytes) {
    errors.push(`UiPack exceeds maximum total size (${UI_PACK_LIMITS.maxTotalBytes} bytes).`)
  }

  return { ok: errors.length === 0, errors, warnings }
}

/**
 * Extracts every non-builtin `uiPackId` / `themeId` referenced by a map payload
 * so `MapService` can enforce strict ownership before saving a map version.
 */
export function extractReferencedUiPackIds(mapData: unknown): string[] {
  const ids = new Set<string>()
  if (!mapData || typeof mapData !== "object" || Array.isArray(mapData)) return []

  const root = mapData as Record<string, unknown>
  const consider = (value: unknown) => {
    if (typeof value !== "string") return
    const trimmed = value.trim()
    if (!trimmed || BUILTIN_UI_PACK_IDS.has(trimmed)) return
    ids.add(trimmed)
  }

  consider(root.uiPackId)

  const env = root.environmentConfig
  if (env && typeof env === "object" && !Array.isArray(env)) {
    consider((env as Record<string, unknown>).uiPackId)
  }

  const playerConfig = root.playerConfig
  if (playerConfig && typeof playerConfig === "object" && !Array.isArray(playerConfig)) {
    const profiles = (playerConfig as Record<string, unknown>).profiles
    if (Array.isArray(profiles)) {
      for (const profile of profiles) {
        if (!profile || typeof profile !== "object" || Array.isArray(profile)) continue
        const hud = (profile as Record<string, unknown>).hudSettings
        if (hud && typeof hud === "object" && !Array.isArray(hud)) {
          consider((hud as Record<string, unknown>).themeId)
        }
      }
    }
  }

  return Array.from(ids)
}
