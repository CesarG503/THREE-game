import { groupId, profileSlots, type MatchProfile, type MatchPreset } from "../platform/matchProfiles"
import { spawns } from "../platform/roomMaps"

const node=<K extends keyof HTMLElementTagNameMap>(type:K,text="")=>{
  const el=document.createElement(type)
  el.textContent=text
  return el
}
function action(label:string,run:()=>void){
  const b=node("button",label)
  b.type="button"
  b.onclick=run
  return b
}
function select(label:string,value:string,options:string[][],change:(value:string)=>void){
  const picker=node("select")
  picker.setAttribute("aria-label",label)
  for(const [id,name] of options) picker.add(new Option(name,id))
  picker.value=value
  picker.onchange=()=>change(picker.value)
  return picker
}
function input(label:string,value:string,change:(value:string)=>void){
  const field=node("input")
  field.value=value
  field.maxLength=60
  field.setAttribute("aria-label",label)
  field.onchange=()=>change(field.value.trim())
  return field
}

export function matchProfileSettings(panel:any,obj:any,map:any,save:()=>void,group?:{id:string;current?:string;select:(id:string)=>void;section?:"rules"|"seats";editFlow?:(id:string)=>void}){
  const g=panel.game,spaces=g.roomMaps
  const {logicProperties:p,uuid}=group?{logicProperties:{profileId:group.current},uuid:""}:obj.userData
  const settings=panel.logicSystem.gameConfig.serverSettings
  const profiles:MatchProfile[]=settings.matchProfiles??[]
  const current=profiles.find(m=>m.id===p.profileId)
  const owner=group?.id??groupId(current)
  const box=node("div")
  box.className="rs-profile"
  const add=(profile:MatchProfile)=>{
    if(!profile)return
    const name=profile.name
    for(let n=2;profiles.some(m=>groupId(m)===owner && m.name===profile.name);n++) profile.name=name+" ("+n+")"
    settings.matchProfiles=[...profiles,profile]
    if(group)group.select(profile.id)
    p.profileId=profile.id
    if(!p.name || p.name===current?.name || /^Partida \d+$/.test(p.name)) p.name=profile.name
    save()
  }
  const bases=spawns(map.objects,map.playerConfig?.assignments).filter(b=>groupId(b)===owner)
  const seats=group?.section==="seats"
  const rules=group?.section==="rules"
  const tools=node("div")
  tools.className="rs-presets"
  const presets:[MatchPreset,string][]=[["duel","1 vs 1"],["pairs","2 vs 2"],["squads","4 vs 4"],["solo","Todos contra todos"],["copy","Copiar principal"]]
  if(group)presets.unshift(["points","Uno por punto"])
  for(const [id,title] of presets){
    const preset=action("+ "+title,()=>add(spaces.createProfile(id,owner)))
    if(id==="points" && (!bases.some(b=>!b.fallback) || profiles.some(m=>groupId(m)===owner && m.onePerPoint)))preset.disabled=true
    if(rules && (id==="duel" || id==="pairs" || id==="squads") && bases.filter(b=>!b.fallback).length<2){
      preset.disabled=true
      preset.title="Selecciona como mínimo dos puntos activos en este grupo"
    }
    tools.append(preset)
  }
  if(!seats || !current)box.append(node("small","NUEVA CONFIGURACIÓN"),tools)
  if(!group && p.showSpawn!==false && p.lockFull!==false && p.enabled!==false){
    const full=spaces.previewFull===uuid
    const preview=action(full?"Vista normal":"Ver zona llena",()=>{
      spaces.previewFull=full?undefined:uuid
      panel.renderServerSettings()
    })
    preview.setAttribute("aria-pressed",String(full))
    box.append(preview)
  }
  if(!current) return box

  const used=(map.lobby?.objects??[]).filter((o:any)=>o.type==="spawn_point" && o.logicProperties?.profileId===current.id)
  const line=(title:string,el:HTMLElement)=>{
    const label=node("label",title)
    label.append(el)
    box.append(label)
  }
  const info=(text:string,alert=false)=>{
    const note=node("p",text)
    note.className=alert?"rs-alert":"rs-note"
    box.append(note)
  }
  if(!seats){
    box.append(node("small","REGLAS DE LA PARTIDA"))
    if(group && used.length)info("Los cambios se aplican a "+used.length+(used.length===1?" zona del lobby.":" zonas del lobby."))
    else if(used.length>1)info("Compartida por "+used.length+" zonas. Duplica para cambiar solo esta zona.",true)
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
  const slots=profileSlots(current,bases)
  const total=slots.reduce((n,row)=>n+row.capacity,0)
  const roles=g.playerConfigManager.profiles
  box.append(node("small","BASES Y ROLES · "+total+" PLAZAS"))
  if(current.onePerPoint){
    info("Un jugador por punto activo. El equipo y el rol se toman de cada punto. Al cambiar el grupo, se actualiza el reparto en el lobby.")
    if(!total)info("Esta zona necesita al menos un punto activo que no sea de reserva.",true)
    if(!rules && total){
      const list=node("div")
      list.className="rs-point-list"
      for(const [i,slot] of slots.entries()){
        const row=node("div")
        row.append(node("span",String(i+1).padStart(2,"0")),node("strong",bases.find(b=>b.id===slot.spawnId)!.name),
          node("span",slot.team||"Sin equipo"),node("span",roles.find(r=>r.id===slot.role)?.name??"Predeterminado"))
        list.append(row)
      }
      box.append(list,action("Personalizar plazas, equipos y roles",()=>{
        current.slots=slots
        delete current.onePerPoint
        if(current.name==="Uno por punto")current.name="Reparto manual"
        save()
      }))
      info("Al personalizar, se fija la lista de puntos de esta configuración.")
    }
  }else if(!rules){
    info("Cada plaza cuenta para llenar la zona. Mueve las bases en el mapa principal. Los cambios de equipo y rol se aplican a esta configuración.")
    const free=bases.filter(b=>!slots.some(s=>s.spawnId===b.id))
    for(const [i,slot] of slots.entries()){
      const base=bases.find(b=>b.id===slot.spawnId)
      const row=node("div")
      row.className="rs-base"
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
        const label=node("label",title)
        label.append(el)
        row.append(label)
      }
      control("Spawn",select("Spawn de base "+n,slot.spawnId,choices,v=>{slot.spawnId=v;save()}))
      control("Plazas",capacity)
      control("Equipo",team)
      control("Rol",select("Rol de base "+n,slot.role,roleOptions,v=>{slot.role=v;save()}))
      const remove=action("×",()=>{slots.splice(i,1);save()})
      remove.setAttribute("aria-label","Quitar base "+n)
      remove.disabled=slots.length===1
      row.append(remove)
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
  if(current.sequences.some(b=>b.metric==="aliveTeams") && new Set(slots.map(s=>s.team).filter(Boolean)).size<2)
    info("La condición de victoria por equipos necesita dos equipos distintos. Ajusta los equipos o edita el flujo.",true)
  if(total<2 && current.sequences.some(b=>(b.minContenders??0)>total))
    info("El mínimo de la condición supera el tamaño del grupo.",true)
  if(seats)return box
  const actions=node("div")
  actions.className="rs-presets"
  actions.append(action("Editar secuencias · "+current.sequences.length,()=>group?.editFlow?group.editFlow(current.id):panel.editProfile(current.id,!!group)),
    action("Duplicar",()=>add({...structuredClone(current),onePerPoint:false,slots:structuredClone(slots),id:crypto.randomUUID()})))
  if(used.length===(group?0:1))actions.append(action("Eliminar",()=>{
    if(!confirm("¿Eliminar "+current.name+" y sus secuencias? Se conservarán los spawns."))return
    settings.matchProfiles=profiles.filter(m=>m!==current)
    delete p.profileId
    group?.select("")
    save()
  }))
  box.append(actions)
  return box
}
