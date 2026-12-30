import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, VehicleCrowd, createVehicleModel, VEHICLE_TEMPLATES;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ VehicleCrowd } = await server.ssrLoadModule('/src/client/vehicles/VehicleCrowd.ts')); ({ createVehicleModel } = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts')); ({ VEHICLE_TEMPLATES } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
});
after(() => server.close());
function lot(count, id = 'buggy') {
  const scene = new THREE.Scene(), { definition } = VEHICLE_TEMPLATES.find((t) => t.id === id), [x, y, z] = definition.size, cars = [];
  for (let i = 0; i < count; i++) { const car = createVehicleModel({ x, y, z }, structuredClone(definition)); car.position.set(i * 3 - count, 1, -20); car.rotation.y = i * 0.4; car.userData = { ...car.userData, mapObjectType: 'motorbike', isEditableMapObject: true, originalScale: { x, y, z } }; scene.add(car); cars.push(car); }
  scene.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500); camera.updateMatrixWorld(); const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
  return { scene, cars, frustum, crowd: new VehicleCrowd(scene) };
}
/** What would be drawn: every visible mesh, one entry for each place where it is. */
function drawn(scene) {
  const all = [], m = new THREE.Matrix4();
  scene.traverseVisible((n) => { if (!n.isMesh) return; const put = (matrix) => all.push([n.geometry.uuid, n.material.uuid, n.castShadow, ...matrix.elements.map((v) => v.toFixed(4))].join()); if (n.name === 'vehicle-crowd') for (let i = 0; i < n.count; i++) { n.getMatrixAt(i, m); put(m); } else put(n.matrixWorld); });
  return all.sort();
}
const meshes = (scene) => { let n = 0; scene.traverseVisible((o) => { if (o.isMesh) n++; }); return n; };

test('together they are the same picture in far fewer pieces, and afterwards nothing was touched', () => {
  const { scene, cars, frustum, crowd } = lot(8), before = drawn(scene), pieces = meshes(scene);
  crowd.prepare(frustum); assert.deepEqual(drawn(scene), before); assert.ok(meshes(scene) < pieces / 2.5, `${pieces} → ${meshes(scene)}`);
  crowd.finish(); assert.equal(meshes(scene), pieces); assert.deepEqual(drawn(scene), before);
  // One drives away and another one leaves: the next frame follows.
  cars[2].position.x += 5; cars[2].wheelObjects[0].children[0].rotation.x = 1; cars[5].removeFromParent(); scene.updateMatrixWorld(true); const now = drawn(scene);
  crowd.prepare(frustum); assert.deepEqual(drawn(scene), now); crowd.finish();
  crowd.dispose(); assert.equal(scene.children.filter((o) => o.name === 'vehicle-crowd').length, 0);
});
test('few, hidden, out of sight or with a paint of their own are drawn as always', () => {
  const two = lot(2), before = meshes(two.scene); two.crowd.prepare(two.frustum); assert.equal(meshes(two.scene), before); two.crowd.finish();
  const { scene, cars, frustum, crowd } = lot(6); cars[0].visible = false; cars[1].position.z = 200; let own; cars[2].traverse((n) => { if (n.isMesh && !n.isInstancedMesh && !own) { own = n; n.material = n.material.clone(); } }); scene.updateMatrixWorld(true);
  crowd.prepare(frustum); assert.equal(own.visible, true); let away = 0; cars[1].traverseVisible((n) => { if (n.isMesh) away++; }); assert.ok(away > 5, 'the one behind the camera keeps its own pieces for its shadow'); assert.equal(cars[0].visible, false);
  crowd.finish(); crowd.dispose();
});
test('one that is not shown yet does not come out in pieces, and the rest go one by one until their shader is made', () => {
  const { scene, cars, frustum, crowd } = lot(6), pieces = meshes(scene); crowd.held = new Set([cars[0]]); crowd.prepare(frustum);
  let hidden = 0; cars[0].traverse((n) => { if (n.isMesh && !n.visible) hidden++; }); assert.equal(hidden, 0, 'all of it stays with the vehicle, which is left out whole'); let others = 0; cars[1].traverse((n) => { if (n.isMesh && !n.visible) others++; }); assert.ok(others > 5); crowd.finish(); crowd.dispose();
  crowd.held = null; crowd.waits = true; let ready = false; const info = { programs: [] }, made = new Map(), renderer = { info, properties: { get: (m) => ({ currentProgram: made.get(m) }) }, compile(one) { const s = new Set(); one.traverse((o) => { assert.ok(o.isInstancedMesh); if (!made.has(o.material)) { const p = { isReady: () => ready, getUniforms() {} }; info.programs.push(p); made.set(o.material, p); } s.add(o.material); }); return s; } }, camera = new THREE.PerspectiveCamera(), before = drawn(scene);
  for (let i = 0; i < 5; i++) { crowd.prepare(frustum); assert.equal(meshes(scene), pieces); crowd.drew(renderer, camera, i * 16); crowd.finish(); } assert.equal(info.programs.length, 1, 'one at a time');
  ready = true; for (let i = 5; i < 60; i++) { crowd.prepare(frustum); crowd.drew(renderer, camera, i * 16); crowd.finish(); } crowd.prepare(frustum); assert.ok(meshes(scene) < pieces / 2.5); assert.deepEqual(drawn(scene), before); crowd.finish(); crowd.dispose();
});
