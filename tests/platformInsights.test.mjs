import test from 'node:test';
import assert from 'node:assert/strict';
import { openPlatform, refuses } from './platformTestKit.mjs';

test('insights applies the privacy threshold and separates versions', async (t) => {
  const kit = await openPlatform(t); if (!kit) return;
  try {
    await kit.reset();
    const { insights } = await kit.load('/server/platform/InsightsService.ts');
    const owner = await kit.user(); const outsider = await kit.user(); const map = await kit.map(owner.id);
    await kit.prisma.gameMapVersion.create({ data: { mapId: map.id, version: 2, data: {} } });
    const match = await kit.prisma.match.create({ data: { roomId: 'room', mapId: map.id, mapVersion: 1, endedAt: new Date() } });
    for (let i = 0; i < 4; i++) { const user = await kit.user(); await kit.prisma.matchPlayer.create({ data: { matchId: match.id, userId: user.id, playerId: user.id, playerName: 'Player' } }); }
    const day = new Date(); day.setUTCHours(0, 0, 0, 0);
    await kit.prisma.platformMetricDaily.createMany({ data: [1, 2].map((version) => ({ day, scope: 'map', subject: map.id, version, metric: 'join_ok', count: version, sumMs: BigInt(version * 100) })) });
    let result = await insights(owner.id, map.id, 7, 1);
    assert.equal(result.uniquePlayers, null); assert.equal(result.medianMinutes, null); assert.equal(result.funnel.join_ok, 1); assert.equal(result.avgLoadMs, 100); assert.equal(result.daily.length, 7);
    const fifth = await kit.user(); await kit.prisma.matchPlayer.create({ data: { matchId: match.id, userId: fifth.id, playerId: fifth.id, playerName: 'Player' } });
    result = await insights(owner.id, map.id, 7, 1); assert.equal(result.uniquePlayers, 5);
    assert.equal((await insights(owner.id, map.id, 7, 2)).funnel.join_ok, 2);
    await refuses(assert, 404, () => insights(outsider.id, map.id, 7, null));
  } finally { await kit.close(); }
});
