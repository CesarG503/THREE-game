import assert from "node:assert/strict"
import { after, test } from "node:test"
import { createServer } from "vite"

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:"custom",logLevel:"error"})
after(()=>vite.close())
const {RoomDayCycle,validPlan}=await vite.ssrLoadModule("/server/game/RoomDayCycle.ts")
const {PaintGrid,packTile}=await vite.ssrLoadModule("/server/shared/PaintGrid.ts")
const {FlowData}=await vite.ssrLoadModule("/server/shared/flowData.ts")
const {RoomPaint}=await vite.ssrLoadModule("/server/game/RoomPaint.ts")
const area={id:"arena",x:0,z:0,w:4,d:10,yaw:Math.PI/2}
const query={source:"paint",id:"arena"}
const plan=blocks=>({linked:true,cycleEnabled:false,mode:"single",speed:0,startHour:0,activeId:"a",
  profiles:[{id:"a",timeline:[{time:0}]}],visual:{},paintAreas:[area],blocks})
const spot=(role,x,z=0,floor=true)=>({role,x,y:0,z,radius:.5,floor,color:"#bb6688",nx:0,ny:1,nz:0,splatter:0,expires:0})
const snapshot=g=>[...g.tiles.values()].map(packTile).sort((a,b)=>a.x-b.x||a.z-b.z)
const choice={type:"condition",id:"if",condition:"query",queryId:"read",role:"blue",field:"leads",compare:"==",count:1,next:"yes",alternate:"no"}
const outputs=[{type:"emit_signal",id:"yes",signalName:"yes"},{type:"emit_signal",id:"no",signalName:"no"}]
const read={type:"query",id:"read",query,next:"if"}

test("rotated areas erase the exact selected fraction and apply the same masks on peers and late joins",()=>{
  const room=new RoomPaint(),g=room.grid,peer=new PaintGrid()
  for(const s of [spot("red",3),spot("blue",-3),spot("red",0,3),spot("blue",1,0,false),spot("red",2,0,false)]) g.apply(s)
  for(const t of [...g.tiles.values()].reverse()) peer.restore(packTile(t))
  for(const s of g.objects) peer.remember(s)
  const data=new FlowData([area],{grid:()=>g,changed:p=>peer.erase(structuredClone(p))})
  const initial=data.read(query)
  assert.equal(initial.values.tie,1)
  assert.ok(initial.roles.every(([,r])=>!r.leads))
  const amount=g.totals.get("blue")
  assert.equal(g.totals.get("red"),amount*2)
  data.clear({area:"arena",role:"red",percent:50})
  assert.equal(g.totals.get("red"),amount+Math.floor(amount/2))
  assert.equal(g.totals.get("blue"),amount)
  assert.equal(new Map(data.read(query).roles).get("blue").leads,1)
  assert.deepEqual(snapshot(g),snapshot(peer))
  data.clear({area:"arena",role:"blue",percent:100})
  assert.equal(g.totals.has("blue"),false)
  assert.equal(g.objects.length,0)
  assert.deepEqual(g.objects,peer.objects)
  const left=g.totals.get("red")-amount
  data.clear({area:"arena",percent:25})
  assert.equal(g.totals.get("red"),amount+left-Math.round(left/4))
  const late=new PaintGrid()
  room.snapshot(m=>{if(m.type==="paintTile")late.restore(m.tile)})
  assert.deepEqual(snapshot(g),snapshot(late))
  data.clear({area:"arena",percent:100})
  assert.deepEqual(snapshot(g),snapshot(peer))
  assert.equal(g.totals.get("red"),amount)
  assert.equal(data.read(query).values.teams,0)
})

test("paint order precedes emission, a saved reading branches once and snapshot does not replay it",()=>{
  const g=new PaintGrid(),events=[]
  g.apply(spot("red",1));g.apply(spot("blue",-1))
  const day=new RoomDayCycle(m=>{if(m.type==="daySignal")events.push(m.signal)},()=>[],false,{grid:()=>g,changed:()=>events.push("erase")})
  const p=plan([{type:"emit_signal",id:"paint",paint:{area:"arena",role:"red",percent:100},signalName:"clean",next:"read"},read,choice,...outputs])
  day.control({action:"play",revision:0,plan:p},true,1000)
  day.tick(1100)
  assert.deepEqual(events,["erase","clean","yes"])
  const state=day.snapshot(1400)
  assert.equal(state.status,"finished")
  assert.equal(state.flow.readings[0][1].roles[0][0],"blue")
  assert.deepEqual(events,["erase","clean","yes"])
})

test("a condition waits for a fresh reading, skips expired marks and rejects an unvisited query",()=>{
  const g=new PaintGrid()
  g.apply({...spot("red",0,0,false),expires:1})
  for (const connected of [false,true]) {
    const events=[]
    const day=new RoomDayCycle(m=>{if(m.type==="daySignal")events.push(m.signal)},()=>[],false,{grid:()=>g,changed:()=>{}})
    const blocks=connected ? [read,{...choice,conditionMode:"wait"},...outputs] : [{...choice,count:0},read,...outputs]
    day.control({action:"play",revision:0,plan:plan(blocks)},true,1000)
    day.tick(1040)
    if (!connected) {assert.deepEqual(events,["no"]);continue}
    assert.deepEqual(events,[])
    assert.equal(day.snapshot(1050).flow.readings[0][1].values.teams,0)
    g.apply(spot("blue",1))
    day.tick(1250)
    assert.deepEqual(events,["yes"])
  }
})

test("race queries use the official crossing, victory and completion by role",()=>{
  const players=[{id:"alice",role:"blue"},{id:"bob",role:"blue"}]
  const day=new RoomDayCycle(()=>{},()=>players,false)
  const p=plan([{...read,query:{source:"race",id:"cup"}},{...choice,field:"complete",conditionMode:"wait"},...outputs])
  p.races=[{id:"cup",goal:1,gates:["start"],ordered:true,loop:false,wait:false}]
  day.control({action:"play",revision:0,plan:p},true,1000)
  const session=day.snapshot(1050).raceSessions[0][1]
  day.crossGate("alice","cup",session,"start",1,()=>{},1100)
  assert.equal(day.snapshot(1150).status,"playing")
  day.crossGate("bob","cup",session,"start",1,()=>{},1200)
  const state=day.snapshot(1300)
  assert.equal(state.status,"finished")
  assert.deepEqual(state.flow.readings[0][1].roles,[["blue",{winner:1,complete:1,laps:1,runners:2,finishers:2}]])
  assert.ok(state.flow.heard.some(([id])=>id==="yes"))
})

test("data validation prevents unsafe percentages, invalid sources and unbounded geometry",()=>{
  for(const percent of [-1,101,NaN,"80"]) assert.equal(validPlan(plan([{type:"emit_signal",paint:{area:"arena",percent}}])),false)
  assert.equal(validPlan(plan([{...read,query:{source:"unknown",id:"arena"}}])),false)
  assert.equal(validPlan({...plan([read]),paintAreas:[{...area,w:Infinity}]}),false)
})

test("object marks use their own ranking and random removal never touches another role",()=>{
  const g=new PaintGrid(),peer=new PaintGrid()
  const data=new FlowData([area],{grid:()=>g,changed:p=>peer.erase(p)})
  for (const s of [spot("blue",1,0,false),spot("blue",2,0,false),spot("red",3,0,false),spot("blue",7,0,false)]) {
    g.apply(s)
    peer.apply(s)
  }
  const teams=new Map(data.read(query).roles)
  assert.equal(teams.get("blue").mostMarks,1)
  assert.equal(teams.get("blue").leads,0)
  data.clear({area:"arena",role:"blue",percent:50})
  assert.equal(g.objects.length,3)
  assert.ok(g.objects.some(o=>o.role==="red"))
  assert.ok(g.objects.some(o=>o.x===7))
  assert.deepEqual(g.objects,peer.objects)
  assert.equal(new Map(data.read(query).roles).get("blue").mostMarks,0)
})

test("until loop refreshes its source and skips the repeat port once the goal is met",()=>{
  const grid=new PaintGrid()
  const day=new RoomDayCycle(()=>{},()=>[],false,{grid:()=>grid,changed:()=>{}})
  const p=plan([read,{...choice,type:"loop_game",loopMode:"until",delay:.25,alternate:"tick"},
    {type:"emit_signal",id:"tick",signalName:"tick",next:"if"},...outputs])
  day.control({action:"play",revision:0,plan:p},true,1000)
  day.tick(1300)
  grid.apply(spot("blue",1))
  const result=day.snapshot(1600)
  assert.deepEqual(result.flow.heard.map(([id,n])=>[id,n]),[["tick",1],["yes",1]])
  assert.equal(result.status,"finished")
})
