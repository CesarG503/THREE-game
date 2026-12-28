import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('the furnished collection is valid, varies by seed and stays affordable', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { COLLECTION_IDS, collectionEntry, variesWithSeed, COLLECTION_PREFIX } = await server.ssrLoadModule('/src/client/procedural/collection/Collection.ts');
    const { PrefabSerializer } = await server.ssrLoadModule('/src/client/editor/prefabs/PrefabSerializer.ts');
    const { existsSync } = await import('node:fs');
    const shape = (e) => JSON.stringify(e.data.objects.map((o) => [o.type, o.pos, o.originalScale]));
    for (const id of COLLECTION_IDS) {
      const e = collectionEntry(id, 1), { data } = e;
      assert.ok(PrefabSerializer.validateAndParse(data).valid, id);
      assert.equal(new Set(data.objects.map((o) => o.uuid)).size, data.objects.length, `${id}: repeated uuid`);
      for (const o of data.objects) {
        const s = o.originalScale;
        assert.ok([s.x, s.y, s.z, o.pos.x, o.pos.y, o.pos.z].every(Number.isFinite) && s.x > 0 && s.y > 0 && s.z > 0, `${id}: ${o.customName}`);
        for (const url of JSON.stringify(o).match(/\/assets\/textures\/prefabs\/[^"]+/g) ?? []) assert.ok(existsSync(`public${url}`), `${id}: ${url}`);
      }
      const lights = data.objects.filter((o) => o.type === 'logic_light').length;
      assert.ok(lights <= 3, `${id}: ${lights} lights`);
      if (variesWithSeed(COLLECTION_PREFIX + id)) { assert.equal(shape(e), shape(collectionEntry(id, 1)), id); assert.notEqual(shape(e), shape(collectionEntry(id, 2)), id); }
    }
  } finally { await server.close(); }
});
