import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
let server, MotorbikePhysics, motorbikeCollider;
before(async () => {
 server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-seams', logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
 await RAPIER.init(); ({ MotorbikePhysics, motorbikeCollider } = await server.ssrLoadModule('/src/client/vehicles/MotorbikePhysics.ts'));
});
after(() => server?.close());
/** Rides at full throttle for `seconds`; says the worst loss of speed between frames and where it ended. */
export const ride = (size, blocks, { seconds = 4, top = 22, start = 0 } = {}) => {
 const world = new RAPIER.World({ x: 0, y: -22, z: 0 }); world.timestep = 1 / 60;
 for (const [x, y, z, w, h, l] of blocks) world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, l / 2).setTranslation(x, y, z), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
 const bike = new THREE.Object3D(); bike.position.set(0, size[1] / 2 + 0.05, 0); const [x, y, z] = size;
 const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, bike.position.y, 0)); world.createCollider(RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2), body);
 bike.userData = { rigidBody: body, originalScale: new THREE.Vector3(x, y, z), logicProperties: { vehicle: {} } }; world.step();
 const physics = new MotorbikePhysics(world); let speed = start, vertical = 0, worst = 0, stops = 0;
 for (let i = 0; i < seconds * 60; i++) { const asked = Math.min(top, speed + 4 / 60 * 2), r = physics.step(bike, asked, vertical, 1 / 60, undefined, { accelerating: true }); const lost = asked - r.speed; if (lost > 0.6) stops++; worst = Math.max(worst, lost); speed = r.speed; vertical = r.verticalSpeed; world.step(); }
 const out = { worst, stops, z: bike.position.z, y: bike.position.y - y / 2, speed }; world.free(); return out;
};
const row = (length, count, step = () => 0) => Array.from({ length: count }, (_, i) => [0, -0.25 + step(i), 2 - i * length, 12, 0.5, length]);
const SIZES = { original: [0.8, 1.2, 2.2] };
const MANY = Array.from({ length: 40 }, (_, k) => [0.5 + (k % 5) * 0.1, 0.9 + (k % 4) * 0.12, 1.6 + k * 0.02]), FLAT = [[0, -0.25, 0, 12, 0.5, 400]];
for (const [name, blocks] of [['one smooth slab', FLAT], ['level blocks of 1 m', row(1, 140)], ['level blocks of 4 m', row(4, 40)]]) test(`${name}: forty sizes of motorcycle ride without a false stop`, () => {
 const bad = MANY.map((size) => [size, ride(size, blocks)]).filter(([, r]) => r.stops || r.y < -0.01 || r.y > 0.13); assert.deepEqual(bad, []);
});
test('a wall, a step too tall and a gap still are what they were', () => {
 const wall = ride(SIZES.original, [[0, -0.25, 0, 12, 0.5, 400], [0, 1, -20, 12, 2, 1]]); assert.ok(wall.z > -19 && wall.speed < 1, JSON.stringify(wall));
 const tall = ride(SIZES.original, [[0, -0.25, 0, 12, 0.5, 400], [0, 0.3, -30, 12, 0.6, 20]]); assert.ok(tall.z > -20 && tall.y < 0.1, JSON.stringify(tall));
 const gap = ride(SIZES.original, [[0, -0.25, 5, 12, 0.5, 20], [0, -8, -40, 12, 0.5, 60]], { start: 3 }); assert.ok(gap.y < -5, JSON.stringify(gap));
});
test('after a jump the wheels reach the floor at once, only in vehicles of the Studio', () => {
 const land = (logic) => { const world = new RAPIER.World({ x: 0, y: -22, z: 0 }), size = [0.8, 1.2, 2.2]; world.timestep = 1 / 60; world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.25, 200).setTranslation(0, -0.25, 0), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
  const bike = new THREE.Object3D(); bike.position.set(0, 0.6 + 1.5, 0); const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, bike.position.y, 0)); world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.6, 1.1), body);
  bike.userData = { rigidBody: body, originalScale: new THREE.Vector3(...size), logicProperties: logic }; world.step(); const physics = new MotorbikePhysics(world); let speed = 12, vertical = 0, first = -1, floating = 0, low = 1;
  for (let i = 0; i < 180; i++) { const r = physics.step(bike, speed, vertical, 1 / 60); speed = r.speed; vertical = r.verticalSpeed; world.step(); const y = bike.position.y - 0.6; if (r.grounded && first < 0) first = i; if (first >= 0 && y > 0.05) floating++; low = Math.min(low, y); } world.free(); return { floating, low, speed }; };
 const studio = land({ vehicle: {} }), original = land({}); assert.ok(studio.floating <= 14 && studio.low > -0.01 && studio.speed > 11.5, JSON.stringify({ studio, original })); assert.ok(original.floating > studio.floating, JSON.stringify({ studio, original })); console.log(JSON.stringify({ studio, original }));
});
/** Lowest and last height of the tires over a road `wide` metres to each side: the wider it is, the coarser the sweep over it. */
const tires = (size, wide) => {
 const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), bike = new THREE.Object3D(); world.timestep = 1 / 60; world.createCollider(RAPIER.ColliderDesc.cuboid(wide, 0.5, Math.max(wide, 200)).setTranslation(0, -0.5, 0), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
 bike.position.set(0, size[1] / 2 + 0.03, 0); const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, bike.position.y, 0)); world.createCollider(motorbikeCollider(new THREE.Vector3(...size)), body);
 bike.userData = { rigidBody: body, originalScale: { x: size[0], y: size[1], z: size[2] }, logicProperties: { vehicle: {} } }; world.step(); const physics = new MotorbikePhysics(world); let speed = 0, vertical = 0, low = 1, end = 0;
 for (let i = 0; i < 300; i++) { const r = physics.step(bike, Math.min(22, speed + 0.2), vertical, 1 / 60, undefined, { accelerating: true }); speed = r.speed; vertical = r.verticalSpeed; world.step(); end = bike.position.y - size[1] / 2; low = Math.min(low, end); }
 world.free(); return { size, wide, low, end, speed };
};
test('the tires of a Studio motorcycle stay on the road at speed, however large its floor', () => {
 for (const size of [[0.58, 1.12, 3], [0.85, 1.25, 2.28], [1.99, 1.16, 2.4]]) for (const wide of [6, 200, 1000]) { const r = tires(size, wide); if (process.env.VER) console.log('P', JSON.stringify(r)); assert.ok(r.low > -0.012 && r.end < 0.06 && r.speed > 20, JSON.stringify(r)); }
});
