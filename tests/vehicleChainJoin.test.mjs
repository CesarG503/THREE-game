import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let vite, VehicleChainPath, valid;
const points = (t, at) => Array.from({ length: t.length / 3 }, (_, i) => new THREE.Vector3(t[i * 3], t[i * 3 + 1], t[i * 3 + 2]).multiplyScalar(0.01).add(at));
before(async () => { vite = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-chain-join', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ VehicleChainPath, validTrail: valid } = await vite.ssrLoadModule('/src/client/vehicles/vehicleMotions.ts')); });
after(async () => { await vite?.close(); });

test('late arrival: measure each segment after a straight, tight curve and S', () => {
  const segments = [0.5, 1, 1.5, 2, 2.5, 3].map((at, i) => ({ id: String(i), at }));
  const make = () => { const root = new THREE.Group(), nodes = new Map(segments.map(s => { const n = new THREE.Group(); root.add(n); return [s.id, n]; })); return { root, nodes, path: new VehicleChainPath({ segments, sway: 0, wave: 1 }, root, nodes) }; };
  for (const shape of ['straight', 'curve', 'S']) {
    const a = make(), b = make(); let x = 0, z = 0, yaw = 0;
    for (let i = 0; i < 240; i++) { const turn = shape === 'curve' ? 0.025 : shape === 'S' ? (i < 160 ? 0 : i < 200 ? 0.025 : -0.025) : 0; yaw += turn; x -= Math.sin(yaw) * 0.04; z -= Math.cos(yaw) * 0.04; a.root.position.set(x, 0, z); a.root.rotation.y = yaw; a.path.update(0.02, 2); }
    b.root.position.copy(a.root.position); b.root.quaternion.copy(a.root.quaternion); b.path.update(0, 0);
    const errors = segments.map(s => a.nodes.get(s.id).getWorldPosition(new THREE.Vector3()).distanceTo(b.nodes.get(s.id).getWorldPosition(new THREE.Vector3())));
    const told = a.path.trail(); assert.ok(told.length <= 36 && valid(told)); assert.equal(a.path.follow(points(told, a.root.position)), false, 'whoever was watching notices nothing');
    assert.equal(b.path.follow(points(told, a.root.position)), shape !== 'straight'); b.path.update(0, 0);
    const after = segments.map(s => a.nodes.get(s.id).getWorldPosition(new THREE.Vector3()).distanceTo(b.nodes.get(s.id).getWorldPosition(new THREE.Vector3()))); assert.ok(Math.max(...after) <= 0.15, `${shape}: ${after}`);
    console.log(`${shape} after (m): ${after.map(n => n.toFixed(4)).join(', ')} bytes ${JSON.stringify({ trail: told }).length}`);
    console.log(`${shape} before (m): ${errors.map(n => n.toFixed(4)).join(', ')}`); assert.equal(errors.length, 6);
  }
});
test('only a short list of whole numbers is a way', () => {
  assert.ok(valid(undefined) && valid([]) && valid([1, 2, 3]));
  for (const bad of [null, 'x', {}, [1, 2], [NaN, 0, 0], [Infinity, 0, 0], ['1', 2, 3], [0.5, 0, 0], [99999, 0, 0], Array(10000).fill(0)]) assert.equal(valid(bad), false, String(bad).slice(0, 30));
});
