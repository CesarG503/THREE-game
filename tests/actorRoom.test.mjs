import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, ActorRoom;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  ({ ActorRoom } = await server.ssrLoadModule('/server/game/ActorRoom.ts'));
});
after(async () => { await server?.close(); });

const state = (id = 'actor', x = 0) => ({ id, x, y: 0, z: 0, yaw: 0 });
const conversation = (id) => ({ id, startNodeId: 'a', nodes: [
  { id: 'a', text: 'Hola', choices: [
    { id: 'next', label: 'Seguir', result: { type: 'goto', nodeId: 'b' } },
    { id: 'signal', label: 'Señal', result: { type: 'signal', signal: 'dialogue' } },
    { id: 'routine', label: 'Rutina', result: { type: 'routine', routineId: 'main' } },
    { id: 'emote', label: 'Emote', result: { type: 'emote', emoteId: 'wave' } },
  ] }, { id: 'b', text: 'Después', choices: [] },
] });
const actor = (id = 'actor') => ({ type: 'viper_actor', uuid: id, logicProperties: { actor: {
  name: 'Ana', conversations: ['chat', 'near', 'hidden', 'signalTalk'].map(conversation),
  routines: [{ id: 'main', points: [{ id: 'p', actions: [
    { type: 'signal', signal: 'allowed' }, { type: 'say', text: 'Buen día', seconds: 3 },
  ] }] }],
  reactions: [
    { trigger: 'interact', effect: { type: 'talk', conversationId: 'chat' } },
    { trigger: 'near', effect: { type: 'talk', conversationId: 'near' } },
    { trigger: 'signal', signal: 'heard', effect: { type: 'talk', conversationId: 'signalTalk' } },
  ],
} } });
function setup(objects = [actor()]) {
  let now = 1000;
  const messages = new Map(), positions = new Map([['one', { x: 0, y: 0, z: 0 }], ['two', { x: 0, y: 0, z: 0 }]]), alive = new Map();
  const room = new ActorRoom({
    send(id, op) { if (!messages.has(id)) messages.set(id, []); messages.get(id).push(op); },
    playing: (id) => alive.get(id) !== false,
    position: (id) => positions.get(id) ?? null,
  }, () => now);
  room.load(objects);
  return { room, positions, alive, advance: (ms) => { now += ms; }, messages: (id, op) => (messages.get(id) ?? []).filter((m) => !op || m.op === op), clear: () => messages.clear() };
}
function ready(s) { s.room.join('one'); s.room.join('two'); s.room.update('one', [state()]); s.clear(); }

test('host election, late snapshot and succession', () => {
  const s = setup(); s.room.join('one'); assert.equal(s.room.host, 'one');
  s.room.update('one', [state()]); s.room.join('two');
  assert.equal(s.messages('two', 'host')[0].hostId, 'one');
  assert.equal(s.messages('two', 'host')[0].states[0].id, 'actor');
  s.room.leave('one'); assert.equal(s.room.host, 'two');
  assert.equal(s.messages('two', 'host').at(-1).hostId, 'two');
});

test('host updates filter invalid states individually', () => {
  const s = setup([actor(), actor('other')]); ready(s);
  s.room.update('two', [state('actor', 1)]); assert.equal(s.messages('one', 'states').length, 0);
  s.advance(1000);
  s.room.update('one', [state('unknown'), { ...state('actor'), x: NaN }, { ...state('actor'), yaw: Infinity }, state('actor', 100), state('other', 3), state('actor', 2)]);
  const updates = s.messages('two', 'states'); assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].states.map(({ id, x }) => [id, x]), [['other', 3], ['actor', 2]]);
});

test('only one simultaneous participant receives the private view', () => {
  const s = setup(); ready(s); s.room.talk('one', 'actor', 'chat'); s.room.talk('two', 'actor', 'chat');
  for (const id of ['one', 'two']) assert.deepEqual(s.messages(id, 'talk').map((m) => m.playerId), ['one']);
  assert.equal(s.messages('one', 'view').length, 1); assert.equal(s.messages('two', 'view').length, 0);
});

test('choices validate participant, step and id; goto advances and signal is emitted once', () => {
  const s = setup(); ready(s); s.room.talk('one', 'actor', 'chat'); s.clear();
  s.room.choose('two', 'actor', 'signal', 1); s.room.choose('one', 'actor', 'signal', 0); s.room.choose('one', 'actor', 'missing', 1);
  assert.equal(s.messages('one').length, 0);
  s.room.choose('one', 'actor', 'next', 1);
  assert.equal(s.messages('one', 'view')[0].step, 2); assert.equal(s.messages('one', 'view')[0].view.text, 'Después');
  s.room.choose('one', 'actor', 'signal', 1); assert.equal(s.messages('one', 'signal').length, 0);
  s.room.endTalk('one', 'actor'); s.room.talk('one', 'actor', 'chat'); s.clear();
  s.room.choose('one', 'actor', 'signal', 1); s.room.choose('one', 'actor', 'signal', 1);
  assert.deepEqual(s.messages('one', 'signal').map((m) => m.signal), ['dialogue']);
  assert.equal(s.messages('one', 'end')[0].effect, null);
});

for (const [choice, effect] of [['routine', { type: 'routine', routineId: 'main' }], ['emote', { type: 'emote', emoteId: 'wave' }]]) {
  test(`${choice} is delivered as the end effect`, () => {
    const s = setup(); ready(s); s.room.talk('one', 'actor', 'chat'); s.clear(); s.room.choose('one', 'actor', choice, 1);
    for (const id of ['one', 'two']) assert.deepEqual(s.messages(id, 'end')[0].effect, effect);
  });
}

for (const [cause, reason, act] of [
  ['disconnect', 'lost', (s) => s.room.leave('one')],
  ['death', 'away', (s) => { s.alive.set('one', false); s.room.sweep(); }],
  ['distance', 'away', (s) => { s.positions.set('one', { x: 100, y: 0, z: 0 }); s.room.sweep(); }],
  ['silence', 'away', (s) => { s.advance(120001); s.room.sweep(); }],
]) test(`conversation is released after ${cause}`, () => {
  const s = setup(); ready(s); s.room.talk('one', 'actor', 'chat'); s.clear(); act(s);
  assert.equal(s.messages('two', 'end')[0].reason, reason);
  s.room.talk('two', 'actor', 'chat'); assert.equal(s.messages('two', 'view').length, 1);
});

test('only offered conversations and nearby players can talk; invites require the host and never open a talk reserved for F', () => {
  const s = setup(); ready(s);
  s.room.talk('one', 'actor', 'hidden'); s.positions.set('one', { x: 100, y: 0, z: 0 }); s.room.talk('one', 'actor', 'chat');
  s.positions.set('one', { x: 0, y: 0, z: 0 });
  s.room.invite('two', 'actor', 'near', 'one'); s.room.invite('one', 'actor', 'chat', 'one');
  assert.equal(s.messages('one', 'talk').length, 0);
  s.room.invite('one', 'actor', 'near', 'one'); assert.equal(s.messages('one', 'view').length, 1);
});

test('signals require host and declared signal, with a ten per second limit; say requires a declared phrase', () => {
  const s = setup(); ready(s);
  s.room.signal('two', 'actor', 'allowed'); s.room.signal('one', 'actor', 'unknown');
  for (let i = 0; i < 11; i++) s.room.signal('one', 'actor', 'allowed');
  assert.equal(s.messages('two', 'signal').length, 10);
  s.advance(1000); s.room.signal('one', 'actor', 'allowed'); assert.equal(s.messages('two', 'signal').length, 11);
  s.room.say('two', 'actor', 'Buen día', 3); s.room.say('one', 'actor', 'Inventado', 3); s.room.say('one', 'actor', 'Buen día', 3);
  assert.deepEqual(s.messages('two', 'say').map((m) => m.text), ['Buen día']);
});

test('load tolerates malformed objects and caps the actor count', () => {
  const s = setup();
  assert.doesNotThrow(() => s.room.load(null));
  assert.doesNotThrow(() => s.room.load([null, {}, { type: 'viper_actor' }, ...Array.from({ length: 30 }, (_, i) => actor(`a${i}`))]));
  s.room.join('one'); s.room.join('two'); s.clear();
  s.room.update('one', [state('a23'), state('a24')]);
  assert.deepEqual(s.messages('two', 'states')[0].states.map((item) => item.id), ['a23']);
});
