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
 assert.equal(invalid.slots.length,12)
 assert.equal(new Set(invalid.keys).size,12)
 assert.equal(invalid.keys.includes('KeyW'),false)
 assert.equal(invalid.keys.includes('Escape'),false)
 assert.equal(invalid.slots.filter(s=>s.skill).length,1)
 assert.equal(invalid.vortexRadius,30)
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
 assert.equal(riftMask(cuts[2],45,12),0)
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

test('vortex settings survive inventory copies, clamp inputs and require a holdable binding',async()=>{
 const {SwordItem}=await load('src/client/items/SwordItem')
 const {serializeItemForNetwork,createItemFromNetworkData}=await load('src/client/items/ItemNetworkSerializer')
 const item=new SwordItem()
 Object.assign(item.blade.vortex,{airSpeed:5.6,hold:true,ground:20,core:10,structures:6,pause:1.2,gravity:-50,fire:99})
 const copy=createItemFromNetworkData(serializeItemForNetwork(item))
 const o=copy.blade.vortex
 assert.equal(o.hold,true)
 assert.equal(o.airSpeed,5.6)
 assert.equal(o.pause,1.2)
 assert.equal(o.ground,20)
 assert.equal(o.core,6)
 assert.equal(o.gravity,0)
 assert.equal(o.fire,12)
 copy.blade.keys[4]='WheelUp'
 assert.equal(copy.clone().blade.vortex.hold,false)
 assert.equal(item.blade.vortex.hold,true)
})

test('infinite charge survives JSON, expands one opening and has a single delayed detonation',async()=>{
 const {createVortex,throwVortex,blastTime,crackStage,vortexScar,vortexPoint,scarTime,vortexOptions,HELD}=await load('server/shared/vortex')
 const {RoomRifts}=await load('server/game/RoomRifts')
 const room=new RoomRifts()
 const c=JSON.parse(JSON.stringify(createVortex({id:'a@1',owner:'a',origin:{x:0,y:0,z:0},stamp:10,dx:1,dz:0},18,vortexOptions({hold:true,pause:.6}))))
 assert.equal(c.launch,HELD)
 for(const t of [500,1600,2800]){
   assert.ok(room.scar(vortexScar(c,0,crackStage(c,t)),t))
   assert.equal(room.snapshot().cuts.length,1)
 }
 assert.equal(room.snapshot().cuts[0].width,26)
 assert.equal(crackStage(c,320000),3)
 assert.ok(throwVortex(c,320000,0,1))
 assert.equal(throwVortex(c,320001,1,0),false)
 const t=blastTime(c)
 assert.equal(scarTime(c,2),t)
 assert.deepEqual(vortexPoint(c,t-580),vortexPoint(c,t))
 assert.equal(t,322050)
 const combat=new CombatTracker(()=>320000)
 assert.ok(combat.recordVortexHit('r','b',c,1066,5))
 assert.ok(!combat.recordVortexHit('r','b',c,1066,5))
 assert.ok(combat.recordVortexHit('r','b',c,1067,5))
 const death=combat.recordDeath('r','b',{cause:'projectile',projectileId:c.id},{},()=>true)
 assert.equal(death.weaponLabel,'Vórtice astral')
 assert.equal(death.killerDamage,10)
})

test('vortex core takes a whole grounded prefab and leaves adjacent and fixed pieces intact',async()=>{
 const T=await import('three')
 const {structuralBreaks}=await load('src/client/magic/RiftStructures')
 const {createVortex,vortexScar,vortexOptions}=await load('server/shared/vortex')
 const scene=new T.Scene()
 for(const [x,fixed,id] of [[0,false,'a'],[10,false,'a'],[-10,false,'a'],[2,true,'a'],[8,false,'b']]){
   const wall=new T.Mesh(new T.BoxGeometry(1,2,1))
   wall.userData={isEditableMapObject:true,mapObjectType:'wall',prefabInstanceId:id,logicProperties:{indestructible:fixed}}
   wall.position.set(x,1,0);scene.add(wall)
 }
 const cue={id:'v',owner:'a',origin:{x:0,y:0,z:0},stamp:0,dx:1,dz:0}
 const hits=core=>structuralBreaks(scene,[vortexScar(createVortex(cue,16,vortexOptions({ground:12,structures:6,core})),0)],()=>0).map(b=>b.object.position.x)
 assert.deepEqual(hits(0),[0])
 assert.deepEqual(hits(3).sort((a,b)=>a-b),[-10,0,10])
})

test('holding briefly queues exactly one throw, the timed variant respects the configured interval and elevation',async()=>{
 const {createVortex,throwVortex,vortexPoint,vortexOptions,MIN_CHARGE,blastTime}=await load('server/shared/vortex')
 const cue={id:'v',owner:'a',origin:{x:0,y:3,z:0},stamp:500,dx:1,dz:0}
 const c=createVortex(cue,16,vortexOptions({hold:true}))
 assert.ok(throwVortex(c,560,0,1,10))
 assert.equal(c.launch,500+MIN_CHARGE)
 assert.equal(throwVortex(c,800,1,0),false)
 assert.equal(vortexPoint(c,blastTime(c)).z,32)
 assert.equal(vortexPoint(c,blastTime(c)).y,11.2)
 const timed=createVortex(cue,16,vortexOptions({charge:12.3,pause:0}),1e6)
 assert.equal(timed.launch,12800)
 assert.equal(timed.landingY,35)
 assert.equal(blastTime(timed),14250)
})

test('a quick vortex release locks the guide and impact through the remaining lift time',async()=>{
 const {createVortex,throwVortex,vortexPoint,vortexOptions,aimingVortex,aimVortex,followCaster,flightPoint,blastTime,MIN_CHARGE}=await load('server/shared/vortex')
 const v=createVortex({id:'tap',owner:'a',origin:{x:0,y:3,z:0},stamp:100,dx:1,dz:0},16,vortexOptions({hold:true}))
 const wall={x:6,y:5,z:8}
 assert.ok(aimingVortex(v,210))
 aimVortex(v,wall)
 const preview=flightPoint(v,1,100+MIN_CHARGE)
 assert.ok(throwVortex(v,215,1,0))
 aimVortex(v,wall)
 assert.equal(aimingVortex(v,240),false)
 followCaster(v,{x:7,y:1,z:7},240)
 assert.deepEqual(vortexPoint(v,blastTime(v)),preview)
 assert.deepEqual(preview,wall)
})

test('field admits counter-steering, lifts nearby players, and stops after detonation',async()=>{
 const {createVortex,blastTime}=await load('server/shared/vortex')
 const {VortexSystem}=await load('src/client/combat/VortexSystem')
 const T=await import('three')
 const cast=createVortex({id:'v',owner:'a',origin:{x:0,y:0,z:0},stamp:0,dx:1,dz:0},16)
 const actor={getPosition:()=>new T.Vector3(4,0,0),verticalVelocity:-5,grounded:true,gravityAcceleration:50}
 const sys=Object.create(VortexSystem.prototype)
 sys.casts=new Map([['v',{v:cast}]])
 sys.g={character:actor,networkManager:{playerId:'b'}}
 const sample=(input,now=1900)=>{
   const d=new T.Vector3(input,0,0)
   sys.attract(d,1/60,now)
   return d.x
 }
 assert.ok(sample(0)<0)
 assert.ok(actor.verticalVelocity>0)
 assert.ok(sample(20/60)>0)
 cast.options.resistance=0
 assert.ok(sample(20/60)<0)
 assert.equal(sample(20/60,blastTime(cast)),20/60)
})

test('sword RIFT survives a role inventory round trip, requires release and keeps the classic default',async()=>{
 const {SwordItem}=await load('src/client/items/SwordItem')
 const {itemTemplate,startingItem}=await load('src/client/items/InitialInventory')
 const sword=new SwordItem({slots:[{skill:'rift',mode:'bonus'}],keys:['WheelUp'],rift:{depth:2.3,destruction:2}})
 const {createItemFromNetworkData}=await load('src/client/items/ItemNetworkSerializer')
 assert.ok(startingItem(sword))
 const other=createItemFromNetworkData(itemTemplate(sword))
 assert.equal(other.blade.rift.destruction,2)
 assert.equal(other.blade.rift.depth,2.3)
 assert.equal(other.blade.slots[0].mode,'off')
 assert.ok(!other.blade.keys[0].startsWith('Wheel'))
 assert.equal(advanceBlade(bladeClock(),other.blade,'rift',100),undefined)
 other.blade.rift.depth=1
 assert.equal(sword.blade.rift.depth,2.3)
 assert.equal(skillKit().rift.destruction,1)
})

test('moving vortex leaves a bounded trail and centres the final crater on the frozen camera pick',async()=>{
 const {createVortex,throwVortex,vortexOptions,followCaster,aimVortex,vortexPoint,blastTime,vortexScar,newTrail,trailScar}=await load('server/shared/vortex')
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {riftPoint,MAX_RIFTS}=await load('server/shared/rift')
 const c=createVortex({id:'trail',owner:'mage',stamp:0,origin:{x:0,y:0,z:0},dx:1,dz:0},12,vortexOptions({hold:true,range:45}))
 const trail=newTrail(), room=new RoomRifts()
 for(let i=1;i<25;i++){
   followCaster(c,{x:i*10,y:6,z:-4},i*1000)
   const cut=trailScar(c,i*1000,trail)
   assert.ok(cut && room.scar(cut,i*1000))
   assert.equal(trailScar(c,i*1000+5,trail),undefined)
 }
 assert.equal(room.snapshot().cuts.length,MAX_RIFTS)
 assert.equal(c.origin.x,240)
 assert.equal(aimVortex(c,{x:1e8,y:1e8,z:-4}),true)
 assert.equal(c.distance,45)
 assert.equal(aimVortex(c,{x:NaN,y:0,z:0}),false)
 assert.ok(throwVortex(c,26000,1,0))
 aimVortex(c,{x:250,y:3,z:12})
 followCaster(c,{x:0,y:0,z:0},26001)
 const p=vortexPoint(c,blastTime(c)),cut=vortexScar(c,2)
 assert.equal(cut.destruction,2)
 assert.equal(p.y,3)
 assert.ok(Math.hypot(p.x-250,p.z-12)<1e-5)
 assert.deepEqual(riftPoint(cut,cut.length*.5),{x:p.x,z:p.z})
})

test('fire spreads along reachable surfaces, skips gaps, expires and shares a single tick between fields',async()=>{
 const {createVortex,vortexOptions,blastTime}=await load('server/shared/vortex')
 const {fireGrid,buildFire,burning,fireContact}=await load('server/shared/vortexFire')
 const {RoomRifts}=await load('server/game/RoomRifts')
 const room=new RoomRifts()
 const c=createVortex({id:'start',owner:'mage',stamp:0,origin:{x:0,y:0,z:0},dx:1,dz:0},12,vortexOptions({ground:4,fire:9,fireDamage:12,fireInterval:1,fireSpread:9,fireClimb:3}))
 const time=blastTime(c)
 const {sites}=fireGrid(c)
 const report=sites.flatMap(({r})=>r<5?[0,null]:[null,23])
 room.fire.queue(c,time)
 assert.equal(room.fire.accept(c.id,'other',report,time),undefined)
 assert.equal(room.fire.accept(c.id,c.owner,[1,NaN],time),undefined)
 const f=room.fire.accept(c.id,c.owner,report,time)
 assert.equal(room.fire.accept(c.id,c.owner,report,time),undefined)
 assert.equal(room.snapshot(undefined,time+2000).fires.length,1)
 assert.equal(f.cells.length,sites.length)
 const far=f.cells.at(-1)
 assert.equal(far.y,2.3)
 assert.ok(!burning(f,far,time+100))
 assert.ok(burning(f,far,time+8000))
 assert.ok(!burning(f,{...far,y:0},time+8000))
 assert.ok(!burning(f,far,time+9000))
 assert.equal(room.fire.contact(c.owner,far,time+8000),undefined)
 const overlap={...f,id:'other',damage:17},gate=new Map()
 assert.equal(fireContact([f,overlap],gate,'b',far,time+6000),overlap)
 assert.equal(fireContact([f],gate,'b',far,time+6900),undefined)
 assert.equal(fireContact([f],gate,'b',far,time+7000),f)
 assert.equal(room.snapshot(undefined,time+9000).fires.length,0)
 const gap=buildFire(c,sites.flatMap(({r})=>r>5&&r<8?[null,null]:[0,null]))
 assert.ok(!gap.cells.some(cell=>Math.hypot(cell.x-f.origin.x,cell.z-f.origin.z)>8))
 c.options.fireStructures=false
 assert.ok(!buildFire(c,report).cells.some(p=>p.y>0))
 c.options.fire=0
 assert.equal(buildFire(c,report),undefined)
 room.clear()
})

test('only one driver can supply fire heights and a handoff does not change attribution or restart the fire',async()=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {createVortex,blastTime}=await load('server/shared/vortex')
 const {fireGrid}=await load('server/shared/vortexFire')
 const v=createVortex({id:'handoff',owner:'a',stamp:10,dx:1,dz:0,origin:{x:3,y:1,z:5}},12)
 const room=new RoomRifts(), t=blastTime(v)
 const heights=fireGrid(v).sites.flatMap(()=>[0,null])
 room.fire.queue(v,t)
 assert.ok(room.fire.transfer(v.id,'b',t+650))
 assert.equal(room.fire.accept(v.id,'a',heights,t+700),undefined)
 const f=room.fire.accept(v.id,'b',heights,t+750)
 assert.equal(f.owner,'a')
 assert.equal(f.start,t)
 assert.equal(f.end,t+v.options.fire*1000)
 assert.equal(room.fire.accept(v.id,'b',heights,t+751),undefined)
 assert.deepEqual(room.clear().fires,[])
})

test('Fire styles preserve propagation, use bounded shared wind and retain the original animation clock',async()=>{
 const {createVortex,vortexOptions,blastTime}=await load('server/shared/vortex')
 const {fireGrid,buildFire}=await load('server/shared/vortexFire')
 const {RoomFire}=await load('server/game/RoomFire')
 const room=new RoomFire()
 let baseline
 for(const fireStyle of ['realistic','stylized','hybrid','unknown']){
  const o=vortexOptions({fireStyle,fireHeight:900,fireSmoke:0,fireWind:-1,fireSparks:55,fireMix:73})
  const v=createVortex({id:fireStyle,owner:'owner',stamp:20,origin:{x:0,y:0,z:0},dx:1,dz:0},16,o)
  const h=fireGrid(v).sites.flatMap(()=>[0,null]),t=blastTime(v)
  room.queue(v,t)
  const f=room.accept(v.id,'owner',h,t+90,[500,NaN])
  assert.equal(f.look.fireStyle,fireStyle==='unknown'?'hybrid':fireStyle)
  assert.deepEqual([f.look.windX,f.look.windZ,f.look.fireHeight,f.look.fireSmoke,f.look.fireWind,f.look.fireSparks],[30,0,220,0,0,8])
  baseline??=f.cells
  assert.deepEqual(f.cells,baseline)
  assert.equal(buildFire(v,h).damage,f.damage)
  const late=room.snapshot(t+2000).find(x=>x.id===f.id)
  assert.deepEqual(JSON.parse(JSON.stringify(late)),f)
  assert.equal(late.start,t)
 }
 room.clear()
})

const {artOptions,makeArt,contactPhase,jumpPoint,artEnd,artDamage}=await load('server/shared/bladeArts')
const artKit=()=>skillKit({slots:[{skill:'flying'},{skill:'wave'},{skill:'pillar'},{skill:'cut'}]})
const ground={x:0,y:0,z:0}
test('new sword arts clamp editor fields and round-trip through inventory with unique controls',async()=>{
 const {SwordItem}=await load('src/client/items/SwordItem')
 const {itemTemplate}=await load('src/client/items/InitialInventory')
 const {createItemFromNetworkData}=await load('src/client/items/ItemNetworkSerializer')
 const opts=artKit()
 Object.assign(opts.arts.wave,{height:50,angle:-15,blades:2.8})
 Object.assign(opts.arts.pillar,{depth:1.7,destroy:false})
 opts.arts.flying.damage=NaN
 const item=new SwordItem(opts),copy=createItemFromNetworkData(itemTemplate(item))
 assert.deepEqual(copy.blade.arts,item.blade.arts)
 assert.equal(copy.blade.arts.wave.height,10)
 assert.equal(copy.blade.arts.wave.angle,15)
 assert.equal(copy.blade.arts.wave.blades,3)
 assert.equal(copy.blade.arts.pillar.depth,1.7)
 assert.equal(copy.blade.arts.pillar.destroy,false)
 assert.equal(copy.blade.arts.flying.damage,20)
 copy.blade.arts.wave.height=2
 assert.equal(item.blade.arts.wave.height,10)
})
test('Grand Flying Slash only starts the long cooldown after three casts, resets on lapse and permits melee after recovery',()=>{
 const clock=bladeClock(),kit=artKit()
 for(const [t,n] of [[100,1],[1700,1],[2080,2],[2460,3]]){
  assert.equal(advanceBlade(clock,kit,'flying',t).step,n)
  assert.equal(advanceBlade(clock,kit,'flying',t+275),undefined)
 }
 assert.equal(clock.ready.flying,7460)
 assert.equal(advanceBlade(clock,kit,'cut',2900).step,1)
 assert.equal(advanceBlade(clock,kit,'flying',7459),undefined)
 assert.equal(advanceBlade(clock,kit,'flying',7460).step,1)
})
test('swept strikes respect ground, dive, obstacles and the two different wave phases',()=>{
 const c={origin:ground,dx:0,dz:-1},o=artOptions(),input={pitch:-Math.PI/4,distance:14}
 const air=makeArt('flying',o,ground,false,input),flat=makeArt('flying',o,ground,true,input)
 assert.equal(flat.pitch,0)
 assert.equal(contactPhase(c,air,{x:0,y:-6,z:-6},0,artEnd(air)),0)
 assert.equal(contactPhase(c,flat,{x:0,y:-6,z:-6},0,artEnd(flat)),undefined)
 assert.equal(contactPhase(c,flat,{x:0,y:0,z:-15},0,artEnd(flat)),undefined)
 assert.equal(makeArt('wave',o,ground,true,{target:{...ground,z:40}}),undefined)
 assert.equal(makeArt('pillar',o,ground,true,{target:{...ground,z:NaN}}),undefined)
 const a=makeArt('wave',o,ground,true,{target:ground})
 assert.equal(jumpPoint(ground,ground,4,.5,{}).y,4)
 const p={x:0,y:0,z:-2}
 assert.equal(contactPhase(c,a,p,0,800),0)
 assert.equal(contactPhase(c,a,p,800,950),undefined)
 assert.equal(contactPhase(c,a,p,950,1200),1)
 assert.equal(contactPhase(c,a,{...p,z:2},950,1200),undefined)
 assert.equal(contactPhase(c,a,p,1500,1850),undefined)
 assert.equal(artDamage(a,1,1),28)
})
test('room resolves every target once per front, ignores forged contacts and cancels uncommitted destruction',async t=>{
 const {cancelBlade}=await load('server/handlers/BladeCombat')
 t.mock.timers.enable({apis:['Date','setTimeout'],now:10000})
 const advance=ms=>{for(let i=0;i<ms;i+=10)t.mock.timers.tick(10)}
 const {ctx,events,players,hit}=fight()
 ctx.room.getRoomPlayers=()=>Array.from(players,([id,p])=>({id,...p}))
 const cuts=[]
 const {RoomRifts}=await load('server/game/RoomRifts')
 const scars=new RoomRifts()
 scars.scar=cut=>{cuts.push(cut)}
 ctx.room.rifts=new Map([['arena',scars]])
 const kit=artKit()
 const cast=move=>bladeAction(ctx,false,{uid:'test',move,kit,dx:0,dz:-1,distance:18,pitch:-1,target:ground})
 players.get('a').state.isGrounded=true
 cast('flying')
 assert.equal(events[0].art.pitch,0)
 hit(events[0].id,Date.now()+150,['b','d'])
 assert.equal(events.length,1)
 advance(1100)
 const hits=(move,id)=>events.filter(e=>e.type==='bladeHit'&&e.move===move&&e.victim===id).map(e=>e.damage)
 assert.deepEqual(hits('flying','b'),[20])
 assert.deepEqual(hits('flying','c'),[])
 assert.deepEqual(hits('flying','d'),[20])
 cast('wave')
 advance(2400)
 assert.deepEqual(hits('wave','b'),[35,28])
 assert.deepEqual(hits('wave','c'),[35])
 assert.deepEqual(hits('wave','d'),[28])
 cast('pillar')
 advance(300)
 assert.equal(scars.snapshot().pillars[0].id,events.at(-1).id)
 cancelBlade(ctx.ws,ctx.room)
 assert.equal(scars.snapshot().pillars,undefined)
 advance(18000)
 assert.equal(cuts.length,0)
 cast('pillar')
 const id=events.at(-1).id
 bladeAction(ctx,false,{uid:'test',aimPillar:id,target:{x:0,y:0,z:-3}})
 advance(450)
 // The replicated capsule is what drives the flame. Aim packets alone cannot hit anyone.
 for(let i=1;i<=42;i++){
   const t=i/42
   players.get('a').position={x:0,y:7,z:-24*t*t*(3-2*t)}
   advance(50)
 }
 advance(100)
 assert.deepEqual(hits('pillar','b'),[75])
 assert.deepEqual(hits('pillar','d'),[75])
 assert.deepEqual(hits('pillar','c'),[75])
 assert.equal(cuts.length,5)
 assert.equal(scars.snapshot().pillars,undefined)
 assert.equal(cuts.reduce((n,c)=>n+c.rockCount,0),kit.arts.pillar.rocks)
 assert.ok(cuts.every(c=>c.damage===0&&c.pillar&&c.breakProps&&c.destruction===2))
})

test('Fire God Sword selects from a single roster, ignores teammates and keeps the landing independent of the vortex',async()=>{
 const {summonSword,landingTime,blastTime,vortexPoint,watchingDescent,vortexScar,followCaster,aimingVortex}=await load('server/shared/vortex')
 const kit=skillKit()
 kit.descent.options.ground=21
 assert.equal(kit.vortex.ground,13)
 const cue={owner:'a',id:'sword',origin:ground,stamp:5000,dx:0,dz:-1}
 const positions=[['a',0,'red'],['b',4,'red'],['c',20,'blue'],['d',51,'blue'],['e',11,'blue']].map(([id,z,team])=>({id,team,position:{...ground,z}}))
 const v=summonSword(cue,kit.descent,positions)
 assert.equal(v.descent.target,'e')
 // A slightly slow observer clock must never start aiming a fixed descent.
 assert.equal(aimingVortex(v,4990),false)
 followCaster(v,{x:0,y:0,z:-8},4990)
 assert.equal(v.origin.z,11)
 positions.at(-1).position.z=400
 assert.deepEqual(v.descent.witnesses,['a','b','c','e'])
 assert.ok(watchingDescent(v,'b',6000))
 assert.ok(!watchingDescent(v,'d',6000))
 assert.ok(!watchingDescent(v,'a',blastTime(v)))
 assert.ok(vortexPoint(v,5000).y>40)
 assert.deepEqual(vortexPoint(v,landingTime(v)),{...ground,z:11})
 assert.deepEqual(vortexPoint(v,blastTime(v)),{...ground,z:11})
 assert.equal(vortexScar(v,2).round,true)
 assert.deepEqual(summonSword(cue,kit.descent,positions.slice(0,2)).origin,ground)
})

test('room locks only the cast audience and applies the descent blast once, with a single crater',async t=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {descentLocked,descentFloor}=await load('server/handlers/BladeCombat')
 const {ctx,events,players}=fight()
 t.mock.timers.enable({apis:['Date','setTimeout'],now:20000})
 const room=ctx.room,scars=new RoomRifts()
 room.rifts=new Map([['arena',scars]])
 room.sendToPlayer=(_,id,m)=>events.push(m)
 room.getRoomPlayers=()=>Array.from(players,([id,p])=>({id,...p}))
 players.get('c').position.z=70
 const kit=skillKit({slots:[{skill:'descent'},{skill:'cut'}]})
 kit.descent.options.pause=0
 bladeAction(ctx,false,{uid:'test',move:'descent',kit,dx:0,dz:-1,target:players.get('c').position})
 const v=events[0].vortex
 assert.equal(v.descent.target,'b')
 assert.ok(descentLocked(room,'arena','a'))
 assert.ok(descentLocked(room,'arena','d'))
 assert.ok(!descentLocked(room,'arena','c'))
 // Only the caster may report one plausible floor, never a new horizontal target.
 const {x,y,z}=v.origin
 const floor={id:v.id,x:x+40,y:y-1,z:z-50}
 descentFloor({...ctx,playerId:'b'},floor)
 descentFloor(ctx,{...floor,y:y-100})
 descentFloor(ctx,{...floor,y:NaN})
 assert.equal(v.origin.y,y)
 descentFloor(ctx,floor)
 descentFloor(ctx,{...floor,y:y-2})
 assert.deepEqual(v.origin,{x,y:y-1,z})
 assert.equal(v.landingY,y-1)
 assert.deepEqual(JSON.parse(JSON.stringify(scars.snapshot().vortices[0].descent)),v.descent)
 for(let i=0;i<500;i++)t.mock.timers.tick(10)
 assert.ok(!descentLocked(room,'arena','a'))
 assert.equal(scars.snapshot().cuts.length,1)
 assert.equal(scars.vortices.size,0)
 assert.equal(events.filter(e=>e.type==='bladeHit' && e.victim==='b').length,1)
 assert.equal(events.filter(e=>e.type==='bladeHit' && e.victim==='c').length,0)
})

test('clock mark lasts exactly twelve seconds, does not intercept combos and snapshots its original location',async t=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {echoDeath}=await load('server/handlers/ClockEcho')
 const {descentLocked}=await load('server/handlers/BladeCombat')
 const {ctx,events,players}=fight()
 t.mock.timers.enable({apis:['Date','setTimeout'],now:20000})
 const room=ctx.room,scars=new RoomRifts()
 room.rifts=new Map([['arena',scars]])
 const kit=skillKit({slots:[{skill:'echo'},{skill:'cut'}],echo:{radius:3,field:100,push:-3}})
 assert.deepEqual(kit.echo,{radius:5,field:5,push:0})
 const clock=bladeClock()
 assert.equal(advanceBlade(clock,kit,'cut',1).step,1)
 assert.equal(advanceBlade(clock,kit,'echo',350).kind,'cast')
 assert.equal(advanceBlade(clock,kit,'cut',351).step,2)
 assert.equal(advanceBlade(clock,kit,'echo',1100),undefined)
 const input={move:'echo',uid:'test',kit,dx:0,dz:-1}
 bladeAction(ctx,false,input)
 bladeAction(ctx,false,input)
 assert.equal(events.length,1)
 players.get('a').position.x=81
 t.mock.timers.tick(11999)
 assert.equal(scars.snapshot().echoes[0].origin.x,0)
 assert.equal(scars.snapshot().echoes[0].start,undefined)
 assert.ok(!descentLocked(room,'arena','a'))
 t.mock.timers.tick(1)
 room.combat.recordDeath('arena','a',{cause:'damage'}, {},()=>true)
 echoDeath(ctx,0,2,()=>{})
 t.mock.timers.tick(9000)
 assert.deepEqual(scars.snapshot().echoes,[])
 assert.ok(room.combat.isDead('arena','a'))
 assert.equal(events.length,1)
})

test('fatal clock mark survives expiry, respects the death phase and releases exactly one wave',async t=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {echoDeath}=await load('server/handlers/ClockEcho')
 const {descentLocked}=await load('server/handlers/BladeCombat')
 const {PILLAR_MS,REVIVE_MS,WAVE_MS,END_MS}=await load('server/shared/clockEcho')
 const {ctx,events,players}=fight()
 t.mock.timers.enable({apis:['Date','setTimeout'],now:50000})
 const room=ctx.room,scars=new RoomRifts()
 room.rifts=new Map([['arena',scars]])
 room.sendToPlayer=(_,id,event)=>events.push(event)
 room.getRoomPlayers=()=>Array.from(players,([id,p])=>({id,...p}))
 room.updatePlayer=(_,id,patch)=>Object.assign(players.get(id),patch)
 players.get('c').position.z=60
 players.get('b').state.motorbike={seat:'driver'}
 const kit=skillKit({slots:[{skill:'echo'}]})
 bladeAction(ctx,false,{move:'echo',uid:'test',kit,dx:0,dz:-1})
 t.mock.timers.tick(11998)
 echoDeath(ctx,1000,2,()=>{})
 assert.equal(scars.echoes.get('a').start,undefined)
 players.get('a').position.x=100
 room.combat.recordDeath('arena','a',{cause:'damage'}, {},()=>true)
 echoDeath(ctx,1750,800,()=>{})
 echoDeath(ctx,1000,2,()=>{})
 t.mock.timers.tick(1749)
 assert.ok(!descentLocked(room,'arena','b'))
 t.mock.timers.tick(1)
 const snap=JSON.parse(JSON.stringify(scars.snapshot().echoes[0]))
 assert.equal(snap.stride,2.6)
 assert.deepEqual(snap.witnesses,['a','b','d','e'])
 assert.ok(descentLocked(room,'arena','b'))
 assert.ok(!descentLocked(room,'arena','c'))
 t.mock.timers.tick(PILLAR_MS)
 const hits=()=>events.filter(e=>e.type==='bladeHit' && e.damage>0)
 assert.deepEqual(hits().map(e=>e.victim),['b','e'])
 assert.equal(hits()[0].damage,65)
 assert.equal(room.combat.recordDeath('arena','e',{cause:'damage',projectileId:snap.id},{},()=>true).weaponLabel,'Eco del reloj')
 t.mock.timers.tick(REVIVE_MS-PILLAR_MS-1)
 assert.ok(room.combat.isDead('arena','a'))
 t.mock.timers.tick(1)
 assert.ok(!room.combat.isDead('arena','a'))
 assert.deepEqual(players.get('a').position,{x:0,y:0,z:-2.6})
 t.mock.timers.tick(WAVE_MS-REVIVE_MS)
 assert.ok(!descentLocked(room,'arena','b'))
 assert.deepEqual(events.filter(e=>e.impulse).map(e=>e.victim),['b','d'])
 assert.equal(events.filter(e=>e.type==='playerRespawned').length,1)
 t.mock.timers.tick(END_MS)
 assert.equal(scars.echoes.size,0)
 assert.equal(hits().length,2)
})

test('clearing the room during a clock return invalidates pending impacts and respawns',async t=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 const {echoDeath}=await load('server/handlers/ClockEcho')
 const {ctx,events}=fight()
 t.mock.timers.enable({apis:['Date','setTimeout'],now:20000})
 const scars=new RoomRifts()
 ctx.room.rifts=new Map([['arena',scars]])
 bladeAction(ctx,false,{uid:'test',move:'echo',kit:skillKit({slots:[{skill:'echo'}]}),dx:1,dz:0})
 ctx.room.combat.recordDeath('arena','a',{cause:'fall'}, {},()=>true)
 echoDeath(ctx,1000,1,()=>{})
 const count=events.length
 scars.clear()
 t.mock.timers.tick(25000)
 assert.equal(events.length,count)
 assert.equal(scars.echoes.size,0)
})

test('offline clock keeps the role death phase, returns once and handles a blocked exit',async()=>{
 const {ClockEchoSystem}=await load('src/client/combat/ClockEchoSystem')
 const {REVIVE_MS,END_MS}=await load('server/shared/clockEcho')
 const kit=skillKit()
 let now=1000,restores=0,interrupts=0,stopped=0
 const actor={
   isDead:true,rigidBody:{setTranslation(){},setNextKinematicTranslation(){}},
   getActiveModelGroup(){},updateModelVisuals(){}
 }
 const game={networkManager:{serverNow:()=>now},character:actor,
   deathManager:{holdForEcho(){stopped++},executeRespawn({echo}){
     restores++;actor.isDead=false;assert.equal(echo.x,7)
   }},blade:{interruptForScene(){interrupts++}}}
 const clock=new ClockEchoSystem(game)
 clock.preload=()=>{}
 clock.local({id:'local',owner:'self',stamp:now,origin:{x:7,y:0,z:1},dx:1,dz:0},kit.echo)
 assert.equal(clock.remaining(now),12000)
 assert.equal(clock.frozen,false)
 now+=4100
 const role={phases:[{advance:{kind:'time',durationMs:1600}},{advance:{kind:'input'},tracks:[{enabled:true,startTime:100,duration:500}]}]}
 assert.deepEqual(clock.onDeath(0,role),{echoDelay:2200,echoStride:0})
 assert.equal(clock.returning,true)
 assert.equal(clock.frozen,false)
 now+=2200
 clock.update(now)
 assert.equal(stopped,1)
 assert.equal(interrupts,1)
 assert.equal(clock.frozen,true)
 clock.update(now+REVIVE_MS-1)
 assert.equal(restores,0)
 clock.update(now+REVIVE_MS)
 clock.update(now+REVIVE_MS+1)
 assert.equal(restores,1)
 assert.equal(clock.returning,false)
 now+=END_MS
 clock.update(now)
 assert.equal(clock.active,false)
 assert.equal(clock.frozen,false)
})

test('Eco holds the pillar before a distance-driven, alternating walk with a stationary fallback',async()=>{
 const {walkProgress,WALK_MS,PILLAR_MS,REVIVE_MS}=await load('server/shared/clockEcho')
 const {ActionMotion}=await load('src/client/character/models/animations/ActionMotion')
 assert.equal(WALK_MS-PILLAR_MS,3000)
 assert.equal(walkProgress(WALK_MS),0)
 assert.equal(walkProgress(REVIVE_MS),1)
 let last=0
 for(let age=WALK_MS;age<=REVIVE_MS;age+=10){
   const p=walkProgress(age)
   assert.ok(p>=last&&p<=1)
   last=p
 }
 const animator=new ActionMotion()
 const stride=p=>{
   const {legR,legL}=animator.walk(p,2.6,true).joints
   return legR.x-legL.x
 }
 assert.ok(stride(.1)*stride(.3)<0)
 const still=animator.walk(.3,0,true)
 assert.equal(still.joints.legR.x,still.joints.legL.x)
 assert.equal(still.shift,0)
})

test('Hellfire options persist independently of both other impact profiles and default to the old ride',()=>{
 const kit=artKit(),p=kit.arts.pillar
 assert.equal(p.burst,false)
 p.impact.depth=6.5
 p.depth=1.8
 p.burst=true
 p.impact.fireDamage=99999
 p.field=1200
 const copy=skillKit(JSON.parse(JSON.stringify(kit)))
 assert.equal(copy.arts.pillar.impact.depth,6.5)
 assert.equal(copy.arts.pillar.depth,1.8)
 assert.equal(copy.arts.pillar.field,30)
 assert.ok(copy.arts.pillar.impact.fireDamage<99999)
 assert.equal(copy.arts.pillar.burst,true)
 assert.deepEqual(copy.vortex,artKit().vortex)
 assert.deepEqual(copy.descent,artKit().descent)
})

test('the room commits one optional Hellfire finisher per ride and respects terrain and damage toggles',async t=>{
 const {RoomRifts}=await load('server/game/RoomRifts')
 t.mock.timers.enable({apis:['Date','setTimeout'],now:10000})
 const advance=ms=>{for(let i=0;i<ms;i+=10)t.mock.timers.tick(10)}
 for(const destroy of [true,false]){
   const {ctx,players,events}=fight(),scars=new RoomRifts(),cuts=[]
   ctx.room.getRoomPlayers=()=>Array.from(players,([id,p])=>({id,...p}))
   ctx.room.sendToPlayer=(_,id,event)=>events.push(event)
   ctx.room.rifts=new Map([['arena',scars]])
   scars.scar=cut=>{cuts.push(cut)}
   const kit=artKit(),p=kit.arts.pillar
   p.burst=true;p.destroy=destroy;p.props=false;p.burstDamage=destroy?40:0
   p.impact.pause=.5;p.impact.depth=5.5;p.impact.fire=0
   bladeAction(ctx,false,{uid:'test',move:'pillar',kit,dx:0,dz:-1,target:ground})
   const id=events[0].id+'-finish'
   advance(2650)
   const v=scars.snapshot().vortices[0]
   assert.equal(v.id,id)
   assert.equal(v.pillar.destroy,destroy)
   assert.equal(v.options.pause,.5)
   assert.ok(!cuts.some(c=>c.vortex))
   advance(3000)
   assert.equal(scars.vortices.size,0)
   const hits=events.filter(e=>e.id===id&&e.type==='bladeHit'&&e.victim==='b')
   assert.equal(hits.length,1)
   assert.equal(hits[0].move,'pillar')
   assert.equal(hits[0].damage>0,destroy)
   assert.ok(hits[0].impulse.z<0)
   assert.equal(cuts.filter(c=>c.vortex).length,destroy?1:0)
   assert.ok(cuts.every(c=>!c.breakProps))
   if(destroy)assert.equal(cuts.at(-1).depth,5.5)
   else assert.equal(cuts.length,0)
 }
})
