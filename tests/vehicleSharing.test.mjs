import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let vite, ActorRoom, vehicleSignals, ActorSystem, restoreVehicleMotion;
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ ActorRoom } = await vite.ssrLoadModule('/server/game/ActorRoom.ts'));
  ({ vehicleSignals } = await vite.ssrLoadModule('/server/shared/actorNet.ts'));
  ({ ActorSystem } = await vite.ssrLoadModule('/src/client/actors/ActorSystem.ts'));
  ({ restoreVehicleMotion } = await vite.ssrLoadModule('/src/client/vehicles/vehicleEvents.ts'));
});

test('late player receives accepted time and restores absolute movement', () => {
  let now = 1000; const sent = [], room = new ActorRoom({ send: (id, op) => sent.push([id, op]), playing: () => true, position: () => null }, () => now);
  room.load([car]); room.join('a'); room.press('a', 'go'); now += 20000; room.join('b');
  const replay = sent.find(([id, op]) => id === 'b' && op.op === 'signal')[1];
  assert.deepEqual(replay, { op: 'signal', signal: 'go', elapsed: 20 });
  const scene = new THREE.Scene(), object = new THREE.Object3D(); scene.add(object);
  const sequence = { triggerType: 'signal', triggerSignal: 'go', speed: 1, waypoints: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }] };
  object.userData.logicProperties = { sequences: [sequence] }; object.userData.originalScale = { x: 1, y: 1, z: 1 };
  restoreVehicleMotion({ sceneManager: { scene } }, replay.signal, replay.elapsed);
  assert.equal(object.position.x, 10); assert.equal(sequence.currentState.wpIndex, 1);
});
after(async () => { await vite?.close(); });
const car = { uuid: 'car', type: 'motorbike', logicProperties: { vehicle: { events: { mount: 'go', turbo: 'x'.repeat(61), bad: 'other' } } } };

test('vehicle events are validated, shared once and rate limited', () => {
  assert.deepEqual(vehicleSignals(car), ['go']);
  const sent = [], room = new ActorRoom({ send: (id, op) => sent.push([id, op]), playing: () => true, position: () => null }, () => 1000);
  room.load([car]); room.join('a'); room.join('b'); sent.length = 0;
  room.press('a', 'other'); room.press('a', 'x'.repeat(61)); room.press('nobody', 'go');
  assert.equal(sent.length, 0);
  for (let i = 0; i < 6; i++) room.press('a', 'go');
  assert.deepEqual(sent, Array.from({ length: 4 }, () => ['b', { op: 'signal', signal: 'go' }]));
});

test('client shares only online events not already handled by room logic', () => {
  const sent = [], game = { networkManager: { sendActor: op => sent.push(op) }, roomDay: { listens: () => false } };
  const actors = new ActorSystem(game); actors.simulating = true; actors.vehicleSignals.add('go'); actors.net.role = 'host';
  actors.shareVehicleSignal('go'); actors.shareVehicleSignal('unknown');
  game.roomDay.listens = () => true; actors.shareVehicleSignal('go');
  assert.deepEqual(sent, [{ op: 'press', signal: 'go' }]);
});

test('a looping piece is taken up in the lap it is in', () => {
  const make = (extra = {}) => { const scene = new THREE.Scene(), object = new THREE.Object3D(); scene.add(object); object.userData.originalScale = { x: 1, y: 1, z: 1 };
    const sequence = { triggerType: 'signal', triggerSignal: 'go', speed: 1, loop: true, waypoints: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0, ...extra }] }; object.userData.logicProperties = { sequences: [sequence] }; return { scene, object, sequence }; };
  for (const [elapsed, x, index] of [[4, 4, 0], [13, 7, 1], [24, 4, 0], [2013, 7, 1]]) {
    const { scene, object, sequence } = make(); restoreVehicleMotion({ sceneManager: { scene } }, 'go', elapsed);
    assert.ok(Math.abs(object.position.x - x) < 1e-6, `${elapsed} s: ${object.position.x}`); assert.equal(sequence.currentState.wpIndex, index);
  }
  const waits = make({ type: 'wait_signal' }); restoreVehicleMotion({ sceneManager: { scene: waits.scene } }, 'go', 300); assert.equal(waits.object.position.x, 10);
});
test('the button of a vehicle signal still asks to be near for whoever has nothing to do with the vehicle', () => {
  const button = { uuid: 'lift', position: { x: 0, y: 0, z: 0 }, logicProperties: { sequences: [{ relative: true, triggerSignals: ['go'], waypoints: [] }] } };
  const sent = [], speaks = new Set(['rider']), room = new ActorRoom({ send: (id, op) => sent.push([id, op]), playing: () => true, position: () => ({ x: 500, y: 0, z: 0 }), mayTell: (id) => speaks.has(id) }, () => 1000);
  room.load([car, button]); for (const id of ['rider', 'far', 'other']) room.join(id); sent.length = 0;
  room.press('far', 'go'); assert.equal(sent.length, 0); room.press('rider', 'go'); assert.equal(sent.length, 2);
});
