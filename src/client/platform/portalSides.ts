import { teamRoster, type PortalSide } from "../../../server/shared/portalTeams"
import { teamColor } from "../../../server/shared/PaintGrid"
import type { Spawn } from "../../../server/shared/playRoom"

const palette=["#41baff","#ffa647","#4adca1","#eb75bd","#ac8fff","#f8da51"]
const bound=(n:number,min:number,fallback:number)=>Number.isFinite(n)?Math.max(min,Math.min(100,Math.round(n))):fallback

export function portalSides(props:any,game:Spawn[],players:number,profiles:any[]=[]):PortalSide[]{
  const roles=new Map(profiles.map(r=>[r.id,r]))
  return teamRoster(game,players).map((group,i)=>{
    const role=roles.get(group.bases[0].role)
    const size=props.teamSizes?.find((s:any)=>s.id===group.id)
    return {id:group.id,capacity:group.capacity,name:(group.byRole?role?.name||group.name:group.name).slice(0,256),
      color:role?teamColor(role):palette[i%palette.length],weight:bound(size?.weight,1,50),depth:bound(size?.depth,10,100)}
  })
}
