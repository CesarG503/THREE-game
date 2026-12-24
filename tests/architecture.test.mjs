import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('homes and pieces are editable prefabs with real openings', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { architectureCatalog, isArchitecture } = await server.ssrLoadModule('/src/client/procedural/architecture/Architecture.ts');
    const { ArchitectureBuilder, ARCH } = await server.ssrLoadModule('/src/client/procedural/architecture/ArchitectureBuilder.ts');
    const { PrefabSerializer } = await server.ssrLoadModule('/src/client/editor/prefabs/PrefabSerializer.ts');
    const catalog = architectureCatalog();
    assert.equal(new Set(catalog.map((p) => p.id)).size, catalog.length);
    for (const { id, data } of catalog) {
      assert.ok(isArchitecture(id)); assert.ok(PrefabSerializer.validateAndParse(data).valid, id);
      const nodes = new Set(data.hierarchy.map((n) => n.id));
      for (const o of data.objects) {
        assert.ok(o.customName && nodes.has(o.uuid) && nodes.has(o.parentId), `${id}: ${o.customName}`);
        assert.ok([o.originalScale.x, o.originalScale.y, o.originalScale.z].every((n) => n > 0), `${id}: ${o.customName}`);
      }
    }
    // A wall never fills its doorway, and the glass of a window is the only thing in its hole.
    const inside = (o, x, y) => Math.abs(x - o.pos.x) < o.originalScale.x / 2 && Math.abs(y - o.pos.y) < o.originalScale.y / 2;
    const { objects } = new ArchitectureBuilder('t', 't').wall('Muro', { along: 'x', from: -3, to: 3, at: 0, base: 0, height: 2.6, thickness: 0.2, openings: [{ at: 1, width: 1.1 }, { at: -1, width: 1, bottom: 0.9, top: 2.1, glass: true }] }).build('');
    for (const y of [0.1, 1, 2]) assert.equal(objects.filter((o) => inside(o, 1, y)).length, 0);
    assert.deepEqual(objects.filter((o) => inside(o, -1, 1.5)).map((o) => o.customName), ['Vidrio']);
    assert.ok(objects.some((o) => inside(o, 1, 2.4)) && objects.some((o) => inside(o, -1, 0.5)) && ARCH.doorWidth > 0.9);
    assert.throws(() => new ArchitectureBuilder('t', 't').wall('Muro', { along: 'x', from: 0, to: 1, at: 0, base: 0, height: 2.6, thickness: 0.2, openings: [{ at: 1, width: 1 }] }));
  } finally { await server.close(); }
});
