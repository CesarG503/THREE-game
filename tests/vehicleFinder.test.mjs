import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
let server, finder, templates;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-finder', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); finder = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFinder.ts'); templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); });
after(async () => { await server?.close(); });
const vehicle = id => structuredClone(templates.VEHICLE_TEMPLATES.find(t => t.id === id).definition);
test('búsquedas reales, sin acentos y con error', () => { const d = vehicle('buggy'); for (const [query, id] of [['luz adentro', 'inside-light'], ['el muñeco es chico', 'person-size'], ['velocimetro', 'hud'], ['olas', 'wave'], ['ondualr', 'wave']]) assert.ok(finder.findDestinations(query, d).some(x => x.id === id), query); assert.deepEqual(finder.findDestinations('ONDUALR', d).map(x => x.id), ['wave']); assert.ok(finder.findDestinations('', d).length <= 8); });
test('destinos respetan las capacidades', () => { const d = vehicle('buggy'); assert.ok(!finder.findDestinations('vida del cuerpo', d).some(x => x.id === 'body-life')); d.controller = 'creature'; d.look = { kind: 'glb', path: '', tints: [], hidden: [] }; assert.ok(finder.findDestinations('vida del cuerpo', d).some(x => x.id === 'body-life')); d.seats = []; assert.ok(!finder.findDestinations('tamaño personaje', d).some(x => x.id === 'person-size')); });
test('keys y plegables existen en los paneles', async () => { const sources = (await Promise.all(['vehiclePanels.ts', 'expressionPanels.ts', 'vehicleOutline.ts'].map(f => readFile('src/client/ui/vehicles/' + f, 'utf8')))).join('\n'); for (const d of finder.destinations) { if (d.key) assert.ok(sources.includes('"' + d.key + '"'), d.id + ': ' + d.key); if (d.fold) assert.ok(sources.includes('fold("' + d.fold + '"'), d.id + ': ' + d.fold); } });
test('a search with no answer says when the control is for another vehicle and offers what comes closest', () => {
  const d = vehicle('buggy'); assert.equal(finder.findDestinations('respirar', d).length, 0); assert.equal(finder.findElsewhere('respirar', d).other.id, 'body-life');
  const some = finder.findElsewhere('luz zzzzz', d); assert.equal(some.other, null); assert.ok(some.close.some(x => /luz/i.test(x.title + x.words)));
  assert.deepEqual(finder.findElsewhere('zzzzz', d), { other: null, close: [] }); assert.deepEqual(finder.findElsewhere('', d), { other: null, close: [] });
});
