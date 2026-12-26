import test from 'node:test';
import assert from 'node:assert/strict';
import { openPlatform, refuses } from './platformTestKit.mjs';

test('reports enforce visibility, deduplication, limits and moderation', async (t) => {
  const kit = await openPlatform(t); if (!kit) return;
  try {
    await kit.reset();
    const { createReport, listReports, resolveReport } = await kit.load('/server/platform/ReportService.ts');
    const reporter = await kit.user(); const owner = await kit.user(); const moderator = await kit.user(undefined, { isModerator: true });
    const privateMap = await kit.map(owner.id, 'Private', { isPublished: false });
    const ownMap = await kit.map(reporter.id);
    const input = { targetType: 'user', targetId: owner.id, reason: 'spam' };
    await refuses(assert, 404, () => createReport(reporter.id, { ...input, targetType: 'map', targetId: privateMap.id }));
    await refuses(assert, 400, () => createReport(reporter.id, { ...input, targetType: 'map', targetId: ownMap.id }));
    await createReport(reporter.id, input); await createReport(reporter.id, { ...input, reason: 'other' });
    assert.equal(await kit.prisma.report.count(), 1);
    await refuses(assert, 404, () => listReports(reporter.id, null, null));
    const { reports } = await listReports(moderator.id, 'OPEN', null);
    assert.equal(reports[0].reason, 'other'); assert.equal(reports[0].reporter.id, reporter.id); assert.equal('email' in reports[0].reporter, false);
    await resolveReport(moderator.id, reports[0].id, 'RESOLVED');
    await refuses(assert, 409, () => resolveReport(moderator.id, reports[0].id, 'DISMISSED'));
    for (let i = 0; i < 9; i++) { const user = await kit.user(); await createReport(reporter.id, { ...input, targetId: user.id }); }
    const extra = await kit.user(); await refuses(assert, 429, () => createReport(reporter.id, { ...input, targetId: extra.id }));
  } finally { await kit.close(); }
});
