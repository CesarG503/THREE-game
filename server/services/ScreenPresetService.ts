import type { Prisma, ScreenPresetKind } from "@prisma/client"
import { assertValidMotionComposition } from "./ViperMotionValidation.js"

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
  basic: Record<string, unknown>
  phases: Array<Record<string, unknown>>
  world?: Record<string, unknown>
  motion?: Record<string, unknown>
}

export class ScreenPresetValidationError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type HttpErrorCtor = new (status: number, message: string) => Error & { status: number }

export interface ScreenPresetTx {
  screenPreset: {
    create(args: { data: Record<string, unknown> }): Promise<{ id: string }>
    update(args: {
      where: { id: string }
      data: Record<string, unknown>
      include: Readonly<Record<string, unknown>>
    }): Promise<any>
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
    findMany(args: Record<string, unknown>): Promise<any[]>
    findFirst(args: Record<string, unknown>): Promise<any>
    findUnique(args: { where: { slug: string }; select: { id: true } }): Promise<{ id: string } | null>
    delete(args: { where: { id: string } }): Promise<unknown>
  }
  gameMap?: {
    findFirst(args: Record<string, unknown>): Promise<any>
  }
  asset?: {
    findMany(args: { where: { id: { in: string[] } }; select: { id: true; name: true; visibility: true } }): Promise<Array<{ id: string; name: string | null; visibility: string }>>
  }
  gameMapVersion?: {
    findUnique(args: { where: { id: string }; select: Record<string, unknown> }): Promise<any>
  }
  $transaction<T>(fn: (tx: ScreenPresetTx) => Promise<T>): Promise<T>
}

const MAX_SCREEN_PRESET_BYTES = 2 * 1024 * 1024
const MAX_PHASE_MS = 60_000
const VALID_KINDS: readonly ScreenPresetKindValue[] = ["LOADING", "TRANSITION", "DEATH"]
/** Kinds listed when a request names none: the screen slots' kinds. DEATH presets are listed only when asked by name, so clients that predate them never offer a death composition for a loading or transition slot. */
const DEFAULT_LIST_KINDS: readonly ScreenPresetKindValue[] = ["LOADING", "TRANSITION"]
const VALID_PROGRESS_MODES = ["none", "bar", "radial", "text", "timeline"] as const
const ASSET_REF_KEYS = [
  "backgroundImageAssetId",
  "backgroundVideoAssetId",
  "logoAssetId",
  "musicAssetId",
  "sfxAssetId",
] as const
const MAP_SCREEN_REF_KEYS = [
  "loadingPresetId",
  "transitionInPresetId",
  "transitionOutPresetId",
] as const
const ID_RE = /^[a-z0-9][a-z0-9_.:-]*$/i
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
    orderBy: { version: "desc" },
    select: {
      id: true,
      version: true,
      notes: true,
      createdAt: true,
      data: true,
    },
  },
} as const

type ScreenPresetRecord = Prisma.ScreenPresetGetPayload<{ include: typeof screenPresetInclude }>
type ProgressMode = (typeof VALID_PROGRESS_MODES)[number]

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

    where.kind = kindInput ? normalizeScreenPresetKind(kindInput, ErrorClass) : { in: [...DEFAULT_LIST_KINDS] }

    if (scope === "mine") {
      where.ownerId = userId ?? "__no_authenticated_user__"
    } else if (scope === "all" && userId) {
      where.OR = [{ isPublished: true }, { ownerId: userId }]
    } else {
      where.isPublished = true
    }

    const presets = (await db.screenPreset.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      include: screenPresetInclude,
      take: 100,
    })) as ScreenPresetRecord[]

    return presets.map((preset) => toScreenPresetDto(preset, includeData))
  }

  async function isPresetReferencedByPublishedMap(
    preset: Pick<ScreenPresetRecord, "id" | "slug">,
    mapIdentifier: string | null | undefined,
  ): Promise<boolean> {
    const cleanMapId = typeof mapIdentifier === "string" ? mapIdentifier.trim() : ""
    if (!cleanMapId || !db.gameMap) return false

    const map = (await db.gameMap.findFirst({
      where: byIdOrSlug(cleanMapId),
      select: {
        id: true,
        slug: true,
        isPublished: true,
        currentVersionId: true,
        versions: {
          orderBy: { version: "desc" },
          take: 1,
          select: {
            id: true,
            version: true,
            data: true,
          },
        },
      },
    })) as {
      id: string
      slug?: string | null
      isPublished: boolean
      currentVersionId?: string | null
      versions?: Array<{ id: string; version?: number; data: unknown }>
    } | null

    if (!map || map.isPublished !== true) return false

    const versions = Array.isArray(map.versions) ? map.versions : []
    let currentVersion =
      (map.currentVersionId ? versions.find((v) => v.id === map.currentVersionId) : undefined) ?? null

    if (!currentVersion && map.currentVersionId && db.gameMapVersion) {
      currentVersion = (await db.gameMapVersion.findUnique({
        where: { id: map.currentVersionId },
        select: { id: true, version: true, data: true },
      })) as { id: string; version?: number; data: unknown } | null
    }

    if (!currentVersion) {
      currentVersion = versions[0] ?? null
    }

    const refs = extractMapScreenPresetRefs(currentVersion?.data)
    return refs.includes(preset.id) || (Boolean(preset.slug) && refs.includes(preset.slug))
  }

  async function getScreenPreset(
    identifier: string,
    userId: string | null,
    versionNumber?: number | null,
    mapId?: string | null,
  ) {
    const preset = (await db.screenPreset.findFirst({
      where: byIdOrSlug(identifier),
      include: screenPresetInclude,
    })) as ScreenPresetRecord | null

    if (!preset) throw new ErrorClass(404, "Screen preset no encontrado")

    const canReadDirectly = canReadScreenPresetDirectly(preset.ownerId, preset.isPublished, userId)
    const allowedByPublishedMap = canReadDirectly
      ? false
      : await isPresetReferencedByPublishedMap(preset, mapId)
    assertCanReadScreenPreset(preset.ownerId, preset.isPublished, userId, ErrorClass, allowedByPublishedMap)

    return toScreenPresetDto(preset, true, canReadDirectly ? versionNumber : undefined)
  }

  /**
   * A published preset is read by anyone: every asset it references must be readable by others too.
   * Private assets are never made public here; the creator swaps them or keeps the preset private.
   */
  async function assertPublishableAssets(data: unknown) {
    const ids = collectAssetIds(data)
    if (!ids.length || !db.asset) return
    const found = await db.asset.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, visibility: true } })
    const blocked = found.filter((asset) => asset.visibility === "PRIVATE")
    if (blocked.length) {
      const names = blocked.slice(0, 3).map((asset) => `«${asset.name || asset.id}»`).join(", ")
      throw new ErrorClass(400, `No se puede publicar: usa recursos privados que otros no pueden cargar (${names}${blocked.length > 3 ? "…" : ""}). Cámbialos por recursos públicos o no listados, o deja el preset privado.`)
    }
  }

  async function createScreenPreset(input: ScreenPresetWriteInput, ownerId: string) {
    const name = normalizeName(input.name, ErrorClass)
    const description = normalizeOptionalText(input.description, 500, "Descripción inválida", ErrorClass)
    const rawDataKind = isPlainObject(input.data) ? input.data.kind : undefined
    const kind = normalizeScreenPresetKind(input.kind ?? rawDataKind, ErrorClass)
    const isPublished = normalizeBoolean(input.isPublished, false, ErrorClass)
    const data = normalizeScreenPresetData(input.data, kind, ErrorClass)
    const notes = normalizeOptionalText(input.notes, 300, "Notas de versión inválidas", ErrorClass) ?? "Versión inicial del screen preset"
    if (isPublished) await assertPublishableAssets(data)
    const slug = await createUniqueSlug(db, name)

    const created = (await db.$transaction(async (tx) => {
      const preset = await tx.screenPreset.create({
        data: { slug, name, description, kind, ownerId, isPublished },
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
    })) as ScreenPresetRecord

    return toScreenPresetDto(created, true)
  }

  async function updateScreenPreset(
    identifier: string,
    input: ScreenPresetWriteInput,
    ownerId: string,
  ) {
    const existing = (await db.screenPreset.findFirst({
      where: byIdOrSlug(identifier),
      include: {
        versions: {
          orderBy: { version: "desc" },
          take: 1,
          select: { version: true, data: true },
        },
      },
    })) as {
      id: string
      ownerId: string | null
      kind: ScreenPresetKindValue
      isPublished?: boolean
      currentVersionId: string | null
      versions: Array<{ version: number; data?: unknown }>
    } | null

    if (!existing) throw new ErrorClass(404, "Screen preset no encontrado")
    assertOwnsScreenPreset(existing.ownerId, ownerId, ErrorClass)

    const name = input.name === undefined ? undefined : normalizeName(input.name, ErrorClass)
    const description = input.description === undefined ? undefined : normalizeOptionalText(input.description, 500, "Descripción inválida", ErrorClass)
    const kind = input.kind === undefined ? undefined : normalizeScreenPresetKind(input.kind, ErrorClass)
    const isPublished = input.isPublished === undefined ? undefined : normalizeBoolean(input.isPublished, false, ErrorClass)
    const shouldCreateVersion = input.data !== undefined
    const data = shouldCreateVersion ? normalizeScreenPresetData(input.data, kind ?? existing.kind, ErrorClass) : null
    const notes = normalizeOptionalText(input.notes, 300, "Notas de versión inválidas", ErrorClass)
    if (isPublished ?? existing.isPublished === true) {
      if (data) await assertPublishableAssets(data)
      else if (isPublished === true) {
        await assertPublishableAssets(existing.versions[0]?.data)
      }
    }

    const updated = (await db.$transaction(async (tx) => {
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
    })) as ScreenPresetRecord

    return toScreenPresetDto(updated, true)
  }

  async function createScreenPresetVersion(
    identifier: string,
    input: ScreenPresetVersionInput,
    ownerId: string,
  ) {
    if (!isPlainObject(input) || input.data === undefined) {
      throw new ErrorClass(400, "Datos de la nueva versión requeridos")
    }
    return updateScreenPreset(identifier, { data: input.data, notes: input.notes }, ownerId)
  }

  async function deleteScreenPreset(identifier: string, ownerId: string) {
    const existing = (await db.screenPreset.findFirst({
      where: byIdOrSlug(identifier),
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

export async function listScreenPresets(scope: string | null, userId: string | null, kind: string | null = null, includeData: boolean = false) {
  return (await getDefaultService()).listScreenPresets(scope, userId, kind, includeData)
}

export async function getScreenPreset(
  identifier: string,
  userId: string | null,
  versionNumber?: number | null,
  mapId?: string | null,
) {
  return (await getDefaultService()).getScreenPreset(identifier, userId, versionNumber, mapId)
}

export async function createScreenPreset(input: ScreenPresetWriteInput, ownerId: string) {
  return (await getDefaultService()).createScreenPreset(input, ownerId)
}

export async function updateScreenPreset(identifier: string, input: ScreenPresetWriteInput, ownerId: string) {
  return (await getDefaultService()).updateScreenPreset(identifier, input, ownerId)
}

export async function createScreenPresetVersion(identifier: string, input: ScreenPresetVersionInput, ownerId: string) {
  return (await getDefaultService()).createScreenPresetVersion(identifier, input, ownerId)
}

export async function deleteScreenPreset(identifier: string, ownerId: string) {
  return (await getDefaultService()).deleteScreenPreset(identifier, ownerId)
}

function byIdOrSlug(identifier: string) {
  return { OR: [{ id: identifier }, { slug: identifier }] }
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

  const versionData = targetVersion?.data as { phases?: unknown[] } | null | undefined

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

export function extractMapScreenPresetRefs(mapData: unknown): string[] {
  if (!isPlainObject(mapData)) return []
  const gameConfig = mapData.gameConfig
  if (!isPlainObject(gameConfig)) return []
  const screens = gameConfig.screens
  if (!isPlainObject(screens)) return []

  const refs: string[] = []
  for (const key of MAP_SCREEN_REF_KEYS) {
    const val = screens[key]
    if (typeof val !== "string") continue
    const trimmed = val.trim()
    if (trimmed && !refs.includes(trimmed)) refs.push(trimmed)
  }
  return refs
}

function canReadScreenPresetDirectly(
  ownerId: string | null,
  isPublished: boolean,
  userId: string | null,
): boolean {
  return isPublished || Boolean(userId && ownerId === userId)
}

function assertCanReadScreenPreset(
  ownerId: string | null,
  isPublished: boolean,
  userId: string | null,
  ErrorClass: HttpErrorCtor,
  allowedByPublishedMap: boolean = false,
) {
  if (canReadScreenPresetDirectly(ownerId, isPublished, userId) || allowedByPublishedMap) return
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

function normalizeOptionalText(
  value: unknown,
  maxLen: number,
  errorMessage: string,
  ErrorClass: HttpErrorCtor,
): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== "string") throw new ErrorClass(400, errorMessage)
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLen) : null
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
    throw new ErrorClass(400, "Tipo de screen preset requerido (LOADING, TRANSITION o DEATH)")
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
    throw new ErrorClass(400, "Tipo de screen preset requerido (LOADING, TRANSITION o DEATH)")
  }

  const isLoading = kind === "LOADING"
  const isDeath = kind === "DEATH"
  if (isDeath && value.motion === undefined) {
    throw new ErrorClass(400, "Un preset de muerte guarda una composición Viper Motion (motion)")
  }
  if (value.minDurationMs !== undefined && (typeof value.minDurationMs !== "number" || !Number.isFinite(value.minDurationMs))) {
    throw new ErrorClass(400, "minDurationMs inválido")
  }
  const rawMinDuration = typeof value.minDurationMs === "number" ? value.minDurationMs : isLoading ? 600 : 400
  const minDurationMs = Math.round(Math.min(MAX_PHASE_MS, Math.max(0, rawMinDuration)))

  if (value.world !== undefined && !isPlainObject(value.world)) {
    throw new ErrorClass(400, "world inválido")
  }
  const world = isPlainObject(value.world) && Object.keys(value.world).length > 0 ? value.world : undefined

  let motion: Record<string, unknown> | undefined
  if (value.motion !== undefined) {
    try {
      assertValidMotionComposition(value.motion, isDeath ? "death" : isLoading ? "loading" : "transition")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Viper Motion: composicion invalida"
      throw new ErrorClass(400, message)
    }
    motion = value.motion as Record<string, unknown>
  }

  return {
    version: 1,
    kind,
    minDurationMs,
    progressBinding: normalizeProgressBinding(value.progressBinding, isLoading, ErrorClass),
    assets: normalizeAssets(value.assets, ErrorClass),
    basic: normalizeBasic(value.basic, isLoading, ErrorClass),
    phases: normalizePhases(value.phases, isLoading, ErrorClass),
    ...(world ? { world } : {}),
    ...(motion !== undefined ? { motion } : {}),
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
  if (!isPlainObject(raw)) throw new ErrorClass(400, "progressBinding inválido")

  let mode: ProgressMode = isLoading ? "bar" : "none"
  if (raw.mode !== undefined) {
    if (typeof raw.mode !== "string" || !(VALID_PROGRESS_MODES as readonly string[]).includes(raw.mode)) {
      throw new ErrorClass(400, "Modo de progressBinding inválido")
    }
    mode = raw.mode as ProgressMode
  }

  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
    throw new ErrorClass(400, "progressBinding.enabled debe ser booleano")
  }

  let targetId: string | undefined
  if (raw.targetId !== undefined && raw.targetId !== null && raw.targetId !== "") {
    targetId = cleanRefId(raw.targetId, 48)
    if (!targetId) throw new ErrorClass(400, "progressBinding.targetId inválido")
  }

  const labelTemplate = typeof raw.labelTemplate === "string"
    ? raw.labelTemplate.trim().slice(0, 80) || undefined
    : undefined

  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : isLoading,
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
  if (!isPlainObject(raw)) throw new ErrorClass(400, "assets inválido")

  const out: NormalizedScreenPresetData["assets"] = {}
  for (const key of ASSET_REF_KEYS) {
    const val = raw[key]
    if (val === undefined || val === null || val === "") continue
    const cleaned = cleanRefId(val, 120)
    if (!cleaned) throw new ErrorClass(400, `Referencia de asset inválida en ${key}`)
    out[key] = cleaned
  }

  if (raw.extraAssetIds !== undefined) {
    if (!Array.isArray(raw.extraAssetIds)) throw new ErrorClass(400, "assets.extraAssetIds debe ser un arreglo")
    const extras: string[] = []
    for (const item of raw.extraAssetIds.slice(0, 24)) {
      const cleaned = cleanRefId(item, 120)
      if (!cleaned) throw new ErrorClass(400, "Referencia de asset inválida en extraAssetIds")
      if (!extras.includes(cleaned)) extras.push(cleaned)
    }
    if (extras.length > 0) out.extraAssetIds = extras
  }

  return out
}

function normalizeBasic(raw: unknown, isLoading: boolean, ErrorClass: HttpErrorCtor): Record<string, unknown> {
  const defaults = {
    tone: "neutral",
    palette: { accent: "#00d2ff", background: "#090b0e" },
    title: isLoading ? "CARGANDO" : "",
    subtitle: isLoading ? "Preparando la experiencia..." : "",
  }
  if (raw === undefined) return defaults
  if (!isPlainObject(raw)) throw new ErrorClass(400, "basic inválido")
  return {
    ...defaults,
    ...raw,
    palette: isPlainObject(raw.palette) ? { ...defaults.palette, ...raw.palette } : defaults.palette,
  }
}

function normalizePhases(raw: unknown, isLoading: boolean, ErrorClass: HttpErrorCtor): Array<Record<string, unknown>> {
  if (raw === undefined) {
    return [{
      id: "phase_0",
      name: isLoading ? "Carga" : "Transición",
      advance: { kind: "time", durationMs: isLoading ? 1500 : 600 },
      tracks: [],
    }]
  }
  if (!Array.isArray(raw)) throw new ErrorClass(400, "phases debe ser un arreglo")

  return raw.slice(0, 8).map((item, index) => {
    if (!isPlainObject(item)) throw new ErrorClass(400, "Fase inválida en phases")
    if (item.tracks !== undefined && !Array.isArray(item.tracks)) {
      throw new ErrorClass(400, "tracks debe ser un arreglo")
    }
    if (item.world !== undefined && !isPlainObject(item.world)) {
      throw new ErrorClass(400, "world inválido")
    }
    return {
      ...item,
      id: cleanRefId(item.id, 48) ?? `phase_${index}`,
      tracks: Array.isArray(item.tracks) ? item.tracks.slice(0, 32) : [],
    }
  })
}

/** Asset ids a preset references: any `assetId` / `…AssetId` string and `…AssetIds` lists, at any depth (bounded). */
export function collectAssetIds(value: unknown): string[] {
  const ids = new Set<string>()
  const walk = (node: unknown, depth: number) => {
    if (depth > 12 || ids.size > 200 || node === null || typeof node !== "object") return
    if (Array.isArray(node)) { for (const item of node) walk(item, depth + 1); return }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (/assetId$/i.test(key) && typeof child === "string" && child) ids.add(child)
      else if (/assetIds$/i.test(key) && Array.isArray(child)) for (const id of child) { if (typeof id === "string" && id) ids.add(id) }
      else walk(child, depth + 1)
    }
  }
  walk(value, 0)
  return [...ids]
}

function hasUnsafeKeys(value: unknown, depth: number): boolean {
  if (depth > 16 || !value || typeof value !== "object") return false
  if (Array.isArray(value)) return value.some((item) => hasUnsafeKeys(item, depth + 1))
  const obj = value as Record<string, unknown>
  for (const key of BLOCKED_KEYS) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) return true
  }
  return Object.values(obj).some((child) => hasUnsafeKeys(child, depth + 1))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function cleanRefId(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLen || !ID_RE.test(trimmed)) return undefined
  return trimmed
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
