import assert from "node:assert/strict"
import { test, after } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { createServer } from "vite"

const vite=await createServer({server:{middlewareMode:true},appType:"custom",logLevel:"error"})
after(()=>vite.close())
const {RoomManager}=await vite.ssrLoadModule("/server/managers/RoomManager.ts")
const {handleJoinRoom}=await vite.ssrLoadModule("/server/handlers/Joinroom.ts")
const {MessageRouter}=await vite.ssrLoadModule("/server/handlers/MessageRouter.ts")
const {registerHandlers}=await vite.ssrLoadModule("/server/handlers/Handlers.ts")
const {roomRules}=await vite.ssrLoadModule("/src/client/platform/roomMaps.ts")
const {reserveSeat,validRules}=await vite.ssrLoadModule("/server/shared/playRoom.ts")

const spawn=(team,x,props={})=>({type:"spawn_point",uuid:"spawn"+team,pos:{x,y:0,z:0},rot:{y:Math.PI/2},
  originalScale:{x:8,y:.05,z:4,shapeType:"square"},logicProperties:{team,capacity:2,spawnMode:"zone",...props}})
const roomMap=(settings={})=>({objects:[spawn("a",-5),spawn("b",5,{roleId:"mage"})],
  lobby:{objects:[spawn("wait",20,{capacity:4})]},playerConfig:{assignments:{teamProfiles:{a:"knight",b:"archer"}}},
  gameConfig:{serverSettings:{lobbyMode:true,minPlayers:2,maxPlayersMode:"spawnpoints",countdown:0,allowLateJoin:false,...settings}}})
const plan=id=>({linked:true,cycleEnabled:false,startHour:5,speed:0,visual:{},profiles:[{id:"p",timeline:[{id:"d",time:0}]}],
  mode:"single",activeId:"p",blocks:[{id,type:"emit_signal",signalName:id,next:"clock"},{type:"time_wait",id:"clock",duration:40},
  {id:"watch",playStart:true,type:"condition",condition:"players",conditionMode:"wait",metric:"aliveTeams",count:9}]})

function fixture(t,settings={}) {
  const room=new RoomManager(),router=new MessageRouter()
  registerHandlers(router)
  const play=roomRules(roomMap(settings),"v1")
  const active=new Set()
  t.after(()=>{for(const client of active) client.leave()})
  function join(resumeToken,rules=play) {
    const messages=[]
    const ws={readyState:1,send:s=>messages.push(JSON.parse(s)),close(){this.readyState=3}}
    handleJoinRoom(ws,{type:"joinRoom",roomId:"test",play:structuredClone(rules),resumeToken},room)
    const {playerId}=ws
    const send=msg=>router.dispatch({room,ws,roomId:ws.roomId,playerId},msg)
    const client={messages,ws,playerId,get roomId(){return ws.roomId},send,
      latest:type=>messages.filter(m=>m.type===type).at(-1),
      ready:(stage,plan)=>send({type:"stageReady",stage,plan}),
      leave:()=>{if(active.delete(client)) room.removePlayer(ws.roomId,playerId)}}
    if(ws.playerId) active.add(client)
    return client
  }
  return {join,room,play}
}

test("capacity, ordered slots, rotated zones and role overrides share the preview allocator",()=>{
  const map=roomMap({waitFull:true})
  const r=roomRules(map)
  assert(validRules(r))
  assert.equal(r.minimum,4)
  assert.equal(r.limit,4)
  const seats=[]
  for(let i=0;i<4;i++)seats.push(reserveSeat(r,"game",seats))
  assert.deepEqual(seats.map(s=>s.role),["knight","mage","knight","mage"])
  for(const s of seats) {
    assert(Math.abs(s.position.x-(s.team==="a"?-5:5))<=1.61)
    assert(Math.abs(s.position.z)<=3.61)
  }
  const ordered=[]
  for(let i=0;i<4;i++) ordered.push(reserveSeat({...r,distribution:"ordered"},"game",ordered))
  assert.deepEqual(ordered.map(s=>s.team),["a","a","b","b"])
  map.objects[0].logicProperties.enabled=false
  assert.equal(roomRules(map).limit,2)
  map.objects[1].logicProperties.isDefault=true
  const fallback=roomRules(map)
  fallback.fallback="personalizado"
  assert.equal(reserveSeat(fallback,"game",[]).role,"mage")
  assert(!validRules({...r,minimum:5}))
  assert(!validRules({...r,game:[r.game[0],r.game[0]]}))
})

test("an unready player cannot start a countdown, leaving cancels it, each stage starts once",async t=>{
  const {room,join}=fixture(t)
  const a=join()
  assert.equal(a.latest("playStage").stage,"lobby")
  await a.ready("lobby")
  await a.ready("lobby",plan("wait"))
  const b=join()
  assert.equal(a.latest("playStatus").count,1)
  assert.equal(a.latest("playStatus").deadline,undefined)
  await b.ready("lobby")
  assert(a.latest("playStatus").deadline)
  b.leave()
  await delay(8)
  assert.equal(a.latest("playStatus").deadline,undefined)
  assert.equal(a.latest("playStage").stage,"lobby")
  const c=join()
  await c.ready("lobby")
  await delay(8)
  assert.equal(a.latest("playStage").stage,"game")
  assert.equal(c.latest("playStage").seat.role,"mage")
  await a.ready("game")
  assert.equal(a.latest("stagePlan").stage,"lobby")
  await c.ready("game")
  assert.equal(a.latest("stagePlan").stage,"game")
  await c.ready("game",plan("wrong"))
  await a.ready("game",plan("start"))
  await a.ready("game",plan("duplicate"))
  await c.send({type:"dayControl",action:"open",plan:plan("wrong"),revision:0})
  const state=room.days.get(a.roomId).snapshot(Date.now()+500)
  assert.deepEqual(state.flow.heard.map(([s,n])=>[s,n]),[["start",1]])
  assert.equal(state.flow.threads[1].measured,2)
  for(const peer of [a,c])assert.equal(peer.messages.filter(m=>m.signal==="start").length,1)
  assert.match(join().latest("playDenied").reason,/comenzó/)
  const prev=c.latest("playStage").seat
  const token=c.ws.resumeToken
  c.leave()
  const again=join(token)
  assert.equal(again.playerId,c.playerId)
  assert.deepEqual(again.latest("playStage").seat,prev)
  await again.ready("game")
  assert.equal(again.latest("dayState").run,state.run)
  assert(!again.latest("daySignal"))
})

test("open play fills once, rejects excess and incompatible clients, and sends a snapshot on late join",async t=>{
  const {room,join,play}=fixture(t,{lobbyMode:false,allowLateJoin:true,maxPlayersMode:"manual",maxPlayersManualValue:2})
  const a=join()
  await a.ready("game")
  await a.ready("game",plan("begin"))
  const state=room.days.get(a.roomId).snapshot(Date.now()+50)
  assert.equal(state.flow.threads[1].measured,1)
  assert.match(join(null,{...play,version:"v2"}).latest("playDenied").reason,/versión/)
  const b=join()
  await b.ready("game")
  assert.equal(b.latest("dayState").flow.heard[0][1],1)
  assert(!b.latest("daySignal"))
  assert.match(join().latest("playDenied").reason,/llena/)
  await b.send({type:"playerUpdate",state:{roleId:"wrong"},position:{x:0,y:1,z:0}})
  assert.equal(room.getPlayer(a.roomId,b.playerId).state.roleId,"mage")
  a.leave();b.leave()
  assert.equal(room.sessions.size,0)
  assert.equal(room.days.size,0)
})

test("a departure during loading returns to lobby and elects a new plan provider",async t=>{
  const {join}=fixture(t)
  const a=join(),b=join()
  await a.ready("lobby")
  await b.ready("lobby")
  a.leave()
  assert.equal(b.latest("stagePlan").stage,"lobby")
  await b.ready("lobby",plan("wait"))
  const c=join()
  await c.ready("lobby")
  await delay(8)
  assert.equal(b.latest("playStage").stage,"game")
  await b.ready("game")
  c.leave()
  assert.equal(b.latest("playStage").stage,"lobby")
  await b.ready("game",plan("stale"))
  assert.equal(b.latest("playStatus").started,false)
})

const finishPlan=()=>({...plan("match"),inputs:["win"],blocks:[
  {type:"wait_signal",id:"start",listen:"win",next:"end"},{type:"end_game",id:"end"}
]})
async function readyParty(clients,stage="game",flow=finishPlan()){
  for(const peer of clients) await peer.ready(stage)
  await clients[0].ready(stage,flow)
}
const move=(peer,x,y=1,z=0)=>peer.send({type:"playerUpdate",state:{},position:{x,y,z},rotation:0})
const portal=(id,x,players=2)=>({id,name:id,position:{x,y:0,z:0},width:6,depth:2,yaw:Math.PI/2,height:2,
  shape:"square",players,delay:0,visible:true,labelHeight:3})

test("conventional lobby with ten spawn slots starts at four, returns and resets the next round",async t=>{
  const {room,join,play}=fixture(t,{maxPlayersMode:"manual",maxPlayersManualValue:10,minPlayers:4,returnToLobby:true,returnDelay:0})
  play.lobby[0].capacity=10
  const players=[join(),join(),join()],a=players[0]
  await readyParty(players,"lobby",plan("waiting"))
  assert.equal(a.latest("playStatus").minimum,4)
  assert.equal(a.latest("playStatus").deadline,undefined)
  players.push(join())
  await players[3].ready("lobby")
  await delay(10)
  assert(players.every(p=>p.latest("playStage").stage==="game"))
  await readyParty(players)
  const day=room.days.get(a.roomId)
  const run=day.snapshot().run
  const race=a.latest("playStage").raceSession
  await a.send({type:"playerUpdate",state:{isAttacking:true},position:{x:0,y:1,z:0}})
  day.pulse("win",a.playerId,run,Date.now()+1)
  await delay(10)
  assert(players.every(p=>p.latest("playStage").stage==="lobby"))
  assert.equal(a.messages.filter(m=>m.action==="end_game").length,1)
  await readyParty(players,"lobby",plan("waiting"))
  await delay(10)
  await readyParty(players)
  const next=day.snapshot()
  assert.equal(next.run,run+2)
  assert.notEqual(a.latest("playStage").raceSession,race)
  assert.equal(room.getPlayer(a.roomId,a.playerId).state.isAttacking,false)
  assert.equal(next.status,"playing")
  assert.deepEqual(next.flow.heard,[])
  assert.deepEqual(next.flow.eliminated,[])
  day.pulse("win",a.playerId,run,Date.now()+1)
  assert.equal(day.snapshot().status,"playing")
})

test("automatic groups of four run in independent rooms and return without interrupting another group",async t=>{
  const {room,join}=fixture(t,{waitFull:true,matchmaking:"groups",lobbyLimit:9,returnToLobby:true,returnDelay:0})
  const players=Array.from({length:9},()=>join()), [a,b,c,d,e,f,g,h,i]=players
  const lobby=a.roomId
  await readyParty(players,"lobby",plan("wait"))
  await delay(20)
  const first=a.roomId,second=e.roomId
  assert.notEqual(first,second)
  assert.equal(room.getRoomSize(first),4)
  assert.equal(room.getRoomSize(second),4)
  assert.equal(room.getRoomSize(lobby),1)
  assert.equal(i.roomId,lobby)
  assert.match(join().latest("playDenied").reason,/lleno/)
  await readyParty([a,b,c,d])
  await readyParty([e,f,g,h])
  await a.send({type:"chat",text:"first only"})
  assert.equal(b.latest("chat").message,"first only")
  assert(!e.latest("chat"))
  assert(!i.latest("chat"))
  const token=h.ws.resumeToken
  h.leave()
  const resumed=join(token)
  assert.equal(resumed.roomId,second)
  await resumed.ready("game")
  const clock=room.days.get(second)
  const winner=room.days.get(first)
  winner.pulse("win",a.playerId,winner.snapshot().run,Date.now()+1)
  await delay(10)
  assert.equal(a.roomId,lobby)
  assert.equal(room.getRoomSize(lobby),5)
  assert(!room.days.has(first))
  assert.equal(clock.snapshot().status,"playing")
  assert(!resumed.latest("daySignal"))
  assert(!e.messages.some(m=>m.action==="end_game"))
  assert.equal(i.latest("playStatus").matches,1)
  for(const p of [...players,resumed])p.leave()
  assert.equal(room.sessions.size,0)
  assert.equal(room.days.size,0)
})

test("teleport queues are exclusive, cancel on exit, skip dead or absent players and only transfer their own party",async t=>{
  const {room,join,play}=fixture(t,{matchmaking:"portals",lobbyLimit:12,returnToLobby:true,returnDelay:0})
  play.portals=[portal("first",10),portal("second",20,3)]
  const a=join(),b=join(),c=join(),d=join(),lobby=a.roomId
  await readyParty([a,b,c,d],"lobby",plan("waiting"))
  const counts=()=>c.latest("playStatus").queues.map(q=>q.count)
  await move(a,10,1,2)
  await move(b,10,4)
  await move(c,12)
  assert.deepEqual(counts(),[1,0])
  const n=c.messages.filter(m=>m.type==="playStatus").length
  for(let i=0;i<20;i++) await move(a,10)
  assert.equal(c.messages.filter(m=>m.type==="playStatus").length,n)
  await move(b,10)
  assert(c.latest("playStatus").queues[0].deadline)
  await move(a,20)
  await delay(10)
  assert.equal(b.roomId,lobby)
  assert.deepEqual(counts(),[1,1])
  await move(d,20)
  d.leave()
  assert.deepEqual(counts(),[1,1])
  await a.send({type:"playerDied",cause:"fall"})
  assert.deepEqual(counts(),[1,0])
  await a.send({type:"playerRespawn"})
  await move(a,10)
  await delay(10)
  assert.notEqual(a.roomId,lobby)
  assert.equal(a.roomId,b.roomId)
  assert.equal(c.roomId,lobby)
  assert.deepEqual(counts(),[0,0])
  await a.ready("game")
  b.leave()
  assert.equal(a.roomId,lobby)
  await a.ready("lobby")
  assert.equal(room.sessions.size,1)
  assert.equal(room.days.get(lobby).snapshot().run,1)
})

test("portal data is separate from spawns, inherits 2 vs 2 defaults and allows custom groups",()=>{
  const map=roomMap({waitFull:true,countdown:7,matchmaking:"portals",lobbyLimit:24})
  map.lobby.objects.push(spawn("p",4,{spawnMode:"portal"}),spawn("q",10,{spawnMode:"portal",customPlayers:true,
    portalPlayers:2,customDelay:true,portalDelay:3,showSpawn:false}))
  const rules=roomRules(map)
  assert(validRules(rules))
  assert.equal(rules.lobby.length,1)
  assert.deepEqual(rules.portals.map(p=>[p.players,p.delay,p.visible]),[[4,7,true],[2,3,false]])
  assert(!validRules({...rules,portals:[{...rules.portals[0],players:100}]}))
})

test("a busy portal boards in entry order, promotes the next player and leaves excess players queued",async t=>{
  const {join,play}=fixture(t,{matchmaking:"portals",lobbyLimit:8})
  play.portals=[portal("p",10)]
  const a=join(),b=join(),c=join(),d=join(),lobby=a.roomId
  await readyParty([a,b,c,d],"lobby",plan("waiting"))
  for(const peer of [a,b,c,d]) await move(peer,10)
  const queue=()=>d.latest("playStatus").queues[0]
  assert.deepEqual(queue().boarding,[a.playerId,b.playerId])
  await move(a,0)
  assert.deepEqual(queue().boarding,[b.playerId,c.playerId])
  await delay(10)
  assert.equal(b.roomId,c.roomId)
  assert.notEqual(b.roomId,lobby)
  assert.equal(d.roomId,lobby)
  assert.equal(queue().count,1)
  assert.equal(queue().deadline,undefined)
  assert.equal(queue().boarding,undefined)
  assert(!validRules({...play,lobbyLimit:1}))
})
