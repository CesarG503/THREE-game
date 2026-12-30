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
  room.sessions.get(lobby).setScoring({mode:"first-to",koTarget:1})
  await readyParty(players,"lobby",plan("wait"))
  assert.equal(room.getMatchSnapshot(lobby),null)
  await delay(20)
  const first=a.roomId,second=e.roomId
  assert.notEqual(first,second)
  assert.equal(room.getRoomSize(first),4)
  assert.equal(room.getRoomSize(second),4)
  assert.equal(room.getRoomSize(lobby),1)
  assert.equal(room.playingOnMap("test"),9)
  assert.equal(i.roomId,lobby)
  assert.match(join().latest("playDenied").reason,/lleno/)
  await readyParty([a,b,c,d])
  await readyParty([e,f,g,h])
  assert.equal(room.recordMatchKill(first,a.playerId,b.playerId).winnerId,a.playerId)
  assert.deepEqual(room.getMatchSnapshot(second).scores,{})
  assert.equal(room.getMatchSnapshot(lobby),null)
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
  play.portals=[{...portal("p",10),lockFull:false}]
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

test("a full gate blocks first arrivals, lets members exit and releases a slot before dispatch",async t=>{
  const {room,join,play}=fixture(t,{matchmaking:"portals",lobbyLimit:12})
  play.portals=[{...portal("p",10),delay:10}]
  const a=join(),b=join(),c=join()
  await readyParty([a,b,c],"lobby",plan("waiting"))
  const queue=()=>c.latest("playStatus").queues[0]
  await move(c,7)
  await move(a,10)
  await move(b,10)
  await move(c,10)
  assert.equal(queue().count,2)
  assert.deepEqual(queue().boarding,[a.playerId,b.playerId])
  assert(c.latest("portalCorrection").position.x<9)
  assert.deepEqual(room.getPlayer(c.roomId,c.playerId).position,c.latest("portalCorrection").position)
  assert.deepEqual(b.latest("playerUpdate").position,c.latest("portalCorrection").position)
  await move(a,7)
  assert.equal(queue().deadline,undefined)
  await move(a,10)
  assert.deepEqual(queue().boarding,[b.playerId,a.playerId])
  b.leave()
  await move(c,10)
  assert.deepEqual(queue().boarding,[a.playerId,c.playerId])
  await move(a,10,1,8)
  assert.equal(queue().count,1)
})

test("portal sweep prevents tunneling and slides along rotated boxes and elliptical barriers",async()=>{
  const {clipPortal}=await vite.ssrLoadModule("/server/shared/portalCollision.ts")
  const {insidePortal}=await vite.ssrLoadModule("/server/shared/playRoom.ts")
  for(const shape of ["square","circle"])for(const yaw of [0,.7,Math.PI/2]){
    const p={...portal("door",0),shape,yaw}
    const at=(x,z,y=1)=>({x:x*Math.cos(yaw)+z*Math.sin(yaw),y,z:z*Math.cos(yaw)-x*Math.sin(yaw)})
    const wall=clipPortal(p,at(-6,0),at(6,0))
    assert(wall && !insidePortal(p,wall))
    assert(Math.abs(Math.hypot(wall.x,wall.z)-3)<.01)
    assert(!insidePortal(p,clipPortal(p,at(0,0),at(0,0))))
    assert(!insidePortal(p,clipPortal(p,at(0,-2),at(1,.1),.28)))
    assert.equal(clipPortal(p,at(-7,2),at(8,2)),undefined)
    assert.equal(clipPortal(p,at(0,0,4),at(1,0,4)),undefined)
  }
})

test("profiles share physical bases but assign independent roles, team counts and graphs, including resume",async t=>{
  const {gameForProfile}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {matchRules}=await vite.ssrLoadModule("/server/shared/playRoom.ts")
  const {join,room}=fixture(t)
  const template=(id,n)=>({id,name:id,distribution:"balanced",sequences:plan(id).blocks,
    slots:["a","b"].map(k=>({spawnId:"spawn"+k,role:id+k,team:id==="solo"?"":k,capacity:n}))})
  const map=roomMap({matchmaking:"portals",lobbyLimit:16,matchProfiles:[template("duel",1),template("pairs",2),template("solo",3)]})
  for(const [i,id] of ["duel","pairs","solo"].entries()){
    map.lobby.objects.push(spawn(id,-20-15*i,{spawnMode:"portal",profileId:id}))
  }
  const rules=roomRules(map,"v1")
  assert(validRules(rules))
  assert.deepEqual(rules.portals.map(p=>p.players),[2,4,6])
  assert(!validRules({...rules,portals:[{...rules.portals[0],players:4}]}))
  assert(!validRules({...rules,portals:[{...rules.portals[0],profileId:"missing"}]}))
  const peers=Array.from({length:12},()=>join(null,rules))
  await readyParty(peers,"lobby",plan("wait"))
  const groups=[peers.slice(0,2),peers.slice(2,6),peers.slice(6)]
  for(const [i,group] of groups.entries())for(const peer of group){
    await move(peer,20,1,9)
    await move(peer,-20-i*15,1,9)
    await move(peer,-20-i*15)
  }
  await delay(15)
  assert.equal(new Set(groups.map(g=>g[0].roomId)).size,3)
  for(const [i,group] of groups.entries()){
    const gate=rules.portals[i]
    const chosen=matchRules(rules,gate)
    const seats=[]
    for(const client of group){
      const stage=client.latest("playStage")
      assert.equal(stage.profileId,gate.profileId)
      assert.equal(stage.seat.role,gate.profileId+(seats.length%2?"b":"a"))
      assert.equal(stage.seat.team,i===2?"":seats.length%2?"b":"a")
      assert.equal(reserveSeat(chosen,"game",seats).spawn,stage.seat.spawn)
      seats.push(stage.seat)
    }
    const config=gameForProfile(map,gate.profileId).gameConfig
    await readyParty(group,"game",{...plan(gate.profileId),blocks:config.sequences})
    room.days.get(group[0].roomId).tick(Date.now()+2)
    for(const client of group)assert.equal(client.latest("daySignal").signal,gate.profileId)
  }
  const token=peers[1].ws.resumeToken
  peers[1].leave()
  const resumed=join(token,rules)
  assert.equal(resumed.latest("playStage").profileId,"duel")
  assert.equal(resumed.latest("playStage").seat.role,"duelb")
  map.objects[0].logicProperties.enabled=false
  assert.equal(roomRules(map).portals.length,0)
})

test("the authored duel, pairs and free-for-all presets finish on the last survivor or last living team",async t=>{
  const {createMatchProfile,gameForProfile}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {spawns}=await vite.ssrLoadModule("/src/client/platform/roomMaps.ts")
  for(const preset of ["duel","pairs","solo"]){
    const {room,join}=fixture(t)
    const map=roomMap({matchmaking:"portals",returnToLobby:true,returnDelay:0})
    map.gameConfig.experienceModes=[{id:"mode_elimination"}]
    map.gameConfig.sequences=[{type:"emit_signal",id:"play",signalName:"setup",next:"clock"},
      {type:"time_wait",id:"clock",duration:180},{type:"emit_signal",id:"start",signalName:"lights",playStart:true}]
    const manager={profiles:[],addProfile(name){return {id:name}}}
    const m=createMatchProfile(preset,map,spawns(map.objects),manager)
    assert.equal(m.activeExperienceModeId,"mode_elimination")
    map.gameConfig.serverSettings.matchProfiles=[m]
    map.lobby.objects.push(spawn("gate",0,{spawnMode:"portal",profileId:m.id}))
    const rules=roomRules(map,"v1")
    const peers=Array.from({length:rules.portals[0].players},()=>join(null,rules))
    const lobby=peers[0].roomId
    await readyParty(peers,"lobby",plan("wait"))
    for(const p of peers) await move(p,0)
    await delay(10)
    const session=room.days.get(peers[0].roomId)
    await readyParty(peers,"game",{...plan("play"),blocks:gameForProfile(map,m.id).gameConfig.sequences})
    const now=Date.now()+1
    session.tick(now)
    assert.deepEqual(session.snapshot(now).flow.heard.map(([s,n])=>[s,n]),[["setup",1],["lights",1],["inicio_"+preset,1]])
    assert.equal(session.snapshot(now).flow.threads.length,2)
    const out=preset==="solo"?peers.slice(1):peers.filter((_,i)=>i%2===1)
    for(const [i,p] of out.entries()){
      assert.equal(session.snapshot(now+i).status,"playing")
      await p.send({type:"playerDied",cause:"fall"})
      session.tick(now+i+1)
    }
    assert.equal(session.snapshot().status,"finished")
    await delay(10)
    assert(peers.every(p=>p.roomId===lobby))
    for(const p of peers)p.leave()
  }
})

test("spawn groups share coordinates across tabs and invalidate only portals whose bases moved",async()=>{
  const {createMatchProfile,spawnGroups,groupId}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {spawns}=await vite.ssrLoadModule("/src/client/platform/roomMaps.ts")
  const map=roomMap({matchmaking:"portals",spawnGroups:[{id:"east",name:"Este"}]})
  const s=map.gameConfig.serverSettings
  assert.deepEqual(spawnGroups(s).map(g=>g.id),["default","east"])
  for(let i=0;i<8;i++)map.objects.push(spawn(String(i),100+i,{spawnGroupId:"east",team:i<4?"Sol":"Luna",roleId:"mage",matchOnly:true}))
  const bases=spawns(map.objects,map.playerConfig.assignments)
  const build=(id,preset)=>createMatchProfile(preset,map,bases.filter(b=>groupId(b)===id),{})
  const classic=build("default","pairs"), small=build("east","pairs"), large=build("east","squads")
  delete classic.spawnGroupId
  s.matchProfiles=[classic,small,large]
  for(const p of s.matchProfiles)map.lobby.objects.push(spawn(p.id,0,{spawnMode:"portal",profileId:p.id}))
  const rules=roomRules(map)
  assert(validRules(rules))
  assert.equal(rules.limit,4)
  assert.deepEqual(rules.portals.map(p=>p.players),[4,4,8])
  assert.deepEqual(rules.profiles[1].game.map(b=>b.position.x),[100,101,104,105])
  assert.deepEqual(rules.profiles[2].game.map(b=>b.team),["Sol","Sol","Sol","Sol","Luna","Luna","Luna","Luna"])
  map.objects[2].pos.x=92
  assert.deepEqual(roomRules(map).profiles.map(p=>p.game[0].position.x),[-5,92,92])
  map.objects.at(-1).logicProperties.spawnGroupId="default"
  assert.deepEqual(roomRules(map).portals.map(p=>p.profileId),[classic.id,small.id])
  map.objects[2].logicProperties.enabled=false
  assert.deepEqual(roomRules(map).portals.map(p=>p.profileId),[classic.id])
})

test("editor room changes isolate players and chat, preserve project edits and support reconnecting in the lobby",async t=>{
  const room=new RoomManager(),router=new MessageRouter()
  registerHandlers(router)
  const join=(roomId,editingLobby=false,editor=true)=>{
    const messages=[]
    const ws={readyState:1,send:s=>messages.push(JSON.parse(s))}
    handleJoinRoom(ws,{type:"joinRoom",roomId,editor,editingLobby},room)
    t.after(()=>room.removePlayer(ws.roomId,ws.playerId))
    return {ws,messages,latest:type=>messages.findLast(m=>m.type===type),
      send:msg=>router.dispatch({room,ws,roomId:ws.roomId,playerId:ws.playerId},msg)}
  }
  const a=join("arena"),b=join("arena"),c=join("other")
  const position={x:4,y:2,z:3}
  await b.send({type:"editorSpace",space:"lobby",serial:1,position})
  assert.equal(a.latest("playerLeft").playerId,b.ws.playerId)
  assert.notEqual(b.ws.roomId,a.ws.roomId)
  assert.equal(b.latest("editorSpaceReady").serial,1)
  assert.deepEqual(b.latest("gameState").players.map(p=>p.id),[b.ws.playerId])
  const d=join("arena",true)
  assert.deepEqual(d.latest("gameState").players.map(p=>p.id),[b.ws.playerId])
  assert.deepEqual(d.latest("gameState").players[0].position,position)
  await b.send({type:"chat",text:"lobby"})
  await b.send({type:"playerUpdate",position,rotation:0,state:{}})
  assert.equal(d.latest("chat").message,"lobby")
  assert.equal(d.latest("playerUpdate").playerId,b.ws.playerId)
  assert.equal(a.latest("playerUpdate"),undefined)
  assert.equal(a.latest("chat"),undefined)
  await b.send({type:"editorPlace",data:spawn("gate",5)})
  assert.equal(a.latest("editorPlace").space,"lobby")
  assert.equal(c.latest("editorPlace"),undefined)
  await b.send({type:"editorSpace",space:"game",serial:2})
  assert.equal(b.ws.roomId,a.ws.roomId)
  assert.equal(d.latest("playerLeft").playerId,b.ws.playerId)
  assert.equal(a.latest("gameState").players[0].id,b.ws.playerId)
  const visitor=join("arena",false,false)
  await visitor.send({type:"editorSpace",space:"lobby",serial:1})
  assert.equal(visitor.ws.roomId,a.ws.roomId)
})

test("one per point routes eight players through three portals to disjoint sets of 2, 4 and 2",async t=>{
  const {spawns,createMatchProfile,gameForProfile}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {join}=fixture(t)
  const map=roomMap({matchmaking:"portals",lobbyLimit:16,countdown:0})
  const settings=map.gameConfig.serverSettings
  const destinations=[["s1","s2"],["s3","s4","s5","s6"],["s7","s8"]]
  map.objects=destinations.flatMap((ids,i)=>ids.map(uuid=>{
    const point=spawn("team"+i,10*Number(uuid[1]),{spawnGroupId:"group"+i,roleId:"role"+uuid,capacity:6,spawnMode:"point"})
    return {...point,uuid}
  }))
  settings.matchProfiles=destinations.map((ids,i)=>{
    const bases=spawns(map.objects).filter(b=>ids.includes(b.id))
    const profile=createMatchProfile("points",map,bases,{})
    map.lobby.objects.push(spawn("gate"+i,-12*(i+1),{spawnMode:"portal",profileId:profile.id}))
    return profile
  })
  const rules=roomRules(map,"v1")
  assert(validRules(rules))
  assert.deepEqual(rules.portals.map(p=>p.players),[2,4,2])
  const parties=destinations.map(ids=>ids.map(()=>join(null,rules)))
  await readyParty(parties.flat(),"lobby",plan("wait"))
  // Approach each entrance from the side so no path crosses a different full portal.
  for(const [i,party] of parties.entries())for(const client of party){
    await move(client,20,1,10)
    await move(client,-12*(i+1),1,10)
    await move(client,-12*(i+1))
  }
  await delay(15)
  assert.equal(new Set(parties.map(group=>group[0].roomId)).size,3)
  for(const [i,party] of parties.entries()){
    const profile=rules.portals[i].profileId
    const visible=gameForProfile(map,profile).objects
    assert.deepEqual(visible.map(o=>o.uuid),destinations[i])
    assert(visible.every(o=>o.logicProperties.capacity===1))
    for(const [j,client] of party.entries()){
      const {stage,seat,profileId}=client.latest("playStage")
      assert.equal(stage,"game")
      assert.equal(profileId,profile)
      assert.equal(client.roomId,party[0].roomId)
      assert.equal(seat.spawn,destinations[i][j])
      assert.equal(seat.position.x,visible[j].pos.x)
      assert.equal(seat.role,"role"+seat.spawn)
      assert.equal(seat.team,"team"+i)
    }
  }
  // Automatic groups follow changes on the next publication. Empty ones
  // cannot accidentally send players to an unrelated point.
  map.objects[2].logicProperties.spawnGroupId="group0"
  map.objects[6].logicProperties.enabled=false
  map.objects[7].logicProperties.isDefault=true
  assert.deepEqual(roomRules(map).portals.map(p=>p.players),[3,3])
  assert.deepEqual(gameForProfile(map,rules.portals[0].profileId).objects.map(o=>o.uuid),["s1","s2","s3"])
})

test("versus presets prefer two different authored roles, with per-mode seats and original team data",async()=>{
  const {createMatchProfile,spawns,gameForProfile,teamSlots}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const map=roomMap({matchmaking:"portals"})
  map.objects=[
    spawn("reserve",0,{roleId:"yellow",isDefault:true}),
    spawn("off",0,{roleId:"yellow",enabled:false}),
    spawn("first",10,{roleId:"blue",team:"Mar",capacity:7}),
    spawn("same",20,{roleId:"blue",team:"Sol"}),
    spawn("third",30,{team:"Sol",capacity:5})
  ]
  map.playerConfig.assignments.teamProfiles.Sol="gold"
  const manager={profiles:[{id:"blue",name:"Azul"},{id:"gold",name:"Ámbar"},{id:"yellow",name:"Oro"}]}
  const original=structuredClone(map.objects)
  for(const [preset,size] of [["duel",1],["pairs",2],["squads",4]]){
    const profile=createMatchProfile(preset,map,spawns(map.objects,map.playerConfig.assignments),manager)
    assert.deepEqual(profile.slots,[
      {spawnId:"spawnfirst",team:"Mar",role:"blue",capacity:size},
      {spawnId:"spawnthird",team:"Sol",role:"gold",capacity:size}
    ])
    map.gameConfig.serverSettings.matchProfiles=[profile]
    const game=gameForProfile(map,profile.id)
    assert.deepEqual(game.objects.map(o=>o.logicProperties.roleId),["blue","gold"])
    assert.deepEqual(game.objects.map(o=>o.logicProperties.capacity),[size,size])
    assert.deepEqual(map.objects,original)
  }
  const duplicate=spawns(["Azul","Azul","Ámbar","Ámbar"].map((team,i)=>spawn(String(i),i,{roleId:"blue",team})))
  assert.deepEqual(teamSlots(duplicate,2,manager).map(s=>[s.spawnId,s.role,s.capacity]),[
    ["spawn0","blue",2],["spawn2","gold",2]
  ])
  assert.deepEqual(duplicate.map(s=>s.role),["blue","blue","blue","blue"])
})

test("one H folder binds a bike, respects area seats and keeps the authored transform when parked",async()=>{
  const {vehicleBindings,vehicleData}=await vite.ssrLoadModule("/src/client/platform/spawnVehicles.ts")
  const s=spawn("zone",15,{vehicleSeated:true,scatter:"grid"})
  const bike={type:"motorbike",uuid:"moto",pos:{x:20,y:.7,z:-4},rot:{x:0,y:1,z:0},originalScale:{x:1,y:1.3,z:2}}
  const map={objects:[s,bike],hierarchy:[{id:s.uuid,parentId:"pair"},{id:bike.uuid,parentId:"pair"}]}
  const original=structuredClone(bike)
  assert.equal(vehicleBindings(map).get(s.uuid).bike,bike)
  const r=roomRules({...roomMap(),...map})
  assert.equal(r.game[0].vehicle,bike.uuid)
  const a=reserveSeat(r,"game",[]),b=reserveSeat(r,"game",[a])
  const x=vehicleData(s,bike,a),y=vehicleData(s,bike,b)
  assert.notEqual(x.uuid,y.uuid)
  assert.notDeepEqual(x.pos,y.pos)
  assert.equal(x.pos.x,a.position.x)
  assert.equal(y.pos.z,b.position.z)
  assert.equal(y.rot.y,s.rot.y)
  s.logicProperties.vehicleAtSpawn=false
  assert.deepEqual(vehicleData(s,bike,a).pos,bike.pos)
  s.logicProperties.vehicleAtSpawn=true
  s.logicProperties.vehicleSeated=false
  assert.deepEqual(vehicleData(s,bike,a).pos,bike.pos)
  assert.deepEqual(bike,original)
  map.hierarchy[1].parentId=null
  assert.equal(vehicleBindings(map).size,0)
})

test("occupied vehicle seats have one transition roster, late parking snapshots, removal and reconnect",async t=>{
  const {join}=fixture(t)
  const map=roomMap({allowLateJoin:true,distribution:"ordered"})
  map.objects[0].parentId="pair"
  map.objects.push({type:"motorbike",uuid:"bike",parentId:"pair"})
  const rules=roomRules(map,"v1")
  assert(validRules(rules))
  const a=join(null,rules),b=join(null,rules)
  assert.equal(a.latest("spawnVehicles"),undefined)
  assert.equal(a.latest("playStage").vehicles,undefined)
  await readyParty([a,b],"lobby",plan("wait"))
  await delay(10)
  assert.equal(a.latest("playStage").stage,"game")
  for(const client of [a,b]){
    assert.equal(client.messages.filter(m=>m.type==="spawnVehicles").length,1)
    assert.deepEqual(client.latest("spawnVehicles").places.map(p=>p.slot),[0,1])
  }
  await readyParty([a,b],"game",plan("run"))
  const pose={position:{x:8,y:2,z:3},rotation:[0,0,0,1],fuel:32,durability:90}
  await a.send({type:"playerAction",actionType:"motorbikePark",data:{uuid:"bike",...pose}})
  const c=join(null,rules)
  assert.deepEqual(c.latest("playStage").vehicles[0].pose,pose)
  assert.equal(c.latest("playStage").vehicles.length,2)
  const resumeToken=a.ws.resumeToken
  a.leave()
  assert.equal(b.latest("spawnVehicles").remove,true)
  const d=join(resumeToken,rules)
  assert.deepEqual(d.latest("playStage").vehicles.find(p=>p.slot===0).pose,pose)
  assert.equal(b.latest("spawnVehicles").places[0].slot,0)
})

test("portal teams freeze at departure, prioritize the current side and never overbook or restart on swaps",async t=>{
  const {join}=fixture(t)
  const map=roomMap({matchmaking:"portals",waitFull:true,lobbyLimit:12,countdown:1})
  map.playerConfig.profiles=[{id:"knight",name:"Sol",color:"#ff4422"},{id:"mage",name:"Mar",teamColor:"#3366ff"}]
  map.lobby.objects.push(spawn("gate",10,{spawnMode:"portal",teamSelection:true}))
  const rules=roomRules(map,"v1")
  const gate=rules.portals[0]
  assert(validRules(rules))
  assert.deepEqual(gate.sides.map(s=>[s.color,s.capacity]),[["#ff4422",2],["#3366ff",2]])
  for(const patch of [{weight:0},{depth:200},{capacity:3},{id:"role:foreign"},{color:"red"}]){
    const invalid=structuredClone(rules)
    Object.assign(invalid.portals[0].sides[0],patch)
    assert(!validRules(invalid))
  }
  const peers=Array.from({length:5},()=>join(null,rules))
  const [a,b,c,d,out]=peers
  await readyParty(peers,"lobby",plan("lobby"))
  const status=()=>out.latest("playStatus").queues[0]
  for(const peer of [a,b,c])await move(peer,10,1,2)
  await move(d,10,1,-2)
  const deadline=status().deadline
  assert(deadline)
  assert.deepEqual(status().claims,[0,0,-1,1])
  await move(out,10,1,1)
  assert.equal(status().count,4)
  assert(out.latest("portalCorrection"))
  await move(a,10,1,-2)
  assert.deepEqual(status().claims,[1,0,0,1])
  await move(a,10,1,2)
  assert.deepEqual(status().claims,[-1,0,0,1])
  assert.equal(status().deadline,deadline)
  const broadcasts=out.messages.length
  for(let i=0;i<10;i++)await move(c,10,1,1+i*.01)
  assert.equal(out.messages.filter(m=>m.type==="playStatus").length,out.messages.slice(0,broadcasts).filter(m=>m.type==="playStatus").length)
  await move(c,15)
  assert.equal(status().deadline,undefined)
  assert.equal(status().count,3)
  await move(c,10,1,2)
  assert.deepEqual(status().claims,[0,0,1,-1])
  await delay(1060)
  const seats=[a,b,c,d].map(c=>c.latest("playStage").seat)
  assert.deepEqual(seats.map(s=>s.role),["knight","knight","mage","mage"])
  assert.equal(new Set(seats.map(s=>s.spawn+":"+s.slot)).size,4)
  assert.equal(out.latest("playStage").stage,"lobby")
})

test("three role-only strips respect depth, local rotation, custom widths and exclusive claims",async t=>{
  const {join}=fixture(t)
  const map=roomMap({matchmaking:"portals",minPlayers:3,lobbyLimit:8})
  map.objects=["r","g","b"].map((roleId,i)=>spawn(roleId,i,{team:"",capacity:1,roleId}))
  map.lobby.objects.push(spawn("gate",10,{spawnMode:"portal",teamSelection:true,
    teamSizes:[{id:"role:g",weight:100,depth:50}]}))
  const rules=roomRules(map,"v1")
  assert(validRules(rules))
  const [a,b,c]=[1,2,3].map(()=>join(null,rules))
  await readyParty([a,b,c],"lobby",plan("lobby"))
  await move(a,11.5,1,-1.8)
  assert.deepEqual(b.latest("playStatus").queues[0].claims,[-1])
  await move(a,10,1,-1.8)
  await move(b,10,1,-3)
  await move(c,10,1,3)
  await delay(20)
  assert.deepEqual([a,b,c].map(p=>p.latest("playStage").seat.role),["g","b","r"])
})

test("solo race, team race and combat templates bind to the selected group without mutating the original road",async()=>{
  const {gameForProfile,createMatchProfile,spawns,matchPresets}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {validPlan}=await vite.ssrLoadModule("/server/game/RoomDayCycle.ts")
  const map=roomMap({matchmaking:"portals"})
  const manager={profiles:[{id:"knight",name:"Sol"},{id:"mage",name:"Mar"}]}
  const roads=["A","B"].map(uuid=>({uuid,type:"road_track",logicProperties:{name:uuid,points:[{x:0,y:0,z:0},{x:12,y:0,z:0}]}}))
  map.objects.push(...roads,spawn("other",0,{spawnGroupId:"elsewhere"}))
  const original=structuredClone(map.objects)
  const bases=spawns(map.objects,map.playerConfig.assignments)
  const profiles=map.gameConfig.serverSettings.matchProfiles=[]
  for(const preset of Object.keys(matchPresets)){
    const m=createMatchProfile(preset,map,bases,manager,"B")
    profiles.push(m)
    assert(validPlan({...plan(preset),blocks:m.sequences}),preset)
    if(matchPresets[preset][3])assert.equal(m.slots.reduce((n,s)=>n+s.capacity,0),matchPresets[preset][3])
    assert(!m.slots.some(s=>s.spawnId==="spawnother"))
    if(["single","race","relay"].includes(preset)){
      assert.equal(m.sequences[0].signalName,"raceStart:road:B")
      assert.equal(m.sequences[1].listen,(preset==="relay"?"teamAll:":"win:")+"road:B")
      const loaded=gameForProfile(map,m.id)
      assert.equal(loaded.objects.find(o=>o.uuid==="B").logicProperties.checkpoints.lapsToWin,1)
      assert.equal(loaded.objects.find(o=>o.uuid==="A").logicProperties.checkpoints,undefined)
    }
  }
  assert.deepEqual(map.objects,original)
  const one=profiles.find(m=>m.preset==="single")
  map.lobby.objects.push(spawn("gate",10,{spawnMode:"portal",profileId:one.id}))
  assert.equal(roomRules(map).portals[0].players,1)
  map.objects=map.objects.filter(o=>o.uuid!=="B")
  assert.equal(roomRules(map).portals.length,0)
})

test("profile flows inherit live starts and links, keeping only per-field overrides across reloads",async()=>{
  const {createMatchProfile,spawns,gameForProfile}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const {profileFlow,saveProfileFlow}=await vite.ssrLoadModule("/src/client/platform/profileFlow.ts")
  const {flowGraph}=await vite.ssrLoadModule("/server/shared/flowGraph.ts")
  const {validPlan}=await vite.ssrLoadModule("/server/game/RoomDayCycle.ts")
  const map=roomMap()
  const main=map.gameConfig.sequences=[
    {type:"emit_signal",id:"play",signalName:"open",next:"clock"},
    {type:"time_wait",id:"clock",duration:10,intervalSignals:[{time:5,signal:"alarm"}]},
    {type:"emit_signal",id:"lights",signalName:"on",playStart:true},
    {type:"end_game",id:"end"}
  ]
  const bases=spawns(map.objects,map.playerConfig.assignments)
  const profiles=map.gameConfig.serverSettings.matchProfiles=["pairs","duel","points","copy"].map(p=>createMatchProfile(p,map,bases,{}))
  const [a,b]=profiles
  const original=structuredClone(map)
  const view=p=>gameForProfile(map,p.id).gameConfig.sequences
  const blocks=view(a)
  const {starts,reachable,ids}=flowGraph(blocks)
  assert.deepEqual(starts,[0,2,4])
  assert(!reachable.has(3))
  assert.equal(ids.size,7)
  assert.equal(blocks[5].next,blocks[6].id)
  assert.equal(blocks[4].signalName,"inicio_pairs")
  assert(validPlan({...plan("variant"),blocks}))
  blocks[1].intervalSignals[0].time=2
  blocks[5].compare="=="
  assert.deepEqual(map,original)
  saveProfileFlow(main,a,blocks)
  assert.equal(a.sequences.length,3)
  assert.deepEqual(Object.keys(a.flowEdits.patches[0].set),["intervalSignals"])
  main[1].duration=60
  main.push({type:"emit_signal",id:"new",signalName:"new",playStart:true})
  for(const p of profiles) {
    const data=JSON.parse(JSON.stringify(map))
    const graph=gameForProfile(data,p.id).gameConfig.sequences
    assert.equal(graph[1].duration,60)
    assert.equal(graph[1].intervalSignals[0].time,p===a?2:5)
    assert.equal(graph.filter(n=>n.signalName==="new").length,1)
    assert.equal(graph.length,p===a || p===b?8:5)
    assert.equal(graph.find(n=>n.id==="victory")?.compare,p===a?"==":p===b?"<=":undefined)
  }
  const resolved=profileFlow(main,a)
  saveProfileFlow(main,a,resolved.blocks.filter(b=>!resolved.victoryIds.has(b.id) && b.id!=="lights"))
  assert.deepEqual(view(a).map(b=>b.id),["play","clock","end","new"])
  assert.deepEqual(flowGraph(view(a)).starts,[0,3])
  assert.deepEqual(view(b).slice(0,5).map(b=>b.id),main.map(b=>b.id))
  assert.equal(gameForProfile(map),map)
})

test("profile migration separates legacy lists, deduplicates snapshots and redirects local query references",async()=>{
  const {profileFlow,saveProfileFlow}=await vite.ssrLoadModule("/src/client/platform/profileFlow.ts")
  const {flowGraph}=await vite.ssrLoadModule("/server/shared/flowGraph.ts")
  const main=[{type:"emit_signal",signalName:"go"},{type:"time_wait",duration:30}]
  const child={sequences:[{type:"emit_signal",signalName:"custom"},{type:"time_wait",duration:5}]}
  const {blocks}=profileFlow(main,child)
  assert.deepEqual(flowGraph(blocks).starts,[0,2])
  assert.equal(blocks[0].next,blocks[1].id)
  assert.equal(blocks[1].next,null)
  assert.equal(blocks[2].next,blocks[3].id)
  const old={onePerPoint:true,sequences:structuredClone(main)}
  assert.equal(profileFlow(main,old).blocks.length,2)
  saveProfileFlow(main,old,profileFlow(main,old).blocks)
  main[1].duration=22
  assert.equal(profileFlow(main,old).blocks[1].duration,22)
  const extra={sequences:[{type:"query",id:"0",query:{source:"paint",id:"0"},next:"1"},
    {type:"condition",condition:"query",id:"1",queryId:"0",alternate:"0"}]}
  const composed=profileFlow(main,extra).blocks
  assert.equal(composed[3].queryId,composed[2].id)
  assert.equal(composed[3].alternate,composed[2].id)
  assert.equal(composed[2].query.id,"0")
  composed[1].next=composed[2].id
  delete composed[2].playStart
  saveProfileFlow(main,extra,composed)
  assert.deepEqual(flowGraph(profileFlow(main,extra).blocks).starts,[0])
  assert.equal(profileFlow(main,extra).blocks[1].next,composed[2].id)
})

test("an automatic race starts once with the variant finish rule, and default elimination adapts to roster changes",async()=>{
  const {profileFlow,saveProfileFlow}=await vite.ssrLoadModule("/src/client/platform/profileFlow.ts")
  const {createMatchProfile,spawns,raceSequence}=await vite.ssrLoadModule("/src/client/platform/matchProfiles.ts")
  const map=roomMap()
  const main=map.gameConfig.sequences=raceSequence("A",false)
  main.push({id:"init",type:"emit_signal",signalName:"lights",playStart:true})
  map.objects.push({type:"road_track",uuid:"A",logicProperties:{points:[{},{}]}})
  const bases=spawns(map.objects,map.playerConfig.assignments)
  const relay=createMatchProfile("relay",map,bases,{})
  const combined=profileFlow(main,relay).blocks
  assert.equal(combined.filter(b=>b.signalName==="raceStart:road:A").length,1)
  assert.equal(combined.filter(b=>b.listen==="teamAll:road:A").length,1)
  assert(!combined.some(b=>b.listen==="win:road:A"))
  assert.equal(combined[0].id,"init")
  const duel=createMatchProfile("duel",map,bases,{})
  const rival=duel.slots.pop()
  const check=()=>profileFlow([],duel).blocks[1]
  assert.equal(check().count,0)
  assert.equal(check().minContenders,1)
  saveProfileFlow([],duel,profileFlow([],duel).blocks)
  duel.slots.push(rival)
  assert.equal(check().metric,"aliveTeams")
  assert.equal(check().count,1)
  rival.team=duel.slots[0].team
  assert.equal(check().metric,"alive")
  duel.sequences[1].compare="!="
  assert.equal(check().compare,"!=")
  assert.equal(check().metric,"aliveTeams")
})

test('Play accepts one to twelve loadout slots, including Eco del reloj, the new arts, RIFT and the original five-slot sword',()=>{
 const rules=roomRules(roomMap(),'v1')
 for(const count of [0,1,2,3,4,5,6,7,8,9,10,11,12,13]){
   const swordKits=[{role:'knight',slot:0,kit:{slots:Array(count).fill(null)}}]
   assert.equal(validRules({...rules,swordKits}), count>=1&&count<=12)
 }
})
