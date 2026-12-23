import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, ActorTalk;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  ({ ActorTalk } = await server.ssrLoadModule('/src/client/actors/ActorTalk.ts'));
});
after(async () => { await server?.close(); });

const node = (id, choices = [], text = id) => ({ id, text, choices });
const choice = (result, id = 'answer') => ({ id, label: 'Elegir', result });
const conversation = (nodes, startNodeId = 'a', style = 'dialogue') => ({ id: 'c', name: 'Charla', style, startNodeId, nodes });
function setup(data) {
  const events = [];
  const effects = Object.fromEntries(['signal', 'emote', 'routine'].map((type) => [type, (id) => events.push(`${type}:${id}`)]));
  const talk = new ActorTalk('Ana', data, effects, () => events.push('change'), (reason) => events.push(`close:${reason}`));
  return { talk, events };
}

test('goto displays the target, advances the step, and preserves literal text', () => {
  const text = '<img onerror=alert(1)>';
  const { talk, events } = setup(conversation([node('a', [choice({ type: 'goto', nodeId: 'b' })]), node('b', [], text)], 'a', 'menu'));
  assert.equal(talk.step, 1);
  assert.equal(talk.choose('answer', 1), true);
  assert.equal(talk.step, 2);
  assert.deepEqual(talk.view, { actorName: 'Ana', style: 'menu', text, choices: [{ id: '__continue', label: 'Continuar' }] });
  assert.deepEqual(events, ['change']);
  assert.equal(talk.choose('__continue', 2), true);
  assert.deepEqual(events, ['change', 'close:choice']);
});

test('missing start falls back, missing goto closes lost, and no nodes report lost asynchronously', async () => {
  const { talk, events } = setup(conversation([node('a', [choice({ type: 'goto', nodeId: 'missing' })])], 'missing'));
  assert.equal(talk.view.text, 'a');
  assert.equal(talk.choose('answer', talk.step), true);
  assert.equal(talk.view, null);
  assert.deepEqual(events, ['close:lost']);
  const empty = setup(conversation([]));
  assert.equal(empty.talk.view, null);
  assert.equal(empty.talk.step, 0);
  empty.talk.close('exit');
  assert.deepEqual(empty.events, []);
  await Promise.resolve();
  assert.deepEqual(empty.events, ['close:lost']);
});

for (const [result, expected] of [
  [{ type: 'close' }, ['close:choice']],
  [{ type: 'signal', signal: 's' }, ['signal:s', 'close:choice']],
  [{ type: 'emote', emoteId: 'e' }, ['close:choice', 'emote:e']],
  [{ type: 'routine', routineId: 'r' }, ['close:choice', 'routine:r']],
]) {
  test(`${result.type} runs once in the required order`, () => {
    const { talk, events } = setup(conversation([node('a', [choice(result)])]));
    const step = talk.step;
    assert.equal(talk.choose('invented', step), false);
    assert.equal(talk.choose('answer', step), true);
    assert.equal(talk.choose('answer', step), false);
    talk.close('exit');
    assert.equal(talk.view, null);
    assert.deepEqual(events, expected);
  });
}

test('cycles do not recurse, old steps cannot activate, and close is idempotent', () => {
  const { talk, events } = setup(conversation([node('a', [choice({ type: 'goto', nodeId: 'a' })])]));
  for (let i = 1; i <= 1000; i++) {
    assert.equal(talk.choose('answer', i), true);
    assert.equal(talk.choose('answer', i), false);
  }
  assert.equal(talk.step, 1001);
  talk.close('away');
  talk.close('exit');
  assert.equal(events.filter((event) => event === 'change').length, 1000);
  assert.equal(events.at(-1), 'close:away');
  assert.equal(events.filter((event) => event.startsWith('close:')).length, 1);
});

test('a reentrant signal cannot activate the same step twice', () => {
  const events = [];
  let talk;
  talk = new ActorTalk('Ana', conversation([node('a', [choice({ type: 'signal', signal: 's' })])]), {
    signal() { events.push('signal'); assert.equal(talk.choose('answer', talk.step), false); }, emote() {}, routine() {},
  }, () => {}, (reason) => events.push(reason));
  assert.equal(talk.choose('answer', talk.step), true);
  assert.deepEqual(events, ['signal', 'choice']);
});
