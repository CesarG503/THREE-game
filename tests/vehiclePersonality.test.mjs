import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, normalizeVehicle, familyProfiles;
before(async () => {
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-test-personality', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ normalizeVehicle, familyProfiles } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
});
after(async () => { if (server) await server.close(); });

test('el avance al soltar es opcional y sobrevive al guardar', () => {
  for (const [controller, kind] of [['hover', 'hover'], ['creature', 'legs']]) {
    const old = normalizeVehicle({ controller, craft: { kind } });
    assert.equal(Object.hasOwn(old.craft, 'coast'), false);
    const changed = normalizeVehicle({ ...old, craft: { ...old.craft, coast: 1.2 } });
    assert.equal(normalizeVehicle(changed).craft.coast, 1.2);
    assert.equal(normalizeVehicle({ ...old, craft: { ...old.craft, coast: -1 } }).craft.coast, 0);
    assert.ok(familyProfiles(controller).filter(p => !['race', 'heavy', 'drift'].includes(p.id) || controller === 'creature').every(p => Number.isFinite(p.craft.coast)));
  }
});
