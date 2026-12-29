import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let vite, L, C;
before(async () => { vite = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-headlights', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); L = await vite.ssrLoadModule('/src/client/vehicles/vehicleLighting.ts'); C = await vite.ssrLoadModule('/server/shared/vehicleContract.ts'); });
after(() => vite?.close());
const box = (w, h, l, z = 0, y = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshBasicMaterial()); m.position.set(0, y, z); return m; };
test('two lights sit on the nose, level and ahead of the body', () => {
 const model = new THREE.Group().add(box(2, 1, 4, 0, -0.3), box(1.6, 0.8, 2, 0.5, 0.5)), lights = L.headlights({ size: [2, 1.6, 4], controller: 'wheeled' }, model);
 assert.equal(lights.length, 2); assert.equal(lights[0].position[0], -lights[1].position[0]); assert.ok(lights.every((l) => Math.abs(l.position[2] + 2.04) < 0.01), JSON.stringify(lights.map((l) => l.position)));
});
test('a nose that ends before the box is where the light goes', () => {
 const lights = L.headlights({ size: [2, 1.6, 6], controller: 'wheeled' }, new THREE.Group().add(box(2, 1.6, 4, 1), box(0.1, 0.1, 6, 0, -0.78))); assert.ok(lights.every((l) => Math.abs(l.position[2] + 1.04) < 0.01), JSON.stringify(lights));
});
test('one light for a motorcycle, a place by eye without a model, never two sets nor more than fit', () => {
 assert.equal(L.headlights({ size: [0.8, 1.2, 2.2], controller: 'motorbike' }).length, 1);
 const d = C.normalizeVehicle({ controller: 'wheeled' }); assert.equal(L.lightAhead(d), true); assert.equal(L.lightAhead(d), false); assert.deepEqual(C.normalizeVehicle(d).lights, d.lights);
 const full = C.normalizeVehicle({ controller: 'wheeled', lights: Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, signal: 'brake' })) }); assert.equal(L.lightAhead(full), false); assert.equal(full.lights.length, 6);
});
