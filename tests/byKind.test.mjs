import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('objects by type: one pass per frame, and additions or removals are seen at once', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { byKind } = await server.ssrLoadModule('/src/client/map/byKind.ts');
    let reads = 0;
    const item = (type) => ({ get userData() { reads++; return { mapObjectType: type }; } });
    const list = [item('wall'), item('motorbike'), item('wall')];
    assert.equal(byKind(list, 'wall', 1).length, 2); assert.equal(byKind(list, 'motorbike', 1).length, 1); assert.equal(byKind(list, 'other', 1).length, 0);
    assert.equal(reads, 3);
    byKind(list, 'wall', 2); assert.equal(reads, 6);
    list.push(item('wall')); assert.equal(byKind(list, 'wall', 2).length, 3);
    list.pop(); assert.equal(byKind(list, 'wall', 2).length, 2);
    reads = 0; byKind(list, 'wall'); byKind(list, 'wall'); assert.equal(reads, 6);
  } finally { await server.close(); }
});
