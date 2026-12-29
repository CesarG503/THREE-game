import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import { simulator, closeSimulator } from './support/vehicleCraftB1.mjs';

let server, model, templates;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'); templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); });
after(async () => { await server.close(); await closeSimulator(); });
const KIND = { alfombra: 'hover', tabla: 'hover', caballo: 'creature', gusano: 'creature' };

for (const [id, kind] of Object.entries(KIND)) test(`${id}: ten seconds of driving, turning and stopping stay sane`, async t => {
  const s = await simulator(kind, { template: id }), floor = s.object.position.y; let top = 0, low = Infinity, high = -Infinity;
  s.run(1); s.run(6, { throttle: 1 }, 60, r => { top = Math.max(top, r.speed); low = Math.min(low, s.object.position.y); high = Math.max(high, s.object.position.y); });
  const straight = s.object.position.clone(); s.run(2, { throttle: 1, steering: 1 }); const yaw = s.object.rotation.y; let speed = 0; s.run(3, {}, 60, r => { speed = r.speed; });
  const facts = { top: +top.toFixed(1), z: +straight.z.toFixed(1), low: +(low - floor).toFixed(2), high: +(high - floor).toFixed(2), yaw: +yaw.toFixed(2), end: +speed.toFixed(2) }; t.diagnostic(JSON.stringify(facts));
  assert.ok([...s.object.position.toArray(), ...s.object.quaternion.toArray()].every(Number.isFinite));
  assert.ok(straight.z < -20 && Math.abs(straight.x) < 1, 'goes forward and straight'); assert.ok(low > floor - 0.12, 'never sinks'); assert.ok(high < floor + 1.2, 'does not take off by itself'); assert.ok(Math.abs(yaw) > 0.3, 'turns'); assert.ok(speed < top * 0.6, 'slows down when let go');
});
test('the carpet climbs, holds its height and comes down', async () => {
  const s = await simulator('hover', { template: 'alfombra' }); s.run(1); const y = s.object.position.y;
  s.run(3, { lift: 1 }); const up = s.object.position.y; assert.ok(up > y + 8, `${up}`); s.run(1); const rest = s.object.position.y; s.run(3); assert.ok(Math.abs(s.object.position.y - rest) < 0.4, 'stays where it was left');
  s.run(6, { lift: -1 }); assert.ok(Math.abs(s.object.position.y - y) < 0.3, `lands ${s.object.position.y} ${y}`);
});
test('the board does not climb', async () => { const s = await simulator('hover', { template: 'tabla' }); s.run(1); const y = s.object.position.y; s.run(3, { lift: 1 }); assert.ok(s.object.position.y < y + 0.5); });
test('the rings of the worm follow the head at their distance and the seat goes with its ring', () => {
  const { definition } = templates.VEHICLE_TEMPLATES.find(t => t.id === 'gusano'), [x, y, z] = definition.size, visual = model.createVehicleModel({ x, y, z }, definition), scene = new THREE.Scene(); scene.add(visual);
  for (let n = 0; n < 1200; n++) { visual.rotation.y += n > 700 ? 0.004 : 0; visual.position.add(new THREE.Vector3(0, 0, -0.1).applyQuaternion(visual.quaternion)); visual.animate(1 / 60, { speed: 6, driven: true, airborne: false }); }
  visual.updateMatrixWorld(true);
  const frame = new THREE.Matrix4(), at = definition.chain.segments.map(s => { assert.ok(visual.anchorMatrix(s.id, frame)); return new THREE.Vector3(0, 0, s.at).applyMatrix4(frame).applyMatrix4(visual.matrixWorld); }); let previous = visual.getWorldPosition(new THREE.Vector3());
  at.forEach((p, i) => { const gap = p.distanceTo(previous), wanted = definition.chain.segments[i].at - (definition.chain.segments[i - 1]?.at ?? 0); assert.ok(Math.abs(gap - wanted) < wanted * 0.25, `ring ${i + 1}: ${gap}`); previous = p; });
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(visual.quaternion), last = at.at(-1).clone().sub(visual.position).normalize(); assert.ok(back.dot(last) < 0.95, 'the tail is still coming through the curve');
});
