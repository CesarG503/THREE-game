import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

let server, VehicleDraft, files, templates, contract, checks, placing, WaterSurfaces, EditorClipboard, track, parts;
before(async () => {
  const store = new Map(); globalThis.localStorage ??= { getItem: k => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: k => void store.delete(k) };
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const load = path => server.ssrLoadModule(path);
  ({ VehicleDraft } = await load('/src/client/ui/vehicles/vehicleDraft.ts')); files = await load('/src/client/ui/vehicles/vehicleFiles.ts'); templates = await load('/src/client/vehicles/vehicleTemplates.ts');
  contract = await load('/server/shared/vehicleContract.ts'); checks = await load('/src/client/ui/vehicles/vehicleChecks.ts'); placing = await load('/src/client/vehicles/vehiclePlacing.ts');
  ({ WaterSurfaces } = await load('/src/client/vehicles/WaterSurfaces.ts')); ({ EditorClipboard } = await load('/src/client/editor/clipboard/EditorClipboard.ts')); track = await load('/src/client/vehicles/TestTrack.ts'); parts = await load('/src/client/vehicles/vehicleParts.ts');
});
after(() => server.close());
const documentOf = id => { const { definition, logic } = templates.freshVehicle(id); return files.documentFrom({ logicProperties: { ...logic, vehicle: definition } }); };
const draftOf = id => new VehicleDraft(documentOf(id), () => {});
const pieceOf = id => files.vehiclePayload(documentOf(id)).objects[0];

test('every template is complete, light, unique and ready to drive', () => {
  const ids = templates.VEHICLE_TEMPLATES.map(t => t.id); assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(new Set(templates.VEHICLE_TEMPLATES.map(t => t.definition.controller)), new Set(contract.VEHICLE_CONTROLLERS));
  for (const { id, definition } of templates.VEHICLE_TEMPLATES) {
    assert.deepEqual(checks.vehicleIssues(definition).map(i => i.text), [], id);
    assert.deepEqual(contract.normalizeVehicle(definition), definition, `${id} is saved as it is`);
    assert.ok(id === 'historica' || definition.seats.some(s => s.id === 'driver') && ['chase', 'mount'].every(kind => definition.cameras.some(c => c.kind === kind)), id);
    assert.ok(track.spotsFor(definition.controller).length >= (definition.controller === "helicopter" ? 2 : 3), `${id} has where to be tried`);
    assert.ok(JSON.stringify(definition).length < contract.VEHICLE_LIMITS.bytes / 2, id);
  }
});
test('changing how it moves keeps how it looks, for every pair of families', () => {
  const makers = { wheeled: 'buggy', motorbike: 'cafe', helicopter: 'helicoptero', boat: 'lancha', plane: 'avioneta' };
  for (const [from, id] of Object.entries(makers)) for (const to of contract.VEHICLE_CONTROLLERS.filter(c => c !== from)) {
    const draft = draftOf(id), before = structuredClone(draft.document), said = draft.describe(to, 'keep');
    draft.setController(to, 'keep'); const now = draft.definition;
    assert.equal(now.controller, to); assert.deepEqual(now.look, before.definition.look, `${from} to ${to}: pieces`); assert.deepEqual(now.size, before.definition.size);
    for (const wheel of before.definition.wheels) { const same = now.wheels.find(w => w.id === wheel.id); if (same) assert.deepEqual([same.style, same.radius, same.color], [wheel.style, wheel.radius, wheel.color]); else assert.ok(said.length, 'a wheel that goes is announced'); }
    assert.deepEqual(contract.vehicleBlockers(now), [], `${from} to ${to}: can be driven at once`);
    draft.undo(); assert.deepEqual(draft.document, before, `${from} to ${to}: undo`); draft.redo(); assert.equal(draft.definition.controller, to);
  }
});
test('what stops a vehicle is told apart from what would only drive badly', () => {
  const levels = change => { const d = structuredClone(templates.freshVehicle('buggy').definition); change(d); return checks.vehicleIssues(d).map(i => i.level); };
  assert.ok(levels(d => { d.wheels.length = 2; }).includes('error')); assert.ok(levels(d => { d.wheels = []; }).includes('error'));
  const heli = structuredClone(templates.freshVehicle('helicoptero').definition); heli.rotors = heli.rotors.filter(r => r.axis !== 'y'); assert.ok(checks.vehicleIssues(heli).some(i => i.level === 'error'));
  const wobbly = levels(d => { d.handling.centerOfMass = [0, 1.4, 0]; }); assert.ok(wobbly.includes('warning') && !wobbly.includes('error'));
});
test('a boat is put afloat, and each family is told where it will not work', () => {
  const boat = pieceOf('lancha'), d = boat.logicProperties.vehicle, sink = placing.boatSink(d); assert.ok(sink > 0 && sink < d.size[1]);
  const game = (water, hit) => ({ vehicleSystem: { water: { heightAt: () => water } }, world: { castRay: (ray, length) => hit?.(ray, length) ?? null } }), at = new THREE.Vector3(0, 1, 0), say = (g, o, p = at) => placing.placeWarnings(g, o, p, 0).join();
  assert.match(say(game(null), boat), /no hay agua/); assert.equal(say(game(0.8), boat), '');
  assert.match(say(game(6), pieceOf('auto')), /bajo el agua/); assert.equal(say(game(null), pieceOf('auto')), '');
  assert.match(say(game(null, r => r.dir.y > 0.9 ? {} : null), pieceOf('helicoptero')), /techo/); assert.match(say(game(null, r => r.dir.z < -0.9 ? {} : null), pieceOf('avioneta')), /por delante/);
  assert.equal(placing.supportBelow(game(2, () => ({ timeOfImpact: 9 })), boat, 0, 3, 0), 2, 'the water holds it, not the bottom');
});
test('a copy stands on what is beside the original, not at the same height', () => {
  const piece = { ...pieceOf('buggy'), uuid: 'a', pos: { x: 0, y: 2.95, z: 0 }, rot: { x: 0, y: 0, z: 0 } }, board = new EditorClipboard();
  board.payload = { objectsData: [piece], hierarchyNodes: [], referencePivot: { ...piece.pos } };
  assert.equal(board.besideOriginal([], () => 2).y, 2.95);
  assert.equal(board.besideOriginal([], (_, x) => x === 0 ? 2 : 0).y.toFixed(2), '0.95', 'off the platform it goes down to the ground');
  const step = board.besideOriginal([], (_, x) => x > 0 ? null : 2); assert.ok(step.x < 0 && step.y === 2.95, 'nothing on one side: the other one');
  assert.equal(board.besideOriginal([], () => null).y, 2.95, 'nothing anywhere: same height, as before');
});
test('water is only where somebody declared it, inside its shape and up to its surface', () => {
  const pool = new THREE.Object3D(); pool.position.set(10, 1, 0); pool.userData = { mapObjectType: 'box', originalScale: { x: 6, y: 2, z: 6 }, logicProperties: { vehicleSurface: 'water' } }; const plain = pool.clone(); plain.position.x = 30; plain.userData = { ...pool.userData, logicProperties: {} };
  new THREE.Group().add(pool, plain); let time = 0; const water = new WaterSurfaces(() => [pool, plain], () => ({ waterHeight: x => x < -50 ? -0.3 : null }), () => time);
  assert.equal(water.heightAt(10, 1.5, 0), 2); assert.equal(water.heightAt(14, 1.5, 0), null); assert.equal(water.heightAt(10, -1, 0), null); assert.equal(water.heightAt(30, 1.5, 0), null); assert.equal(water.heightAt(-60, 0, 0), -0.3);
  pool.position.x = 20; assert.equal(water.heightAt(20, 1.5, 0), 2, 'it moves with the object');
});
