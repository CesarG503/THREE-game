import { SKILLS } from "./sword.js"
import { validSides, type PortalSide } from "./portalTeams.js"
import type { DayPlan, Point } from "./daySync.js"

export type Stage = "lobby" | "game"
export interface Spawn {
  vehicle?:string
  spawnGroupId?:string
  id:string
  name:string
  position:Point
  yaw:number
  width:number
  depth:number
  shape:"circle"|"square"
  zone:boolean
  random:boolean
  order:number
  capacity:number
  team:string
  role:string
  fallback:boolean
}
export type LobbyMode = "single" | "groups" | "portals"
// The client keeps the graph in the map. Only placement metadata travels at
// join, once per configuration even when multiple gates use it.
export interface MatchRules {
  id:string
  name:string
  game:Spawn[]
  players:number
  distribution:RoomRules["distribution"]
}
export interface Portal {
  sides?:PortalSide[]
  lockFull?:boolean
  profileId?:string
  id:string
  name:string
  position:Point
  width:number
  depth:number
  yaw:number
  shape:"square"|"circle"
  height:number
  players:number
  delay:number
  visible:boolean
  labelHeight:number
}
export type QueueState = {id:string; count:number; deadline?:number; boarding?:string[]; claims?:number[]}
export interface RoomRules {
  swordRoles?: string[]
  swordKits?: {role:string;slot:number;kit:import("./sword.js").SkillKit}[]
  riftKits?: {role:string; slot:number; settings:import("./rift.js").RiftSettings}[]
  mode?:LobbyMode
  lobbyLimit?:number
  portals?:Portal[]
  profiles?:MatchRules[]
  returnDelay?:number
  name:string
  wait:boolean
  minimum:number
  limit:number
  delay:number
  late:boolean
  distribution:"balanced"|"ordered"|"random"
  game:Spawn[]
  lobby:Spawn[]
  fallback:"auto"|"origen"|"personalizado"
  defaultRole:string
  version:string
}
export interface Seat {
  spawn:string
  slot:number
  position:Point
  role:string
  team:string
  yaw:number
}
export interface VehiclePlace {
  spawn:string
  slot:number
  position:Point
  pose?:{position:Point;rotation:number[];fuel?:number;durability?:number}
}
export const vehicleInstanceId=(id:string,slot:number)=>slot===0?id:"spawn-bike:"+slot+":"+id
export type StageReady = {type:"stageReady"; stage:Stage; plan?:DayPlan}
export type RoomEvent =
  | {type:"playDenied"; reason:string}
  | {type:"portalCorrection"; position:Point}
  | {type:"spawnVehicles"; places:VehiclePlace[]; remove?:boolean}
  | {type:"playStage"; vehicles?:VehiclePlace[]; riding?:boolean; profileId?:string; stage:Stage; seat:Seat; resumed?:Point; resetPeers?:boolean; raceSession?:string; group?:string}
  | {type:"playStatus"; stage:Stage; count:number; minimum:number; limit:number; deadline?:number; started:boolean; returnAt?:number; queues?:QueueState[]; matches?:number}
  | {type:"stagePlan"; stage:Stage}

function integer(n:number, max:number, min=0) {
  return Number.isInteger(n) && n >= min && n <= max
}
const label=(s:string)=>typeof s==="string" && s.length<=256
const coordinate=(n:number)=>Number.isFinite(n) && Math.abs(n)<=1e6
function validSpawns(list:Spawn[]) {
  return Array.isArray(list) && list.length<=1024 && list.every(s=>s && s.position &&
    (s.vehicle===undefined || label(s.vehicle) && !!s.vehicle) && (s.spawnGroupId===undefined || label(s.spawnGroupId)) && [s.id,s.role,s.team,s.name].every(label) && s.id && [s.zone,s.random,s.fallback].every(v=>typeof v==="boolean") &&
    [s.position.x,s.position.y,s.position.z,s.yaw,s.width,s.depth].every(coordinate) &&
    s.width>0 && s.depth>0 && (s.shape==="square"||s.shape==="circle") &&
    integer(s.capacity,1024,1) && integer(s.order,99999)) && new Set(list.map(s=>s.id)).size===list.length
}
export function insidePortal(p:Portal, pos:Point) {
  if(!pos || !coordinate(pos.x) || !coordinate(pos.y) || !coordinate(pos.z) || pos.y<p.position.y-.3 || pos.y>p.position.y+p.height) return false
  const x=pos.x-p.position.x,z=pos.z-p.position.z
  if(4*(x*x+z*z)>p.width*p.width+p.depth*p.depth)return false
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const u=2*(x*c-z*s)/p.width
  const v=2*(x*s+z*c)/p.depth
  return p.shape==="circle" ? u*u+v*v<=1 : Math.max(Math.abs(u),Math.abs(v))<=1
}

function validPortals(r:RoomRules) {
  const profiles=r.profiles??[]
  if(!Array.isArray(profiles) || profiles.length>128 ||
     !profiles.every(m=>m && label(m.id) && m.id && label(m.name) && integer(m.players,1024,1) &&
       ["balanced","ordered","random"].includes(m.distribution) && validSpawns(m.game) &&
       m.game.reduce((n,b)=>n+(b.fallback?0:b.capacity),0)===m.players)) return false
  const byId=new Map(profiles.map(m=>[m.id,m]))
  if(byId.size!==profiles.length) return false
  const list=r.portals??[]
  return Array.isArray(list) && list.length<=128 && list.every(p=>p && p.position && label(p.id) && p.id && label(p.name) &&
    [p.position.x,p.position.y,p.position.z,p.width,p.depth,p.yaw,p.height,p.labelHeight].every(coordinate) &&
    p.width>0 && p.depth>0 && p.height>0 && p.labelHeight>0 && ["square","circle"].includes(p.shape) &&
    (p.lockFull==null || typeof p.lockFull==="boolean") &&
    (p.profileId==null ? integer(p.players,r.limit||1024,1) : byId.has(p.profileId) && p.players===byId.get(p.profileId)!.players) && integer(p.delay,600) && typeof p.visible==="boolean" &&
    validSides(p,p.profileId ? byId.get(p.profileId)!.game : r.game)) &&
    new Set(list.map(p=>p.id)).size===list.length
}

export function validRules(r:RoomRules) {
  return !!r && (r.swordRoles==null || Array.isArray(r.swordRoles) && r.swordRoles.length<=1024 && r.swordRoles.every(role=>label(role))) &&
    (r.swordKits==null || Array.isArray(r.swordKits) && r.swordKits.length<=1024 &&
     r.swordKits.every(k=>k && label(k.role) && integer(k.slot,99) && Array.isArray(k.kit?.slots) && k.kit.slots.length>=1 && k.kit.slots.length<=SKILLS.length)) &&
    (r.riftKits==null || Array.isArray(r.riftKits) && r.riftKits.length<=1024 &&
    r.riftKits.every(k=>k && label(k.role) && integer(k.slot,99) && !!k.settings && typeof k.settings==="object")) && [r.name,r.defaultRole,r.version].every(label) && typeof r.wait==="boolean" && typeof r.late==="boolean" &&
    (r.mode==null || ["single","groups","portals"].includes(r.mode)) &&
    (r.returnDelay==null || integer(r.returnDelay,600)) &&
    (r.lobbyLimit==null || integer(r.lobbyLimit,1024,1)) && validSpawns(r.game) && validPortals(r) &&
    (r.mode!=="groups" || (r.lobbyLimit??1024)>=r.minimum) &&
    (r.mode!=="portals" || (r.portals??[]).every(p=>p.players<=(r.lobbyLimit??1024))) &&
    integer(r.minimum,1024,1) && integer(r.limit,1024) && (!r.limit || r.minimum<=r.limit) &&
    integer(r.delay,600) && ["balanced","ordered","random"].includes(r.distribution) &&
    ["auto","origen","personalizado"].includes(r.fallback) && validSpawns(r.lobby)
}

export function matchRules(r:RoomRules,portal?:Portal):RoomRules {
  const profile=portal?.profileId && r.profiles?.find(m=>m.id===portal.profileId)
  const size=portal?.players??r.minimum
  return {...r,minimum:size,limit:size,late:false,delay:portal?.delay??r.delay,
    ...(profile?{name:profile.name,game:profile.game,distribution:profile.distribution}:{})}
}

// The preview and the room reserve the same slots. Existing assignments never
// move when someone leaves. A zone can keep accepting players beyond its quota
// when the room limit is explicitly larger than the configured spawn capacity.
export function reserveSeat(r:RoomRules, stage:Stage, current:Iterable<Seat>, random=Math.random):Seat {
  const seats=Array.from(current)
  const occupied=new Map<string,Set<number>>()
  const population=new Map<string,number>()
  for(const seat of seats) {
    if(!occupied.has(seat.spawn)) occupied.set(seat.spawn,new Set())
    occupied.get(seat.spawn)!.add(seat.slot)
    population.set(seat.team,(population.get(seat.team)??0)+1)
  }
  const used=(s:Spawn)=>occupied.get(s.id)?.size??0
  const all=r[stage].filter(s=>!s.fallback).sort((a,b)=>a.order-b.order)
  let pool=all.filter(s=>used(s)<s.capacity)
  if(!pool.length) pool=all.filter(s=>s.zone)
  if(!pool.length && r.fallback==="personalizado") pool=r[stage].filter(s=>s.fallback)
  if(r.distribution==="balanced") {
    const size=(s:Spawn)=>population.get(s.team)??0
    pool.sort((a,b)=>size(a)-size(b) || used(a)-used(b) || a.order-b.order)
  }
  const s=pool[r.distribution==="random"?Math.floor(random()*pool.length):0]
  const spawn=s?.id??""
  let slot=0
  while(occupied.get(spawn)?.has(slot)) slot++
  const yaw=s?.yaw??0
  let x=0,z=0
  if(s?.zone) {
    const width=Math.max(0,s.width/2-.4),depth=Math.max(0,s.depth/2-.4)
    const n=Math.max(s.capacity,slot+1)
    const columns=Math.max(1,Math.min(n,Math.ceil(Math.sqrt(n*s.width/s.depth))))
    const rows=Math.ceil(n/columns)
    // For random zones prefer free space, with bounded work even on tiny areas.
    let best=-1
    for(let i=0;i<(s.random?16:1);i++) {
      const angle=s.random?random()*Math.PI*2:slot*2.39996323
      const radius=Math.sqrt(s.random?random():slot/Math.max(1,n-1))
      const dx=width*(s.shape==="circle"?Math.cos(angle)*radius:s.random?random()*2-1:2*((slot%columns+.5)/columns)-1)
      const dz=depth*(s.shape==="circle"?Math.sin(angle)*radius:s.random?random()*2-1:2*((Math.floor(slot/columns)+.5)/rows)-1)
      const px=dx*Math.cos(yaw)+dz*Math.sin(yaw),pz=dz*Math.cos(yaw)-dx*Math.sin(yaw)
      let gap=Infinity
      for(const other of seats) if(other.spawn===spawn)
        gap=Math.min(gap,Math.hypot(other.position.x-s.position.x-px,other.position.z-s.position.z-pz))
      if(gap>best) { best=gap; x=px; z=pz }
      if(best>=1.25) break
    }
  } else if(!s && r.fallback!=="origen") {
    x=(random()-.5)*8
    z=(random()-.5)*8
  }
  const origin=s?.position??{x:0,y:1.5,z:0}
  return {spawn,slot,team:s?.team??"",role:s?.role||r.defaultRole,yaw,
    position:{x:origin.x+x,y:origin.y,z:origin.z+z}}
}
