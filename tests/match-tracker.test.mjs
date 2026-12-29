import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
after(() => vite.close());
const { MatchTracker, validateMatchConfig } = await vite.ssrLoadModule('/server/game/MatchTracker.ts');
const { RoomManager } = await vite.ssrLoadModule('/server/managers/RoomManager.ts');
const { handleJoinRoom } = await vite.ssrLoadModule('/server/handlers/Joinroom.ts');
const { parseMatchUpdate } = await vite.ssrLoadModule('/src/client/network/matchEventSchema.ts');

async function joinRoomWithSavedConfig(savedConfig) {
  const room = new RoomManager();
  const ws = { readyState: 1, send() {} };
  await handleJoinRoom(ws, { roomId: 'saved-map', playerName: 'Tester' }, room, async () => savedConfig);
  return room;
}

test('joining a saved map activates its server match tracker', async () => {
  const room = await joinRoomWithSavedConfig({ mode: 'first-to', koTarget: 1 });
  assert.deepEqual(room.getMatchSnapshot('saved-map'), {
    type: 'matchUpdate', scores: {}, remainingSeconds: null, winnerId: null, draw: false,
  });
});

test('joining a map without saved match rules leaves its tracker inactive', async () => {
  const room = await joinRoomWithSavedConfig(null);
  assert.equal(room.getMatchSnapshot('saved-map'), null);
});

test('invalid saved match rules are ignored when joining a map', async () => {
  const room = await joinRoomWithSavedConfig({ mode: 'first-to', koTarget: 0 });
  assert.equal(room.getMatchSnapshot('saved-map'), null);
});

test('server match counts verified killers, ignores suicides and uncredited falls, ends at target', () => {
  let now = 1000;
  const match = new MatchTracker(() => now);
  assert.deepEqual(match.configure(validateMatchConfig({ mode: 'first-to', koTarget: 2 })), {
    type: 'matchUpdate', scores: {}, remainingSeconds: null, winnerId: null, draw: false
  });
  assert.equal(match.recordKill(null, 'victim'), null);
  assert.equal(match.recordKill('victim', 'victim'), null);
  assert.equal(match.recordKill('killer', 'victim').scores.killer, 1);
  const final = match.recordKill('killer', 'other');
  assert.equal(final.winnerId, 'killer');
  assert.equal(match.recordKill('other', 'victim'), null);
});

test('server match resolves time limit by top score and declares ties', () => {
  let now = 0;
  const match = new MatchTracker(() => now);
  match.configure({ mode: 'first-to', koTarget: 20, timeLimitSeconds: 10 });
  match.recordKill('a', 'v1');
  now = 10000;
  assert.equal(match.tick().winnerId, 'a');
  match.configure({ mode: 'first-to', koTarget: 20, timeLimitSeconds: 1 });
  match.recordKill('a', 'v1');
  match.recordKill('b', 'v2');
  now += 1000;
  assert.equal(match.tick().draw, true);
});

test('server rejects invalid match configuration and client drops malformed updates', () => {
  for (const config of [
    [], { mode: 'first-to', koTarget: 1, extra: true },
    { mode: 'deathmatch', koTarget: 1 }, { mode: 'first-to', koTarget: 0 },
    { mode: 'first-to', koTarget: 21 }, { mode: 'first-to', koTarget: 1.5 },
    { mode: 'first-to', koTarget: 1, timeLimitSeconds: -1 },
    { mode: 'first-to', koTarget: 1, timeLimitSeconds: 1801 },
  ]) assert.throws(() => validateMatchConfig(config));
  const update = { type: 'matchUpdate', scores: { p1: 2 }, remainingSeconds: 4, winnerId: null, draw: false };
  assert.deepEqual(parseMatchUpdate(update), { scores: { p1: 2 }, remainingSeconds: 4, winnerId: null, draw: false });
  assert.equal(parseMatchUpdate({ ...update, scores: { p1: -1 } }), null);
  assert.equal(parseMatchUpdate({ ...update, remainingSeconds: -1 }), null);
});
