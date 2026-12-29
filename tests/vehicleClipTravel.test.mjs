import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, measureFootStride;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-test-stride', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ measureFootStride } = await server.ssrLoadModule('/src/client/vehicles/clipTravel.ts')); });
after(() => server.close());
function gait(count) {
 const root = new THREE.Group(), rig = new THREE.Bone(); rig.name = 'rig'; rig.position.y = 1; root.add(rig); const tracks = [];
 for (let j = 0; j < count; j++) { const foot = new THREE.Bone(); foot.name = `foot${j}`; foot.position.set(j, -1, 0); rig.add(foot); const phase = j % 2 ? 0.5 : 0, times = [], values = []; for (let i = 0; i <= 40; i++) { const t = i / 40, u = (t + phase) % 1; times.push(t); values.push(j, -1 + (u < 0.5 ? 0 : 0.4 * Math.sin(Math.PI * (u - 0.5) * 2)), u < 0.5 ? 2 * u : 2 * (1 - u)); } tracks.push(new THREE.VectorKeyframeTrack(`${foot.name}.position`, times, values)); }
 return { root, clip: new THREE.AnimationClip('walk', 1, tracks) };
}
for (const [name, count] of [['biped', 2], ['quadruped', 4]]) test(`${name} support speed and pose restoration`, () => { const { root, clip } = gait(count), before = root.children[0].children.map(n => n.position.clone()), result = measureFootStride(root, clip); assert.ok(result.confidence >= 0.8); assert.ok(Math.abs(result.stride - 2) / 2 < 0.1, JSON.stringify(result)); root.children[0].children.forEach((n, i) => assert.ok(n.position.equals(before[i]))); });
test('still clip has no stride', () => { const { root } = gait(2); assert.equal(measureFootStride(root, new THREE.AnimationClip('idle', 1, [])).stride, undefined); });
test('named flight and attack are not walking', () => { const { root, clip } = gait(2); for (const name of ['Ascending  Flight', 'Attack_Kick']) { clip.name = name; assert.equal(measureFootStride(root, clip).stride, undefined); } });
