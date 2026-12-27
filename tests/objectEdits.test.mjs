import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('changes from any panel are steps of the history, and editing a prefab can be cancelled whole', async (t) => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { ObjectEditRecorder } = await server.ssrLoadModule('/src/client/editor/history/ObjectEditRecorder.ts');
    const { EditorCommandHistory } = await server.ssrLoadModule('/src/client/editor/history/EditorCommandHistory.ts');
    const { PrefabEditing } = await server.ssrLoadModule('/src/client/editor/prefabs/PrefabEditing.ts');
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const children = [], make = (data) => ({ position: { ...data.pos }, rotation: { ...data.rot }, userData: { ...structuredClone(data), mapObjectType: data.type } });
    const base = { type: 'wall', color: 1, originalScale: { x: 1, y: 1, z: 1 }, pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 } };
    let selected = [], listener = () => {}; const sent = [];
    const game = {
      sceneManager: { scene: { children } }, editorHistory: new EditorCommandHistory(3), interaction: { state: 'idle' }, sceneFocus: { isolation: null, isLocked: () => false, isolate(ids) { this.isolation = ids; } },
      editorHierarchy: { getNode: (id) => ({ parentId: 'home', order: 4, id }) },
      editorSelection: { addListener(cb) { listener = cb; return () => {}; }, getSelectedIds: () => selected, getActiveId: () => selected[0] ?? null, clear() { selected = []; listener(); }, setSelection(ids) { selected = ids; listener(); }, getSelectedObjects: () => children.filter((c) => selected.includes(c.userData.uuid)) },
      _loadSingleMapObject(data) { children.splice(children.findIndex((c) => c.userData.uuid === data.uuid), 1, make(data)); },
      broadcastObjectUpdate(o) { sent.push(o.userData.uuid); this.objectEdits.touched(o); },
    };
    children.push(make({ ...base, uuid: 'a' }), make({ ...base, uuid: 'b' }));
    game.objectEdits = new ObjectEditRecorder(game);
    const { editorHistory: history, editorSelection: selection } = game, at = (id) => children.find((c) => c.userData.uuid === id);
    const paint = (id, color) => { at(id).userData.color = color; game.broadcastObjectUpdate(at(id)); };

    selection.setSelection(['a']);
    for (const color of [2, 3, 4]) { paint('a', color); t.mock.timers.tick(100); } // Dragging in the colour picker.
    t.mock.timers.tick(500); assert.equal(history.canUndo(), true);
    history.undo(); assert.equal(at('a').userData.color, 1); assert.equal(at('a').userData.parentId, 'home'); assert.equal(history.canUndo(), false, 'one step');
    assert.deepEqual(selected, ['a']); history.redo(); assert.equal(at('a').userData.color, 4); t.mock.timers.tick(500); assert.equal(history.canRedo(), false); assert.equal(sent.length, 5);

    paint('a', 5); history.undo(); assert.equal(at('a').userData.color, 4, 'undo closes the change still being made');
    paint('a', 6); history.execute({ name: 'own', execute() {}, undo() {} }); t.mock.timers.tick(500); assert.equal(history.last.name, 'own', 'a step already recorded is not repeated');
    paint('a', 6); t.mock.timers.tick(500); assert.equal(history.last.name, 'own', 'nothing changed');
    selection.setSelection(['b']); paint('b', 9); selection.setSelection(['a']); assert.equal(history.last.name, 'Cambiar propiedades', 'choosing something else closes it');

    const element = () => ({ style: {}, append() {}, remove() {}, setAttribute() {}, classList: { add() {}, remove() {} } }), buttons = [];
    globalThis.window ??= { innerWidth: 1280 };
    globalThis.document = { getElementById: () => null, createElement: (tag) => { const e = element(); if (tag === 'button') buttons.push(e); return e; }, body: element() };
    const editing = new PrefabEditing(game), before = [4, 6].includes(at('a').userData.color) && at('a').userData.color;
    editing.start('home', 'Casa', { saveNew: async () => false }); assert.deepEqual(game.sceneFocus.isolation, ['home']);
    for (let i = 20; i < 30; i++) { paint('a', i); t.mock.timers.tick(500); } // More steps than the history keeps.
    buttons.find((b) => b.textContent === 'Cancelar').onclick(); assert.equal(at('a').userData.color, before); assert.equal(at('b').userData.color, 9, 'what was done before stays');
    assert.equal(editing.active, null); assert.equal(game.sceneFocus.isolation, null);
    editing.start('home', 'Casa', { saveNew: async () => false }); paint('a', 50); editing.finish(); assert.equal(at('a').userData.color, 50);
    delete globalThis.document;
  } finally { await server.close(); }
});
