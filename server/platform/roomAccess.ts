import { prisma } from "../db/prisma.js"
import type { JoinRejection } from "../shared/platformContract.js"

/** The saved map behind a room name. A room name is the map's slug or its id. */
export interface RoomMap {
  id: string
  slug: string
  name: string
  ownerId: string | null
  isPublished: boolean
  maxPlayers: number | null
  version: number
}

/** Free rooms have generated 5-character names and no saved map. */
const FREE_ROOM = /^[A-Z0-9]{5}$/

export async function findRoomMap(roomId: string): Promise<RoomMap | null> {
  if (FREE_ROOM.test(roomId)) return null
  const map = await prisma.gameMap.findFirst({
    where: { OR: [{ id: roomId }, { slug: roomId }] },
    select: {
      id: true, slug: true, name: true, ownerId: true, isPublished: true, maxPlayers: true,
      versions: { orderBy: { version: "desc" }, take: 1, select: { version: true } },
    },
  })
  if (!map) return null
  const { versions, ...rest } = map
  return { ...rest, version: versions[0]?.version ?? 0 }
}

/**
 * The only rule for entering a room. An invitation or a friendship never widens it: a private map
 * admits its creator and nobody else, because whoever enters receives the whole map.
 */
export function decideRoomJoin(map: RoomMap | null, userId: string | null, roomSize: number): JoinRejection | null {
  if (!map) return null
  const isOwner = map.ownerId !== null && map.ownerId === userId
  if (!map.isPublished && !isOwner) return "private"
  if (map.maxPlayers !== null && roomSize >= map.maxPlayers && !isOwner) return "full"
  return null
}
