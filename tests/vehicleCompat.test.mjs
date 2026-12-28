import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

// Las definiciones y el paquete se generaron con el código del commit 8e5fe12.
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/vehicles/${name}`, import.meta.url), 'utf8'));
const historical = fixture('historical-motorbike.json');
const buggy = fixture('buggy-v1.json');
const cafe = fixture('cafe-v1.json');
const pkg = fixture('buggy-v1.viper.json');
let server, settings, files, contract, physics;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  settings = await server.ssrLoadModule('/src/client/vehicles/MotorbikeSettings.ts');
  files = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
  physics = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts');
});
after(async () => { if (server) await server.close(); });
const originalFields = (actual, expected) => {
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map(key => [key, actual[key]])), expected);
};
const choice = props => physics.isWheeled({ userData: { logicProperties: props } }) ? 'wheeled' : 'motorbike';

test('la carga conserva todos los campos de la moto histórica', () => {
  const raw = structuredClone(historical.logicProperties), before = structuredClone(raw);
  const loaded = settings.normalizeMotorbikeSettings(raw);
  originalFields(loaded, before);
  assert.equal(Object.hasOwn(loaded, 'vehicle'), false);
  assert.deepEqual(raw, before);
});
test('Studio conserva todos los campos de la moto histórica', () => {
  const loaded = settings.normalizeMotorbikeSettings(historical.logicProperties);
  const saved = files.vehicleProperties(files.documentFrom({ ...historical, logicProperties: loaded }));
  originalFields(saved, historical.logicProperties);
});
test('Studio no agrega una definición a la moto histórica', () => {
  const loaded = settings.normalizeMotorbikeSettings(historical.logicProperties);
  const saved = files.vehicleProperties(files.documentFrom({ ...historical, logicProperties: loaded }));
  assert.equal(Object.hasOwn(saved, 'vehicle'), false);
});
for (const [name, definition] of [['buggy', buggy], ['café racer', cafe]]) {
  test(`${name} V1 permanece igual después de cinco normalizaciones`, () => {
    let value = structuredClone(definition);
    for (let i = 0; i < 5; i++) {
      value = contract.normalizeVehicle(value);
      assert.deepEqual(value, definition, `normalización ${i + 1}`);
    }
  });
}
test('los valores fuera de rango se corrigen sin mutar la entrada', () => {
  const raw = structuredClone(buggy);
  raw.size[0] = 1000; raw.handling.grip = -100; raw.wheels[0].radius = 1000;
  const before = structuredClone(raw), clean = contract.normalizeVehicle(raw);
  assert.deepEqual(raw, before);
  assert.ok(clean.size[0] > 0 && clean.size[0] <= 20);
  assert.ok(clean.handling.grip >= 0 && clean.handling.grip < 100);
  assert.ok(clean.wheels[0].radius > 0 && clean.wheels[0].radius < 1000);
  const motorbike = { maxSpeed: 1000, jumpForce: -1, seatHeight: 100, unknownField: { x: 1 } };
  const motorbikeBefore = structuredClone(motorbike), normalized = settings.normalizeMotorbikeSettings(motorbike);
  assert.deepEqual(motorbike, motorbikeBefore);
  assert.equal(normalized.maxSpeed, 120); assert.equal(normalized.jumpForce, 0); assert.equal(normalized.seatHeight, 5);
  assert.deepEqual(normalized.unknownField, motorbike.unknownField);
});
test('el paquete V1 se abre con la misma definición del buggy', () => {
  assert.equal(pkg.format, 'viper-prefab-package');
  assert.deepEqual(pkg.prefab.objects[0].logicProperties.vehicle, buggy);
  assert.deepEqual(files.readVehiclePackage(pkg).definition, buggy);
});
test('cada fixture conserva su elección de física', () => {
  const loaded = settings.normalizeMotorbikeSettings(historical.logicProperties);
  assert.equal(choice(historical.logicProperties), 'motorbike');
  assert.equal(choice(loaded), 'motorbike');
  assert.equal(choice(files.vehicleProperties(files.documentFrom({ ...historical, logicProperties: loaded }))), 'motorbike');
  for (const [definition, expected] of [[buggy, 'wheeled'], [cafe, 'motorbike']]) {
    assert.equal(choice({ vehicle: definition }), expected);
    assert.equal(choice({ vehicle: contract.normalizeVehicle(definition) }), expected);
  }
  assert.equal(choice(pkg.prefab.objects[0].logicProperties), 'wheeled');
  assert.equal(choice(files.vehicleProperties(files.readVehiclePackage(pkg))), 'wheeled');
});
test('versiones y controladores desconocidos no se aceptan como motocicletas', () => {
  assert.deepEqual([
    contract.isSupportedVehicle({ ...buggy, v: 2 }),
    contract.isSupportedVehicle({ ...buggy, controller: 'desconocido' }),
  ], [false, false]);
});
