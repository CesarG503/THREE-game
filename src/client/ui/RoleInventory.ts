import { startingItem, itemTemplate, type Loadout } from "../items/InitialInventory"
import type { ItemLike } from "../types"
import { createSlot, drawFuel, drawSlot, inventoryCount, inventoryDragType, layoutInventory } from "./modules/InventorySlots"

export function roleInventory(game: any, manager: any, profile: any) {
  const inv = game.inventoryManager
  const panel = document.createElement("section")
  panel.className = "role-inventory"
  panel.setAttribute("aria-label", "Inventario inicial")
  panel.innerHTML = `
    <header><h4>Inventario inicial</h4><output aria-live="polite"></output></header>
    <p>Arrastra un objeto de tu barra a una casilla para copiarlo con sus propiedades.</p>
    <div class="role-kit-scroll"><div class="role-kit-slots" role="group" aria-label="Casillas iniciales"></div></div>
    <div class="role-kit-actions">
      <label><span></span><select class="vp-select" aria-label="Objeto del inventario inicial"></select></label>
      <button class="vp-btn vp-btn--danger" type="button">Quitar</button>
    </div>
    <label class="role-kit-restock"><input class="vp-check" type="checkbox"> Reponer el inventario al reaparecer</label>
    <small></small>`
  const row = panel.querySelector<HTMLElement>(".role-kit-slots")!
  const list = panel.querySelector("select")!
  const label = panel.querySelector("span")!
  const remove = panel.querySelector("button")!
  const restock = panel.querySelector("input")!
  const kit: Loadout = structuredClone(profile.initialInventory ?? { slots: [], restock: true })
  if (!Array.isArray(kit.slots)) kit.slots = []
  const settings = profile.hudSettings ?? {}
  const count = inventoryCount(settings.inventorySlots)
  let active = Math.max(0, kit.slots.slice(0, count).findIndex(Boolean))
  restock.checked = kit.restock !== false

  // Resolve by identity at drop time. Two custom guns can have the same name and catalog id.
  const slots = Array.from({ length: count }, (_, i) => {
    const slot = createSlot(i)
    slot.setAttribute("role","button")
    slot.tabIndex = 0
    slot.onclick = () => { active = i; render() }
    slot.onkeydown = e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        slot.click()
        list.focus()
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        active = i
        assign(null)
      }
    }
    slot.ondragover = e => {
      if (!e.dataTransfer?.types.includes(inventoryDragType)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = "copy"
      slot.classList.add("receiving")
    }
    slot.ondragleave = () => slot.classList.remove("receiving")
    slot.ondrop = e => {
      e.preventDefault()
      e.stopPropagation()
      slot.classList.remove("receiving")
      const uid = e.dataTransfer?.getData(inventoryDragType)
      const item = uid && inv.slots.find((entry: ItemLike | null) => entry?.uid === uid)
      if (!item) return
      active = i
      assign(item)
    }
    row.append(slot)
    return slot
  })
  const hidden = kit.slots.slice(count).some(Boolean)
  panel.querySelector("small")!.textContent = hidden
    ? "Hay objetos en casillas ocultas. Amplía los espacios en Editar HUD e Inventario para recuperarlos."
    : "El número de casillas se ajusta en Editar HUD e Inventario."
  layoutInventory(row, settings)

  function render() {
    const occupied = kit.slots.slice(0, count).filter(Boolean).length
    panel.querySelector("output")!.textContent = occupied + " / " + count
    slots.forEach((slot,i) => {
      const item = kit.slots[i]
      slot.title = "Casilla " + (i+1) + " · " + (item?.name || "Vacía")
      slot.setAttribute("aria-label",slot.title)
      slot.setAttribute("aria-pressed", String(i === active))
      drawSlot(slot, item, i === active)
      drawFuel(slot, item)
    })
    label.textContent = "Casilla " + (active+1)
    remove.disabled = !kit.slots[active]
    list.replaceChildren(new Option("Elegir un objeto…",""))
    if (kit.slots[active]) list.add(new Option(kit.slots[active]?.name,"current"))
    const choices = (title:string, items:ItemLike[], prefix:string) => {
      const group = document.createElement("optgroup")
      group.label = title
      items.forEach((item,i) => {
        if (!item || (prefix === "lib" && !startingItem(item))) return
        group.append(new Option((prefix === "bar" ? (i+1)+" · " : "")+item.name,prefix+i))
      })
      if (group.childElementCount) list.append(group)
    }
    choices("Mi barra", inv.slots, "bar")
    choices("Biblioteca", game.constructionMenu?.libraryItems ?? [], "lib")
    list.value = kit.slots[active] ? "current" : ""
  }

  function save() {
    manager.updateProfile(profile.id, {initialInventory: kit.slots.some(Boolean) ? structuredClone(kit) : null})
    render()
  }
  function assign(item:ItemLike | null) {
    kit.slots[active] = item ? itemTemplate(item) : null
    save()
  }
  restock.onchange = () => { kit.restock = restock.checked; save() }
  remove.onclick = () => assign(null)
  list.onchange = () => {
    const selection = /^(bar|lib)(\d+)$/.exec(list.value)
    if (!selection) return render()
    const source = selection[1] === "bar" ? inv.slots : game.constructionMenu?.libraryItems
    const item = source?.[Number(selection[2])]
    if (item) assign(item)
    else render()
  }
  render()
  return panel
}
