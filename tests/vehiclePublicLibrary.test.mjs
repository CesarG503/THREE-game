import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
let vite, Studio, Service, Draft, files, templates;
const store = new Map(), originalFetch = globalThis.fetch;
before(async () => {
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,String(v)), removeItem: k => store.delete(k) };
  store.set('veta.auth', JSON.stringify({ user: { id: 'me' }, session: { token: 'x', expiresAt: '2099-01-01' } }));
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ VehicleStudio: Studio } = await vite.ssrLoadModule('/src/client/ui/vehicles/VehicleStudio.ts'));
  ({ PrefabService: Service } = await vite.ssrLoadModule('/src/client/editor/prefabs/PrefabService.ts'));
  ({ VehicleDraft: Draft } = await vite.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts'));
  files = await vite.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  templates = await vite.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
});
after(async () => { globalThis.fetch = originalFetch; await vite?.close(); });
const entry = (id, ownerId, data) => ({ id, ownerId, name: id, slug: id, category: 'vehicles', isPublished: true, version: 1, versionCount: 1, updatedAt: '2026-01-01', createdAt: '2026-01-01', ...(data ? { data } : {}) });
test('own and published libraries stay separate, including cached foreign entries', async () => {
  const own = entry('own', 'me'), foreign = entry('foreign', 'other'), cached = entry('old', 'other');
  const old = Service.listPrefabs; Service.listPrefabs = async () => [own, cached];
  globalThis.fetch = async () => new Response(JSON.stringify({ prefabs: [own, foreign] }), { status: 200 });
  try { const s = new Studio({}); await s.refreshLibrary(); assert.deepEqual(s.library.map(x => x.id), ['own']); assert.deepEqual(s.publicLibrary.map(x => x.id), ['foreign']); }
  finally { Service.listPrefabs = old; }
});
test('public request failure leaves own library available', async () => {
  const old = Service.listPrefabs; Service.listPrefabs = async () => [entry('own', 'me')]; globalThis.fetch = async () => { throw Error('offline'); };
  try { const s = new Studio({}); await s.refreshLibrary(); assert.equal(s.library[0].id, 'own'); assert.deepEqual(s.publicLibrary, []); }
  finally { Service.listPrefabs = old; }
});
test('opening a published vehicle saves a new prefab and never updates the original', async () => {
  const vehicle = templates.freshVehicle('buggy'), payload = files.vehiclePayload(vehicle), foreign = entry('foreign', 'other', payload), own = entry('own', 'me', payload), s = new Studio({});
  s.library = [own]; s.publicLibrary = [foreign]; s.draft = new Draft(vehicle, () => {}); s.load = doc => { s.draft = new Draft(doc, () => {}); }; s.previewLamp = () => {};
  const oldCreate = Service.createPrefab, oldUpdate = Service.updatePrefab; let creates = 0, updates = 0;
  Service.createPrefab = async () => { creates++; return entry('copy', 'me'); }; Service.updatePrefab = async () => { updates++; throw Error('unexpected update'); };
  s.refreshLibrary = async () => {};
  try { await s.openPrefab(foreign); assert.equal(s.draft.document.prefabId, undefined); await s.save(); assert.equal(creates, 1); assert.equal(updates, 0); assert.equal(s.draft.document.prefabId, 'copy'); await s.openPrefab(own); assert.equal(s.draft.document.prefabId, 'own'); }
  finally { Service.createPrefab = oldCreate; Service.updatePrefab = oldUpdate; }
});
