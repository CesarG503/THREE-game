import { type Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import {
  UI_PACK_LIMITS,
  extractReferencedUiPackIds,
  validateServerUiPack,
} from "../shared/uiPackRules.js"
import { AuthError } from "./AuthService.js"

export interface UiPackWriteInput {
  pack?: unknown
  notes?: unknown
}

const packInclude = {
  versions: {
    orderBy: { version: "desc" as const },
    take: 1,
  },
}

type UiPackRecord = Prisma.UiPackGetPayload<{ include: typeof packInclude }>

/**
 * Lists ONLY the UI packs owned by `ownerId`. Private packs are never
 * exposed to other accounts' libraries.
 */
export async function listMyUiPacks(ownerId: string) {
  const packs = await prisma.uiPack.findMany({
    where: { ownerId },
    orderBy: { updatedAt: "desc" },
    include: packInclude,
    take: UI_PACK_LIMITS.maxPacksPerUser,
  })
  return packs.map(toDto)
}

/**
 * Fetches a single pack strictly scoped to `ownerId`.
 * Returns 404 for both missing packs and packs owned by someone else
 * so private IDs cannot be probed.
 */
export async function getMyUiPack(idOrSlug: string, ownerId: string) {
  const pack = await prisma.uiPack.findFirst({
    where: {
      ownerId,
      OR: [{ id: idOrSlug }, { slug: idOrSlug }],
    },
    include: packInclude,
  })
  if (!pack) throw new AuthError(404, "Paquete UI no encontrado en tu cuenta")
  return toDto(pack)
}

/**
 * Creates or updates a versioned UI pack strictly under the authenticated
 * user's `ownerId`. Rejects reserved built-in theme IDs and invalid schemas.
 */
export async function saveUiPack(input: UiPackWriteInput, ownerId: string) {
  const validation = validateServerUiPack(input?.pack)
  if (!validation.ok) {
    throw new AuthError(400, validation.errors.join(" "))
  }

  const doc = input.pack as Record<string, unknown>
  const slug = (doc.id as string).trim()
  const name = (doc.name as string).trim().slice(0, 80)
  const description =
    typeof doc.description === "string" ? doc.description.trim().slice(0, 300) || null : null
  const version =
    typeof doc.version === "string" && doc.version.trim()
      ? doc.version.trim().slice(0, 32)
      : "1.0.0"
  const notes =
    typeof input?.notes === "string" && input.notes.trim()
      ? input.notes.trim().slice(0, 200)
      : null

  const existing = await prisma.uiPack.findUnique({
    where: { ownerId_slug: { ownerId, slug } },
    include: packInclude,
  })

  if (!existing) {
    const count = await prisma.uiPack.count({ where: { ownerId } })
    if (count >= UI_PACK_LIMITS.maxPacksPerUser) {
      throw new AuthError(
        400,
        `Tu cuenta ya alcanzó el límite de ${UI_PACK_LIMITS.maxPacksPerUser} paquetes UI.`,
      )
    }
  }

  const data = doc as Prisma.InputJsonValue

  const saved = await prisma.$transaction(async (tx) => {
    if (!existing) {
      const created = await tx.uiPack.create({
        data: { ownerId, slug, name, description, version },
      })
      const createdVersion = await tx.uiPackVersion.create({
        data: {
          packId: created.id,
          version: 1,
          data,
          notes: notes ?? "Versión inicial",
        },
      })
      return tx.uiPack.update({
        where: { id: created.id },
        data: { currentVersionId: createdVersion.id },
        include: packInclude,
      })
    }

    const latestVersion = existing.versions[0]?.version ?? 0
    const nextVersion = await tx.uiPackVersion.create({
      data: {
        packId: existing.id,
        version: latestVersion + 1,
        data,
        notes: notes ?? `Actualización ${new Date().toISOString()}`,
      },
    })
    return tx.uiPack.update({
      where: { id: existing.id },
      data: {
        name,
        description,
        version,
        currentVersionId: nextVersion.id,
      },
      include: packInclude,
    })
  })

  return { ...toDto(saved), updated: Boolean(existing) }
}

/**
 * Deletes a UI pack strictly scoped to `ownerId`.
 */
export async function deleteUiPack(idOrSlug: string, ownerId: string) {
  const existing = await prisma.uiPack.findFirst({
    where: {
      ownerId,
      OR: [{ id: idOrSlug }, { slug: idOrSlug }],
    },
    select: { id: true },
  })
  if (!existing) throw new AuthError(404, "Paquete UI no encontrado en tu cuenta")
  await prisma.uiPack.delete({ where: { id: existing.id } })
  return { ok: true }
}

/**
 * Security gate invoked by `MapService.createMap` and `MapService.updateMap`.
 * Ensures a creator can NEVER reference another user's private UI pack inside
 * their own map version.
 */
export async function assertUiPacksUsableForMap(
  mapData: unknown,
  mapOwnerId: string,
): Promise<void> {
  const referenced = extractReferencedUiPackIds(mapData)
  if (referenced.length === 0) return

  const owned = await prisma.uiPack.findMany({
    where: {
      ownerId: mapOwnerId,
      OR: [{ id: { in: referenced } }, { slug: { in: referenced } }],
    },
    select: { id: true, slug: true },
  })

  const allowed = new Set<string>()
  for (const row of owned) {
    allowed.add(row.id)
    allowed.add(row.slug)
  }

  const forbidden = referenced.filter((id) => !allowed.has(id))
  if (forbidden.length > 0) {
    throw new AuthError(
      403,
      `No tienes permiso para usar el paquete UI "${forbidden[0]}" en este mapa. Solo puedes usar temas base o paquetes propios.`,
    )
  }
}

/**
 * Delivers ONLY the UI packs explicitly attached to a specific readable map,
 * allowing players to render the map owner's HUD while keeping the creator's
 * library strictly private.
 */
export async function getUiPacksForMap(
  mapIdentifier: string,
  requesterUserId: string | null,
) {
  const map = await prisma.gameMap.findFirst({
    where: { OR: [{ id: mapIdentifier }, { slug: mapIdentifier }] },
    include: {
      versions: {
        orderBy: { version: "desc" },
        take: 1,
      },
    },
  })
  if (!map) throw new AuthError(404, "Mapa no encontrado")
  if (!map.isPublished && map.ownerId !== requesterUserId) {
    throw new AuthError(403, "No tienes acceso a este mapa")
  }
  if (!map.ownerId) return []

  const latestData = map.versions[0]?.data
  const referenced = extractReferencedUiPackIds(latestData)
  if (referenced.length === 0) return []

  const packs = await prisma.uiPack.findMany({
    where: {
      ownerId: map.ownerId,
      OR: [{ id: { in: referenced } }, { slug: { in: referenced } }],
    },
    include: packInclude,
  })
  return packs.map((p) => ({
    slug: p.slug,
    name: p.name,
    version: p.version,
    pack: p.versions[0]?.data ?? null,
  }))
}

function toDto(record: UiPackRecord) {
  const latest = record.versions[0]
  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    description: record.description,
    version: record.version,
    versionNumber: latest?.version ?? 0,
    ownerId: record.ownerId,
    pack: latest?.data ?? null,
    updatedAt: record.updatedAt.toISOString(),
  }
}
