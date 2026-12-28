import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

let server, files, PrefabSerializer, normalizeVehicle, text;
const model = readFileSync(new URL('../public/assets/vehiculos/Motorbike.glb', import.meta.url)), buffer = model.buffer.slice(model.byteOffset, model.byteOffset + model.length);
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  files = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts'); ({ PrefabSerializer } = await server.ssrLoadModule('/src/client/editor/prefabs/PrefabSerializer.ts')); ({ normalizeVehicle } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
  const definition = normalizeVehicle({ name: 'De otro', controller: 'motorbike', size: [0.8, 1.2, 2.2], look: { kind: 'glb', assetId: 'de-mi-cuenta', scale: 1 } });
  text = PrefabSerializer.exportToPackageJson(files.vehiclePayload({ definition, logic: {} }), 'prueba');
});
after(() => server.close());

test('a package that carries its model gives back the same bytes and the same vehicle', async () => {
  const whole = await files.withModel(text, buffer), back = await files.packedModel(whole);
  assert.ok(Buffer.from(back).equals(model)); assert.deepEqual(files.readVehiclePackage(whole), files.readVehiclePackage(text)); assert.equal(PrefabSerializer.validateAndParse(whole).valid, true, 'what only knows prefabs still reads it');
});
test('without a model there is nothing to bring', async () => { assert.equal(await files.packedModel(text), null); assert.equal(await files.packedModel('nada'), null); });
test('a model that was changed, cut or is something else is refused', async () => {
  const whole = JSON.parse(await files.withModel(text, buffer)), change = (edit) => { const copy = structuredClone(whole); edit(copy.vehicleModel); return JSON.stringify(copy); };
  for (const edit of [(m) => { m.data = `${m.data.slice(0, 400)}AAAA${m.data.slice(404)}`; }, (m) => { m.data = m.data.slice(0, 4000); }, (m) => { m.sha256 = '0'.repeat(64); }, (m) => { m.type = 'text/html'; }, (m) => { m.bytes = 90 * 1024 * 1024; }, (m) => { m.data = '%%%'; }, (m) => { m.data = 7; }]) await assert.rejects(files.packedModel(change(edit)), /dañado/);
  const html = Buffer.from('<script>1</script>'), fake = await files.withModel(text, html.buffer.slice(html.byteOffset, html.byteOffset + html.length)); await assert.rejects(files.packedModel(fake), /dañado/);
  await assert.rejects(files.withModel(text, new ArrayBuffer(26 * 1024 * 1024)), /25 MB/);
});
test('a file that is not a vehicle is refused in words anybody understands', () => {
  for (const raw of ['{ no es', '', '{"hola":1}', '[]', 'null', '7']) assert.throws(() => files.readVehiclePackage(raw), (e) => /VIPER/.test(e.message) && !/JSON|undefined|token|viper-prefab/i.test(e.message), raw);
});
