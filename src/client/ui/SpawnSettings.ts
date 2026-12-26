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
      p[key]=el.type==="checkbox"?(el as HTMLInputElement).checked:el.type==="number"?
        Math.min(max,Math.max(min,key==="spawnHeight"?+el.value:Math.floor(+el.value))):el.value.trim()
      save()
      if(key==="spawnMode") {panel.remove();spawnSettings(game,container,p,save)}
      else if(el.type==="number") el.value=String(p[key])
    }
    row.append(title,el)
    panel.append(row)
  }
  field("Nombre","name",p.name??"")
  field("Habilitado","enabled",p.enabled!==false)
  field("Tipo de aparición","spawnMode",p.spawnMode??"point",[["point","Punto fijo"],["zone","Zona de aparición"]])
  if(p.spawnMode==="zone") field("Dentro de la zona","scatter",p.scatter??"random",[["random","Al azar"],["grid","Plazas ordenadas"]])
  const roles:[string,string][]=[["","Según equipo o mapa"]]
  for(const r of game.playerConfigManager.profiles) roles.push([r.id,r.name])
  if(p.roleId && !roles.some(([id])=>id===p.roleId)) roles.push([p.roleId,"Rol ausente"])
  field("Rol al aparecer","roleId",p.roleId??"",roles)
  field("Equipo","team",String(p.team??""))
  field("Capacidad","capacity",Number(p.capacity??1),undefined,1)
  field("Orden","order",Number(p.order??1),undefined,0,99999)
  field("Altura sobre la base","spawnHeight",Number(p.spawnHeight??1.2),undefined,0,100)
  field("Visible en Play","showSpawn",!!p.showSpawn)
  field("Usar como reserva","isDefault",!!p.isDefault)
  const hint=document.createElement("small")
  hint.textContent="Gira el objeto para orientar la cámara y ajusta su tamaño para delimitar la zona. El jugador reaparece aquí salvo que tenga un checkpoint."
  panel.append(hint)
  container.append(panel)
}
