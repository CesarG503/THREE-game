import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('route edits are immutable, respect limits and preserve globally unique ids', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const e = await server.ssrLoadModule('/src/client/ui/actors/actorRouteEdit.ts');
  const { createDefaultActor, ACTOR_LIMITS } = await server.ssrLoadModule('/server/shared/actorContract.ts');
  let actor = createDefaultActor();
  const apply = (fn, ...args) => { const before = JSON.stringify(actor); const next = fn(actor, ...args); assert.equal(JSON.stringify(actor), before); actor = next; };
  apply(e.addPoint, 'main', { objectId: 'obj', placeId: 'place' });
  assert.equal(actor.gait, 'walk'); const first = actor.routines[0].points[0].id;
  apply(e.movePoint, 'main', first, { x: 1, y: 2, z: 3 });
  assert.deepEqual(actor.routines[0].points[0], { id: first, kind: 'world', pos: { x: 1, y: 2, z: 3 }, stop: true, actions: [] });
  for (const type of ['wait', 'look', 'emote', 'say', 'talk', 'signal']) apply(e.addAction, 'main', first, type);
  let actions = actor.routines[0].points[0].actions;
  assert.deepEqual(actions.map(a => a.type), ['wait', 'look', 'emote', 'say', 'talk', 'signal']);
  assert.equal(actions[0].seconds, 2); assert.equal(actions[2].emoteId, 'wave'); assert.equal(actions[4].waitSeconds, 8);
  const wait = actions[0].id; apply(e.updateAction, 'main', first, wait, { seconds: 7 }); assert.equal(actor.routines[0].points[0].actions[0].seconds, 7);
  apply(e.reorderAction, 'main', first, wait, 999); assert.equal(actor.routines[0].points[0].actions.at(-1).id, wait);
  apply(e.reorderAction, 'main', first, wait, -2); assert.equal(actor.routines[0].points[0].actions[0].id, wait);
  const beforeStop = JSON.stringify(actor); const stopped = e.setPointStop(actor, 'main', first, false); assert.equal(JSON.stringify(actor), beforeStop); assert.equal(stopped.removed, 4); actor = stopped.actor;
  assert.deepEqual(actor.routines[0].points[0].actions.map(a => a.type), ['say', 'signal']);
  assert.equal(e.addAction(actor, 'main', first, 'wait'), actor);
  const unchanged = e.setPointStop(actor, 'missing', first, true); assert.equal(unchanged.actor, actor);
  const changed = e.setPointStop(actor, 'main', first, true); assert.equal(changed.actor.routines[0].points[0].stop, true);
 } finally { await server.close(); }
});

test('routine and point operations handle limits, ids, removal and ordering', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const e = await server.ssrLoadModule('/src/client/ui/actors/actorRouteEdit.ts');
  const { createDefaultActor, ACTOR_LIMITS } = await server.ssrLoadModule('/server/shared/actorContract.ts');
  let a = createDefaultActor();
  a.conversations.push({ id: 'p1', name: 'C', style: 'dialogue', startNodeId: 'n1', nodes: [{ id: 'n1', text: '', choices: [] }] });
  for (let i = 0; i < ACTOR_LIMITS.points; i++) { const old = JSON.stringify(a); a = e.addPoint(a, 'main', { pos: { x: i, y: 0, z: 0 } }); assert.equal(JSON.stringify(JSON.parse(old)), old); }
  assert.equal(e.addPoint(a, 'main', { pos: { x: 0, y: 0, z: 0 } }), a);
  const ids = a.routines[0].points.map(p => p.id); assert.equal(new Set([...ids, 'p1']).size, ACTOR_LIMITS.points + 1);
  a = e.reorderPoint(a, 'main', ids[0], 999); assert.equal(a.routines[0].points.at(-1).id, ids[0]);
  a = e.reorderPoint(a, 'main', ids[0], -1); assert.equal(a.routines[0].points[0].id, ids[0]);
  a = e.removePoint(a, 'main', ids[0]); assert.equal(a.routines[0].points.length, ACTOR_LIMITS.points - 1);
  a = e.addRoutine(a, 'Otra'); const rid = a.routines.at(-1).id;
  a = e.updateRoutine(a, rid, { name: 'Nueva', mode: 'once', busy: 'skip', busyWaitSeconds: 5 }); assert.equal(a.routines.at(-1).name, 'Nueva');
  assert.equal(e.removeRoutine(a, 'main'), a); a = e.removeRoutine(a, rid);
  while (a.routines.length < ACTOR_LIMITS.routines) a = e.addRoutine(a, 'Ruta');
  assert.equal(e.addRoutine(a, 'Exceso'), a);
  const p = a.routines[0].points[0].id;
  for (let i = 0; i < ACTOR_LIMITS.actionsPerPoint; i++) a = e.addAction(a, 'main', p, 'say', { text: `Texto ${i}` });
  assert.equal(e.addAction(a, 'main', p, 'say'), a);
  const actionId = a.routines[0].points[0].actions[0].id; a = e.removeAction(a, 'main', p, actionId); assert.equal(a.routines[0].points[0].actions.length, 11);
  const all = [...a.routines.map(r => r.id), ...a.routines.flatMap(r => r.points.flatMap(point => [point.id, ...point.actions.map(action => action.id)])), 'p1', 'n1'];
  assert.equal(new Set(all).size, all.length);
 } finally { await server.close(); }
});

test('duplicates an action next to the original with its own id and content', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const e = await server.ssrLoadModule('/src/client/ui/actors/actorRouteEdit.ts');
  const { createDefaultActor, normalizeActor } = await server.ssrLoadModule('/server/shared/actorContract.ts');
  let a = e.addPoint(createDefaultActor(), 'main', { pos: { x: 1, y: 0, z: 1 } }); const p = a.routines[0].points[0].id;
  a = e.addAction(a, 'main', p, 'shot'); a = e.addAction(a, 'main', p, 'wait');
  const first = a.routines[0].points[0].actions[0], before = structuredClone(a), b = e.duplicateAction(a, 'main', p, first.id), actions = b.routines[0].points[0].actions;
  assert.deepEqual(a, before); assert.deepEqual(actions.map(x => x.type), ['shot', 'shot', 'wait']);
  assert.notEqual(actions[1].id, first.id); assert.deepEqual(actions[1].shot, first.shot); assert.notEqual(actions[1].shot, actions[0].shot);
  assert.deepEqual(normalizeActor(b), b);
  let full = a; while (full.routines[0].points[0].actions.length < 12) full = e.duplicateAction(full, 'main', p, first.id);
  assert.equal(e.duplicateAction(full, 'main', p, first.id), full);
 } finally { await server.close(); }
});

test('describes every action and missing references', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const { describeAction: d, ACTION_INFO } = await server.ssrLoadModule('/src/client/ui/actors/actorDescribe.ts');
  const ctx = { emoteName: id => id === 'wave' ? 'Saludo' : null, conversationName: id => id === 'c' ? 'Terminal' : null, objectName: id => id === 'o' ? 'Puerta' : null };
  const cases = [[{ type: 'wait', seconds: 2 }, 'Espera 2 s'], [{ type: 'look', target: 'player' }, 'Mira al jugador más cercano'], [{ type: 'look', target: 'point' }, 'Mira hacia un punto'], [{ type: 'look', target: 'object', objectId: 'o' }, 'Mira a «Puerta»'], [{ type: 'emote', emoteId: 'wave', seconds: null }, 'Hace Saludo una vez'], [{ type: 'emote', emoteId: 'wave', seconds: 4 }, 'Hace Saludo durante 4 s'], [{ type: 'say', text: 'Hola', seconds: 4 }, 'Dice «Hola» (4 s) y sigue'], [{ type: 'talk', conversationId: 'c', waitSeconds: 8 }, 'Ofrece hablar «Terminal» hasta 8 s'], [{ type: 'signal', signal: 'puerta' }, 'Envía la señal «puerta»'], [{ type: 'emote', emoteId: 'missing' }, 'Elegí un emote'], [{ type: 'talk', conversationId: '' }, 'Elegí una conversación'], [{ type: 'signal', signal: '' }, 'Elegí una señal']];
  for (const [action, expected] of cases) assert.equal(d({ id: 'a', ...action }, ctx), expected);
  assert.equal(Object.keys(ACTION_INFO).length, 9);
  const ride = { id: 'a', type: 'ride', objectId: 'o', stop: 2 };
  assert.equal(d(ride, ctx), 'Toma el ascensor hasta el piso 2');
  assert.equal(d({ ...ride, objectId: '' }, ctx), 'Elegí un ascensor');
  const shot = { view: 'object', seconds: 3, transition: 'smooth', objectId: 'o', emoteId: null, eye: { up: 0, forward: 0 } };
  assert.equal(d({ id: 'a', type: 'shot', shot }, ctx), 'La cámara muestra «Puerta» (3 s)');
  assert.equal(d({ id: 'a', type: 'shot', shot: { ...shot, objectId: 'x' } }, ctx), 'Elegí qué objeto muestra la cámara (3 s)');
  assert.equal(d({ id: 'a', type: 'routine', routineId: 'r' }, { ...ctx, routineName: () => 'Descanso' }), 'Empieza la rutina «Descanso»');
  assert.equal(d({ id: 'a', type: 'routine', routineId: '' }, ctx), 'Elegí una rutina');
 } finally { await server.close(); }
});


test('automatic corners are replaced immutably and fixed when edited', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const e = await server.ssrLoadModule('/src/client/ui/actors/actorRouteEdit.ts');
  const { createDefaultActor, normalizeActor, ownPoints } = await server.ssrLoadModule('/server/shared/actorContract.ts');
  let actor = e.addPoint(createDefaultActor(), 'main', { pos: { x: 4, y: 0, z: 0 } });
  const end = actor.routines[0].points[0].id, before = structuredClone(actor);
  actor = e.setAutoCorners(actor, 'main', null, [{ x: 1, y: 0, z: 1 }, { x: 2, y: 0, z: 1 }]);
  assert.equal(before.routines[0].points.length, 1); assert.equal(ownPoints(actor.routines[0]).length, 1);
  assert.deepEqual(normalizeActor(actor), actor);
  const first = actor.routines[0].points[0].id;
  const moved = e.movePoint(actor, 'main', first, { x: 1, y: 0, z: 2 }); assert.equal(moved.routines[0].points[0].auto, undefined);
  const removed = e.removePoint(actor, 'main', end); assert.equal(removed.routines[0].points.length, 0);
  actor = e.setAutoCorners(actor, 'main', null, [{ x: 3, y: 0, z: 1 }]); assert.equal(actor.routines[0].points.length, 2);
  actor = e.addAction(actor, 'main', actor.routines[0].points[0].id, 'signal'); assert.equal(actor.routines[0].points[0].auto, undefined);
 } finally { await server.close(); }
});
