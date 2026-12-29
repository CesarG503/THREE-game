import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let server, lampLevel, normalizeVehicle, vehicleErrors, VehicleBody, distributeVehicleLights, VehicleSystem, TestDrive, freshVehicle, createVehicleModel, setVehicleComfort;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ lampLevel } = await server.ssrLoadModule('/src/client/vehicles/vehicleParts.ts'));
  ({ normalizeVehicle, vehicleErrors } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
  ({ VehicleBody, distributeVehicleLights } = await server.ssrLoadModule('/src/client/vehicles/VehicleBody.ts'));
  ({ VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts'));
  ({ TestDrive } = await server.ssrLoadModule('/src/client/vehicles/TestDrive.ts'));
  ({ freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
  ({ createVehicleModel } = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'));
  ({ setVehicleComfort } = await server.ssrLoadModule('/src/client/vehicles/vehicleComfort.ts'));
});
after(() => server.close());

test('lamp signals retain their levels and use the shared flash clock', () => {
  const off = { on: false, braking: false, turbo: false };
  assert.equal(lampLevel('reverse', { ...off, braking: true }), 0);
  assert.equal(lampLevel('reverse', { ...off, reverse: true }), 2);
  for (const signal of ['left', 'right']) {
    assert.equal(lampLevel(signal, { ...off, turn: 2, time: 0 }), 2);
    assert.equal(lampLevel(signal, { ...off, turn: 2, time: 1 / 3 }), 0);
    assert.equal(lampLevel(signal, { ...off, turn: 2, time: 2 / 3 }), 2);
  }
  assert.equal(lampLevel('right', { ...off, turn: -1 }), 0);
  assert.equal(lampLevel('beacon', { ...off, engine: true, time: 1 / 3 }), 0);
  assert.equal(lampLevel('cabin', { ...off, doorOpen: true }), 2);
  assert.equal(lampLevel('nav', { ...off, on: true }), 2);
  assert.equal(lampLevel('tail', { ...off, on: true }), 1);
});

test('new signals survive normalization', () => {
  const signals = ['high', 'reverse', 'left', 'right', 'cabin', 'nav', 'beacon'];
  const definition = normalizeVehicle({ look: { kind: 'parts', parts: signals.map((signal, i) => ({ id: String(i), signal })) } });
  assert.deepEqual(definition.look.parts.map(part => part.signal), signals);
});

function vehicle(signals = ['head', 'high', 'reverse', 'left', 'right', 'cabin', 'nav', 'beacon']) {
  const { definition, logic } = structuredClone(freshVehicle('buggy'));
  const part = definition.look.parts[0];
  definition.look.parts.forEach(part => delete part.signal);
  definition.look.parts.push(...signals.map((signal, i) => ({ ...part, id: `signal-${i}`, follows: undefined, signal })));
  const [x, y, z] = definition.size, visual = createVehicleModel({ x, y, z }, definition);
  visual.userData = { ...visual.userData, uuid: 'one', originalScale: new THREE.Vector3(x, y, z), logicProperties: { ...logic, vehicle: definition, consumableUse: 50, maxConsumableUse: 60, riderLean: 0, seatHeight: 1, seatOffsetZ: 0 } };
  return visual;
}
function driver(car, body) {
  return Object.assign(Object.create(VehicleSystem.prototype), {
    mounted: car, seat: 'driver', body, signalKeys: new Set(), signalHeld: new Set(), lightEvent: null, speed: 0, verticalSpeed: 0, steering: 0, lean: 0, braking: false,
    game: {}, durability: { state: () => ({}) }, boost: { of: () => null, state: () => ({ active: false }) }, physicsOf: () => ({ velocity: () => null }), wheeled: { wheels: () => [] }
  });
}
const levels = visual => {
  const result = {};
  visual.bodyGroup.traverse(node => { if (node.isMesh && node.userData.signal) result[node.userData.signal] = node.material; });
  return result;
};

test('controls only consume supported keys, cancel after turning, and preview uses the same handler', () => {
  const car = vehicle(), body = new VehicleBody(new THREE.Scene(), () => []), system = driver(car, body);
  const key = (code, down = true, shift = false) => system.signalKey(code, down, shift);
  assert.equal(key('Comma'), true); assert.equal(body.turn, -1);
  assert.equal(key('Comma'), true); assert.equal(body.turn, -1, 'repeat does not toggle');
  body.steer(0, 10); assert.equal(body.turn, -1, 'straight before turning');
  body.steer(0.6, 10); body.steer(0.04, 10); assert.equal(body.turn, 0);
  key('Comma', false); key('Period'); assert.equal(body.turn, 1);
  key('Comma'); assert.equal(body.turn, 2, 'both held make hazards');
  body.steer(-0.6, 10); body.steer(0, 10); assert.equal(body.turn, 2, 'hazards do not self cancel');
  key('Comma', false); key('Period', false); key('Comma', true, true); assert.equal(body.turn, 0);
  key('Comma', false); assert.equal(key('KeyL', true, true), true); assert.equal(body.high, true); key('KeyL', false);
  const plain = vehicle(['brake']), no = driver(plain, new VehicleBody(new THREE.Scene(), () => []));
  assert.equal(no.signalKey('KeyL', true, false), false); assert.equal(no.signalKey('Comma', true, false), false); assert.equal(no.signalKey('KeyL', true, true), false);
  const preview = Object.assign(Object.create(TestDrive.prototype), { game: { vehicleSystem: system }, keys: {}, shifts: new Set() });
  preview.key('ShiftRight', true); preview.key('KeyL', true); assert.equal(body.high, false); preview.key('KeyL', false); preview.key('ShiftRight', false);
  preview.key('Period', true); assert.equal(body.turn, 1); preview.key('Period', false); preview.release();
  try {
    setVehicleComfort({ lightsKey: 'KeyK' });
    assert.equal(preview.key('KeyL', true), false); assert.equal(preview.key('KeyK', true), true); assert.equal(body.wanted, true);
    preview.key('KeyK', false); preview.key('ShiftLeft', true); preview.key('KeyK', true); assert.equal(body.high, true);
  } finally { preview.release(); setVehicleComfort({ lightsKey: 'KeyL' }); }
});

test('game keyboard respects InputManager, focus, modifiers and available lamps', () => {
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  const doc = new EventTarget(), win = new EventTarget(); doc.activeElement = null;
  globalThis.document = doc; globalThis.window = win;
  const body = new VehicleBody(new THREE.Scene(), () => []), system = driver(vehicle(), body);
  system.game = { inputManager: { enabled: true, isPaused: false, movementCheckCallback: () => false }, cameraController: {} };
  system.signalEvents = new AbortController();
  const send = (type, code, options = {}) => {
    const event = new Event(type, { cancelable: true }); Object.assign(event, { code, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...options });
    doc.dispatchEvent(event); return event.defaultPrevented;
  };
  try {
    system.bindSignalKeys();
    // GameInput still owns ordinary L.
    doc.addEventListener('keydown', event => { if (event.code === 'KeyL' && !event.repeat && system.toggleLights()) event.preventDefault(); });
    assert.equal(send('keydown', 'KeyL'), true); assert.equal(body.wanted, true);
    assert.equal(send('keydown', 'KeyL', { shiftKey: true }), true); assert.equal(body.high, true);
    send('keyup', 'KeyL');
    assert.equal(send('keydown', 'Comma'), true); assert.equal(body.turn, -1); send('keyup', 'Comma');
    system.game.inputManager.enabled = false; assert.equal(send('keydown', 'Period'), false); assert.equal(body.turn, -1);
    system.game.inputManager.enabled = true; doc.activeElement = { tagName: 'INPUT' }; assert.equal(send('keydown', 'Period'), false);
    doc.activeElement = null; assert.equal(send('keydown', 'Period', { ctrlKey: true }), false);
    system.game.inputManager.movementCheckCallback = null; system.game.inputManager.uiCheckCallback = () => true;
    assert.equal(send('keydown', 'Period'), false); system.game.inputManager.uiCheckCallback = () => false;
    system.mounted = vehicle(['head']); body.resetControls(); body.wanted = false;
    assert.equal(send('keydown', 'KeyL', { shiftKey: true }), false); assert.equal(body.wanted, false);
    assert.equal(send('keydown', 'Comma'), false);
  } finally {
    system.signalEvents.abort(); globalThis.document = previousDocument; globalThis.window = previousWindow;
  }
});

test('driver packets arrive at another body, reject invalid fields and remain compatible with old clients', () => {
  const sceneA = new THREE.Scene(), sceneB = new THREE.Scene(), a = vehicle(), b = vehicle(); sceneA.add(a); sceneB.add(b);
  const bodyA = new VehicleBody(sceneA, () => []), bodyB = new VehicleBody(sceneB, () => []), system = driver(a, bodyA);
  let received; const apply = b.setLamps; b.setLamps = lamps => { received = lamps; apply(lamps); };
  const remote = { state: { motorbike: null } }, receiver = Object.assign(Object.create(VehicleSystem.prototype), {
    game: { networkManager: { remotePlayers: new Map([['driver', remote]]) } }, mounted: null, seat: null, body: bodyB,
    durability: { receive() {} }, boost: { receive() {} }, coasting: new Map(), recoverySensors: new WeakMap(), remoteMotionSamples: new WeakMap(),
    networkGravityFrame: () => new THREE.Quaternion(), applyRemoteTransform() {}, poseRemoteWheels() {}, endBikeTracks() {}
  });
  Object.defineProperty(receiver, 'bikes', { value: [b] });
  system.signalKey('KeyL', true); system.signalKey('KeyL', false); system.signalKey('KeyL', true, true); system.signalKey('KeyL', false);
  system.signalKey('Comma', true, true); system.speed = 3;
  let packet = system.getNetworkState(); assert.equal(packet.reverse, false, 'backward input while still moving forward is not reverse');
  system.speed = -2; system.braking = true;
  const now = Date.now; try {
  Date.now = () => 1020; packet = system.getNetworkState();
  assert.equal(packet.reverse, true); assert.equal(packet.high, true); assert.equal(packet.turn, 2); assert.equal(packet.engine, true);
  assert.equal(receiver.validNetworkState(packet), true);
  for (const [field, value] of [['high', 1], ['reverse', 'true'], ['turn', 3], ['turn', 0.5], ['cabin', null], ['engine', {}], ['flashPhase', -1], ['flashPhase', 2 / 3]]) {
    const bad = { ...packet, [field]: value }; assert.equal(receiver.validNetworkState(bad), false, field);
    receiver.receiveSeat('driver', bad); assert.equal(remote.state.motorbike, null, `reject ${field}`);
  }
  const old = { ...packet }; for (const field of ['high', 'reverse', 'turn', 'cabin', 'engine', 'flashPhase']) delete old[field];
  assert.equal(receiver.validNetworkState(old), true);
  Date.now = () => 100000;
  receiver.receiveSeat('driver', packet); receiver.syncRemote(0.016);
    for (const time of [0, 340, 670]) {
      Date.now = () => 1020 + time; bodyA.update([a], 0.016, a, system.ownLamps());
      Date.now = () => 100000 + time; bodyB.update([b], 0.016, null, null);
      assert.deepEqual(levels(a), levels(b), `same lights at ${time}ms`);
    }
    receiver.receiveSeat('driver', { ...packet, cabin: true }); receiver.syncRemote(0.016); bodyB.update([b], 0.016, null, null);
    assert.equal(lampLevel('cabin', received), 2, 'cabin state also reaches a late viewer');
    receiver.receiveSeat('driver', old); receiver.syncRemote(0.016); bodyB.update([b], 0.016, null, null);
    assert.deepEqual([received.high, received.reverse, received.turn, received.engine], [false, false, 0, false]);
  } finally { Date.now = now; bodyA.dispose(); bodyB.dispose(); }
});

test('reverse lamp waits for actual reversing while braking from forward motion', async () => {
  const track = await vehicleTrack();
  try {
    const run = track.track(), car = run.add({}); assert.equal(run.ride(car), true);
    run.run(2, { forward: true }); assert.ok(run.system.speed > 1);
    let forwardWhileBraking = 0, reversing = 0;
    run.run(6, { backward: true }, system => {
      const reverse = system.getNetworkState().reverse;
      if (system.speed > 0.2) { forwardWhileBraking++; assert.equal(reverse, false); }
      if (system.speed < -0.2) { reversing++; assert.equal(reverse, true); }
    });
    assert.ok(forwardWhileBraking > 0); assert.ok(reversing > 0);
    run.world.free();
  } finally { await track.server.close(); }
});

const light = (id, x = 0, extra = {}) => ({ id, signal: 'head', position: [x, 0.3, -1], yaw: 0, pitch: -5, color: '#fff2d6', intensity: 40, range: 35, angle: 30, ...extra });
const lit = { on: true, braking: false, turbo: false, time: 0 };

test('directed light definitions are optional, bounded and independent of their input', () => {
  assert.equal('lights' in normalizeVehicle({}), false);
  assert.deepEqual(normalizeVehicle({ lights: [] }).lights, []);
  const raw = { lights: Array.from({ length: 8 }, (_, i) => light('same', 50, { yaw: -999, pitch: 999, intensity: i === 0 ? -10 : 999, range: i === 0 ? 0 : 999, angle: i === 0 ? 0 : 999, color: 'red', signal: 'unknown' })) };
  const original = structuredClone(raw), normalized = normalizeVehicle(raw);
  assert.deepEqual(raw, original); assert.equal(normalized.lights.length, 6); assert.equal(new Set(normalized.lights.map(l => l.id)).size, 6);
  assert.deepEqual(normalized.lights[0], { id: 'same', signal: 'head', position: [20, 0.3, -1], yaw: -180, pitch: 90, color: '#fff2d6', intensity: 0, range: 1, angle: 5 });
  assert.deepEqual([normalized.lights[1].intensity, normalized.lights[1].range, normalized.lights[1].angle], [200, 80, 80]);
  assert.ok(vehicleErrors([{ type: 'motorbike', logicProperties: { vehicle: { v: 1, controller: 'motorbike', ...raw } } }]).some(error => error.includes('lights')));
  assert.deepEqual(normalizeVehicle(normalized).lights, normalized.lights);
});

test('pure allocation prioritizes the driver, then distance, and joins only remote symmetric headlights', () => {
  const pair = [light('left', -0.7), light('right', 0.7)], snapshot = structuredClone(pair);
  const candidate = (vehicle, distance, options = {}) => ({ vehicle, distance, occupied: true, driven: false, lamps: lit, lights: pair, head: true, ...options });
  const candidates = [candidate('far', 30), candidate('parked', 0, { occupied: false }), candidate('near', 3), candidate('driver', 100, { driven: true })];
  const assigned = distributeVehicleLights(candidates, 3);
  assert.deepEqual(assigned.map(a => a.vehicle), ['driver', 'driver', 'near']);
  assert.deepEqual(assigned[2].light.position, [0, 0.3, -1]); assert.equal(assigned[2].light.intensity, 80); assert.deepEqual(pair, snapshot);
  assert.deepEqual(distributeVehicleLights([candidate('off', 1, { lamps: { ...lit, on: false } }), candidate('empty', 2, { lights: [] }), candidate('legacy', 3, { lights: undefined })], 3).map(a => a.vehicle), ['legacy']);
  assert.equal(distributeVehicleLights([candidate('different', 1, { lights: [light('a', -0.7), light('b', 0.7, { color: '#ff0000' })] })], 3).length, 2);
  assert.equal(distributeVehicleLights([candidate('zero', 0, { lights: [light('z', 0, { intensity: 0 })] })], 3).length, 0);
});

test('thirty parked vehicles light nothing; their three spots are there from the first picture and never grow', () => {
  const scene = new THREE.Scene(), body = new VehicleBody(scene, () => []), cars = Array.from({ length: 30 }, () => vehicle());
  cars.forEach((car, index) => { car.userData.logicProperties.vehicle.lights = [light(`lamp-${index}`)]; car.position.x = index * 4; scene.add(car); });
  const spots = () => scene.children.filter(node => node.isSpotLight), camera = new THREE.PerspectiveCamera();
  for (const car of cars) body.receive(car, lit);
  body.update(cars, 0.016, null, null, camera); assert.equal(spots().length, 3); assert.ok(spots().every(s => s.intensity === 0));
  cars[1].userData.vehicleDriver = 'one'; body.update(cars, 0.016, null, null, camera);
  const fixed = spots(); assert.equal(fixed.length, 3); assert.equal(fixed.filter(s => s.intensity > 0).length, 1); assert.ok(fixed.every(s => !s.castShadow));
  cars[2].userData.vehicleDriver = 'two'; body.update(cars, 0.016, null, null, camera); assert.deepEqual(spots(), fixed); assert.equal(fixed.filter(s => s.intensity > 0).length, 2);
  delete cars[1].userData.vehicleDriver; delete cars[2].userData.vehicleDriver; body.update(cars, 0.016, null, null, camera);
  assert.deepEqual(spots(), fixed); assert.ok(fixed.every(s => s.intensity === 0));
  body.dispose(); assert.equal(spots().length, 0);
});

test('without configured lights the historical beam has exactly its original geometry and parameters', () => {
  const scene = new THREE.Scene(), body = new VehicleBody(scene, () => []), car = vehicle(['head']); scene.add(car);
  car.position.set(3, 2, -4); car.rotation.y = Math.PI / 3;
  body.update([car], 0.016, car, lit);
  const beam = scene.children.find(node => node.isSpotLight), size = car.userData.originalScale;
  assert.ok(beam); assert.equal(scene.children.filter(node => node.isSpotLight).length, 1);
  assert.deepEqual([beam.intensity, beam.distance, beam.angle, beam.penumbra, beam.decay, beam.castShadow], [60, 46, 0.55, 0.6, 1.1, false]);
  assert.ok(beam.position.distanceTo(new THREE.Vector3(0, 0.05, -size.z / 2).applyQuaternion(car.quaternion).add(car.position)) < 1e-9);
  assert.ok(beam.target.position.distanceTo(new THREE.Vector3(0, -1.6, -size.z / 2 - 14).applyQuaternion(car.quaternion).add(car.position)) < 1e-9);
  const custom = vehicle(); custom.userData.logicProperties.vehicle.lights = [light('new')]; custom.userData.vehicleDriver = 'other'; scene.add(custom); body.receive(custom, lit);
  body.update([car, custom], 0.016, car, lit); assert.equal(scene.children.filter(node => node.isSpotLight).length, 3, 'it grows once for a vehicle with lights of its own');
  for (let i = 0; i < 5; i++) { body.update(i % 2 ? [car] : [car, custom], 0.016, i % 2 ? car : null, lit); assert.equal(scene.children.filter(node => node.isSpotLight).length, 3, 'and never again'); }
  body.dispose();
});

test('configured spots follow vehicle transforms, signals and camera ordering', () => {
  const scene = new THREE.Scene(), body = new VehicleBody(scene, () => []), car = vehicle();
  car.userData.logicProperties.vehicle.lights = [light('front', 0.5, { yaw: 30, pitch: -10, color: '#ff8844', intensity: 75, range: 25, angle: 20 }), light('reverse', 0, { signal: 'reverse', intensity: 25 })];
  car.position.set(5, 2, -3); car.rotation.y = Math.PI / 2; scene.add(car); body.update([car], 0.016, car, lit);
  const spots = scene.children.filter(node => node.isSpotLight); assert.equal(spots.length, 3); const beam = spots[0];
  assert.deepEqual([beam.intensity, beam.distance, beam.angle], [75, 25, THREE.MathUtils.degToRad(20)]);
  assert.equal(beam.color.getHexString(), 'ff8844'); assert.ok(beam.position.distanceTo(car.localToWorld(new THREE.Vector3(0.5, 0.3, -1)).add(new THREE.Vector3(0, 1.2, 0))) < 1e-8);
  assert.equal(spots[1].intensity, 0); body.update([car], 0.016, car, { ...lit, reverse: true }); assert.equal(spots[1].intensity, 25);
  body.dispose();
});

test('camera movement reassigns the same three spots to the nearest occupied vehicles', () => {
  const scene = new THREE.Scene(), body = new VehicleBody(scene, () => []), camera = new THREE.PerspectiveCamera();
  const cars = [10, 20, 30, 40].map((x, i) => {
    const car = vehicle(); car.userData.logicProperties.vehicle.lights = [light(`head-${i}`)]; car.userData.vehicleDriver = `driver-${i}`; car.position.x = x; scene.add(car); body.receive(car, lit); return car;
  });
  camera.position.x = 40; body.update(cars, 0.016, null, null, camera);
  const spots = scene.children.filter(node => node.isSpotLight); assert.deepEqual(spots.map(spot => spot.position.x), [40, 30, 20]);
  camera.position.x = 0; body.update(cars, 0.016, null, null, camera);
  assert.deepEqual(scene.children.filter(node => node.isSpotLight), spots); assert.deepEqual(spots.map(spot => spot.position.x), [10, 20, 30]);
  body.dispose();
});

test('Studio test drive reaches the same allocator and camera through VehicleSystem.update', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), car = vehicle();
  car.userData.logicProperties.vehicle.lights = [light('preview')]; scene.add(car);
  const body = new VehicleBody(scene, () => []), system = driver(car, body);
  system.game = { sceneManager: { scene, camera }, cameraController: { camera, update() {} }, character: { getPosition: () => new THREE.Vector3(), getRotation: () => 0 }, inputManager: { enabled: true }, hud: {} };
  system.updateStep = () => false; system.feedback = { update() {}, afterCamera() {}, camera: null }; Object.defineProperty(system, 'bikes', { value: [car] });
  const preview = Object.assign(Object.create(TestDrive.prototype), { game: { ...system.game, vehicleSystem: system, animationFrameId: 0 }, world: { step() {} }, track: { update() {} }, events: {}, step: 0 });
  body.wanted = true; preview.update(0.016);
  const spots = scene.children.filter(node => node.isSpotLight); assert.equal(spots.length, 3); assert.equal(spots[0].intensity, 40);
  body.dispose();
});
