import { createHash } from "node:crypto"
import { readFile, readdir } from "node:fs/promises"
import { AssetKind, AssetVisibility, type Prisma } from "@prisma/client"
import { prisma } from "../db/prisma.js"
import { forgetCatalog } from "../platform/catalogSnapshot.js"
import { logger } from "../utils/Logger.js"
import { getStorageProvider, putObject } from "./ObjectStorageService.js"

/** One model of an included map. The author and the license travel with the file and stay on its record. */
interface IncludedModel { id: string; file: string; name: string; sha256: string; title: string; author: string; license: string; source: string; changes?: string; metadata?: Prisma.InputJsonValue }
interface IncludedMap { slug: string; name: string; description: string; models: IncludedModel[] }

/** The same folder seen from `server/services` and from the compiled `dist/services`. */
const FOLDER = new URL("../../server/maps/", import.meta.url)

export function credit(model: IncludedModel): string {
  return [`"${model.title}" by ${model.author}, ${model.license}, ${model.source}`, model.changes].filter(Boolean).join(". ")
}

/**
 * Puts the maps that come with the project among the games, once: a map that is already there, with whatever its owner
 * changed, is left alone. They have no owner, so anyone can play them and nobody can edit them.
 * `INCLUDED_MAPS=off` leaves them out.
 */
export async function addIncludedMaps(folder = FOLDER): Promise<string[]> {
  if (process.env.INCLUDED_MAPS?.trim().toLowerCase() === "off") return []
  const names = await readdir(folder, { withFileTypes: true }).then((all) => all.filter((entry) => entry.isDirectory()).map((entry) => entry.name), () => [] as string[])
  const added: string[] = []
  for (const name of names) {
    try {
      if (await addMap(new URL(`${name}/`, folder))) added.push(name)
    } catch (err) {
      logger.warn("IncludedMaps", `Could not add ${name}; it will be tried again at the next start`, err)
    }
  }
  if (added.length) {
    forgetCatalog()
    logger.info("IncludedMaps", `Added: ${added.join(", ")}`)
  }
  return added
}

async function addMap(folder: URL): Promise<boolean> {
  const map = JSON.parse(await readFile(new URL("manifest.json", folder), "utf8")) as IncludedMap
  if (await prisma.gameMap.findUnique({ where: { slug: map.slug }, select: { id: true } })) return false
  const data = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as Prisma.InputJsonValue
  // The models go first: the map only appears when everything it shows is there.
  for (const model of map.models) await addModel(model, folder)
  await prisma.$transaction(async (tx) => {
    const created = await tx.gameMap.create({ data: { slug: map.slug, name: map.name, description: map.description, isPublished: true, publishedAt: new Date() } })
    const version = await tx.gameMapVersion.create({ data: { mapId: created.id, version: 1, data, notes: "Included with the project" } })
    await tx.gameMap.update({ where: { id: created.id }, data: { currentVersionId: version.id } })
  }, { timeout: 30_000 })
  return true
}

async function addModel(model: IncludedModel, folder: URL): Promise<void> {
  if (await prisma.asset.findUnique({ where: { id: model.id }, select: { id: true } })) return
  const body = await readFile(new URL(`models/${model.file}`, folder))
  const checksum = createHash("sha256").update(body).digest("hex")
  if (checksum !== model.sha256) throw new Error(`${model.file} is not the file of the manifest`)
  const mimeType = "model/gltf-binary"
  const stored = await putObject({ objectKey: `included/models/${model.id}.glb`, body, contentType: mimeType, metadata: { checksum } })
  await prisma.asset.create({ data: {
    id: model.id, kind: AssetKind.MODEL, visibility: AssetVisibility.UNLISTED, name: model.name, description: credit(model), mimeType, sizeBytes: body.byteLength,
    storageProvider: getStorageProvider(), ...stored, checksumSha256: checksum, metadata: model.metadata,
  } })
}
