import { AssetKind, Prisma, type Prisma as PrismaTypes } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { assertAssetUsable } from "./AssetService.js"
import { AuthError } from "./AuthService.js"
import { assertUiPacksUsableForMap } from "./UiPackService.js"
import { parseIdentity, readIdentity } from "../platform/GameIdentity.js"
import { forgetCatalog } from "../platform/catalogSnapshot.js"
import { validateMapMotion } from "./ViperMotionValidation.js"
import { createStandardCameraProfile } from "../shared/standardCameraProfile.js"

/** A furnished building is about 1.2 MB: room for a small town. */
export const MAX_MAP_BYTES = 16 * 1024 * 1024

export interface MapWriteInput {
  name?: unknown
  description?: unknown
  isPublished?: unknown
  data?: unknown
  notes?: unknown
  coverAssetId?: unknown
  identity?: unknown
}

export async function listMaps(scope: string | null, userId: string | null) {
  const where =
    scope === "mine"
      ? userId
        ? { ownerId: userId }
        : { id: "__no_authenticated_user__" }
      : scope === "all" && userId
        ? { OR: [{ isPublished: true }, { ownerId: userId }] }
        : { isPublished: true }

  const maps = await prisma.gameMap.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: mapListInclude,
    take: 80,
  })

  const objectCounts = maps.length
    ? await prisma.$queryRaw<Array<{ mapId: string; objectCount: number }>>(Prisma.sql`
      SELECT DISTINCT ON ("mapId")
        "mapId",
        CASE
          WHEN jsonb_typeof("data"->'objects') = 'array' THEN jsonb_array_length("data"->'objects')
          ELSE 0
        END AS "objectCount"
      FROM "GameMapVersion"
      WHERE "mapId" IN (${Prisma.join(maps.map((map) => map.id))})
      ORDER BY "mapId", "version" DESC
    `)
    : []
  const objectCountByMapId = new Map(objectCounts.map(({ mapId, objectCount }) => [mapId, Number(objectCount)]))

  return maps.map((map) => toMapDto(map, false, objectCountByMapId.get(map.id) ?? 0))
}

export async function getMap(identifier: string, userId: string | null) {
  const map = await prisma.gameMap.findFirst({
    where: {
      OR: [
        { id: identifier },
        { slug: identifier },
      ],
    },
    include: mapInclude,
  })

  if (!map) throw new AuthError(404, "Mapa no encontrado")
  assertCanReadMap(map.ownerId, map.isPublished, userId)

  return toMapDto(map, true)
}

/** Latest saved data of a room's map, or null when the room has no saved map. */
async function getSavedMapData(identifier: string): Promise<Record<string, unknown> | null> {
  const map = await prisma.gameMap.findFirst({
    where: { OR: [{ id: identifier }, { slug: identifier }] },
    include: {
      versions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { data: true },
      },
    },
  })
  const data = map?.versions[0]?.data
  return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null
}

/** The objects of a room's saved map, to know its characters. Null when the room has no saved map. */
export async function getSavedMapObjects(identifier: string, lobby = false): Promise<unknown[] | null> {
  const data = await getSavedMapData(identifier)
  if (!data) return null
  const objects = lobby ? (data.lobby as { objects?: unknown } | undefined)?.objects : data.objects
  return Array.isArray(objects) ? objects : []
}

/** Read the saved match rules for a room's map identifier on the server. */
export async function getSavedMapMatchConfig(identifier: string): Promise<unknown> {
  const gameConfig = (await getSavedMapData(identifier))?.gameConfig
  if (!gameConfig || typeof gameConfig !== "object" || Array.isArray(gameConfig)) return null
  return (gameConfig as Record<string, unknown>).match ?? null
}

export async function createMap(input: MapWriteInput, ownerId: string) {
  const name = normalizeName(input.name)
  const description = normalizeDescription(input.description)
  const isPublished = normalizeBoolean(input.isPublished, false)
  const data = normalizeMapData(input.data)
  const identity = input.identity === undefined ? {} : parseIdentity(input.identity)
  const notes = normalizeNotes(input.notes) ?? "Version inicial"
  const coverAssetId = normalizeCoverAssetId(input.coverAssetId)
  const slug = await createUniqueSlug(name)

  if (coverAssetId) {
    await assertAssetUsable(coverAssetId, ownerId, AssetKind.MAP_IMAGE)
  }
  await assertUiPacksUsableForMap(data, ownerId)

  const created = await prisma.$transaction(async (tx) => {
    const map = await tx.gameMap.create({
      data: {
        slug,
        name,
        description,
        ownerId,
        coverAssetId,
        isPublished,
        publishedAt: isPublished ? new Date() : null,
        ...identity,
      },
    })

    const version = await tx.gameMapVersion.create({
      data: {
        mapId: map.id,
        version: 1,
        data,
        notes,
      },
    })

    return tx.gameMap.update({
      where: { id: map.id },
      data: { currentVersionId: version.id },
      include: mapInclude,
    })
  }, MAP_WRITE_TRANSACTION)

  forgetCatalog()
  return toMapDto(created, true)
}

export async function updateMap(identifier: string, input: MapWriteInput, ownerId: string) {
  const saveStartedAt = performance.now()
  const existing = await prisma.gameMap.findFirst({
    where: {
      OR: [
        { id: identifier },
        { slug: identifier },
      ],
    },
    include: {
      versions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { version: true },
      },
    },
  })

  if (!existing) throw new AuthError(404, "Mapa no encontrado")
  assertOwnsMap(existing.ownerId, ownerId)

  const name = input.name === undefined ? undefined : normalizeName(input.name)
  const description = input.description === undefined ? undefined : normalizeDescription(input.description)
  const isPublished = input.isPublished === undefined ? undefined : normalizeBoolean(input.isPublished, false)
  const coverAssetId = input.coverAssetId === undefined ? undefined : normalizeCoverAssetId(input.coverAssetId)
  const identity = input.identity === undefined ? {} : parseIdentity(input.identity)
  const shouldCreateVersion = input.data !== undefined
  let payloadBytes = 0
  const normalizeStartedAt = performance.now()
  const data = shouldCreateVersion ? normalizeMapData(input.data, (size) => { payloadBytes = size }) : null
  const normalizeMs = performance.now() - normalizeStartedAt
  const notes = normalizeNotes(input.notes)

  if (coverAssetId) {
    await assertAssetUsable(coverAssetId, ownerId, AssetKind.MAP_IMAGE)
  }
  if (shouldCreateVersion && data) {
    await assertUiPacksUsableForMap(data, ownerId)
  }

  const transactionStartedAt = performance.now()
  const updated = await prisma.$transaction(async (tx) => {
    let currentVersionId = existing.currentVersionId

    if (shouldCreateVersion && data) {
      const latestVersion = existing.versions[0]?.version ?? 0
      const version = await tx.gameMapVersion.create({
        data: {
          mapId: existing.id,
          version: latestVersion + 1,
          data,
          notes: notes ?? `Guardado ${new Date().toISOString()}`,
        },
      })
      currentVersionId = version.id
    }

    if (isPublished) await tx.gameMap.updateMany({ where: { id: existing.id, publishedAt: null }, data: { publishedAt: new Date() } })

    return tx.gameMap.update({
      where: { id: existing.id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(isPublished !== undefined ? { isPublished } : {}),
        ...identity,
        ...(coverAssetId !== undefined ? { coverAssetId } : {}),
        ...(currentVersionId !== existing.currentVersionId ? { currentVersionId } : {}),
      },
      include: shouldCreateVersion ? mapSaveInclude : mapInclude,
    })
  }, MAP_WRITE_TRANSACTION)

  forgetCatalog()
  const transactionMs = performance.now() - transactionStartedAt
  const result = shouldCreateVersion
    ? toMapDto(updated, false, countObjects(data))
    : toMapDto(updated, true)
  console.info(`[MapSave] normalize=${normalizeMs.toFixed(1)}ms transaction=${transactionMs.toFixed(1)}ms total=${(performance.now() - saveStartedAt).toFixed(1)}ms bytes=${payloadBytes} objects=${result.objectCount}`)
  return result
}

export async function deleteMap(identifier: string, ownerId: string) {
  const map = await prisma.gameMap.findFirst({
    where: {
      OR: [
        { id: identifier },
        { slug: identifier },
      ],
    },
    select: {
      id: true,
      ownerId: true,
    },
  })

  if (!map) throw new AuthError(404, "Mapa no encontrado")
  assertOwnsMap(map.ownerId, ownerId)

  await prisma.gameMap.delete({ where: { id: map.id } })
  forgetCatalog()
  return { ok: true }
}

/**
 * Map versions carry the whole map JSON (hundreds of KB with emotes and screens). Prisma's default 5 s
 * interactive-transaction timeout failed real saves with HTTP 500 while the database was busy.
 */
const MAP_WRITE_TRANSACTION = { maxWait: 5_000, timeout: 15_000 } as const

const mapInclude = {
  owner: {
    select: {
      id: true,
      username: true,
      displayName: true,
    },
  },
  coverAsset: {
    select: {
      id: true,
      kind: true,
      mimeType: true,
      width: true,
      height: true,
      publicUrl: true,
    },
  },
  versions: {
    orderBy: { version: "desc" },
    take: 1,
    select: {
      id: true,
      version: true,
      data: true,
      notes: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      versions: true,
      matches: true,
    },
  },
} satisfies Prisma.GameMapInclude

const mapListInclude = {
  ...mapInclude,
  versions: {
    orderBy: { version: "desc" },
    take: 1,
    select: {
      id: true,
      version: true,
      notes: true,
      createdAt: true,
    },
  },
} satisfies PrismaTypes.GameMapInclude

// A successful save only needs version metadata. The client already has the snapshot
// it submitted, so fetching and returning the full JSON document here wastes DB and
// network time on every save.
const mapSaveInclude = {
  owner: {
    select: {
      id: true,
      username: true,
      displayName: true,
    },
  },
  coverAsset: {
    select: {
      id: true,
      kind: true,
      mimeType: true,
      width: true,
      height: true,
      publicUrl: true,
    },
  },
  versions: {
    orderBy: { version: "desc" },
    take: 1,
    select: {
      id: true,
      version: true,
      notes: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      versions: true,
      matches: true,
    },
  },
} satisfies PrismaTypes.GameMapInclude

type MapWithInclude = PrismaTypes.GameMapGetPayload<{ include: typeof mapInclude }>
type MapListWithInclude = PrismaTypes.GameMapGetPayload<{ include: typeof mapListInclude }>
type MapSaveWithInclude = PrismaTypes.GameMapGetPayload<{ include: typeof mapSaveInclude }>

function toMapDto(map: MapWithInclude | MapListWithInclude | MapSaveWithInclude, includeData: boolean, listedObjectCount?: number) {
  const currentVersion = map.versions[0] ?? null
  const data = currentVersion && "data" in currentVersion ? currentVersion.data : null

  return {
    id: map.id,
    slug: map.slug,
    name: map.name,
    description: map.description,
    isPublished: map.isPublished,
    identity: readIdentity(map),
    publishedAt: map.publishedAt ?? null,
    ownerId: map.ownerId,
    owner: map.owner,
    coverAssetId: map.coverAssetId,
    coverAsset: map.coverAsset
      ? {
        ...map.coverAsset,
        fileUrl: map.coverAsset.publicUrl || `/api/assets/${encodeURIComponent(map.coverAsset.id)}/file`,
      }
      : null,
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
    currentVersionId: map.currentVersionId,
    version: currentVersion?.version ?? 0,
    objectCount: listedObjectCount ?? countObjects(data),
    matchCount: map._count.matches,
    versionCount: map._count.versions,
    currentVersion: currentVersion
      ? {
        id: currentVersion.id,
        version: currentVersion.version,
        notes: currentVersion.notes,
        createdAt: currentVersion.createdAt,
        ...(includeData ? { data } : {}),
      }
      : null,
  }
}

async function createUniqueSlug(name: string) {
  const base = slugify(name) || "mapa"

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const suffix = attempt === 0 ? "" : `-${attempt + 1}`
    const slug = `${base}${suffix}`
    const exists = await prisma.gameMap.findUnique({
      where: { slug },
      select: { id: true },
    })
    if (!exists) return slug
  }

  return `${base}-${Date.now().toString(36)}`
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

function normalizeName(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    throw new AuthError(400, "Nombre de mapa requerido")
  }

  const name = value.trim()
  if (name.length < 3 || name.length > 80) {
    throw new AuthError(400, "El nombre debe tener entre 3 y 80 caracteres")
  }
  return name
}

function normalizeDescription(value: unknown) {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") throw new AuthError(400, "Descripcion invalida")
  return value.trim().slice(0, 500) || null
}

function normalizeNotes(value: unknown) {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") throw new AuthError(400, "Notas invalidas")
  return value.trim().slice(0, 240) || null
}

function normalizeCoverAssetId(value: unknown) {
  if (value === undefined || value === null || value === "") return null
  if (typeof value !== "string") throw new AuthError(400, "Imagen de mapa invalida")
  const id = value.trim()
  if (!id || id.length > 120) throw new AuthError(400, "Imagen de mapa invalida")
  return id
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  if (value === undefined || value === null) return fallback
  if (typeof value !== "boolean") throw new AuthError(400, "Valor booleano invalido")
  return value
}

function normalizeMapData(value: unknown, onSize?: (bytes: number) => void): Prisma.InputJsonValue {
  const defaultSkyboxType = "skybox:/assets/skybox/Cubemap/Cubemap_Sky_04-512x512.png"
  const data = value ?? {
    gameVersion: "1.0",
    timestamp: Date.now(),
    objects: [],
    gameConfig: { sequences: [], cameraProfiles: [createStandardCameraProfile()] },
    environmentConfig: {
      mapSizeX: 100,
      mapSizeZ: 100,
      invisibleWalls: false,
      fallDeath: true,
      fallDeathY: -20,
      skyType: defaultSkyboxType,
    },
    playerConfig: { roles: [], assignments: {} },
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new AuthError(400, "Datos de mapa invalidos")
  }

  validateMapMotion(data as Record<string, unknown>)

  try {
    const json = JSON.stringify(data)
    const bytes = Buffer.byteLength(json, "utf8")
    onSize?.(bytes)
    if (bytes > MAX_MAP_BYTES) {
      throw new AuthError(413, `El mapa pesa ${(bytes / 1024 / 1024).toFixed(1)} MB y el máximo es ${MAX_MAP_BYTES / 1024 / 1024} MB`)
    }
    return JSON.parse(json) as Prisma.InputJsonValue
  } catch (err) {
    if (err instanceof AuthError) throw err
    throw new AuthError(400, "El mapa debe ser JSON valido")
  }
}

function countObjects(data: unknown) {
  if (typeof data !== "object" || data === null || !("objects" in data)) return 0
  const objects = (data as { objects?: unknown }).objects
  return Array.isArray(objects) ? objects.length : 0
}

function assertCanReadMap(ownerId: string | null, isPublished: boolean, userId: string | null) {
  if (isPublished || ownerId === userId) return
  throw new AuthError(403, "No tienes acceso a este mapa")
}

function assertOwnsMap(ownerId: string | null, userId: string) {
  if (ownerId === userId) return
  throw new AuthError(403, "Solo el creador puede modificar este mapa")
}
