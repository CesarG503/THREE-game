import test from 'node:test';
import assert from 'node:assert/strict';
import { openPlatform } from './platformTestKit.mjs';

test('telemetry validates, deduplicates and restores a failed flush', async (t) => {
  const kit = await openPlatform(t); if (!kit) return;
  try {
    await kit.reset();
    const { TelemetryService } = await kit.load('/server/platform/TelemetryService.ts');
    const telemetry = new TelemetryService();
    const owner = await kit.user();
    const published = await kit.map(owner.id);
    const privateMap = await kit.map(owner.id, 'Private', { isPublished: false });
    const batch = { v: 1, id: 'first', events: [
      { kind: 'map', metric: 'join_ok', mapId: published.id, version: 1, ms: 42 },
      { kind: 'map', metric: 'open', mapId: published.id, version: 2 },
      { kind: 'map', metric: 'open', mapId: privateMap.id },
      { kind: 'map', metric: 'open', mapId: published.id, userId: owner.id },
      { kind: 'engine', area: 'save', code: 'invented' },
      { kind: 'engine', area: 'invented', code: 'save_failed' },
      { kind: 'engine', area: 'save', code: 'save_failed', extra: 1 },
    ] };
    assert.deepEqual(await telemetry.accept(batch, 'test'), { accepted: 1 });
    assert.deepEqual(await telemetry.accept(batch, 'test'), { accepted: 0 });
    const original = kit.prisma.$executeRaw;
    kit.prisma.$executeRaw = async () => { throw new Error('offline'); };
    try { await telemetry.flush(); } finally { kit.prisma.$executeRaw = original; }
    await Promise.all([telemetry.flush(), telemetry.flush()]);
    const rows = await kit.prisma.platformMetricDaily.findMany();
    assert.equal(rows.length, 1); assert.equal(rows[0].count, 1); assert.equal(rows[0].sumMs, 42n);
    const full = new TelemetryService();
    for (let i = 0; i < 5000; i++) full.buffer.set(String(i), { day: '2020-01-01', scope: 'engine', subject: 'save', version: 0, metric: 'save_failed', count: 1, sumMs: 0, retries: 0 });
    assert.deepEqual(await full.accept({ v: 1, id: 'full', events: [{ kind: 'engine', area: 'save', code: 'save_failed' }] }, 'full'), { accepted: 0 });
    await assert.rejects(() => telemetry.accept({ v: 1, id: 'invalid', events: 'bad' }, 'test'), (error) => error.status === 400);
    process.env.TELEMETRY_ENABLED = 'false';
    assert.deepEqual(await telemetry.accept({}, 'test'), { accepted: 0 });
    delete process.env.TELEMETRY_ENABLED;
    await kit.prisma.platformMetricDaily.create({ data: { day: new Date('2000-01-01'), scope: 'engine', subject: 'save', version: 0, metric: 'save_failed' } });
    await kit.prisma.report.create({ data: { reporterId: owner.id, targetLabel: 'Old', reason: 'other', status: 'RESOLVED', resolvedAt: new Date('2000-01-01') } });
    await kit.prisma.report.create({ data: { reporterId: owner.id, targetLabel: 'Open', reason: 'other', status: 'OPEN', createdAt: new Date('2000-01-01') } });
    await telemetry.purge();
    assert.equal(await kit.prisma.report.count(), 1);
    assert.equal(await kit.prisma.platformMetricDaily.count(), 1);
  } finally { delete process.env.TELEMETRY_ENABLED; await kit.close(); }
});
