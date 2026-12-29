import test from 'node:test'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { openPlatform, refuses } from './platformTestKit.mjs'

test('catálogo: tamaños, filtros, paginación y opiniones', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const { catalog } = await kit.load('/server/platform/CatalogService.ts')
    const { forgetCatalog } = await kit.load('/server/platform/catalogSnapshot.ts')
    const { parseIdentity } = await kit.load('/server/platform/GameIdentity.ts')
    const owner = await kit.user('catalog_owner'), viewer = await kit.user('catalog_viewer')
    assert.throws(() => parseIdentity({ genre: 'wrong' }), (e) => e.status === 400)
    assert.deepEqual(parseIdentity({ tags: ['ÁRBOL', 'árbol', 'niño'] }).tags, ['árbol', 'niño'])
    forgetCatalog()
    assert.equal((await catalog.home(null)).total, 0)
    const maps = []
    for (let i = 0; i < 50; i++) {
      maps.push(await kit.map(owner.id, `Juego ${i}`, { name: `Canción ${i}`, genre: 'casual' }))
      if ([3, 10, 50].includes(i + 1)) {
        forgetCatalog()
        const home = await catalog.home(null)
        assert.equal(home.total, i + 1)
        if (i < 12) assert.deepEqual(home.sections.map((s) => s.id), ['all'])
        const ids = home.sections.filter((s) => ['all', 'forYou', 'trending', 'new', 'more'].includes(s.id)).flatMap((s) => s.games.map((g) => g.id))
        assert.equal(new Set(ids).size, ids.length)
      }
    }
    let cursor = null
    const found = []
    do {
      const page = await catalog.search(viewer.id, { q: 'cancion', limit: 7, cursor })
      found.push(...page.games.map((g) => g.id))
      cursor = page.nextCursor
    } while (cursor)
    assert.equal(found.length, 50)
    assert.equal(new Set(found).size, 50)
    await catalog.setHidden(viewer.id, maps[0].id, true)
    assert.ok(!(await catalog.home(viewer.id)).hero.some((x) => x.game.id === maps[0].id))
    assert.ok((await catalog.search(viewer.id, { q: 'cancion' })).total === 50)
    await refuses(assert, 403, () => catalog.setFeedback(viewer.id, maps[0].id, 'liked'))
    const privateMap = await kit.map(owner.id, 'Privado', { isPublished: false })
    await refuses(assert, 404, () => catalog.detail(viewer.id, privateMap.id))
    const people = []
    for (let i = 0; i < 5; i++) people.push(await kit.user(`vote_${i}`))
    for (let i = 0; i < 5; i++) {
      await kit.prisma.mapFeedback.create({ data: { mapId: maps[0].id, userId: people[i].id, mapVersion: 1, choice: 'liked' } })
      forgetCatalog()
      const detail = await catalog.detail(viewer.id, maps[0].id)
      assert.equal(detail.opinions, i < 4 ? null : 5)
    }
    await kit.prisma.userBlock.create({ data: { blockerId: owner.id, blockedId: viewer.id } })
    const { forgetBlocks } = await kit.load('/server/platform/blocks.ts')
    forgetBlocks(owner.id, viewer.id)
    assert.equal((await catalog.home(viewer.id)).total, 0)
    await refuses(assert, 404, () => catalog.detail(viewer.id, maps[0].id))
  } finally { await kit.close() }
})

test('catálogo de 3000 mapas: tiempos de inicio y búsqueda', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const owner = await kit.user('bulk_owner')
    await kit.prisma.gameMap.createMany({ data: Array.from({ length: 3000 }, (_, i) => ({ slug: `bulk-${i}`, name: `Carrera ${i}`, ownerId: owner.id, isPublished: true, publishedAt: new Date(), genre: 'racing' })) })
    const { catalog } = await kit.load('/server/platform/CatalogService.ts')
    const { forgetCatalog } = await kit.load('/server/platform/catalogSnapshot.ts')
    forgetCatalog()
    const start = performance.now()
    assert.equal((await catalog.home(null)).total, 3000)
    const startup = performance.now() - start
    const samples = []
    for (let i = 0; i < 7; i++) {
      const time = performance.now()
      await catalog.search(null, { q: 'carrera' })
      samples.push(performance.now() - time)
    }
    samples.sort((a, b) => a - b)
    t.diagnostic(`Inicio: ${startup.toFixed(1)} ms; búsqueda mediana: ${samples[3].toFixed(1)} ms`)
    assert.ok(samples[3] < 300)
  } finally { await kit.reset(); await kit.close() }
})

test('identidad y fecha de primera publicación al guardar mapas', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const owner = await kit.user('map_writer')
    const { createMap, updateMap } = await kit.load('/server/services/MapService.ts')
    const created = await createMap({ name: 'Mapa de prueba', identity: { genre: 'racing', tags: ['ÁRBOL', 'árbol'] } }, owner.id)
    assert.equal(created.versionCount, 1)
    assert.equal(created.publishedAt, null)
    assert.deepEqual(created.identity.tags, ['árbol'])
    const first = await updateMap(created.id, { isPublished: true }, owner.id)
    assert.ok(first.publishedAt)
    assert.equal(first.versionCount, 1)
    await updateMap(created.id, { isPublished: false }, owner.id)
    const again = await updateMap(created.id, { isPublished: true, identity: { genre: null } }, owner.id)
    assert.equal(+again.publishedAt, +first.publishedAt)
    assert.equal(again.identity.genre, null)
    await refuses(assert, 400, () => updateMap(created.id, { identity: { playMode: 'invalid' } }, owner.id))
  } finally { await kit.close() }
})
