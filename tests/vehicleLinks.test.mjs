import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let server, contract, links, model, freshVehicle, VehicleSystem, TestDrive, virtualRevs, solidMaterial;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
  links = await server.ssrLoadModule('/src/client/vehicles/vehicleLinks.ts');
  model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
  ({ freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
  ({ VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts'));
  ({ TestDrive } = await server.ssrLoadModule('/src/client/vehicles/TestDrive.ts'));
  ({ virtualRevs } = await server.ssrLoadModule('/src/client/vehicles/VehicleAudio.ts'));
  ({ solidMaterial } = await server.ssrLoadModule('/src/client/vehicles/vehicleParts.ts'));
});
after(() => server.close());

const link = (id, source, extra = {}) => ({ id, source, motion: 'turn', axis: 'z', pivot: [0, 0, 0], from: 0, to: 90, ...extra });
const state = (values, ranges = {}) => ({ values, ranges });
const pivot = (visual, id) => { let found; visual.traverse(node => { if (node.userData.rig?.[0] === 'link' && node.userData.rig[1] === id) found = node; }); return found; };
const visual = definition => { const [x, y, z] = definition.size; return model.createVehicleModel({ x, y, z }, definition); };
const withParts = (list, parts) => {
  const base = structuredClone(freshVehicle('buggy').definition);
  base.links = list; base.look.parts.push(...parts); return contract.normalizeVehicle(base);
};
const part = (id, follows) => ({ id, follows, shape: 'box', position: [0.4, 0, 0], rotation: [0, 0, 0], size: [0.2, 0.1, 0.1], color: '#808080', finish: 'paint' });

test('normalization bounds, preserves links and part references without changing old vehicles', () => {
  assert.equal('links' in contract.normalizeVehicle({}), false);
  const raw = { links: Array.from({ length: 26 }, () => link('x', 'speed', { pivot: [100, 0, 0], from: -99999, to: 99999, min: -2, max: 3 })), look: { kind: 'parts', parts: [part('indicator', 'x')] } };
  const before = structuredClone(raw), result = contract.normalizeVehicle(raw);
  assert.deepEqual(raw, before); assert.equal(result.links.length, 24); assert.equal(new Set(result.links.map(l => l.id)).size, 24);
  assert.equal(result.look.parts[0].follows, 'x'); assert.deepEqual(result.links[0].pivot, [20, 0, 0]);
  assert.equal(result.links[0].from, -3600); assert.equal(result.links[0].to, 3600); assert.equal(result.links[0].min, -2); assert.equal(result.links[0].max, 3);
  assert.deepEqual(contract.normalizeVehicle(result), result);
  assert.ok(contract.vehicleErrors([{ type: 'motorbike', logicProperties: { vehicle: { v: 1, controller: 'motorbike', ...raw } } }]).some(x => x.includes('links')));
});

test('sources expose real capabilities and label estimated revs', () => {
  const land = freshVehicle('buggy').definition, air = freshVehicle('helicoptero').definition;
  const available = (definition, logic) => links.linkSources(definition, logic);
  const plain = available(land, {}), ids = plain.map(s => s.id);
  assert.ok(!ids.includes('turbo') && !ids.includes('altitude') && !ids.includes('power') && !ids.includes('durability'));
  assert.equal(plain.find(s => s.id === 'revs').estimated, true);
  assert.ok(available(air, { turbo: {}, durabilityEnabled: true }).some(s => s.id === 'altitude'));
  assert.ok(available(air, { turbo: {}, durabilityEnabled: true }).some(s => s.id === 'turbo'));
  assert.ok(available(air, { turbo: {}, durabilityEnabled: true }).some(s => s.id === 'power'));
  assert.ok(!available(air, {}).some(s => s.id === 'handbrake'));
  assert.equal(links.valor('speed', state({ speed: 7 })), 7); assert.equal(links.valor('turbo', state({ turbo: NaN })), undefined);
});

test('natural ranges and explicit min/max map to their endpoints', () => {
  const definition = withParts([link('steer', 'steering', { from: -30, to: 30 }), link('custom', 'speed', { min: 10, max: 20, from: 0, to: 100 })], [part('steering-dial', 'steer'), part('speed-dial', 'custom')]);
  const car = visual(definition);
  car.setLinks(state({ steering: 0, speed: 15 })); assert.equal(pivot(car, 'steer').rotation.z, 0); assert.equal(pivot(car, 'custom').rotation.z, THREE.MathUtils.degToRad(50));
  car.setLinks(state({ steering: -1, speed: 30 })); assert.equal(pivot(car, 'steer').rotation.z, THREE.MathUtils.degToRad(-30)); assert.equal(pivot(car, 'custom').rotation.z, THREE.MathUtils.degToRad(100));
});

test('parts move independently, interpolate, and ignore changes below 0.1 percent', () => {
  const definition = withParts([link('needle', 'speed', { from: -30, to: 90 }), link('pedal', 'brake', { motion: 'slide', axis: 'y', from: 0, to: 0.3 })], [part('needle-part', 'needle'), part('pedal-part', 'pedal')]);
  const a = visual(definition), b = visual(definition), needle = pivot(a, 'needle'), other = pivot(b, 'needle'), pedal = pivot(a, 'pedal');
  assert.equal(needle.rotation.z, THREE.MathUtils.degToRad(-30)); assert.ok(needle.children.some(node => node.isMesh));
  let writes = 0; const changed = needle.rotation._onChangeCallback; needle.rotation._onChange(() => { writes++; changed.call(needle.rotation); });
  a.setLinks(state({ speed: 5, brake: 0.5 }, { speed: [0, 10], brake: [0, 1] }));
  assert.ok(Math.abs(needle.rotation.z - THREE.MathUtils.degToRad(30)) < 1e-10); assert.equal(pedal.position.y, 0.15);
  assert.equal(other.rotation.z, THREE.MathUtils.degToRad(-30));
  writes = 0; a.setLinks(state({ speed: 5.005, brake: 0.5 }, { speed: [0, 10], brake: [0, 1] })); assert.equal(writes, 0);
  a.setLinks(state({ speed: 5.02, brake: 1 }, { speed: [0, 10], brake: [0, 1] })); assert.equal(writes, 1); assert.ok(needle.rotation.z > THREE.MathUtils.degToRad(30)); assert.equal(pedal.position.y, 0.3);
  a.setLinks(state({})); assert.equal(needle.rotation.z, THREE.MathUtils.degToRad(-30));
});

test('glow uses instance-owned materials and unavailable sources stay at from', () => {
  const definition = withParts([link('lamp', 'turbo', { motion: 'glow', from: 0.2, to: 2 })], [part('panel', 'lamp')]);
  const a = visual(definition), b = visual(definition), mesh = root => { let found; pivot(root, 'lamp').traverse(node => { if (node.isMesh) found = node; }); return found; };
  const x = mesh(a), y = mesh(b); assert.notEqual(x.material, y.material); assert.equal(x.material.emissiveIntensity, 0.2);
  assert.equal(x.material.onBeforeCompile, solidMaterial.onBeforeCompile);
  a.setLinks(state({ turbo: 1 })); assert.equal(x.material.emissiveIntensity, 2); assert.equal(y.material.emissiveIntensity, 0.2);
  a.setDefinition({ ...definition, wheels: [...definition.wheels] }); assert.equal(x.material.emissiveIntensity, 2); assert.notEqual(x.material, y.material);
  a.setLinks(state({})); assert.equal(x.material.emissiveIntensity, 0.2);
});

test('glow and lamp signal keep independent material levels across switching', () => {
  const lamp = { ...part('indicator', 'lamp'), finish: 'light', signal: 'head' };
  const definition = withParts([link('lamp', 'engine', { motion: 'glow', from: 0.2, to: 0.8 })], [lamp]);
  const a = visual(definition), b = visual(definition), find = root => { let found; pivot(root, 'lamp').traverse(node => { if (node.isMesh) found = node; }); return found; };
  const x = find(a), y = find(b); a.setLinks(state({ engine: 1 }));
  a.setLamps({ on: true, braking: false, turbo: false }); assert.notEqual(x.material, y.material); assert.ok(Math.abs(x.material.color.r - 0.8) < 1e-8);
  a.setDefinition({ ...definition, wheels: [...definition.wheels] }); assert.ok(Math.abs(x.material.color.r - 0.8) < 1e-8); assert.notEqual(x.material, y.material);
  a.setLamps({ on: false, braking: false, turbo: false }); a.setLamps({ on: true, braking: false, turbo: false }); assert.ok(Math.abs(x.material.color.r - 0.8) < 1e-8);
});

test('GLB links resolve parent before child and preserve steering ancestry', async () => {
  const source = new THREE.Group(), wheel = new THREE.Group(), needle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  wheel.name = 'wheel'; needle.name = 'needle'; needle.position.set(0.5, 0, 0); wheel.add(needle);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); counter.position.x = -0.5; wheel.add(counter); source.add(wheel);
  const look = { kind: 'glb', path: '/assets/links-test.glb', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} };
  model.rememberModel(look, source);
  const definition = contract.normalizeVehicle({ controller: 'wheeled', wheels: [], look, links: [link('child', 'speed', { node: '0/0:needle', pivot: [0.5, 0, 0] }), link('parent', 'steering', { node: '0:wheel' })] });
  const car = visual(definition); await new Promise((resolve, reject) => { car.onLoad = error => error ? reject(new Error(error)) : resolve(); });
  const twin = visual(definition); await new Promise((resolve, reject) => { twin.onLoad = error => error ? reject(new Error(error)) : resolve(); });
  const parent = pivot(car, 'parent'), child = pivot(car, 'child'); assert.ok(parent && child); assert.equal(car.userData.vehicleLinkErrors, undefined);
  car.updateMatrixWorld(true); assert.ok(child.children[0].getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0.5, 0, 0)) < 1e-9);
  let node = child.parent; while (node && node !== parent) node = node.parent; assert.equal(node, parent);
  car.updateMatrixWorld(true); const before = child.getWorldPosition(new THREE.Vector3());
  car.setLinks(state({ steering: 1, speed: 0 }, { steering: [0, 1], speed: [0, 1] })); car.updateMatrixWorld(true);
  assert.equal(pivot(twin, 'parent').rotation.z, 0, 'same file does not share animated state');
  assert.ok(child.getWorldPosition(new THREE.Vector3()).distanceTo(before) > 0.1);
  car.setLinks(state({ steering: 1, speed: 1 }, { steering: [0, 1], speed: [0, 1] })); assert.equal(child.rotation.z, Math.PI / 2);
  car.setDefinition({ ...definition, wheels: [...definition.wheels] });
  const rebuiltParent = pivot(car, 'parent'), rebuiltChild = pivot(car, 'child'); assert.ok(rebuiltParent && rebuiltChild); assert.equal(rebuiltChild.rotation.z, Math.PI / 2);
  node = rebuiltChild.parent; while (node && node !== rebuiltParent) node = node.parent; assert.equal(node, rebuiltParent, 'wheel rebuild keeps the nested binding');
  const steeringLook = { ...look, steering: '0:wheel' }, nested = contract.normalizeVehicle({ controller: 'wheeled', wheels: [], look: steeringLook, links: [link('needle', 'speed', { node: '0/0:needle', pivot: [0.5, 0, 0] })] });
  const car2 = visual(nested); await new Promise((resolve, reject) => { car2.onLoad = error => error ? reject(new Error(error)) : resolve(); });
  const inside = pivot(car2, 'needle'); node = inside.parent; while (node && node.userData.rig?.[0] !== 'steering') node = node.parent; assert.ok(node, 'needle belongs to the borrowed steering wheel');
  car2.updateMatrixWorld(true); const start = inside.getWorldPosition(new THREE.Vector3()); car2.poseWheels(null, 0.5); car2.updateMatrixWorld(true); assert.ok(inside.getWorldPosition(new THREE.Vector3()).distanceTo(start) > 0.01);
});

test('a GLB link to a missing node is rejected with its reason', async () => {
  const look = { kind: 'glb', path: '/assets/missing-link-test.glb', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} };
  model.rememberModel(look, new THREE.Group());
  const car = visual(contract.normalizeVehicle({ controller: 'wheeled', wheels: [], look, links: [link('missing', 'speed', { node: '0:nope' })] }));
  await new Promise((resolve, reject) => { car.onLoad = error => error ? reject(new Error(error)) : resolve(); });
  assert.equal(pivot(car, 'missing'), undefined); assert.match(car.userData.vehicleLinkErrors[0], /missing.*ausente/);
});

test('a rotated GLB parent keeps link axes in vehicle space at rest', async () => {
  const source = new THREE.Group(), parent = new THREE.Group(), needle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1));
  parent.name = 'rotated'; parent.rotation.y = Math.PI / 2; needle.name = 'needle'; needle.position.x = 0.5; parent.add(needle); source.add(parent);
  const look = { kind: 'glb', path: '/assets/rotated-link-test.glb', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }; model.rememberModel(look, source);
  const definition = contract.normalizeVehicle({ controller: 'wheeled', wheels: [], look, links: [link('needle', 'speed', { node: '0/0:needle', pivot: [0, 0, -0.5] })] });
  const car = visual(definition); await new Promise((resolve, reject) => { car.onLoad = error => error ? reject(new Error(error)) : resolve(); });
  const p = pivot(car, 'needle'); car.updateMatrixWorld(true);
  assert.ok(p.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion()) < 1e-7);
  car.setLinks(state({ speed: 1 }, { speed: [0, 1] })); car.updateMatrixWorld(true);
  assert.ok(p.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)) < 1e-7);
});

test('game physics supplies real values only inside 40 metres and while occupied', async () => {
  const env = await vehicleTrack();
  try {
    const track = env.track(), base = structuredClone(env.freshVehicle('buggy').definition); base.links = [link('speed', 'speed')];
    const car = track.add({ definition: base }); let last, calls = 0; car.setLinks = state => { last = state; calls++; };
    const camera = new THREE.PerspectiveCamera(); track.game.sceneManager.camera = camera;
    track.run(0.1); assert.equal(calls, 0, 'parked'); assert.equal(track.ride(car), true);
    track.run(1, { forward: true, left: true }); assert.ok(calls > 0); assert.ok(last.values.speed > 0); assert.ok(last.values.steering > 0); assert.equal(last.values.throttle, 1);
    assert.equal(last.values.revs, virtualRevs(track.system.speed, car.userData.logicProperties.maxSpeed, 1));
    assert.equal(last.values.altitude, undefined); assert.equal(last.values.turbo, undefined); assert.equal(last.values.durability, undefined);
    assert.equal(track.system.getNetworkState().linkControls.throttle, 1);
    camera.position.set(1000, 0, 0); const count = calls; track.run(0.1, { forward: true }); assert.equal(calls, count);
    track.world.free();
  } finally { await env.server.close(); }
});

test('preview uses VehicleSystem updates for linked instruments', () => {
  const definition = withParts([link('dial', 'speed'), link('unavailable', 'turbo', { from: 20 })], [part('pointer', 'dial'), part('unused', 'unavailable')]), car = visual(definition), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  car.userData = { ...car.userData, vehicleDriver: 'local', logicProperties: { vehicle: definition, maxSpeed: 10, consumableUse: 20 }, vehicleLinkControls: { throttle: 0.5, brake: 0, handbrake: 0, engine: 1, turbo: 1 } }; scene.add(car);
  const system = Object.assign(Object.create(VehicleSystem.prototype), { mounted: car, seat: 'driver', speed: 5, steering: 0, body: { update() {}, isDoorOpen: () => false }, boost: { of: () => null }, wheeled: { craft: () => null }, feedback: { update() {}, afterCamera() {}, camera: null }, updateStep: () => false });
  system.game = { cameraController: { camera, update() {} }, sceneManager: { camera, scene }, character: { getPosition: () => new THREE.Vector3(), getRotation: () => 0 }, inputManager: { enabled: true } };
  Object.defineProperty(system, 'bikes', { value: [car] });
  const preview = Object.assign(Object.create(TestDrive.prototype), { game: { ...system.game, vehicleSystem: system, animationFrameId: 0 }, world: { step() {} }, events: {}, track: { update() {} }, step: 0 });
  preview.update(0.016); assert.equal(pivot(car, 'dial').rotation.z, Math.PI / 4); assert.equal(pivot(car, 'unavailable').rotation.z, THREE.MathUtils.degToRad(20));
});

test('aircraft sources come from its controller and real vehicle properties', () => {
  const definition = structuredClone(freshVehicle('helicoptero').definition); definition.links = [link('dial', 'speed')];
  definition.look.parts.push({ ...part('head', undefined), signal: 'head' });
  const car = visual(contract.normalizeVehicle(definition)), camera = new THREE.PerspectiveCamera(); car.position.y = 100; camera.position.y = 100;
  car.userData = { ...car.userData, vehicleDriver: 'local', logicProperties: { vehicle: definition, maxSpeed: 30, maxConsumableUse: 120, consumableUse: 80, durabilityEnabled: true, maxDurability: 200, durability: 75, turbo: {} },
    vehicleLinkControls: { throttle: 0.7, brake: 0.4, handbrake: 1, turbo: 0.3, engine: 1, lights: 1, revs: 0.72 } };
  let snapshot; const original = car.setLinks; car.setLinks = value => { snapshot = value; original(value); };
  const system = Object.assign(Object.create(VehicleSystem.prototype), { mounted: car, seat: 'driver', speed: 12, steering: -0.5, wheeled: { craft: () => ({ power: 0.6 }) }, game: { sceneManager: { camera } } });
  Object.defineProperty(system, 'bikes', { value: [car] }); system.updateLinks();
  const { heading, ...values } = snapshot.values; assert.ok(Math.abs(heading) < 1e-10);
  assert.deepEqual(values, { steering: -0.5, throttle: 0.7, brake: 0.4, speed: 12, revs: 0.72, fuel: 80, turbo: 0.3, durability: 75, altitude: 100, power: 0.6, lights: 1, engine: 1 });
  assert.deepEqual(snapshot.ranges.fuel, [0, 120]); assert.deepEqual(snapshot.ranges.durability, [0, 200]);
});

test('remote instruments use validated driver controls and old packets do not invent controls', () => {
  const definition = withParts([link('dial', 'throttle')], [part('pointer', 'dial')]), car = visual(definition), camera = new THREE.PerspectiveCamera();
  car.userData = { ...car.userData, uuid: 'car', originalScale: new THREE.Vector3(...definition.size), logicProperties: { vehicle: definition, maxSpeed: 20, maxConsumableUse: 60, consumableUse: 60 } };
  const remote = { state: { motorbike: null } }, receiver = Object.assign(Object.create(VehicleSystem.prototype), {
    game: { networkManager: { remotePlayers: new Map([['other', remote]]) }, sceneManager: { camera }, character: { getPosition: () => new THREE.Vector3() } }, mounted: null, seat: null,
    body: { receive() {} }, durability: { receive() {} }, boost: { receive() {} }, coasting: new Map(), recoverySensors: new WeakMap(), remoteMotionSamples: new WeakMap(),
    networkGravityFrame: () => new THREE.Quaternion(), applyRemoteTransform() {}, poseRemoteWheels() {}, endBikeTracks() {}, wheeled: { craft: () => null }
  });
  Object.defineProperty(receiver, 'bikes', { value: [car] });
  const packet = { uuid: 'car', seat: 'driver', position: { x: 0, y: 0, z: 0 }, yaw: 0, fuel: 30, speed: 10, steering: 0.4, lean: 0, riderLean: 0, seatHeight: 1, seatOffsetZ: 0,
    linkControls: { throttle: 0.6, brake: 0, handbrake: 0, engine: 1 } };
  for (const bad of [{ throttle: 2 }, { brake: -1 }, { handbrake: 'yes' }, [], null]) assert.equal(receiver.validNetworkState({ ...packet, linkControls: bad }), false);
  assert.equal(receiver.validNetworkState(packet), true); receiver.receiveSeat('other', packet); receiver.syncRemote(0.016); receiver.updateLinks();
  assert.ok(Math.abs(pivot(car, 'dial').rotation.z - THREE.MathUtils.degToRad(72)) < 1e-10);
  const old = { ...packet }; delete old.linkControls; assert.equal(receiver.validNetworkState(old), true);
  receiver.receiveSeat('other', old); receiver.syncRemote(0.016); receiver.updateLinks(); assert.equal(pivot(car, 'dial').rotation.z, 0);
  car.userData.vehicleDriver = undefined; car.userData.vehiclePassenger = 'passenger'; car.userData.vehicleLinkRemote = packet;
  receiver.updateLinks(); assert.equal(pivot(car, 'dial').rotation.z, 0, 'a lone passenger cannot reuse a departed driver’s controls');
});
