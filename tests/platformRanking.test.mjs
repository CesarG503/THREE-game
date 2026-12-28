import test from 'node:test'
import assert from 'node:assert/strict'
import { openPlatform } from './platformTestKit.mjs'

test('ranking: umbral, diversidad y desempate estable', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    const { trendingScore, spreadCreators, rankForYou } = await kit.load('/server/platform/ranking.ts')
    const game = (id, ownerId, genre = 'racing') => ({ id, ownerId, name: id, identity: { genre, tags: ['veloz'] }, publishedAt: new Date().toISOString(), recentPlayers: 4, liked: 3, opinions: 4 })
    assert.equal(trendingScore({ ...game('a', 'a'), recentPlayers: 2 }), 0)
    assert.ok(trendingScore(game('a', 'a')) > 0)
    assert.deepEqual(spreadCreators([game('a', 'a'), game('b', 'a'), game('c', 'b')]).map((g) => g.id), ['a', 'c', 'b'])
    const games = Array.from({ length: 9 }, (_, i) => game(String(i), String(i % 3), i < 5 ? 'racing' : 'puzzle'))
    const signals = { likedGenres: ['racing'], favorites: [], day: '2026-01-01' }
    const ranked = rankForYou(games, signals)
    assert.deepEqual(ranked.map((x) => x.game.id), rankForYou(games, signals).map((x) => x.game.id))
    assert.ok(ranked.filter((x) => x.game.identity.genre === 'racing').length <= 3)
    assert.ok(ranked.every((x) => ranked.filter((y) => y.game.ownerId === x.game.ownerId).length <= 2))
    assert.ok(ranked.some((x) => x.reason === 'Porque te gustan las carreras'))
  } finally { await kit.close() }
})
