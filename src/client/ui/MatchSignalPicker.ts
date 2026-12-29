import type { MatchSignal } from "../platform/matchSignals"

const categories = ["Botones", "Colisiones", "Señales globales", "Jugador", "Entorno", "Circuitos", "Gravedad", "Personalizadas"]
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

export function signalPicker(signals: MatchSignal[], current: string, locked: boolean, save: (id: string) => void) {
  const root = document.createElement("div")
  root.className = "mf-picker"
  const source = document.createElement("button")
  source.type = "button"
  source.disabled = locked
  source.setAttribute("aria-label", "Fuente de la señal")
  source.setAttribute("aria-expanded", "false")
  const name = document.createElement("span")
  function showSource(id: string) {
    const selected = signals.find(s => s.id === id)
    name.textContent = selected ? selected.group + " · " + (selected.input ? selected.name : selected.id) : id || "Elige una fuente…"
    return selected
  }
  let selected = showSource(current)
  source.append(name, "▾")
  const input = document.createElement("input")
  input.setAttribute("aria-label", "Señal o identificador")
  input.maxLength = 256
  input.value = current
  input.disabled = locked
  input.autocomplete = "off"
  input.placeholder = "Buscar o escribir una señal…"
  const list = document.createElement("div")
  list.className = "mf-sources"
  list.hidden = true
  root.append("Fuente de la señal", source, "Señal o identificador", input, list)

  function close() {
    list.hidden = true
    source.setAttribute("aria-expanded", "false")
  }
  function commit(id: string) {
    close()
    input.value = id
    if (id !== current) {
      current = id
      selected = showSource(id)
      save(id)
    }
  }
  function open(query = "") {
    const search = normalize(query.trim())
    const groups = new Map(categories.map(group => [group, [] as MatchSignal[]]))
    for (const s of signals) {
      if (search && !normalize(s.group + " " + s.name + " " + s.id).includes(search)) continue
      if (!groups.has(s.group)) groups.set(s.group, [])
      groups.get(s.group)!.push(s)
    }
    list.replaceChildren()
    for (const [group, items] of groups) {
      if (search && !items.length) continue
      const section = document.createElement("details")
      section.open = !!search || group === selected?.group
      const heading = document.createElement("summary")
      const count = document.createElement("small")
      count.textContent = String(items.length)
      heading.append(group, count)
      section.append(heading)
      if (!items.length) {
        const empty = document.createElement("p")
        empty.textContent = "Sin señales de este grupo en el mapa."
        section.append(empty)
      }
      for (const item of items) {
        const option = document.createElement("button")
        option.type = "button"
        option.classList.toggle("on", item.id === current)
        option.title = item.id
        const detail = document.createElement("small")
        const label = item.input ? item.name : item.id
        detail.textContent = item.input ? item.id : item.name
        option.append(label)
        if (detail.textContent !== label) option.append(detail)
        option.onclick = () => commit(item.id)
        section.append(option)
      }
      list.append(section)
    }
    if (!list.childElementCount) {
      const custom = document.createElement("button")
      custom.type = "button"
      custom.textContent = "Usar «" + query.trim() + "»"
      custom.onclick = () => commit(query.trim())
      list.append(custom)
    }
    const opening = list.hidden
    list.hidden = false
    source.setAttribute("aria-expanded", "true")
    if (opening) root.scrollIntoView({ block:"nearest" })
  }
  source.onclick = () => {
    if (!list.hidden) { close(); return }
    input.focus({preventScroll:true})
    input.select()
    open()
  }
  input.onclick = () => { if (list.hidden) { input.select(); open() } }
  input.oninput = () => open(input.value)
  root.onkeydown = e => {
    e.stopPropagation()
    if (e.key === "Escape") {
      e.preventDefault()
      input.value = current
      close()
      source.focus()
    } else if (e.target === input && e.key === "Enter") {
      e.preventDefault()
      commit(input.value.trim())
    } else if (e.target === input && e.key === "ArrowDown") {
      e.preventDefault()
      if (list.hidden) open()
      list.querySelector<HTMLElement>("summary,button")?.focus()
    } else if (e.target === input && e.key === "Tab" && input.value !== current) {
      commit(input.value.trim())
    }
  }
  root.addEventListener("focusout", e => {
    if (root.contains(e.relatedTarget as Node) || !root.isConnected) return
    commit(input.value.trim())
  })
  return root
}
