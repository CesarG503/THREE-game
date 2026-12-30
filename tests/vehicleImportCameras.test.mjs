import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
globalThis.self ??= globalThis;
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-import-cameras', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const { settleCameras, covered, hollow } = await server.ssrLoadModule('/src/client/vehicles/importCameras.ts');

const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${a} is not ${b}`));
const cam = (id, name, position, seat) => ({ id, name, kind: 'mount', position, pitch: -4, yaw: 0, fov: 80, ...(seat ? { seat } : {}) });
const reference = { seats: [{ id: 'driver', position: [-0.3, -0.4, 0.2], pose: 'sit' }], cameras: [{ id: 'seguimiento', name: 'Seguimiento', kind: 'chase', position: [0, 1, 6], pitch: -10, yaw: 0, fov: 70 }, cam('cabina', 'Cabina', [-0.3, 0.5, 0.15], 'driver'), cam('capo', 'Capó', [0, 0.4, -0.8])] };
const rig = (seat) => ({ seats: [{ id: 'driver', position: [0, 1, -0.5], pose: 'sit', ...seat }], cameras: structuredClone(reference.cameras) });
const box = (size, at) => { const o = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.position.set(...at); o.add(m); return o; };
const eyes = (d) => d.cameras.find((c) => c.id === 'cabina');

test('the eyes go where the person ended up, and a model without a cabin does not promise one', () => {
  const d = rig(); assert.deepEqual(settleCameras(d, reference, new THREE.Group(), 'lomo', 2), []);
  near(eyes(d).position, [0, 1.9, -0.55]); assert.equal(eyes(d).name, 'Vista de quien maneja');
});
test('a real cabin keeps its name and a smaller person looks from lower', () => {
  const d = rig({ body: { scale: 0.5 } }); settleCameras(d, reference, new THREE.Group(), 'cabina', 2);
  near(eyes(d).position, [0, 1.45, -0.525]); assert.equal(eyes(d).name, 'Cabina');
});
test('nobody in sight: no cabin view, and the creator is told', () => {
  const d = rig({ hidden: true }), notes = settleCameras(d, reference, new THREE.Group(), 'cerrado', 2);
  assert.equal(eyes(d), undefined); assert.equal(notes.length, 1); assert.deepEqual(d.cameras.map((c) => c.id), ['seguimiento', 'capo']);
});
test('a seat inside the body does not offer a view of its inner walls', () => {
  const d = rig(), notes = settleCameras(d, reference, box([0.5, 0.5, 0.5], [0, 1.9, -0.55]), 'dudoso', 2);
  assert.equal(eyes(d), undefined); assert.equal(notes.length, 1);
});
test('a view of the body goes over it, never through it', () => {
  const model = box([0.5, 0.5, 0.5], [0, 0.4, -0.8]), d = rig(); model.updateWorldMatrix(true, true); assert.ok(covered(model, reference.cameras[2]));
  settleCameras(d, reference, model, 'lomo', 2);
  const hood = d.cameras.find((c) => c.id === 'capo'); assert.ok(hood.position[1] > 0.65, hood.position.join()); assert.ok(!covered(model, hood));
});
test('the following camera is not touched', () => { const d = rig(); settleCameras(d, reference, new THREE.Group(), null, 2); assert.deepEqual(d.cameras[0], reference.cameras[0]); });
test('a hood view inside an engine bay or behind the wall of a tub is raised over it', () => {
  const model = box([1.6, 0.9, 0.05], [0, 0.2, -1.7]), d = rig(); model.updateWorldMatrix(true, true); assert.ok(!covered(model, reference.cameras[2])); settleCameras(d, reference, model, 'tina', 2);
  const hood = d.cameras.find((c) => c.id === 'capo'); assert.ok(hood.position[1] > 0.6, hood.position.join()); assert.ok(!covered(model, hood, 1.5));
});
test('a shell drawn only from outside offers no view through itself, and its materials stay as they were', () => {
  const model = box([1.6, 1.6, 3.6], [0, 0, 0]), camera = { position: [0, 0.2, -0.6], pitch: -3, yaw: 0 }, all = []; model.updateWorldMatrix(true, true);
  model.traverse((n) => { if (n.isMesh) { all.push(n.material); n.material.side = THREE.FrontSide; } });
  assert.equal(hollow(model, camera, 3), 1); assert.deepEqual(all.map((m) => m.side), [THREE.FrontSide]);
  assert.equal(hollow(model, { ...camera, position: [0, 1.2, -0.6] }, 3), 0); assert.equal(hollow(new THREE.Group(), camera, 3), 0);
  const d = rig(), notes = settleCameras(d, reference, model, 'cabina', 2); assert.ok(eyes(d)); assert.deepEqual(notes, []);
  d.cameras = structuredClone(reference.cameras); d.seats[0].position = [0, -0.6, 0.2]; assert.match(settleCameras(d, reference, model, 'cabina', 2)[0], /no está dibujado/); assert.equal(eyes(d), undefined);
  all.forEach((m) => { m.side = THREE.DoubleSide; }); assert.equal(hollow(model, camera, 3), 0);
});
