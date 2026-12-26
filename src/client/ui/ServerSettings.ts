import { matchProfileSettings } from "./MatchProfileSettings"
import { matchRules, reserveSeat, type Seat } from "../../../server/shared/playRoom"
import { roomRules } from "../platform/roomMaps"
import { spawnSettings } from "./SpawnSettings"

function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",text=""){
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
function button(text:string,click:()=>void,cls=""){
  const b=document.createElement("button")
  b.type="button"
  b.className=cls
  b.textContent=text
  b.onclick=click
  return b
}

export class ServerSettings {
  private sample?:number
  private expanded?:string
  private simulation=new Map<string,number>()
  constructor(private panel:any){}
  private get game(){return this.panel.game}
  private get config(){return this.panel.logicSystem.gameConfig.serverSettings??={}}
  private get objects(){return this.game.sceneManager.scene.children.filter((o:any)=>o.userData.mapObjectType==="spawn_point")}
  private change(values:Record<string,unknown>){
    Object.assign(this.config,values)
    this.sample=undefined
    this.panel.syncConfig()
    this.render()
  }
  private addSpawn(name:string,team="",roleId="",x=0,example=false,fallback=false) {
    const g=this.game
    const pos=fallback?g.character.getPosition():{x,y:.04,z:0}
    const uuid=crypto.randomUUID()
    g._loadSingleMapObject({uuid,type:"spawn_point",color:x>0?0xffa143:0x48afe8,
      originalScale:{x:example?5:8,y:.05,z:example?5:8,shapeType:"square"},
      pos:{x:pos.x,y:fallback?Math.max(.04,pos.y-1.2):pos.y,z:pos.z},rot:{x:0,y:x<0?-Math.PI/2:x>0?Math.PI/2:0,z:0},
      logicProperties:{name,team,roleId,order:x>0?2:1,capacity:example?2:10,spawnMode:"zone",
        scatter:example?"grid":"random",isDefault:fallback,exampleDuel:example}})
    const created=this.objects.find((o:any)=>o.userData.uuid===uuid)
    if(created) g.broadcastObjectUpdate(created)
    g.constructionMenu.refreshLogicList()
    this.render()
  }
  private addPortal() {
    const rules=roomRules(this.game.saveMap())
    const zones=this.objects.filter((o:any)=>o.userData.logicProperties?.spawnMode==="portal")
    const n=zones.length
    if(n>=128) return
    const uuid=crypto.randomUUID()
    // Keep the entrances clear of the default lobby spawn at the origin.
    const x=[0,-6,6,-12,12][n%5],z=8+6*Math.floor(n/5)
    this.game._loadSingleMapObject({type:"spawn_point",uuid,color:0x32c5dd,
      originalScale:{x:4.8,y:.06,z:4.8,shapeType:"square"},pos:{x,y:.05,z},rot:{x:0,y:0,z:0},
      logicProperties:{name:"Partida "+(n+1),spawnMode:"portal",showSpawn:true,lockFull:true,portalPlayers:rules.minimum,
        portalDelay:rules.delay,portalHeight:3,labelHeight:3}})
    this.expanded=uuid
    this.game.constructionMenu.refreshLogicList()
    this.change({lobbyMode:true,matchmaking:"portals",returnToLobby:this.config.returnToLobby??true})
    this.panel.contentServerSettings.querySelector("details[open]")?.scrollIntoView({block:"nearest"})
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
    const g=this.game,root=this.panel.contentServerSettings as HTMLElement
    if(!root || !g.roomMaps) return
    const spaces=g.roomMaps,editing=spaces.stage==="lobby"
    const s=this.config
    const data=g.saveMap(), rules=roomRules(data)
    const locked=!!g.roomDay?.linked
    const scroll=Number(root.dataset.stage===spaces.stage)*root.scrollTop
    root.dataset.stage=spaces.stage
    const body=el("div","room-settings")
    const header=el("div","rs-header")
    const title=el("div")
    title.append(el("small","","AJUSTES DEL SERVIDOR"),el("h3","",editing?"Editando el lobby":"Entrada a la partida"))
    header.append(title)
    if(!editing) header.append(button("Mundo abierto",()=>this.example(false)),button("2 vs 2",()=>this.example(true)))
    body.append(header)
    const stages=el("div","rs-stages")
    const stage=(isLobby:boolean,label:string,desc:string)=>{
      const b=button("",()=>spaces.edit(isLobby?"lobby":"game"),editing===isLobby?"current":"")
      b.append(el("small","",isLobby?"01   /   ESPERA":"02   /   JUEGO"),el("strong","",label),el("span","",desc))
      b.disabled=isLobby===editing
      stages.append(b)
    }
    const amounts=(scene:any)=>{
      const n=scene.objects.length,m=scene.gameConfig?.sequences?.length??0
      return n+(n===1?" objeto":" objetos")+" · "+m+(m===1?" bloque":" bloques")
    }
    stage(true,spaces.hasLobby?(editing?"Lobby":"Editar lobby"):"+ Crear lobby",spaces.hasLobby?
      amounts(data.lobby):"Lienzo en blanco con su propia lógica")
    stages.append(el("span","rs-arrow","→"))
    stage(false,editing?"Volver al mapa principal":"Mapa principal",amounts(data))
    body.append(stages)
    if(locked) body.append(el("p","rs-alert","Detén la simulación para editar los espacios y las reglas."))
    if(editing) body.append(el("p","rs-note","Construye con la librería y edita las Secuencias Lógicas de espera. Al guardar se incluyen ambos espacios. Los roles se comparten con el mapa principal."))
    const layout=el("div","rs-layout")
    const left=el("section"),right=el("section")
    layout.append(left,right)
    body.append(layout)
    const field=(name:string,key:string,value:any,options?:Record<string,string>,min=0,max=1024)=>{
      const row=el("label")
      const input=options?document.createElement("select"):document.createElement("input")
      if(input instanceof HTMLSelectElement){
        for(const [id,text] of Object.entries(options!)) input.add(new Option(text,id))
        input.value=value
      } else if(typeof value==="boolean") {
        input.type="checkbox"
        input.checked=value
      } else {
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
      row.append(el("span","",name),input)
      left.append(row)
    }
    const shared=rules.mode!=="single"
    const lobbyFields=()=>{
      left.append(el("h4","","Organización del lobby"))
      field("Cómo iniciar partidas","matchmaking",rules.mode,{single:"Sala convencional",groups:"Grupos automáticos",portals:"Zonas de teletransporte"})
      if(shared) {
        const min=rules.mode==="portals" && rules.portals?.length?Math.max(...rules.portals.map(p=>p.players)):rules.minimum
        field("Aforo del lobby","lobbyLimit",rules.lobbyLimit,undefined,min)
        left.append(el("p","rs-note",rules.mode==="groups"?
          "Se crea una partida independiente por cada "+rules.minimum+" jugadores, en orden de entrada.":
          "Entra en una zona para formar un grupo. Sal de ella para abandonar la cola. Cada grupo viaja a su propia copia del mapa principal."))
        if(rules.mode==="portals" && !rules.portals?.length) left.append(el("p","rs-alert","Faltan zonas activas. En el lobby, usa + Zona para crear una o elige Grupos automáticos."))
      } else left.append(el("p","rs-note","Una partida para toda la sala. Empieza con "+rules.minimum+" jugadores y admite "+(rules.limit||"plazas sin límite")+"."))
      field("Volver al lobby al terminar","returnToLobby",s.returnToLobby===true)
      if(s.returnToLobby){
        field("Regreso en segundos","returnDelay",rules.returnDelay,undefined,0,600)
        left.append(el("p","rs-note","Al finalizar las secuencias del juego se reinicia la ronda."+(shared?" Se reserva plaza en el lobby para quienes están jugando.":"")))
      }
    }
    if(editing){
      field("Modo Sala (Esperar que se llene)","lobbyMode",rules.wait)
      if(rules.wait) lobbyFields()
      else left.append(el("p","rs-alert","El modo sala está desactivado. Play comenzará en el mapa principal."))
    }
    if(!editing){
      left.append(el("h4","","Acceso y comienzo"))
      field("Nombre de la partida","matchName",rules.name)
      field("Modo Sala (Esperar que se llene)","lobbyMode",rules.wait)
      const mode=s.maxPlayersMode??(s.maxPlayers==="auto_spawns"?"spawnpoints":s.maxPlayers>0?"manual":"unlimited")
      field("Límite de jugadores","maxPlayersMode",mode,{unlimited:"Sin límite",manual:"Manual",spawnpoints:"Según apariciones"})
      if(mode==="manual") field("Máximo de jugadores","maxPlayersManualValue",rules.limit,undefined,1)
      if(mode==="spawnpoints" && !rules.limit) left.append(el("p","rs-alert","Crea al menos una aparición. Mientras tanto la sala queda sin límite."))
      if(rules.wait){
        if(rules.limit) field("Esperar al aforo completo","waitFull",!!s.waitFull)
        if(!s.waitFull || !rules.limit) field("Mínimo para empezar","minPlayers",rules.minimum,undefined,1,rules.limit||1024)
        field("Cuenta atrás (s)","countdown",rules.delay,undefined,0,600)
        lobbyFields()
        if(!spaces.hasLobby) left.append(el("p","rs-note","La espera usa el escenario principal sin ejecutar sus secuencias. Crea un lobby para personalizarla."))
      }
      if(!shared) field("Permitir entradas tardías","allowLateJoin",rules.late)
      field("Gravedad (m/s²)","globalGravity",s.globalGravity??50,undefined,0,200)
      left.append(el("h4","","Aparición y equipos"))
      field("Reparto","distribution",rules.distribution,{balanced:"Equilibrar equipos",ordered:"Por orden",random:"Al azar"})
      field("Si faltan plazas","defaultSpawn",rules.fallback,{auto:"Automático",origen:"Centro del mapa",personalizado:"Punto de reserva"})
      if(rules.fallback==="personalizado") left.append(button("+ Reserva en mi posición",()=>this.addSpawn("Reserva","","",0,false,true)))
      if(this.objects.some((o:any)=>o.userData.logicProperties?.exampleDuel)){
        if(!s.skipDuelBases) field("Usar solo las bases de 2 vs 2","duelOnly",!!s.duelOnly)
        if(!s.duelOnly) field("Excluir las bases de 2 vs 2","skipDuelBases",!!s.skipDuelBases)
      }
    }
    const slots=editing?left:right
    const head=el("div","rs-header")
    head.append(el("h4","",editing?"Lobby":"Puntos y zonas"))
    if(editing){
      head.append(button("+ Spawn",()=>this.addSpawn("Entrada "+(rules.lobby.length+1))),button("+ Zona",()=>this.addPortal(),"rs-add-portal"))
    } else head.append(button("+ Zona",()=>this.addSpawn("Zona "+(this.objects.length+1))))
    slots.append(head)
    if(editing) slots.append(el("p","rs-note","Spawn define dónde aparecen los jugadores. Zona crea un teletransporte y activa el inicio por zonas."))
    if(!editing && !this.objects.length) slots.append(el("p","rs-note","Añade una zona para reunir a quienes entren o coloca un Punto de Spawn desde Lógica Interactiva."))
    for(const obj of this.objects){
      const d=obj.userData,p=d.logicProperties??={}
      const item=el("details")
      const excluded=!editing && (p.matchOnly || s.duelOnly && !p.exampleDuel || s.skipDuelBases && p.exampleDuel)
      const portal=rules.portals?.find(z=>z.id===d.uuid)
      const summary=el("summary","",p.spawnMode==="portal"?
        "↗ "+p.name+" · "+(portal?portal.players+" jugadores · "+portal.delay+" s":"Inactiva"):[(p.name||d.customName||"Spawn"),p.spawnMode==="zone"?"Zona de aparición":"Punto",
        excluded?"Excluido":p.enabled===false?"Inactivo":p.isDefault?"Reserva":(p.capacity??1)+" plazas",p.team?"Equipo "+p.team:"Sin equipo"].join(" · "))
      item.append(summary)
      if(!editing){
        const names=(s.matchProfiles??[]).filter(m=>m.slots.some(slot=>slot.spawnId===d.uuid)).map(m=>m.name)
        if(names.length) summary.append(el("p","rs-note","Usado por "+names.join(" · ")))
      }
      if(portal) item.className="rs-portal"
      item.open=this.expanded===d.uuid
      const populate=()=>{
        if(!item.open||item.childElementCount>1) return
        this.expanded=d.uuid
        if(portal){
          const demo=el("div","rs-demo")
          demo.append(el("small","",rules.profiles?.find(m=>m.id===portal.profileId)?.name??"MAPA PRINCIPAL"),el("strong","",portal.name),el("span","","0 / "+portal.players+" · Esperando jugadores"))
          item.append(demo)
        }
        const save=()=>{
          g.broadcastObjectUpdate(obj)
          if(p.spawnMode==="portal")this.panel.syncConfig()
          this.render()
        }
        spawnSettings(g,item,p,save)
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
    heading.append(el("h4","","Reparto al iniciar"))
    const choices=editing && rules.mode==="portals"?rules.portals??[]:[]
    const selected=choices.find(z=>z.id===this.expanded)??choices[0]
    const active=selected?matchRules(rules,selected):rules
    if(choices.length){
      right.className="rs-sticky"
      const combos=el("div","rs-combos")
      for(const zone of choices){
        const cfg=matchRules(rules,zone)
        const choice=button("",()=>{
          this.expanded=zone.id
          this.render()
          root.querySelector("details[open]")?.scrollIntoView({block:"nearest"})
        })
        choice.setAttribute("aria-pressed",String(zone===selected))
        const teams=new Map<string,number>()
        for(const b of cfg.game)if(b.team)teams.set(b.team,(teams.get(b.team)??0)+b.capacity)
        const format=teams.size>1 && zone.profileId?[...teams.values()].join(" vs "):""
        const hint=[cfg.name!==zone.name?cfg.name:"",format!==zone.name?format:"",zone.players+" plazas",zone.delay+" s"]
        choice.append(el("strong","",zone.name),el("span","",hint.filter(Boolean).join(" · ")))
        combos.append(choice)
      }
      preview.append(combos)
    }
    const sample=document.createElement("input")
    sample.type="number";sample.min="1";sample.max=String(rules.limit||1024)
    sample.setAttribute("aria-label","Simular jugadores")
    sample.value=String(Math.min(rules.limit||1024,this.sample??(rules.limit||Math.max(4,rules.minimum))))
    sample.onchange=()=>{this.sample=Math.min(1024,Math.max(1,Math.floor(+sample.value)));this.render()}
    if(selected) {
      sample.value=String(selected.players)
      heading.append(el("small","",selected.name))
    } else heading.append(el("span","","Jugadores"),sample)
    preview.prepend(heading)
    const count=+sample.value
    if(editing && shared) {
      const example=el("div","rs-summary")
      const size=active.minimum, total=rules.lobbyLimit!
      for(const [n,title] of [[total,"Aforo"],[size,"Por grupo"],[Math.floor(total/size),"Partidas completas"]]){
        const stat=el("div")
        stat.append(el("strong","",String(n)),el("span","",String(title)))
        example.append(stat)
      }
      preview.append(example,el("p","rs-note","Máximo de partidas si todo el lobby juega esta configuración."))
    }
    const info=rules.wait?"Inicio con "+active.minimum+" · "+active.delay+" s de cuenta atrás":"Inicio inmediato"
    preview.append(el("p","rs-note",info+" · "+(active.limit?active.limit+" plazas":"Sin límite")))
    const assigned:Seat[]=[]
    let sampleSeed=17
    const draw=()=> (sampleSeed=sampleSeed*16807%2147483647)/2147483647
    const table=el("table")
    const tr=el("tr")
    for(const t of ["Plaza","Equipo","Rol","Destino"]) tr.append(el("th","",t))
    table.append(tr)
    for(let i=0;i<Math.min(count,40);i++){
      const seat=reserveSeat(active,"game",assigned,draw)
      assigned.push(seat)
      const row=el("tr")
      for(const value of [String(i+1),seat.team||"—",g.playerConfigManager.getProfile(seat.role)?.name??"Predeterminado",
        active.game.find(p=>p.id===seat.spawn)?.name??"Automático"]) row.append(el("td","",value))
      table.append(row)
    }
    preview.append(table)
    if(count>40 || active.distribution==="random") preview.append(el("p","rs-note","Muestra de hasta 40 plazas. El sorteo real se realiza al entrar."))
    if(choices.length>1){
      const mix=el("div","rs-mix")
      mix.append(el("h4","","Combinar partidas"))
      const rows=el("div","rs-mix-rows")
      const note=el("p","rs-note")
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
        note.className=players>capacity?"rs-alert":"rs-note"
        note.textContent=matches+(matches===1?" partida":" partidas")+" · "+players+" / "+capacity+" jugadores · "+
          (players>capacity?"Exceso de "+(players-capacity)+" plazas":(capacity-players)+" plazas libres")
      }
      let available=capacity
      for(const zone of choices){
        const row=el("label","","")
        row.append(el("span","",zone.name+" · "+zone.players+" por partida"))
        const field=el("input")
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
    right.prepend(preview)
    if(locked) body.querySelectorAll("input,button,select").forEach((n:any)=>n.disabled=true)
    root.replaceChildren(body)
    root.scrollTop=scroll
  }
}
