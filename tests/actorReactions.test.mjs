import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, ActorReactions;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  ({ ActorReactions } = await server.ssrLoadModule('/src/client/actors/ActorReactions.ts'));
});
after(async () => { await server?.close(); });

const reaction = (trigger, overrides = {}) => ({ id: trigger, trigger, radius: 4, cooldown: 1, effect: { type: 'look' }, ...overrides });
const setup = (reactions) => {
  const fired = [];
  return { fired, engine: new ActorReactions(reactions, (item) => { fired.push(item.id); return true; }) };
};
const visible = () => true;

test('near rearms only beyond the outer boundary or at null', () => {
  const { engine, fired } = setup([reaction('near')]);
  engine.update(0, 4, visible);
  for (const distance of [4.1, 4, 5.5, 4, 5.51, 4]) engine.update(1, distance, visible);
  assert.deepEqual(fired, ['near', 'near']);
  engine.update(1, null, visible);
  engine.update(1, 4, visible);
  assert.equal(fired.length, 3);
});

test('remaining near fires only once', () => {
  const { engine, fired } = setup([reaction('near')]);
  for (let i = 0; i < 100; i++) engine.update(1, 2, visible);
  assert.equal(fired.length, 1);
});

test('visibility is checked only for eligible reactions and at most every quarter second', () => {
  const { engine, fired } = setup([reaction('near'), reaction('near', { id: 'second' })]);
  let calls = 0, clear = false;
  const canSee = () => { calls++; return clear; };
  engine.update(1, null, canSee);
  engine.update(1, 5, canSee);
  assert.equal(calls, 0);
  engine.update(0, 2, canSee);
  clear = true;
  engine.update(0.24, 2, canSee);
  assert.equal(calls, 1);
  assert.deepEqual(fired, []);
  engine.update(0.01, 2, canSee);
  assert.equal(calls, 2);
  assert.deepEqual(fired, ['near', 'second']);
});

test('cooldowns are independent and decrease only with finite positive dt', () => {
  const { engine, fired } = setup([reaction('signal', { id: 'a', signal: 'go', cooldown: 1 }), reaction('signal', { id: 'b', signal: 'go', cooldown: 2 }), reaction('routine_end')]);
  engine.signal('go'); engine.routineEnded();
  for (const dt of [0, -1, NaN, Infinity]) engine.update(dt, null, visible);
  engine.signal('go'); engine.routineEnded();
  assert.deepEqual(fired, ['a', 'b', 'routine_end']);
  engine.update(1, null, visible); engine.signal('go'); engine.routineEnded();
  assert.deepEqual(fired, ['a', 'b', 'routine_end', 'a', 'routine_end']);
  engine.update(1, null, visible); engine.signal('go');
  assert.deepEqual(fired.slice(-2), ['a', 'b']);
});

test('rejected firing neither disarms near nor starts cooldown', () => {
  let accept = false, calls = 0;
  const engine = new ActorReactions([reaction('near'), reaction('signal', { signal: 'go' })], () => { calls++; return accept; });
  engine.update(0, 1, visible); engine.signal('go');
  accept = true;
  engine.update(0.25, 1, visible); engine.signal('go');
  assert.equal(calls, 4);
  engine.update(1, 1, visible); engine.signal('go');
  assert.equal(calls, 5);
});

test('signals match exactly and empty names never fire', () => {
  const { engine, fired } = setup([reaction('signal', { signal: '' }), reaction('signal', { id: 'go', signal: 'go' })]);
  engine.signal(''); engine.signal('Go'); engine.signal(' go');
  assert.deepEqual(fired, []);
  engine.signal('go');
  assert.deepEqual(fired, ['go']);
});

test('nested signals and routine endings are ignored during firing', () => {
  let engine, calls = 0;
  engine = new ActorReactions([reaction('signal', { signal: 'go' }), reaction('routine_end')], () => {
    calls++; engine.signal('go'); engine.routineEnded(); return true;
  });
  engine.signal('go');
  assert.equal(calls, 1);
  engine.routineEnded();
  assert.equal(calls, 2);
});

test('interact ignores cooldown and stops at the first accepted reaction', () => {
  const calls = [];
  const engine = new ActorReactions([reaction('interact', { id: 'no' }), reaction('interact', { id: 'yes' }), reaction('interact', { id: 'later' })], (item) => { calls.push(item.id); return item.id !== 'no'; });
  assert.equal(engine.hasInteract, true);
  assert.equal(new ActorReactions([], () => true).hasInteract, false);
  assert.equal(engine.interact(), true); assert.equal(engine.interact(), true);
  assert.deepEqual(calls, ['no', 'yes', 'no', 'yes']);
  assert.equal(new ActorReactions([reaction('interact')], () => false).interact(), false);
});
