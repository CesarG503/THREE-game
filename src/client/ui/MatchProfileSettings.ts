import {
  createVpButton,
  createVpCallout,
  injectVpSystemStyles,
  type VpButtonSize,
  type VpButtonVariant,
} from "@viper/ui-components"
import type { VpIconName } from "@viper/ui-engine/core"
import { groupBadge, roleBadge } from "./SpawnBadges"
import type { Spawn } from "../../../server/shared/playRoom"
import { groupId, profileSlots, teamSlots, spawnGroups, playableRoads, matchPresets, teamPreset, type MatchProfile, type MatchPreset } from "../platform/matchProfiles"
import { profileFlow } from "../platform/profileFlow"
import { spawns } from "../platform/roomMaps"

const node=<K extends keyof HTMLElementTagNameMap>(type:K,text="",cls="")=>{
  const el=document.createElement(type)
  if(cls) el.className=cls
  el.textContent=text
  return el
}
function action(label:string,run:()=>void,opts:{variant?:VpButtonVariant;size?:VpButtonSize;icon?:VpIconName;accent?:string;className?:string;ariaLabel?:string}={}){
  return createVpButton({
    label,
    onClick:run,
    variant:opts.variant??"secondary",
    size:opts.size??"xs",
    icon:opts.icon,
    accent:opts.accent,
    className:opts.className,
    ariaLabel:opts.ariaLabel,
  })
}
function select(label:string,value:string,options:string[][],change:(value:string)=>void){
  const picker=node("select","","vp-select")
  picker.setAttribute("aria-label",label)
  for(const [id,name] of options) picker.add(new Option(name,id))
  picker.value=value
  picker.onchange=()=>change(picker.value)
  return picker
}
function input(label:string,value:string,change:(value:string)=>void){
  const field=node("input","","vp-input")
  field.value=value
  field.maxLength=60
  field.setAttribute("aria-label",label)
  field.onchange=()=>change(field.value.trim())
  return field
}

export function matchProfileSettings(panel:any,obj:any,map:any,save:()=>void,group?:{id:string;current?:string;select:(id:string)=>void;section?:"rules"|"seats";editFlow?:(id:string)=>void}){
  injectVpSystemStyles()
  const g=panel.game,spaces=g.roomMaps
  const {logicProperties:p,uuid}=group?{logicProperties:{profileId:group.current},uuid:""}:obj.userData
  const settings=panel.logicSystem.gameConfig.serverSettings
  const profiles:MatchProfile[]=settings.matchProfiles??[]
  const current=profiles.find(m=>m.id===p.profileId)
  const owner=group?.id??groupId(current)
  const box=node("div","","rs-profile")
  const add=(profile:MatchProfile)=>{
    if(!profile)return
    const name=profile.name
    for(let n=2;profiles.some(m=>groupId(m)===groupId(profile) && m.name===profile.name);n++) profile.name=name+" ("+n+")"
    settings.matchProfiles=[...profiles,profile]
    if(group)group.select(profile.id)
    p.profileId=profile.id
    if(!p.name || p.name===current?.name || /^Partida \d+$/.test(p.name)) p.name=profile.name
    save()
  }
  const bases=spawns(map.objects,map.playerConfig?.assignments).filter(b=>groupId(b)===owner)
  const seats=group?.section==="seats"
  const rules=group?.section==="rules"
  if(!seats || !current){
    box.append(node("small","NUEVA CONFIGURACIÓN","rs-eyebrow"))
    const picker=node("div","","rs-catalog")
    let source=owner
    const roads=playableRoads(map)
    let roadId=roads[0]?.uuid
    const tabs=node("div","","vp-tabs rs-presets")
    tabs.setAttribute("role","tablist")
    tabs.setAttribute("aria-label","Tipos de partida")
    const tools=node("div","","rs-cards")
    const groups=spawnGroups(settings)
    const byGroup=spawns(map.objects,map.playerConfig?.assignments).filter(b=>!b.fallback)
    let category:string=current?.preset && matchPresets[current.preset]?.[0] || "VS"
    const refresh=()=>{
      tools.replaceChildren()
      const count=byGroup.filter(b=>groupId(b)===source).length
      for(const tab of Array.from(tabs.children)){
        const selected=tab.textContent===category
        tab.setAttribute("aria-selected",String(selected))
        tab.classList.toggle("is-active",selected)
      }
      if(category==="Carreras" || category==="Otros"){
        if(roads.length){
          const label=node("label","","vp-field rs-field")
          label.append(node("span","Pista","vp-field-label"),select("Pista para la partida",roadId,roads.map((o,i)=>[o.uuid,o.logicProperties.name||o.customName||"Pista "+(i+1)]),v=>roadId=v))
          tools.append(label)
        }else if(category==="Carreras")tools.append(node("span","Añade una pista al mapa principal para correr.","vp-field-hint"))
      }
      for(const id of Object.keys(matchPresets) as MatchPreset[]){
        const [kind,title,goal,n]=matchPresets[id]
        if(kind!==category && !(category==="Carreras" && id==="single") && !(group && category==="VS" && id==="points"))continue
        if(id==="points" && profiles.some(m=>groupId(m)===source && m.onePerPoint))continue
        const preset=action("+ "+title,()=>add(spaces.createProfile(id,source,roadId)),{
          variant:"secondary",
          size:"sm",
          className:"rs-preset-card",
          ariaLabel:"+ "+title,
        })
        const players=n || (id==="points"?count:0)
        const hint=id==="single"?(roads.length?"Completa las vueltas de la pista":"Exploración libre"):goal
        preset.append(node("span",(players?players+(players===1?" plaza":" plazas")+" · ":"")+hint,"vp-field-hint"))
        if(kind==="Carreras" && !roads.length || id==="points" && !count)preset.disabled=true
        if(rules && teamPreset(id) && count<2){
          preset.disabled=true
          preset.title="Selecciona dos bases activas en este grupo"
        }
        tools.append(preset)
      }
      if(!rules && count<2)tools.append(node("span","Si faltan bases se añadirán al grupo, sin mover las existentes.","vp-field-hint"))
    }
    if(!group && groups.length>1){
      const label=node("label","","vp-field rs-field")
      label.append(node("span","Grupo de spawn","vp-field-label"),select("Grupo de la plantilla",source,groups.map(g=>[g.id,g.name]),v=>{source=v;refresh()}))
      picker.append(label)
    }
    for(const name of ["Supervivencia","VS","Shooters","Carreras","Otros"]){
      const tab=node("button",name,"vp-tab")
      tab.type="button"
      tab.setAttribute("role","tab")
      tab.onclick=()=>{category=name;refresh()}
      tabs.append(tab)
    }
    refresh()
    picker.append(tabs,tools)
    box.append(picker)
  }
  if(!group && p.showSpawn!==false && p.lockFull!==false && p.enabled!==false){
    const full=spaces.previewFull===uuid
    const preview=action(full?"Vista normal":"Ver zona llena",()=>{
      spaces.previewFull=full?undefined:uuid
      panel.renderServerSettings()
    },{variant:full?"accent":"secondary",size:"sm",icon:"eye"})
    preview.setAttribute("aria-pressed",String(full))
    box.append(preview)
  }
  if(!current) return box

  const used=(map.lobby?.objects??[]).filter((o:any)=>o.type==="spawn_point" && o.logicProperties?.profileId===current.id)
  const line=(title:string,el:HTMLElement)=>{
    const label=node("label","","vp-field rs-field")
    label.append(node("span",title,"vp-field-label"),el)
    box.append(label)
  }
  const info=(text:string,alert=false)=>{
    if(alert){
      box.append(createVpCallout({text,tone:"warning",className:"rs-alert"}))
      return
    }
    box.append(node("p",text,"vp-field-hint rs-note"))
  }
  if(!seats){
    box.append(node("small","REGLAS DE LA PARTIDA","rs-eyebrow"))
    if(current.raceRoadId){
      const road=playableRoads(map).find(o=>o.uuid===current.raceRoadId)
      const laps=road?.logicProperties.checkpoints?.lapsToWin||1
      if(road)info((road.logicProperties.name||"Pista")+" · "+laps+(laps===1?" vuelta":" vueltas")+" · "+(current.preset==="relay"?"Equipo completo":"Meta individual"))
      else info("Pista ausente. La zona queda inactiva hasta elegir otra configuración.",true)
    }
    if(group && used.length)info("Los cambios se aplican a "+used.length+(used.length===1?" zona del lobby.":" zonas del lobby."))
    else if(used.length>1)info("Compartida por "+used.length+" zonas. Duplica para cambiar solo esta zona.",true)
    if(current.preset==="single" && !current.raceRoadId)info("Exploración libre. Emite fin_individual para terminar la partida.")
    line("Nombre de configuración",input("Nombre de configuración",current.name,value=>{
      if(value && profiles.some(m=>m!==current && groupId(m)===owner && m.name===value)) {
        save()
        return
      }
      if(p.name===current.name && value)p.name=value
      current.name=value||current.name
      save()
    }))
    line("Reparto de la zona",select("Reparto de la zona",current.distribution,
      [["balanced","Equilibrado"],["ordered","Por orden"],["random","Al azar"]],v=>{
        current.distribution=v as MatchProfile["distribution"]
        save()
      }))
    line("Reglas de muerte",select("Reglas de muerte",current.activeExperienceModeId||"",
      [["","Según el mapa"],...(map.gameConfig.experienceModes??[]).map((m:any)=>[m.id,m.name])],v=>{
        current.activeExperienceModeId=v
        save()
      }))
  }
  const flow=profileFlow(map.gameConfig.sequences,current)
  const slots=profileSlots(current,bases)
  const total=slots.reduce((n,row)=>n+row.capacity,0)
  const manager=g.playerConfigManager,roles=manager.profiles
  const heading=node("div","","rs-base-heading")
  heading.append(node("small","BASES Y ROLES · "+total+" PLAZAS","rs-eyebrow"),groupBadge(settings,owner))
  box.append(heading)

  const editableName=(target:HTMLElement,base:Spawn|undefined,index:number)=>{
    const wrap=node("div","","rs-name")
    wrap.append(target)
    if(!base)return wrap
    const edit=()=>{
      const field=node("input","","vp-input")
      field.type="text"
      field.dataset.ownsEscape="true"
      field.maxLength=80
      field.value=base.name
      field.setAttribute("aria-label","Nombre del spawn "+index)
      field.title="Nombre en el mapa y en todas las configuraciones"
      const cancel=()=>wrap.replaceChildren(target,pen)
      field.onkeydown=e=>{
        e.stopPropagation()
        if(e.key==="Escape"){e.preventDefault();field.onblur=null;cancel();pen.focus()}
        if(e.key==="Enter"){e.preventDefault();field.blur()}
      }
      field.onblur=()=>{
        const name=field.value.trim()
        cancel()
        if(name && name!==base.name)spaces.renameSpawn(base.id,name)
      }
      wrap.replaceChildren(field)
      field.focus()
      field.select()
    }
    const pen=createVpButton({
      icon:"edit",
      variant:"icon",
      size:"xs",
      title:"Renombrar en el mapa y en todas las configuraciones",
      ariaLabel:"Renombrar spawn "+index,
      onClick:edit,
    })
    target.ondblclick=edit
    wrap.append(pen)
    return wrap
  }
  if(current.onePerPoint){
    info("Un jugador por punto activo. El equipo y el rol se toman de cada punto. Al cambiar el grupo, se actualiza el reparto en el lobby.")
    if(!total)info("Esta zona necesita al menos un punto activo que no sea de reserva.",true)
    if(!rules && total){
      const list=node("div","","rs-point-list")
      for(const [i,slot] of slots.entries()){
        const row=node("div","","vp-card rs-point-row")
        const base=bases.find(b=>b.id===slot.spawnId)!
        row.append(node("span",String(i+1).padStart(2,"0")),editableName(node("strong",base.name),base,i+1),
          node("span",slot.team||"Sin equipo"),roleBadge(manager,slot.role))
        list.append(row)
      }
      box.append(list,action("Personalizar plazas, equipos y roles",()=>{
        current.slots=slots
        delete current.onePerPoint
        if(current.name==="Uno por punto")current.name="Reparto manual"
        save()
      },{variant:"secondary",size:"sm",icon:"sliders"}))
      info("Al personalizar, se fija la lista de puntos de esta configuración.")
    }
  }else if(!rules){
    info("El lápiz cambia el nombre en todo el mapa. Las plazas, el equipo y el rol se ajustan solo para esta configuración.")
    const teamGame=flow.blocks.some(b=>b.metric==="aliveTeams") || new Set(slots.map(s=>s.team).filter(Boolean)).size===2
    const active=bases.filter(b=>!b.fallback)
    if(teamGame && total>=2 && total%2===0 && active.length>=2){
      const uniqueRoles=(rows:typeof slots|typeof bases)=>new Set(rows.map(b=>b.role).filter(id=>id && manager.getProfile(id))).size
      if(uniqueRoles(active)<2)info("Faltan dos roles distintos en el grupo. El reparto automático completa los roles de la partida sin modificar el mapa.",true)
      else if(uniqueRoles(slots)<2)info("Los equipos comparten rol. Puedes volver a repartir usando los roles del mapa.",true)
      const auto=action("Repartir por roles · "+total/2+" vs "+total/2,()=>{
        current.slots=teamSlots(active,total/2,manager)
        save()
      },{variant:"tinted",accent:"var(--vp-cyan)",size:"sm",icon:"shuffle"})
      auto.title="Reemplazar el reparto de esta configuración y conservar sus secuencias"
      box.append(auto)
    }
    const free=bases.filter(b=>!b.fallback && !slots.some(s=>s.spawnId===b.id))
    for(const [i,slot] of slots.entries()){
      const base=bases.find(b=>b.id===slot.spawnId)
      const row=node("div","","vp-card rs-base")
      const choices=bases.filter(b=>b===base || free.includes(b)).map(b=>[b.id,b.name])
      if(!base) choices.unshift([slot.spawnId,"Falta el spawn"])
      const n=i+1
      const capacity=input("Plazas de base "+n,String(slot.capacity),v=>{
        slot.capacity=Math.max(1,Math.min(1024-total+slot.capacity,Math.floor(+v)||1))
        save()
      })
      capacity.type="number"
      capacity.min="1"
      capacity.max=String(1024-total+slot.capacity)
      const team=input("Equipo de base "+n,slot.team,v=>{slot.team=v;save()})
      team.placeholder="Sin equipo"
      const roleOptions=[["","Predeterminado"],...roles.map((r:any)=>[r.id,r.name])]
      if(slot.role && !roles.some((r:any)=>r.id===slot.role)) roleOptions.unshift([slot.role,"Falta el rol"])
      const control=(title:string,el:HTMLElement)=>{
        const label=node("label","","vp-field rs-base-field")
        label.append(node("span",title,"vp-field-label"),el)
        row.append(label)
      }
      const picker=select("Spawn de base "+n,slot.spawnId,choices,v=>{
        const chosen=bases.find(b=>b.id===v)
        if(!chosen)return
        slot.spawnId=v
        slot.role=chosen.role
        slot.team=chosen.team
        save()
      })
      const name=node("div","","vp-field rs-spawn-field")
      name.append(node("span","Spawn","vp-field-label"),editableName(picker,base,n))
      row.append(name)
      control("Plazas",capacity)
      control("Equipo",team)
      const role=select("Rol de base "+n,slot.role,roleOptions,v=>{slot.role=v;save()})
      const roleField=node("span","","rs-role-field")
      const dot=roleBadge(manager,slot.role)
      dot.textContent=""
      dot.setAttribute("aria-hidden","true")
      roleField.append(dot,role)
      control("Rol",roleField)
      const remove=createVpButton({
        icon:"close",
        variant:"danger",
        size:"xs",
        className:"rs-base-remove",
        ariaLabel:"Quitar base "+n,
        disabled:slots.length===1,
        onClick:()=>{slots.splice(i,1);save()},
      })
      row.append(remove)
      const origin=node("div","","rs-origin")
      if(base){
        const original=node("span","Mapa · "+(base.zone?"Zona":"Punto")+" · "+base.capacity+(base.capacity===1?" plaza":" plazas")+" · "+(base.team||"Sin equipo"))
        original.title="Orden "+base.order+" · X "+base.position.x.toFixed(1)+" · Z "+base.position.z.toFixed(1)
        origin.append(original,roleBadge(manager,base.role))
        if(base.role!==slot.role || base.team!==slot.team || slot.capacity!==base.capacity){
          const restore=action("Restaurar",()=>{
            Object.assign(slot,{role:base.role,team:base.team,capacity:base.capacity})
            save()
          },{variant:"secondary",size:"xs",icon:"undo",ariaLabel:"Restaurar base "+n})
          restore.disabled=total-slot.capacity+base.capacity>1024
          restore.title="Recuperar plazas, equipo y rol del mapa"
          origin.append(restore)
        }
      }
      if(base)row.append(origin)
      box.append(row)
      if(!base)info("Zona desactivada. Selecciona otro spawn o devuelve la base a este grupo.",true)
      if(base && !base.zone && slot.capacity>1)info("Un punto fijo comparte posición. Usa una zona de aparición para separar las plazas.",true)
      if(slot.role && !roles.some((r:any)=>r.id===slot.role))info("El rol ya no existe. Se usará el predeterminado.",true)
    }
    if(free.length && total<1024)box.append(select("Añadir base","",[["","+ Añadir base"],...free.map(b=>[b.id,b.name])],v=>{
      const b=free.find(b=>b.id===v)
      if(!b)return
      slots.push({spawnId:v,capacity:Math.min(b.capacity,1024-total),team:b.team,role:b.role})
      save()
    }))
  }
  if(flow.blocks.some(b=>b.metric==="aliveTeams") && new Set(slots.map(s=>s.team).filter(Boolean)).size<2)
    info("La condición de victoria por equipos necesita dos equipos distintos. Ajusta los equipos o edita el flujo.",true)
  if(total<2 && flow.blocks.some(b=>(b.minContenders??0)>total))
    info("El mínimo de la condición supera el tamaño del grupo.",true)
  if(flow.adapted) info(total===1 ? "Una plaza · La partida termina al caer el único jugador." :
    "Sin dos equipos completos · Gana el último jugador vivo. Asigna equipos para volver a la victoria por equipo.")
  if(seats)return box
  const inherited=flow.blocks.filter(b=>flow.base.has(b.id)).length
  info("Secuencias · "+inherited+" del mapa principal y "+(flow.blocks.length-inherited)+" de esta configuración. Los cambios aquí son locales.")
  const actions=node("div","","rs-presets")
  actions.append(
    action("Editar secuencias · "+flow.blocks.length,()=>group?.editFlow?group.editFlow(current.id):panel.editProfile(current.id,!!group),{variant:"accent",size:"sm",icon:"layers"}),
    action("Duplicar",()=>add({...structuredClone(current),onePerPoint:false,slots:structuredClone(slots),id:crypto.randomUUID()}),{variant:"secondary",size:"sm",icon:"copy"}),
  )
  if(used.length===(group?0:1))actions.append(action("Eliminar",()=>{
    if(!confirm("¿Eliminar "+current.name+" y sus secuencias? Se conservarán los spawns."))return
    settings.matchProfiles=profiles.filter(m=>m!==current)
    delete p.profileId
    group?.select("")
    save()
  },{variant:"danger",size:"sm",icon:"delete"}))
  box.append(actions)
  return box
}
