import { createServer } from 'vite';

/**
 * Shared setup of the platform tests: real services against a separate database whose name always ends in
 * `_platform_test`. Create it once with `node --env-file=.env scripts/platform-test-db.mjs`.
 */
export function testDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://test:test@127.0.0.1:5432/test');
  if (!url.pathname.endsWith('_platform_test')) url.pathname += '_platform_test';
  return url.toString();
}

export async function openPlatform(t) {
  process.env.DATABASE_URL = testDatabaseUrl();
  const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
  const load = (path) => server.ssrLoadModule(path);
  const { prisma } = await load('/server/db/prisma.ts');
  const close = async () => { await prisma.$disconnect().catch(() => {}); await server.close(); };
  try {
    await prisma.userBlock.count();
  } catch {
    await close();
    t.skip('Falta la base de pruebas: node --env-file=.env scripts/platform-test-db.mjs');
    return null;
  }
  const reset = async () => {
    const [{ current_database: name }] = await prisma.$queryRawUnsafe('SELECT current_database()');
    if (!name.endsWith('_platform_test')) throw new Error(`Base inesperada: ${name}`);
    await prisma.$executeRawUnsafe('TRUNCATE "User", "GameMap", "Match", "Asset", "Report", "PlatformMetricDaily" CASCADE');
  };
  let serial = 0;
  const user = (name = `user_${++serial}`, extra = {}) => prisma.user.create({ data: { email: `${name}@test.local`, username: name, displayName: name, passwordHash: 'x', ...extra } });
  const map = (ownerId, name = `Mapa ${++serial}`, extra = {}) => prisma.gameMap.create({ data: {
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${++serial}`, name, ownerId, isPublished: true, publishedAt: new Date(), ...extra,
    versions: { create: { version: 1, data: { objects: [] } } },
  } });
  return { load, prisma, reset, user, map, close };
}

/** Asserts that a call is refused with that HTTP status. */
export async function refuses(assert, status, call) {
  await assert.rejects(call, (error) => { assert.equal(error.status, status, error.message); return true; });
}
