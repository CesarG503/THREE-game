import { flowGraph } from "../../../server/shared/flowGraph"
import type { DayBlock } from "../../../server/shared/daySync"
import type { MatchProfile } from "./matchProfiles"

type Patch = { id:string; set?:Partial<DayBlock>; unset?:(keyof DayBlock)[]; removed?:boolean }
export interface FlowEdits {
  patches:Patch[]
  primary?:string
  victoryIds?:string[]
}
const aliases:Record<string,string> = { start_signal:"emit_signal", kill_player:"logic_trap", trap_kill:"logic_trap", set_checkpoint:"checkpoint" }

// Resolve implicit links in old lists *before* combining them. Never let the
// last node of one list fall through to the first node of another.
function normalize(source:DayBlock[]) {
  return flowGraph(structuredClone(source)).blocks.map((b,i)=>({
    ...b,type:aliases[b.type] ?? b.type,x:b.x ?? i*246,y:b.y ?? 0
  }))
}
type Node = ReturnType<typeof normalize>[number]

function diff(base:Node, block:DayBlock):Patch | undefined {
  const keys=new Set([...Object.keys(base),...Object.keys(block)] as (keyof DayBlock)[])
  const set:Partial<DayBlock>={}, unset:(keyof DayBlock)[]=[]
  for (const key of keys) {
    if (JSON.stringify(base[key])===JSON.stringify(block[key])) continue
    if (block[key]===undefined) unset.push(key)
    else Object.assign(set,{[key]:block[key]})
  }
  if (unset.length || Object.keys(set).length) return {id:base.id,set,unset}
}

function apply(block:Node, patch?:Patch) {
  const copy={...block,...structuredClone(patch?.set)}
  for (const key of patch?.unset ?? []) delete copy[key]
  return copy
}

// Old "Copiar principal" and "Uno por punto" stored snapshots with the
// parent's IDs. Keep their edits and extra nodes without playing a copy twice.
function splitLegacy(base:Map<string,Node>, profile:MatchProfile, local:Node[]) {
  const patches:Patch[]=[]
  const copy=!profile.preset && (profile.onePerPoint || profile.name?.startsWith("Copia del mapa principal") ||
    local.some(b=>b.id.length===36 && base.has(b.id)) ||
    local.length>0 && local.every(b=>base.has(b.id) && !diff(base.get(b.id)!,b)))
  const circuits=new Set(Array.from(base.values(),b=>b.autoCircuit).filter(Boolean))
  const extra=local.filter(b=>{
    if (b.autoCircuit && circuits.has(b.autoCircuit) && !base.has(b.id)) return false
    const original=copy && base.get(b.id)
    if (!original) return true
    const patch=diff(original,b)
    if (patch) patches.push(patch)
    return false
  })
  if (extra[0] && extra[0]===local[0]) extra[0].playStart=true
  return {extra,patches}
}

// Template IDs such as "play" or "end" are common in hand-authored maps.
// Redirect only internal block references, never signal names or object IDs.
function avoidCollisions(base:Map<string,Node>, local:Node[]) {
  const reserved=new Set([...base.keys(),...local.map(b=>b.id)])
  const rename=new Map<string,string>()
  let i=0
  for (const b of local) if (base.has(b.id)) {
    let id:string
    do id="zone-"+(++i)
    while (reserved.has(id))
    reserved.add(id)
    rename.set(b.id,id)
  }
  for (const b of local) {
    b.id=rename.get(b.id) ?? b.id
    for (const key of ["next","alternate","queryId"] as const) {
      const id=b[key]
      if (id!=null && rename.has(id)) b[key]=rename.get(id)!
    }
  }
  return rename
}

// Only adapt the untouched elimination preset. A solo slot cannot arm a
// two-contender watch, and a single team can never defeat a second one.
function adaptVictory(profile:MatchProfile, victory:Node[]) {
  const b=victory.find(n=>n.type==="condition" && n.condition==="players")
  if (!b || b.conditionMode!=="wait" || b.timeout!=null || b.minContenders!==2 || b.count!==1 ||
      b.team || b.role || b.groupBy || !profile.slots?.length) return
  const teams=["duel","pairs","squads","assault"].includes(profile.preset ?? "")
  const shoot=profile.preset==="shoot"
  if (b.metric!==(teams ? "aliveTeams" : shoot ? "dead" : "alive") || b.compare!==(shoot ? ">=" : "<=")) return
  const seats=profile.slots.reduce((n,s)=>n+s.capacity,0)
  const sides=new Set(profile.slots.map(s=>s.team).filter(Boolean))
  if (seats>=2 && (!teams || sides.size>=2 && profile.slots.every(s=>s.team))) return
  const original={metric:b.metric,count:b.count,minContenders:b.minContenders}
  if (teams) b.metric="alive"
  if (seats===1) {
    b.minContenders=1
    if (!shoot) b.count=0
  }
  return {id:b.id,original,adjusted:{metric:b.metric,count:b.count,minContenders:b.minContenders}}
}

// The same projection drives the canvas, simulation and published Play.
export function profileFlow(parent:DayBlock[] = [], profile:MatchProfile) {
  // The selected race owns its own finish rule (e.g. a whole team instead
  // of the first driver). Two automatic starts would restart that circuit.
  const race=profile.raceRoadId && "road:"+profile.raceRoadId
  const main=normalize(parent).filter(b=>!race || b.autoCircuit!==race)
  const base=new Map(main.map(b=>[b.id,b]))
  const local=normalize(profile.sequences ?? [])
  const edits=profile.flowEdits
  const {extra,patches}=edits ? {extra:local,patches:edits.patches} : splitLegacy(base,profile,local)
  const victory=extra.filter(b=>edits ? edits.victoryIds?.includes(b.id) : profile.preset &&
    (race ? b.autoCircuit===race : ["play","victory","eliminated","end"].includes(b.id)))
  const renamed=avoidCollisions(base,extra)
  const victoryIds=new Set(victory.map(b=>b.id))
  const adapted=adaptVictory(profile,victory)
  const changes=new Map(patches.map(p=>[p.id,p]))
  // An intentional wire from a parent override into a local node must
  // follow that node if the parent later adds an identically named block.
  if (renamed.size) for (const patch of patches) {
    if (!patch.set) continue
    const set={...patch.set}
    for (const key of ["next","alternate","queryId"] as const) {
      const id=set[key]
      if (id!=null && renamed.has(id)) set[key]=renamed.get(id)!
    }
    changes.set(patch.id,{...patch,set})
  }
  const inherited=main.filter(b=>!changes.get(b.id)?.removed).map(b=>apply(b,changes.get(b.id)))
  if (extra.length && inherited.length && (!edits || extra.some(b=>inherited.some(m=>Math.abs(m.x-b.x)<192 && Math.abs(m.y-b.y)<134)))) {
    const dy=Math.max(...inherited.map(b=>b.y))+190-Math.min(...extra.map(b=>b.y))
    const dx=edits ? 0 : Math.min(...inherited.map(b=>b.x))-Math.min(...extra.map(b=>b.x))
    for (const b of extra) { b.x+=dx; b.y+=dy }
  }
  const blocks=[...inherited,...extra]
  if (blocks.length) {
    const root=parent.length ? parent[0]?.id ?? "0" : undefined
    const primary=edits?.primary && (renamed.get(edits.primary) ?? edits.primary)
    let index=blocks.findIndex(b=>b.id===primary)
    if (index<0) index=blocks.findIndex(b=>b.id===root)
    if (index<0) index=blocks.findIndex(b=>b.playStart)
    // The interpreter always starts index zero. Never promote an orphaned
    // end_game if all real starts were deleted or disabled.
    if (index<0) {
      let id="empty-start"
      while (blocks.some(b=>b.id===id)) id+="-"
      blocks.unshift({id,type:"end_thread",next:null,alternate:null,x:blocks[0]!.x,y:blocks[0]!.y-190})
    } else if (index>0) blocks.unshift(...blocks.splice(index,1))
    if (!base.get(blocks[0]!.id)?.playStart) delete blocks[0]!.playStart
  }
  return {blocks,base,changes,victoryIds,adapted}
}

// Only local nodes and changed fields go into serverSettings. Unrelated
// changes in the parent (even on the same node) still reach every variant.
export function saveProfileFlow(parent:DayBlock[], profile:MatchProfile, blocks:DayBlock[]) {
  const {base,victoryIds,adapted}=profileFlow(parent,profile)
  const byId=new Map(blocks.map(b=>[b.id,b]))
  const patches:Patch[]=[]
  for (const [id,original] of base) {
    const b=byId.get(id)
    // An additional start promoted after deleting the old root still
    // belongs to the parent. Preserve its flag for future parent updates.
    const current=b===blocks[0] && b && original.playStart ? {...b,playStart:true} : b
    const patch=current ? diff(original,current) : {id,removed:true}
    if (patch) patches.push(patch)
  }
  const first=blocks[0]?.id
  const root=parent?.[0]?.id ?? "0"
  const primary=base.has(root) && byId.has(root) && first!==root ? first : undefined
  profile.flowEdits={patches,primary,victoryIds:[...new Set([...(profile.flowEdits?.victoryIds ?? []),...victoryIds])]}
  profile.sequences=structuredClone(blocks.filter(b=>!base.has(b.id!)).map(b=>
    b.id===first ? {...b,playStart:true} : b))
  // Moving a node or editing another thread must not freeze a temporary
  // roster adjustment into the saved victory condition.
  if (adapted) {
    const b=profile.sequences.find(b=>b.id===adapted.id)
    if (b && Object.entries(adapted.adjusted).every(([k,v])=>b[k]===v)) Object.assign(b,adapted.original)
  }
}
