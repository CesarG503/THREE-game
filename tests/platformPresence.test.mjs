import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openPlatform, refuses } from './platformTestKit.mjs'

test('presencia privada e invitaciones', async (t) => {
  const kit = await openPlatform(t)
  if (!kit) return
  try {
    await kit.reset()
    const { presenceHub: hub } = await kit.load('/server/platform/PresenceHub.ts')
    const social = await kit.load('/server/platform/SocialService.ts')
    const settings = await kit.load('/server/platform/SettingsService.ts')
    const invitations = await kit.load('/server/platform/InviteService.ts')
    const a = await kit.user('presence_a')
    const b = await kit.user('presence_b')
    const map = await kit.map(a.id, 'Presencia', { maxPlayers: 2 })
    const messages = []
    const socket = { readyState: 1, send: (value) => messages.push(JSON.parse(value)) }
    const other = { readyState: 1, send() {} }
    hub.connect(a.id, other)
    hub.connect(b.id, socket)
    await social.sendRequest(a.id, b.id)
    await social.acceptRequest(b.id, (await social.snapshot(b.id)).incoming[0].id)
    const room = { id: map.id, slug: map.slug, name: map.name, ownerId: a.id, isPublished: true, maxPlayers: 2, version: 1 }
    hub.roomSize = () => 1
    hub.enterRoom(a.id, 'player', map.slug, room, false)
    assert.equal((await hub.visiblePresence(b.id, a.id)).joinable, true)
    await invitations.invite(a.id, b.id)
    const invitation = messages.findLast((message) => message.type === 'invite').invite
    assert.deepEqual(await invitations.accept(b.id, invitation.id), { slug: map.slug, roomId: map.slug })
    await refuses(assert, 404, () => invitations.accept(b.id, invitation.id))
    await invitations.invite(a.id, b.id)
    const expired = messages.findLast((message) => message.type === 'invite').invite
    const originalNow = Date.now
    try {
      Date.now = () => originalNow() + 61000
      await refuses(assert, 410, () => invitations.accept(b.id, expired.id))
    } finally { Date.now = originalNow }
    await settings.updateSettings(b.id, { presence: 'DND' })
    const before = messages.filter((message) => message.type === 'invite').length
    assert.deepEqual(await invitations.invite(a.id, b.id), { ok: true })
    assert.equal(messages.filter((message) => message.type === 'invite').length, before)
    await settings.updateSettings(b.id, { presence: 'ONLINE' })
    await invitations.invite(a.id, b.id)
    const blockedInvite = messages.findLast((message) => message.type === 'invite').invite
    await social.block(a.id, b.id)
    await refuses(assert, 404, () => invitations.accept(b.id, blockedInvite.id))
    await social.unblock(a.id, b.id)
    await social.sendRequest(a.id, b.id)
    await social.acceptRequest(b.id, (await social.snapshot(b.id)).incoming[0].id)
    hub.roomSize = () => 2
    assert.equal((await hub.visiblePresence(b.id, a.id)).joinable, false)
    hub.roomSize = () => 1
    hub.enterRoom(a.id, 'player', map.slug, { ...room, isPublished: false }, false)
    assert.deepEqual(await hub.visiblePresence(b.id, a.id), { status: 'playing', game: null, joinable: false })
    await settings.updateSettings(a.id, { presence: 'INVISIBLE' })
    assert.deepEqual(await hub.visiblePresence(b.id, a.id), { status: 'offline', game: null, joinable: false })
    await social.block(a.id, b.id)
    assert.deepEqual(await hub.visiblePresence(b.id, a.id), { status: 'offline', game: null, joinable: false })
    hub.disconnect(a.id, other)
    hub.disconnect(b.id, socket)
  } finally { await kit.close() }
})
