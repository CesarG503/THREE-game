import { teamColor } from "../../../server/shared/PaintGrid"
import { spawnRole } from "./matchProfiles"

// Keep the authored material colour in userData for saving and removing roles.
export function tintSpawn(manager:any,obj:any){
  const data=obj?.userData
  if(data?.mapObjectType!=="spawn_point" || !obj.material?.color)return
  const role=spawnRole(data.logicProperties,manager?.assignments)
  const profile=role && manager?.getProfile(role)
  const color=profile && data.logicProperties?.spawnMode!=="portal"?teamColor(profile):data.color
  if(color==null)return
  obj.material.color.set(color)
  obj.material.emissive?.copy(obj.material.color)
}

export function refreshSpawnColors(manager:any){
  for(const obj of manager.game?.sceneManager?.scene?.children??[])tintSpawn(manager,obj)
}
