import { MOTORBIKE_SIZE, normalizeMotorbikeSettings } from "../vehicles/MotorbikeSettings"
import { vehicleBindings } from "../platform/spawnVehicles"
import { spawnName } from "../platform/matchProfiles"
import { EditorHierarchyModel } from "./hierarchy/EditorHierarchyModel"

// Use the hierarchy, not the visible meshes' transient Three.js parents.
export function garageObjects(game:any){
  const objects=game.sceneManager.scene.children.flatMap(o=>{
    const d=o.userData
    if(!d.uuid || !["spawn_point","motorbike"].includes(d.mapObjectType))return []
    return [{uuid:d.uuid,type:d.mapObjectType,customName:d.customName,logicProperties:d.logicProperties,
      parentId:game.editorHierarchy.getNode(d.uuid)?.parentId??null,pos:o.position}]
  })
  return {objects,links:vehicleBindings({objects})}
}

// Send one folder change, without replacing the scene of another editor.
export function publishGarage(game:any,id:string,ids:string[]){
  if(game.roomMaps?.stage!=="game")return
  const tree=game.editorHierarchy
  const members=ids.map(uuid=>tree.getNode(uuid)).filter(Boolean)
  const types=new Set(members.map(n=>game.resolveObject3D(n.id)?.userData.mapObjectType))
  if(!types.has("spawn_point") || !types.has("motorbike"))return
  const group=tree.getNode(id)?.toJSON()
  for(const node of members){
    const obj=game.resolveObject3D(node.id)
    if(obj)Object.assign(obj.userData,{parentId:node.parentId,order:node.order})
  }
  game.networkManager.sendEditorUpdate(id,{garage:{group,members:members.map(({id,parentId,order})=>({id,parentId,order}))}})
}

export function receiveGarage(game:any,id:string,patch:any,inactive?:any){
  if(!id || !Array.isArray(patch?.members))return
  const tree:EditorHierarchyModel=inactive?new EditorHierarchyModel():game.editorHierarchy
  if(inactive)tree.deserialize(inactive.hierarchy,inactive.objects.map(o=>o.uuid))
  const folder=patch.group
  if(!patch.members.every(m=>m && typeof m.id==="string" && (m.parentId==null || typeof m.parentId==="string")))return
  if(folder){
    if(!folder.isGroup || folder.id!==id || tree.getNode(id)?.isGroup===false || folder.parentId===id ||
      typeof folder.name!=="string" || patch.members.some(m=>m.id===folder.parentId))return
    if(!tree.hasNode(id))tree.addNode(folder)
  }else if(tree.getNode(id)?.isGroup){
    tree.ungroup(id)
    if(!inactive)game.editorGroupManager.removeGroupProxy(id)
  }
  for(const member of patch.members){
    if(!member || !tree.hasNode(member.id) || member.id===id)continue
    tree.reparent(member.id,member.parentId??null,member.order)
    const data=inactive?inactive.objects.find(o=>o.uuid===member.id):game.resolveObject3D(member.id)?.userData
    if(data)data.parentId=tree.getNode(member.id)?.parentId
  }
  if(inactive)inactive.hierarchy=tree.serialize()
  else {
    if(folder)game.editorGroupManager.recenterGroupPivot(id,uuid=>game.resolveObject3D(uuid))
    game.editorExplorer?.renderTree()
  }
  game.roomMaps.refreshSpawnPanel()
}

function place(game:any,data:any){
  game._loadSingleMapObject(data)
  game.networkManager.sendEditorPlace(data)
}

function pair(game:any,spawnId:string,bikeId:string,name:string){
  const tree=game.editorHierarchy
  const parent=tree.getNode(spawnId)?.parentId??null
  const ids=[bikeId,spawnId]
  const folder=tree.groupObjects(ids,name,parent)
  game.editorGroupManager.recenterGroupPivot(folder.id,id=>game.resolveObject3D(id))
  publishGarage(game,folder.id,ids)
  game.editorExplorer?.renderTree()
  return folder.id
}

export function attachBike(game:any,spawn:any,existing?:string){
  const {objects,links}=garageObjects(game)
  const id=spawn.userData.uuid
  if(links.has(id) || game.roomDay?.linked)return
  const points=objects.filter(o=>o.type==="spawn_point")
  const name=spawnName(spawn.userData,points.findIndex(o=>o.uuid===id)+1)
  const uuid=existing||crypto.randomUUID()
  if(existing){
    if(!objects.some(o=>o.uuid===uuid && o.type==="motorbike") || [...links.values()].some(p=>p.bike.uuid===uuid))return
  }else{
    const yaw=spawn.rotation.y
    const pos=spawn.position
    const distance=Math.max(1.6,Math.abs(spawn.userData.originalScale?.x??2)/2+1)
    place(game,{uuid,type:"motorbike",customName:"Motocicleta",color:0xffffff,originalScale:{...MOTORBIKE_SIZE},
      pos:{x:pos.x+distance*Math.cos(yaw),y:pos.y+MOTORBIKE_SIZE.y/2,z:pos.z-distance*Math.sin(yaw)},
      rot:{x:0,y:yaw,z:0},logicProperties:normalizeMotorbikeSettings()})
  }
  pair(game,id,uuid,name)
}

export function detachBike(game:any,spawnId:string){
  const link=garageObjects(game).links.get(spawnId)
  if(!link || game.roomDay?.linked)return
  const tree=game.editorHierarchy
  const id=link.spawn.parentId
  const members=tree.getChildren(id)
  if(members.length===2){
    tree.ungroup(id)
    game.editorGroupManager.removeGroupProxy(id)
  }else{
    tree.reparent(link.bike.uuid,tree.getNode(id)?.parentId??null)
    game.editorGroupManager.recenterGroupPivot(id,uuid=>game.resolveObject3D(uuid))
  }
  publishGarage(game,id,[spawnId,link.bike.uuid])
  game.editorExplorer?.renderTree()
}

export function copySpawn(game:any,id:string){
  if(game.roomMaps.stage!=="game" || game.roomDay?.linked)return
  const map=game.saveMap()
  const points=map.objects.filter(o=>o.type==="spawn_point")
  const index=points.findIndex(o=>o.uuid===id)
  if(index<0)return
  const source=points[index],bike=vehicleBindings(map).get(id)?.bike
  const stem=spawnName(source,index+1).slice(0,62)+" · copia"
  const names=new Set(points.map((o,i)=>spawnName(o,i+1)))
  let name=stem
  for(let n=2;names.has(name);n++)name=stem+" "+n
  const step=Math.max(3,Math.abs(source.originalScale.x),Math.abs(source.originalScale.z))+1.5
  // Try neighbouring spaces before offering an elevated copy for placement.
  const offsets=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]
  const parts=bike?[source,bike]:[source]
  const blocks=map.objects.filter(o=>!o.invisible && o.originalScale && o.pos)
  const free=offsets.find(([x,z])=>parts.every(part=>!blocks.some(o=>
    Math.abs(o.pos.x-part.pos.x-x*step)<(Math.abs(o.originalScale.x)+Math.abs(part.originalScale.x))/2 &&
    Math.abs(o.pos.z-part.pos.z-z*step)<(Math.abs(o.originalScale.z)+Math.abs(part.originalScale.z))/2 &&
    Math.abs(o.pos.y-part.pos.y)<(Math.abs(o.originalScale.y)+Math.abs(part.originalScale.y))/2-.01)))
  const [dx,dz]=free??[1,0]
  const clone=(o:any)=>{
    const copy=structuredClone(o)
    copy.uuid=crypto.randomUUID()
    copy.parentId=bike?game.editorHierarchy.getNode(source.parentId)?.parentId??null:source.parentId
    copy.pos.x+=dx*step
    copy.pos.z+=dz*step
    if(!free)copy.pos.y+=3
    copy.authorId=game.networkManager.playerId||"local"
    return copy
  }
  const point=clone(source)
  point.customName=name
  point.logicProperties={...point.logicProperties,name}
  place(game,point)
  let target=point.uuid
  if(bike){
    const vehicle=clone(bike)
    place(game,vehicle)
    target=pair(game,point.uuid,vehicle.uuid,name)
  }
  game.constructionMenu.refreshLogicList()
  return {id:point.uuid,target,name}
}
