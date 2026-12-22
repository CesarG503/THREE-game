import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const load = name => server.ssrLoadModule('/src/client/weapons/' + name + '.ts');
const { aimShot, predictShot, displacement, launchDirection } = await load('Ballistics');
const { BallisticRibbon } = await load('BallisticRibbon');
const { Projectile } = await load('Projectile');
const { ProjectileStep, scoreTarget } = await load('ProjectileStep');
const { shotStyle } = await server.ssrLoadModule('/server/shared/shotStyle.ts');
const { handleRemoteShoot } = await server.ssrLoadModule('/src/client/core/GameNetwork.ts');
const { registerHandlers } = await server.ssrLoadModule('/server/handlers/Handlers.ts');
await RAPIER.init();
const V = THREE.Vector3;
const near = (a,b,eps=0.001) => assert.ok(Math.abs(a-b)<eps, a+' vs '+b);

function setup(t) {
  const scene = new THREE.Scene(), world = new RAPIER.World({ x:0,y:-20,z:0 });
  const queue = new RAPIER.EventQueue(true), step = new ProjectileStep();
  const ribbons = BallisticRibbon.forScene(scene);
  t.after(() => { BallisticRibbon.dispose(scene); queue.free(); world.free(); });
  function frame(p,dt,onContact) {
    ribbons.beginFrame(dt);
    step.prepare([p],dt,world.timestep);
    world.step(queue,step);
    const pairs = [];
    step.finish(pairs);
    const hits = pairs.map(pair=>pair.handle2);
    queue.drainCollisionEvents((a,b,started) => {
      if (started) hits.push(a===p.colliderHandle ? b : a);
    });
    if(onContact) for(const handle of hits) onContact(world.getCollider(handle));
    p.update(dt);
    ribbons.finishFrame();
    return hits;
  }
  return {scene,world,frame,ribbons};
}

test('flight matches the same analytic arc at 30, 60, 144 fps and uneven frame times', t => {
  for (const dtList of [[1/30],[1/60],[1/144],[0.006,0.044,0.01,0.04]]) {
    const {scene,world,frame} = setup(t);
    const p = new Projectile(scene,world,new V(),new V(0,0,-1),50,10,1.5,'bullet');
    let time = 0, i = 0;
    while(time < 1-1e-6) {
      const dt = dtList[i++%dtList.length];
      frame(p,dt); time+=dt;
    }
    near(p.lastPosition.y,-15,0.003);
    near(p.lastPosition.z,-150,0.003);
    near(p.rigidBody.linvel().y,-30);
  }
});

test('camera parallax, sensor, compensated arc, first contact and muzzle cover', t => {
  const {scene,world,frame} = setup(t);
  const block = (x,y,z,w,h,d) => world.createCollider(RAPIER.ColliderDesc.cuboid(w,h,d).setTranslation(x,y,z));
  const wall = block(0,0,-40,5,5,0.05);
  block(0,0,-10,4,4,1).setSensor(true);
  const owner = block(0,0,0,0.4,1,0.4);
  world.step();
  const camera = new THREE.PerspectiveCamera(70,1,0.1,1000);
  camera.position.z = 4;
  const context = { camera, character:{ collider:owner }, scene,world,origin:new V() };
  const weapon = {shotSpeed:20,bulletDrop:1,projectileType:'bullet',compensateDrop:true};
  const shot = aimShot(context,weapon);
  let predicted;
  predictShot(shot, (a,b,hit) => { if (hit) predicted = b.clone(); });
  near(predicted.y,0,0.04); near(predicted.x,0,0.01); near(predicted.z,-39.90,0.01);
  const p = new Projectile(scene,world,shot.muzzle,shot.direction,20,10,1,'bullet');
  p.ownerColliderHandle = owner.handle;
  p.catchUp = 0.12;
  let contact = false;
  for(let i=0;i<50;i++) if (frame(p,1/30).includes(wall.handle)) { contact = true; break; }
  assert.ok(contact);
  assert.ok(p.lastPosition.distanceTo(predicted)<0.08,JSON.stringify({actual:p.lastPosition,predicted}));
  near(p.catchUp,0);
  block(0,0,-0.75,2,2,0.02);
  world.step();
  const close = aimShot(context,weapon);
  assert.ok(close.muzzle.z > -0.7 && close.direction.z < 0);
});

test('gravity zero and unreachable aim do not change direction', () => {
  const offset = new V(0,0,-500);
  for (const gravity of [new V(),new V(0,-20,0)]) {
    const dir = launchDirection(offset.clone(),gravity,5,true);
    assert.deepEqual(dir.toArray(),[0,0,-1]);
    assert.ok(Number.isFinite(displacement(new V(),dir,gravity,1).y));
  }
});

test('rebound reverses the rendered path, and a direct impact keeps the last short segment', t => {
  const {scene,world,frame,ribbons} = setup(t);
  world.createCollider(RAPIER.ColliderDesc.cuboid(2,2,0.03).setTranslation(0,0,-2));
  const p = new Projectile(scene,world,new V(),new V(0,0,-1),12,5,0,'ball',true);
  p.hasTrajectoryLine = true;
  for (let i=0;i<16;i++) frame(p,1/60);
  assert.ok(p.rigidBody.linvel().z>0);
  const mesh = scene.getObjectByName('Projectile trails');
  const index = mesh.geometry.instanceCount-1;
  assert.ok(mesh.geometry.getAttribute('iEnd').getZ(index)>mesh.geometry.getAttribute('iStart').getZ(index));
  const next = new Projectile(scene,world,new V(),new V(1,0,0),50,5,0,'bullet');
  next.hasTracer = next.hasTrajectoryLine = true;
  next.destroy({x:0.31,y:0,z:0});
  ribbons.finishFrame();
  assert.equal(mesh.geometry.instanceCount,index+17);
  // Smoke and line reach the contact, while the burst stays at the muzzle.
  near(mesh.geometry.getAttribute('iEnd').getX(index+1),0.31);
  near(mesh.geometry.getAttribute('iEnd').getX(index+2),0.31);
  for(let i=index+3;i<mesh.geometry.instanceCount;i++) near(mesh.geometry.getAttribute('iStart').getX(i),0);
});

test('trails have fixed capacity, expire, and dispose cleanly', t => {
  const {scene,ribbons} = setup(t);
  const style = shotStyle({lineWidth:1e6,lineColor:'bad',smokeLife:-1,fresnel:NaN});
  assert.deepEqual([style.lineWidth,style.lineColor,style.smokeLife,style.fresnel],[0.6,'#ff3038',0.1,1.6]);
  for (let i=0;i<2500;i++) ribbons.trace(new V(),new V(1,0,0),0,0.01,style,true,true,true);
  ribbons.finishFrame();
  assert.equal(scene.children.length,1);
  assert.equal(scene.children[0].geometry.instanceCount,4096);
  ribbons.beginFrame(4); ribbons.finishFrame();
  assert.equal(scene.children[0].visible,false);
  BallisticRibbon.dispose(scene);
  assert.equal(scene.children.length,0);
});

test('server forwards bounded visuals and remote launch retains attribution and speed', t => {
  const {scene,world,frame} = setup(t);
  let broadcast, shoot;
  registerHandlers({register(key,fn){ if(key==='playerShoot') shoot=fn; }});
  const room = { combat:{registerShot:()=>({damage:17,projectileId:'projectile'})},
    broadcast:(id,msg)=>{broadcast=msg;} };
  shoot({roomId:'r',playerId:'a',room},{startPos:new V(),direction:new V(1,0,0),speed:10,drop:0,
    hasTrajectoryLine:true,hasTracer:true,shotStyle:{lineColor:'#456789',smokeLife:20,flightVfx:'arcane',flashScale:80,extra:'junk'},firedAt:1});
  assert.equal(broadcast.shotStyle.extra,undefined);
  assert.equal(broadcast.shotStyle.smokeLife,3);
  assert.ok(Date.now()-broadcast.firedAt<150);
  const game = {sceneManager:{scene},world,projectiles:[]};
  const m = broadcast;
  handleRemoteShoot.call(game,m.startPos,m.direction,m.projectileType,m.speed,m.damage,m.drop,m.rebote,false,
    m.hasTracer,m.hasTrajectoryLine,undefined,undefined,false,false,undefined,m.playerId,{...m,latency:1});
  const p = game.projectiles[0];
  assert.equal(p.networkProjectileId,'projectile');
  assert.equal(p.shotStyle.lineColor,'#456789');
  assert.equal(p.catchUp,0.12);
  frame(p,1/60);
  near(p.lastPosition.x,0.75);
  near(p.lastPosition.y,0);
  assert.equal(p.shotStyle.flightVfx,'arcane');
  assert.equal(p.shotStyle.flashScale,3);
  assert.equal(scene.children[0].geometry.instanceCount,21);
});

test('rotated target ring scores use the contact point in local space',()=>{
  const target = new THREE.Object3D();
  target.rotation.x = Math.PI/2;
  target.position.z = -10;
  target.userData.logicProperties={radius:2,useProjectileDamage:true};
  assert.equal(scoreTarget(target,new V(0,0,-9.9),40).damage,40);
  assert.equal(scoreTarget(target,new V(0,1.8,-9.9),40).damage,10);
});

test('nearby shooter is excluded from contact and smoke follows the shot past the owner',t=>{
  const {scene,world,frame}=setup(t);
  const owner=world.createCollider(RAPIER.ColliderDesc.ball(0.5));
  world.step();
  const p=new Projectile(scene,world,new V(0,0,0),new V(1,0,0),4,5,0,'bullet');
  p.ownerColliderHandle=owner.handle;
  p.hasTracer=true;
  for(let i=0;i<8;i++) assert.equal(frame(p,1/60).length,0);
  near(p.lastPosition.x,1.6);
});

test('the selected tracer effects attach once, rotate with the shot and detach at impact',t=>{
  const {scene,world,frame}=setup(t);
  const p=new Projectile(scene,world,new V(),new V(1,0,0),10,5,0,'bullet',false,false,'Cartoon Bang,Ninguno,Bubble Explosion');
  const names=[], wrappers=[];
  p.particleSystem={spawnLoadedEffect(name,position,parent,rotation){
    names.push(name);
    const wrapper=new THREE.Group();
    if(rotation) wrapper.quaternion.copy(rotation);
    parent.add(wrapper);
    wrappers.push(wrapper);
    return wrapper;
  }};
  p.tracerStayForever=true;
  frame(p,1/60);frame(p,1/60);
  p.destroy({x:1.2,y:0,z:0});
  assert.deepEqual(names,['Cartoon Bang','Bubble Explosion']);
  for(const wrapper of wrappers){
    assert.equal(wrapper.parent,scene);
    near(wrapper.position.x,1.2);
    near(new V(0,0,1).applyQuaternion(wrapper.quaternion).x,1);
  }
});

test('two WebSocket clients sync clocks and relay an attributed shot with independent visuals', {timeout:5000}, async t => {
  const { WebSocket, WebSocketServer } = await import('ws');
  const { once } = await import('node:events');
  const { NetworkManager } = await server.ssrLoadModule('/src/client/network/NetworkManager.ts');
  const { RoomManager } = await server.ssrLoadModule('/server/managers/RoomManager.ts');
  const { MessageRouter } = await server.ssrLoadModule('/server/handlers/MessageRouter.ts');
  const router = new MessageRouter(), room = new RoomManager();
  registerHandlers(router);
  const wss = new WebSocketServer({ port:0, host:'127.0.0.1' });
  const clients = [];
  t.after(() => {
    for(const c of clients) c.socket.terminate();
    for(const socket of wss.clients) socket.terminate();
    wss.close();
  });
  await once(wss,'listening');
  wss.on('connection',(ws,request)=>{
    const playerId = request.url.slice(1);
    room.addPlayer('test',playerId,playerId,new V(),ws);
    ws.on('message',data=>router.dispatch({ws,roomId:'test',room,playerId},JSON.parse(data)));
  });
  for(const id of ['alice','bob']) {
    const c = new NetworkManager(null,null,'test');
    c.socket = new WebSocket('ws://127.0.0.1:'+wss.address().port+'/'+id);
    clients.push(c);
    await once(c.socket,'open');
    c.playerId=id;
    c.isConnected=true;
    c.socket.on('message',data=>{
      const message=JSON.parse(data);
      if(message.type!=='playerUpdate') c.handleMessage(message);
    });
    const response = once(c.socket,'message');
    c.sendPlayerUpdate(new V(),0,{roleId:id==='alice'?'blue':'red'});
    await response;
    assert.ok(Number.isFinite(c.serverOffset));
  }
  const [alice,bob] = clients;
  const {scene,world}=setup(t);
  const game={sceneManager:{scene},world,projectiles:[],networkManager:bob};
  const received = new Promise(resolve=>{
    bob.onPlayerShoot=(playerId,...params)=>{
      const meta=params.pop();
      handleRemoteShoot.call(game,...params,playerId,meta);
      resolve(meta);
    };
  });
  const style=shotStyle({smokeColor:'#bbaa11',lineColor:'#1155ee',phaseSpeed:-3,impactScale:2.4});
  const blast=shotBlast({enabled:true,impacts:3,radius:6,damage:30});
  alice.serverOffset-=80;
  alice.sendPlayerShoot(new V(),new V(0,0,-1),'bullet',50,12,0.3,true,false,true,true,
    'Cartoon Bang,Bubble Explosion','Ninguno',false,false,'Ninguno',{id:'gun_pistol',shotStyle:style,blast});
  const meta=await received;
  assert.ok(meta.latency>=0.05 && meta.latency<=0.12);
  assert.equal(game.projectiles.length,1);
  const shot=game.projectiles[0];
  assert.equal(shot.shooterPlayerId,'alice');
  assert.ok(shot.networkProjectileId);
  assert.equal(shot.weaponId,'gun_pistol');
  assert.equal(shot.customTracerVFX,'Cartoon Bang,Bubble Explosion');
  assert.deepEqual(shot.shotStyle,style);
  assert.deepEqual(shot.blast,blast);
  const inkReceived=new Promise(resolve=>{
    bob.onPlayerShoot=(playerId,...params)=>{
      handleRemoteShoot.call(game,...params.slice(0,-1),playerId,params.at(-1));
      resolve(game.projectiles.at(-1));
    };
  });
  const ink=shotLiquid({flow:12,width:.18,color:'#2088cc'});
  const paintShot=alice.sendPlayerShoot(new V(),new V(0,0,-1),'liquid',30,7,1,true,false,false,false,
    'Ninguno','Ninguno',false,false,'Ninguno',{maxBounces:2,liquid:ink});
  const remoteInk=await inkReceived;
  assert.equal(remoteInk.maxBounces,2);
  assert.deepEqual(remoteInk.liquid,ink);
  const delivered=clients.map(client=>new Promise(resolve=>{
    client.onPaint=m=>{if(m.type==='paintSpot')resolve(m.spot);};
  }));
  const contact={type:'paintContact',paintShot,ordinal:1,x:-1,y:0,z:0,nx:0,ny:1,nz:0,floor:true};
  alice.sendPaintContact(contact);
  const [one,two]=await Promise.all(delivered);
  assert.deepEqual(one,two);
  assert.equal(one.color,ink.color);
  assert.equal(one.role,'blue');
  const state=room.paint.get('test');
  assert.equal(state.contact('alice',contact),null);
  assert.equal(state.contact('bob',{...contact,ordinal:2}),null);
  const {PaintGrid}=await server.ssrLoadModule('/server/shared/PaintGrid.ts');
  const repainted=clients.map(client=>new Promise(resolve=>{
    client.onPaint=m=>{if(m.type==='paintSpot')resolve(m.spot);};
  }));
  const red=bob.sendPlayerShoot(new V(),new V(0,0,-1),'liquid',30,7,1,false,false,false,false,
    'Ninguno','Ninguno',false,false,'Ninguno',{liquid:{...ink,color:'#ff3355'}});
  bob.sendPaintContact({...contact,paintShot:red});
  const [a,b]=await Promise.all(repainted);
  assert.deepEqual(a,b);
  assert.equal(a.role,'red');
  assert.equal(a.color,'#ff3355');
  assert.ok(!state.grid.totals.has('blue'));
  const late=new PaintGrid();
  state.snapshot(m=>{if(m.type==='paintTile')late.restore(m.tile);});
  assert.equal(late.totals.size,1);
  assert.deepEqual(late.totals,state.grid.totals);
  const killed=new Promise(resolve=>{alice.onPlayerKilled=resolve;});
  bob.sendPlayerHit(shot.networkProjectileId,30,false,1);
  bob.sendPlayerHit(shot.networkProjectileId,30,false,2);
  bob.sendPlayerDied('projectile',shot.networkProjectileId);
  const event=await killed;
  assert.equal(event.killerDamage,60);
});

test('per-model muzzle follows the scaled and rotated equipment hierarchy and respects cover',async t=>{
  const {muzzleOffset}=await load('Muzzle');
  const {scene,world}=setup(t);
  const equipGroup=new THREE.Group(),model=new THREE.Group();
  scene.add(equipGroup);
  equipGroup.add(model);
  equipGroup.position.set(.1,0,-.3);
  equipGroup.rotation.y=Math.PI/2;
  model.scale.setScalar(.002);
  const offset=muzzleOffset('/assets/Pistol.glb');
  const weapon={model,equipGroup,muzzleOffset:offset,projectileType:'bullet',shotSpeed:50,bulletDrop:1};
  const context={origin:new V(),direction:new V(0,0,-1),world,scene};
  const {muzzle}=aimShot(context,weapon);
  near(muzzle.x,.1+offset.z*.002);
  near(muzzle.y,offset.y*.002);
  near(muzzle.z,-.3-offset.x*.002);
  offset.x+=100;
  near(aimShot(context,weapon).muzzle.z,muzzle.z-.2);
  assert.notEqual(offset.x,muzzleOffset('/assets/Pistol.glb').x);
  world.createCollider(RAPIER.ColliderDesc.cuboid(2,2,.01).setTranslation(0,0,-.6));
  world.step();
  assert.ok(aimShot(context,weapon).muzzle.z>-.6);
});

test('flash, flying head and short tail toggle independently without ghost heads',t=>{
  const {scene,ribbons}=setup(t);
  const a=new V(), b=new V(2,0,0), c=new V(4,0,0);
  const kinds=()=>{
    ribbons.finishFrame();
    const geo=scene.children[0].geometry;
    return Array.from({length:geo.instanceCount},(_,i)=>geo.getAttribute('iStyle').getX(i)).sort();
  };
  ribbons.beginFrame(.02);
  ribbons.trace(a,b,0,.02,shotStyle({flash:false,bulletVisible:false}),true,false,false);
  assert.equal(scene.children.length,0);
  ribbons.trace(a,b,0,.02,shotStyle({flashVfx:"pulse"}),true,false,false);
  assert.deepEqual(kinds(),[0,0,0,0,5,5,5,5,6]);
  ribbons.beginFrame(.03);
  ribbons.trace(b,c,2,.03,shotStyle({flashVfx:"none"}),true,false,false);
  const next=kinds();
  assert.equal(next.filter(k=>k===5).length,4);
  const geo=scene.children[0].geometry;
  for(let i=0;i<geo.instanceCount;i++) if(geo.getAttribute('iStyle').getX(i)===5) near(geo.getAttribute('iStart').getX(i),4);
  ribbons.beginFrame(.2);
  ribbons.trace(c,b,4,.12,shotStyle(),true,false,false,true);
  assert.deepEqual(kinds(),[]);
  ribbons.trace(a,b,0,.02,shotStyle({flightVfx:"none"}),true,false,false);
  assert.deepEqual(kinds(),Array(14).fill(0));
  assert.equal(shotStyle({flashVfx:"constructor"}).flashVfx,"quarks");
  assert.equal(shotStyle({flightVfx:"https://invalid.example"}).flightVfx,"quarks");
});

test('local flash follows the mount while smoke and debris keep the original launch point', t=>{
  const {scene,ribbons}=setup(t);
  const model=new THREE.Group(), mount=new THREE.Group();
  scene.add(mount); mount.add(model);
  const offset={x:1,y:0,z:0};
  ribbons.beginFrame(.01);
  ribbons.trace(new V(1,0,0),new V(2,0,0),0,.01,shotStyle(),true,false,true,false,{mount,model,offset});
  ribbons.finishFrame();
  mount.position.x=2;
  ribbons.beginFrame(.03);
  ribbons.finishFrame();
  const geo=scene.getObjectByName('Projectile trails').geometry;
  const x=i=>geo.getAttribute('iStart').getX(i);
  near(x(0),1); near(x(1),1);
  for(let i=11;i<=14;i++) near(x(i),3);
  ribbons.beginFrame(1); ribbons.finishFrame();
  assert.equal(geo.instanceCount,0);
});

test('shared VFX resources also play on impact alongside existing particle presets', t=>{
  const {scene,world,ribbons}=setup(t);
  const p=new Projectile(scene,world,new V(),new V(1,0,0),10,2,0,'bullet',false,false,'Ninguno','Supernova,Cartoon Bang','Plasma azul');
  p.shotStyle=shotStyle({flashVfx:'none',flightVfx:'none'});
  const legacy=[];
  p.particleSystem={spawnLoadedEffect(name){legacy.push(name);}};
  ribbons.beginFrame(.016);
  p.destroy(new V(.4,0,0));
  ribbons.finishFrame();
  assert.deepEqual(legacy,['Cartoon Bang']);
  const geo=scene.getObjectByName('Projectile trails').geometry;
  assert.ok(geo.instanceCount>0);
  for(let i=0;i<geo.instanceCount;i++) near(geo.getAttribute('iStart').getX(i),.4);
  ribbons.beginFrame(1);
  ribbons.finishFrame();
  assert.equal(geo.instanceCount,0);
});

test('deferred GPU uploads include the initial burst across several simulation steps',t=>{
  const {scene,ribbons}=setup(t);
  const style=shotStyle();
  for(let i=0;i<4;i++){
    ribbons.beginFrame(.01);
    ribbons.trace(new V(i,0,0),new V(i+1,0,0),i,.01,style,true,false,false);
    ribbons.finishFrame();
  }
  const data=scene.getObjectByName('Projectile trails').geometry.getAttribute('iStart').data;
  assert.equal(data.updateRanges[0].start,0);
});

const { shotBlast } = await server.ssrLoadModule('/server/shared/shotBlast.ts');
const { areaDamage } = await load('ProjectileBlast');
const { CombatTracker } = await server.ssrLoadModule('/server/game/CombatTracker.ts');

test('blast defaults, radius, selectable falloff and limits',()=>{
  assert.equal(shotBlast().enabled,false);
  const settings=shotBlast({enabled:true,radius:4,damage:60});
  assert.equal(settings.impacts,1);
  assert.equal(areaDamage(settings,16),60);
  assert.equal(areaDamage(settings,16.001),0);
  assert.equal(areaDamage({...settings,falloff:true},4),30);
  assert.deepEqual(shotBlast({enabled:1,radius:NaN,impacts:3000,damage:1e9}),{
    enabled:false,radius:5,impacts:20,damage:500,falloff:false,selfDamage:true,
  });
});

test('blast applies only once per impact to local health and never to remote replicas',t=>{
  const {scene,world}=setup(t);
  const p=new Projectile(scene,world,new V(),new V(1,0,0),10,5,0,'bullet',true);
  const health=[],effects=[],reports=[];
  const game={character:{getPosition:()=>new V(3,0,0),takeDamage:(amount,source)=>health.push([amount,source])},
    networkManager:{playerId:'bob',remotePlayers:new Map([['alice',{currentPosition:new V(),takeDamage(){throw Error('replica');}}]]),
      sendPlayerHit:(...args)=>reports.push(args)},floatingTextManager:{spawnText(){}}};
  p.shotStyle=shotStyle({impactScale:2.5});
  p.particleSystem={spawnExplosionEffect:(pos,scale)=>effects.push([pos.x,scale])};
  p.blast=shotBlast({enabled:true,radius:3,damage:46,selfDamage:false});
  p.impact(new V(),game);
  assert.equal(health.length,0);
  p.blast=shotBlast({...p.blast, impacts:3});
  p.shooterPlayerId='alice';p.networkProjectileId='a#1';
  for(const x of [0,1,2]){
    p.prepareStep(.01,.01);
    assert.equal(p.impact(new V(x,0,0),game),x<2);
    assert.equal(p.impact(new V(x,0,0),game),false);
  }
  p.destroy(new V(2,0,0));
  assert.deepEqual(effects,[[0,2.5],[0,2.5],[1,2.5]]);
  assert.deepEqual(reports,[['a#1',46,false,2],['a#1',46,false,3]]);
  assert.deepEqual(health.map(([n,source])=>[n,source.shooterPlayerId]),[[46,'alice'],[46,'alice']]);
});

test('server bounds blast reports by victim, impact ordinal and area damage',()=>{
  const tracker=new CombatTracker();
  const shot=tracker.registerShot('r','a',{origin:new V(),damage:8,blast:{enabled:true,impacts:2,damage:40}});
  const report=(victim,blastImpact)=>tracker.recordHit('r',victim,{projectileId:shot.projectileId,damage:48,headshot:true,blastImpact});
  assert.equal(report('b',0).ok,false);
  assert.equal(report('b',1).ok,true);
  assert.equal(report('b',1).ok,false);
  assert.equal(report('c',1).ok,true);
  assert.equal(report('b',2).ok,true);
  assert.equal(report('b',3).ok,false);
  const event=tracker.recordDeath('r','b',{cause:'projectile',projectileId:shot.projectileId},{},()=>true);
  assert.equal(event.killerDamage,80);
  assert.equal(event.headshot,false);
});

for (const [enabled, impacts, expected] of [[true,1,1],[true,2,2],[false,5,1]]) {
  test(`Rapier keeps the trail across three ricochets, blast=${enabled}, limit=${impacts}`, t=>{
    const {scene,world,frame}=setup(t);
    for (const x of [-2,2]) world.createCollider(RAPIER.ColliderDesc.cuboid(.05,5,5).setTranslation(x,0,0));
    const p=new Projectile(scene,world,new V(),new V(1,0,0),25,12,0,'bullet',true,false,
      'Cartoon Lightning Ball','Cartoon Bang,Cartoon Bang','Cartoon Bang,Bubble Explosion');
    p.blast=shotBlast({enabled,radius:3,damage:10,impacts});
    const hits=[],health=[],trails=[],stopped=[];
    let contacts=0;
    p.particleSystem={
      spawnLoadedEffect(name,pos,parent,rotation,cleanup,delay,oneShot){
        if (parent) {
          const trail=new THREE.Group();
          parent.add(trail);
          trails.push(trail);
          return trail;
        }
        assert.equal(oneShot,true);
        hits.push([name,pos.x]);
      },
      stopLoadedEffectEmission:trail=>stopped.push(trail),
      destroyLoadedEffect:trail=>trail.removeFromParent(),
    };
    const game={character:{getPosition:()=>new V(),takeDamage:n=>health.push(n)}};
    for(let i=0;i<120 && contacts<3;i++){
      frame(p,1/60,other=>{
        contacts++;
        const point=p.positionAtContact(other);
        assert.equal(p.impact(point,game),contacts<=expected);
        assert.equal(p.impact(point,game),false);
      });
      assert.equal(trails.length,1);
      near(trails[0].getWorldPosition(new V()).x,p.rigidBody.translation().x);
      assert.equal(stopped.length,0);
    }
    assert.equal(contacts,3);
    assert.equal(p.impactCount,expected);
    assert.deepEqual(health,Array(enabled?expected:0).fill(10));
    assert.deepEqual(hits.map(([name])=>name),Array(expected).fill(['Cartoon Bang','Bubble Explosion']).flat());
    for(const [,x] of hits) assert.ok(Math.abs(Math.abs(x)-1.90)<.12, JSON.stringify(hits));
    p.lifetime=.001;
    frame(p,1/60);
    assert.equal(p.isDead,true);
    assert.deepEqual(stopped,trails);
  });
}

test('reentrant damage callbacks, repeated destruction and late contacts cannot repeat the burst',t=>{
  const {scene,world}=setup(t);
  const p=new Projectile(scene,world,new V(),new V(1,0,0),10,5,0,'bullet',true);
  p.blast=shotBlast({enabled:true,impacts:3});
  const pos=new V();
  let effects=0,damage=0;
  p.particleSystem={spawnExplosionEffect(){effects++;}};
  const game={character:{getPosition:()=>pos,takeDamage(){
    damage++;
    assert.equal(p.impact(pos,game),false);
    p.destroy(pos);
  }}};
  assert.equal(p.impact(pos,game),true);
  p.destroy(pos);
  assert.equal(p.impact(pos,game),false);
  assert.deepEqual([effects,damage,p.impactCount],[1,1,1]);
});

test('a small blast at head height counts the touched player once and ignores a distant player', t=>{
  const {scene,world}=setup(t);
  const p=new Projectile(scene,world,new V(),new V(1,0,0),15,10,0,'bullet');
  p.blast=shotBlast({enabled:true,radius:.2,damage:36,falloff:true});
  p.shooterPlayerId='alice';
  const hits=[],texts=[];
  const game={character:{collider:{handle:0},getPosition:()=>new V(),takeDamage:n=>hits.push(n)},
    networkManager:{remotePlayers:new Map([['other',{currentPosition:new V(0,10,0)}]])},
    floatingTextManager:{spawnText:text=>texts.push(text)}};
  p.impact(new V(0,1.6,0),game,0);
  p.destroy(new V(0,1.6,0));
  assert.deepEqual(hits,[36]);
  assert.deepEqual(texts,['-36']);
});

const {shotLiquid,bounceLimit}=await server.ssrLoadModule('/server/shared/shotLiquid.ts');
const {paintPatch,surfaceContact}=await load('PaintSurface');
test('liquid settings and physical bounce count are sanitized on relay and remote launch', t=>{
  const {scene,world}=setup(t);
  assert.equal(bounceLimit(-1),0);
  assert.equal(bounceLimit(123),100);
  assert.equal(bounceLimit(NaN),0);
  assert.equal(shotLiquid({color:'invalid'}).color,'#13d6ad');
  let message,shoot;
  registerHandlers({register(key,fn){if(key==='playerShoot')shoot=fn;}});
  const room={combat:new CombatTracker(),broadcast:(id,m)=>message=m};
  shoot({roomId:'r',playerId:'a',room},{startPos:new V(),direction:new V(1,0,0),speed:12,drop:0,
    projectileType:'liquid',rebote:true,maxBounces:2.5,blast:{enabled:true,impacts:15},
    liquid:{flow:90,radius:-3,width:1,continuous:false,color:'#ff44cc',junk:true}});
  const m=message;
  assert.equal(m.blast.impacts,3);
  assert.equal(m.maxBounces,2);
  assert.deepEqual(m.liquid,{...shotLiquid(),flow:18,radius:.15,width:.4,continuous:false,color:'#ff44cc'});
  const game={sceneManager:{scene},world,projectiles:[]};
  handleRemoteShoot.call(game,m.startPos,m.direction,m.projectileType,m.speed,m.damage,m.drop,m.rebote,
    false,false,false,undefined,undefined,false,false,undefined,m.playerId,m);
  assert.deepEqual(game.projectiles[0].liquid,m.liquid);
  assert.equal(game.projectiles[0].maxBounces,2);
});

test('two physical rebounds survive the first burst and stop on the third wall contact', t=>{
  const {scene,world,frame}=setup(t);
  for(const x of [-2,2]) world.createCollider(RAPIER.ColliderDesc.cuboid(.05,5,5).setTranslation(x,0,0));
  const p=new Projectile(scene,world,new V(),new V(1,0,0),25,12,0,'bullet',true);
  p.maxBounces=2;
  p.blast=shotBlast({enabled:true,impacts:1});
  let effects=0;
  p.particleSystem={spawnExplosionEffect(){effects++;}};
  const contacts=[];
  for(let i=0;i<170 && !p.isDead;i++){
    frame(p,1/60,other=>{
      const result=p.contact(other,{});
      assert.equal(p.contact(other,{}),null);
      contacts.push(result.bounce);
      if (!result.bounce) p.destroy(result.point);
    });
  }
  assert.deepEqual(contacts,[true,true,false]);
  assert.equal(p.bounceCount,2);
  assert.equal(p.isDead,true);
  assert.equal(effects,1);
  assert.equal(p.rigidBody.isValid(),false);
});

test('paint hugs the front face and clips against edges of rotated walls and curved colliders', t=>{
  const {world}=setup(t);
  const q=new THREE.Quaternion().setFromAxisAngle(new V(0,1,0),.38);
  const box=world.createCollider(RAPIER.ColliderDesc.cuboid(1,2,.05).setRotation(q));
  const ball=world.createCollider(RAPIER.ColliderDesc.ball(2).setTranslation(3,0,0));
  const style=shotLiquid({radius:1});
  const hit=surfaceContact(box,new V(.9,1.9,-.15).applyQuaternion(q),new V(0,0,1).applyQuaternion(q));
  const patch=paintPatch(box,hit.point,hit.normal,style);
  const pos=patch.getAttribute('position');
  for(let i=0;i<pos.count;i++) {
    assert.ok(Math.abs(pos.getX(i))<=1 && Math.abs(pos.getY(i))<=2);
    near(pos.getZ(i),-.05);
    near(patch.getAttribute('normal').getZ(i),-1);
  }
  const curved=paintPatch(ball,new V(3,2,0),new V(0,1,0),style);
  const vertices=curved.getAttribute('position');
  assert.ok(vertices.count>20);
  for(let i=0;i<vertices.count;i++) near(new V().fromBufferAttribute(vertices,i).length(),2,.01);
});

test('local liquid pulses use the selected flow and keep a snapshot of the weapon colour',async t=>{
  const {GunItem}=await server.ssrLoadModule('/src/client/items/GunItem.ts');
  const {world,scene}=setup(t);
  const gun=new GunItem({projectileType:'liquid',rebote:true,maxBounces:3,liquid:{color:'#26ab19',flow:12}});
  const shots=[];
  const context={world,scene,origin:new V(),direction:new V(0,0,-1),registerProjectile:p=>shots.push(p)};
  assert.equal(gun.repeatsWhileHeld,true);
  assert.equal(gun.fireInterval,1/12);
  gun.use(context);
  gun.use(context);
  assert.equal(shots.length,1);
  assert.equal(shots[0].maxBounces,3);
  gun.liquid.color='#12adef';
  gun.liquid.continuous=false;
  assert.equal(shots[0].liquid.color,'#26ab19');
  assert.equal(gun.repeatsWhileHeld,false);
  assert.equal(gun.fireInterval,gun.cooldown);
});

test('paint territory counts overlapping rotated areas once, transfers ownership, and never reveals old ink',async()=>{
  const {PaintGrid,density}=await server.ssrLoadModule('/server/shared/PaintGrid.ts');
  const {paintBounds}=await server.ssrLoadModule('/src/client/paint/PaintBounds.ts');
  const rect={x:0,z:0,w:2,d:2,yaw:0};
  const mask=paintBounds([rect,{...rect,x:1,yaw:Math.PI/2}]);
  assert.equal(mask.total,6*density**2);
  assert.equal(paintBounds([{...rect,x:2}],0,mask.rows).total,2*density**2);
  const grid=new PaintGrid();
  const s={role:'a',color:'#112233',x:0,y:0,z:0,nx:0,ny:1,nz:0,radius:4,splatter:.7,floor:true,expires:0};
  grid.setBounds(mask.contains);
  grid.apply(s);
  assert.equal(grid.totals.get('a'),mask.total);
  const rev=grid.revision;
  for(let i=0;i<50;i++)grid.apply(s);
  assert.equal(grid.revision,rev);
  grid.apply({...s,role:'b',color:'#11ff22',expires:1000});
  assert.deepEqual([...grid.totals],[['b',mask.total]]);
  grid.apply({...s,ny:0,nx:1,floor:false});
  assert.deepEqual([...grid.totals],[['b',mask.total]]);
  grid.setBounds(paintBounds([rect]).contains);
  assert.equal(grid.totals.get('b'),4*density**2);
  grid.expire(1000);
  assert.equal(grid.totals.size,0);
  assert.equal(grid.tiles.size,0);
});

test('paint territory join snapshot belongs only to the current room lifetime',async()=>{
  const {RoomManager}=await server.ssrLoadModule('/server/managers/RoomManager.ts');
  const {handleJoinRoom}=await server.ssrLoadModule('/server/handlers/Joinroom.ts');
  const {PaintGrid}=await server.ssrLoadModule('/server/shared/PaintGrid.ts');
  const room=new RoomManager();
  const join=roomId=>{
    const grid=new PaintGrid();
    const messages=[];
    const ws={readyState:1,send:data=>{
      const m=JSON.parse(data);
      messages.push(m.type);
      if(m.type==='paintTile')grid.restore(m.tile);
    }};
    handleJoinRoom(ws,{roomId,playerName:'guest'},room);
    assert.deepEqual(messages.slice(0,2),['welcome','paintStart']);
    return {id:ws.playerId,grid};
  };
  const first=join('match');
  const active=room.paint.get('match').grid;
  active.apply({role:'coral',color:'#ed4567',x:-8,y:0,z:8,nx:0,ny:1,nz:0,radius:2,splatter:.5,floor:true,expires:0});
  const late=join('match');
  assert.deepEqual(late.grid.totals,active.totals);
  assert.equal(late.grid.tiles.size,4);
  assert.equal(join('other').grid.tiles.size,0);
  room.removePlayer('match',first.id);
  assert.equal(room.paint.get('match').grid,active);
  room.removePlayer('match',late.id);
  assert.equal(join('match').grid.tiles.size,0);
});

test('paint volume excludes touching faces and covered floor, retains independent floors, ceilings and walls',async t=>{
  const {ExposedSurfaces,constructionObjects}=await server.ssrLoadModule('/src/client/paint/ExposedSurfaces.ts');
  const {paintBounds}=await server.ssrLoadModule('/src/client/paint/PaintBounds.ts');
  const {scene,world}=setup(t);
  const box=(uuid,x,y,z,w,h,d)=>{
    const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial());
    o.position.set(x,y,z);
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,y,z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(w/2,h/2,d/2),body);
    o.userData={uuid,mapObjectType:'wall',rigidBody:body};
    scene.add(o);
    return o;
  };
  const block=box('block',0,1,0,2,2,2),wall=box('back',0,1,-1.25,2,2,.5);
  const zone=paintBounds([{x:0,z:0,w:10,d:10,yaw:0}]);
  function scan(){
    const exposed=new ExposedSurfaces();
    const survey=exposed.build(constructionObjects(scene.children),zone,()=>0);
    while(!survey.next().done){}
    return exposed;
  }
  const exposed=scan();
  near(exposed.areaByObject.get('block'),4*4);
  near(exposed.hidden/64,5);
  near(exposed.total,16+7);
  const face={objectId:'block',role:'blue',color:'#1122ef',x:0,y:1,z:1,nx:0,ny:0,nz:1,radius:2,splatter:0,expires:0,floor:false};
  const hidden={...face,z:-1,nz:-1};
  const top={...face,role:'red',y:2,z:0,ny:1,nz:0};
  exposed.update([face,hidden,top],1,1);
  near(exposed.scores.get('blue'),4);
  near(exposed.scores.get('red'),4);
  const red={...face,role:'red',expires:10};
  exposed.update([face,hidden,top,red],2,2);
  near(exposed.scores.get('red'),8);
  assert.equal(exposed.scores.has('blue'),false);
  exposed.update([face,hidden,top,red],2,12);
  near(exposed.scores.get('red'),4);
  assert.equal(exposed.scores.has('blue'),false);
  wall.position.z-=.035;
  near(scan().areaByObject.get('block'),16);
  wall.position.x+=1;
  near(scan().areaByObject.get('block'),18);
  wall.position.z-=.2;
  near(scan().areaByObject.get('block'),20);
  const bridge=box('bridge',0,5,0,2,2,2);
  bridge.rotation.y=.45;
  const open=scan();
  near(open.areaByObject.get('bridge'),24);
  near(open.hidden/64,5);
  open.update([top,{...top,objectId:'bridge',role:'blue',y:4,ny:-1}],4,14);
  near(open.scores.get('blue'),4);
  near(open.scores.get('red'),4);
  assert.ok(block);
});

test('liquid drops are bounded and the shared edge is deterministic',async()=>{
  const ink=shotLiquid({dropSize:100,splashPower:0,droplets:999});
  assert.deepEqual([ink.dropSize,ink.splashPower,ink.droplets],[2.5,.25,48]);
  const {paintShape}=await server.ssrLoadModule('/server/shared/PaintShape.ts');
  const a=paintShape(.8),b=paintShape(.8);
  assert.deepEqual(a.drops,b.drops);
  assert.ok(a.drops.length>10);
  for(const d of a.drops)assert.ok(a.contains(d.x,d.y));
  assert.ok(a.contains(.5,.1)&&!a.contains(1.01,0));
});

test('paint volume clips a sloping ramp and excludes a cylinder base on the ground',async t=>{
  const {ExposedSurfaces,constructionObjects}=await server.ssrLoadModule('/src/client/paint/ExposedSurfaces.ts');
  const {paintBounds}=await server.ssrLoadModule('/src/client/paint/PaintBounds.ts');
  const {RampUtils}=await server.ssrLoadModule('/src/client/utils/RampUtils.ts');
  const {scene,world}=setup(t);
  function shape(id,geometry,collider,x){
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
    mesh.position.set(x,1,0);
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,1,0));
    world.createCollider(collider,body);
    mesh.userData={uuid:id,mapObjectType:id,rigidBody:body};
    scene.add(mesh);
  }
  shape('cylinder',new THREE.CylinderGeometry(1,1,2,32),RAPIER.ColliderDesc.cylinder(1,1),-2);
  const size={x:2,y:2,z:2};
  shape('ramp',RampUtils.createGeometry(size),RampUtils.createColliderDesc(size,RAPIER),2);
  const scan=w=>{
    const zone=paintBounds([{x:0,z:0,w,d:10,yaw:0}]);
    const index=new ExposedSurfaces();
    for(const _ of index.build(constructionObjects(scene.children),zone,()=>0)){}
    return index;
  };
  const full=scan(10),half=scan(4);
  near(full.areaByObject.get('cylinder'),5*Math.PI,.06);
  near(full.areaByObject.get('ramp'),8+4*Math.SQRT2,.08);
  near(half.areaByObject.get('cylinder'),full.areaByObject.get('cylinder')/2,.1);
  assert.ok(half.areaByObject.get('ramp')>0&&half.areaByObject.get('ramp')<full.areaByObject.get('ramp'));
});
