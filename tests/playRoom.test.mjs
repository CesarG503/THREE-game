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
    const {roomId,playerId}=ws
    const send=msg=>router.dispatch({room,ws,roomId,playerId},msg)
    const client={messages,ws,playerId,roomId,send,
      latest:type=>messages.filter(m=>m.type===type).at(-1),
      ready:(stage,plan)=>send({type:"stageReady",stage,plan}),
      leave:()=>{if(active.delete(client)) room.removePlayer(roomId,playerId)}}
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
