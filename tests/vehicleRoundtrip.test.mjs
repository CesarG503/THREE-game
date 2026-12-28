import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

// What GLTFExporter asks of a browser.
globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); } readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.(); }); } };
let server, F, M, T, R, C;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  [F, M, T, R, C] = await Promise.all(['/src/client/ui/vehicles/vehicleFiles.ts', '/src/client/vehicles/VehicleModel.ts', '/src/client/vehicles/vehicleTemplates.ts', '/src/client/vehicles/vehicleRigs.ts', '/server/shared/vehicleContract.ts'].map((p) => server.ssrLoadModule(p)));
});
after(() => server.close());
const out = async (definition, logic) => { const [x, y, z] = definition.size, visual = M.createVehicleModel({ x, y, z }, definition); return M.readVehicleFile(await F.vehicleGlb(visual, definition.name, { definition, logic })); };
const LOOK = { kind: 'glb', assetId: 'nuevo', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} };

for (const id of ['buggy', 'auto', 'cafe', 'helicoptero', 'lancha', 'avioneta']) test(`${id}: sale como GLB y vuelve idéntico`, async () => {
  const { definition, logic } = T.freshVehicle(id); logic.turbo = { mode: 'recharge' }; logic.vehicleDriver = 'alguien';
  const back = F.readGlbRig(await out(definition, logic));
  assert.ok(back, 'trae su rig'); assert.equal(back.untouched, true, 'nadie lo tocó'); assert.deepEqual(back.document.definition, JSON.parse(JSON.stringify(definition)));
  assert.equal(back.document.logic.maxSpeed, logic.maxSpeed); assert.deepEqual(back.document.logic.turbo, { mode: 'recharge' }); assert.equal(back.document.logic.vehicleDriver, undefined);
});
for (const id of ['buggy', 'auto', 'cafe', 'helicoptero', 'avioneta']) test(`${id}: cambiado en otro programa conserva el rig sobre sus piezas`, async () => {
  const { definition, logic } = T.freshVehicle(id), file = await out(definition, logic); file.traverse((o) => { if (o.isMesh && o.parent?.userData.viperVehicle) o.position.x += 0.2; });
  const back = F.readGlbRig(file); assert.equal(back.untouched, false);
  const tree = M.readModelTree(M.placeModel(file, LOOK)), rig = F.rigOnFile(back.document, LOOK, tree), d = rig.definition;
  assert.deepEqual(rig.lost, []); assert.equal(d.look.kind, 'glb'); assert.deepEqual(d.handling, definition.handling); assert.deepEqual(d.seats, JSON.parse(JSON.stringify(definition.seats))); assert.deepEqual(d.cameras, JSON.parse(JSON.stringify(definition.cameras)));
  d.wheels.forEach((w, i) => { assert.ok(w.node, `rueda ${i}`); assert.deepEqual(w.position, definition.wheels[i].position); const n = tree.find((x) => x.ref === w.node); n.box.max.forEach((v, a) => assert.ok(Math.abs((v + n.box.min[a]) / 2 - w.position[a]) < 0.12, `centro ${a}`)); });
  for (const r of d.rotors ?? []) assert.ok(r.node); assert.deepEqual(C.normalizeVehicle(d), d);
});
test('un GLB de fuera, roto o con datos raros no trae rig', async () => {
  const g = new THREE.Group(); assert.equal(F.readGlbRig(g), null);
  for (const raw of ['{', '{}', 7, 'x'.repeat(500000), JSON.stringify({ definition: { v: 99 } })]) { g.userData.viperVehicle = raw; assert.equal(F.readGlbRig(g), null); }
});
test('el archivo no lleva la dirección del modelo de la cuenta', async () => {
  const { definition, logic } = T.freshVehicle('buggy'), d = C.normalizeVehicle({ ...definition, look: { ...LOOK, assetId: 'secreto-de-mi-cuenta' } }), v = M.createVehicleModel({ x: 1, y: 1, z: 1 }, T.freshVehicle('buggy').definition);
  assert.ok(!Buffer.from(await F.vehicleGlb(v, 'x', { definition: d, logic })).includes('secreto-de-mi-cuenta'));
});

const kit = () => { const root = new THREE.Group(), add = (name, geo, at, parent = root) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); m.name = name; m.position.set(...at); parent.add(m); return m; }; return { root, add }; };
const car = (split) => { const { root, add } = kit(); add('body', new THREE.BoxGeometry(1.7, 0.8, 4), [0, 0.1, 0]); if (split) for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) add('wheel', new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12).rotateZ(Math.PI / 2), [x, -0.35, z]); return root; };
const quick = (root, size, id) => { const tree = M.readModelTree(root), a = R.analyzeModel(tree, size), t = T.freshVehicle(id); return R.rigFrom(a, { name: 'x', size, look: LOOK }, t); };
for (const id of ['historica', 'cafe', 'buggy', 'auto', 'helicoptero', 'lancha', 'avioneta']) test(`rig rápido con ${id}: siempre queda para probar y dice lo que inventó`, () => {
  for (const split of [true, false]) { const r = quick(car(split), [1.85, 1.2, 4], id); assert.deepEqual(C.vehicleBlockers(r.definition), []); assert.deepEqual(C.normalizeVehicle(r.definition), r.definition);
    assert.ok(r.definition.wheels.every((w) => w.node || w.style === 'none'), 'sin ruedas dibujadas encima'); if (!split && id !== 'lancha') assert.ok(r.report.missing.length); assert.equal(r.definition.look.kind, 'glb'); }
});
test('rig rápido: se conduce como la referencia', () => { const r = quick(car(true), [1.85, 1.2, 4], 'buggy'), b = T.freshVehicle('buggy'); assert.equal(r.definition.wheels.filter((w) => w.node).length, 4); assert.equal(r.logic.maxSpeed, b.logic.maxSpeed); assert.equal(r.definition.handling.grip, b.definition.handling.grip); assert.equal(r.definition.profile, b.definition.profile); });
test('otra carrocería: cambia lo que se ve y no cómo se conduce', () => {
  const b = T.freshVehicle('buggy'), tree = M.readModelTree(car(true)), r = R.rebody(b, R.analyzeModel(tree, [1.85, 1.2, 4]), { size: [1.85, 1.2, 4], look: LOOK });
  assert.deepEqual(r.definition.handling, b.definition.handling); assert.deepEqual(r.logic, b.logic); assert.deepEqual(r.definition.seats, b.definition.seats); assert.equal(r.definition.wheels.length, 4); assert.equal(r.definition.look.kind, 'glb'); assert.deepEqual(C.vehicleBlockers(r.definition), []);
});
