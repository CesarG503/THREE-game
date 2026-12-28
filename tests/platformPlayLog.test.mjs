import test from 'node:test'
import assert from 'node:assert/strict'
import { openPlatform } from './platformTestKit.mjs'

test('PlayLog: salas independientes, reentrada, huérfanos y fallo de base', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const { playLog } = await kit.load('/server/platform/PlayLog.ts')
    const owner = await kit.user('play_owner')
    const row = await kit.map(owner.id, 'Play map')
    const map = { id: row.id, slug: row.slug, name: row.name, ownerId: owner.id, isPublished: true, maxPlayers: null, version: 1 }
    playLog.enter({ roomId: 'one', map, playerId: 'a', userId: owner.id })
    playLog.enter({ roomId: 'one', map, playerId: 'b', userId: null })
    playLog.enter({ roomId: 'two', map, playerId: 'c', userId: null })
    playLog.leave('one', 'a')
    playLog.enter({ roomId: 'one', map, playerId: 'a', userId: owner.id })
    playLog.leave('one', 'a')
    playLog.leave('one', 'b')
    await playLog.flush()
    const matches = await kit.prisma.match.findMany({ include: { players: true }, orderBy: { roomId: 'asc' } })
    assert.equal(matches.length, 2)
    assert.equal(matches[0].status, 'FINISHED')
    assert.equal(matches[0].players.length, 2)
    assert.ok(matches[0].players.every((p) => p.playerName === 'player' && p.leftAt))
    await playLog.closeOrphans()
    const orphan = await kit.prisma.match.findUnique({ where: { id: matches[1].id }, include: { players: true } })
    assert.equal(orphan.status, 'FINISHED')
    assert.equal(+orphan.players[0].joinedAt, +orphan.players[0].leftAt)
    const original = kit.prisma.match.create
    kit.prisma.match.create = async () => { throw new Error('simulated') }
    try { playLog.enter({ roomId: 'failure', map, playerId: 'z', userId: null }); await playLog.flush() } finally { kit.prisma.match.create = original }
  } finally { await kit.close() }
})
