import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('map listing omits version data and gets objectCount from the latest-version query', async () => {
  process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const [{ listMaps }, { prisma }] = await Promise.all([
      server.ssrLoadModule('/server/services/MapService.ts'),
      server.ssrLoadModule('/server/db/prisma.ts'),
    ]);
    const originalFindMany = prisma.gameMap.findMany;
    const originalQueryRaw = prisma.$queryRaw;
    let findManyArgs;
    let rawQuery;
    prisma.gameMap.findMany = async (args) => {
      findManyArgs = args;
      return [{
        id: 'map-1', slug: 'map-1', name: 'Map', description: null, isPublished: true,
        ownerId: null, owner: null, coverAssetId: null, coverAsset: null,
        createdAt: new Date(0), updatedAt: new Date(0), currentVersionId: 'version-1',
        versions: [{ id: 'version-1', version: 2, notes: null, createdAt: new Date(0) }],
        _count: { versions: 2, matches: 3 },
      }];
    };
    prisma.$queryRaw = async (query) => {
      rawQuery = query;
      return [{ mapId: 'map-1', objectCount: 17 }];
    };
    try {
      const maps = await listMaps('public', null);
      assert.equal(findManyArgs.include.versions.select.data, undefined);
      assert.match(rawQuery.sql, /jsonb_array_length/);
      assert.equal(maps[0].objectCount, 17);
      assert.deepEqual(maps[0].currentVersion, {
        id: 'version-1', version: 2, notes: null, createdAt: new Date(0),
      });
    } finally {
      prisma.gameMap.findMany = originalFindMany;
      prisma.$queryRaw = originalQueryRaw;
    }
  } finally {
    await server.close();
  }
});
