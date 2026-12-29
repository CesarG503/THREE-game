import { createVpButton, injectVpSystemStyles } from "@viper/ui-components"
import { portalSizeControls } from "../editor/PortalSize"
import { portalTeamSettings } from "./PortalTeamSettings"
import { roomRules } from "../platform/roomMaps"
import type { RoomRules } from "../../../server/shared/playRoom"
import { spawnVehiclePanel } from "./SpawnVehiclePanel"
import { baseBadge, groupBadge } from "./SpawnBadges"
import { groupId, spawnGroups, profileLabel, matchPresets, type MatchProfile } from "../platform/matchProfiles"
import { openSpawnGroups } from "./SpawnGroups"

export function spawnSettings(game:any,container:HTMLElement,p:any,save:()=>void,obj?:any,compiled?:RoomRules) {
  injectVpSystemStyles()
  const panel=document.createElement("div")
  panel.className="spawn-settings"
  const placed=obj?.userData?.uuid && game.roomMaps?.stage==="game" && p.spawnMode!=="portal"
  const redraw=()=>{
    if(!panel.parentElement)return
    const anchor=document.createElement("div")
    panel.replaceWith(anchor)
    spawnSettings(game,anchor,p,save,obj)
    anchor.replaceWith(...Array.from(anchor.children))
  }
  const tabs=document.createElement("div")
  const pages=new Map<string,HTMLDivElement>()
  let page=panel
  const section=(name:string)=>{
    if(!placed)return
    page=document.createElement("div")
    page.className="sg-fields"
    pages.set(name,page)
    const tab=document.createElement("button")
    tab.type="button"
    const isInitial=!tabs.children.length
    tab.className="vp-tab"+(isInitial?" is-active":"")
    tab.textContent=name
    tab.setAttribute("role","tab")
    tab.onclick=()=>{
      for(const [title,el] of pages)el.hidden=title!==name
      if(name==="Vehículos")spawnVehiclePanel(game,pages.get(name)!,obj,()=>game.broadcastObjectUpdate(obj))
      for(const b of Array.from(tabs.children)){
        const active=b===tab
        b.setAttribute("aria-selected",String(active))
        b.classList.toggle("is-active",active)
      }
    }
    tab.setAttribute("aria-selected",String(isInitial))
    page.hidden=!isInitial
    tabs.append(tab)
    panel.append(page)
  }
  if(placed){
    const settings=game.constructionMenu.logicSystem.gameConfig.serverSettings
    const open=createVpButton({
      label:"Grupos y reglas de spawn",
      icon:"users",
      variant:"tinted",
      accent:"var(--vp-indigo)",
      size:"sm",
      className:"sg-open",
      ariaLabel:"Grupos y reglas de spawn",
      disabled:!!game.roomDay?.linked,
      onClick:()=>openSpawnGroups(game,obj.userData.uuid,()=>{
        redraw()
        game.roomMaps.refreshSpawnPanel()
      }),
    })
    open.append(groupBadge(settings,groupId(p)))
    tabs.className="vp-tabs sg-tabs"
    tabs.setAttribute("role","tablist")
    panel.append(open,tabs)
    section("Punto")
  }
  const field=(title:string,key:string,value:any,choices?:[string,string][],min=0,max=1024)=>{
    const isBool=typeof value==="boolean"
    const row=document.createElement("label")
    row.className=isBool?"vp-check-row":"vp-field rs-field"
    const el=choices?document.createElement("select"):document.createElement("input")
    if(el instanceof HTMLSelectElement) {
      el.className="vp-select"
      for(const [id,name] of choices!) el.add(new Option(name,id))
      el.value=value
    } else if(isBool) {
      el.className="vp-check"
      el.type="checkbox"
      el.checked=value
    } else {
      el.className="vp-input"
      if(typeof value==="number") {
        el.type="number"
        el.min=String(min)
        el.max=String(max)
        el.step=key==="spawnHeight"?".1":"1"
      } else el.maxLength=80
      el.value=String(value)
    }
    el.setAttribute("aria-label",title)
    el.onchange=()=>{
      if(key==="profileId"){
        const profiles=game.constructionMenu.logicSystem.gameConfig.serverSettings.matchProfiles??[]
        if(!p.name || /^Partida \d+$/.test(p.name) || profiles.find(m=>m.id===p.profileId)?.name===p.name)
          p.name=profiles.find(m=>m.id===el.value)?.name??"Mapa principal"
      }
      p[key]=el.type==="checkbox"?(el as HTMLInputElement).checked:el.type==="number"?
        Math.min(max,Math.max(min,key==="spawnHeight"?+el.value:Math.floor(+el.value))):el.value.trim()
      if(key==="roleId" || key==="team"){
        const next=baseBadge(game.playerConfigManager,p)
        roleIndicator.replaceWith(next)
        roleIndicator=next
      }
      if(placed && ["spawnGroupId","roleId","team","name"].includes(key))game.constructionMenu.refreshLogicList()
      save()
      if(["spawnMode","customPlayers","customDelay","profileId","spawnGroupId"].includes(key))redraw()
      else if(el.type==="number") el.value=String(p[key])
    }
    const caption=document.createElement("span")
    if(!isBool) caption.className="vp-field-label"
    caption.textContent=title
    if(isBool) row.append(el,caption)
    else row.append(caption,el)
    page.append(row)
    return el
  }
  field("Nombre","name",p.name??"")
  field("Habilitado","enabled",p.enabled!==false)
  const modes:[string,string][]=[["point","Punto fijo"],["zone","Zona de aparición"]]
  if(game.roomMaps?.stage==="lobby" || p.spawnMode==="portal") modes.push(["portal","Teletransporte"])
  field("Tipo de aparición","spawnMode",p.spawnMode??"point",modes)
  if(p.spawnMode==="portal"){
    const s=game.constructionMenu?.logicSystem?.gameConfig?.serverSettings??{}
    const choices:[string,string][]=[["","Mapa principal"]]
    for(const m of s.matchProfiles??[]) choices.push([m.id,profileLabel(s,m)])
    if(p.profileId && !choices.some(([id])=>id===p.profileId)) choices.push([p.profileId,"Configuración ausente"])
    const picker=field("Configuración de partida","profileId",p.profileId??"",choices) as HTMLSelectElement
    const categories=new Map<string,HTMLOptGroupElement>()
    for(const profile of (s.matchProfiles??[]) as MatchProfile[]){
      const category=profile.preset && matchPresets[profile.preset]?.[0] || "Otros"
      if(!categories.has(category)){
        const group=document.createElement("optgroup")
        group.label=category
        categories.set(category,group)
        picker.append(group)
      }
      const option=Array.from(picker.options).find(o=>o.value===profile.id)
      if(option)categories.get(category)!.append(option)
    }
    picker.value=p.profileId??""
    field("Bloquear al llenarse","lockFull",p.lockFull!==false)
    field("Visible en Play","showSpawn",p.showSpawn!==false)
    if(!p.profileId) field("Cantidad personalizada","customPlayers",!!p.customPlayers)
    if(!p.profileId && p.customPlayers) field("Jugadores por partida","portalPlayers",Number(p.portalPlayers??s.minPlayers??2),undefined,1,
      s.maxPlayersMode==="manual" ? s.maxPlayersManualValue??10 : 1024)
    field("Tiempo personalizado","customDelay",!!p.customDelay)
    if(p.customDelay) field("Cuenta atrás de la zona (s)","portalDelay",Number(p.portalDelay??s.countdown??5),undefined,0,600)
    field("Altura del detector","portalHeight",Number(p.portalHeight??3),undefined,1,30)
    field("Altura del cartel","labelHeight",Number(p.labelHeight??3),undefined,1,30)
    if(!obj?.userData?.uuid){container.append(panel);return}
    portalSizeControls(game,panel,obj,()=>{save();redraw()})
    const rules=compiled??roomRules(game.saveMap())
    portalTeamSettings(game,panel,p,rules.portals?.find(zone=>zone.id===obj?.userData?.uuid),rules,()=>{save();redraw()})
    const note=document.createElement("small")
    note.className="vp-field-hint"
    note.textContent="Mueve, gira o escala el área en el lienzo. El muro permite salir. Si desactivas el bloqueo, el siguiente grupo espera en cola. Ocultar la zona conserva su funcionamiento."
    panel.append(note)
    container.append(panel)
    return
  }
  if(game.roomMaps?.stage==="game"){
    const groups=spawnGroups(game.constructionMenu?.logicSystem?.gameConfig?.serverSettings)
    field("Grupo de spawn","spawnGroupId",groupId(p),groups.map(m=>[m.id,m.name]))
  }
  if(p.spawnMode==="zone") field("Dentro de la zona","scatter",p.scatter??"random",[["random","Al azar"],["grid","Plazas ordenadas"]])
  section("Jugador")
  const roles:[string,string][]=[["","Según equipo o mapa"]]
  for(const r of game.playerConfigManager.profiles) roles.push([r.id,r.name])
  if(p.roleId && !roles.some(([id])=>id===p.roleId)) roles.push([p.roleId,"Rol ausente"])
  let roleIndicator=baseBadge(game.playerConfigManager,p)
  page.append(roleIndicator)
  field("Rol al aparecer","roleId",p.roleId??"",roles)
  field("Equipo","team",String(p.team??""))
  field(game.roomMaps?.stage==="lobby"?"Plazas del spawn":"Capacidad","capacity",Number(p.capacity??1),undefined,1)
  section("Vehículos")
  section("Avanzado")
  field("Orden","order",Number(p.order??1),undefined,0,99999)
  field("Altura sobre la base","spawnHeight",Number(p.spawnHeight??1.2),undefined,0,100)
  field("Visible en Play","showSpawn",!!p.showSpawn)
  field("Usar como reserva","isDefault",!!p.isDefault)
  if(game.roomMaps?.stage==="game" && game.constructionMenu?.logicSystem?.gameConfig?.serverSettings?.matchProfiles?.length)
    field("Solo para configuraciones de zona","matchOnly",!!p.matchOnly)
  const hint=document.createElement("small")
  hint.className="vp-field-hint"
  hint.textContent="La capacidad reparte apariciones y no determina el inicio. Gira el objeto para orientar la cámara y ajusta su tamaño para delimitar la zona. El jugador reaparece aquí salvo que tenga un checkpoint."
  page.append(hint)
  container.append(panel)
}
