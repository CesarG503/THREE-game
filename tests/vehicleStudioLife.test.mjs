import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, R, D, T, C;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); [R, D, T, C] = await Promise.all(['/src/client/ui/vehicles/pieceRoles.ts', '/src/client/ui/vehicles/vehicleDraft.ts', '/src/client/vehicles/vehicleTemplates.ts', '/server/shared/vehicleContract.ts'].map(p => server.ssrLoadModule(p))); });
after(() => server.close());
const values = (d, logic) => R.roleGroups(d, logic).flatMap(g => g.items.map(i => i.value));
const glb = (over = {}) => C.normalizeVehicle({ ...T.freshVehicle('buggy').definition, doors: [], lights: [], links: [], look: { kind: 'glb', assetId: 'x', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }, ...over });
const box = (id, min, max) => ({ id, min, max });

test('only what each vehicle can do is offered', () => {
  const buggy = T.freshVehicle('buggy'), heli = T.freshVehicle('helicoptero'), boat = T.freshVehicle('lancha');
  assert.ok(!values(buggy.definition, buggy.logic).includes('wheel'), 'a piece of VIPER is not a wheel'); assert.ok(values(glb(), {}).includes('wheel'));
  assert.ok(!values(glb(), {}).includes('link:turbo')); assert.ok(!values(glb(), {}).includes('signal:turbo')); assert.ok(values(glb(), { turbo: {} }).includes('link:turbo'));
  assert.ok(!values(glb(), {}).includes('link:altitude')); assert.ok(values(heli.definition, heli.logic).includes('link:altitude')); assert.ok(!values(boat.definition, boat.logic).includes('signal:brake')); assert.ok(!values(glb(), {}).includes('link:durability'));
});
test('a needle, a pedal, a lamp and a lid work with what they are given', () => {
  const d = glb();
  R.setRole(d, [box('needle', [0.1, 0.2, -0.51], [0.12, 0.3, -0.5])], 'link:speed'); const [needle] = d.links; assert.deepEqual([needle.axis, needle.from, needle.to, needle.node], ['z', 120, -120, 'needle']); assert.equal(needle.pivot[1], 0.2, 'around its lower end');
  R.setRole(d, [box('pedal', [0, 0, 0], [0.1, 0.05, 0.1])], 'link:brake'); assert.equal(d.links[1].axis, 'x'); assert.equal(d.links[1].to, -20);
  R.setRole(d, [box('lampL', [-0.9, 0, -2], [-0.6, 0.2, -1.9]), box('lampR', [0.6, 0, -2], [0.9, 0.2, -1.9])], 'signal:head'); assert.equal(d.lights.length, 2); assert.ok(d.lights.every(l => l.position[2] < -2 && l.yaw === 0));
  R.setRole(d, [box('hood', [-0.7, 0.4, -1.8], [0.7, 0.45, -0.8])], 'door'); assert.deepEqual([d.doors[0].axis, d.doors[0].angle], ['x', 70]);
  assert.deepEqual(C.normalizeVehicle(JSON.parse(JSON.stringify(d))), C.normalizeVehicle(d)); for (const [id, role] of [['needle', 'link:speed'], ['pedal', 'link:brake'], ['lampL', 'signal:head'], ['hood', 'door']]) assert.equal(R.roleOf(d, id), role);
  R.setRole(d, [box('lampL', [0, 0, 0], [1, 1, 1])], 'signal:tail'); assert.equal(d.lights.length, 1, 'the beam of a headlight goes with it');
  for (const id of ['needle', 'pedal', 'lampL', 'lampR', 'hood']) R.clearRole(d, [id]); assert.deepEqual(['lights', 'links', 'doors'].filter(k => d[k]?.length), []); assert.equal(d.look.signals, undefined);
});
test('pieces of VIPER: several share one link, and nothing is left behind when they go', () => {
  const draft = new D.VehicleDraft(T.freshVehicle('auto'), () => {}), ids = [draft.addPart('box', [0, 0.5, 0]), draft.addPart('box', [0.1, 0.5, 0])], count = draft.definition.links?.length ?? 0;
  draft.edit(d => { R.setRole(d.definition, D && d.definition.look.parts.filter(p => ids.includes(p.id)).map(R.partPiece), 'link:fuel'); }); assert.equal(draft.definition.links.length, count + 1); assert.equal(R.roleOf(draft.definition, ids[1]), 'link:fuel');
  draft.removeParts([ids[0]]); assert.equal(draft.definition.links.length, count + 1); draft.removeParts([ids[1]]); assert.equal(draft.definition.links?.length ?? 0, count);
  draft.undo(); assert.equal(draft.definition.links.length, count + 1); draft.redo(); assert.equal(draft.definition.links?.length ?? 0, count);
});
test('growing and turning take lights and links along', () => {
  const draft = new D.VehicleDraft(T.freshVehicle('camion'), () => {}), a = draft.definition; draft.resize(a.size[2] * 2); const b = draft.definition;
  assert.ok(Math.abs(b.lights[0].position[2] - a.lights[0].position[2] * 2) < 1e-3); assert.ok(Math.abs(b.links[0].pivot[2] - a.links[0].pivot[2] * 2) < 1e-3);
  const d = glb(); R.setRole(d, [box('l', [-0.1, 0, -2], [0.1, 0.2, -1.9])], 'signal:head'); R.setRole(d, [box('p', [0, 0, 0], [0.1, 0.05, 0.1])], 'link:brake'); const turned = new D.VehicleDraft({ definition: d, logic: {} }, () => {}), first = turned.definition; for (let i = 0; i < 4; i++) turned.turnModel();
  assert.deepEqual(turned.definition.lights, first.lights); assert.deepEqual(turned.definition.links, first.links); turned.turnModel(); const l = turned.definition.lights[0]; assert.ok(l.position[0] < -1.9, 'the nose looks to the left'); assert.equal(l.yaw, 90);
});
test('how it is used: simple leaves nothing written, full turns on what fits', () => {
  const d = T.freshVehicle('camion').definition, keys = { engine: 'I', parking: 'P', door: 'O' }; assert.equal(R.useMode(d), 'simple'); assert.equal(R.useSteps(d, keys), 'Subir (F), conducir, bajar (F).');
  const full = { ...d, operation: { ...R.FULL_USE } }; assert.equal(R.useMode(full), 'full'); assert.match(R.useSteps(full, keys), /^Abrir la puerta \(O\), subir \(F\), cerrarla \(O\), encender el motor \(I\), soltar el freno \(P\), conducir, detenerse, poner el freno \(P\), apagar \(I\), bajar \(F\)\.$/);
  assert.equal(R.useMode({ ...d, operation: { engine: 'manual' } }), 'custom'); assert.ok(!/puerta/.test(R.useSteps({ ...full, doors: undefined }, keys)));
});
