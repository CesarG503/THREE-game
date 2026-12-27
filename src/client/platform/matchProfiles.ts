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
  preset?:MatchPreset
  raceRoadId?:string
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

export const matchPresets={
  duel:["VS","1 vs 1","Último equipo vivo",2],
  pairs:["VS","2 vs 2","Último equipo vivo",4],
  squads:["VS","4 vs 4","Último equipo vivo",8],
  solo:["VS","Todos contra todos","Último jugador vivo",6],
  survivor:["Supervivencia","Último superviviente","Una vida por jugador",8],
  hold:["Supervivencia","Resistir 3 minutos","Sobrevive hasta el final del reloj",4],
  shoot:["Shooters","Duelo de eliminación","Primera baja",2],
  assault:["Shooters","Asalto 3 vs 3","Último equipo vivo",6],
  race:["Carreras","Carrera individual","Primero en completar las vueltas",4],
  relay:["Carreras","Carrera 2 vs 2","Primer equipo completo en meta",4],
  single:["Otros","Jugar solo","Una plaza, con meta si hay pista",1],
  points:["Otros","Uno por punto","Sigue el grupo y el flujo principal",0],
  copy:["Otros","Copiar principal","Usa las reglas del mapa",0]
} as const
export type MatchPreset=keyof typeof matchPresets
export const teamPreset=(preset:MatchPreset)=>["duel","pairs","squads","assault","shoot","relay"].includes(preset)
export function playableRoads(main:any):any[]{
  return (main.objects??[]).filter(o=>o.type==="road_track" && o.uuid && !o.logicProperties?.city &&
    o.logicProperties?.points?.length>=2).sort((a,b)=>Number(!!b.logicProperties.checkpoints?.enabled)-Number(!!a.logicProperties.checkpoints?.enabled))
}
export function raceSequence(roadId:string,teams:boolean){
  return raceBlocks([],"road:"+roadId,true,teams?"all":"first")
}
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
      const match=profiles.find(r=>r.name===label && eligible(r))
      const color=label==="Azul"?"#3697ff":label==="Ámbar"?"#ffa328":undefined
      const role=match??manager.addProfile?.(label,color)
      roles[i]=role?.id
    }
    return group.map((b,j)=>({spawnId:b.id,team,role:roles[i]||b.role,
      capacity:Math.floor(size/group.length)+(j<size%group.length?1:0)}))
  })
}

export function createMatchProfile(preset:MatchPreset, main:any, bases:Spawn[],manager:any,roadId?:string):MatchProfile {
  const id=crypto.randomUUID()
  const spawnGroupId=groupId(bases[0])
  bases=bases.filter(b=>!b.fallback && groupId(b)===spawnGroupId)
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
  const [,name,,players]=matchPresets[preset]
  const teams=teamPreset(preset)
  const slots=teams?teamSlots(bases,players/2,manager):[]
  if(!teams){
    const group=bases.slice().sort((a,b)=>a.order-b.order).slice(0,players)
    // Distribute one player per base first, preferring authored free capacity.
    for(const b of group)slots.push({spawnId:b.id,role:b.role,team:b.team,capacity:1})
    for(let n=slots.length;n<players && slots.length;n++){
      const free=slots.filter((s,i)=>s.capacity<group[i]!.capacity)
      const pool=free.length?free:slots
      const slot=pool.reduce((a,b)=>a.capacity<=b.capacity?a:b)
      slot.capacity++
    }
  }
  const roads=playableRoads(main)
  const track=["single","race","relay"].includes(preset)?roads.find(o=>o.uuid===roadId)??roads[0]:undefined
  const mode=track?"mode_racing":preset==="single"?"mode_survival":"mode_elimination"
  const activeExperienceModeId=config.experienceModes?.find(m=>m.id===mode)?.id
  const base={id,spawnGroupId,name,preset,slots,distribution:"balanced" as const,environmentCycle,activeExperienceModeId}
  if(track)return {...base,raceRoadId:track.uuid,sequences:raceSequence(track.uuid,preset==="relay")}
  const start:DayBlock={type:"emit_signal",id:"play",signalName:"inicio_"+preset,next:"victory",x:0,y:0}
  if(preset==="single")return {...base,sequences:[start,
    {type:"wait_signal",id:"victory",listen:"fin_individual",next:"end",x:285,y:0},
    {type:"end_game",id:"end",x:570,y:0}]}
  const victory:DayBlock={type:"condition",id:"victory",condition:"players",metric:teams?"aliveTeams":"alive",compare:"<=",count:1,
    minContenders:2,conditionMode:"wait",next:"end",alternate:null,x:285,y:0}

  if(preset==="shoot")Object.assign(victory,{metric:"dead",compare:">=",count:1})
  const timer:DayBlock={type:"time_wait",id:"victory",duration:180,showTimer:true,timerLabel:"Resiste",next:"end",x:285,y:0}
  const sequences:DayBlock[]=[start,preset==="hold"?timer:victory,{type:"end_game",id:"end",x:570,y:0}]
  if(preset==="hold")sequences.push({type:"condition",id:"eliminated",playStart:true,condition:"players",metric:"alive",
    compare:"==",count:0,minContenders:1,conditionMode:"wait",next:"end",alternate:null,x:285,y:180})
  return {...base,sequences}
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
    if(profile.raceRoadId && o.type==="road_track" && o.uuid===profile.raceRoadId){
      const logic=o.logicProperties
      const cfg=logic.checkpoints
      // A preset can race on a bare track without changing the original map.
      const checkpoints={margin:.5,manual:[],...cfg,enabled:true,lapsToWin:cfg?.lapsToWin||1,
        count:cfg?.count || (cfg?.manual?.length?0:4)}
      return [{...o,logicProperties:{...logic,checkpoints}}]
    }
    if(o.type!=="spawn_point")return [o]
    const slot=used.get(o.uuid)
    if(!slot || groupId(o.logicProperties)!==groupId(profile) || o.logicProperties?.enabled===false)return []
    return [{...o,logicProperties:{...o.logicProperties,team:slot.team,roleId:slot.role,capacity:slot.capacity,isDefault:false}}]
  })
  return {...map,objects,
    gameConfig:{...config,sequences:profile.sequences,environmentCycle:profile.environmentCycle,
      activeExperienceModeId:profile.activeExperienceModeId||config.activeExperienceModeId}}
}
