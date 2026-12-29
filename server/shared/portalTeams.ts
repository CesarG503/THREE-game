import type { Portal, Spawn } from "./playRoom.js"
import type { Point } from "./daySync.js"

export interface PortalSide {
  id:string
  name:string
  color:string
  capacity:number
  weight:number
  depth:number
}

// Use complete team assignments first. A role-only roster can also be split,
// but a partial mapping must never strand a player without a possible seat.
export function teamRoster(game:Spawn[], players:number) {
  const bases=game.filter(b=>!b.fallback)
  if(players<2 || bases.reduce((n,b)=>n+b.capacity,0)<players)return []
  for(const field of ["team","role"] as const){
    if(bases.some(b=>!b[field]?.trim()))continue
    const groups=new Map<string,Spawn[]>()
    for(const b of bases){
      const key=b[field].trim()
      if(!groups.has(key))groups.set(key,[])
      groups.get(key)!.push(b)
    }
    if(groups.size>1)return Array.from(groups,([key,bases])=>({
      id:field+":"+key,name:key,byRole:field==="role",bases,capacity:bases.reduce((n,b)=>n+b.capacity,0)
    }))
  }
  return []
}

export function validSides(p:Portal,game:Spawn[]){
  if(p.sides===undefined)return true
  if(!Array.isArray(p.sides) || p.sides.length<2 || p.sides.length>1024)return false
  const groups=teamRoster(game,p.players)
  return groups.length===p.sides.length && p.sides.every((s,i)=>s && s.id===groups[i]!.id &&
    s.capacity===groups[i]!.capacity && typeof s.name==="string" && s.name.length>0 && s.name.length<=256 &&
    typeof s.color==="string" && /^#[0-9a-f]{6}$/i.test(s.color) &&
    Number.isInteger(s.weight) && s.weight>=1 && s.weight<=100 &&
    Number.isInteger(s.depth) && s.depth>=10 && s.depth<=100)
}

// Normalized local coordinates, common to the editor preview, Play and server.
export function sideLayout(sides:PortalSide[]) {
  const total=sides.reduce((n,s)=>n+s.weight,0)
  let sum=0
  return sides.map(s=>{
    const left=2*sum/total-1
    sum+=s.weight
    return {left,right:2*sum/total-1,depth:s.depth/100}
  })
}

// Only called after insidePortal accepted the outer (possibly elliptic) shape.
export function sideAt(p:Portal,pos:Point,layout:ReturnType<typeof sideLayout>){
  const x=pos.x-p.position.x,z=pos.z-p.position.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const u=2*(x*c-z*s)/p.width,v=Math.abs(2*(x*s+z*c)/p.depth)
  return layout.findIndex((b,i)=>u>=b.left && (u<b.right || i===layout.length-1) && v<=b.depth)
}

// Iterate in order of entry to the current side, restricted to the next party.
// Negative values denote a neutral request or an oversubscribed side.
export function teamClaims(sides:PortalSide[], party:string[], picks:Map<string,number>){
  const pending=new Set(party)
  const free=sides.map(s=>s.capacity)
  const winners=new Map<string,number>()
  for(const [id,index] of picks){
    if(pending.has(id) && free[index]!>0){
      free[index]=free[index]!-1
      winners.set(id,index)
    }
  }
  return party.map(id=>winners.get(id)??-1)
}
