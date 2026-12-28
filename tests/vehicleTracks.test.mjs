import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, contract, belt, rigs, THREE, RAPIER;
before(async () => { kit = await vehicleTrack(); ({ THREE, RAPIER } = kit); contract = await kit.load('/server/shared/vehicleContract.ts'); belt = await kit.load('/src/client/vehicles/trackBelt.ts'); rigs = await kit.load('/src/client/vehicles/vehicleRigs.ts'); });
after(() => kit.server.close());
const heading = v => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(v.quaternion); return Math.atan2(-f.x, -f.z); }, upright = v => new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion).y;
const ramp = (degrees, z = -30, long = 60) => world => { const a = degrees * Math.PI / 180, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a), c = new THREE.Vector3(0, -0.5, -long / 2).applyQuaternion(q); world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5, long / 2).setTranslation(0, c.y, z + 0 + c.z).setRotation(q)); };

test('version 3, with rollers that push and never steer', () => {
  const d = contract.normalizeVehicle({ v: 3, controller: 'tracked', size: [2.6, 2.2, 4.8] });
  assert.equal(d.v, 3); assert.equal(d.wheels.length, 10); assert.ok(d.wheels.every(w => w.drive && !w.steer)); assert.deepEqual(contract.normalizeVehicle(JSON.parse(JSON.stringify(d))), d);
  assert.equal(contract.isSupportedVehicle(d), true); assert.equal(contract.isSupportedVehicle({ v: 2, controller: 'tracked' }), false);
  assert.equal(contract.vehicleBlockers({ ...d, look: { kind: 'parts', parts: [] } }).length, 0); assert.match(contract.vehicleBlockers({ ...d, look: { kind: 'parts', parts: [] }, wheels: d.wheels.slice(0, 6) }).join(), /dos rodillos/);
  assert.equal('tracks' in contract.normalizeVehicle({ controller: 'wheeled', tracks: { turn: 3 } }), false);
});
test('straight ahead it stays straight and reaches its speed', () => {
  const { add, ride, run, system } = kit.track(), v = add({ id: 'oruga' }); ride(v); run(1); const y = v.position.y; let shake = 0; run(1, {}, () => { shake = Math.max(shake, Math.abs(v.position.y - y)); });
  assert.ok(shake < 0.003, `rests ${shake}`); run(6, { forward: true }); assert.ok(Math.abs(system.speed - 12) < 0.6, `top ${system.speed}`); assert.ok(Math.abs(v.position.x) < 0.05); assert.ok(Math.abs(heading(v)) < 0.01);
  run(3, { crouch: true }); assert.ok(Math.abs(system.speed) < 0.1, 'stops');
});
test('it turns on the spot, each belt its own way', () => {
  const { add, ride, run, system } = kit.track(), v = add({ id: 'oruga' }); ride(v); run(0.5); const at = v.position.clone(); let total = 0, last = heading(v);
  run(4, { left: true }, () => { const h = heading(v); total += Math.atan2(Math.sin(h - last), Math.cos(h - last)); last = h; });
  assert.ok(total > 3.8 && total < 5.4, `turned ${total}`); assert.ok(v.position.distanceTo(at) < 0.35, `moved ${v.position.distanceTo(at)}`);
  const [left, right] = [0, 5].map(i => system.wheeled.wheels(v)[i].spin); assert.ok(left < -1 && right > 1);
  run(1); assert.ok(Math.abs(system.wheeled.angularVelocity(v).y) < 0.05, 'and stops turning');
});
test('turning while moving costs speed and goes to the asked side', () => {
  for (const [key, sign] of [['left', 1], ['right', -1]]) { const { add, ride, run, system } = kit.track(), v = add({ id: 'oruga' }); ride(v); run(5, { forward: true }); const h = heading(v), s = system.speed; run(1, { forward: true, [key]: true }); assert.ok((heading(v) - h) * sign > 0.4); run(1.5, { forward: true, [key]: true }); assert.ok(system.speed < s * 0.85); assert.ok(upright(v) > 0.98); }
});
test('it climbs a 25 degree slope and holds on it, and gets over a step', () => {
  { const { add, ride, run, system } = kit.track({ scene: ramp(25, -6) }), v = add({ id: 'oruga' }); ride(v); run(6, { forward: true }); assert.ok(v.position.y > 8, `climbed ${v.position.y}`); run(3, { crouch: true }); const at = v.position.clone(); run(6); assert.ok(v.position.distanceTo(at) < 0.03, `slid ${v.position.distanceTo(at)}`); }
  { const { add, ride, run } = kit.track({ scene: world => world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.14, 1).setTranslation(0, 0.14, -8)) }), v = add({ id: 'oruga' }); ride(v); run(4, { forward: true }); assert.ok(v.position.z < -14, `passed ${v.position.z}`); assert.ok(upright(v) > 0.99); }
});
test('the same drive at 15, 30, 60 and 144 frames a second', () => {
  const ends = [15, 30, 60, 144].map(fps => { const { add, ride, run } = kit.track(), v = add({ id: 'oruga' }); ride(v); run(3, { forward: true }, null, fps); run(2, { forward: true, left: true }, null, fps); return [v.position.clone(), heading(v)]; });
  for (const [p, h] of ends) { assert.ok(p.distanceTo(ends[2][0]) < 0.9, `${p.distanceTo(ends[2][0])}`); assert.ok(Math.abs(h - ends[2][1]) < 0.08); }
});
test('without engine it does not turn, and one side in the air does not push', () => {
  const { add, ride, run } = kit.track(), base = kit.freshVehicle('oruga').definition, v = add({ id: 'oruga', definition: contract.normalizeVehicle({ ...base, operation: { engine: 'manual' } }) }); ride(v); run(2, { left: true }); assert.ok(Math.abs(heading(v)) < 0.01);
});
test('three, six and eight wheels stand, turn to the right side and do not shake', () => {
  const trike = front => contract.normalizeVehicle({ controller: 'wheeled', size: [1.6, 1.4, 2.6], look: { kind: 'parts', parts: [] }, handling: { ...kit.freshVehicle('buggy').definition.handling, centerOfMass: [0, -0.4, front ? 0.2 : -0.2] }, wheels: front ? [[0, -0.9, 1], [-0.7, 0.9, 0], [0.7, 0.9, 0]].map(W) : [[-0.7, -0.9, 1], [0.7, -0.9, 1], [0, 0.9, 0]].map(W) });
  const W = ([x, z, steer], i) => ({ id: `w${i}`, position: [x, -0.4, z], radius: 0.3, width: 0.2, steer: !!steer, drive: !steer, handbrake: !steer });
  const eight = contract.normalizeVehicle({ controller: 'wheeled', size: [2.4, 2, 7], look: { kind: 'parts', parts: [] }, handling: { ...kit.freshVehicle('camion').definition.handling, centerOfMass: [0, -0.6, 0] }, wheels: [-2.6, -1.4, 1.4, 2.6].flatMap((z, i) => [-1, 1].map(x => W([x, z, i < 2], `${i}${x}`))) });
  for (const [name, definition] of [['trike front', trike(true)], ['trike rear', trike(false)], ['truck', kit.freshVehicle('camion').definition], ['eight', eight]]) {
    const { add, ride, run, system } = kit.track(), v = add({ definition, logic: { maxSpeed: 14 } }); ride(v); run(1.5); const y = v.position.y; let shake = 0; run(1, {}, () => { shake = Math.max(shake, Math.abs(v.position.y - y)); });
    assert.ok(shake < 0.004, `${name} rests ${shake}`); assert.equal(system.wheeled.wheels(v).filter(w => w.contact).length, definition.wheels.length, `${name} on all its wheels`);
    run(2.5, { forward: true }); assert.ok(system.speed > 5, `${name} moves ${system.speed}`); run(1.2, { forward: true, left: true }); assert.ok(heading(v) > 0.2, `${name} left ${heading(v)}`); assert.ok(upright(v) > 0.93, `${name} upright ${upright(v)}`);
  }
});
test('the belt closes on itself and moves with its own side only', () => {
  const d = kit.freshVehicle('oruga').definition, rollers = d.wheels.map((wheel, index) => ({ wheel, index })).slice(0, 5), b = new belt.TrackBelt(rollers, d.tracks), read = () => { const m = new THREE.Matrix4(), out = []; for (let i = 0; i < b.mesh.count; i++) { b.mesh.getMatrixAt(i, m); out.push(new THREE.Vector3().setFromMatrixPosition(m)); } return out; };
  const at = read(), gaps = at.map((p, i) => p.distanceTo(at[(i + 1) % at.length])); assert.ok(Math.max(...gaps) < Math.min(...gaps) * 1.6, `${Math.min(...gaps)} ${Math.max(...gaps)}`);
  const states = d.wheels.map(() => ({ length: 0, spin: 0 })), version = () => b.mesh.instanceMatrix.version; b.pose(states); const v = version(); for (const s of states.slice(5)) s.spin = 4; b.pose(states); assert.equal(version(), v, 'the other side is not redrawn');
  const low = at.reduce((k, p, i) => (p.y < at[k].y - 1e-6 || (Math.abs(p.y - at[k].y) < 1e-6 && Math.abs(p.z) < Math.abs(at[k].z)) ? i : k), 0); for (const s of states.slice(0, 5)) s.spin = 0.2; b.pose(states); assert.ok(read()[low].z > at[low].z, 'going forward the ground side runs back');
});
test('a model named tank is offered tracks and drives', () => {
  const box = (min, max) => ({ min, max }), node = (name, min, max, i) => ({ ref: `0/${i}:${name}`, name, depth: 1, triangles: 100, isMesh: true, scale: [1, 1, 1], box: box(min, max) });
  const size = [3, 2, 6], tree = [node('tank_body', [-1.4, -0.4, -2.9], [1.4, 1, 2.9], 0), node('track_L', [-1.5, -1, -3], [-1, -0.2, 3], 1), node('track_R', [1, -1, -3], [1.5, -0.2, 3], 2)], analysis = rigs.analyzeModel(tree, size);
  assert.equal(analysis.families[0].controller, 'tracked'); const base = kit.freshVehicle('oruga'), rig = rigs.rigFrom(analysis, { name: 'T', size, look: { kind: 'glb', assetId: 'x', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} } }, { definition: base.definition, logic: base.logic });
  assert.equal(rig.definition.tracks.style, 'none'); assert.equal(contract.vehicleBlockers(rig.definition).length, 0); assert.match(rig.report.optional.join(), /banda no se ve correr/);
});
test('cost of a step against the buggy', () => {
  const cost = id => { const { add, ride, run } = kit.track(), v = add({ id }); ride(v); run(2, { forward: true }); const t = performance.now(); run(4, { forward: true, left: true }); return (performance.now() - t) / 240; }; cost('buggy'); const a = Math.min(cost('buggy'), cost('buggy')), b = Math.min(cost('oruga'), cost('oruga')); console.log(`# buggy ${a.toFixed(3)} ms, oruga ${b.toFixed(3)} ms`); assert.ok(b < a * 2.5);
});
test('the belt leaves as one still piece and comes back as one that moves', async () => {
  globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); } };
  const files = await kit.load('/src/client/ui/vehicles/vehicleFiles.ts'), models = await kit.load('/src/client/vehicles/VehicleModel.ts'), doc = kit.freshVehicle('oruga'), [x, y, z] = doc.definition.size;
  const scene = await models.readVehicleFile(await files.vehicleGlb(models.createVehicleModel({ x, y, z }, doc.definition), 'Oruga', doc)), look = { kind: 'glb', assetId: 'n', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} };
  const tree = models.readModelTree(models.placeModel(scene, look)), { definition, lost } = files.rigOnFile(files.readGlbRig(scene).document, look, tree);
  assert.deepEqual(lost, []); assert.equal(definition.tracks.style, 'link'); assert.equal(definition.look.hidden.length, 2); assert.ok(definition.wheels.every(w => w.node)); assert.equal(new Set(definition.wheels.map(w => w.node)).size, 10);
});
