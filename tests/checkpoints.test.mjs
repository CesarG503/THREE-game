import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { CheckpointSystem } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
const { CHECKPOINT, circuits, lapId, resizeCheckpoint } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointCircuit.ts');
const { MapObjectItem } = await server.ssrLoadModule('/src/client/items/MapObjectItem.ts');
const { loadMap, saveMap, emitSignal, setObjectBodyType } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
const { regenerateObjectPhysics } = await server.ssrLoadModule('/src/client/core/GamePhysics.ts');
await RAPIER.init();

const storage = new Map();
const original = MapObjectItem.prototype.generateIcon;
MapObjectItem.prototype.generateIcon = () => '';
globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
beforeEach(() => storage.clear());
after(() => {
  delete globalThis.localStorage;
  MapObjectItem.prototype.generateIcon = original;
  return server.close();
});

function fixture(t, playerId = 'p1') {
  const scene = new THREE.Scene();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  t.after(() => world.free());
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.35));
  const signals = [], messages = [], events = [];
  const game = { world, setObjectBodyType, sceneManager: { scene }, character: { collider }, updateEnvironmentConfig() {},
    networkManager: { playerId, sendPlayerAction: (kind, data) => messages.push(structuredClone(data)) },
    emitSignal(id) { signals.push(id); emitSignal.call(game, id); }, roomId: 'city', gameMode: 'play' };
  storage.set('playerName', playerId);
  const system = game.checkpointSystem = new CheckpointSystem(game);
  for (const type of ['checkpoint', 'lap']) system.addEventListener(type, e => events.push({ type, ...e.detail }));
  const item = new MapObjectItem(CHECKPOINT, 'Punto', CHECKPOINT, '', 0x10b981, { x: 0.2, y: 2, z: 2 });
  function place(x, patch = {}) {
    item.logicProperties = patch;
    item.spawnObject(scene, world, new THREE.Vector3(x, -1, 0));
    return scene.children.at(-1);
  }
  function at(x, z = 0, dt = 1 / 60) {
    collider.setTranslation({ x, y: 0, z });
    system.update(dt);
  }
  return { game, scene, system, signals, events, messages, place, at };
}

test('three sensors count one lap in order and activate movement signals once', t => {
  const { game, scene, system, place, at, signals, events } = fixture(t);
  const points = [place(0, { lapSignal: 'reward' }), place(10, { pointSignal: 'middle' }), place(20)];
  const id = points[0].userData.logicProperties.circuitId;
  assert.equal(circuits(scene).size, 1);
  assert.ok(points.every(p => p.userData.rigidBody.collider(0).isSensor()));
  const target = new THREE.Object3D();
  const seq = { waypoints: [], triggerType: 'signal', triggerSignals: [{ id: lapId(id) }] };
  target.userData.logicProperties = { sequences: [seq] };
  scene.add(target);
  at(10); at(20); at(0); at(0); at(20); at(0); at(10); at(10);
  assert.equal(seq.active, undefined);
  at(20); at(20);
  assert.equal(seq.active, true);
  const [a, b, c] = points.map(p => p.userData.uuid);
  assert.deepEqual(signals, [a, b, 'middle', c, lapId(id), 'reward']);
  assert.deepEqual(events.map(e => e.type), ['checkpoint', 'checkpoint', 'checkpoint', 'lap']);
  assert.equal(events.at(-1).playerId, 'p1');
  assert.equal(system.standings(points)[0].laps, 1);
  assert.equal(JSON.stringify(saveMap.call(game)).includes('visited'), false);
  at(0); at(10); at(20);
  assert.equal(system.standings(points)[0].laps, 2);
});

test('partial progress and counts survive map reload and stay isolated by player and map', t => {
  const a = fixture(t);
  const points = [a.place(0), a.place(10)];
  const saved = JSON.parse(JSON.stringify(saveMap.call(a.game)));
  a.at(0); a.at(10); a.at(0);
  loadMap.call(a.game, structuredClone(saved));
  const restored = [...circuits(a.scene).values()][0];
  a.at(10);
  assert.equal(a.system.standings(restored)[0].laps, 2);
  const b = fixture(t, 'p2');
  loadMap.call(b.game, structuredClone(saved));
  const second = [...circuits(b.scene).values()][0];
  b.at(10);
  b.system.receive('p1', a.messages.at(-1));
  assert.deepEqual(b.system.standings(second).map(row => row.laps), [0, 2]);
  assert.equal(b.events.at(-1).local, false);
  assert.deepEqual(b.signals, []);
  b.at(0); b.at(10);
  assert.deepEqual(b.system.standings(second).map(row => row.laps), [1, 2]);
  assert.equal(a.system.standings(restored)[0].laps, 2);
  a.game.roomId = 'other';
  loadMap.call(a.game, saved);
  assert.equal(a.system.standings(points)[0].laps, 0);
});

test('sweep detects thin rotated gates in travel order and ignores respawns', t => {
  const { game, place, at, system, events } = fixture(t);
  const p = place(-1);
  p.rotation.y = Math.PI / 4;
  regenerateObjectPhysics.call(game, p);
  const points = [p, place(1)];
  at(-2); at(2);
  assert.equal(system.standings(points)[0].laps, 1);
  assert.equal(events.length, 3);
  game.character.isDead = true;
  at(-1);
  game.character.isDead = false;
  at(-2); at(30);
  assert.equal(events.length, 3);
});

test('touch, center, disabled points, arbitrary order and independent circuits', t => {
  const { game, place, at, system } = fixture(t);
  const p = place(0, { ordered: false });
  const q = place(10);
  const center = place(0, { circuitName: 'Bonus', detection: 'center' });
  place(24, { checkpointEnabled: false });
  at(10); at(20); at(10); at(0.3);
  assert.equal(system.standings([p, q])[0].laps, 1);
  assert.equal(system.standings([center])[0].laps, 0);
  at(0); at(0); at(0);
  assert.equal(system.standings([center])[0].laps, 1);
  system.reset([center]);
  at(0);
  assert.equal(system.standings([center])[0].laps, 0);
  at(10);
  game.gameMode = 'editor';
  system.clear();
  at(0);
  assert.equal(system.standings([center])[0].laps, 0);
  system.testing.add(center.userData.logicProperties.circuitId);
  at(0);
  assert.equal(system.standings([center])[0].laps, 1);
});

test('round sensors resize with physics, match spherical corners and work while riding', t => {
  const { game, place, at, system } = fixture(t);
  const p = place(0);
  p.userData.originalScale = { x: 4, y: 1, z: 1, shapeType: 'sphere' };
  p.userData.shapeType = 'sphere';
  resizeCheckpoint(p, 'x');
  regenerateObjectPhysics.call(game, p);
  assert.equal(p.geometry.parameters.radius, 2);
  assert.equal(p.userData.rigidBody.collider(0).radius(), 2);
  assert.equal(p.userData.rigidBody.collider(0).isSensor(), true);
  at(1.9, 1.9);
  assert.equal(system.standings([p])[0].laps, 0);
  const bike = game.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  game.world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.5, 1), bike);
  game.vehicleSystem = { mounted: { userData: { rigidBody: bike } } };
  at(15);
  assert.equal(system.standings([p])[0].laps, 1);
});

test('late players receive standings without replaying signals, and disconnect clears their row', t => {
  const a = fixture(t);
  const points = [a.place(0)];
  a.at(0);
  const b = fixture(t, 'other');
  loadMap.call(b.game, JSON.parse(JSON.stringify(saveMap.call(a.game))));
  const sync = b.messages.at(-1);
  assert.equal(sync.request, true);
  a.system.receive('other', sync);
  assert.equal(a.system.standings(points).length, 2);
  b.system.receive('p1', a.messages.at(-1));
  assert.equal(b.system.standings(points)[1].laps, 1);
  assert.deepEqual(b.signals, []);
  assert.deepEqual(b.events, []);
  a.system.leave('other');
  assert.equal(a.system.standings(points).length, 1);
});

test('wall and interactive sensors exclude the camera and preserve configurable borders without extra colliders', async t => {
  const { CHECKPOINT_WALL } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointCircuit.ts');
  const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
  const { updateMapBorder } = await server.ssrLoadModule('/src/client/utils/MapObjectBorder.ts');
  const { game, scene } = fixture(t);
  const excluded = obj => CameraController.prototype.isCollisionExcluded.call({}, obj);
  const spawn = (type, isTraversable) => {
    const item = new MapObjectItem(type, 'Pared', type, '', 0x10b981, { ...CHECKPOINT_WALL });
    item.logicProperties = { isTraversable };
    item.spawnObject(scene, game.world, new THREE.Vector3());
    return scene.children.at(-1);
  };
  const wall = spawn(CHECKPOINT, false);
  const { x, y, z } = wall.userData.rigidBody.collider(0).halfExtents();
  assert.deepEqual([x, y, z], [2.5, 1.5, 0.25]);
  assert.ok(wall.userData.rigidBody.collider(0).isSensor() && excluded(wall));
  for (const traversable of [true, false]) {
    const obj = spawn('interactive_collision', traversable);
    assert.equal(obj.userData.rigidBody.collider(0).isSensor(), traversable);
    assert.equal(excluded(obj), traversable);
    assert.ok(excluded(obj.children.find(c => c.userData.isMapBorder)));
  }
  wall.userData.textureSettings.border = { visible: true, color: '#ff0044', width: 4, opacity: 0.5 };
  updateMapBorder(wall);
  loadMap.call(game, JSON.parse(JSON.stringify(saveMap.call(game))));
  const restored = [...circuits(scene).values()][0][0];
  const line = restored.children.find(c => c.userData.isMapBorder);
  assert.equal(line.material.linewidth, 4);
  assert.equal(line.material.color.getHexString(), 'ff0044');
  assert.equal(line.material.opacity, 0.5);
  assert.equal(restored.userData.rigidBody.numColliders(), 1);
  restored.userData.textureSettings.border.visible = false;
  updateMapBorder(restored);
  assert.equal(restored.children.some(c => c.userData.isMapBorder), false);
});

test('timed goal records each lap, stops at the finish and resets cleanly', async t => {
  const { finishId, winId } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointCircuit.ts');
  const { game, place, at, system, signals, events, scene } = fixture(t);
  const point = place(0, { lapsToWin: 2, showStandings: true });
  const id = point.userData.logicProperties.circuitId;
  const notices = [];
  game.hud = { showRaceNotice(card) { if (card) notices.push(card); } };
  at(10, 0, 3); at(0, 0, 0);
  assert.equal(events.at(-1).finished, false);
  at(10, 0, 0); at(10, 0, 2); at(0, 0, 0);
  at(10); at(0);
  const row = system.standings([point])[0];
  assert.deepEqual(row.lapTimesMs, [3000, 2000]);
  assert.equal(row.bestLapMs, 2000);
  assert.equal(row.finished, true);
  assert.deepEqual(signals.slice(-2), [finishId(id), winId(id)]);
  assert.equal(signals.filter(s => s === winId(id)).length, 1);
  assert.match(notices.at(-1).title, /Victoria/);
  assert.match(notices.at(-1).lines[0], /00:02.000/);
  loadMap.call(game, JSON.parse(JSON.stringify(saveMap.call(game))));
  const points = circuits(scene).get(id);
  assert.deepEqual(system.standings(points)[0].lapTimesMs, [3000, 2000]);
  system.reset(points);
  assert.equal(system.standings(points)[0].finished, false);
  assert.deepEqual(system.standings(points)[0].lapTimesMs, []);
});

test('two near-simultaneous finishes follow server order and award a single victory', async t => {
  const { registerHandlers } = await server.ssrLoadModule('/server/handlers/Handlers.ts');
  let send;
  registerHandlers({ register(type, cb) { if (type === 'playerAction') send = cb; } });
  const a = fixture(t, 'a'), b = fixture(t, 'b');
  const points = [a.place(0, { lapsToWin: 1 })];
  loadMap.call(b.game, JSON.parse(JSON.stringify(saveMap.call(a.game))));
  const { RoomManager } = await server.ssrLoadModule('/server/managers/RoomManager.ts');
  const room = new RoomManager();
  room.broadcast = (id, packet) => {
    for (const player of [a, b]) player.system.receive(packet.playerId, structuredClone(packet.data));
  };
  for (const player of [a, b]) {
    const network = player.game.networkManager;
    room.addPlayer('city', network.playerId, network.playerId, { x: 0, y: 0, z: 0 }, {});
    network.raceSession = room.getRaceSession('city');
    network.isConnected = true;
    player.at(10, 0, 1);
    player.at(0, 0, 0);
    assert.deepEqual(player.signals, []);
  }
  const reports = [b.messages.at(-1), a.messages.at(-1)];
  for (const [i, playerId] of ['b', 'a'].entries()) {
    send({ roomId: 'city', room, playerId }, { actionType: 'checkpointProgress', data: reports[i] });
  }
  for (const player of [a, b]) {
    const rows = player.system.standings(points).sort((x, y) => x.position - y.position);
    assert.deepEqual(rows.map(row => row.playerId), ['b', 'a']);
    assert.deepEqual(player.events.filter(e => e.type === 'lap' && e.won).map(e => e.playerId), ['b']);
    assert.equal(player.signals.filter(s => s.startsWith('finish:')).length, 1);
    assert.equal(player.signals.filter(s => s.startsWith('win:')).length, player === b ? 1 : 0);
  }
  a.system.leave('b');
  assert.equal(a.system.standings(points)[0].position, 2);
  a.system.clear();
  // The map may load before the socket receives its welcome.
  a.game.networkManager.raceSession = undefined;
  a.system.sync();
  a.game.networkManager.raceSession = room.getRaceSession('city');
  a.system.sync();
  assert.equal(a.system.standings(points)[0].position, 2);
  assert.equal(room.recordFinish('city', points[0].userData.logicProperties.circuitId, 'a'), 2);
  room.removePlayer('city', 'a');
  room.removePlayer('city', 'b');
  room.addPlayer('city', 'a', 'a', { x: 0, y: 0, z: 0 }, {});
  a.game.networkManager.raceSession = room.getRaceSession('city');
  assert.equal(a.system.standings(points)[0].laps, 0);
});

test('first crossing starts a closed race and only a return after every gate completes a timed lap', t => {
  const a = fixture(t);
  const points = [a.place(0, { startFinish: true, lapsToWin: 2 }), a.place(10), a.place(20)];
  const row = () => a.system.standings(points)[0];
  a.at(30, 0, 12); a.at(0, 0, 0); a.at(30, 0, 0); a.at(0, 0, 0);
  assert.equal(row().laps, 0);
  a.at(10, 0, 0); a.at(20, 0, 0);
  assert.equal(row().laps, 0);
  a.at(20, 0, 3); a.at(0, 0, 0);
  assert.deepEqual(row().lapTimesMs, [3000]);
  a.at(10, 0, 0); a.at(20, 0, 0); a.at(20, 0, 2); a.at(0, 0, 0);
  assert.deepEqual(row().lapTimesMs, [3000, 2000]);
  assert.equal(row().finished, true);
});

test('only required gates count, recovery-only contacts persist locally and do not affect ranking', t => {
  const a = fixture(t);
  const start = a.place(0, {startFinish:true, lapsToWin:2});
  const rescue = a.place(10, {requiredForLap:false});
  const mandatory = a.place(20, {recoveryPoint:false});
  const id = start.userData.logicProperties.circuitId;
  const points = [start,rescue,mandatory];
  const saved = JSON.parse(JSON.stringify(saveMap.call(a.game)));
  const row = () => a.system.standings(points)[0];
  assert.equal(start.userData.logicProperties.requiredForLap,true);
  assert.equal(start.userData.logicProperties.recoveryPoint,true);
  a.at(0);
  const sent = a.messages.length;
  const stamp = row().passedAt;
  a.at(10);
  assert.equal(a.messages.length,sent);
  assert.equal(row().passedAt,stamp);
  assert.deepEqual(a.signals,[start.userData.uuid]);
  assert.deepEqual(row().visited,[start.userData.uuid]);
  assert.equal(a.system.recovery.last.get(id),rescue.userData.uuid);
  a.at(0);
  assert.equal(row().laps,0);
  a.at(20);
  assert.equal(a.system.recovery.last.get(id),rescue.userData.uuid);
  assert.equal(row().visited.length,2);
  loadMap.call(a.game,structuredClone(saved));
  const restored = circuits(a.scene).get(id);
  assert.equal(restored[1].userData.logicProperties.requiredForLap,false);
  assert.equal(restored[2].userData.logicProperties.recoveryPoint,false);
  assert.equal(a.system.recovery.last.get(id),rescue.userData.uuid);
  a.at(0);
  assert.equal(row().laps,1);
  const b = fixture(t,'p2');
  loadMap.call(b.game,saved);
  b.system.receive('p1',a.messages.at(-1));
  assert.equal(b.system.standings(points)[1].laps,1);
  assert.equal(b.system.recovery.last.has(id),false);
  // Second lap skips the optional point altogether.
  a.at(20); a.at(0);
  assert.equal(row().laps,2);
  assert.equal(a.events.filter(e=>e.type==='lap').length,2);
});

test('recovery-only circuits never award laps, inactive points and disabled roles are ignored', t => {
  const {system,place,at,events,signals,messages} = fixture(t);
  const a=place(0,{requiredForLap:false}), b=place(10,{requiredForLap:false,recoveryPoint:false});
  const id=a.userData.logicProperties.circuitId;
  place(20,{checkpointEnabled:false});
  at(0); at(10); at(20); at(10);
  assert.equal(system.recovery.last.get(id),a.userData.uuid);
  assert.equal(system.standings([a,b])[0].laps,0);
  assert.deepEqual([events,signals,messages],[[],[],[]]);
});

test('changing the rescue checkbox leaves the ordered route and elapsed lap intact', t=>{
  const {system,place,at} = fixture(t);
  const a=place(0,{lapsToWin:2}), b=place(10);
  at(0,0,1);
  a.userData.logicProperties.recoveryPoint=false;
  b.userData.logicProperties.recoveryPoint=false;
  at(5,0,2); at(10,0,0);
  const row=system.standings([a,b])[0];
  assert.equal(row.laps,1);
  assert.deepEqual(row.lapTimesMs,[3000]);
});

test('legacy maps default to both roles and unordered laps may skip recovery-only points', t => {
  const {game,scene,place,at,system} = fixture(t);
  place(0,{ordered:false});
  place(10);
  place(20);
  const legacy = JSON.parse(JSON.stringify(saveMap.call(game), (key,value) =>
    ['requiredForLap','recoveryPoint'].includes(key) ? undefined : value));
  loadMap.call(game,legacy);
  const points = [...circuits(scene).values()][0];
  assert.equal(points.length,3);
  for (const {userData} of points) {
    assert.equal(userData.logicProperties.requiredForLap,true);
    assert.equal(userData.logicProperties.recoveryPoint,true);
  }
  points[1].userData.logicProperties.requiredForLap=false;
  at(20); at(0);
  assert.equal(system.standings(points)[0].laps,1);
});

for (const ordered of [true,false]) test('early finish guides only to required controls and clears on contact, ordered='+ordered,t=>{
  const {game,place,at,system} = fixture(t);
  let guide;
  game.hud = {settings:{},updateRaceDirection:data=>guide=data};
  game.cameraController = {getForwardDirection:()=>new THREE.Vector3(1,0,0),getRightDirection:()=>new THREE.Vector3(0,0,1)};
  const points = [place(0,{ordered,startFinish:true}),place(10,{requiredForLap:false}),place(20,{name:'Puente'}),place(30)];
  at(0); at(10);
  assert.equal(guide,undefined);
  at(30); at(0);
  assert.equal(guide.missing,'Puente');
  assert.equal(guide.distance,20);
  assert.equal(guide.angle,0);
  assert.equal(system.standings(points)[0].laps,0);
  at(20);
  assert.equal(guide,undefined);
  at(30); at(0);
  assert.equal(system.standings(points)[0].laps,1);
  game.hud.settings.raceDirectionMissing=false;
  at(30); at(0);
  assert.equal(guide,undefined);
});

for (const ordered of [true,false]) test('continuous green guidance skips optional gates and leads back to the stripe, ordered='+ordered,t=>{
  const {game,place,at} = fixture(t);
  let guide;
  game.hud = {settings:{raceDirectionAlways:true},updateRaceDirection:data=>guide=data};
  game.cameraController = {getForwardDirection:()=>new THREE.Vector3(1,0,0),getRightDirection:()=>new THREE.Vector3(0,0,1)};
  place(0,{ordered,startFinish:true,name:'Meta',lapsToWin:1});
  place(10,{requiredForLap:false});
  place(15,{checkpointEnabled:false});
  place(20,{name:'Puente'});
  place(30,{name:'Túnel'});
  at(-5);
  assert.equal(guide.next,'Meta');
  assert.equal(guide.distance,5);
  at(0); at(10);
  assert.equal(guide.next,'Puente');
  at(10,0,0.1);
  assert.equal(guide.next,'Puente');
  assert.equal(guide.distance,10);
  at(30);
  if (ordered) {
    assert.equal(guide.missing,'Puente');
    assert.equal(guide.next,undefined);
  } else assert.equal(guide.next,'Puente');
  assert.equal(Math.abs(guide.angle),Math.PI);
  at(20);
  if (ordered) {
    assert.equal(guide.next,'Túnel');
    at(30);
  }
  assert.equal(guide.next,'Meta');
  at(0);
  assert.equal(guide,undefined);
});

test('race return ignores a dormant, completed or replaced race and honours recovery-only gates', t => {
  const {game,system,place,at}=fixture(t);
  const start=place(0,{lapsToWin:1}), rescue=place(10,{requiredForLap:false});
  const middle=place(20,{recoveryPoint:false}), finish=place(30);
  const id=start.userData.logicProperties.circuitId;
  let session=null;
  game.roomDay={raceSession:()=>session,input:()=>false,status:'playing',localGate:()=>false,listens:()=>true};
  game.character.startPosition=new THREE.Vector3(-15,0,3);
  assert.equal(system.raceReturn(),undefined);
  session='A';
  system.installRaces([id]);
  assert.equal(system.raceReturn().atStart,true);
  system.recovery.onDeath();
  const initial=system.recovery.takeRespawn(false);
  assert.equal(initial.position.x,-15);
  assert.equal(initial.position.z,3);
  at(0);at(10);at(20);
  assert.equal(system.raceReturn().point,rescue);
  system.recovery.onDeath();
  session='B';
  system.installRaces([id]);
  assert.equal(system.recovery.takeRespawn(false),undefined);
  system.installRaces([],[{id,visited:[start.userData.uuid,middle.userData.uuid],laps:0}]);
  assert.equal(system.raceReturn().point,start);
  system.installRaces([],[{id,visited:[],laps:1,finishPlace:1}]);
  assert.equal(system.raceReturn(),undefined);
  assert.equal(system.standings([start,rescue,middle,finish])[0].laps,1);
});

test('race return does not take an occupied bike or override a forced restart or disabled simultaneous death', t => {
  const {game,system,scene,place,at}=fixture(t);
  const gate=place(0,{lapsToWin:1});
  place(10);
  const cfg=gate.userData.logicProperties.recovery={onBoth:false};
  const bike=new THREE.Object3D();
  bike.userData.logicProperties={durabilityEnabled:true,durability:0};
  bike.userData.vehicleDriver='other';
  scene.add(bike);
  game.vehicleSystem={lastDriven:bike,prepareRecovery(){},moveRecoveryBike(){assert.fail('stole a vehicle')}};
  const pos=new THREE.Vector3(10,0,0);
  game.character.rigidBody={setTranslation:v=>pos.copy(v),setNextKinematicTranslation(){}};
  at(0);
  system.recovery.onDeath();
  assert.equal(system.recovery.takeRespawn(false),undefined);
  cfg.onBoth=true;
  system.recovery.onDeath();
  assert.equal(system.recovery.takeRespawn(true),undefined);
  system.recovery.onDeath();
  system.recovery.takeRespawn(false).finish();
  assert.equal(pos.x,0);
  assert.equal(bike.userData.vehicleDriver,'other');
  assert.equal(system.recovery.takeRespawn(false),undefined);
});
