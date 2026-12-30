import type { HUDConfig, ItemLike } from "../../types"
import { clamp, getViewportMetrics, scaleHUDValue, scalePixelPosition } from "./HUDResponsiveUtils"

export const MAX_SLOTS = 20
export const inventoryDragType = "application/x-viper-inventory-item"

export function inventoryCount(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? clamp(Math.trunc(value), 1, MAX_SLOTS) : 9
}

export function createSlot(index: number) {
  const slot = document.createElement("div")
  slot.className = "inventory-slot"
  const label = document.createElement("span")
  label.className = "slot-number"
  label.textContent = String(index + 1)
  slot.append(label)
  return slot
}

type DisplayItem = Partial<ItemLike> | null | undefined

export function drawSlot(slot: HTMLElement, item: DisplayItem, selected: boolean) {
  slot.classList.toggle("active", selected)
  slot.querySelector("img")?.remove()
  if (item?.iconPath) {
    const icon = document.createElement("img")
    icon.src = item.iconPath
    icon.alt = item.name ?? ""
    icon.draggable = false
    icon.style.cssText = "width:70%;height:70%;object-fit:contain;position:relative;z-index:2;pointer-events:none"
    slot.append(icon)
  }
}

export function drawFuel(slot: HTMLElement, item: DisplayItem) {
  let overlay = slot.querySelector<HTMLElement>(".fuel-overlay")
  if (item?.type !== "consumable" || item.maxConsumableUse === undefined) {
    overlay?.remove()
    return
  }
  const pct = item.maxConsumableUse > 0 ? clamp((item.consumableUse ?? 0) / item.maxConsumableUse, 0, 1) : 0
  if (!overlay) {
    overlay = document.createElement("div")
    overlay.className = "fuel-overlay"
    overlay.style.cssText = "position:absolute;bottom:0;left:0;height:100%;z-index:1;opacity:.35;pointer-events:none;transition:width .05s linear"
    slot.prepend(overlay)
  }
  overlay.style.width = (pct > 0 ? pct * 100 : 100) + "%"
  overlay.style.backgroundColor = pct === 0 && Math.floor(Date.now() / 150) % 2 ? "#d6b600" :
    pct <= .2 ? "#ff3333" : pct <= .5 ? "#d6b600" : "#00aa00"
}

// The HUD and both editors use the same geometry. Only the HUD itself is positioned on screen.
export function layoutInventory(el: HTMLElement, settings: HUDConfig, viewport?: HTMLElement) {
  const count = inventoryCount(settings.inventorySlots)
  const free = settings.inventoryFreeLayout
  const metrics = getViewportMetrics(viewport)
  const padding = scaleHUDValue(settings.inventoryPadding ?? 10, viewport, 4, 24)
  const available = Math.max(80, metrics.width - metrics.edge * 2)
  const maxHeight = Math.max(80, metrics.height - metrics.edge * 2)
  const requested = scaleHUDValue(settings.inventorySlotSize || 50, viewport, 28, 100)
  const autoWidth = count * (requested + padding) + padding + 2
  const width = Math.min(available, settings.inventoryContainerWidth || free
    ? scaleHUDValue(settings.inventoryContainerWidth || 300, viewport, 60) : autoWidth)
  const height = settings.inventoryContainerHeight || free
    ? scaleHUDValue(settings.inventoryContainerHeight || 100, viewport, 50) : 0
  // Fit the requested number of rows before wrapping an extra slot onto its own line.
  const space = width - padding - 2
  const maxRows = Math.max(1, Math.floor((height - padding - 2) / (requested + padding)))
  const fitted = Math.floor(space / Math.ceil(count / maxRows)) - padding
  const size = free ? requested : Math.max(24, Math.min(requested, fitted))
  const cols = Math.max(1, Math.floor(space / (size + padding)))
  const rows = Math.ceil(count / cols)
  const alignment = settings.inventorySlotAlignment ?? "center"
  Object.assign(el.style, {
    display: free ? "block" : "grid",
    width: width + "px",
    height: Math.min(maxHeight, Math.max(height, (free ? 1 : rows) * (size + padding) + padding + 2)) + "px",
    boxSizing: "border-box",
    padding: padding + "px", gap: padding + "px",
    gridTemplateColumns: "repeat(" + Math.min(count, cols) + ", " + size + "px)",
    gridAutoRows: size + "px",
    justifyContent: alignment.endsWith("left") ? "start" : alignment.endsWith("right") ? "end" : "center",
    alignContent: alignment.startsWith("top") ? "start" : alignment.startsWith("bottom") ? "end" : "center",
    justifyItems: "center", alignItems: "center"
  })
  el.querySelectorAll<HTMLElement>(".inventory-slot").forEach((slot, index) => {
    const saved = settings.inventorySlotPositions?.[index]
    const pos = saved ? scalePixelPosition(saved, metrics.scale) : {
      left: padding + (index % cols) * (size + padding) + "px",
      top: padding + Math.floor(index / cols) * (size + padding) + "px"
    }
    Object.assign(slot.style, {
      width: size + "px", height: size + "px", display: index < count ? "flex" : "none",
      position: free ? "absolute" : "relative", left: free ? pos.left : "auto", top: free ? pos.top : "auto"
    })
    const number = slot.querySelector<HTMLElement>(".slot-number")
    if (number) number.style.fontSize = Math.max(10, size / 5) + "px"
  })
}
