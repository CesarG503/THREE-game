import { radiusGuide, areaDefaults, containingAreas, AREA_TITLE } from "../placement/RandomArea"
import { matchSignals } from "../platform/matchSignals"
import { signalPicker } from "./MatchSignalPicker"
import "./RandomAreaPanel.css"

function element<K extends keyof HTMLElementTagNameMap>(tag:K, text = "") {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

function toggle(parent: HTMLElement, title:string, value:boolean, change:(value:boolean)=>void) {
  const label = element("label")
  const input = element("input")
  input.type = "checkbox"
  input.checked = value
  input.onchange = () => change(input.checked)
  label.append(input,title)
  parent.append(label)
  return input
}

export function membership(game:any, parent:HTMLElement, obj:any) {
  const available = containingAreas(game.sceneManager.scene,obj)
  const assigned = obj.userData.logicProperties?.randomAreaId
  if (!available.length && !assigned) return
  const box = element("div")
  box.className = "random-area"
  box.append(element("strong","Posicionamiento aleatorio"))
  const select = element("select")
  select.setAttribute("aria-label","Área de destino")
  for (const [i,area] of available.entries()) {
    const d = area.userData
    select.add(new Option((d.customName || AREA_TITLE)+" · "+(i+1),d.uuid))
  }
  if (available.some(a => a.userData.uuid === assigned)) select.value = assigned
  const save = () => {
    const props = obj.userData.logicProperties ??= {}
    if (enabled.checked && select.value) props.randomAreaId = select.value
    else delete props.randomAreaId
    select.disabled = !enabled.checked
    game.broadcastObjectUpdate?.(obj)
    if (!available.length) box.remove()
  }
  const enabled = toggle(box,"Mover aleatoriamente en el área",!!assigned,save)
  select.disabled = !enabled.checked
  select.onchange = save
  if (available.length) {
    box.append(select)
    if (assigned && assigned !== select.value) {
      enabled.checked = false
      select.disabled = true
      box.append(element("small","Fuera del área anterior. Marca la casilla para vincular esta área."))
    }
  } else box.append(element("small","Fuera del área. El objeto permanecerá en su sitio. Desmarca para desvincularlo."))
  parent.prepend(box)
  return box
}

export function randomAreaPanel(game:any, parent:HTMLElement, props:any, obj?:any) {
  const panel = element("div")
  panel.className = "random-area"
  const scene = game.sceneManager.scene
  const config = game.constructionMenu?.logicSystem?.gameConfig ?? game.gameConfig
  const change = (key:string, value:unknown) => {
    props[key] = value
    if (obj && key === "spawnRadius") radiusGuide(obj)
    if (obj) game.broadcastObjectUpdate?.(obj)
  }
  const p = {...areaDefaults,...props}
  panel.append(element("strong","Activación"))
  if (obj) {
    const count = scene.children.filter((o:any)=> o.userData.logicProperties?.randomAreaId === obj.userData.uuid &&
      containingAreas(scene,o).includes(obj)).length
    panel.append(element("small",count+" vinculados dentro del área. Haz clic derecho en un objeto y marca «Mover aleatoriamente en el área»."))
  }
  panel.append(signalPicker(matchSignals(game,config?.sequences),p.placementSignal,false,id => {
    change("placementSignal",id)
    warning.hidden = !!id
  }))
  const warning = element("small","Elige un pulso para activar la recolocación.")
  warning.hidden = !!p.placementSignal
  panel.append(warning,element("strong","Destino"))
  const surface = element("select")
  for (const [value,name] of Object.entries({any:"Cualquier superficie",floor:"Suelo y rampas",wall:"Paredes",ceiling:"Techos",air:"Libre en el volumen"}))
    surface.add(new Option(name,value))
  surface.value = p.surface
  surface.setAttribute("aria-label","Superficies permitidas")
  panel.append(surface)
  function numeric(title:string, key:string, max:number) {
    const label = element("label",title)
    const input = element("input")
    input.type = "number"
    input.min = "0"
    input.max = String(max)
    input.step = "0.05"
    input.value = String(p[key])
    input.onchange = () => {
      input.value = String(Math.min(max,Math.max(0,Number(input.value)||0)))
      change(key,Number(input.value))
    }
    label.append(input)
    panel.append(label)
    return input
  }
  numeric("Radio de aparición (m)","spawnRadius",10000)
  panel.append(element("small","0 usa toda el área. El radio se mide desde el centro en el plano local XZ."))
  const align = toggle(panel,"Orientar hacia fuera",p.alignSurface,v=>change("alignSurface",v))
  const visible = toggle(panel,"Solo superficies visibles",p.visibleOnly,v=>change("visibleOnly",v))
  const avoid = toggle(panel,"Evitar superposiciones",p.preventOverlap,v=>{
    change("preventOverlap",v)
    gap.disabled = !v
  })
  const gap = numeric("Separación mínima (m)","clearance",50)
  gap.disabled = !avoid.checked
  toggle(panel,"Mostrar objetos al aparecer",p.reveal,v=>change("reveal",v))
  toggle(panel,"Mostrar el área en Play",p.showArea,v=>change("showArea",v))
  const sync = () => { align.disabled = visible.disabled = surface.value === "air" }
  surface.onchange = () => { change("surface",surface.value); sync() }
  sync()
  panel.append(element("small","Los botones siempre miran hacia fuera de la superficie. Sin espacio válido, cada objeto mantiene su posición."))
  parent.append(panel)
}
