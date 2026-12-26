import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openPlatform, refuses } from './platformTestKit.mjs'

test('solicitudes, rechazo oculto y bloqueos', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const social = await kit.load('/server/platform/SocialService.ts')
    const settings = await kit.load('/server/platform/SettingsService.ts')
    const a = await kit.user('social_a')
    const b = await kit.user('social_b')
    const c = await kit.user('social_c')
    await Promise.all([social.sendRequest(a.id, b.id), social.sendRequest(b.id, a.id)])
    assert.equal((await social.snapshot(a.id)).friends.length, 1)
    assert.equal((await social.snapshot(b.id)).friends.length, 1)
    await social.removeFriend(a.id, b.id)
    await social.sendRequest(a.id, b.id)
    const request = (await social.snapshot(b.id)).incoming[0]
    await refuses(assert, 404, () => social.acceptRequest(c.id, request.id))
    await social.rejectRequest(b.id, request.id)
    assert.equal((await social.snapshot(a.id)).outgoing.length, 1)
    await social.sendRequest(a.id, b.id)
    assert.equal((await social.snapshot(b.id)).incoming.length, 0)
    // Cancelling a rejected request works as usual (it must not reveal the rejection) and keeps the cooldown.
    await social.cancelRequest(a.id, request.id)
    assert.equal((await social.snapshot(a.id)).outgoing.length, 0)
    await social.sendRequest(a.id, b.id)
    assert.equal((await social.snapshot(a.id)).outgoing.length, 1)
    assert.equal((await social.snapshot(b.id)).incoming.length, 0)
    await social.sendRequest(b.id, a.id)
    const reverse = (await social.snapshot(a.id)).incoming[0]
    await social.acceptRequest(a.id, reverse.id)
    await refuses(assert, 404, () => social.acceptRequest(a.id, reverse.id))
    await social.block(a.id, b.id)
    assert.equal((await social.snapshot(b.id)).friends.length, 0)
    assert.equal((await social.searchUsers(b.id, 'social_a')).length, 0)
    assert.equal((await social.snapshot(a.id)).blocked[0].id, b.id)
    assert.equal(JSON.stringify(await social.snapshot(a.id)).includes('@test.local'), false)
    await refuses(assert, 404, () => social.sendRequest(b.id, a.id))
    await social.unblock(a.id, b.id)
    await settings.updateSettings(a.id, { allowRequests: false })
    assert.equal((await social.searchUsers(b.id, 'social_a')).length, 1)
    await refuses(assert, 404, () => social.sendRequest(b.id, a.id))
    await refuses(assert, 400, () => settings.updateSettings(a.id, { unknown: true }))
  } finally { await kit.close() }
})
