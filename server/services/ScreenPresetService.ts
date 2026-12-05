import type { Prisma, ScreenPresetKind } from "@prisma/client"

export type ScreenPresetKindValue = ScreenPresetKind

export interface ScreenPresetWriteInput {
  name?: unknown
  description?: unknown
  kind?: unknown
  isPublished?: unknown
  data?: unknown
  notes?: unknown
}

export interface ScreenPresetVersionInput {
  data?: unknown
  notes?: unknown
}

export interface NormalizedScreenPresetData {
  version: 1
  kind: ScreenPresetKindValue
  minDurationMs: number
  progressBinding: {
    enabled: boolean
    mode: "none" | "bar" | "radial" | "text" | "timeline"
    targetId?: string
    labelTemplate?: string
    showPercent?: boolean
    showStage?: boolean
  }
  assets: {
    backgroundImageAssetId?: string
    backgroundVideoAssetId?: string
    logoAssetId?: string
    musicAssetId?: string
    sfxAssetId?: string
    extraAssetIds?: string[]
  }
  basic: {
    tone: "neutral" | "dramatic" | "playful" | "tactical" | "horror"
    palette: { accent: string; background: string }
    title: string
    subtitle: string
  }
  phases: Array<{
    id: string
    name: string
    advance: Record<string, unknown>
    tracks: Array<{
      id: string
      name: string
      moduleId: string
      lane?: "camera" | "world" | "character" | "hud" | "audio"
      enabled: boolean
      startTime: number
      duration: number
      params: Record<string, unknown>
      keyframes: Array<{
        time: number
        property: string
        value: number | string | boolean | number[]
        easing: string
      }>
    }>
    hudElementIds?: string[]
    world?: {
      timeScale?: number
      desaturate?: number
      freezeMs?: number
      sky?: string
    }
  }>
  world?: {
    timeScale?: number
    desaturate?: number
    freezeMs?: number
    sky?: string
  }
}

export class ScreenPresetValidationError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type HttpErrorCtor = new (status: number, message: string) => Error & { status: number }

export interface ScreenPresetRecord {
  id: string
  slug: string
  name: string
  description: string | null
  kind: ScreenPresetKindValue
  isPublished: boolean
  ownerId: string | null
  owner: {
    id: string
    username: string
    displayName: string | null
  } | null
  createdAt: Date
  updatedAt: Date
  currentVersionId: string | null
  versions: Array<{
    id: string
    version: number
    notes: string | null
    createdAt: Date
    data: unknown
  }>
}

export interface ScreenPresetTx {
  screenPreset: {
    create(args: { data: Record<string, unknown> }): Promise<{ id: string }>
    update(args: {
      where: { id: string }
      data: Record<string, unknown>
      include: typeof screenPresetInclude
    }): Promise<ScreenPresetRecord>
  }
  screenPresetVersion: {
    create(args: {
      data: {
        presetId: string
        version: number
        data: Prisma.InputJsonValue
        notes: string | null
      }
    }): Promise<{ id: string }>
  }
}

export interface ScreenPresetDb {
  screenPreset: {
    findMany(args: {
      where: Record<string, unknown>
      orderBy: { updatedAt: "desc" }
      include: typeof screenPresetInclude
      take: number
    }): Promise<ScreenPresetRecord[]>
    findFirst(args: Record<string, unknown>): Promise<any>
    findUnique(args: {
      where: { slug: string }
      select: { id: true }
    }): Promise<{ id: string } | null>
    delete(args: { where: { id: string } }): Promise<unknown>
  }
  $transaction<T>(fn: (tx: ScreenPresetTx) => Promise<T>): Promise<T>
}

const MAX_SCREEN_PRESET_BYTES = 2 * 1024 * 1024
const VALID_KINDS: readonly ScreenPresetKindValue[] = ["LOADING", "TRANSITION"]
const VALID_PROGRESS_MODES = ["none", "bar", "radial", "text", "timeline"] as const
const VALID_TONES = ["neutral", "dramatic", "playful", "tactical", "horror"] as const
const VALID_LANES = ["camera", "world", "character", "hud", "audio"] as const
const VALID_ACTIONS = ["respawn", "spectate", "restart", "lobby", "spectate_killer", "switch_loadout", "report"] as const
const VALID_DATA_FIELDS = ["verified_kill", "respawn_ready"] as const
const VALID_SKY_IDS = new Set([
  "map",
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
  "21", "22", "23", "24", "25", "99",
])

const LIMITS = {
  maxPhases: 8,
  maxTracksPerPhase: 32,
  maxKeyframesPerTrack: 64,
  maxPhaseMs: 60_000,
  maxTrackMs: 30_000,
  idMax: 48,
  labelMax: 32,
  signalMax: 48,
  assetIdMax: 120,
  maxExtraAssets: 24,
  titleMax: 64,
  subtitleMax: 160,
  labelTemplateMax: 80,
} as const

const ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i
const EASE_RE = /^[a-zA-Z]+(\([\d.,\s-]*\))?$/
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent)$/i
const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"])

const screenPresetInclude = {
  owner: {
    select: {
      id: true,
      username: true,
      displayName: true,
    },
  },
  versions: {
    orderBy: { version: "desc" as const },
    select: {
      id: true,
      version: true,
      notes: true,
      createdAt: true,
      data: true,
    },
  },
} as const

export function createScreenPresetService(
  db: ScreenPresetDb,
  ErrorClass: HttpErrorCtor = ScreenPresetValidationError,
) {
  async function listScreenPresets(
    scope: string | null,
    userId: string | null,
    kindInput: string | null = null,
    includeData: boolean = false,
  ) {
    const where: Record<string, unknown> = {}

    if (kindInput) {
      where.kind = normalizeScreenPresetKind(kindInput, ErrorClass)
    }

    if (scope === "mine") {
      where.ownerId = userId ?? "__no_authenticated_user__"
    } else if (scope === "all" && userId) {
      where.OR = [{ isPublished: true }, { ownerId: userId }]
    } else {
      where.isPublished = true
    }

    const presets = await db.screenPreset.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      include: screenPresetInclude,
      take: 100,
    })

    return presets.map((preset) => toScreenPresetDto(preset, includeData))
  }

  async function getScreenPreset(
    identifier: string,
    userId: string | null,
    versionNumber?: number | null,
  ) {
    const preset = (await db.screenPreset.findFirst({
      where: {
        OR: [{ id: identifier }, { slug: identifier }],
      },
      include: screenPresetInclude,
    })) as ScreenPresetRecord | null

    if (!preset) throw new ErrorClass(404, "Screen preset no encontrado")
    assertCanReadScreenPreset(preset.ownerId, preset.isPublished, userId, ErrorClass)

    return toScreenPresetDto(preset, true, versionNumber)
  }

  async function createScreenPreset(input: ScreenPresetWriteInput, ownerId: string) {
    const name = normalizeName(input.name, ErrorClass)
    const description = normalizeDescription(input.description, ErrorClass)
    const rawDataKind = isPlainObject(input.data) ? input.data.kind : undefined
    const kind = normalizeScreenPresetKind(input.kind ?? rawDataKind, ErrorClass)
    const isPublished = normalizeBoolean(input.isPublished, false, ErrorClass)
    const data = normalizeScreenPresetData(input.data, kind, ErrorClass)
    const notes = normalizeNotes(input.notes, ErrorClass) ?? "Versión inicial del screen preset"
    const slug = await createUniqueSlug(db, name)

    const created = await db.$transaction(async (tx) => {
      const preset = await tx.screenPreset.create({
        data: {
          slug,
          name,
          description,
          kind,
          ownerId,
          isPublished,
        },
      })

      const version = await tx.screenPresetVersion.create({
        data: {
          presetId: preset.id,
          version: 1,
          data: data as unknown as Prisma.InputJsonValue,
          notes,
        },
      })

      return tx.screenPreset.update({
        where: { id: preset.id },
        data: { currentVersionId: version.id },
        include: screenPresetInclude,
      })
    })

    return toScreenPresetDto(created, true)
  }

  async function updateScreenPreset(
    identifier: string,
    input: ScreenPresetWriteInput,
    ownerId: string,
  ) {
    const existing = (await db.screenPreset.findFirst({
      where: {
        OR: [{ id: identifier }, { slug: identifier }],
      },
      include: {
        versions: {
          orderBy: { version: "desc" },
          take: 1,
          select: { version: true },
        },
      },
    })) as {
      id: string
      ownerId: string | null
      kind: ScreenPresetKindValue
      currentVersionId: string | null
      versions: Array<{ version: number }>
    } | null

    if (!existing) throw new ErrorClass(404, "Screen preset no encontrado")
    assertOwnsScreenPreset(existing.ownerId, ownerId, ErrorClass)

    const name = input.name === undefined ? undefined : normalizeName(input.name, ErrorClass)
    const description = input.description === undefined ? undefined : normalizeDescription(input.description, ErrorClass)
    const kind = input.kind === undefined ? undefined : normalizeScreenPresetKind(input.kind, ErrorClass)
    const isPublished = input.isPublished === undefined ? undefined : normalizeBoolean(input.isPublished, false, ErrorClass)
    const shouldCreateVersion = input.data !== undefined
    const targetKind = kind ?? existing.kind
    const data = shouldCreateVersion ? normalizeScreenPresetData(input.data, targetKind, ErrorClass) : null
    const notes = normalizeNotes(input.notes, ErrorClass)

    const updated = await db.$transaction(async (tx) => {
      let currentVersionId = existing.currentVersionId

      if (shouldCreateVersion && data) {
        const latestVersion = existing.versions[0]?.version ?? 0
        const version = await tx.screenPresetVersion.create({
          data: {
            presetId: existing.id,
            version: latestVersion + 1,
            data: data as unknown as Prisma.InputJsonValue,
            notes: notes ?? `Actualización v${latestVersion + 1} (${new Date().toISOString()})`,
          },
        })
        currentVersionId = version.id
      }

      return tx.screenPreset.update({
        where: { id: existing.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(kind !== undefined ? { kind } : {}),
          ...(isPublished !== undefined ? { isPublished } : {}),
          ...(currentVersionId !== existing.currentVersionId ? { currentVersionId } : {}),
        },
        include: screenPresetInclude,
      })
    })

    return toScreenPresetDto(updated, true)
  }

  async function createScreenPresetVersion(
    identifier: string,
    input: ScreenPresetVersionInput,
    ownerId: string,
  ) {
    if (!input || typeof input !== "object" || Array.isArray(input) || input.data === undefined) {
      throw new ErrorClass(400, "Datos de la nueva versión requeridos")
    }
    return updateScreenPreset(identifier, { data: input.data, notes: input.notes }, ownerId)
  }

  async function deleteScreenPreset(identifier: string, ownerId: string) {
    const existing = (await db.screenPreset.findFirst({
      where: {
        OR: [{ id: identifier }, { slug: identifier }],
      },
      select: { id: true, ownerId: true },
    })) as { id: string; ownerId: string | null } | null

    if (!existing) throw new ErrorClass(404, "Screen preset no encontrado")
    assertOwnsScreenPreset(existing.ownerId, ownerId, ErrorClass)

    await db.screenPreset.delete({ where: { id: existing.id } })
    return { ok: true, id: existing.id }
  }

  return {
    listScreenPresets,
    getScreenPreset,
    createScreenPreset,
    updateScreenPreset,
    createScreenPresetVersion,
    deleteScreenPreset,
  }
}

let defaultServicePromise: Promise<ReturnType<typeof createScreenPresetService>> | null = null

function getDefaultService() {
  if (!defaultServicePromise) {
    defaultServicePromise = Promise.all([
      import("../db/prisma.js"),
      import("./AuthService.js"),
    ]).then(([{ prisma }, { AuthError }]) =>
      createScreenPresetService(prisma as unknown as ScreenPresetDb, AuthError),
    )
  }
  return defaultServicePromise
}

export async function listScreenPresets(
  scope: string | null,
  userId: string | null,
  kind: string | null = null,
  includeData: boolean = false,
) {
  const service = await getDefaultService()
  return service.listScreenPresets(scope, userId, kind, includeData)
}

export async function getScreenPreset(
  identifier: string,
  userId: string | null,
  versionNumber?: number | null,
) {
  const service = await getDefaultService()
  return service.getScreenPreset(identifier, userId, versionNumber)
}

export async function createScreenPreset(input: ScreenPresetWriteInput, ownerId: string) {
  const service = await getDefaultService()
  return service.createScreenPreset(input, ownerId)
}

export async function updateScreenPreset(
  identifier: string,
  input: ScreenPresetWriteInput,
  ownerId: string,
) {
  const service = await getDefaultService()
  return service.updateScreenPreset(identifier, input, ownerId)
}

export async function createScreenPresetVersion(
  identifier: string,
  input: ScreenPresetVersionInput,
  ownerId: string,
) {
  const service = await getDefaultService()
  return service.createScreenPresetVersion(identifier, input, ownerId)
}

export async function deleteScreenPreset(identifier: string, ownerId: string) {
  const service = await getDefaultService()
  return service.deleteScreenPreset(identifier, ownerId)
}

function toScreenPresetDto(
  preset: ScreenPresetRecord,
  includeData: boolean,
  specificVersion?: number | null,
) {
  const versions = preset.versions ?? []
  const targetVersion = specificVersion
    ? versions.find((v) => v.version === specificVersion) ?? versions[0]
    : versions.find((v) => v.id === preset.currentVersionId) ?? versions[0]

  const versionData = targetVersion?.data as { phases?: unknown[] } | undefined

  return {
    id: preset.id,
    slug: preset.slug,
    name: preset.name,
    description: preset.description,
    kind: preset.kind,
    isPublished: preset.isPublished,
    ownerId: preset.ownerId,
    owner: preset.owner,
    createdAt: preset.createdAt.toISOString(),
    updatedAt: preset.updatedAt.toISOString(),
    currentVersionId: preset.currentVersionId,
    version: targetVersion?.version ?? 1,
    versionCount: versions.length,
    phaseCount: Array.isArray(versionData?.phases) ? versionData.phases.length : 0,
    ...(includeData && targetVersion ? { data: targetVersion.data } : {}),
    currentVersion: targetVersion
      ? {
          id: targetVersion.id,
          version: targetVersion.version,
          notes: targetVersion.notes,
          createdAt: targetVersion.createdAt.toISOString(),
          ...(includeData ? { data: targetVersion.data } : {}),
        }
      : null,
  }
}

function assertCanReadScreenPreset(
  ownerId: string | null,
  isPublished: boolean,
  userId: string | null,
  ErrorClass: HttpErrorCtor,
) {
  if (isPublished) return
  if (userId && ownerId === userId) return
  throw new ErrorClass(403, "No tienes permiso para ver este screen preset privado")
}

function assertOwnsScreenPreset(ownerId: string | null, userId: string, ErrorClass: HttpErrorCtor) {
  if (!ownerId || ownerId !== userId) {
    throw new ErrorClass(403, "No tienes permiso para modificar este screen preset")
  }
}

function normalizeName(value: unknown, ErrorClass: HttpErrorCtor): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ErrorClass(400, "El nombre del screen preset es obligatorio")
  }
  return value.trim().slice(0, 80)
}

function normalizeDescription(value: unknown, ErrorClass: HttpErrorCtor): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== "string") throw new ErrorClass(400, "Descripción inválida")
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 500) : null
}

function normalizeNotes(value: unknown, ErrorClass: HttpErrorCtor): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== "string") throw new ErrorClass(400, "Notas de versión inválidas")
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 300) : null
}

function normalizeBoolean(value: unknown, defaultValue: boolean, ErrorClass: HttpErrorCtor): boolean {
  if (value === undefined || value === null) return defaultValue
  if (typeof value === "boolean") return value
  if (value === "true") return true
  if (value === "false") return false
  throw new ErrorClass(400, "Valor booleano inválido")
}

export function normalizeScreenPresetKind(
  value: unknown,
  ErrorClass: HttpErrorCtor = ScreenPresetValidationError,
): ScreenPresetKindValue {
  if (typeof value !== "string" || !value.trim()) {
    throw new ErrorClass(400, "Tipo de screen preset requerido (LOADING o TRANSITION)")
  }
  const upper = value.trim().toUpperCase()
  if (!VALID_KINDS.includes(upper as ScreenPresetKindValue)) {
    throw new ErrorClass(400, "Tipo de screen preset inválido (debe ser LOADING o TRANSITION)")
  }
  return upper as ScreenPresetKindValue
}

export function normalizeScreenPresetData(
  value: unknown,
  expectedKind?: ScreenPresetKindValue,
  ErrorClass: HttpErrorCtor = ScreenPresetValidationError,
): NormalizedScreenPresetData {
  if (!isPlainObject(value)) {
    throw new ErrorClass(400, "Datos del screen preset inválidos")
  }

  if (hasUnsafeKeys(value, 0)) {
    throw new ErrorClass(400, "Inyección de propiedades inseguras detectada en screen preset")
  }

  let serializedSize = 0
  try {
    serializedSize = Buffer.byteLength(JSON.stringify(value), "utf8")
  } catch {
    throw new ErrorClass(400, "Los datos del screen preset deben ser JSON válido")
  }

  if (serializedSize > MAX_SCREEN_PRESET_BYTES) {
    throw new ErrorClass(413, "Tamaño de datos del screen preset excede el límite permitido (2MB)")
  }

  if (value.version !== undefined && value.version !== 1) {
    throw new ErrorClass(400, "Versión de esquema incompatible (se requiere versión 1)")
  }

  const dataKind = value.kind !== undefined ? normalizeScreenPresetKind(value.kind, ErrorClass) : undefined
  if (expectedKind && dataKind && expectedKind !== dataKind) {
    throw new ErrorClass(400, "El tipo del screen preset no coincide con data.kind")
  }
  const kind = dataKind ?? expectedKind
  if (!kind) {
    throw new ErrorClass(400, "Tipo de screen preset requerido (LOADING o TRANSITION)")
  }

  const isLoading = kind === "LOADING"

  if (value.minDurationMs !== undefined && (typeof value.minDurationMs !== "number" || !Number.isFinite(value.minDurationMs))) {
    throw new ErrorClass(400, "minDurationMs inválido")
  }
  const minDurationMs = Math.round(clamp(
    typeof value.minDurationMs === "number" ? value.minDurationMs : (isLoading ? 600 : 400),
    0,
    LIMITS.maxPhaseMs,
  ))

  const progressBinding = normalizeProgressBinding(value.progressBinding, isLoading, ErrorClass)
  const assets = normalizeAssets(value.assets, ErrorClass)
  const basic = normalizeBasic(value.basic, isLoading, ErrorClass)
  const phases = normalizePhases(value.phases, isLoading, ErrorClass)
  const world = normalizeWorld(value.world, ErrorClass)

  return {
    version: 1,
    kind,
    minDurationMs,
    progressBinding,
    assets,
    basic,
    phases,
    ...(world ? { world } : {}),
  }
}

function normalizeProgressBinding(
  raw: unknown,
  isLoading: boolean,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["progressBinding"] {
  if (raw === undefined) {
    return {
      enabled: isLoading,
      mode: isLoading ? "bar" : "none",
      ...(isLoading ? { labelTemplate: "Cargando... {percent}%" } : {}),
      showPercent: isLoading,
      showStage: isLoading,
    }
  }
  if (!isPlainObject(raw)) {
    throw new ErrorClass(400, "progressBinding inválido")
  }

  let mode: NormalizedScreenPresetData["progressBinding"]["mode"] = isLoading ? "bar" : "none"
  if (raw.mode !== undefined) {
    if (typeof raw.mode !== "string" || !VALID_PROGRESS_MODES.includes(raw.mode as any)) {
      throw new ErrorClass(400, "Modo de progressBinding inválido")
    }
    mode = raw.mode as NormalizedScreenPresetData["progressBinding"]["mode"]
  }

  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
    throw new ErrorClass(400, "progressBinding.enabled debe ser booleano")
  }
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : isLoading

  let targetId: string | undefined
  if (raw.targetId !== undefined && raw.targetId !== null && raw.targetId !== "") {
    targetId = cleanRefId(raw.targetId, LIMITS.idMax)
    if (!targetId) throw new ErrorClass(400, "progressBinding.targetId inválido")
  }

  const labelTemplate = raw.labelTemplate === undefined
    ? undefined
    : cleanText(raw.labelTemplate, LIMITS.labelTemplateMax, "", true) || undefined

  return {
    enabled,
    mode,
    ...(targetId ? { targetId } : {}),
    ...(labelTemplate ? { labelTemplate } : {}),
    ...(typeof raw.showPercent === "boolean" ? { showPercent: raw.showPercent } : {}),
    ...(typeof raw.showStage === "boolean" ? { showStage: raw.showStage } : {}),
  }
}

function normalizeAssets(
  raw: unknown,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["assets"] {
  if (raw === undefined) return {}
  if (!isPlainObject(raw)) {
    throw new ErrorClass(400, "assets inválido")
  }

  const out: NormalizedScreenPresetData["assets"] = {}
  const singleKeys = [
    "backgroundImageAssetId",
    "backgroundVideoAssetId",
    "logoAssetId",
    "musicAssetId",
    "sfxAssetId",
  ] as const

  for (const key of singleKeys) {
    const val = raw[key]
    if (val === undefined || val === null || val === "") continue
    const cleaned = cleanRefId(val, LIMITS.assetIdMax)
    if (!cleaned) throw new ErrorClass(400, `Referencia de asset inválida en ${key}`)
    out[key] = cleaned
  }

  if (raw.extraAssetIds !== undefined) {
    if (!Array.isArray(raw.extraAssetIds)) {
      throw new ErrorClass(400, "assets.extraAssetIds debe ser un arreglo")
    }
    const seen = new Set<string>()
    const extras: string[] = []
    for (const item of raw.extraAssetIds.slice(0, LIMITS.maxExtraAssets)) {
      const cleaned = cleanRefId(item, LIMITS.assetIdMax)
      if (!cleaned) throw new ErrorClass(400, "Referencia de asset inválida en extraAssetIds")
      if (!seen.has(cleaned)) {
        seen.add(cleaned)
        extras.push(cleaned)
      }
    }
    if (extras.length > 0) out.extraAssetIds = extras
  }

  return out
}

function normalizeBasic(
  raw: unknown,
  isLoading: boolean,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["basic"] {
  const defaults: NormalizedScreenPresetData["basic"] = {
    tone: "neutral",
    palette: { accent: "#00d2ff", background: "#090b0e" },
    title: isLoading ? "CARGANDO" : "",
    subtitle: isLoading ? "Preparando la experiencia..." : "",
  }
  if (raw === undefined) return defaults
  if (!isPlainObject(raw)) throw new ErrorClass(400, "basic inválido")

  const rawPalette = isPlainObject(raw.palette) ? raw.palette : undefined
  const tone = typeof raw.tone === "string" && VALID_TONES.includes(raw.tone as any)
    ? (raw.tone as NormalizedScreenPresetData["basic"]["tone"])
    : defaults.tone

  return {
    tone,
    palette: {
      accent: cleanColor(rawPalette?.accent, defaults.palette.accent),
      background: cleanColor(rawPalette?.background, defaults.palette.background),
    },
    title: cleanText(raw.title, LIMITS.titleMax, defaults.title, true),
    subtitle: cleanText(raw.subtitle, LIMITS.subtitleMax, defaults.subtitle, true),
  }
}

function normalizePhases(
  raw: unknown,
  isLoading: boolean,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["phases"] {
  if (raw === undefined) {
    return [
      {
        id: "phase_0",
        name: isLoading ? "Carga" : "Transición",
        advance: { kind: "time", durationMs: isLoading ? 1500 : 600 },
        tracks: [],
      },
    ]
  }
  if (!Array.isArray(raw)) {
    throw new ErrorClass(400, "phases debe ser un arreglo")
  }

  const normalized: NormalizedScreenPresetData["phases"] = []
  for (const [index, item] of raw.slice(0, LIMITS.maxPhases).entries()) {
    if (!isPlainObject(item)) {
      throw new ErrorClass(400, "Fase inválida en phases")
    }
    const tracks = normalizeTracks(item.tracks, ErrorClass)
    const hudElementIds = Array.isArray(item.hudElementIds)
      ? item.hudElementIds.filter((v): v is string => typeof v === "string" && v.length <= 64).slice(0, 64)
      : undefined
    const world = item.world !== undefined ? normalizeWorld(item.world, ErrorClass) : undefined

    normalized.push({
      id: cleanRefId(item.id, LIMITS.idMax) ?? `phase_${index}`,
      name: cleanText(item.name, LIMITS.labelMax, `Fase ${index + 1}`),
      advance: normalizeAdvance(item.advance),
      tracks,
      ...(hudElementIds ? { hudElementIds } : {}),
      ...(world ? { world } : {}),
    })
  }

  return dedupeIds(normalized)
}

function normalizeTracks(
  raw: unknown,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["phases"][number]["tracks"] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    throw new ErrorClass(400, "tracks debe ser un arreglo")
  }
  const tracks: NormalizedScreenPresetData["phases"][number]["tracks"] = []
  for (const [index, item] of raw.slice(0, LIMITS.maxTracksPerPhase).entries()) {
    if (!isPlainObject(item)) continue
    const moduleId = cleanRefId(item.moduleId, LIMITS.idMax)
    if (!moduleId) continue
    const keyframes = Array.isArray(item.keyframes)
      ? item.keyframes
          .slice(0, LIMITS.maxKeyframesPerTrack)
          .map(normalizeKeyframe)
          .filter((k): k is NonNullable<typeof k> => k !== null)
      : []

    tracks.push({
      id: cleanRefId(item.id, LIMITS.idMax) ?? `track_${index}`,
      name: cleanText(item.name, LIMITS.labelMax, moduleId),
      moduleId,
      ...(typeof item.lane === "string" && VALID_LANES.includes(item.lane as any)
        ? { lane: item.lane as "camera" | "world" | "character" | "hud" | "audio" }
        : {}),
      enabled: item.enabled !== false,
      startTime: num(item.startTime, 0, LIMITS.maxPhaseMs, 0),
      duration: num(item.duration, 0, LIMITS.maxTrackMs, 1000),
      params: normalizeParams(item.params),
      keyframes,
    })
  }
  return tracks
}

function normalizeKeyframe(raw: unknown) {
  if (!isPlainObject(raw) || typeof raw.property !== "string") return null
  if (raw.property.length > 64 || raw.property.split(".").some((s) => !s || BLOCKED_KEYS.has(s))) return null
  const v = raw.value
  const value =
    typeof v === "number" && Number.isFinite(v)
      ? v
      : typeof v === "boolean"
        ? v
        : typeof v === "string"
          ? cleanText(v, 64, "", true)
          : Array.isArray(v) && v.length <= 4 && v.every((n) => typeof n === "number" && Number.isFinite(n))
            ? [...(v as number[])]
            : null
  if (value === null) return null
  return {
    time: num(raw.time, 0, LIMITS.maxTrackMs, 0),
    property: raw.property,
    value,
    easing: typeof raw.easing === "string" && EASE_RE.test(raw.easing) ? raw.easing : "linear",
  }
}

function normalizeParams(value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!isPlainObject(value)) return out
  for (const [key, v] of Object.entries(value).slice(0, 48)) {
    if (BLOCKED_KEYS.has(key) || key.length > 48) continue
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v
    else if (typeof v === "boolean") out[key] = v
    else if (typeof v === "string") out[key] = cleanText(v, 120, "", true)
    else if (Array.isArray(v) && v.length <= 16 && v.every((n) => typeof n === "number" && Number.isFinite(n))) {
      out[key] = [...(v as number[])]
    }
  }
  return out
}

function normalizeAdvance(raw: unknown): Record<string, unknown> {
  const timeout = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? clamp(v, 50, LIMITS.maxPhaseMs) : undefined

  if (isPlainObject(raw)) {
    switch (raw.kind) {
      case "input": {
        const t = timeout(raw.timeoutMs)
        const action = typeof raw.action === "string" && VALID_ACTIONS.includes(raw.action as any) ? raw.action : "respawn"
        return { kind: "input", action, ...(t ? { timeoutMs: t } : {}) }
      }
      case "signal": {
        const signal = cleanText(raw.signal, LIMITS.signalMax, "", true)
        const t = timeout(raw.timeoutMs)
        if (signal) return { kind: "signal", signal, ...(t ? { timeoutMs: t } : {}) }
        break
      }
      case "data": {
        const field = typeof raw.field === "string" && VALID_DATA_FIELDS.includes(raw.field as any) ? raw.field : "verified_kill"
        return { kind: "data", field, timeoutMs: timeout(raw.timeoutMs) ?? 1000 }
      }
      case "time": {
        if (raw.durationMs === "respawn_delay") return { kind: "time", durationMs: "respawn_delay" }
        return { kind: "time", durationMs: num(raw.durationMs, 0, LIMITS.maxPhaseMs, 1000) }
      }
    }
  }
  return { kind: "time", durationMs: 1000 }
}

function normalizeWorld(
  raw: unknown,
  ErrorClass: HttpErrorCtor,
): NormalizedScreenPresetData["world"] {
  if (raw === undefined) return undefined
  if (!isPlainObject(raw)) throw new ErrorClass(400, "world inválido")
  const out: NonNullable<NormalizedScreenPresetData["world"]> = {}
  if (typeof raw.timeScale === "number") out.timeScale = num(raw.timeScale, 0, 1, 1)
  if (typeof raw.desaturate === "number") out.desaturate = num(raw.desaturate, 0, 1, 0)
  if (typeof raw.freezeMs === "number") out.freezeMs = Math.round(num(raw.freezeMs, 0, 5000, 0))
  if (typeof raw.sky === "string" && VALID_SKY_IDS.has(raw.sky.trim())) out.sky = raw.sky.trim()
  return Object.keys(out).length > 0 ? out : undefined
}

function hasUnsafeKeys(value: unknown, depth: number): boolean {
  if (depth > 16 || !value || typeof value !== "object") return false
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeKeys(item, depth + 1))
  }
  const obj = value as Record<string, unknown>
  for (const key of BLOCKED_KEYS) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) return true
  }
  for (const child of Object.values(obj)) {
    if (hasUnsafeKeys(child, depth + 1)) return true
  }
  return false
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback
}

function cleanText(value: unknown, maxLen: number, fallback: string, allowEmpty = false): string {
  if (typeof value !== "string") return fallback
  const cleaned = value.replace(CONTROL_RE, "").replace(/\s+/g, " ").trim()
  if (!cleaned) return allowEmpty ? "" : fallback
  return Array.from(cleaned).slice(0, maxLen).join("")
}

function cleanColor(value: unknown, fallback: string): string {
  return typeof value === "string" && COLOR_RE.test(value.trim()) ? value.trim() : fallback
}

function cleanRefId(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLen || !ID_RE.test(trimmed)) return undefined
  return trimmed
}

function dedupeIds<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.map((item, i) => {
    const next = seen.has(item.id) ? { ...item, id: `${item.id}_${i}` } : item
    seen.add(next.id)
    return next
  })
}

async function createUniqueSlug(db: ScreenPresetDb, name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "screen-preset"

  let candidate = base
  let index = 1

  while (true) {
    const existing = await db.screenPreset.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
    if (!existing) return candidate
    index += 1
    candidate = `${base}-${index}`
  }
}
