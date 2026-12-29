import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, partGeometry, buildParts, partAt, wheelGeometry, model, templates;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ partGeometry, buildParts, partAt, wheelGeometry } = await server.ssrLoadModule('/src/client/vehicles/vehicleParts.ts'));
  model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
  templates = (await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts')).VEHICLE_TEMPLATES;
});
after(() => server.close());


const shapes = ['box', 'cylinder', 'wedge', 'sphere', 'tube', 'panel', 'profile', 'lathe'];
const part = (shape, mirror = false) => ({ id: shape, shape, position: [0.8, 0, 0], rotation: [12, 20, 8], size: [0.4, 0.6, 0.8], color: '#abc123', finish: 'paint', mirror, ...(shape === 'profile' ? { points: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] } : {}), ...(shape === 'lathe' ? { points: [[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]] } : {}) });
function volume(g) {
  const p = g.getAttribute('position'); let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i), bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1), cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
    sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return sum / 6;
}
for (const shape of shapes) for (const mirror of [false, true]) test(`${shape} finite and outward, mirror=${mirror}`, () => {
  const g = partGeometry(part(shape, mirror));
  for (const name of ['position', 'normal']) assert.ok([...g.getAttribute(name).array].every(Number.isFinite));
  assert.ok(volume(g) > 0, `signed volume ${volume(g)}`); g.dispose();
});
test('picking ranges follow merged triangles', () => {
  const meshes = buildParts([part('box'), part('sphere', true)]);
  assert.equal(meshes.length, 1);
  for (const range of meshes[0].userData.ranges) {
    assert.equal(partAt(meshes[0], range.start), range.partId);
    assert.equal(partAt(meshes[0], range.start + range.count - 1), range.partId);
  }
  assert.equal(partAt(meshes[0], -1), undefined); meshes[0].geometry.dispose();
});
for (const style of ['road', 'offroad', 'moto']) test(`${style} wheel triangle budget`, () => {
  const g = wheelGeometry(style, 0.4, 0.25);
  const triangles = g.getAttribute('position').count / 3;
  console.log(`${style}: ${triangles} triangles`); assert.ok(triangles < 700); g.dispose();
});

test('two equal vehicles share their geometry and move their wheels apart', () => {
  const { definition } = templates.find(t => t.id === 'buggy'), [x, y, z] = definition.size;
  const [a, b] = [0, 1].map(() => model.createVehicleModel({ x, y, z }, structuredClone(definition)));
  const geometries = v => { const all = new Set(); v.traverse(n => n.isMesh && !n.isInstancedMesh && all.add(n.geometry)); return all; };
  assert.deepEqual([...geometries(a)], [...geometries(b)]);
  const rest = b.wheelObjects[0].position.y;
  a.poseWheels(definition.wheels.map(() => ({ length: 0.2, spin: 1, steer: 0.3 })), 1);
  assert.notEqual(a.wheelObjects[0].position.y, rest); assert.equal(b.wheelObjects[0].position.y, rest);
});
test('the native vehicles are light to draw', t => {
  for (const { id, definition } of templates.filter(t => t.definition.look.kind === 'parts')) {
    const [x, y, z] = definition.size, visual = model.createVehicleModel({ x, y, z }, definition); let calls = 0, triangles = 0;
    visual.traverse(n => { if (!n.isMesh) return; calls++; triangles += (n.geometry.index?.count ?? n.geometry.getAttribute('position').count) / 3 * (n.isInstancedMesh ? n.count : 1); });
    t.diagnostic(`${id}: ${definition.look.parts.length} parts, ${calls} draws, ${Math.round(triangles)} triangles`);
    // The reference cabin has four doors, dials, pedals and switches that move on their own, and a lit strip that travels with each front door.
    // The heavy ones have a furnished cabin too, and the worm is fifty metres of rings that bend one by one.
    const [draws, most] = { auto: [44, 13000], oruga: [18, 11000], camion: [21, 11500], gusano: [31, 14000] }[id] ?? [16, 9000];
    assert.ok(calls <= draws && triangles < most, `${id} ${calls} ${triangles}`);
  }
});
test('wheels of a file: names win over other round pieces, and shape is enough without names', () => {
  const file = names => { const root = new THREE.Group();
    const add = (name, r, w, at) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2)); m.name = name; m.position.set(...at); root.add(m); };
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 2)); body.name = 'body'; body.position.y = 0.2; root.add(body);
    add(names ? 'FrontWheel' : 'a', 0.3, 0.1, [0, -0.3, -0.7]); add(names ? 'RearWheel' : 'b', 0.3, 0.1, [0, -0.3, 0.7]); if (names) add('Disc', 0.2, 0.05, [0.1, -0.05, -0.5]);
    return model.suggestRig(model.readModelTree(root), [0.4, 1, 2]); };
  for (const names of [true, false]) { const { wheels } = file(names); assert.equal(wheels.length, 2); assert.deepEqual(wheels.map(w => w.steer).sort(), [false, true]); assert.ok(wheels.every(w => Math.abs(w.radius - 0.3) < 0.01)); }
});
test('the historical motorcycle is drawn with three meshes that fill the same space', async () => {
  const { joinMotorbike } = await server.ssrLoadModule('/src/client/vehicles/MotorbikeModel.ts');
  const build = (materials) => {
    const root = new THREE.Group(), holders = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    ['MotorBike_22', 'RearWheel_32', 'FrontWheel_42'].forEach((name, i) => { holders[i].name = name; holders[i].position.set(0, i * 0.2, i - 1); root.add(holders[i]); });
    holders.forEach((holder, h) => { for (let i = 0; i < 4; i++) { const between = new THREE.Group(); between.rotation.set(0.3 * i, 0.2, 0); between.position.x = i * 0.1; between.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.4 + h), materials[i % materials.length])); holder.add(between); } });
    return root;
  };
  const meshes = (root) => { const list = []; root.traverse((n) => { if (n.isMesh) list.push(n); }); return list; };
  const paint = new THREE.MeshStandardMaterial(), before = build([paint]), box = new THREE.Box3().setFromObject(before, true), joined = joinMotorbike(before), after = new THREE.Box3().setFromObject(joined, true);
  assert.equal(meshes(joined).length, 3);
  assert.ok(box.min.distanceTo(after.min) < 1e-5 && box.max.distanceTo(after.max) < 1e-5);
  assert.ok(joined.children.some((n) => /^FrontWheel/.test(n.name) && n.children.some((c) => c.isMesh)));
  assert.equal(meshes(joinMotorbike(build([paint, new THREE.MeshStandardMaterial()]))).length, 12, 'mixed materials stay as they are');
});
