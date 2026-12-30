import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
let server, D, contract, templates, VehicleDraft;
before(async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-owndriving', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  D = await server.ssrLoadModule('/server/shared/vehicleDriving.ts'); contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts'); templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); ({ VehicleDraft } = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts'));
});
after(async () => { await server?.close(); });
test('the driving of every template can be kept, survives the trip and gives back the same', () => {
  for (const t of templates.VEHICLE_TEMPLATES) {
    const { definition: d, logic } = templates.freshVehicle(t.id), kept = D.takeDriving(d, logic); assert.ok(kept, t.id); assert.deepEqual(D.readDriving(JSON.parse(JSON.stringify(kept))), kept);
    const again = structuredClone(d), other = structuredClone(logic); assert.ok(D.applyDriving(again, other, kept)); assert.deepEqual({ ...contract.normalizeVehicle(again), profile: 0 }, { ...contract.normalizeVehicle(d), profile: 0 }, t.id); assert.ok(D.sameDriving(D.takeDriving(again, other), kept));
  }
});
test('on another vehicle of its kind it changes how it drives and not what it is; on another kind, nothing', () => {
  const horse = templates.freshVehicle('caballo'), car = templates.freshVehicle('auto'), buggy = templates.freshVehicle('buggy'); buggy.logic.maxSpeed = 33; buggy.definition.handling.grip = 2; const kept = D.takeDriving(buggy.definition, buggy.logic), was = structuredClone(car.definition);
  assert.ok(D.applyDriving(car.definition, car.logic, kept)); assert.equal(car.logic.maxSpeed, 33); assert.equal(car.definition.handling.grip, 2); assert.equal(car.definition.profile, 'custom'); assert.equal(car.definition.handling.mass, was.handling.mass); assert.deepEqual(car.definition.handling.centerOfMass, was.handling.centerOfMass); assert.deepEqual(car.definition.wheels, was.wheels); assert.deepEqual(car.definition.look, was.look);
  const before = structuredClone(horse); assert.equal(D.applyDriving(horse.definition, horse.logic, kept), false); assert.deepEqual(horse, before);
});
test('what comes from outside is only numbers within their limits', () => {
  assert.equal(D.readDriving(null), null); assert.equal(D.readDriving({ controller: 'constructor', drive: { maxSpeed: 5 } }), null); assert.equal(D.readDriving({ controller: 'wheeled', drive: {} }), null);
  const p = D.readDriving({ controller: 'wheeled', drive: { maxSpeed: 1e9, script: 1, acceleration: '9' }, handling: { grip: -4, mass: 1, centerOfMass: [9, 9, 9] }, craft: { climb: 3 }, extra: 'x' }); assert.deepEqual(p, { v: 1, controller: 'wheeled', drive: { maxSpeed: 150 }, handling: { grip: 0.2 } });
  assert.equal(D.drivingName('  <b>Mi\u0000 auto</b>  '), 'bMi auto/b'); assert.equal(D.drivingName(7), ''); assert.equal(D.drivingName('a'.repeat(80)).length, 32);
});
test('giving a profile is one step back, and the values that were there return', () => {
  const draft = new VehicleDraft(templates.freshVehicle('auto'), () => {}), kept = D.takeDriving(templates.freshVehicle('buggy').definition, { maxSpeed: 12 }), was = draft.logic.maxSpeed; draft.useDriving(kept); assert.equal(draft.logic.maxSpeed, 12); draft.undo(); assert.equal(draft.logic.maxSpeed, was);
});
