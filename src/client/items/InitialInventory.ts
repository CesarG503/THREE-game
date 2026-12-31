import { createItemFromNetworkData, serializeItemForNetwork } from "./ItemNetworkSerializer"
import { MapObjectItem } from "./MapObjectItem"
import { FarmingZoneItem } from "./FarmingZoneItem"
import { FuegoItem } from "./FuegoItem"
import { TurretItem } from "./TurretItem"
import { PelotaItem } from "./PelotaItem"
import { ImpulseItem } from "./ImpulseItem"
import type { ItemLike } from "../types"

export type Loadout = { slots: (Record<string, any> | null)[]; restock: boolean }

export function startingItem(item?:Partial<ItemLike> | null) {
  return !!item && ["weapon","magic","consumable","impulse","lateral","jump","java_item"].includes(item.type ?? "")
}

export function itemTemplate(item: ItemLike) {
  const data = serializeItemForNetwork(item)
  for (const key of ["uid","uuid","lastShotTime","isLoading","isReloading","proceduralStates"]) delete data[key]
  // Keep the class stable even when the production build shortens constructor names.
  if (data.type === "weapon") data.itemClass = item instanceof PelotaItem ? "PelotaItem" : "GunItem"
  if (item instanceof MapObjectItem) data.itemClass = "MapObjectItem"
  if (item instanceof FarmingZoneItem) data.itemClass = "FarmingZoneItem"
  if (item instanceof FuegoItem) data.itemClass = "FuegoItem"
  if (item instanceof TurretItem) data.itemClass = "TurretItem"
  if (item instanceof ImpulseItem) data.itemClass = "ImpulseItem"
  if (data.type === "consumable") data.itemClass = "JetpackItem"
  return data
}

export function equipInitialInventory(game: any, respawn = false) {
  if (game?.gameMode !== "play" || game.playSession?.inLobby) return
  const inv = game.inventoryManager
  const role = game.playerConfigManager?.getProfile?.(game.character?.activeRoleId)
  const kit: Loadout | undefined = role?.initialInventory
  if (!inv || !Array.isArray(kit?.slots) || (respawn && kit.restock === false)) return
  game.javaGear?.reset()
  const items = inv.slots.map((_: unknown, i: number) => {
    const data = kit.slots[i]
    if (!data || typeof data !== "object") return null
    const copy = structuredClone(data)
    delete copy.uid
    delete copy.uuid
    return createItemFromNetworkData(copy)
  })
  inv.slots.splice(0, inv.slots.length, ...items)
  for (const item of items) if (item?.type === "java_item") game.javaGear?.icon(item)
  inv.currentSlotIndex = Math.max(0, items.findIndex(Boolean))
  inv.updateUI()
  inv.onItemChange?.(items[inv.currentSlotIndex] ?? null)
}
