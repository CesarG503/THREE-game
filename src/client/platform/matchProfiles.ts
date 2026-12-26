import type { DayBlock } from "../../../server/shared/daySync"
import type { Spawn, MatchRules } from "../../../server/shared/playRoom"

export interface Assignment {
  spawnId:string
  team:string
  role:string
  capacity:number
}
export interface MatchProfile {
  id:string
  name:string
  distribution:MatchRules["distribution"]
  slots:Assignment[]
  sequences:DayBlock[]
  environmentCycle?:{enabled:boolean;startHour:number}
  activeExperienceModeId?:string
}

// Spawn coordinates live only on the map. Moving a base affects all the
// configurations using it, without copying meshes or changing another roster.
export function compileProfile(profile:MatchProfile,bases:Map<string,Spawn>):MatchRules {
  const game:Spawn[]=[]
  for(const slot of profile.slots){
    const base=bases.get(slot.spawnId)
    if(base && slot.capacity>0) game.push({...base,order:game.length,team:slot.team,
      role:slot.role,capacity:slot.capacity,fallback:false})
  }
  return {id:profile.id,name:profile.name,game,distribution:profile.distribution,
    players:profile.slots.reduce((n,s)=>n+s.capacity,0)}
}

export type MatchPreset="duel"|"pairs"|"solo"|"copy"
export function createMatchProfile(preset:MatchPreset, main:any, bases:Spawn[],manager:any):MatchProfile {
  const id=crypto.randomUUID()
  const config=main.gameConfig
  const environmentCycle=structuredClone(config.environmentCycle)
  if(preset==="copy"){
    return {id,name:"Copia del mapa principal",environmentCycle,distribution:config.serverSettings?.distribution??"balanced",
      sequences:structuredClone(config.sequences??[]),
      slots:bases.map(b=>({spawnId:b.id,role:b.role,team:b.team,capacity:b.capacity}))}
  }
  const teams=preset!=="solo"
  const role=(name:string)=>manager.profiles.find((p:any)=>p.name===name)??manager.addProfile(name)
  const slots=bases.slice(0,2).map((base,i)=>{
    const team=teams?["Azul","Ámbar"][i]!:""
    return {spawnId:base.id,role:role(team||"Individual").id,team,capacity:preset==="duel"?1:preset==="pairs"?2:3}
  })
  const name={duel:"1 vs 1",pairs:"2 vs 2",solo:"Todos contra todos"}[preset]
  const elimination=config.experienceModes?.find((mode:any)=>mode.id==="mode_elimination")
  return {id,name,slots,distribution:"balanced",environmentCycle,activeExperienceModeId:elimination?.id,sequences:[
    {type:"emit_signal",id:"play",signalName:"inicio_"+preset,next:"victory",x:0,y:0},
    {type:"condition",id:"victory",condition:"players",metric:teams?"aliveTeams":"alive",compare:"<=",count:1,
      minContenders:2,conditionMode:"wait",next:"end",alternate:null,x:285,y:0},
    {type:"end_game",id:"end",x:570,y:0}
  ]}
}

// Apply only the selected graph and active death mode. The other graphs stay
// in the downloaded map and never enter the current scene's signal catalogue.
export function gameForProfile(map:any,profileId?:string){
  const config=map.gameConfig
  const profile:MatchProfile|undefined=config?.serverSettings?.matchProfiles?.find((p:MatchProfile)=>p.id===profileId)
  if(!profile) return map
  const used=new Map(profile.slots.map(s=>[s.spawnId,s]))
  const objects=map.objects.flatMap((o:any)=>{
    if(o.type!=="spawn_point")return [o]
    const slot=used.get(o.uuid)
    return slot?[{...o,logicProperties:{...o.logicProperties,team:slot.team,roleId:slot.role,capacity:slot.capacity,isDefault:false}}]:[]
  })
  return {...map,objects,
    gameConfig:{...config,sequences:profile.sequences,environmentCycle:profile.environmentCycle,
      activeExperienceModeId:profile.activeExperienceModeId||config.activeExperienceModeId}}
}
