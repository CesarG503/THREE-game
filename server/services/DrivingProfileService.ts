import { type Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { DRIVING_LIMITS, drivingName, readDriving } from "../shared/vehicleDriving.js"
import { AuthError } from "./AuthService.js"

/** Ways of driving that each account keeps for its own vehicles. Nobody else can see them. */
export async function listDrivingProfiles(ownerId: string) {
  const items = await prisma.drivingProfileItem.findMany({ where: { ownerId }, orderBy: { name: "asc" } })
  return items.map(toDto)
}

/** Saves under a name: the same name for the same kind of vehicle updates what was there. */
export async function saveDrivingProfile(input: { name?: unknown; profile?: unknown } | null, ownerId: string) {
  const name = drivingName(input?.name)
  if (!name) throw new AuthError(400, "El perfil necesita un nombre")
  const profile = readDriving(input?.profile)
  if (!profile) throw new AuthError(400, "Perfil de conducción inválido")
  const key = { ownerId_controller_name: { ownerId, controller: profile.controller, name } }
  const existing = await prisma.drivingProfileItem.findUnique({ where: key, select: { id: true } })
  if (!existing && (await prisma.drivingProfileItem.count({ where: { ownerId } })) >= DRIVING_LIMITS.items) {
    throw new AuthError(400, `Ya tenés ${DRIVING_LIMITS.items} perfiles guardados`)
  }
  const data = profile as unknown as Prisma.InputJsonValue
  return toDto(await prisma.drivingProfileItem.upsert({ where: key, update: { data }, create: { ownerId, controller: profile.controller, name, data } }))
}

export async function renameDrivingProfile(id: string, input: { name?: unknown } | null, ownerId: string) {
  const name = drivingName(input?.name)
  if (!name) throw new AuthError(400, "El perfil necesita un nombre")
  const own = await prisma.drivingProfileItem.findFirst({ where: { id, ownerId } })
  if (!own) throw new AuthError(404, "Ese perfil no está entre los tuyos")
  const taken = await prisma.drivingProfileItem.findFirst({ where: { ownerId, controller: own.controller, name, NOT: { id } }, select: { id: true } })
  if (taken) throw new AuthError(409, "Ya tenés un perfil con ese nombre")
  return toDto(await prisma.drivingProfileItem.update({ where: { id }, data: { name } }))
}

export async function deleteDrivingProfile(id: string, ownerId: string) {
  const { count } = await prisma.drivingProfileItem.deleteMany({ where: { id, ownerId } })
  if (!count) throw new AuthError(404, "Ese perfil no está entre los tuyos")
  return { ok: true }
}

function toDto(item: { id: string; name: string; data: Prisma.JsonValue }) {
  return { id: item.id, name: item.name, profile: item.data }
}
