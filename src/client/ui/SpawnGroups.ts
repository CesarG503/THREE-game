import {
  createVpButton,
  injectVpSystemStyles,
  type VpButtonSize,
  type VpButtonVariant,
} from "@viper/ui-components"
import type { VpIconName } from "@viper/ui-engine/core"
import { copySpawn, garageObjects } from "../editor/spawnGarage"
import { baseBadge, groupTint } from "./SpawnBadges"
import { DEFAULT_GROUP, groupId, spawnGroups, spawnName, spawns, compileProfile, validProfile,
  type MatchProfile, type SpawnGroup } from "../platform/matchProfiles"
import { matchProfileSettings } from "./MatchProfileSettings"

function element<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",text=""){
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=text
  return el
}
function button(label:string,fn:()=>void,cls="",opts:{variant?:VpButtonVariant;size?:VpButtonSize;icon?:VpIconName;accent?:string;ariaLabel?:string}={}){
  return createVpButton({
    label,
    onClick:fn,
    className:cls||undefined,
    variant:opts.variant??"secondary",
    size:opts.size??"sm",
    icon:opts.icon,
    accent:opts.accent,
    ariaLabel:opts.ariaLabel,
  })
}
function field(label:string,value:string){
  const el=element("input","vp-input")
  el.type="text"
  el.maxLength=40
  el.value=value
  el.placeholder=label
  el.setAttribute("aria-label",label)
  return el
}
const pointCount=(n:number)=>n+(n===1?" punto":" puntos")
const pad=(n:number)=>String(n).padStart(2,"0")
type Section="points"|"rules"|"seats"

// This dialog is shared by the inspector, interactive logic and the server
// panel. It edits the same object UUIDs and profiles that Play consumes.
export function openSpawnGroups(game:any,pointId:string,refresh:()=>void){
  injectVpSystemStyles()
  const menu=game.constructionMenu, panel=menu.gameConfigPanel, maps=game.roomMaps
  if(maps.stage!=="game" || game.roomDay?.linked || maps.spawnDialog?.open)return
  const objects=()=>game.sceneManager.scene.children.filter(o=>o.userData.mapObjectType==="spawn_point" &&
    o.userData.logicProperties?.spawnMode!=="portal" && o.userData.uuid)
  const initial=objects().find(o=>o.userData.uuid===pointId)
  if(!initial)return
  let current=groupId(initial.userData.logicProperties)
  let section:Section="points"
  const profilesByGroup=new Map<string,string>()
  const selected=new Set<string>([pointId])
  const selection=game.editorSelection?.getSelectedIds()??[]
  if(selection.includes(pointId))for(const id of selection)selected.add(id)
  const dialog=element("dialog","vp-surface spawn-groups")
  dialog.setAttribute("aria-label","Grupos y reglas de spawn")
  const header=element("header")
  const heading=element("div")
  heading.append(element("small","rs-eyebrow","MAPA PRINCIPAL"),element("h2","","Grupos de spawn"))
  header.append(heading,button("Listo",()=>dialog.close(),"sg-done",{variant:"primary",size:"sm",icon:"check"}))
  const body=element("div","sg-body")
  const side=element("aside")
  const main=element("section","sg-main")
  body.append(side,main)
  dialog.append(header,body)
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onkeyup=e=>e.stopPropagation()
  dialog.onclose=()=>{
    if(maps.spawnDialog===dialog){
      maps.spawnDialog=maps.onSpawnsChanged=undefined
      if(maps.stage==="game" && !game.isDisposed)refresh()
    }
    dialog.remove()
  }
  let draftName="",filter="",message=""
  let copied:{id:string;target:string;name:string}|undefined
  function sync(){
    menu.refreshLogicList()
    panel.syncConfig()
    panel.refreshProfiles()
    render()
  }
  function navigate(profileId:string,flow:boolean){
    dialog.close()
    game.objectInspector?.detachAndClear()
    if(game.editorExplorer?.isVisible)game.editorExplorer.hide(true)
    if(!menu.isVisible)menu.toggle()
    menu.switchTab("gameConfig")
    panel.serverPanel.focusGroup(current,profileId)
    if(flow)panel.editProfile(profileId,true)
    else {
      panel.tabServer.click()
      maps.edit("lobby")
      const launcher=panel.contentServerSettings.querySelector(".rs-launcher")
      const target=launcher?.querySelector('[data-recommended="true"]')
      target?.focus({preventScroll:true})
      ;(target??launcher)?.scrollIntoView({block:"center"})
    }
  }
  function render(){
    if(maps.stage!=="game" || game.roomDay?.linked){dialog.close();return}
    const settings=panel.logicSystem.gameConfig.serverSettings??={}
    const groups=spawnGroups(settings)
    const group=groups.find(g=>g.id===current)??groups[0]!
    current=group.id
    const points=objects()
    const members=(g:SpawnGroup)=>points.filter(p=>groupId(p.userData.logicProperties)===g.id)
    const profiles=(g:SpawnGroup):MatchProfile[]=>(settings.matchProfiles??[]).filter(m=>groupId(m)===g.id)
    const byId=new Map(groups.map((g,i)=>[g.id,{name:g.name,color:groupTint(i)}]))
    const ids=new Set(members(group).map(o=>o.userData.uuid))
    for(const id of selected)if(!ids.has(id))selected.delete(id)
    const list=profiles(group)
    const profile=list.find(p=>p.id===profilesByGroup.get(current))??list[0]
    const previous=main.dataset.page===section+current ? main.querySelector(".sg-content")?.scrollTop??0 : 0
    main.dataset.page=section+current
    main.replaceChildren()
    side.replaceChildren(element("small","rs-eyebrow","GRUPOS · "+groups.length))
    for(const g of groups){
      const entry=element("button","vp-card sg-group")
      entry.type="button"
      entry.onclick=()=>{
        current=g.id
        message=""
        filter=""
        render()
      }
      entry.setAttribute("aria-pressed",String(g.id===current))
      entry.style.setProperty("--tint",byId.get(g.id)!.color)
      const n=profiles(g).length
      entry.append(element("strong","",g.name),element("span","vp-field-hint",pointCount(members(g).length)+" · "+n+(n===1?" regla":" reglas")))
      side.append(entry)
    }
    const row=element("div","sg-row")
    const title=field("Nombre del grupo",group.name)
    title.className="vp-input sg-title"
    title.title="Editar el nombre del grupo"
    title.onkeydown=e=>{if(e.key==="Enter")title.blur()}
    title.onchange=()=>{
      const name=title.value.trim()
      if(!name || groups.some(g=>g!==group && g.name.toLowerCase()===name.toLowerCase())){
        title.value=group.name
        message="Elige un nombre único para el grupo."
        render()
        return
      }
      group.name=name
      settings.spawnGroups=groups
      sync()
    }
    row.append(title,element("span","vp-field-hint sg-muted",pointCount(members(group).length)))
    if(current!==DEFAULT_GROUP && !list.length && !members(group).length)row.append(button("Eliminar grupo vacío",()=>{
      settings.spawnGroups=groups.filter(g=>g.id!==current)
      current=DEFAULT_GROUP
      sync()
    },"",{variant:"danger",size:"xs",icon:"delete"}))
    const tabs=element("div","vp-tabs sg-tabs")
    tabs.setAttribute("role","tablist")
    const sections:[Section,string][]=[["points","Puntos"],["rules","Reglas"],["seats","Reparto"]]
    for(const [key,label] of sections){
      const isSelected=key===section
      const tab=element("button","vp-tab"+(isSelected?" is-active":""),label)
      tab.type="button"
      tab.setAttribute("role","tab")
      tab.setAttribute("aria-selected",String(isSelected))
      tab.onclick=()=>{
        section=key
        message=""
        render()
      }
      tabs.append(tab)
    }
    main.append(row,tabs)
    const content=element("div","sg-content")
    const footer=element("footer")
    const status=element("p","sg-status",message)
    status.setAttribute("role","status")
    if(section==="points"){
      const tools=element("div","sg-row")
      const search=field("Buscar punto o rol",filter)
      const grid=element("div","sg-grid")
      const counter=element("strong")
      const clear=button("Limpiar",()=>{selected.clear();updateSelection()},"",{variant:"secondary",size:"xs"})
      const draft=field("Nombre del nuevo grupo",draftName)
      draft.oninput=()=>{draftName=draft.value}
      const destination=element("select","vp-select")
      destination.setAttribute("aria-label","Grupo de destino")
      for(const other of groups)if(other.id!==current)destination.add(new Option(other.name,other.id))
      const assign=(create:boolean)=>{
        const targets=members(group).filter(o=>selected.has(o.userData.uuid))
        if(!targets.length)return
        if(create){
          let i=groups.length+1
          while(groups.some(g=>g.name==="Grupo "+i))i++
          const name=draftName.trim() || "Grupo "+i
          if(groups.some(g=>g.name.toLowerCase()===name.toLowerCase())){
            status.textContent="Ya existe un grupo con ese nombre."
            draft.focus()
            return
          }
          current=crypto.randomUUID()
          settings.spawnGroups=[...groups,{id:current,name}]
        }else current=destination.value
        for(const point of targets){
          const props=point.userData.logicProperties??={}
          if(groupId(props)===current)continue
          props.spawnGroupId=current
          game.broadcastObjectUpdate(point)
        }
        const target=spawnGroups(settings).find(g=>g.id===current)!
        if(create){
          const auto=maps.createProfile("points",current)
          if(auto){
            settings.matchProfiles=[...(settings.matchProfiles??[]),auto]
            profilesByGroup.set(current,auto.id)
          }
        }
        draftName=filter=""
        selected.clear()
        message=target.name+" · "+pointCount(targets.length)+(targets.length===1?" asignado.":" asignados.")
        if(!profiles(target).length)message+=" Crea la primera configuración en Reglas."
        else if(create)message+=" «Uno por punto» ya está en el lobby."
        sync()
      }
      const move=button("Mover",()=>assign(false),"",{variant:"secondary",size:"xs"})
      const create=button("+ Crear grupo",()=>assign(true),"sg-done",{variant:"primary",size:"sm",icon:"add"})
      draft.onkeydown=e=>{if(e.key==="Enter")create.click()}
      const selectionRow=element("div","sg-row")
      selectionRow.append(counter,clear)
      if(destination.length)selectionRow.append(destination,move)
      const newRow=element("div","sg-row")
      newRow.append(draft,create)
      const cards=new Map<string,HTMLButtonElement>()
      function updateSelection(){
        counter.textContent=selected.size+" de "+ids.size+" seleccionados"
        clear.disabled=create.disabled=!selected.size
        move.disabled=!selected.size
        for(const [id,card] of cards)card.setAttribute("aria-pressed",String(selected.has(id)))
      }
      const garages=garageObjects(game).links
      for(const [i,obj] of points.entries()){
        const d=obj.userData,p=d.logicProperties??{},id=d.uuid
        if(!ids.has(id))continue
        const owner=byId.get(current)!
        const name=spawnName(d,i+1)
        const card=element("button","vp-card sg-point")
        card.type="button"
        card.onclick=()=>{
          if(selected.has(id))selected.delete(id)
          else selected.add(id)
          status.textContent=""
          updateSelection()
        }
        card.setAttribute("aria-label","Punto "+(i+1)+" · "+name)
        card.style.setProperty("--tint",owner.color)
        const pos=obj.position
        const coords=["X","Y","Z"].map(k=>k+" "+Number(pos[k.toLowerCase()].toFixed(1))).join("   ")
        card.append(element("span","sg-number",pad(i+1)),element("strong","",name),
          element("span","sg-coords",coords),element("span","sg-owner",owner.name),baseBadge(game.playerConfigManager,p))
        if(p.enabled===false || p.isDefault)card.append(element("small","",p.enabled===false?"Inactivo":"Reserva"))
        if(garages.has(id))card.append(element("span","sg-has-bike","Moto · "+(p.vehicleSeated?"Conductor":"A pie")))
        const tile=element("div","sg-tile")
        const copy=button("Copiar punto",()=>{
          copied=copySpawn(game,id)
          if(!copied)return
          selected.clear()
          selected.add(copied.id)
          filter=""
          message=copied.name+" · "+group.name
          render()
          main.querySelector('.sg-point[aria-pressed="true"]')?.scrollIntoView({block:"nearest"})
        },"sg-copy",{variant:"secondary",size:"xs",icon:"copy",ariaLabel:"Copiar punto de spawn · "+name})
        copy.title=garages.has(id)?"Copiar punto y motocicleta en este grupo":"Copiar punto en este grupo"
        cards.set(id,card)
        tile.append(card,copy)
        grid.append(tile)
      }
      const filterCards=()=>{
        filter=search.value
        for(const card of cards.values())card.parentElement!.hidden=!card.textContent.toLowerCase().includes(filter.trim().toLowerCase())
      }
      search.oninput=filterCards
      filterCards()
      tools.append(search,button("Seleccionar grupo",()=>{
        search.value=""
        filterCards()
        selected.clear()
        for(const p of members(group))selected.add(p.userData.uuid)
        updateSelection()
      },"",{variant:"secondary",size:"xs"}))
      updateSelection()
      content.append(tools,grid)
      if(!ids.size)content.append(element("p","vp-field-hint sg-muted","Para añadir puntos, abre su grupo de origen, selecciónalos y elige Mover."))
      if(copied && ids.has(copied.id))status.append(button("Colocar copia en el mapa →",()=>{
        const target=copied!.target
        dialog.close()
        if(menu.isVisible)menu.toggle()
        if(!game.editorExplorer.isVisible)game.editorExplorer.show()
        game.editorExplorer.switchTab("scene")
        game.editorExplorer.selectNode(target)
      },"sg-place",{variant:"tinted",accent:"var(--vp-cyan)",size:"xs",icon:"mapPin"}))
      footer.append(selectionRow,newRow,element("p","vp-field-hint sg-muted","Cada grupo nuevo incluye la regla «Uno por punto». Inactivos y reservas quedan fuera del reparto."))
    }else{
      const data=game.saveMap()
      const bases=new Map(spawns(data.objects,data.playerConfig?.assignments).map(b=>[b.id,b]))
      const roster=profile && compileProfile(profile,bases)
      if(list.length){
        const choices=element("div","vp-tabs sg-rules")
        choices.setAttribute("role","tablist")
        for(const rule of list){
          const cfg=compileProfile(rule,bases)
          const isSelected=rule===profile
          const tab=element("button","vp-tab"+(isSelected?" is-active":""),rule.name+" · "+(validProfile(cfg)?cfg.players+" plazas":"Revisar"))
          tab.type="button"
          tab.setAttribute("role","tab")
          tab.setAttribute("aria-selected",String(isSelected))
          tab.onclick=()=>{
            profilesByGroup.set(current,rule.id)
            render()
          }
          choices.append(tab)
        }
        content.append(choices)
      }
      if(list.length || members(group).some(o=>bases.has(o.userData.uuid) && !o.userData.logicProperties?.isDefault)){
        content.append(matchProfileSettings(panel,null,data,sync,{
          id:current,current:profile?.id,section,select:id=>profilesByGroup.set(current,id),
          editFlow:id=>navigate(id,true)
        }))
      }else content.append(element("p","vp-field-hint sg-muted","Mueve un punto activo desde otro grupo para empezar."))
      if(profile && roster){
        const usable=validProfile(roster)
        const launch=button("Ver en el lobby →",()=>navigate(profile.id,false),"sg-done",{variant:"primary",size:"sm",icon:"arrowRight"})
        launch.disabled=!usable
        const summary=element("div","sg-row")
        summary.append(element("strong","",usable?roster.players+" jugadores · "+pointCount(roster.game.length):"Revisa los puntos antes de crear la zona"),launch)
        footer.append(summary)
      }
    }
    footer.prepend(status)
    main.append(content,footer)
    content.scrollTop=previous
    if(dialog.open && !dialog.contains(document.activeElement)){
      tabs.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({preventScroll:true})
    }
  }
  maps.spawnDialog=dialog
  maps.onSpawnsChanged=render
  document.body.append(dialog)
  render()
  dialog.showModal()
}
