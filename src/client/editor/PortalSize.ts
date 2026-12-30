import { BoxGeometry, CylinderGeometry, type Mesh } from "three"

export function portalGeometry(d:{x:number;y:number;z:number;shapeType?:string}){
  if(d.shapeType==="square")return new BoxGeometry(d.x,d.y,d.z)
  return new CylinderGeometry(.5,.5,d.y,48).scale(d.x,1,d.z)
}

export function portalSizeControls(game:any,parent:HTMLElement,obj:Mesh,commit:()=>void){
  const dims=obj.userData.originalScale
  const box=document.createElement("div")
  box.className="vp-card portal-extent"
  const title=document.createElement("strong")
  title.textContent="Zona completa · metros"
  box.append(title)
  const apply=()=>{
    obj.geometry.dispose()
    obj.geometry=portalGeometry(dims)
    game.regenerateObjectPhysics(obj)
    if(game.objectInspector?.selectedObject===obj){
      game.objectInspector.syncTransformInputs()
      game.objectInspector.updateGizmo()
    }
    commit()
  }
  const shape=document.createElement("select")
  shape.className="vp-select"
  shape.setAttribute("aria-label","Forma de la zona")
  shape.add(new Option("Rectángulo","square"))
  shape.add(new Option("Elipse","circle"))
  shape.value=dims.shapeType==="square"?"square":"circle"
  shape.onchange=()=>{dims.shapeType=shape.value;apply()}
  box.append(shape)
  for(const axis of ["x","z"] as const){
    const label=document.createElement("label")
    label.className="vp-field"
    const text=axis==="x"?"Ancho":"Fondo"
    const caption=document.createElement("span")
    caption.className="vp-field-label"
    caption.textContent=text
    const input=document.createElement("input")
    input.className="vp-input"
    input.type="number"
    input.min=".5"
    input.max="1000"
    input.step=".1"
    input.value=String(+Number(dims[axis]).toFixed(3))
    input.setAttribute("aria-label",text+" de la zona")
    input.onchange=()=>{
      if(Number.isFinite(input.valueAsNumber))dims[axis]=Math.min(1000,Math.max(.5,input.valueAsNumber))
      apply()
    }
    label.append(caption,input)
    box.append(label)
  }
  parent.append(box)
}
