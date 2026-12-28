import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, VehicleDraft, files, templates, contract, audio, surface;
const store = new Map();
before(async () => {
  globalThis.localStorage ??= { getItem: k => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: k => void store.delete(k) };
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ VehicleDraft } = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts'));
  files = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  templates = (await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
  audio = await server.ssrLoadModule('/src/client/vehicles/VehicleAudio.ts');
  surface = await server.ssrLoadModule('/src/client/vehicles/vehicleSurface.ts');
});
after(() => server.close());
const draftOf = (id, clock = { t: 0 }) => { const { definition, logic } = templates.freshVehicle(id); return new VehicleDraft(files.documentFrom({ logicProperties: { ...logic, vehicle: definition } }), () => {}, () => clock.t); };

test('a drag is one step back, and what did not change is not built again', () => {
  const clock = { t: 0 }, draft = draftOf('buggy', clock), first = draft.definition;
  for (let i = 1; i <= 20; i++) { clock.t += 30; draft.edit(d => { d.definition.wheels[0].position[1] = -i / 100; }, 'drag'); }
  assert.notEqual(draft.definition.wheels, first.wheels); assert.equal(draft.definition.look, first.look);
  draft.undo(); assert.deepEqual(draft.definition, first); assert.equal(draft.canUndo, false);
  draft.redo(); assert.equal(draft.definition.wheels[0].position[1], -0.2);
});
test('trying the profiles never loses the custom driving', () => {
  const draft = draftOf('buggy');
  draft.tune(d => { d.definition.handling.grip = 1.37; }, 'grip'); assert.equal(draft.definition.profile, 'custom');
  for (const id of ['race', 'drift', 'arcade']) draft.setProfile(id);
  assert.notEqual(draft.definition.handling.grip, 1.37);
  draft.setProfile('custom'); assert.equal(draft.definition.handling.grip, 1.37);
});
test('each profile really drives differently, in both families', () => {
  for (const controller of ['wheeled', 'motorbike']) { const all = contract.VEHICLE_PROFILES.map(p => JSON.stringify([p.drive[controller], controller === 'wheeled' ? p.handling : 0])); assert.equal(new Set(all).size, all.length); }
});
test('package: out and in again gives the same vehicle, without what a run leaves behind', () => {
  for (const { id } of templates.VEHICLE_TEMPLATES) {
    const { document } = draftOf(id); Object.assign(document.logic, { vehicleDriver: 'someone', currentDurability: 3, consumableUse: 1 });
    const payload = files.vehiclePayload(document), object = payload.objects[0];
    assert.equal(object.type, 'motorbike'); assert.equal(object.logicProperties.vehicleDriver, undefined); assert.equal(object.logicProperties.consumableUse, object.logicProperties.maxConsumableUse);
    assert.equal(JSON.stringify(files.readVehiclePackage(JSON.parse(JSON.stringify(payload))).definition), JSON.stringify(document.definition));
    assert.deepEqual(contract.vehicleErrors(payload.objects), []);
  }
  assert.throws(() => files.readVehiclePackage({ hola: 1 }));
});
test('a hostile definition comes out finite and inside its limits', () => {
  const raw = { v: 1, controller: 'wheeled', size: [1e9, -5, NaN], wheels: Array.from({ length: 500 }, () => ({ position: ['x', Infinity, 1e12], radius: -4, width: 1e6 })), seats: Array(90).fill({ id: 'driver' }), handling: { mass: Infinity, grip: -1e9 }, look: { kind: 'glb', path: 'https://example.com/x.glb' } };
  const clean = contract.normalizeVehicle(raw);
  JSON.stringify(clean, (k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v) && Math.abs(v) < 1e5, `${k}: ${v}`); return v; });
  assert.ok(clean.wheels.length <= contract.VEHICLE_LIMITS.wheels && clean.seats.length <= contract.VEHICLE_LIMITS.seats);
  assert.doesNotMatch(JSON.stringify(clean), /example.com/);
  assert.ok(contract.vehicleErrors([{ type: 'motorbike', logicProperties: { vehicle: raw } }]).length > 0);
});
test('the engine sound follows speed and throttle without jumps out of range', () => {
  for (let v = 0; v <= 60; v += 0.5) for (const throttle of [0, 1]) { const r = audio.virtualRevs(v, 40, throttle); assert.ok(Number.isFinite(r) && r >= 0 && r <= 1.5, `${v}: ${r}`); }
  assert.ok(audio.virtualRevs(5, 40, 1) > audio.virtualRevs(0, 40, 0));
});
test('only a declared surface changes the grip', () => {
  assert.equal(surface.isVehicleSurface('ice'), true); assert.equal(surface.isVehicleSurface('toString'), false);
  const body = (handle, logicProperties) => ({ userData: { logicProperties, color: 0xffffff, rigidBody: { handle, isValid: () => true } } }), ground = handle => ({ parent: () => ({ handle }) });
  const list = new surface.VehicleSurfaces(() => [body(1, { vehicleSurface: 'ice' }), body(2, undefined), body(3, { vehicleSurface: 'lava' })]); list.update(1);
  assert.equal(list.grip(ground(1)), 0.2); assert.equal(list.grip(ground(2)), 1); assert.equal(list.grip(ground(3)), 1);
});

test('a two-wheeler on suspension keeps its wheels and its look, and goes back clean', () => {
  const draft = draftOf('cafe'), before = structuredClone(draft.definition);
  draft.setController('wheeled');
  const { wheels, look } = draft.definition, added = wheels.filter(w => w.id.startsWith('apoyo-'));
  assert.deepEqual(look, before.look); assert.deepEqual(wheels.slice(0, 2), before.wheels);
  assert.equal(added.length, 4); assert.ok(added.every(w => w.style === 'none' && !w.node && !w.arm));
  assert.equal(added.reduce((sum, w) => sum + w.position[0], 0), 0);
  assert.equal(draft.definition.wheels.filter(w => w.steer).length, 3);
  draft.setController('motorbike');
  assert.deepEqual(draft.definition.wheels, before.wheels);
});
