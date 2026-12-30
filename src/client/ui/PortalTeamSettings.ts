import { createVpButton, injectVpSystemStyles, syncVpRange } from "@viper/ui-components"
import type { Portal, RoomRules } from "../../../server/shared/playRoom"
import { sideLayout } from "../../../server/shared/portalTeams"
import { portalSides } from "../platform/portalSides"

export function portalTeamSettings(game:any,parent:HTMLElement,props:any,portal:Portal|undefined,rules:RoomRules,commit:()=>void){
  if(!portal)return
  injectVpSystemStyles()
  const roster=rules.profiles?.find(m=>m.id===portal.profileId)?.game??rules.game
  const sides=portalSides(props,roster,portal.players,game.playerConfigManager.profiles)
  const box=document.createElement("div")
  box.className="vp-card portal-choices"
  parent.append(box)
  const label=document.createElement("label")
  label.className="vp-check-row"
  label.style.setProperty("--vp-item-accent","var(--vp-magenta)")
  const enabled=document.createElement("input")
  enabled.className="vp-check"
  enabled.type="checkbox"
  enabled.checked=!!portal.sides
  enabled.disabled=sides.length<2
  enabled.onchange=()=>{props.teamSelection=enabled.checked;commit()}
  const caption=document.createElement("span")
  caption.textContent="Permitir elegir equipo"
  label.append(enabled,caption)
  box.append(label)
  const note=document.createElement("small")
  note.className="vp-field-hint"
  if(!enabled.checked){
    note.textContent=enabled.disabled?"Se necesitan dos equipos o roles distintos con plazas suficientes en las bases activas.":"Divide el suelo por equipos. Cada jugador elige dónde esperar."
    box.append(note)
    return
  }
  const preview=document.createElement("div")
  preview.className="portal-plan"
  if(portal.shape==="circle")preview.style.borderRadius="50%"
  const tabs=document.createElement("div")
  tabs.className="portal-side-tabs"
  const controls=document.createElement("div")
  controls.className="portal-side-controls"
  const show=(index:number)=>{
    const side=sides[index]
    controls.replaceChildren()
    Array.from(tabs.children).forEach((b,i)=>{
      b.setAttribute("aria-pressed",String(i===index))
      b.classList.toggle("is-active",i===index)
    })
    for(const key of ["weight","depth"] as const){
      const row=document.createElement("label")
      row.className="portal-range-row"
      row.style.setProperty("--vp-item-accent",side.color)
      const metric=key==="weight"?"Ancho":"Fondo"
      const metricEl=document.createElement("span")
      metricEl.className="vp-field-label"
      metricEl.textContent=metric
      const input=document.createElement("input")
      input.className="vp-range"
      input.type="range"
      input.min=key==="weight"?"1":"10"
      input.max="100"
      input.value=String(side[key])
      input.setAttribute("aria-label",metric+" de "+side.name)
      syncVpRange(input)
      const out=document.createElement("output")
      const refresh=()=>{
        const segment=sideLayout(sides)[index]
        out.value=(key==="weight"?(segment.right-segment.left)*portal.width/2:segment.depth*portal.depth).toFixed(2)+" m"
      }
      input.oninput=()=>{
        side[key]=+input.value
        syncVpRange(input)
        const segment=preview.children[index] as HTMLElement
        segment.style.flex=String(side.weight)
        segment.style.height=side.depth+"%"
        refresh()
      }
      input.onchange=()=>{
        props.teamSizes=sides.map(({id,weight,depth})=>({id,weight,depth}))
        chosen.set(props,side.id)
        commit()
      }
      refresh()
      row.append(metricEl,input,out)
      controls.append(row)
    }
  }
  const layout=sideLayout(sides)
  sides.forEach((side,i)=>{
    const segment=document.createElement("div")
    segment.style.cssText="flex:"+side.weight+";background:"+side.color+";height:"+side.depth+"%"
    segment.title=side.name+" · "+Math.round((layout[i].right-layout[i].left)*50)+"%"
    segment.onclick=()=>{chosen.set(props,side.id);show(i)}
    preview.append(segment)
    const tab=createVpButton({
      label:side.name+" · "+side.capacity,
      variant:"tinted",
      accent:side.color,
      size:"xs",
      className:"portal-side-btn",
      onClick:()=>{chosen.set(props,side.id);show(i)},
    })
    tabs.append(tab)
  })
  show(Math.max(0,sides.findIndex(s=>s.id===chosen.get(props))))
  note.textContent="El ancho se reparte entre las franjas. Cambiar de lado renueva tu turno. Al terminar la cuenta, las plazas libres se sortean entre quienes estén fuera de su franja o sin cupo."
  const reset=createVpButton({
    label:"Igualar franjas",
    variant:"secondary",
    size:"sm",
    icon:"refresh",
    onClick:()=>{delete props.teamSizes;commit()},
  })
  box.append(preview,tabs,controls,reset,note)
}
const chosen=new WeakMap<object,string>()
