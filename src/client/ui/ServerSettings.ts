import {
  applyVpConfigGroup,
  createVpButton,
  createVpCallout,
  injectVpSystemStyles,
  type VpButtonSize,
  type VpButtonVariant,
} from "@viper/ui-components"
import { createVpIcon, type VpIconName } from "@viper/ui-engine/core"
import { baseBadge, groupBadge, roleBadge } from "./SpawnBadges"
import { matchProfileSettings } from "./MatchProfileSettings"
import { matchRules, reserveSeat, type Seat } from "../../../server/shared/playRoom"
import { DEFAULT_GROUP, groupId, spawnGroups, compileProfile, validProfile, profileLabel, spawnName, type MatchProfile } from "../platform/matchProfiles"
import { roomRules, spawns } from "../platform/roomMaps"
import { spawnSettings } from "./SpawnSettings"

function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",text=""){
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
function button(text:string,click:()=>void,cls="",opts:{variant?:VpButtonVariant;size?:VpButtonSize;icon?:VpIconName;accent?:string;ariaLabel?:string}={}){
  return createVpButton({
    label:text,
    onClick:click,
    className:cls||undefined,
    variant:opts.variant??"secondary",
    size:opts.size??"sm",
    icon:opts.icon,
    accent:opts.accent,
    ariaLabel:opts.ariaLabel,
  })
}
function callout(text:string,cls="rs-alert"){
  return createVpCallout({text,tone:"warning",className:cls})
}

export class ServerSettings {
  private sample?:number
  private expanded?:string
  private groupsOpen=false
  private group=DEFAULT_GROUP
  private selected=new Map<string,string>()
  private rosters=new Map<string,ReturnType<typeof compileProfile>>()
  private simulation=new Map<string,number>()
  constructor(private panel:any){}
  private get game(){return this.panel.game}
  private get config(){return this.panel.logicSystem.gameConfig.serverSettings??={}}
  private get objects(){return this.game.sceneManager.scene.children.filter((o:any)=>o.userData.mapObjectType==="spawn_point")}
  private change(values:Record<string,unknown>){
    Object.assign(this.config,values)
    this.sample=undefined
    this.panel.syncConfig()
    this.panel.refreshProfiles()
    this.render()
  }
  private addSpawn(name:string,team="",roleId="",x=0,example=false,fallback=false,group=DEFAULT_GROUP,z=0) {
    const g=this.game
    const pos=fallback?g.character.getPosition():{x,y:.04,z}
    const uuid=crypto.randomUUID()
    g._loadSingleMapObject({uuid,type:"spawn_point",color:x>0?0xffa143:0x48afe8,
      originalScale:{x:example?5:8,y:.05,z:example?5:8,shapeType:"square"},
      pos:{x:pos.x,y:fallback?Math.max(.04,pos.y-1.2):pos.y,z:pos.z},rot:{x:0,y:x<0?-Math.PI/2:x>0?Math.PI/2:0,z:0},
      logicProperties:{name,team,roleId,spawnGroupId:group,matchOnly:group!==DEFAULT_GROUP,order:x>0?2:1,capacity:example?2:10,spawnMode:"zone",
        scatter:example?"grid":"random",isDefault:fallback,exampleDuel:example}})
    const created=this.objects.find((o:any)=>o.userData.uuid===uuid)
    if(created) g.broadcastObjectUpdate(created)
    g.constructionMenu.refreshLogicList()
    this.render()
  }
  private addPortal(profile?:MatchProfile) {
    if(this.game.roomMaps.stage!=="lobby")this.game.roomMaps.edit("lobby")
    if(this.game.roomMaps.stage!=="lobby")return
    const rules=roomRules(this.game.saveMap())
    const zones=this.objects.filter((o:any)=>o.userData.logicProperties?.spawnMode==="portal")
    const n=zones.length
    if(n>=128) return
    const uuid=crypto.randomUUID()
    // Keep the entrances clear of the default lobby spawn at the origin.
    const x=[0,-6,6,-12,12][n%5],z=8+6*Math.floor(n/5)
    this.game._loadSingleMapObject({type:"spawn_point",uuid,color:0x32c5dd,
      originalScale:{x:4.8,y:.06,z:4.8,shapeType:"square"},pos:{x,y:.05,z},rot:{x:0,y:0,z:0},
      logicProperties:{name:profile?profileLabel(this.config,profile):"Partida "+(n+1),profileId:profile?.id,spawnMode:"portal",showSpawn:true,lockFull:true,portalPlayers:rules.minimum,
        portalDelay:rules.delay,portalHeight:3,labelHeight:3}})
    this.expanded=uuid
    const created=this.objects.find((o:any)=>o.userData.uuid===uuid)
    if(created)this.game.broadcastObjectUpdate(created)
    this.game.constructionMenu.refreshLogicList()
    this.change({lobbyMode:true,matchmaking:"portals",returnToLobby:this.config.returnToLobby??true})
    this.panel.contentServerSettings.querySelector("details[open]")?.scrollIntoView({block:"nearest"})
  }
  private launcher(){
    const picker=el("div","vp-card rs-launcher")
    picker.append(el("small","rs-eyebrow","CREAR ZONA DESDE UNA CONFIGURACIÓN"))
    for(const group of spawnGroups(this.config)){
      const profiles:MatchProfile[]=this.config.matchProfiles.filter(m=>groupId(m)===group.id)
      if(!profiles.length)continue
      const row=el("div","rs-presets")
      row.append(groupBadge(this.config,group.id))
      for(const profile of profiles){
        const size=this.rosters.get(profile.id)!.players
        const recommended=group.id===this.group && profile.id===this.selected.get(group.id)
        const invalid=!this.validGroup(profile)
        const b=button(profile.name+" · "+size+(size===1?" plaza":" plazas")+(invalid?" · Revisar bases":""),
          ()=>this.addPortal(profile),"",{
            variant:recommended?"success":"secondary",
            size:"xs",
            icon:invalid?"warning":"add",
            ariaLabel:"Crear zona de "+group.name+" · "+profile.name,
          })
        if(recommended)b.dataset.recommended="true"
        if(invalid){
          b.disabled=true
          b.title="Revisa las bases de este grupo en el mapa principal"
        }
        row.append(b)
      }
      picker.append(row)
    }
    return picker
  }
  private validGroup(profile:MatchProfile){
    return validProfile(this.rosters.get(profile.id)!)
  }
  private groupSettings(data:any){
    const s=this.config,groups=spawnGroups(s)
    const group=groups.find(g=>g.id===this.group)??groups[0]!
    this.group=group.id
    const profiles:MatchProfile[]=(s.matchProfiles??[]).filter(p=>groupId(p)===group.id)
    const active=profiles.find(p=>p.id===this.selected.get(group.id))??profiles[0]
    const box=el("div","vp-card rs-groups")
    const controls=el("div","rs-header")
    const select=el("select","vp-select")
    select.setAttribute("aria-label","Grupo de aparición")
    for(const m of groups)select.add(new Option(m.name,m.id))
    select.value=group.id
    select.onchange=()=>{this.group=select.value;this.render()}
    const create=button("+ Grupo",()=>{
      this.group=crypto.randomUUID()
      this.change({spawnGroups:[...groups,{id:this.group,name:"Grupo "+(groups.length+1)}]})
    },"",{variant:"secondary",size:"sm",icon:"add"})
    controls.append(select,create)
    const name=el("input","vp-input")
    name.value=group.name
    name.maxLength=40
    name.setAttribute("aria-label","Nombre del grupo")
    name.onchange=()=>{
      const next=name.value.trim()
      if(!next || groups.some(g=>g!==group && g.name===next)){name.value=group.name;return}
      group.name=next
      this.change({spawnGroups:groups})
    }
    const label=el("label","vp-field rs-field")
    label.append(el("span","vp-field-label","Nombre del grupo"),name)
    box.append(controls,label)
    const members=el("div","rs-members")
    const roster=active && this.rosters.get(active.id)
    let count=0
    for(const [index,obj] of this.objects.entries()){
      const d=obj.userData,p=d.logicProperties??={}
      if(p.spawnMode==="portal")continue
      if(groupId(p)!==group.id)continue
      count++
      const row=el("div","rs-member")
      const name=spawnName(d,index+1)
      const move=el("select","vp-select")
      move.setAttribute("aria-label","Mover "+name+" a otro grupo")
      move.add(new Option("Mover a…",""))
      for(const other of groups)if(other.id!==group.id)move.add(new Option(other.name,other.id))
      move.onchange=()=>{
        if(!move.value)return
        p.spawnGroupId=move.value
        this.game.broadcastObjectUpdate(obj)
        this.game.constructionMenu.refreshLogicList()
        this.render()
      }
      const seats=roster?roster.game.find(base=>base.id===d.uuid)?.capacity:p.capacity??1
      const status=p.enabled===false?"Inactivo":seats?seats+(seats===1?" plaza":" plazas"):"Sin asignar"
      row.append(el("span","",name),baseBadge(this.game.playerConfigManager,p),el("span","vp-field-hint rs-note",status))
      if(move.length>1)row.append(move)
      members.append(row)
    }
    const header=el("div","rs-header")
    header.append(el("h4","",count+" spawns"),button("+ Base en el grupo",()=>{
      const i=groups.indexOf(group)
      this.addSpawn(group.name+" · "+(count+1),"","",count%2===0?-6:6,false,false,group.id,i*12+Math.floor(count/2)*10)
    },"",{variant:"secondary",size:"xs",icon:"mapPin"}))
    box.append(header,members,el("p","vp-field-hint rs-note","«Uno por punto» sigue al grupo. Si mueves una base con plazas manuales, tendrás que sustituirla en ese reparto."))
    if(group.id!==DEFAULT_GROUP && !profiles.length && !count)box.append(button("Eliminar grupo vacío",()=>{
      this.group=DEFAULT_GROUP
      this.change({spawnGroups:groups.filter(g=>g!==group)})
    },"",{variant:"danger",size:"xs",icon:"delete"}))
    const tabs=el("div","vp-tabs rs-group-tabs")
    tabs.setAttribute("role","tablist")
    tabs.setAttribute("aria-label","Configuraciones del grupo")
    for(const profile of profiles){
      const isSelected=profile===active
      const tab=el("button","vp-tab"+(isSelected?" is-active":""),profile.name)
      tab.type="button"
      tab.setAttribute("role","tab")
      tab.setAttribute("aria-selected",String(isSelected))
      tab.onclick=()=>{this.selected.set(group.id,profile.id);this.render()}
      if(!this.validGroup(profile))tab.append(createVpIcon("warning",{size:13,color:"var(--vp-warning)"}))
      tabs.append(tab)
    }
    if(profiles.length)box.append(tabs)
    if(active){
      const launch=button("Crear zona en el lobby",()=>this.addPortal(active),"rs-add-portal",{
        variant:"tinted",
        accent:"var(--vp-magenta)",
        size:"sm",
        icon:"sparkles",
      })
      launch.disabled=!this.validGroup(active)
      box.append(launch)
    }else box.append(el("p","vp-field-hint rs-note","Elige una plantilla para abrir la primera pestaña. Se crearán las bases que falten."))
    box.append(matchProfileSettings(this.panel,null,data,()=>this.change({}),{
      id:group.id,current:active?.id,select:id=>this.selected.set(group.id,id)
    }))
    return box
  }
  focusGroup(group:string,profile?:string){
    this.group=group
    if(profile)this.selected.set(group,profile)
    this.groupsOpen=true
  }
  private example(duel:boolean){
    if(!duel){
      this.change({matchName:"Mundo abierto",lobbyMode:false,allowLateJoin:true,waitFull:false,
        maxPlayersMode:"unlimited",maxPlayers:0,defaultSpawn:"auto",distribution:"balanced",duelOnly:false,skipDuelBases:true})
      return
    }
    const g=this.game,manager=g.playerConfigManager
    for(const [team,x] of [["Azul",-6],["Ámbar",6]] as const) {
      const existing=this.objects.find((o:any)=>o.userData.logicProperties?.exampleDuel && o.userData.logicProperties.team===team)
      if(existing) continue
      const role=manager.profiles.find((p:any)=>p.name===team)??manager.addProfile(team)
      this.addSpawn("Base "+team,team,role.id,x,true)
    }
    this.change({matchName:"Duelo 2 vs 2",maxPlayersMode:"manual",maxPlayersManualValue:4,maxPlayers:4,
      lobbyMode:true,minPlayers:4,waitFull:true,countdown:5,allowLateJoin:false,distribution:"balanced",duelOnly:true,skipDuelBases:false})
  }
  render(){
    injectVpSystemStyles()
    const g=this.game,root=this.panel.contentServerSettings as HTMLElement
    if(!root || !g.roomMaps) return
    const spaces=g.roomMaps,editing=spaces.stage==="lobby"
    const s=this.config
    const data=g.saveMap(), rules=roomRules(data)
    const bases=new Map(spawns(data.objects,data.playerConfig?.assignments).map(b=>[b.id,b]))
    this.rosters.clear()
    for(const profile of s.matchProfiles??[])this.rosters.set(profile.id,compileProfile(profile,bases))
    const locked=!!g.roomDay?.linked
    const scroll=Number(root.dataset.stage===spaces.stage)*root.scrollTop
    root.dataset.stage=spaces.stage
    const body=el("div","room-settings")
    const header=el("div","rs-header")
    const title=el("div")
    title.append(el("small","rs-eyebrow","AJUSTES DEL SERVIDOR"),el("h3","",editing?"Editando el lobby":"Entrada a la partida"))
    header.append(title)
    if(!editing) header.append(
      button("Mundo abierto",()=>this.example(false),"",{variant:"success",size:"sm",icon:"map"}),
      button("2 vs 2",()=>this.example(true),"",{variant:"accent",size:"sm",icon:"trophy"}),
    )
    body.append(header)
    const stages=el("div","rs-stages")
    const stage=(isLobby:boolean,label:string,desc:string)=>{
      const b=document.createElement("button")
      b.type="button"
      b.className="vp-card rs-stage-card"+(editing===isLobby?" current":"")
      b.style.setProperty("--vp-item-accent",isLobby?"var(--vp-purple)":"var(--vp-green)")
      b.onclick=()=>spaces.edit(isLobby?"lobby":"game")
      b.append(el("small","rs-eyebrow",isLobby?"01 / ESPERA":"02 / JUEGO"),el("strong","",label),el("span","vp-field-hint",desc))
      b.disabled=isLobby===editing
      stages.append(b)
    }
    const amounts=(scene:any)=>{
      const n=scene.objects.length,m=scene.gameConfig?.sequences?.length??0
      return n+(n===1?" objeto":" objetos")+" · "+m+(m===1?" bloque":" bloques")
    }
    stage(true,spaces.hasLobby?(editing?"Lobby":"Editar lobby"):"+ Crear lobby",spaces.hasLobby?
      amounts(data.lobby):"Lienzo en blanco con su propia lógica")
    const arrow=el("span","rs-arrow")
    arrow.append(createVpIcon("arrowRight",{size:20,color:"var(--vp-amber)"}))
    stages.append(arrow)
    stage(false,editing?"Volver al mapa principal":"Mapa principal",amounts(data))
    body.append(stages)
    if(locked) body.append(callout("Detén la simulación para editar los espacios y las reglas."))
    if(editing) body.append(el("p","vp-field-hint rs-note","Construye con la librería y edita las Secuencias Lógicas de espera. Al guardar se incluyen ambos espacios. Los roles se comparten con el mapa principal."))
    const layout=el("div","rs-layout")
    const left=el("section"),right=el("section")
    const leftHeading=el("h4","",editing?"Reglas del lobby":"Reglas de la partida")
    const rightHeading=el("h4","",editing?"Reparto al iniciar":"Puntos y zonas")
    applyVpConfigGroup(left,leftHeading,"settings","var(--vp-cyan)")
    applyVpConfigGroup(right,rightHeading,editing?"target":"mapPin","var(--vp-amber)")
    left.append(leftHeading)
    right.append(rightHeading)
    layout.append(left,right)
    body.append(layout)
    const field=(name:string,key:string,value:any,options?:Record<string,string>,min=0,max=1024)=>{
      const isBool=typeof value==="boolean"
      const row=el("label",isBool?"vp-check-row":"vp-field rs-field")
      const input=options?document.createElement("select"):document.createElement("input")
      if(input instanceof HTMLSelectElement){
        input.className="vp-select"
        for(const [id,text] of Object.entries(options!)) input.add(new Option(text,id))
        input.value=value
      } else if(isBool) {
        input.className="vp-check"
        input.type="checkbox"
        input.checked=value
      } else {
        input.className="vp-input"
        input.type=typeof value==="number"?"number":"text"
        input.value=String(value)
        input.maxLength=80
        input.min=String(min);input.max=String(max)
        input.step=key==="globalGravity"?".1":"1"
      }
      input.setAttribute("aria-label",name)
      input.onchange=()=>{
        const v=input.type==="checkbox"?(input as HTMLInputElement).checked:input.type==="number"?
          Math.max(min,Math.min(max,key==="globalGravity"?+input.value:Math.floor(+input.value))):input.value.trim()
        const patch:Record<string,unknown>={[key]:v}
        if(key==="maxPlayersMode") patch.maxPlayers=v==="manual"?s.maxPlayersManualValue??10:v==="unlimited"?0:"auto_spawns"
        if(key==="maxPlayersManualValue") patch.maxPlayers=v
        this.change(patch)
      }
      if(isBool) row.append(input,el("span","",name))
      else row.append(el("span","vp-field-label",name),input)
      left.append(row)
    }
    const shared=rules.mode!=="single"
    const lobbyFields=()=>{
      left.append(el("h4","rs-subhead","Organización del lobby"))
      field("Cómo iniciar partidas","matchmaking",rules.mode,{single:"Sala convencional",groups:"Grupos automáticos",portals:"Zonas de teletransporte"})
      if(shared) {
        const min=rules.mode==="portals" && rules.portals?.length?Math.max(...rules.portals.map(p=>p.players)):rules.minimum
        field("Aforo del lobby","lobbyLimit",rules.lobbyLimit,undefined,min)
        left.append(el("p","vp-field-hint rs-note",rules.mode==="groups"?
          "Se crea una partida independiente por cada "+rules.minimum+" jugadores, en orden de entrada.":
          "Entra en una zona para formar un grupo. Sal de ella para abandonar la cola. Cada grupo viaja a su propia copia del mapa principal."))
        if(rules.mode==="portals" && !rules.portals?.length) left.append(callout("Faltan zonas activas. En el lobby, usa + Zona para crear una o elige Grupos automáticos."))
      } else left.append(el("p","vp-field-hint rs-note","Una partida para toda la sala. Empieza con "+rules.minimum+" jugadores y admite "+(rules.limit||"plazas sin límite")+"."))
      field("Volver al lobby al terminar","returnToLobby",s.returnToLobby===true)
      if(s.returnToLobby){
        field("Regreso en segundos","returnDelay",rules.returnDelay,undefined,0,600)
        left.append(el("p","vp-field-hint rs-note","Al finalizar las secuencias del juego se reinicia la ronda."+(shared?" Se reserva plaza en el lobby para quienes están jugando.":"")))
      }
    }
    if(editing){
      field("Modo Sala (Esperar que se llene)","lobbyMode",rules.wait)
      if(rules.wait) lobbyFields()
      else left.append(callout("El modo sala está desactivado. Play comenzará en el mapa principal."))
    }
    if(!editing){
      left.append(el("h4","rs-subhead","Acceso y comienzo"))
      field("Nombre de la partida","matchName",rules.name)
      field("Modo Sala (Esperar que se llene)","lobbyMode",rules.wait)
      const mode=s.maxPlayersMode??(s.maxPlayers==="auto_spawns"?"spawnpoints":s.maxPlayers>0?"manual":"unlimited")
      field("Límite de jugadores","maxPlayersMode",mode,{unlimited:"Sin límite",manual:"Manual",spawnpoints:"Según apariciones"})
      if(mode==="manual") field("Máximo de jugadores","maxPlayersManualValue",rules.limit,undefined,1)
      if(mode==="spawnpoints" && !rules.limit) left.append(callout("Crea al menos una aparición. Mientras tanto la sala queda sin límite."))
      if(rules.wait){
        if(rules.limit) field("Esperar al aforo completo","waitFull",!!s.waitFull)
        if(!s.waitFull || !rules.limit) field("Mínimo para empezar","minPlayers",rules.minimum,undefined,1,rules.limit||1024)
        field("Cuenta atrás (s)","countdown",rules.delay,undefined,0,600)
        lobbyFields()
        if(!spaces.hasLobby) left.append(el("p","vp-field-hint rs-note","La espera usa el escenario principal sin ejecutar sus secuencias. Crea un lobby para personalizarla."))
      }
      if(!shared) field("Permitir entradas tardías","allowLateJoin",rules.late)
      field("Gravedad (m/s²)","globalGravity",s.globalGravity??50,undefined,0,200)
      left.append(el("h4","rs-subhead","Aparición y equipos"))
      field("Reparto","distribution",rules.distribution,{balanced:"Equilibrar equipos",ordered:"Por orden",random:"Al azar"})
      field("Si faltan plazas","defaultSpawn",rules.fallback,{auto:"Automático",origen:"Centro del mapa",personalizado:"Punto de reserva"})
      if(rules.fallback==="personalizado") left.append(button("+ Reserva en mi posición",()=>this.addSpawn("Reserva","","",0,false,true),"",{variant:"secondary",size:"sm",icon:"mapPin"}))
      if(this.objects.some((o:any)=>o.userData.logicProperties?.exampleDuel)){
        if(!s.skipDuelBases) field("Usar solo las bases de 2 vs 2","duelOnly",!!s.duelOnly)
        if(!s.duelOnly) field("Excluir las bases de 2 vs 2","skipDuelBases",!!s.skipDuelBases)
      }
    }
    if(!editing){
      const toggle=button("Grupos de spawn",()=>{this.groupsOpen=!this.groupsOpen;this.render()},"rs-group-toggle",{
        variant:"tinted",
        accent:"var(--vp-indigo)",
        size:"sm",
        icon:"users",
        ariaLabel:"Grupos de spawn",
      })
      toggle.setAttribute("aria-expanded",String(this.groupsOpen))
      left.append(toggle)
      if(this.groupsOpen)left.append(this.groupSettings(data))
    }
    const slots=editing?left:right
    const head=el("div","rs-header")
    if(editing){
      head.append(
        el("h4","rs-subhead","Lobby"),
        button("+ Spawn",()=>this.addSpawn("Entrada "+(rules.lobby.length+1)),"",{variant:"secondary",size:"sm",icon:"mapPin"}),
        button("+ Zona",()=>this.addPortal(),"rs-add-portal",{variant:"tinted",accent:"var(--vp-magenta)",size:"sm",icon:"sparkles"}),
      )
    } else head.append(
      el("span","vp-field-hint",this.objects.length+(this.objects.length===1?" punto registrado":" puntos registrados")),
      button("+ Zona",()=>this.addSpawn("Zona "+(this.objects.length+1),"","",0,false,false,this.groupsOpen?this.group:DEFAULT_GROUP),"",{variant:"secondary",size:"sm",icon:"add"}),
    )
    slots.append(head)
    if(editing && s.matchProfiles?.length)slots.append(this.launcher())
    if(editing) slots.append(el("p","vp-field-hint rs-note","Spawn define dónde aparecen los jugadores. Zona crea un teletransporte y activa el inicio por zonas."))
    if(!editing && !this.objects.length) slots.append(el("p","vp-field-hint rs-note","Añade una zona para reunir a quienes entren o coloca un Punto de Spawn desde Lógica Interactiva."))
    for(const [index,obj] of this.objects.entries()){
      const d=obj.userData,p=d.logicProperties??={}
      if(!editing && this.groupsOpen && groupId(p)!==this.group)continue
      const item=el("details","vp-card rs-item")
      const excluded=!editing && (p.matchOnly || s.duelOnly && !p.exampleDuel || s.skipDuelBases && p.exampleDuel)
      const portal=rules.portals?.find(z=>z.id===d.uuid)
      const summary=el("summary","",p.spawnMode==="portal"?
        "↗ "+p.name+" · "+(portal?portal.players+" jugadores · "+portal.delay+" s":"Inactiva"):[spawnName(d,index+1),p.spawnMode==="zone"?"Zona de aparición":"Punto",
        p.matchOnly?"Solo zonas":excluded?"Excluido":p.enabled===false?"Inactivo":p.isDefault?"Reserva":(p.capacity??1)+" plazas",p.team?"Equipo "+p.team:"Sin equipo"].join(" · "))
      item.append(summary)
      if(!editing){
        summary.append(groupBadge(s,groupId(p)),baseBadge(g.playerConfigManager,p))
        const names=(s.matchProfiles??[]).filter(m=>this.rosters.get(m.id)?.game.some(b=>b.id===d.uuid)).map(m=>m.name)
        if(names.length) summary.append(el("p","vp-field-hint rs-note","Usado por "+names.join(" · ")))
      }
      if(portal) item.classList.add("rs-portal")
      item.open=this.expanded===d.uuid
      const populate=()=>{
        if(!item.open||item.childElementCount>1) return
        this.expanded=d.uuid
        if(portal){
          const demo=el("div","vp-card rs-demo")
          demo.append(el("small","rs-eyebrow",rules.profiles?.find(m=>m.id===portal.profileId)?.name??"MAPA PRINCIPAL"),el("strong","",portal.name),el("span","vp-field-hint","0 / "+portal.players+" · Esperando jugadores"))
          item.append(demo)
        }
        const save=()=>{
          g.broadcastObjectUpdate(obj)
          if(p.spawnMode==="portal")this.panel.syncConfig()
          this.render()
        }
        spawnSettings(g,item,p,save,obj,rules)
        if(editing && p.spawnMode==="portal")item.append(matchProfileSettings(this.panel,obj,data,save))
      }
      item.ontoggle=()=>{
        if(!item.isConnected)return
        if(item.open && this.expanded!==d.uuid && editing){
          this.expanded=d.uuid
          this.render()
        } else if(item.open) populate()
        else if(this.expanded===d.uuid)this.expanded=undefined
      }
      populate()
      slots.append(item)
    }
    const preview=el("div","rs-preview")
    const heading=el("div","rs-header")
    heading.append(el("h4","rs-subhead","Reparto al iniciar"))
    const choices=editing && rules.mode==="portals"?rules.portals??[]:[]
    const selected=choices.find(z=>z.id===this.expanded)??choices[0]
    const profiles:MatchProfile[]=!editing && this.groupsOpen?
      (s.matchProfiles??[]).filter(p=>groupId(p)===this.group):[]
    const profile=profiles.find(p=>p.id===this.selected.get(this.group))??profiles[0]
    const compiled=profile && this.validGroup(profile)?
      this.rosters.get(profile.id):undefined
    const active=selected?matchRules(rules,selected):compiled?
      {...rules,...compiled,wait:true,minimum:compiled.players,limit:compiled.players}:!editing && this.groupsOpen?{...rules,game:rules.game.filter(b=>groupId(b)===this.group)}:rules
    if(profile)right.classList.add("rs-sticky")
    if(choices.length){
      right.classList.add("rs-sticky")
      const combos=el("div","rs-combos")
      for(const zone of choices){
        const cfg=matchRules(rules,zone)
        const isCurrent=zone===selected
        const choice=createVpButton({
          variant:isCurrent?"accent":"secondary",
          size:"sm",
          className:"rs-combo-btn",
          onClick:()=>{
            this.expanded=zone.id
            this.render()
            root.querySelector("details[open]")?.scrollIntoView({block:"nearest"})
          },
        })
        choice.setAttribute("aria-pressed",String(isCurrent))
        const teams=new Map<string,number>()
        for(const b of cfg.game)if(b.team)teams.set(b.team,(teams.get(b.team)??0)+b.capacity)
        const format=teams.size>1 && zone.profileId?[...teams.values()].join(" vs "):""
        const labels=[...new Set([cfg.name,format])].filter(label=>label && label!==zone.name && !zone.name.endsWith(" · "+label))
        const hint=[...labels,zone.players+" plazas",zone.delay+" s"]
        choice.append(el("strong","",zone.name),el("span","",hint.filter(Boolean).join(" · ")))
        combos.append(choice)
      }
      preview.append(combos)
    }
    const sample=document.createElement("input")
    sample.className="vp-input rs-sample-input"
    sample.type="number";sample.min="1";sample.max=String(rules.limit||1024)
    sample.setAttribute("aria-label","Simular jugadores")
    sample.value=String(Math.min(rules.limit||1024,this.sample??(rules.limit||Math.max(4,rules.minimum))))
    sample.onchange=()=>{this.sample=Math.min(1024,Math.max(1,Math.floor(+sample.value)));this.render()}
    if(selected || profile) {
      sample.value=String(selected?.players??compiled?.players??0)
      heading.append(el("small","rs-eyebrow",selected?.name??profileLabel(s,profile!)))
    } else heading.append(el("span","vp-field-label","Jugadores"),sample)
    preview.prepend(heading)
    const count=+sample.value
    if(editing && shared) {
      const example=el("div","rs-summary")
      const size=active.minimum, total=rules.lobbyLimit!
      for(const [n,title] of [[total,"Aforo"],[size,"Por grupo"],[Math.floor(total/size),"Partidas completas"]]){
        const stat=el("div","vp-card rs-stat")
        stat.append(el("strong","",String(n)),el("span","vp-field-hint",String(title)))
        example.append(stat)
      }
      preview.append(example,el("p","vp-field-hint rs-note","Máximo de partidas si todo el lobby juega esta configuración."))
    }
    const info=active.wait?"Inicio con "+active.minimum+" · "+active.delay+" s de cuenta atrás":"Inicio inmediato"
    if(profile && !compiled)preview.append(callout("Revisa las bases del grupo para ver el reparto."))
    else preview.append(el("p","vp-field-hint rs-note",info+" · "+(active.limit?active.limit+" plazas":"Sin límite")))
    const assigned:Seat[]=[]
    let sampleSeed=17
    const draw=()=> (sampleSeed=sampleSeed*16807%2147483647)/2147483647
    const table=el("table","rs-table")
    const tr=el("tr")
    for(const t of ["Plaza","Equipo","Rol","Destino"]) tr.append(el("th","",t))
    table.append(tr)
    for(let i=0;i<Math.min(count,40);i++){
      const seat=reserveSeat(active,"game",assigned,draw)
      assigned.push(seat)
      const row=el("tr")
      const role=el("td")
      role.append(roleBadge(g.playerConfigManager,seat.role))
      row.append(el("td","",String(i+1)),el("td","",seat.team||"—"),role,
        el("td","",active.game.find(p=>p.id===seat.spawn)?.name??"Automático"))
      table.append(row)
    }
    if(count)preview.append(table)
    if(count>40 || active.distribution==="random") preview.append(el("p","vp-field-hint rs-note","Muestra de hasta 40 plazas. El sorteo real se realiza al entrar."))
    if(choices.length>1){
      const mix=el("div","rs-mix")
      mix.append(el("h4","rs-subhead","Combinar partidas"))
      const rows=el("div","rs-mix-rows")
      const note=el("div","vp-field-hint rs-note")
      const capacity=rules.lobbyLimit!
      const fields:HTMLInputElement[]=[]
      const update=()=>{
        let players=0,matches=0
        for(const [i,zone] of choices.entries()){
          const field=fields[i]!
          const n=Math.min(Math.floor(capacity/zone.players),Math.max(0,Math.floor(+field.value)))
          field.value=String(n)
          this.simulation.set(zone.id,n)
          matches+=n
          players+=n*zone.players
        }
        note.className=players>capacity?"vp-callout vp-callout--warning rs-alert":"vp-field-hint rs-note"
        note.textContent=matches+(matches===1?" partida":" partidas")+" · "+players+" / "+capacity+" jugadores · "+
          (players>capacity?"Exceso de "+(players-capacity)+" plazas":(capacity-players)+" plazas libres")
      }
      let available=capacity
      for(const zone of choices){
        const row=el("label","vp-field rs-field")
        row.append(el("span","vp-field-label",zone.name+" · "+zone.players+" por partida"))
        const field=el("input","vp-input rs-sample-input")
        field.type="number"
        field.setAttribute("aria-label","Partidas de "+zone.name)
        field.min="0"
        field.max=String(Math.floor(capacity/zone.players))
        const n=this.simulation.get(zone.id)??(available>=zone.players?1:0)
        field.value=String(n)
        available-=n*zone.players
        field.onchange=update
        fields.push(field)
        row.append(field)
        rows.append(row)
      }
      mix.append(rows,note)
      update()
      preview.append(mix)
    }
    right.append(preview)
    if(locked) body.querySelectorAll("input,button,select").forEach((n:any)=>n.disabled=true)
    root.replaceChildren(body)
    root.scrollTop=scroll
  }
}
