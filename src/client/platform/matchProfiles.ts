import type { DayBlock } from "../../../server/shared/daySync"
import type { Spawn, MatchRules } from "../../../server/shared/playRoom"

export const DEFAULT_GROUP="default"
export interface SpawnGroup { id:string;name:string }
export function spawnGroups(settings:any):SpawnGroup[]{
  const groups:SpawnGroup[]=settings?.spawnGroups??[]
  return groups.some(group=>group.id===DEFAULT_GROUP)?groups:[{id:DEFAULT_GROUP,name:"Grupo principal"},...groups]
}
export function groupId(value?:{spawnGroupId?:string}){
  return value?.spawnGroupId || DEFAULT_GROUP
}
export function profileLabel(settings:any,m:MatchProfile){
  const groups=spawnGroups(settings)
  const name=groups.find(g=>g.id===groupId(m))?.name
  return groups.length>1?(name||"Grupo ausente")+" · "+m.name:m.name
}

const bounded=(v:unknown,min:number,max:number,fallback:number)=>
  Math.max(min,Math.min(max,Number.isFinite(Number(v))?Math.floor(Number(v)):fallback))

// Legacy maps may carry the loader label instead of a user-supplied name.
export function spawnName(data:any,index:number){
  const name=data.logicProperties?.name || data.customName
  return name && !["Collab Obj","Punto de Spawn","spawn_point"].includes(name)?
    String(name).slice(0,100):"Spawn "+index
}

export function spawns(objects:any[], assignments:any={}):Spawn[] {
  let index=0
  return objects.flatMap((o,i)=>{
    const p=o.logicProperties??{}
    if(o.type!=="spawn_point" || p.spawnMode==="portal") return []
    index++
    if(p.enabled===false)return []
    const scale=o.originalScale??{}
    const team=String(p.team??"").trim()
    const role=p.roleId || (Object.hasOwn(assignments.teamProfiles??{},team)?assignments.teamProfiles[team]:"") || ""
    return [{
      spawnGroupId:groupId(p),id:o.uuid||"spawn-"+i,name:spawnName(o,index),
      position:{x:o.pos.x,y:o.pos.y+Math.abs(scale.y??.05)/2+Number(p.spawnHeight??1.2),z:o.pos.z},
      yaw:o.rot?.y??0,width:Math.abs(scale.x||2),depth:Math.abs(scale.z||2),shape:scale.shapeType==="square"?"square":"circle",
      zone:p.spawnMode==="zone",random:p.scatter!=="grid",order:bounded(p.order,0,99999,1),
      capacity:bounded(p.capacity,1,1024,1),team,role,fallback:!!p.isDefault
    }]
  })
}

export interface Assignment {
  spawnId:string
  team:string
  role:string
  capacity:number
}
export interface MatchProfile {
  spawnGroupId?:string
  id:string
  name:string
  distribution:MatchRules["distribution"]
  onePerPoint?:boolean
  slots:Assignment[]
  sequences:DayBlock[]
  environmentCycle?:{enabled:boolean;startHour:number}
  activeExperienceModeId?:string
}

// Automatic groups follow membership, positions, team and role live.
// Custom rosters pin their exact seats and require repair if a base disappears.
export function profileSlots(profile:MatchProfile,bases:Iterable<Spawn>):Assignment[]{
  if(!profile.onePerPoint)return profile.slots
  return Array.from(bases).filter(b=>groupId(b)===groupId(profile) && !b.fallback)
    .sort((a,b)=>a.order-b.order)
    .map(b=>({spawnId:b.id,capacity:1,role:b.role,team:b.team}))
}

export function validProfile(profile:MatchRules){
  return profile.players>0 && profile.players<=1024 &&
    profile.game.reduce((sum,b)=>sum+b.capacity,0)===profile.players &&
    new Set(profile.game.map(b=>b.id)).size===profile.game.length
}

// Spawn coordinates live only on the map. Moving a base affects all the
// configurations using it, without copying meshes or changing another roster.
export function compileProfile(profile:MatchProfile,bases:Map<string,Spawn>):MatchRules {
  const game:Spawn[]=[]
  const slots=profileSlots(profile,bases.values())
  for(const slot of slots){
    const base=bases.get(slot.spawnId)
    if(base && groupId(base)===groupId(profile) && slot.capacity>0) game.push({...base,order:game.length,team:slot.team,
      role:slot.role,capacity:slot.capacity,fallback:false})
  }
  return {id:profile.id,name:profile.name,game,distribution:profile.distribution,
    players:slots.reduce((n,s)=>n+s.capacity,0)}
}

export type MatchPreset="points"|"duel"|"pairs"|"squads"|"solo"|"copy"
export function createMatchProfile(preset:MatchPreset, main:any, bases:Spawn[],manager:any):MatchProfile {
  const id=crypto.randomUUID()
  const spawnGroupId=groupId(bases[0])
  const config=main.gameConfig
  const environmentCycle=structuredClone(config.environmentCycle)
  if(preset==="points"){
    return {id,spawnGroupId,name:"Uno por punto",onePerPoint:true,slots:[],distribution:"ordered",
      sequences:structuredClone(config.sequences??[]),activeExperienceModeId:config.activeExperienceModeId,environmentCycle}
  }
  if(preset==="copy"){
    return {id,spawnGroupId,name:"Copia del mapa principal",environmentCycle,distribution:config.serverSettings?.distribution??"balanced",
      sequences:structuredClone(config.sequences??[]),
      slots:bases.map(b=>({spawnId:b.id,role:b.role,team:b.team,capacity:b.capacity}))}
  }
  const teams=preset!=="solo"
  const role=(name:string)=>manager.profiles.find((p:any)=>p.name===name)??manager.addProfile(name)
  const size={duel:1,pairs:2,squads:4,solo:6}[preset]
  const slots:Assignment[]=[]
  const sorted=bases.slice().sort((a,b)=>a.order-b.order)
  const teamsOnMap=[...new Set(sorted.map(b=>b.team).filter(Boolean))]
  const byTeam=teams && teamsOnMap.length===2 && sorted.every(b=>b.team)
  // Distribute the requested seats evenly, respecting two authored teams or
  // alternating ordered bases. Extra bases remain available for larger modes.
  for(let side=0;side<(teams?2:1);side++){
    const group=sorted.filter((b,i)=>!teams || (byTeam?b.team===teamsOnMap[side]:i%2===side))
    const team=teams?(byTeam?teamsOnMap[side]!:["Azul","Ámbar"][side]!):""
    for(const [i,b] of group.slice(0,size).entries()){
      const capacity=Math.floor(size/group.length)+(i<size%group.length?1:0)
      slots.push({spawnId:b.id,role:teams && b.role?b.role:role(team||"Individual").id,team,capacity})
    }
  }
  const name={duel:"1 vs 1",pairs:"2 vs 2",squads:"4 vs 4",solo:"Todos contra todos"}[preset]
  const elimination=config.experienceModes?.find((mode:any)=>mode.id==="mode_elimination")
  return {id,spawnGroupId,name,slots,distribution:"balanced",environmentCycle,activeExperienceModeId:elimination?.id,sequences:[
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
  const bases=spawns(map.objects,map.playerConfig?.assignments)
  const used=new Map(profileSlots(profile,bases).map(s=>[s.spawnId,s]))
  const objects=map.objects.flatMap((o:any)=>{
    if(o.type!=="spawn_point")return [o]
    const slot=used.get(o.uuid)
    if(!slot || groupId(o.logicProperties)!==groupId(profile) || o.logicProperties?.enabled===false)return []
    return [{...o,logicProperties:{...o.logicProperties,team:slot.team,roleId:slot.role,capacity:slot.capacity,isDefault:false}}]
  })
  return {...map,objects,
    gameConfig:{...config,sequences:profile.sequences,environmentCycle:profile.environmentCycle,
      activeExperienceModeId:profile.activeExperienceModeId||config.activeExperienceModeId}}
}
