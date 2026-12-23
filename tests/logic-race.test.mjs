import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('LogicSystem race ordering, timing, reset and invalid values', async () => {
  const server = await createServer({ configFile: false, root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { createRaceState, resetRaceState, advanceRace, triggerRaceNode } = await server.ssrLoadModule('/src/client/managers/RaceLogic.ts');
    const start = { id: 's', role: 'start', countdownSeconds: 2 };
    const cp0 = { id: 'c0', role: 'checkpoint', index: 0 };
    const cp1 = { id: 'c1', role: 'checkpoint', index: 1 };
    const finish = { id: 'f', role: 'finish' };
    const state = createRaceState(2);
    assert.equal(triggerRaceNode(state, start), 'started');
    assert.equal(triggerRaceNode(state, cp0), 'ignored');
    advanceRace(state, 1.25);
    assert.equal(state.countdown, 0.75);
    advanceRace(state, 0.75);
    assert.equal(state.status, 'running');
    assert.equal(triggerRaceNode(state, cp1), 'ignored');
    assert.equal(triggerRaceNode(state, finish), 'ignored');
    assert.equal(triggerRaceNode(state, cp0), 'checkpoint');
    advanceRace(state, 3.5);
    assert.equal(state.elapsed, 3.5);
    assert.equal(triggerRaceNode(state, cp1), 'checkpoint');
    assert.equal(triggerRaceNode(state, finish), 'finished');
    assert.equal(state.status, 'finished');
    resetRaceState(state);
    assert.deepEqual([state.status, state.elapsed, state.nextCheckpoint], ['idle', 0, 0]);
    const invalid = createRaceState(0);
    assert.equal(advanceRace(invalid, NaN), null);
    assert.equal(advanceRace(invalid, -1), null);
    assert.equal(triggerRaceNode(invalid, { id: 'x', role: 'checkpoint', index: 4 }), 'ignored');
    const { validateRaceNodes } = await server.ssrLoadModule('/server/shared/raceValidation.ts');
    assert.ok(validateRaceNodes([{ logicProperties: { race: { id: 'r', role: 'checkpoint', index: -1 } } }]).length);
    assert.ok(validateRaceNodes([{ logicProperties: { race: { id: 'r', role: 'start', countdownSeconds: 61 } } }]).length);
  } finally { await server.close(); }
});

test('re-entering the start line does not reset a race in progress', async () => {
  const server = await createServer({ configFile: false, root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { createRaceState, advanceRace, triggerRaceNode } = await server.ssrLoadModule('/src/client/managers/RaceLogic.ts');
    const state = createRaceState(1);
    const start = { id: 's', role: 'start', countdownSeconds: 1 };
    assert.equal(triggerRaceNode(state, start), 'started');
    advanceRace(state, 0.5);
    assert.equal(triggerRaceNode(state, start), 'ignored');
    assert.ok(Math.abs(state.countdown - 0.5) < 1e-9);
    advanceRace(state, 0.6); advanceRace(state, 2);
    assert.equal(triggerRaceNode(state, start), 'ignored');
    assert.ok(state.elapsed > 1.9);
    triggerRaceNode(state, { id: 'c', role: 'checkpoint', index: 0 });
    assert.equal(triggerRaceNode(state, { id: 'f', role: 'finish' }), 'finished');
    assert.equal(triggerRaceNode(state, start), 'started');
  } finally { await server.close(); }
});
