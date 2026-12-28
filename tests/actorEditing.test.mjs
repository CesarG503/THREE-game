import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('actor edits resolve recreated objects and group previews into one command', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { createActorEditor } = await server.ssrLoadModule('/src/client/ui/actors/actorEditing.ts');
    const { EditorCommandHistory } = await server.ssrLoadModule('/src/client/editor/history/EditorCommandHistory.ts');
    const { createDefaultActor } = await server.ssrLoadModule('/server/shared/actorContract.ts');
    let actor = { userData: { uuid: 'actor', logicProperties: { actor: createDefaultActor() } } };
    const updates = [];
    const game = { sceneManager: { scene: { traverse: cb => cb(actor) } }, actorSystem: { notifyEdited: id => updates.push(id) }, broadcastObjectUpdate: obj => updates.push(obj.userData.uuid), editorHistory: new EditorCommandHistory() };
    const editor = createActorEditor(game);
    editor.applyActorEdit(actor, 'Nombre', { ...actor.userData.logicProperties.actor, name: 'Ada' });
    actor = { userData: { uuid: 'actor', logicProperties: { actor: structuredClone(actor.userData.logicProperties.actor) } } };
    assert.equal(game.editorHistory.undo(), true);
    assert.equal(actor.userData.logicProperties.actor.name, 'Personaje');
    assert.equal(game.editorHistory.redo(), true);
    assert.equal(actor.userData.logicProperties.actor.name, 'Ada');
    const drag = editor.beginActorEdit(actor, 'Tamaño');
    drag.preview({ ...actor.userData.logicProperties.actor, scale: 1.5 });
    drag.preview({ ...actor.userData.logicProperties.actor, scale: 2 });
    drag.commit();
    assert.equal(game.editorHistory.undo(), true);
    assert.equal(actor.userData.logicProperties.actor.scale, 1);
    assert.equal(game.editorHistory.undo(), true);
    assert.equal(actor.userData.logicProperties.actor.name, 'Personaje');
    assert.ok(updates.length >= 10);
  } finally { await server.close(); }
});
