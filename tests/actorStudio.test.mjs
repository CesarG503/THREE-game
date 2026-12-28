import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const server = await createServer({ configFile: false, cacheDir: join(tmpdir(), 'viper-actor-studio-test-cache'), server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const { ActorStudio } = await server.ssrLoadModule('/src/client/ui/actors/studio/ActorStudio.ts');
const { EditorCommandHistory } = await server.ssrLoadModule('/src/client/editor/history/EditorCommandHistory.ts');

test('history head follows undo, redo, and replacement after undo', () => {
  const history = new EditorCommandHistory();
  const first = { name: 'first', execute() {}, undo() {} };
  const second = { name: 'second', execute() {}, undo() {} };
  const replacement = { name: 'replacement', execute() {}, undo() {} };
  assert.equal(history.head, null);
  history.execute(first);
  history.execute(second);
  assert.equal(history.head, second);
  history.undo();
  assert.equal(history.head, first);
  history.redo();
  assert.equal(history.head, second);
  history.undo();
  history.execute(replacement);
  assert.equal(history.head, replacement);
  history.clear();
  assert.equal(history.head, null);
});

test('tool shortcuts defer to flight and ignore repeated keys', () => {
  globalThis.Element ??= class Element {};
  const chosen = [];
  const studio = { camera: { flying: false }, dialog: null, setTool: tool => chosen.push(tool) };
  const event = (key, repeat = false) => ({ key, code: 'Key' + key.toUpperCase(), repeat, target: null, preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(ActorStudio.prototype.onKey.call(studio, event('w')), true);
  assert.deepEqual(chosen, ['move']);
  ActorStudio.prototype.onKey.call(studio, event('w', true));
  assert.deepEqual(chosen, ['move']);
  studio.camera.flying = true;
  assert.equal(ActorStudio.prototype.onKey.call(studio, event('w')), false);
  assert.deepEqual(chosen, ['move']);
});

test.after(async () => { await server.close(); });
