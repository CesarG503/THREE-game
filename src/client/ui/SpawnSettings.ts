import "./ServerSettings.css"

export function spawnSettings(game:any,container:HTMLElement,p:any,save:()=>void) {
  const panel=document.createElement("div")
  panel.className="spawn-settings"
  const field=(title:string,key:string,value:any,choices?:[string,string][],min=0,max=1024)=>{
    const row=document.createElement("label")
    const el=choices?document.createElement("select"):document.createElement("input")
    if(el instanceof HTMLSelectElement) {
      for(const [id,name] of choices!) el.add(new Option(name,id))
      el.value=value
    } else if(typeof value==="boolean") {
      el.type="checkbox"
      el.checked=value
    } else {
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
      save()
      if(["spawnMode","customPlayers","customDelay","profileId"].includes(key) && panel.parentElement) {panel.remove();spawnSettings(game,container,p,save)}
      else if(el.type==="number") el.value=String(p[key])
    }
    row.append(title,el)
    panel.append(row)
  }
  field("Nombre","name",p.name??"")
  field("Habilitado","enabled",p.enabled!==false)
  const modes:[string,string][]=[["point","Punto fijo"],["zone","Zona de aparición"]]
  if(game.roomMaps?.stage==="lobby" || p.spawnMode==="portal") modes.push(["portal","Teletransporte"])
  field("Tipo de aparición","spawnMode",p.spawnMode??"point",modes)
  if(p.spawnMode==="portal"){
    const s=game.constructionMenu?.logicSystem?.gameConfig?.serverSettings??{}
    const choices:[string,string][]=[["","Mapa principal"]]
    for(const m of s.matchProfiles??[]) choices.push([m.id,m.name])
    if(p.profileId && !choices.some(([id])=>id===p.profileId)) choices.push([p.profileId,"Configuración ausente"])
    field("Configuración de partida","profileId",p.profileId??"",choices)
    field("Bloquear al llenarse","lockFull",p.lockFull!==false)
    field("Visible en Play","showSpawn",p.showSpawn!==false)
    if(!p.profileId) field("Cantidad personalizada","customPlayers",!!p.customPlayers)
    if(!p.profileId && p.customPlayers) field("Jugadores por partida","portalPlayers",Number(p.portalPlayers??s.minPlayers??2),undefined,1,
      s.maxPlayersMode==="manual" ? s.maxPlayersManualValue??10 : 1024)
    field("Tiempo personalizado","customDelay",!!p.customDelay)
    if(p.customDelay) field("Cuenta atrás de la zona (s)","portalDelay",Number(p.portalDelay??s.countdown??5),undefined,0,600)
    field("Altura del detector","portalHeight",Number(p.portalHeight??3),undefined,1,30)
    field("Altura del cartel","labelHeight",Number(p.labelHeight??3),undefined,1,30)
    const note=document.createElement("small")
    note.textContent="Mueve, gira o escala el área en el lienzo. El muro permite salir. Si desactivas el bloqueo, el siguiente grupo espera en cola. Ocultar la zona conserva su funcionamiento."
    panel.append(note)
    container.append(panel)
    return
  }
  if(p.spawnMode==="zone") field("Dentro de la zona","scatter",p.scatter??"random",[["random","Al azar"],["grid","Plazas ordenadas"]])
  const roles:[string,string][]=[["","Según equipo o mapa"]]
  for(const r of game.playerConfigManager.profiles) roles.push([r.id,r.name])
  if(p.roleId && !roles.some(([id])=>id===p.roleId)) roles.push([p.roleId,"Rol ausente"])
  field("Rol al aparecer","roleId",p.roleId??"",roles)
  field("Equipo","team",String(p.team??""))
  field(game.roomMaps?.stage==="lobby"?"Plazas del spawn":"Capacidad","capacity",Number(p.capacity??1),undefined,1)
  field("Orden","order",Number(p.order??1),undefined,0,99999)
  field("Altura sobre la base","spawnHeight",Number(p.spawnHeight??1.2),undefined,0,100)
  field("Visible en Play","showSpawn",!!p.showSpawn)
  field("Usar como reserva","isDefault",!!p.isDefault)
  if(game.roomMaps?.stage==="game" && game.constructionMenu?.logicSystem?.gameConfig?.serverSettings?.matchProfiles?.length)
    field("Solo para configuraciones de zona","matchOnly",!!p.matchOnly)
  const hint=document.createElement("small")
  hint.textContent="La capacidad reparte apariciones y no determina el inicio. Gira el objeto para orientar la cámara y ajusta su tamaño para delimitar la zona. El jugador reaparece aquí salvo que tenga un checkpoint."
  panel.append(hint)
  container.append(panel)
}
