import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, G, C, D;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  G = await server.ssrLoadModule('/server/shared/vehicleGroups.ts'); C = await server.ssrLoadModule('/server/shared/vehicleContract.ts'); D = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleDraft.ts');
});
after(() => server.close());
const look = (...ids) => ({ kind: 'parts', parts: ids.map((x) => { const [id, group] = x.split('@'); return { id, shape: 'box', position: [0, 0, 0], rotation: [0, 0, 0], size: [1, 1, 1], color: '#ffffff', finish: 'paint', ...(group ? { group } : {}) }; }) });
const say = (list) => list.map((n) => (n.kind === 'part' ? n.part.id : `${n.name}${n.whole ? '*' : ''}(${say(n.children)})`)).join(' ');

test('pieces join, a group goes inside another, and coming apart leaves them where they were', () => {
  const l = look('a', 'b', 'c', 'd', 'e');
  const head = G.groupPieces(l, ['b', 'd'], 'Cabeza'); assert.equal(say(G.pieceTree(l)), 'a Cabeza(b d) c e');
  const all = G.groupPieces(l, ['a', 'b', 'd'], 'Todo'); assert.equal(say(G.pieceTree(l)), 'Todo(a Cabeza(b d)) c e');
  assert.equal(G.groupPieces(l, ['a', 'b', 'd']), null, 'one group alone is already a group');
  const inner = G.groupPieces(l, ['b'], 'Ojo'); assert.equal(say(G.pieceTree(l)), 'Todo(a Cabeza(Ojo(b) d)) c e'); G.ungroup(l, inner);
  G.ungroup(l, all); assert.equal(say(G.pieceTree(l)), 'a Cabeza(b d) c e'); G.ungroup(l, head); assert.equal(say(G.pieceTree(l)), 'a b d c e'); assert.equal(l.groups, undefined);
});
test('dragging takes things in, out and next to others, never a group into itself', () => {
  const l = look('a', 'b', 'c', 'd'), one = G.groupPieces(l, ['a', 'b'], 'Uno'), two = G.groupPieces(l, ['c', 'd'], 'Dos');
  assert.equal(G.movePieces(l, ['c', 'd'], one), true); assert.equal(say(G.pieceTree(l)), 'Uno(a b Dos(c d))');
  assert.equal(G.movePieces(l, ['a', 'b', 'c', 'd'], two), false); assert.equal(say(G.pieceTree(l)), 'Uno(a b Dos(c d))');
  assert.equal(G.movePieces(l, ['d'], null, { to: ['a', 'b', 'c'], after: false }), true); assert.equal(say(G.pieceTree(l)), 'd Uno(a b Dos(c))');
  assert.equal(G.movePieces(l, ['c'], one, { to: ['a'], after: true }, true), true); assert.equal(say(G.pieceTree(l)), 'd Uno(a c b)');
});
test('touching a piece takes its group first and then goes inside; a combined one never opens', () => {
  const l = look('a', 'b', 'c', 'd'), inner = G.groupPieces(l, ['a', 'b'], 'Dentro'); G.groupPieces(l, ['a', 'b', 'c'], 'Fuera');
  assert.deepEqual(G.touched(l, [], 'a'), ['a', 'b', 'c']); assert.deepEqual(G.touched(l, ['a', 'b', 'c'], 'a'), ['a', 'b']); assert.deepEqual(G.touched(l, ['a', 'b'], 'a'), ['a']); assert.deepEqual(G.touched(l, ['a'], 'b'), ['b']);
  assert.deepEqual(G.touched(l, ['a'], 'c'), ['c']); assert.deepEqual(G.touched(l, ['d'], 'c'), ['a', 'b', 'c']); assert.deepEqual(G.touched(l, ['a'], 'd'), ['d']);
  G.changeGroup(l, inner, { whole: true }); assert.deepEqual(G.touched(l, ['a', 'b'], 'a'), ['a', 'b']); assert.equal(say(G.pieceTree(l)), 'Fuera(Dentro*(a b) c) d');
});
test('a vehicle made before groups had names shows them, and does not change when it is only read', () => {
  const l = look('a@puerta-izq', 'b', 'c@puerta-izq'); assert.equal(say(G.pieceTree(l)), 'Puerta izq(a c) b');
  const raw = { v: 1, name: 'Viejo', controller: 'wheeled', size: [2, 1, 3], look: l }, once = C.normalizeVehicle(raw); assert.equal('groups' in once.look, false); assert.deepEqual(C.normalizeVehicle(once), once);
});
test('groups are saved with the vehicle, and what makes no sense in a file is left out', () => {
  const l = look('a@x', 'b@y', 'c'); l.groups = [{ id: 'x', name: 'X', parent: 'y' }, { id: 'y', parent: 'x' }, { id: 'x', name: 'otra' }, { id: 'vacio' }, { id: 'z', parent: 'nadie' }, null, 7, { id: 'y2', name: 'q'.repeat(90) }];
  const d = C.normalizeVehicle({ v: 1, name: 'Raro', controller: 'wheeled', size: [2, 1, 3], look: l }); assert.deepEqual(d.look.groups, [{ id: 'x', name: 'X' }, { id: 'y', parent: 'x' }].filter((g) => d.look.groups.some((h) => h.id === g.id))); assert.deepEqual(C.normalizeVehicle(d), d); for (const p of d.look.parts) assert.ok(G.pathOf(d.look, p).length <= G.GROUP_DEPTH);
  let deep = look(...'abcdefghij'); for (let i = 2; i <= 10; i++) G.groupPieces(deep, [...'abcdefghij'].slice(0, i)); assert.ok(Math.max(...deep.parts.map((p) => G.pathOf(deep, p).length)) <= G.GROUP_DEPTH);
});
test('in the Studio: a copy of a group is another group, deleting one leaves no trace, and all of it can be undone', () => {
  const draft = new D.VehicleDraft({ definition: C.normalizeVehicle({ v: 1, name: 'Uno', controller: 'wheeled', size: [2, 1, 3], look: look('a', 'b', 'c') }), logic: {} }, () => {}, () => 0);
  const id = draft.group(['a', 'b']); assert.ok(id); assert.equal(say(G.pieceTree(draft.definition.look)), 'Grupo 1(a b) c');
  const copies = draft.duplicateParts(['a', 'b']); assert.equal(say(G.pieceTree(draft.definition.look)), `Grupo 1(a b) c Grupo 1(${copies.join(' ')})`);
  draft.removeParts(['a', 'b']); assert.equal(draft.definition.look.groups.length, 1); draft.undo(); draft.undo(); draft.undo(); assert.equal(say(G.pieceTree(draft.definition.look)), 'a b c');
});
