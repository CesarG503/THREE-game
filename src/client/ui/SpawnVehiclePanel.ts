import { createVpButton, injectVpSystemStyles } from "@viper/ui-components"
import { attachBike, detachBike, garageObjects } from "../editor/spawnGarage"

export function spawnVehiclePanel(game:any,page:HTMLElement,obj:any,save:()=>void){
  injectVpSystemStyles()
  const id=obj.userData.uuid
  const props=obj.userData.logicProperties??={}
  const render=()=>{
    page.replaceChildren()
    const {objects,links}=garageObjects(game)
    const link=links.get(id)
    const locked=!!game.roomDay?.linked
    const header=document.createElement("div")
    header.className="vp-card sg-bike"
    const image=document.createElement("img")
    image.src="/assets/vehiculos/motorbike-icon.png"
    image.alt=""
    const heading=document.createElement("div")
    const title=document.createElement("strong")
    title.textContent=link?.bike.customName && link.bike.customName!=="motorbike"?link.bike.customName:"Motocicleta"
    const status=document.createElement("span")
    status.textContent=link?"Vinculada · "+(game.editorHierarchy.getNode(link.spawn.parentId)?.name||"Spawn"):"Sin vehículo vinculado"
    heading.append(title,status)
    header.append(image,heading)
    page.append(header)
    const action=(label:string,run:()=>void,variant:"primary"|"secondary"="secondary")=>{
      const button=createVpButton({
        label,
        variant,
        size:"sm",
        icon:variant==="primary"?"add":"close",
        disabled:locked,
        className:"sg-bike-action",
        onClick:()=>{run();render()},
      })
      page.append(button)
    }
    const note=(text:string)=>{
      const small=document.createElement("small")
      small.className="vp-field-hint"
      small.textContent=text
      page.append(small)
    }
    if(!link){
      action("+ Agregar motocicleta",()=>attachBike(game,obj),"primary")
      const bound=new Set([...links.values()].map(l=>l.bike.uuid))
      const bikes=objects.filter(o=>o.type==="motorbike" && !bound.has(o.uuid))
      if(bikes.length){
        const select=document.createElement("select")
        select.disabled=locked
        select.setAttribute("aria-label","Vincular vehículo del mapa")
        select.add(new Option("Elegir moto del mapa…",""))
        for(const bike of bikes){
          const pos=bike.pos
          select.add(new Option((bike.customName||"Motocicleta")+" · X "+pos.x.toFixed(1)+" · Z "+pos.z.toFixed(1),bike.uuid))
        }
        select.onchange=()=>{if(select.value){attachBike(game,obj,select.value);render()}}
        select.className="vp-select sg-bike-select"
        page.append(select)
      }
      note("También puedes agrupar un punto y una moto en la misma carpeta de H. Usa una carpeta por pareja.")
      return
    }
    const toggle=(text:string,key:string,value:boolean)=>{
      const label=document.createElement("label")
      label.className="vp-check-row"
      const input=document.createElement("input")
      input.className="vp-check"
      input.type="checkbox"
      input.checked=value
      input.disabled=locked
      input.onchange=()=>{
        props[key]=input.checked
        save()
        render()
      }
      const caption=document.createElement("span")
      caption.textContent=text
      label.append(input,caption)
      page.append(label)
    }
    toggle("Aparecer sentado en el vehículo","vehicleSeated",!!props.vehicleSeated)
    if(props.vehicleSeated){
      const zone=props.spawnMode==="zone"
      toggle(zone?"Usar la plaza asignada en el área":"Aparecer en el centro del spawn","vehicleAtSpawn",props.vehicleAtSpawn!==false)
      note(props.vehicleAtSpawn===false?"El jugador comienza conduciendo donde colocaste la moto.":zone?
        "Cada conductor aparece con su moto en la posición que le asigna el área.":"La moto toma el centro y la orientación del punto al iniciar.")
    }else note("El jugador llega a pie al punto o a su plaza del área. La moto queda donde la colocaste.")
    note("En Play solo se crea una moto por plaza ocupada. Las copias adicionales se colocan al lado si comparten posición.")
    action("Desvincular y conservar en el mapa",()=>detachBike(game,id))
  }
  render()
}
