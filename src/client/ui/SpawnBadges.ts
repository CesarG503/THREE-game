import { createVpBadge } from "@viper/ui-components"
import { teamColor } from "../../../server/shared/PaintGrid"
import { spawnGroups, spawnRole } from "../platform/matchProfiles"

const palette=["#8fbaff","#69e3c7","#ffba77","#c3a2ff","#fa99b5","#9bd87b"]
export const groupTint=(index:number)=>palette[index%palette.length]??"#adbccc"

function badge(label:string,color:string,cls:string){
  const tag=createVpBadge({text:label,size:"compact",accent:color,className:"rs-badge "+cls})
  tag.style.setProperty("--badge",color)
  return tag
}
export function groupBadge(settings:any,id:string){
  const groups=spawnGroups(settings)
  const i=groups.findIndex(g=>g.id===id)
  return badge(groups[i]?.name??"Grupo ausente",groupTint(i),"rs-group-tag")
}
export function roleBadge(manager:any,id:string){
  const role=id && manager.getProfile(id)
  return badge(role?role.name:id?"Rol ausente":"Predeterminado",role?teamColor(role):"#8298aa","rs-role-tag")
}
export function baseBadge(manager:any,p:any){
  return roleBadge(manager,spawnRole(p,manager.assignments))
}
