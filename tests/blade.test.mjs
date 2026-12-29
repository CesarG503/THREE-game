import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}})
after(()=>vite.close())
const load=n=>vite.ssrLoadModule('/'+n+'.ts')
const {sampleImpact,impactPresets,impactStyles,ImpactClock}=await load('src/client/combat/ImpactFrames')
const {bladeAction,hasBlade,moveBlade}=await load('server/handlers/BladeCombat')
const {CombatTracker}=await load('server/game/CombatTracker')
const {SWORD_ID,nextCombo,inReach,skillKit,bladeClock,advanceBlade,timingAt,guarding,waveTime,RUN_MS,barrageBlocked,BARRAGE}=await load('server/shared/sword')
test('impact beats skip stale flashes and follow speed independently of the gameplay clock',()=>{
 assert.equal(Object.keys(impactStyles).length,6)
 assert.deepEqual(new Set(Object.values(impactPresets).flatMap(p=>p.beats.map(b=>b.style))),new Set(Object.keys(impactStyles)))
 assert.equal(sampleImpact(impactPresets.counter,0).beat.style,'negative')
 assert.equal(sampleImpact(impactPresets.counter,20).beat.style,'red')
 assert.equal(sampleImpact(impactPresets.counter,20,.5).beat.style,'negative')
 assert.equal(sampleImpact(impactPresets.counter,80,2),undefined)
 for(const p of Object.values(impactPresets))assert.equal(sampleImpact(p,1000),undefined)
})
test('sword equipment is cloneable, normalized, and survives network and starting inventory serialization',async()=>{
 const {SwordItem}=await load('src/client/items/SwordItem')
 const {createItemFromNetworkData,serializeItemForNetwork}=await load('src/client/items/ItemNetworkSerializer')
 const {itemTemplate,startingItem}=await load('src/client/items/InitialInventory')
 const item=new SwordItem({speed:42,stop:-20,style:'red',ink:'#abcdef',primary:'oops'})
 assert.equal(item.blade.stop,0)
 assert.equal(item.blade.speed,2)
 assert.equal(item.blade.primary,undefined)
 const data=serializeItemForNetwork(item)
 assert.ok(startingItem(item))
 assert.equal(createItemFromNetworkData(data).uid,item.uid)
 const equipped=createItemFromNetworkData(itemTemplate(item))
 assert.notEqual(equipped.uid,item.uid)
 assert.deepEqual(equipped.blade,item.blade)
 assert.notEqual(equipped.clone().blade,equipped.blade)
 assert.ok(item.getEquipMesh().getObjectByName('astralGlow'))
})
function fight(){
 const events=[],players=new Map(),ws={editor:true}
 for(const [id,x,z] of [['a',0,0],['b',0,-2],['c',0,2],['d',0,-10],['e',1,-3]])
   players.set(id,{position:{x,y:0,z},state:{equippedWeapon:SWORD_ID}})
 const room={combat:new CombatTracker(),sessions:new Map(),getPlayer:(_,id)=>players.get(id),getSocket:(_,id)=>players.has(id)?ws:null,broadcast:(_,event)=>events.push(event)}
 const ctx={ws,roomId:'arena',playerId:'a',room}
 const swing=(move,t,dx=0)=>bladeAction(ctx,false,{move,dx,dz:-1,damage:99999},t)
 const hit=(id,t,targets)=>bladeAction(ctx,true,{id,targets,damage:99999},t)
 return {ctx,swing,hit,events,players}
}
test('only a timely, unique hit inside the server cone applies damage and registers kill credit',()=>{
 const {swing,hit,events,ctx}=fight()
 swing('cut',1000)
 const {id}=events[0]
 hit(id,1010,['b'])
 hit('bad',1110,['b'])
 assert.equal(events.length,1)
 hit(id,1130,['a','b','b','c','d','e'])
 hit(id,1131,['b'])
 assert.deepEqual(events.slice(1).map(e=>[e.victim,e.damage]),[['b',18],['e',18]])
 assert.equal(ctx.room.combat.recordHit('arena','b',{projectileId:id,damage:18}).reason,'duplicate_hit')
 assert.equal(ctx.room.combat.recordDeath('arena','b',{cause:'damage',projectileId:id},{},()=>true).killerId,'a')
})
test('combos expire and cannot bypass recovery, blockers, room membership or rain cooldown',()=>{
 const {swing,events,hit,ctx,players}=fight()
 players.get('a').state.equippedWeapon=null
 swing('cut',500);players.get('a').state.equippedWeapon=SWORD_ID
 ctx.ws.matchHidden=true;swing('cut',600);ctx.ws.matchHidden=false
 swing('cut',700,NaN)
 swing('cut',1000);swing('cut',1100);swing('cut',1320);swing('cut',1640)
 assert.deepEqual(events.map(e=>e.step),[1,2,3])
 assert.equal(nextCombo(1000,1,2000),1)
 assert.equal(nextCombo(1000,3,1300),1)
 swing('dash',2300);swing('dash',2800)
 swing('rain',3000);swing('rain',4700)
 assert.equal(events.length,5)
 assert.ok(inReach(events[4],players.get('c').position))
 hit(events[4].id,5390,['b','c','d','e'])
 assert.deepEqual(events.slice(5).map(e=>e.victim),['b','c','e'])
 swing('cut',5800);ctx.roomId='other'
 hit(events.at(-1).id,5930,['b'])
 assert.equal(events.at(-1).type,'bladeCue')
})


test('Play authorizes the sword by role and recognizes the next holder after pickup',()=>{
 const room={stage:'game',rules:{swordRoles:['knight']},seats:new Map([['a',{role:'knight'}],['b',{role:'archer'}]]),isReady:()=>true}
 assert.ok(hasBlade(room,'a','blade-1'))
 assert.equal(hasBlade(room,'b','blade-1'),false)
 moveBlade(room,'blade-1','')
 assert.equal(hasBlade(room,'a','blade-1'),false)
 moveBlade(room,'blade-1','b')
 assert.ok(hasBlade(room,'b','blade-1'))
 assert.equal(hasBlade(room,'a','blade-1'),false)
 room.stage='lobby'
 assert.equal(hasBlade(room,'b','blade-1'),false)
})

test('presentation starts on the first draw and a slow render cannot swallow the impact',()=>{
  const clock=new ImpactClock()
  const samples=[380,550,620,710,840,930].map(t=>clock.sample(impactPresets.strike,t)?.beat.style)
  assert.deepEqual(samples,['manga','manga','manga','ink','ink',undefined])
  const seq=new ImpactClock()
  assert.equal(seq.sample(impactPresets.counter,500).beat.style,'negative')
  assert.equal(seq.sample(impactPresets.counter,580).beat.style,'red')
  assert.equal(seq.sample(impactPresets.counter,2000),undefined)
})
test('four socket loadouts are independent and survive inventory copies',async()=>{
  const {SwordItem}=await load('src/client/items/SwordItem')
  const {itemTemplate}=await load('src/client/items/InitialInventory')
  const {createItemFromNetworkData}=await load('src/client/items/ItemNetworkSerializer')
  const item=new SwordItem()
  item.blade.slots[2]={skill:'heavy',mode:'require'}
  item.blade.rhythm.passMs=1340
  const copy=createItemFromNetworkData(itemTemplate(item))
  assert.deepEqual(copy.blade,item.blade)
  copy.blade.slots[1].mode='off'
  assert.equal(item.blade.slots[1].mode,'bonus')
  const kit=skillKit({slots:[{skill:'rain'},{skill:'rain'},null,{skill:'bad'}],rhythm:{passMs:-3,good:5000}})
  assert.deepEqual(kit.slots.map(i=>i.skill),['rain',null,null,null])
  assert.equal(kit.rhythm.passMs,400)
  assert.equal(kit.rhythm.good,250)
})
test('rhythm goes both ways, rewards the center, penalizes spam, and supports gated abilities',()=>{
  const kit=skillKit(),c=bladeClock()
  assert.deepEqual([0,500,1000,1500,2000].map(t=>timingAt(t,kit.rhythm).x),[0,.5,1,.5,0])
  assert.equal(advanceBlade(c,kit,'cut',0).factor,1)
  assert.equal(advanceBlade(c,kit,'cut',310).factor,.65)
  assert.equal(advanceBlade(c,kit,'cut',810).factor,1.5)
  kit.slots[3].mode='require'
  assert.equal(advanceBlade(c,kit,'rain',1400).kind,'focus')
  assert.equal(advanceBlade(c,kit,'rain',1600).kind,'miss')
  assert.equal(advanceBlade(c,kit,'rain',2000).kind,'focus')
  assert.equal(advanceBlade(c,kit,'rain',2500).kind,'cast')
  assert.equal(advanceBlade(c,kit,'heavy',5000),undefined)
  assert.equal(advanceBlade(c,kit,'dash',5100).kind,'cast')
  assert.equal(c.ready.dash,5100+RUN_MS+3200)
  assert.equal(advanceBlade(c,kit,'dash',5100+RUN_MS),undefined)
})
test('a three second guard is consumed by one release, including misses and timeout',()=>{
  const kit=skillKit(),c=bladeClock()
  assert.equal(advanceBlade(c,kit,'barrage',0),undefined)
  advanceBlade(c,kit,'guard',1000)
  assert.equal(guarding(c,3999),true)
  assert.equal(guarding(c,4000),false)
  assert.equal(advanceBlade(c,kit,'barrage',4000),undefined)
  kit.slots[1].mode='require'
  advanceBlade(c,kit,'guard',6500)
  assert.equal(advanceBlade(c,kit,'barrage',6590).kind,'miss')
  assert.equal(guarding(c,6600),false)
  assert.equal(advanceBlade(c,kit,'barrage',7000),undefined)
})
test('barrage validates the front lane, distance, flight time, and each of eight contacts once',async()=>{
 const {ctx,players,events,swing}=fight()
 ctx.room.getRoomPlayers=()=>Array.from(players.keys(),id=>({id}))
 const now=Date.now()
 const cast=(t,clearance)=>bladeAction(ctx,false,{move:'barrage',dx:0,dz:-1,clearance},t)
 const distances=Array(BARRAGE.lanes).fill(19)
 distances[1]=1
 cast(now-800,distances)
 assert.equal(events.length,0)
 swing('guard',now-500)
 cast(now,[-1])
 assert.equal(events.length,1)
 cast(now,distances)
 const cue=events.at(-1)
 assert.equal(cue.grade,'good')
 assert.equal(cue.factor,1.5)
 assert.equal(barrageBlocked(cue,players.get('e').position,distances),true)
 assert.ok(waveTime(cue,players.get('b').position,0)<waveTime(cue,players.get('d').position,0))
 // Clients cannot report additional wave damage.
 bladeAction(ctx,true,{id:cue.id,wave:0,targets:['b','d']},now+215)
 assert.equal(events.length,2)
 await new Promise(r=>setTimeout(r,1480))
 const hits=events.filter(e=>e.type==='bladeHit')
 assert.equal(hits.length,16)
 for(const [victim,damage] of [['b',14],['d',11]]){
   const received=hits.filter(e=>e.victim===victim)
   assert.deepEqual(received.map(e=>e.wave),[0,1,2,3,4,5,6,7])
   assert.ok(received.every(e=>e.damage===damage))
 }
})
test('a defending player receives reduced sword damage once, and play ignores a client-supplied kit',()=>{
 const {ctx,events,swing,hit}=fight()
 const target={editor:true}
 ctx.room.getSocket=(_,id)=>id==='b'?target:ctx.ws
 bladeAction({...ctx,ws:target,playerId:'b'},false,{move:'guard',dx:0,dz:1},100)
 swing('cut',500)
 hit(events.at(-1).id,640,['b'])
 assert.equal(events.at(-1).blocked,true)
 assert.equal(events.at(-1).damage,4)
 const kit=skillKit()
 kit.slots[0].skill=null
 ctx.room.sessions.set('arena',{stage:'game',rules:{swordRoles:['knight'],swordKits:[{role:'knight',slot:3,kit}]},seats:new Map([['a',{role:'knight'}]]),isReady:()=>true})
 const before=events.length
 bladeAction(ctx,false,{move:'cut',dx:0,dz:-1,slot:3,uid:'sword',kit:skillKit()},2200)
 assert.equal(events.length,before)
 bladeAction(ctx,false,{move:'guard',dx:0,dz:-1,slot:3,uid:'sword',kit:skillKit()},2300)
 assert.equal(events.length,before+1)
})

test('custom kit bounds controls, keeps old swords intact and chains without bypassing an individual cooldown',async()=>{
 const {SwordItem}=await load('src/client/items/SwordItem')
 const old=skillKit()
 assert.equal(new SwordItem(old).blade.slots.length,4)
 const kit=new SwordItem().blade
 assert.equal(kit.slots[4].skill,'vortex')
 assert.equal(kit.keys[4],'KeyV')
 kit.tuning.cut.damage=120
 kit.tuning.dash.cooldown=150
 const clock=bladeClock()
 assert.equal(advanceBlade(clock,kit,'dash',1000).kind,'cast')
 assert.equal(clock.ready.dash,1000+RUN_MS+4800)
 assert.equal(advanceBlade(clock,kit,'cut',1050),undefined)
 assert.equal(advanceBlade(clock,kit,'cut',1200).factor,1.2)
 assert.equal(advanceBlade(clock,kit,'dash',1600),undefined)
 assert.equal(advanceBlade(clock,kit,'cut',1700).step,2)
 assert.equal(clock.runUntil,1000+RUN_MS)
 const invalid=skillKit({slots:Array(15).fill({skill:'vortex'}),keys:['KeyQ','KeyQ','Escape','KeyW','WheelDown','Mouse3'],vortexRadius:900})
 assert.equal(invalid.slots.length,6)
 assert.equal(new Set(invalid.keys).size,6)
 assert.equal(invalid.keys.includes('KeyW'),false)
 assert.equal(invalid.keys.includes('Escape'),false)
 assert.equal(invalid.slots.filter(s=>s.skill).length,1)
 assert.equal(invalid.vortexRadius,16)
 assert.equal(skillKit({slots:[{skill:'dash'}]}).slots.length,1)
})

test('server keeps an outstanding rain contact while a different attack starts and applies a single guard recoil',()=>{
 const {ctx,events,hit}=fight(),kit=skillKit()
 kit.tuning.rain.chain=true
 const start=(move,now)=>bladeAction(ctx,false,{move,kit,dx:0,dz:-1},now)
 start('rain',1000)
 const rain=events.at(-1)
 start('cut',1750)
 const cut=events.at(-1)
 assert.equal(cut.move,'cut')
 hit(rain.id,1760,['b'])
 hit(rain.id,1790,['b'])
 assert.equal(events.filter(e=>e.type==='bladeHit'&&e.move==='rain').length,1)
 const peer={editor:true}
 ctx.room.getSocket=(_,id)=>id==='b'?peer:ctx.ws
 bladeAction({...ctx,ws:peer,playerId:'b'},false,{move:'guard',kit:{...kit,push:7},dx:0,dz:1},1800)
 hit(cut.id,1880,['b']);hit(cut.id,1910,['b'])
 const counter=events.filter(e=>e.counter)
 assert.equal(counter.length,1)
 assert.equal(counter[0].counter.z,7)
})

test('vortex rejects early release, changes direction once and has bounded attraction, blast and persistent terrain',async()=>{
 const {createVortex,throwVortex,vortexPoint,vortexHit,vortexScar,FLIGHT_MS}=await load('server/shared/vortex')
 const {riftMask}=await load('server/shared/rift')
 const {RoomRifts}=await load('server/game/RoomRifts')
 const c=createVortex({id:'a#1',owner:'a',origin:{x:0,y:0,z:0},stamp:1000,dx:0,dz:-1},12)
 assert.equal(throwVortex(c,1400,1,0),false)
 assert.ok(vortexHit(c,1700,{x:3,y:0,z:0},false).impulse.x<0)
 assert.equal(vortexHit(c,1700,{x:24,y:0,z:0},false),undefined)
 assert.equal(throwVortex(c,2000,1,0),true)
 assert.equal(throwVortex(c,2010,-1,0),false)
 const t=c.launch+FLIGHT_MS,end=vortexPoint(c,t)
 assert.equal(end.x,32)
 const hit=vortexHit(c,t,{x:34,y:0,z:0},true)
 assert.ok(hit.impulse.x>0 && hit.damage>90)
 const room=new RoomRifts()
 for(let i=0;i<3;i++){
   const cast=vortexScar(c,i)
   assert.equal(cast.damage,0)
   assert.ok(room.scar(cast,t))
   assert.equal(room.scar(cast,t),undefined)
 }
 const {cuts}=room.snapshot()
 assert.equal(cuts.length,3)
 assert.ok(riftMask(cuts[2],32,0)>.95)
 assert.equal(riftMask(cuts[2],42,10),0)
 assert.equal(room.clear().cuts.length,0)
})

test('chaining keeps guard independent of a second timing window and consumes the barrage once',()=>{
 const kit=skillKit(), clock=bladeClock()
 kit.tuning.guard.chain=true
 kit.slots[3].mode='require'
 advanceBlade(clock,kit,'guard',0)
 assert.equal(advanceBlade(clock,kit,'rain',300).kind,'focus')
 assert.ok(guarding(clock,400))
 assert.equal(advanceBlade(clock,kit,'rain',800).kind,'cast')
 assert.ok(guarding(clock,900))
 assert.equal(advanceBlade(clock,kit,'barrage',1500).grade,'good')
 assert.equal(advanceBlade(clock,kit,'barrage',1550),undefined)
 assert.equal(guarding(clock,1600),false)
})
