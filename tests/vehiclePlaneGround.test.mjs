import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

let server, WheeledPhysics, contract, vehicleCollider, vehicleGravity, freshVehicle, VehicleDraft;
const DEG = 180 / Math.PI;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  await RAPIER.init();
  ({ WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts'));
  ({ vehicleCollider } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
  ({ vehicleGravity } = await server.ssrLoadModule('/src/client/vehicles/VehicleGravity.ts'));
  ({ freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
  ({ VehicleDraft } = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts'));
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
});
after(() => server.close());

/** A plane as saved before it had extra boxes. */
const saved = ({ contacts, ...definition }) => definition;
/** The template on a flat floor. `old` drops the boxes. */
function plane({ old = false, at = [0, 1.12, 0], bank = 0, velocity, power, boxes = [], scene } = {}) {
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, -0.5, 0));
  for (const [c, h] of boxes) world.createCollider(RAPIER.ColliderDesc.cuboid(...h).setTranslation(...c));
  scene?.(world);
  const physics = new WheeledPhysics(world), doc = freshVehicle('avioneta'), d = old ? saved(doc.definition) : doc.definition, object = new THREE.Object3D();
  object.userData = { logicProperties: {} };
  vehicleGravity(object); // Down is down, however it starts.
  object.position.fromArray(at); object.rotation.z = -bank / DEG;
  const originalScale = { x: d.size[0], y: d.size[1], z: d.size[2] };
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...at).setRotation(object.quaternion));
  object.userData = { rigidBody: body, originalScale, logicProperties: { ...doc.logic, vehicle: d } };
  world.createCollider(vehicleCollider(originalScale, object.userData.logicProperties), body); world.step();
  if (velocity) physics.launch(object, new THREE.Vector3(...velocity), power);
  let speed = 0, vertical = 0, t = 0;
  const axis = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(object.quaternion);
  const seen = { bank: 0, wing: 99, prop: 99, nose: 0, crashes: 0, lastCrash: 0 }, rows = [];
  const run = (seconds, controls = {}) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const out = physics.step(object, speed, vertical, 1 / 60, undefined, { engine: true, ...(typeof controls === 'function' ? controls(t) : controls) });
      speed = out.speed; vertical = out.verticalSpeed; t += 1 / 60; world.step();
      seen.bank = Math.max(seen.bank, Math.abs(Math.asin(axis(1, 0, 0).y)) * DEG);
      seen.nose = Math.min(seen.nose, Math.asin(axis(0, 0, -1).y) * DEG);
      for (const x of [-4.05, 4.05]) seen.wing = Math.min(seen.wing, axis(x, 0.81, -0.3).y + object.position.y);
      seen.prop = Math.min(seen.prop, axis(0, -0.9, -2.8).y + object.position.y);
      if (out.crashed) { seen.crashes++; seen.lastCrash = t; }
      rows.push([...object.position.toArray(), ...object.quaternion.toArray(), speed, vertical]);
    }
  };
  return { object, physics, run, seen, rows, up: () => axis(0, 1, 0).y };
}

test('the boxes are optional data: a saved plane keeps none', () => {
  const d = freshVehicle('avioneta').definition;
  assert.equal(d.contacts.length, 3);
  assert.deepEqual(contract.normalizeVehicle(JSON.parse(JSON.stringify(d))).contacts, d.contacts);
  assert.equal('contacts' in contract.normalizeVehicle(saved(d)), false);
  assert.equal('contacts' in contract.normalizeVehicle({ ...d, contacts: [] }), false);
  const junk = contract.normalizeVehicle({ ...d, contacts: [...Array(20).fill({ center: [999, 'a', 0], size: [-1, 1, 999] }), null, 7] });
  assert.equal(junk.contacts.length, contract.VEHICLE_LIMITS.contacts);
  assert.deepEqual(junk.contacts[0], { center: [20, 0, 0], size: [0.05, 1, 20] });
  // Mass, wheels, air and camera are what they were.
  assert.deepEqual(saved(d), contract.normalizeVehicle(saved(d)));
  const draft = new VehicleDraft({ prefabId: 'p', definition: structuredClone(d), logic: {} }, () => {});
  draft.resize(12);
  assert.deepEqual(draft.definition.contacts[1], { center: [4.65, 1.8, -0.6], size: [6.9, 0.34, 3] });
});

test('in the air and rolling straight or slowly, every number is the same as without them', () => {
  const air = t => ({ lift: t < 5 ? 1 : t > 22 ? -1 : 0, throttle: t > 6 && t < 8 ? -1 : t > 14 && t < 15 ? 1 : 0, steering: t > 9 && t < 12 ? 1 : t > 16 && t < 19 ? -1 : 0 });
  const taxi = t => ({ lift: t < 0.3 ? 1 : 0, steering: t > 3 && t < 6 ? 1 : 0, brake: t > 9 ? 1 : 0 });
  for (const [options, seconds, controls] of [[{ at: [0, 600, 0], velocity: [0, 0, -30], power: 0.6 }, 30, air], [{}, 12, taxi], [{}, 9, t => ({ lift: 1, throttle: t > 2.2 ? -1 : 0 })]]) {
    const before = plane({ ...options, old: true }), now = plane(options);
    before.run(seconds, controls); now.run(seconds, controls);
    assert.deepEqual(now.rows, before.rows);
  }
});

test('full rudder at speed on the ground: a wing tip holds it instead of rolling through the floor', () => {
  for (const lift of [0.4, 0.55, 0.7]) {
    const drive = p => { p.run(lift, { lift: 1 }); p.run(4); p.run(6, { steering: 1 }); return p.seen; };
    const before = drive(plane({ old: true })), now = drive(plane());
    assert.ok(before.bank > 45 && before.wing < -1, `without: ${before.bank} ${before.wing}`);
    assert.ok(now.bank < 35 && now.wing > -0.15, `with: ${now.bank} ${now.wing}`);
  }
});

test('the wings do not go through a narrow gap or a post', () => {
  const gap = [[[-2.5, 2, -16], [0.5, 2, 4]], [[2.5, 2, -16], [0.5, 2, 4]]], post = [[[3, 2, -16], [0.2, 2, 0.2]]];
  for (const boxes of [gap, post]) {
    const before = plane({ old: true, boxes }), now = plane({ boxes });
    for (const p of [before, now]) { p.run(0.4, { lift: 1 }); p.run(12); }
    assert.ok(before.object.position.z < -60, 'went through');
    assert.ok(now.object.position.z > -20, `stopped at ${now.object.position.z}`);
  }
});

test('a character under a wing does not move the plane', () => {
  const p = plane({ scene: world => { const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(3, 1.6, -0.3)); world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3), body); } });
  p.run(3, t => ({ engine: true, lift: t < 0.05 ? 1 : 0 }));
  assert.ok(Math.abs(p.object.position.x) < 0.01 && p.seen.bank < 1 && p.seen.crashes === 0, `${p.object.position.x} ${p.seen.bank}`);
});

test('dropped on its side or its back it still ends up standing, without rocking', () => {
  for (const bank of [45, 89, 95, 135, 180]) {
    const p = plane({ at: [0, 4, 0], bank });
    p.run(25, { engine: false });
    assert.ok(p.up() > 0.999 && Math.abs(p.object.position.y - 1.1) < 0.02, `${bank}: ${p.up()} ${p.object.position.y}`);
    assert.ok(p.seen.lastCrash < 2, `${bank}: still hitting at ${p.seen.lastCrash}`);
  }
});

test('how it rests, brakes and lands', () => {
  const still = plane(); still.run(4, { engine: false });
  assert.ok(Math.abs(still.object.position.y - 1.1) < 0.005 && still.physics.wheels(still.object).every(w => w.contact && w.load > 3000));
  const stop = plane(); stop.run(1.2, { lift: 1 }); stop.run(4); stop.run(6, { lift: -1, brake: 1 });
  assert.ok(stop.seen.nose > -6 && stop.seen.prop > -0.1, `nose ${stop.seen.nose}, prop ${stop.seen.prop}`);
  for (const sink of [2, 6, 12]) {
    const options = { at: [0, 2.2, 0], velocity: [0, -sink, -18], power: 0 }, p = plane(options), before = plane({ ...options, old: true });
    for (const each of [p, before]) each.run(5, { engine: false });
    // A hard one dips the propeller a few centimetres: only drawing, and as it always did.
    assert.ok(p.up() > 0.999 && p.seen.crashes === 0 && p.seen.wing > 1.5 && p.seen.prop > -0.15, `${sink}: ${p.seen.wing} ${p.seen.prop}`);
    assert.deepEqual(p.rows, before.rows);
  }
});
