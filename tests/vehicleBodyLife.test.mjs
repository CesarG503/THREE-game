import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, BodyLife, contract, templates;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-bodylife', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ BodyLife } = await server.ssrLoadModule('/src/client/vehicles/bodyLife.ts')); contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts'); templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); });
after(() => server?.close());
const make = (size = [1.4, 2, 2.8], life = { amount: 1, pace: 1 }) => {
 const root = new THREE.Group(), space = new THREE.Group(), model = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(...size, 6, 16, 12), new THREE.MeshStandardMaterial()); mesh.castShadow = true; root.add(space); space.add(model); model.add(mesh); root.updateMatrixWorld(true);
 return { root, mesh, size, original: mesh.material, life: new BodyLife(life, root, space, model) };
};
const points = ({ mesh, life }) => { const p = mesh.geometry.getAttribute('position'), out = []; for (let i = 0; i < p.count; i++) out.push(life.move(new THREE.Vector3().fromBufferAttribute(p, i))); return out; };
const run = (m, seconds, input, turn = 0, each) => { for (let i = 0; i < seconds * 60; i++) { if (turn) { m.root.rotation.y += turn / 60; m.root.updateMatrixWorld(true); } m.life.animate(1 / 60, { grounded: true, ridden: true, ...input }); each?.(); } };
test('no foot goes under the floor, walking, turning, braking or landing, at any size', () => {
 for (const size of [[1.4, 2, 2.8], [0.4, 0.5, 0.9], [3, 5, 7]]) { const m = make(size), floor = -size[1] / 2; let low = 0; const look = () => { for (const p of points(m)) low = Math.min(low, p.y - floor); };
  run(m, 2, { speed: 3 }, 0, look); run(m, 1, { speed: 9 }, 1.5, look); run(m, 0.5, { speed: 0 }, 0, look); run(m, 0.4, { speed: 5, grounded: false }, 0, look); run(m, 1, { speed: 5 }, 0, look); assert.ok(low > -0.02, `${size}: ${low}`); m.life.dispose(); }
});
test('it breathes at rest, steps while it walks and leans into a turn', () => {
 const m = make(), feet = () => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => m.life.move(new THREE.Vector3(x * 0.7, -1, z * 1.4)).z - z * 1.4), back = () => m.life.move(new THREE.Vector3(0, 1, 0)), span = (list) => Math.max(...list) - Math.min(...list);
 const rest = [], still = []; run(m, 5, { speed: 0 }, 0, () => { rest.push(back().y); still.push(feet()[0]); }); assert.ok(span(rest) > 0.005 && span(rest) < 0.06, String(span(rest))); assert.ok(span(still) < 1e-6);
 const steps = []; run(m, 3, { speed: 3 }, 0, () => steps.push(feet())); const last = steps.slice(-90); assert.ok(span(last.map(f => f[0])) > 0.3); assert.ok(last.every(f => Math.abs(f[0] + f[1]) < 0.02), 'the two front legs take turns');
 const lean = (turn) => { const x = make(), seen = []; run(x, 2, { speed: 6 }, turn, () => seen.push(x.life.move(new THREE.Vector3(0, 1, 0)).x)); return seen.slice(-60).reduce((a, b) => a + b, 0) / 60; };
 assert.ok(lean(1.2) < -0.02 && lean(-1.2) > 0.02, `${lean(1.2)} ${lean(-1.2)}`);
});
test('its look comes back whole and materials are not left behind', () => {
 const m = make(); assert.notEqual(m.mesh.material, m.original); assert.ok(m.mesh.customDepthMaterial); m.life.dispose(); assert.equal(m.mesh.material, m.original); assert.equal(m.mesh.customDepthMaterial, undefined);
});
test('it is optional, only for creatures and bounded', () => {
 for (const t of templates.VEHICLE_TEMPLATES) assert.equal('life' in contract.normalizeVehicle(t.definition), false, t.id);
 const animal = { controller: 'creature' }; assert.deepEqual(contract.normalizeVehicle({ ...animal, life: { amount: 99, pace: NaN } }).life, { amount: 1, pace: 1 }); assert.equal('life' in contract.normalizeVehicle({ ...animal, life: [] }), false); assert.equal('life' in contract.normalizeVehicle({ controller: 'wheeled', life: {} }), false);
 const kept = contract.normalizeVehicle({ ...animal, life: { amount: 0.4, pace: 1.5 } }); assert.deepEqual(contract.normalizeVehicle(kept).life, kept.life);
});
