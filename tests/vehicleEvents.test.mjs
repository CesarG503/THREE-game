import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, op, contract, events;
before(async () => { kit = await vehicleTrack(); op = await kit.load('/src/client/vehicles/vehicleOperation.ts'); contract = await kit.load('/server/shared/vehicleContract.ts'); events = await kit.load('/src/client/vehicles/vehicleEvents.ts'); });
after(() => kit.server.close());

/** Every moment names a signal equal to itself. */
const named = () => Object.fromEntries(contract.VEHICLE_EVENTS.map(e => [e, e]));
const own = (extra = {}, id = 'buggy') => contract.normalizeVehicle({ ...kit.freshVehicle(id).definition, events: named(), ...extra });
const listen = (t) => { const told = []; t.game.emitSignal = s => told.push(s); return told; };
const net = (playerId) => ({ playerId, isConnected: true, remotePlayers: new Map(), sendPlayerAction() {} });

test('only known moments with a short name are kept, and none leaves no trace', () => {
  const d = contract.normalizeVehicle({ events: { mount: '  puerta  ', dismount: '', seat: 3, jump: 'x', turbo: 'a'.repeat(90) } });
  assert.deepEqual(d.events, { mount: 'puerta', turbo: 'a'.repeat(60) });
  for (const nothing of [undefined, {}, null, 'x', { mount: '   ' }]) assert.equal('events' in contract.normalizeVehicle({ events: nothing }), false);
  assert.deepEqual(contract.normalizeVehicle(JSON.parse(JSON.stringify(d))).events, d.events);
});

test('a vehicle that names nothing tells nothing and drives exactly as before', () => {
  const go = (definition) => {
    const t = kit.track(), v = t.add({ definition }), told = listen(t); t.ride(v); const trace = [];
    t.run(3, { forward: true }, () => { trace.push(...v.position.toArray(), t.system.speed, v.userData.logicProperties.consumableUse); });
    t.run(1, { forward: true, left: true, crouch: true }, () => { trace.push(...v.position.toArray(), t.system.speed); });
    return { trace, told };
  };
  const plain = go(kit.freshVehicle('buggy').definition), talking = go(own());
  assert.deepEqual(plain.told, []); assert.deepEqual(plain.trace, talking.trace);
});

test('getting on, the engine, the lights, the turbo and getting off are told once each', () => {
  const t = kit.track(), definition = own({}), told = listen(t);
  const v = t.add({ definition, logic: { turbo: { mode: 'recharge' } } });
  t.run(0.2); assert.deepEqual(told, []);
  t.ride(v); assert.deepEqual(told, ['mount', 'engineOn']);
  t.run(1, { forward: true }); told.length = 0;
  t.system.body.wanted = true; t.run(0.5, { forward: true }); assert.deepEqual(told, ['lightsOn']); told.length = 0;
  t.run(0.6, { forward: true, turbo: true }); assert.deepEqual(told, ['turbo']); told.length = 0;
  t.game.inputManager.keys.turbo = false; t.run(4, { crouch: true }); told.length = 0;
  t.system.dismount(); t.run(0.5); assert.deepEqual(told, ['dismount', 'engineOff']);
});

test('damage, ruin, repair and an empty tank are each told when they happen', () => {
  const t = kit.track(), told = listen(t), v = t.add({ definition: own(), logic: { durabilityEnabled: true, maxDurability: 100, durability: 100 } }), props = v.userData.logicProperties;
  t.run(0.2); t.system.handleProjectileCollision(v.userData.rigidBody, { isDead: false, damage: 10 }); t.run(0.3); assert.deepEqual(told, ['damaged']);
  t.system.handleProjectileCollision(v.userData.rigidBody, { isDead: false, damage: 10 }); t.run(0.3); assert.deepEqual(told, ['damaged'], 'already damaged');
  t.system.handleProjectileCollision(v.userData.rigidBody, { isDead: false, damage: 500 }); t.run(0.3); assert.deepEqual(told, ['damaged', 'destroyed']);
  told.length = 0; t.system.repair(v); t.run(0.3); assert.deepEqual(told, ['repaired']);
  told.length = 0; props.consumableUse = 0; t.run(0.5); assert.deepEqual(told, ['empty']);
});

test('a parked engine that stops by itself, a door and righting are told by whoever answers for it', () => {
  const t = kit.track(), told = listen(t), v = t.add({ definition: own({ operation: { engine: 'manual' } }) });
  t.ride(v); told.length = 0; op.toggleEngine(v); t.run(0.2); assert.deepEqual(told, ['engineOn']);
  t.system.dismount(); told.length = 0; t.run(21); assert.deepEqual(told, ['engineOff']);
  const d = kit.track(), heard = listen(d), base = own({ operation: { doors: 'manual' } }), car = d.add({ definition: contract.normalizeVehicle({ ...base, doors: [{ id: 'izq', seat: 'driver', hinge: [0, 0, 0] }] }) });
  car.openDoor = () => {}; d.system.nearest = () => car;
  d.system.interact(); assert.deepEqual(heard, ['doorOpen']); d.run(0.3); assert.deepEqual(heard, ['doorOpen']);
  heard.length = 0; car.userData.vehicleToppled = true; d.system.physicsOf(car).rightBike = () => true; d.system.interact(); assert.deepEqual(heard, ['recovered']);
});

test('arriving late, and hearing of a parked one, tells nothing', () => {
  const t = kit.track({ network: net('a') }), told = listen(t), definition = own({ operation: { engine: 'manual', parkingBrake: true } });
  const source = kit.track(), other = source.add({ definition, uuid: 'x', logic: { durabilityEnabled: true, maxDurability: 100, durability: 40 } }); source.ride(other); op.toggleEngine(other);
  const packet = JSON.parse(JSON.stringify(source.system.getNetworkState())); delete packet.seat; packet.fuel = 0; packet.durability = 0; packet.durabilityRevision = 4;
  t.system.receivePark('', packet);
  const v = t.add({ definition, uuid: 'x', logic: { durabilityEnabled: true, maxDurability: 100, durability: 100 } });
  t.run(1); assert.equal(v.userData.logicProperties.durability, 0, 'the room state arrived'); assert.deepEqual(told, []);
  t.system.receiveDurability('', { uuid: 'x', durability: 100, durabilityRevision: 9 }); t.run(0.5);
  assert.equal(v.userData.logicProperties.durability, 100); assert.deepEqual(told, []);
});

test('whoever only watches tells nothing of what another drives', () => {
  const network = net('b'), t = kit.track({ network }), told = listen(t), definition = own();
  const source = kit.track({ network: net('a') }), heard = listen(source), theirs = source.add({ definition, uuid: 'x' }); source.ride(theirs); source.system.body.wanted = true; source.run(0.5, { forward: true });
  assert.deepEqual(heard, ['mount', 'engineOn', 'lightsOn']);
  const v = t.add({ definition, uuid: 'x' }); t.run(0.2);
  const remote = { currentType: 'skin', state: { motorbike: JSON.parse(JSON.stringify(source.system.getNetworkState())) }, syncVehicleSeat() {}, setGravityOrientation() {} };
  network.remotePlayers.set('a', remote);
  for (let i = 0; i < 20; i++) { t.system.syncRemote(1 / 60); t.run(1 / 60); }
  assert.equal(v.userData.vehicleDriver, 'a'); assert.deepEqual(told, []);
  network.remotePlayers.delete('a'); for (let i = 0; i < 20; i++) { t.run(1 / 60); t.system.syncRemote(1 / 60); }
  assert.deepEqual(told, []);
});

test('closing the game or removing the vehicle tells nothing', () => {
  const t = kit.track(), v = t.add({ definition: own() }); t.ride(v); const told = listen(t); t.system.forgetSpawnBike(v); assert.deepEqual(told, []);
  const u = kit.track(), w = u.add({ definition: own() }); u.ride(w); const heard = listen(u); u.system.speedLines.dispose = () => {}; u.system.dispose(); assert.deepEqual(heard, []);
});

test('the Studio only offers the moments a vehicle can have', () => {
  const bare = events.possibleEvents(contract.normalizeVehicle({ controller: 'motorbike' }), {});
  for (const no of ['turbo', 'damaged', 'repaired', 'destroyed', 'doorOpen', 'lightsOn']) assert.equal(bare.includes(no), false, no);
  for (const yes of ['mount', 'dismount', 'engineOn', 'engineOff', 'empty', 'recovered']) assert.ok(bare.includes(yes), yes);
  const full = contract.normalizeVehicle({ ...own({ operation: { doors: 'manual' } }), doors: [{ id: 'izq', seat: 'driver', hinge: [0, 0, 0] }], lights: [{ signal: 'head' }], seats: [{ id: 'driver' }, { id: 'passenger' }] });
  assert.deepEqual(events.possibleEvents(full, { turbo: {}, durabilityEnabled: true }), [...contract.VEHICLE_EVENTS]);
  assert.equal(events.possibleEvents(full, { fuelConsumption: 0 }).includes('empty'), false);
});

test('a match run by the server accepts what vehicles say when something in the map listens', async () => {
  const THREE = await import('three'), { matchPlan } = await kit.load('/src/client/platform/matchSignals.ts'), scene = new THREE.Scene();
  const put = (uuid, type, logicProperties) => { const o = new THREE.Object3D(); Object.assign(o.userData, { uuid, mapObjectType: type, logicProperties }); scene.add(o); };
  put('car', 'motorbike', { vehicle: { events: { mount: 'car-ready', turbo: 'nobody-hears' } } }); put('old', 'motorbike', undefined);
  put('gate', 'wall', { sequences: [{ name: 'open', triggerType: 'signal', triggerSignal: 'car-ready', loop: false, speed: 6, waypoints: [{ x: 0, y: 1, z: 0 }, { x: 0, y: 9, z: 0 }] }] });
  const plan = matchPlan({ sceneManager: { scene } }, []);
  assert.deepEqual(plan.motions.map(m => [m.object, m.start]), [['gate', ['car-ready']]]);
  assert.ok(plan.inputs.includes('car-ready')); assert.equal(plan.inputs.includes('nobody-hears'), false);
});
