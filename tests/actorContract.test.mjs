import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('actor contract normalizes inputs and validates map boundaries', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeActor, createDefaultActor, validateMapActors, findActorIssues } = await server.ssrLoadModule('/server/shared/actorContract.ts');
    const raw = { name: '<b>' + 'a'.repeat(39) + ' '.repeat(100) + 'z'.repeat(5000), speed: NaN, routines: [{ id: 'x', points: [{ id: 'p' }, { id: 'p' }] }, { id: 'x' }], conversations: [{}] };
    const normalized = normalizeActor(raw);
    assert.deepEqual(normalizeActor(normalized), normalized);
    assert.deepEqual(normalizeActor(normalizeActor({})), normalizeActor({}));
    assert.deepEqual(validateMapActors([]), []);
    const actor = createDefaultActor();
    const item = { type: 'viper_actor', logicProperties: { actor } };
    assert.deepEqual(validateMapActors([item]), []);
    assert.ok(validateMapActors([{ type: 'wall', logicProperties: { actor } }]).length);
    assert.ok(validateMapActors([{ type: 'viper_actor', logicProperties: { actor: { ...actor, speed: Infinity } } }]).length);
    assert.ok(validateMapActors(Array.from({ length: 25 }, () => item)).length);
    const broken = normalizeActor({ routines: [{ points: [{ kind: 'place', objectId: 'gone', placeId: 'lost' }] }], conversations: [{ nodes: [{ text: 'Hi', choices: [{ label: 'Go', result: { type: 'goto', nodeId: 'gone' } }] }] }] });
    const issues = findActorIssues(broken, { hasPlace: () => false, hasObject: () => false });
    assert.ok(issues.some((issue) => issue.path.startsWith('routines.')));
    assert.ok(issues.some((issue) => issue.path.startsWith('conversations.')));
  } finally { await server.close(); }
});
