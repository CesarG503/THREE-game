import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, op, contract, audio;
before(async () => { kit = await vehicleTrack(); op = await kit.load('/src/client/vehicles/vehicleOperation.ts'); contract = await kit.load('/server/shared/vehicleContract.ts'); audio = await kit.load('/src/client/vehicles/VehicleAudio.ts'); });
after(() => kit.server.close());
const FULL = { engine: 'manual', parkingBrake: true, doors: 'manual', exitStopped: true };
const own = (operation, id = 'buggy') => contract.normalizeVehicle({ ...kit.freshVehicle(id).definition, operation });

test('only the known switches survive, and none leaves no trace', () => {
  assert.deepEqual(own(FULL).operation, FULL);
  for (const nothing of [undefined, {}, null, 'x', { engine: 'auto', parkingBrake: 1, doors: true, exitStopped: 'yes' }]) assert.equal('operation' in own(nothing), false);
  assert.deepEqual(contract.normalizeVehicle(JSON.parse(JSON.stringify(own({ parkingBrake: true })))).operation, { parkingBrake: true });
  assert.equal(contract.normalizeVehicle({ feel: { horn: 'none' } }).feel.horn, 'none'); assert.equal('horn' in contract.normalizeVehicle({}).feel, false);
});

test('a vehicle with every step done drives and burns exactly like one with none', () => {
  const go = (operation) => {
    const { add, ride, run, system } = kit.track(), v = add({ definition: own(operation) }); ride(v);
    if (operation) { op.toggleEngine(v); assert.equal(op.parked(v), false); }
    const trace = []; run(4, { forward: true }, () => { trace.push(...v.position.toArray(), system.speed, v.userData.logicProperties.consumableUse); });
    run(2, { forward: true, left: true, crouch: true }, () => { trace.push(...v.position.toArray(), system.speed); }); return trace;
  };
  assert.deepEqual(go(FULL), go(undefined));
});

test('with the engine off it neither pulls nor burns, and says why', () => {
  for (const id of ['buggy', 'helicoptero', 'lancha', 'avioneta']) {
    let base; try { base = kit.freshVehicle(id); } catch { continue; } if (!base?.definition) continue;
    const { add, ride, run, system } = kit.track(), v = add({ id, definition: own({ engine: 'manual' }, id) }); ride(v);
    const fuel = v.userData.logicProperties.consumableUse, start = v.position.clone();
    run(1.5, { forward: true, jump: true }); assert.ok(v.position.distanceTo(start) < 0.4, `${id} stays`); assert.equal(v.userData.logicProperties.consumableUse, fuel, id);
    assert.match(system.instruments().status, /MOTOR APAGADO · I/);
    system.operate('KeyI'); run(1.5, { forward: true, jump: true }); assert.ok(v.userData.logicProperties.consumableUse < fuel, `${id} burns`);
  }
});

test('it does not start empty or broken, and stops by itself', () => {
  const { add, ride, run, system } = kit.track(), v = add({ definition: own({ engine: 'manual' }) }), props = v.userData.logicProperties; ride(v);
  const full = props.consumableUse; props.consumableUse = 0; assert.match(op.toggleEngine(v), /sin combustible/); assert.equal(op.engineOn(v), false);
  props.consumableUse = full; assert.match(op.toggleEngine(v), /en marcha/); run(0.2); system.dismount();
  assert.equal(op.engineOn(v), true); run(19); assert.equal(op.engineOn(v), true); run(1.5); assert.equal(op.engineOn(v), false);
});

test('the parking brake holds it, goes on when leaving, and only exists where there is a wheel', () => {
  const { add, ride, run, system } = kit.track(), v = add({ definition: own({ parkingBrake: true }) }); ride(v);
  system.operate('KeyP'); const at = v.position.clone(); run(1.5, { forward: true }); assert.ok(v.position.distanceTo(at) < 0.3); assert.match(system.instruments().status, /FRENO PUESTO · P/);
  system.operate('KeyP'); run(2, { forward: true }); assert.ok(v.position.distanceTo(at) > 3);
  assert.equal(system.dismount(), true); assert.equal(op.parked(v), true);
  assert.equal(op.toggleParking(add({ id: 'lancha', definition: own({ parkingBrake: true }, 'lancha'), at: [30, 0, 0] })), null);
});

test('nobody steps off a moving one that asks to stop, except from a wreck', () => {
  const { add, ride, run, system } = kit.track(), v = add({ definition: own({ exitStopped: true }) }); ride(v); run(2, { forward: true });
  assert.equal(system.dismount(), false); assert.equal(system.mounted, v);
  v.userData.vehicleToppled = true; assert.equal(op.holdsExit(v, 20), false); delete v.userData.vehicleToppled;
  run(4, { crouch: true }); assert.equal(system.dismount(), true);
});

test('the door is opened first, then one gets on', () => {
  const { add, system, game, scene } = kit.track(), base = own({ doors: 'manual' });
  const v = add({ definition: contract.normalizeVehicle({ ...base, doors: [{ id: 'izq', seat: 'driver', hinge: [0, 0, 0] }] }) }); v.openDoor = () => {};
  system.nearest = () => v; assert.equal(system.interact(), true); assert.equal(system.mounted, null); assert.deepEqual(system.body.heldDoors(v), ['izq']);
  assert.equal(system.interact(), true); assert.equal(system.mounted, v);
  system.body.update(scene.children.filter(o => o === v), 0.1, v, null); assert.deepEqual(system.body.heldDoors(v), [], 'it closes behind whoever got on');
});

test('the others see the same, and nonsense is refused', () => {
  const definition = own(FULL), a = kit.track(), b = kit.track(), mine = a.add({ definition, uuid: 'x' }), theirs = b.add({ definition, uuid: 'x' });
  a.ride(mine); op.toggleEngine(mine); a.system.signalKey('KeyJ', true);
  const packet = JSON.parse(JSON.stringify(a.system.getNetworkState())); assert.equal(packet.horn, true); assert.equal(packet.operation.engine, true); assert.equal(b.system.validNetworkState(packet), true);
  a.system.signalKey('KeyJ', false); assert.equal('horn' in a.system.getNetworkState(), false);
  for (const operation of [null, 3, [], { engine: 1 }, { parking: 'x' }, { doors: 'x' }, { doors: Array(9).fill('a') }, { doors: [3] }]) assert.equal(b.system.validNetworkState({ ...packet, operation }), false);
  assert.equal(b.system.validNetworkState({ ...packet, horn: 1 }), false);
  b.system.receiveOperation(theirs, packet); assert.equal(op.engineOn(theirs), true);
  const plain = b.add({ at: [20, 0, 0] }); b.system.receiveOperation(plain, packet); assert.equal(op.engineOn(plain, false), false);
});

test('what happens while driving is never in what is saved', () => {
  const { add, ride } = kit.track(), v = add({ definition: own(FULL) }), before = JSON.stringify(v.userData.logicProperties.vehicle); ride(v); op.toggleEngine(v); op.toggleParking(v);
  assert.equal(JSON.stringify(v.userData.logicProperties.vehicle), before); assert.equal(Object.keys(v.userData).some(k => /operation|engine|parking/i.test(k)), false);
});

test('the status is read from the vehicle', () => {
  const { add, ride, run } = kit.track(), v = add({ definition: own({ engine: 'manual' }) }); assert.equal(op.vehicleStatus(v), 'parked');
  v.userData.vehicleDriver = 'ana'; assert.equal(op.vehicleStatus(v), 'off'); op.toggleEngine(v); assert.equal(op.vehicleStatus(v), 'running');
  Object.assign(v.userData.logicProperties, { durabilityEnabled: true, durability: 10, maxDurability: 100 }); assert.equal(op.vehicleStatus(v), 'damaged');
  v.userData.logicProperties.durability = 0; assert.equal(op.vehicleStatus(v), 'disabled');
});

test('the historical motorcycle has no steps and no horn', () => {
  const { add, ride, run, system } = kit.track(), v = add({ plain: true }); ride(v);
  for (const key of ['KeyI', 'KeyP', 'KeyO', 'KeyJ']) assert.equal(system.signalKey(key, true), false);
  run(1, { forward: true }); assert.ok(system.speed > 3); assert.equal('operation' in system.getNetworkState(), false);
  assert.equal(audio.hasHorn({ sound: 'plane' }), false); assert.equal(audio.hasHorn({ sound: 'car' }), true); assert.equal(audio.hasHorn({ sound: 'car', horn: 'none' }), false);
});
