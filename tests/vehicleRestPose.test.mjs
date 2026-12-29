import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, VehicleMotions;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-rest', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ VehicleMotions } = await server.ssrLoadModule('/src/client/vehicles/vehicleMotions.ts')); });
after(() => server.close());
const moving = { speed: 2, maxSpeed: 10, grounded: true, ridden: true }, stopped = { ...moving, speed: 0 };
function setup(withIdle = false) {
 const root = new THREE.Group(), body = new THREE.Bone(); body.name = 'Body'; root.add(body);
 const clip = new THREE.AnimationClip('walk', 2, [new THREE.VectorKeyframeTrack('Body.position', [0, 0.5, 1, 1.5, 2], [0, 0, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0])]);
 const idle = new THREE.AnimationClip('idle', 1, [new THREE.VectorKeyframeTrack('Body.position', [0, 1], [0, 3, 0, 0, 3, 0])]);
 const motion = name => ({ id: name, when: name, speed: 1, play: { kind: 'clip', clip: name } });
 return { body, clip, controller: new VehicleMotions([motion('walk'), ...(withIdle ? [motion('idle')] : [])], new Map(), root, [clip, idle]) };
}
test('stops on the middle of its stride, holds it and walks again', () => {
 const { body, controller } = setup(); controller.animate(1, moving); const before = body.position.y; assert.ok(before > 1.5);
 for (let i = 0; i < 60; i++) controller.animate(1 / 60, stopped); assert.ok(Math.abs(body.position.y - 1) < 0.02, String(body.position.y)); const held = body.position.y;
 for (let i = 0; i < 60; i++) controller.animate(1 / 60, stopped); assert.equal(body.position.y, held);
 const seen = []; for (let i = 0; i < 120; i++) { controller.animate(1 / 60, moving); seen.push(body.position.y); } assert.ok(Math.max(...seen) - Math.min(...seen) > 1); controller.dispose();
});
test('explicit idle wins over sampled walk', () => { const { body, controller } = setup(true); controller.animate(0.5, moving); controller.animate(0.5, stopped); assert.ok(Math.abs(body.position.y - 3) < 1e-6); controller.dispose(); });
