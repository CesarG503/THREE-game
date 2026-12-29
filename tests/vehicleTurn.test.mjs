import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

let server, T, C, G, M, A, P, R;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); const load = (p) => server.ssrLoadModule(p);
  T = await load('/src/client/vehicles/vehicleTurn.ts'); C = await load('/server/shared/vehicleContract.ts'); G = await load('/src/client/vehicles/modelFront.ts'); M = await load('/src/client/vehicles/VehicleModel.ts'); A = await load('/src/client/vehicles/vehicleTemplates.ts'); P = await load('/src/client/vehicles/modelPieces.ts'); R = await load('/src/client/vehicles/vehicleRigs.ts'); });
after(async () => { await server.close(); });
/** A model with one of everything that can be placed on it. */
const full = () => { const auto = structuredClone(A.VEHICLE_TEMPLATES.find((t) => t.id === 'auto').definition), horse = A.VEHICLE_TEMPLATES.find((t) => t.id === 'caballo').definition;
  return C.normalizeVehicle({ ...auto, look: { kind: 'glb', assetId: 'x', rotation: [0, 0, 0], scale: 1, offset: [0.1, 0, 0.3], hidden: [], tints: {} }, contacts: [{ center: [0.4, 0, -1], size: [1, 0.2, 0.5] }], rotors: [{ id: 'r', axis: 'z', position: [0, 0, -2], radius: 0.4, speed: 5 }], cameras: [{ id: 'c', name: 'Ojo', kind: 'mount', position: [-0.4, 0.3, 0.2], pitch: 0, yaw: 0, fov: 70 }], joints: structuredClone(horse.joints), motions: structuredClone(horse.motions) }); };
const close = (a, b, path = '') => { if (typeof a === 'number') return assert.ok(Math.abs(a - b) < 0.06 || Math.abs(Math.abs(a - b) - 360) < 0.06, `${path}: ${a} ${b}`); if (a && typeof a === 'object') { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), path); for (const k of Object.keys(a)) close(a[k], b[k], `${path}.${k}`); } else assert.equal(a, b, path); };

test('four quarters, or two halves, bring every number back', () => {
  for (const [around, times] of [['y', [4]], ['y', [2, 2]], ['x', [1, 1, 1, 1]]]) { const d = full(); d.lights = d.lights.filter((l) => Math.abs(l.pitch) < 89); /* straight down has no yaw */ const was = structuredClone(d); for (const n of times) if (n === 4) for (let i = 0; i < 4; i++) T.turnVehicle(d, 1, around); else T.turnVehicle(d, n, around); close(was, d); }
});
test('half a turn takes along what was placed and the wheels now ahead steer', () => {
  const d = full(), seat = [...d.seats[0].position], lamp = structuredClone(d.lights[0]), wheel = structuredClone(d.wheels[0]); T.turnVehicle(d, 2);
  close(d.seats[0].position, [-seat[0], seat[1], -seat[2]]); close(d.lights[0].position, [-lamp.position[0], lamp.position[1], -lamp.position[2]]); assert.equal(Math.round(Math.abs(d.lights[0].yaw - lamp.yaw)), 180);
  assert.equal(d.wheels[0].steer, !wheel.steer); close(d.contacts[0].center, [-0.4, 0, 1]); close(d.cameras[0].position, [0.4, 0.3, -0.2]); close(C.normalizeVehicle(d), d);
});
test('a row of segments cannot keep its order with another front, and nobody stays tied to it', () => {
  const d = full(); d.chain = { segments: [{ id: 's1', at: 1 }], sway: 0, wave: 0 }; d.seats[0].anchor = 's1'; assert.equal(T.turnVehicle(d, 2), true); assert.equal(d.chain, undefined); assert.equal(d.seats[0].anchor, undefined);
});
const scene = (...boxes) => { const g = new THREE.Group(); for (const [name, size, at] of boxes) { const m = new THREE.Mesh(new THREE.BoxGeometry(...size)); m.name = name; m.position.set(...at); g.add(m); } return M.placeModel(g, { kind: 'glb', path: '', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }); };
const face = (placed, controller, size, sideways = false) => G.guessFacing(placed, M.readModelTree(placed), size, controller, sideways);
test('names decide the front first, then the shape, then the custom of the format', () => {
  assert.deepEqual(face(scene(['body', [2, 1, 4], [0, 0, 0]], ['headlight', [0.2, 0.2, 0.1], [0, 0, -2]]), 'wheeled', [2, 1, 4]), { back: false, by: 'names' });
  assert.deepEqual(face(scene(['a', [2, 0.5, 4], [0, -0.25, 0]], ['b', [2, 0.5, 2.4], [0, 0.25, -0.8]]), 'wheeled', [2, 1, 4]), { back: true, by: 'shape' }, 'the low end is the hood');
  assert.deepEqual(face(scene(['a', [0.4, 0.5, 8], [0, 0, 0]], ['b', [8, 0.1, 1], [0, 0, -2.5]]), 'plane', [8, 1, 8]), { back: false, by: 'shape' }, 'wings go ahead of the tail');
  assert.deepEqual(face(scene(['a', [2, 1, 4], [0, 0, 0]]), 'wheeled', [2, 1, 4]), { back: true, by: 'habit' }); assert.deepEqual(face(scene(['a', [2, 1, 4], [0, 0, 0]]), 'wheeled', [2, 1, 4], true), { back: false, by: 'habit' });
});
test('animals and floating things are recognised by name, and a car called Horse is still a car', () => {
  const best = (placed, title, size = [1, 1.6, 2.4]) => R.analyzeModel(M.readModelTree(placed), size, title).families[0].controller;
  assert.equal(best(scene(['Cube', [1, 1.6, 2.4], [0, 0, 0]]), 'Horse'), 'creature'); assert.equal(best(scene(['Cube', [1.6, 0.1, 2.4], [0, 0, 0]]), 'Magic Carpet', [1.6, 0.1, 2.4]), 'hover');
  const car = scene(['body', [1.6, 1, 4], [0, 0.5, 0]], ...[[-0.8, -1.3], [0.8, -1.3], [-0.8, 1.3], [0.8, 1.3]].map(([x, z], i) => [`wheel_${i}`, [0.2, 0.7, 0.7], [x, -0.2, z]])); assert.equal(best(car, 'Horse', [1.8, 1.6, 4]), 'wheeled');
});
test('on a back or a cloth one goes over what is seen', () => {
  const seats = [{ id: 'driver', position: [0, -0.4, 0] }]; P.settleSeats(scene(['back', [0.6, 1, 2], [0, 0, 0]]), seats, new Set(), undefined, true); assert.equal(seats[0].position[1], 0.5);
});
