import type { Portal, RoomRules } from "../../../server/shared/playRoom"
import { sideLayout } from "../../../server/shared/portalTeams"
import { portalSides } from "../platform/portalSides"

export function portalTeamSettings(game:any,parent:HTMLElement,props:any,portal:Portal|undefined,rules:RoomRules,commit:()=>void){
  if(!portal)return
  const roster=rules.profiles?.find(m=>m.id===portal.profileId)?.game??rules.game
  const sides=portalSides(props,roster,portal.players,game.playerConfigManager.profiles)
  const box=document.createElement("div")
  box.className="portal-choices"
  parent.append(box)
  const label=document.createElement("label")
  const enabled=document.createElement("input")
  enabled.type="checkbox"
  enabled.checked=!!portal.sides
  enabled.disabled=sides.length<2
  enabled.onchange=()=>{props.teamSelection=enabled.checked;commit()}
  label.append("Permitir elegir equipo",enabled)
  box.append(label)
  const note=document.createElement("small")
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
  const show=(index:number)=>{
    const side=sides[index]
    controls.replaceChildren()
    Array.from(tabs.children).forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)))
    for(const key of ["weight","depth"] as const){
      const row=document.createElement("label")
      const input=document.createElement("input")
      input.type="range"
      input.min=key==="weight"?"1":"10"
      input.max="100"
      input.value=String(side[key])
      const metric=key==="weight"?"Ancho":"Fondo"
      input.setAttribute("aria-label",metric+" de "+side.name)
      const out=document.createElement("output")
      const refresh=()=>{
        const segment=sideLayout(sides)[index]
        out.value=(key==="weight"?(segment.right-segment.left)*portal.width/2:segment.depth*portal.depth).toFixed(2)+" m"
      }
      input.oninput=()=>{
        side[key]=+input.value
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
      row.append(metric,input,out)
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
    const tab=document.createElement("button")
    tab.type="button"
    tab.style.setProperty("--side",side.color)
    tab.textContent=side.name+" · "+side.capacity
    tab.onclick=()=>{chosen.set(props,side.id);show(i)}
    tabs.append(tab)
  })
  show(Math.max(0,sides.findIndex(s=>s.id===chosen.get(props))))
  note.textContent="El ancho se reparte entre las franjas. Cambiar de lado renueva tu turno. Al terminar la cuenta, las plazas libres se sortean entre quienes estén fuera de su franja o sin cupo."
  const reset=document.createElement("button")
  reset.type="button"
  reset.textContent="Igualar franjas"
  reset.onclick=()=>{delete props.teamSizes;commit()}
  box.append(preview,tabs,controls,reset,note)
}
const chosen=new WeakMap<object,string>()
