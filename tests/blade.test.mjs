import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}})
after(()=>vite.close())
const load=n=>vite.ssrLoadModule('/'+n+'.ts')
const {sampleImpact,impactPresets,impactStyles}=await load('src/client/combat/ImpactFrames')
const {bladeAction,hasBlade,moveBlade}=await load('server/handlers/BladeCombat')
const {CombatTracker}=await load('server/game/CombatTracker')
const {SWORD_ID,nextCombo,inReach}=await load('server/shared/sword')
test('impact beats skip stale flashes and follow speed independently of the gameplay clock',()=>{
 assert.equal(Object.keys(impactStyles).length,6)
 assert.deepEqual(new Set(Object.values(impactPresets).flatMap(p=>p.beats.map(b=>b.style))),new Set(Object.keys(impactStyles)))
 assert.equal(sampleImpact(impactPresets.counter,0).beat.style,'negative')
 assert.equal(sampleImpact(impactPresets.counter,20).beat.style,'red')
 assert.equal(sampleImpact(impactPresets.counter,20,.5).beat.style,'negative')
 assert.equal(sampleImpact(impactPresets.counter,40,2),undefined)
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
 hit(events[4].id,3690,['b','c','d','e'])
 assert.deepEqual(events.slice(5).map(e=>e.victim),['b','c','e'])
 swing('heavy',5800);ctx.roomId='other'
 hit(events.at(-1).id,6150,['b'])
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
