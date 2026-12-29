import type { VehiclePlace } from "../../../server/shared/playRoom"
import { vehicleInstanceId } from "../../../server/shared/playRoom"

// The H hierarchy owns the link. No second list of UUIDs to maintain after
// grouping, ungrouping, copying or moving a folder in the explorer.
export function vehicleBindings(map:any){
  const nodes=new Map<string,any>((map.hierarchy??[]).map(n=>[n.id,n]))
  const folders=new Map<string,{spawns:any[];bikes:any[]}>()
  for(const o of map.objects??[]){
    if(!o.uuid || (o.type!=="motorbike" && o.type!=="spawn_point") || o.logicProperties?.spawnMode==="portal")continue
    const parent=nodes.has(o.uuid)?nodes.get(o.uuid).parentId:o.parentId
    if(!parent)continue
    let folder=folders.get(parent)
    if(!folder)folders.set(parent,folder={spawns:[],bikes:[]})
    if(o.type==="motorbike")folder.bikes.push(o)
    else folder.spawns.push(o)
  }
  const result=new Map<string,{spawn:any;bike:any}>()
  for(const {spawns,bikes} of folders.values()){
    // A general scenery folder containing many starts is not a vehicle link.
    if(spawns.length===1 && bikes.length===1)result.set(spawns[0].uuid,{spawn:spawns[0],bike:bikes[0]})
  }
  return result
}

export function vehicleData(spawn:any,bike:any,place:VehiclePlace){
  const props=spawn.logicProperties??{}
  const data=structuredClone(bike)
  data.uuid=vehicleInstanceId(bike.uuid,place.slot)
  data.parentId=null
  const zone=props.spawnMode==="zone"
  const centered=props.vehicleSeated && props.vehicleAtSpawn!==false
  if(centered){
    data.pos={x:place.position.x,z:place.position.z,
      y:spawn.pos.y+Math.abs(spawn.originalScale?.y??.05)/2+Math.abs(bike.originalScale.y)/2+.02}
    data.rot={...spawn.rot}
  }
  // A fixed point has one centre. Additional seats get a separate vehicle
  // next to the first. Zone seats already have distinct server coordinates.
  if(place.slot && !(centered && zone)){
    const dx=Math.ceil(place.slot/2)*(place.slot%2?1:-1)*(Math.abs(data.originalScale.x)+.8)
    data.pos.x+=Math.cos(data.rot.y)*dx
    data.pos.z-=Math.sin(data.rot.y)*dx
  }
  return data
}
