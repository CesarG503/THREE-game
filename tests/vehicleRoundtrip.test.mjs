import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
const rewrite = async (scene) => M.readVehicleFile(await new GLTFExporter().parseAsync(scene, { binary: true }));
const treeRig = (scene) => F.rigOnFile(F.readGlbRig(scene).document, LOOK, M.readModelTree(M.placeModel(scene, LOOK)));

for (const id of ['buggy', 'auto', 'cafe', 'helicoptero', 'lancha', 'avioneta', 'oruga', 'camion']) test(`${id}: tres viajes conservan valores e identidades`, async () => {
  const original = T.freshVehicle(id); let doc = original, previous;
  for (let trip = 0; trip < 3; trip++) {
    const scene = await out(doc.definition, doc.logic), back = F.readGlbRig(scene);
    assert.ok(back?.untouched); assert.deepEqual(back.document.definition, JSON.parse(JSON.stringify(original.definition)));
    const { vehicle: _vehicle, ...expectedLogic } = F.vehicleProperties(original); assert.deepEqual(back.document.logic, JSON.parse(JSON.stringify(expectedLogic)));
    const rig = treeRig(scene), tree = M.readModelTree(M.placeModel(scene, LOOK));
    assert.deepEqual(rig.lost, []);
    const refs = [rig.definition.wheels, rig.definition.doors ?? [], rig.definition.rotors ?? []].flat().map((p) => [p.id, p.node]);
    if (previous) assert.deepEqual(refs, previous); previous = refs;
    const placed = M.placeModel(scene, LOOK); for (const [, ref] of refs) assert.ok(M.findNode(placed, ref));
    for (const [type, parts] of [['wheel', rig.definition.wheels], ['door', rig.definition.doors ?? []], ['rotor', rig.definition.rotors ?? []]])
      for (const part of parts) { assert.ok(part.node, `${type} ${part.id}`); assert.ok(tree.find((n) => n.ref === part.node)?.name.startsWith(`viper_${type}_`)); }
    for (const ref of Object.keys(rig.definition.look.signals ?? {})) assert.ok(tree.some((n) => n.ref === ref && n.name.startsWith('viper_lamp_')));
    if (rig.definition.look.steering) assert.ok(tree.some((n) => n.ref === rig.definition.look.steering && n.name.startsWith('viper_steering_')));
    doc = back.document;
  }
});

for (const change of ['color', 'move', 'rename', 'child extras', 'drop extras', 'duplicate', 'blender suffix', 'rotate wrapper', 'scale wrapper', 'join']) test(`edición externa: ${change}`, async () => {
  const { definition, logic } = T.freshVehicle('buggy'); let scene = await out(definition, logic); const nodes = []; scene.traverse((n) => nodes.push(n));
  const mesh = nodes.find((n) => n.isMesh), wheel = nodes.find((n) => n.name.startsWith('viper_wheel_'));
  if (change === 'color') mesh.material.color.set('#ff00ff');
  if (change === 'move') mesh.position.x += 0.3;
  if (change === 'rename') mesh.name = 'otro nombre';
  if (change === 'child extras') { const holder = nodes.find((n) => n.userData.viperVehicle); mesh.userData.viperVehicle = holder.userData.viperVehicle; delete holder.userData.viperVehicle; }
  if (change === 'drop extras') for (const n of nodes) delete n.userData.viperVehicle;
  if (change === 'duplicate') wheel.parent.add(wheel.clone());
  if (change === 'blender suffix') wheel.name += '.001';
  if (change.endsWith('wrapper')) { const wrapper = new THREE.Group(); if (change.startsWith('rotate')) wrapper.rotation.x = Math.PI / 2; else { wrapper.scale.setScalar(0.01); scene.scale.setScalar(100); } wrapper.add(scene); scene = wrapper; }
  if (change === 'join') { scene.updateMatrixWorld(true); const meshes = nodes.filter((n) => n.isMesh), geometries = meshes.map((n) => { const g = n.geometry.toNonIndexed(); for (const attr of Object.keys(g.attributes)) if (attr !== 'position') g.deleteAttribute(attr); return g.applyMatrix4(n.matrixWorld); }); const joined = new THREE.Mesh(mergeGeometries(geometries), new THREE.MeshBasicMaterial()); for (const n of nodes.filter((n) => n.name.startsWith('viper_wheel_'))) n.removeFromParent(); for (const n of meshes) n.removeFromParent(); scene.add(joined); }
  scene = await rewrite(scene); const back = F.readGlbRig(scene);
  if (change.endsWith('wrapper')) { const box = new THREE.Box3().setFromObject(scene), center = box.getCenter(new THREE.Vector3()).length(), extent = Math.max(...box.getSize(new THREE.Vector3()).toArray()), expected = Math.max(...definition.size); console.log(`umbral ${change}: esperado=${expected.toFixed(3)} medido=${extent.toFixed(3)} centro=${center.toFixed(3)} aceptado=${Math.abs(expected - extent) < 1.2 && center < 1.5}`); }
  if (change === 'drop extras') return assert.equal(back, null);
  assert.ok(back);
  if (['color', 'move', 'rotate wrapper', 'join'].includes(change)) assert.equal(back.untouched, false);
  const rig = treeRig(scene);
  if (['duplicate', 'join'].includes(change)) assert.ok(rig.lost.some((s) => s.includes('rueda')));
  else assert.deepEqual(rig.lost, []);
});

for (const [id, kind, word] of [['buggy', 'wheel', 'rueda'], ['helicoptero', 'rotor', 'rotor'], ['auto', 'door', 'puerta']]) test(`quitar ${word} lo informa`, async () => {
  const { definition, logic } = T.freshVehicle(id); let scene = await out(definition, logic); let target; scene.traverse((n) => { if (!target && n.name.startsWith(`viper_${kind}_`)) target = n; });
  assert.ok(target); target.removeFromParent(); scene = await rewrite(scene);
  assert.ok(treeRig(scene).lost.some((s) => s.includes(word)));
});

test('ids distintos, Unicode, vacíos, largos y nombres antiguos', () => {
  const base = T.freshVehicle('buggy'), ids = ['a.b', 'a_b', 'a_2eb', '', 'é雪', 'x'.repeat(80)];
  const definition = C.normalizeVehicle({ ...base.definition, wheels: ids.map((id, i) => ({ ...base.definition.wheels[i % 4], id })) });
  const encoded = (id) => Array.from({ length: id.length }, (_, i) => id.charCodeAt(i).toString(16).padStart(4, '0')).join('');
  for (const legacy of [false, true]) {
    const tree = definition.wheels.map((w, i) => ({ ref: `ref${i}`, name: legacy ? `viper_wheel_${w.id.replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`)}` : `viper_wheel_v2_${encoded(w.id)}` }));
    const rig = F.rigOnFile({ ...base, definition }, LOOK, tree);
    for (let i = 0; i < ids.length; i++) { if (legacy && [0, 2].includes(i)) assert.equal(rig.definition.wheels[i].node, undefined); else assert.equal(rig.definition.wheels[i].node, `ref${i}`); }
  }
});
test('extras hostiles no contaminan prototipos', () => {
  const g = new THREE.Group(), base = T.freshVehicle('buggy');
  for (const raw of ['null', '[]', '{"definition":7}', JSON.stringify({ definition: base.definition, logic: [] }), JSON.stringify({ definition: { ...base.definition, v: 99 }, logic: {} }), '{"definition":{"v":NaN}}', 'x'.repeat(400001)]) { g.userData.viperVehicle = raw; assert.doesNotThrow(() => F.readGlbRig(g)); assert.equal(F.readGlbRig(g), null); }
  g.userData.viperVehicle = JSON.stringify({ definition: base.definition, logic: JSON.parse('{"__proto__":{"contaminado":true}}') });
  assert.doesNotThrow(() => F.readGlbRig(g)); assert.equal({}.contaminado, undefined);
});
test('exportar libera copias sin liberar recursos del vehículo', async () => {
  const visual = new THREE.Group(), geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardMaterial(), mesh = new THREE.InstancedMesh(geometry, material, 1); mesh.setColorAt(0, new THREE.Color('red')); visual.add(mesh); visual.wheelObjects = [];
  const made = [], disposed = [], gc = THREE.BufferGeometry.prototype.clone, mc = THREE.Material.prototype.clone;
  THREE.BufferGeometry.prototype.clone = function () { const x = gc.call(this); made.push(x); x.addEventListener('dispose', () => disposed.push(x)); return x; };
  THREE.Material.prototype.clone = function () { const x = mc.call(this); made.push(x); x.addEventListener('dispose', () => disposed.push(x)); return x; };
  geometry.addEventListener('dispose', () => disposed.push(geometry)); material.addEventListener('dispose', () => disposed.push(material));
  try { await F.vehicleGlb(visual, 'recurso'); } finally { THREE.BufferGeometry.prototype.clone = gc; THREE.Material.prototype.clone = mc; }
  assert.ok(made.length >= 2); for (const x of made) assert.ok(disposed.includes(x)); assert.ok(!disposed.includes(geometry) && !disposed.includes(material));
});

for (const id of ['buggy', 'auto', 'cafe', 'helicoptero', 'lancha', 'avioneta', 'oruga', 'camion']) test(`${id}: sale como GLB y vuelve idéntico`, async () => {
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

// Bodies with their wheels in one piece, the way many downloaded cars come.
const joined = (stretch = 1) => { const wheels = []; for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) wheels.push(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16).rotateZ(Math.PI / 2).translate(x, -0.25, z * stretch)); const root = new THREE.Group(), mesh = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(1.7, 0.7, 4).translate(0, 0.25, 0), ...wheels]), new THREE.MeshBasicMaterial()); mesh.name = 'todo'; root.add(mesh); return root; };
const read = (root, size) => { const analysis = R.analyzeModel(M.readModelTree(root), size); analysis.fused = M.wheelsInBody(root, size, new Set(analysis.wheels.map((w) => w.node))); return analysis; }, SIZE = [1.85, 1.2, 4];
test('ruedas pegadas a la carrocería: se reconocen, y ni una caja ni unas ruedas separadas pasan por ellas', () => {
  const found = M.wheelsInBody(joined(), SIZE, new Set()); assert.ok(found && Math.abs(found.front + 1.3) < 0.15 && Math.abs(found.rear - 1.3) < 0.15);
  assert.equal(M.wheelsInBody(car(false), [1.7, 0.8, 4], new Set()), null); assert.equal(read(car(true), SIZE).fused, null);
});
test('el informe separa lo reconocido, lo que hay que revisar, lo incompatible y lo opcional', () => {
  const rig = (root, id, size = SIZE) => R.rigFrom(read(root, size), { name: 'x', size, look: LOOK }, T.freshVehicle(id)).report;
  const good = rig(car(true), 'auto'); assert.deepEqual(good.clash, []); assert.ok(good.found.some((t) => t.includes('4 ruedas'))); assert.ok(good.check.some((n) => n.go?.kind === 'seat')); assert.ok(good.optional.length);
  assert.ok(rig(joined(), 'auto').clash.some((n) => n.text.includes('pegadas'))); assert.ok(rig(car(true), 'historica').clash.some((n) => n.text.includes('otra clase')));
  for (const n of [...good.check, ...rig(joined(), 'auto').missing]) assert.ok(!n.go || n.go.id);
});
test('otra carrocería con ruedas pegadas no muestra dos juegos y avisa si no coinciden', () => {
  const b = T.freshVehicle('buggy'), r = R.rebody(b, read(joined(0.6), SIZE), { size: SIZE, look: LOOK });
  assert.ok(r.definition.wheels.every((w) => w.style === 'none')); assert.ok(r.report.clash.length); assert.ok(r.report.check.some((n) => n.go?.kind === 'wheel')); assert.deepEqual(r.definition.handling, b.definition.handling); assert.deepEqual(C.vehicleBlockers(r.definition), []);
  const thin = R.rebody(b, read(car(true), SIZE), { size: [0.5, 1.2, 4], look: LOOK }); assert.ok(thin.report.check.some((n) => n.go?.kind === 'chassis'));
});
const wrapped = async (id, change) => { const v = T.freshVehicle(id), scene = await out(v.definition, v.logic), outer = new THREE.Group(); change(outer, scene); outer.add(scene); return { v, scene: await rewrite(outer) }; };
for (const id of ['buggy', 'auto', 'cafe', 'helicoptero', 'avioneta']) for (const [name, change] of Object.entries({ girado: (o) => { o.rotation.y = Math.PI / 2; }, acostado: (o) => { o.rotation.x = Math.PI / 2; }, 'en centímetros': (o) => { o.scale.setScalar(100); }, 'con otro origen': (o) => { o.position.set(1, 0.6, 0); }, 'al revés': (o) => { o.rotation.y = Math.PI; } })) test(`${id} vuelve ${name}: el rig cae sobre sus piezas`, async () => {
  const { v, scene } = await wrapped(id, change), { document } = F.readGlbRig(scene), look = F.placeOnRig(scene, document); assert.ok(look);
  const tree = M.readModelTree(M.placeModel(scene, look)), rig = F.rigOnFile(document, look, tree); assert.deepEqual(rig.lost, []);
  for (const w of rig.definition.wheels) { const { min, max } = tree.find((n) => n.ref === w.node).box; assert.ok(Math.hypot(...min.map((x, i) => (x + max[i]) / 2 - w.position[i])) < 0.13, `${w.id}`); }
  assert.deepEqual(rig.definition.handling, v.definition.handling);
});
test('una rueda movida en otro programa mueve su rig, y las demás no', async () => {
  const v = T.freshVehicle('buggy'), scene = await out(v.definition, v.logic); let wheel; scene.traverse((n) => { if (!wheel && n.name.startsWith('viper_wheel_')) wheel = n; }); wheel.position.z -= 0.3;
  const back = await rewrite(scene), { document } = F.readGlbRig(back), look = F.placeOnRig(back, document), tree = M.readModelTree(M.placeModel(back, look)), rig = F.rigOnFile(document, look, tree), before = structuredClone(rig.definition.wheels);
  assert.equal(F.followPieces(rig.definition, tree), 1); assert.equal(rig.definition.wheels.filter((w, i) => Math.abs(w.position[2] - before[i].position[2]) > 0.2).length, 1);
});
test('un modelo que ya no se parece no se acepta como el mismo', async () => { const v = T.freshVehicle('buggy'), scene = await out(v.definition, v.logic), { document } = F.readGlbRig(scene), other = new THREE.Group(); other.add(new THREE.Mesh(new THREE.BoxGeometry(1, 6, 1), new THREE.MeshBasicMaterial())); assert.equal(F.placeOnRig(other, document), null); });

test('luces repetidas, agujas y luces dentro de una puerta vuelven del archivo', async () => {
  const v = T.freshVehicle('buggy'), d = v.definition, piece = (id, extra) => ({ id, shape: 'box', position: [0, 0, 0], rotation: [0, 0, 0], size: [0.2, 0.1, 0.05], color: '#ffaa00', finish: 'paint', ...extra });
  d.doors = [{ id: 'puerta', hinge: [0.8, 0, -0.4], axis: 'y', angle: 60 }]; d.lights = [{ id: 'faro', signal: 'head', position: [0.5, 0, -1.4], yaw: 0, pitch: -5, color: '#ffffff', intensity: 80, range: 40, angle: 30 }];
  d.links = [{ id: 'aguja', source: 'speed', motion: 'turn', axis: 'z', pivot: [0.2, 0.4, -0.3], from: 120, to: -120 }];
  d.look = { kind: 'parts', parts: [...d.look.parts.filter((p) => !p.signal), piece('i1', { position: [-0.6, 0, -1.4], signal: 'left' }), piece('i2', { position: [-0.6, 0, 1.4], signal: 'left' }), piece('d1', { position: [0.6, 0, -1.4], signal: 'right' }), piece('hoja', { position: [0.8, 0, 0], follows: 'puerta' }), piece('cortesia', { position: [0.8, 0.2, 0], follows: 'puerta', signal: 'cabin' }), piece('puntero', { position: [0.2, 0.45, -0.3], follows: 'aguja' })] };
  const scene = await out(d, v.logic), { definition: back, lost } = treeRig(scene); assert.deepEqual(lost, []);
  const got = Object.values(back.look.signals).sort(); assert.deepEqual([...new Set(got)], ['cabin', 'left', 'right']); assert.deepEqual(back.lights, d.lights);
  assert.ok(back.links[0].node.includes('viper_link')); assert.ok(back.doors[0].node.includes('viper_door'));
  const [x, y, z] = back.size, again = M.createVehicleModel({ x, y, z }, back, () => scene), second = M.readVehicleFile && scene; assert.ok(again && second);
  const door = M.readModelTree(M.placeModel(scene, LOOK)).find((n) => n.name.startsWith('viper_door')), lamp = Object.entries(back.look.signals).find(([, s]) => s === 'cabin')[0];
  assert.ok(lamp.startsWith(door.ref.split(':')[0] + '/'), 'la luz sigue dentro de su puerta');
});
