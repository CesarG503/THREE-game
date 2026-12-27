import { raceBlocks } from "../roads/RoadRaceFlow"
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

export function spawnRole(p:any, assignments?:any):string {
  const team=String(p?.team??"").trim()
  const roles=assignments?.teamProfiles??{}
  return p?.roleId || (Object.hasOwn(roles,team)?roles[team]:"") || ""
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
    const role=spawnRole(p,assignments)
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
// Prefer two authored roles. A zone lets the members of one team spread
// out. Preserve map order among equivalent candidates and never edit a base.
export function teamSlots(bases:Spawn[],size:number,manager:any):Assignment[]{
  const ordered=bases.filter(b=>!b.fallback).sort((a,b)=>a.order-b.order)
  const profiles=manager.profiles??[]
  const known=new Map<string,{name:string}>(profiles.map(r=>[r.id,r]))
  const hasRole=(b:Spawn)=>b.role && (!manager.profiles || known.has(b.role))
  const assigned=ordered.filter(hasRole)
  if(size>1)assigned.sort((a,b)=>Number(b.zone)-Number(a.zone))
  const first=assigned[0]
  const others=assigned.filter(b=>b.role!==first?.role)
  const second=others.find(b=>b.team && b.team!==first?.team)??others[0]
  // If only one role is assigned, prefer an opposing team with an existing
  // namesake role before resorting to the original multi-point layout.
  const rival=second??(first && ordered.find(b=>b!==first && b.team && b.team!==first.team &&
    profiles.some(r=>r.name===b.team && r.id!==first.role && r.id!=="admin_tester")))
  const teamNames=[...new Set(ordered.map(b=>b.team).filter(Boolean))]
  const byTeam=teamNames.length===2 && ordered.every(b=>b.team)
  const sides=first && rival?[[first],[rival]]:[0,1].map(side=>
    ordered.filter((b,i)=>byTeam?b.team===teamNames[side]:i%2===side).slice(0,size))
  const roles=sides.map(group=>group.find(hasRole)?.role)
  const names=sides.map((group,i)=>group[0]?.team||known.get(roles[i]??"")?.name||"")
  if(names[0]===names[1])names[1]=""
  if(roles[0]===roles[1])roles[1]=undefined
  return sides.flatMap((group,i)=>{
    if(!group.length)return []
    const other=1-i
    const team=names[i]||["Azul","Ámbar"].find(n=>n!==names[other])!
    names[i]=team
    // A repeated or missing role needs a distinct fallback for this mode.
    // Do not borrow unrelated profiles (e.g. a privileged editor role).
    if(!roles[i]){
      const eligible=(r:{id:string})=>r.id!==roles[other] && r.id!=="admin_tester"
      const label=profiles.some(r=>r.name===team && !eligible(r))?team+" · rival":team
      roles[i]=profiles.find(r=>r.name===label && eligible(r))?.id??manager.addProfile?.(label)?.id
    }
    return group.map((b,j)=>({spawnId:b.id,team,role:roles[i]||b.role,
      capacity:Math.floor(size/group.length)+(j<size%group.length?1:0)}))
  })
}

export function createMatchProfile(preset:MatchPreset, main:any, bases:Spawn[],manager:any):MatchProfile {
  const id=crypto.randomUUID()
  const spawnGroupId=groupId(bases[0])
  const config=main.gameConfig
  const environmentCycle=structuredClone(config.environmentCycle)
  const includeRaces = (blocks: DayBlock[]) => {
    for (const obj of main.objects ?? []) {
      if (obj.type !== "road_track") continue
      const cfg = obj.logicProperties?.checkpoints
      if (!cfg?.autoFlow) continue
      const circuit = "road:" + obj.uuid
      const include = cfg.flowProfile === "*" && config.sequences?.some(b => b.autoCircuit === circuit)
      blocks = raceBlocks(blocks, circuit, !!include, cfg.victory)
    }
    return blocks
  }
  if(preset==="points"){
    return {id,spawnGroupId,name:"Uno por punto",onePerPoint:true,slots:[],distribution:"ordered",
      sequences:includeRaces(structuredClone(config.sequences??[])),activeExperienceModeId:config.activeExperienceModeId,environmentCycle}
  }
  if(preset==="copy"){
    return {id,spawnGroupId,name:"Copia del mapa principal",environmentCycle,distribution:config.serverSettings?.distribution??"balanced",
      sequences:includeRaces(structuredClone(config.sequences??[])),
      slots:bases.map(b=>({spawnId:b.id,role:b.role,team:b.team,capacity:b.capacity}))}
  }
  const teams=preset!=="solo"
  const size={duel:1,pairs:2,squads:4,solo:6}[preset]
  const slots=teams?teamSlots(bases,size,manager):[]
  if(!teams){
    const role=manager.profiles.find((p:any)=>p.name==="Individual")??manager.addProfile("Individual")
    const group=bases.slice().sort((a,b)=>a.order-b.order).slice(0,size)
    for(const [i,b] of group.entries())slots.push({spawnId:b.id,role:role.id,team:"",
      capacity:Math.floor(size/group.length)+(i<size%group.length?1:0)})
  }
  const name={duel:"1 vs 1",pairs:"2 vs 2",squads:"4 vs 4",solo:"Todos contra todos"}[preset]
  const elimination=config.experienceModes?.find((mode:any)=>mode.id==="mode_elimination")
  return {id,spawnGroupId,name,slots,distribution:"balanced",environmentCycle,activeExperienceModeId:elimination?.id,sequences:includeRaces([
    {type:"emit_signal",id:"play",signalName:"inicio_"+preset,next:"victory",x:0,y:0},
    {type:"condition",id:"victory",condition:"players",metric:teams?"aliveTeams":"alive",compare:"<=",count:1,
      minContenders:2,conditionMode:"wait",next:"end",alternate:null,x:285,y:0},
    {type:"end_game",id:"end",x:570,y:0}
  ])}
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
