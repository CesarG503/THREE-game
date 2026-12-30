import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { vehicleTrack } from './support/vehicleTrack.mjs';

// The buggy is the reference of how driving should feel: this is how it drove when it was chosen.
// GOLDEN=write records it again, and is only for the day somebody decides to change it.
const FILE = new URL('./fixtures/vehicles/golden-driving.json', import.meta.url), KMH = 3.6;
let server, WheeledPhysics, vehicleCollider, vehicleFloor, freshVehicle;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  await RAPIER.init();
  ({ WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts'));
  ({ vehicleCollider, vehicleFloor } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
  ({ freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
});
after(() => server.close());

const box = (world, half, at, pitch = 0) => world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(...at).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch)));
function drive(id, scene) {
  const { definition, logic } = structuredClone(freshVehicle(id)), world = new RAPIER.World({ x: 0, y: -20, z: 0 }), physics = new WheeledPhysics(world), car = new THREE.Object3D();
  box(world, [600, 0.5, 600], [0, -0.5, 0]); scene?.(world);
  car.position.set(0, -vehicleFloor(definition) + 0.02, 0);
  const [x, y, z] = definition.size, body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...car.position.toArray()));
  car.userData = { rigidBody: body, originalScale: { x, y, z }, logicProperties: { ...logic, gearbox: undefined, vehicle: definition } };
  world.createCollider(vehicleCollider(car.userData.originalScale, car.userData.logicProperties), body); world.step();
  let speed = 0, vertical = 0, time = 0;
  const samples = [], path = [];
  const run = (seconds, controls, until) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const m = physics.step(car, speed, vertical, 1 / 60, undefined, controls); speed = m.speed; vertical = m.verticalSpeed; time += 1 / 60; world.step();
      const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion), side = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion);
      const now = { t: time, speed, x: car.position.x, y: car.position.y, z: car.position.z, pitch: Math.asin(nose.y) * 57.29578, roll: Math.asin(side.y) * 57.29578, heading: Math.atan2(nose.x, -nose.z) * 57.29578, crashed: m.crashed };
      samples.push(now); if (samples.length % 15 === 0) path.push([now.x, now.y, now.z, now.heading, now.pitch, now.roll].map(n => +n.toFixed(4)));
      if (until?.(now)) break;
    }
    return samples.at(-1);
  };
  return { run, samples, path, car, physics };
}
const max = (list, key) => Math.max(...list.map(s => Math.abs(s[key])));
const MOVES = {
  recta(id) {
    const v = drive(id); v.run(1, {}); const from = v.samples.length; v.run(9, { throttle: 1 });
    const at = kmh => { const i = v.samples.slice(from).findIndex(s => s.speed * KMH >= kmh); return i < 0 ? null : +((i + 1) / 60).toFixed(3); };
    const top = v.samples.at(-1).speed, squat = max(v.samples.slice(from, from + 90), 'pitch'), z = v.samples.at(-1).z, b = v.samples.length;
    v.run(6, { throttle: -1, brake: 1 }, s => s.speed < 0.3); const braking = v.samples.slice(b);
    return { path: v.path, facts: { a30: at(30), a50: at(50), a70: at(70), maximaKmh: +(top * KMH).toFixed(2), cabeceoAcelerando: +squat.toFixed(2), frenadaM: +Math.abs(v.samples.at(-1).z - z).toFixed(2), frenadaS: +(braking.length / 60).toFixed(2), cabeceoFrenando: +max(braking, 'pitch').toFixed(2) } };
  },
  curva(id) {
    const v = drive(id); v.run(1, {}); v.run(3, { throttle: 1 }); const from = v.samples.length, h = v.samples.at(-1).heading;
    v.run(1.5, { throttle: 1, steering: 1 }); const turned = Math.abs(v.samples.at(-1).heading - h); v.run(1.5, { throttle: 1, steering: -1 }); v.run(1, { throttle: 1 });
    return { path: v.path, facts: { giroEn1500ms: +turned.toFixed(2), balanceo: +max(v.samples.slice(from), 'roll').toFixed(2) } };
  },
  derrape(id) {
    const v = drive(id); v.run(1, {}); v.run(3, { throttle: 1 }); v.run(1.2, { throttle: 1, steering: 1, handbrake: true }); v.run(2, { throttle: 1 });
    return { path: v.path, facts: { salidaKmh: +(v.samples.at(-1).speed * KMH).toFixed(2), rumbo: +v.samples.at(-1).heading.toFixed(2) } };
  },
  baches(id) {
    const v = drive(id, w => { for (let i = 0; i < 14; i++) box(w, [6, 0.09, 0.35], [0, 0.0, -18 - i * 2.6]); }); v.run(1, {}); v.run(5, { throttle: 1 }); const s = v.samples.filter(p => p.z < -16 && p.z > -56);
    return { path: v.path, facts: { cabeceo: +max(s, 'pitch').toFixed(2), alturaM: +(Math.max(...s.map(p => p.y)) - Math.min(...s.map(p => p.y))).toFixed(3) } };
  },
  salto(id) {
    const v = drive(id, w => box(w, [4, 0.2, 4], [0, 0.72, -34], 0.26)); v.run(1, {}); v.run(5.5, { throttle: 1 });
    return { path: v.path, facts: { alturaM: +(Math.max(...v.samples.map(p => p.y)) - v.samples[30].y).toFixed(3), choco: v.samples.some(p => p.crashed) } };
  },
};
for (const id of ['buggy', 'auto']) test(`${id}: drives as it was recorded`, t => {
  const saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}, now = Object.fromEntries(Object.entries(MOVES).map(([name, move]) => [name, move(id)]));
  for (const [name, { facts }] of Object.entries(now)) t.diagnostic(`${name} ${JSON.stringify(facts)}`);
  if (process.env.GOLDEN === 'write') { const { definition, logic } = freshVehicle(id); saved[id] = { handling: definition.handling, wheels: definition.wheels, chassis: definition.chassis, cameras: definition.cameras, feel: definition.feel, logic, moves: now }; writeFileSync(FILE, JSON.stringify(saved)); return; }
  for (const [name, { path, facts }] of Object.entries(now)) {
    assert.deepEqual(facts, saved[id].moves[name].facts, name);
    path.forEach((p, i) => p.forEach((n, k) => assert.ok(Math.abs(n - saved[id].moves[name].path[i][k]) < 0.002, `${name} ${i}.${k}: ${n} / ${saved[id].moves[name].path[i][k]}`)));
  }
});
test('buggy: its configuration is the one that was chosen', () => {
  const saved = JSON.parse(readFileSync(FILE, 'utf8')).buggy, { definition, logic } = freshVehicle('buggy');
  for (const key of ['handling', 'wheels', 'chassis', 'cameras', 'feel']) assert.deepEqual(definition[key], saved[key], key);
  // Gears came later, on top of the driving that was chosen: without them it is still the same, as the moves above check.
  const { gearbox, ...chosen } = logic; assert.deepEqual(chosen, saved.logic); assert.equal(gearbox.gears, 4);
});
// The motorcycle without a definition, as it is in every old map, driven by the whole system.
test('original motorcycle: drives as it was recorded', async t => {
  const lab = await vehicleTrack(), saved = JSON.parse(readFileSync(FILE, 'utf8'));
  try {
    const wall = (w, half, at, pitch = 0) => box(w, half, at, pitch), moves = {
      recta: [[1, {}], [6, { forward: true }], [3, { backward: true }]], curva: [[0.5, {}], [3, { forward: true }], [1.5, { forward: true, left: true }], [1.5, { forward: true, right: true }]],
      derrape: [[0.5, {}], [3, { forward: true }], [1.2, { crouch: true, left: true }], [1.5, { forward: true }]], salto: [[0.5, {}], [2, { forward: true }], [0.1, { forward: true, jump: true }], [2, { forward: true }]],
      rampa: [[0.5, {}], [5, { forward: true }], [1, {}]], pared: [[0.5, {}], [6, { forward: true }]],
    }, now = {};
    for (const [name, steps] of Object.entries(moves)) {
      const track = lab.track({ scene: w => { if (name === 'rampa') wall(w, [4, 0.2, 4], [0, 0.72, -34], 0.26); if (name === 'pared') wall(w, [20, 5, 0.5], [0, 5, -50]); } }), bike = track.add({ plain: true }), path = []; track.ride(bike); let n = 0;
      for (const [seconds, keys] of steps) track.run(seconds, keys, s => { if (++n % 15 === 0) { const e = new THREE.Euler().setFromQuaternion(bike.quaternion, 'YXZ'); path.push([bike.position.x, bike.position.y, bike.position.z, e.y, e.x, e.z, s.speed].map(v => +v.toFixed(4))); } });
      now[name] = { path }; t.diagnostic(`${name} max ${(Math.max(...path.map(p => p[6])) * KMH).toFixed(1)} km/h, final ${path.at(-1).map(v => v.toFixed(2)).join(' ')}`);
    }
    if (process.env.GOLDEN === 'write') { const { normalizeMotorbikeSettings, MOTORBIKE_SIZE } = await lab.load('/src/client/vehicles/MotorbikeSettings.ts'); saved.historica = { size: MOTORBIKE_SIZE, logic: normalizeMotorbikeSettings({}), moves: now }; writeFileSync(FILE, JSON.stringify(saved)); return; }
    for (const [name, { path }] of Object.entries(now)) path.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - saved.historica.moves[name].path[i][k]) < 0.002, `${name} ${i}.${k}: ${v} / ${saved.historica.moves[name].path[i][k]}`)));
    const { normalizeMotorbikeSettings } = await lab.load('/src/client/vehicles/MotorbikeSettings.ts'), after = normalizeMotorbikeSettings({});
    for (const [key, value] of Object.entries(saved.historica.logic)) assert.deepEqual(after[key], value, key);
  } finally { await lab.server.close(); }
});
// Motorcycles as they are stored in real old maps, recorded with the code from before Vehicles Studio (760a61b).
test('motorcycles of old maps: drive as they did before Vehicles Studio', async () => {
  const lab = await vehicleTrack(), rides = JSON.parse(readFileSync(new URL('./fixtures/vehicles/historical-rides.json', import.meta.url), 'utf8'));
  try {
    for (const [n, { size, logic, moves }] of rides.entries()) for (const [name, { wall, steps, path }] of Object.entries(moves)) {
      const track = lab.track({ scene: w => { if (wall) w.createCollider(RAPIER.ColliderDesc.cuboid(20, 4, 0.5).setTranslation(0, 4, -wall)); } }), bike = track.add({ plain: true, size: size && [size.x, size.y, size.z], logic: structuredClone(logic) }), now = []; let sample = 0;
      track.ride(bike); for (const [seconds, keys] of steps) { let i = 0; track.run(seconds, keys, () => { if (i++ % 6 === 0 && sample++ % 5 === 4) now.push([...bike.position.toArray(), bike.userData.vehicleMotion?.speed ?? 0, bike.userData.logicProperties.durability ?? -1]); }); }
      assert.equal(now.length, path.length); now.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - path[i][k]) < 0.002, `${n} ${name} ${i}.${k}: ${v} / ${path[i][k]}`)));
      for (const [key, value] of Object.entries(logic)) if (!['durability', 'consumableUse', 'tronWallAccumulatedDamage'].includes(key)) assert.deepEqual(bike.userData.logicProperties[key], value, key);
    }
  } finally { await lab.server.close(); }
});
