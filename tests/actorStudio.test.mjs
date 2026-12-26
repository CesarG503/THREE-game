import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { InteractionCoordinator } = await server.ssrLoadModule('/src/client/input/InteractionCoordinator.ts');
const { SceneManager } = await server.ssrLoadModule('/src/client/core/SceneManager.ts');
after(() => server.close());

test('studio blocks movement and tools even during a gesture and owns keyboard shortcuts', () => {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { activeElement: null });
  let keys = 0, opened = 0;
  const game = { gameMode: 'editor', actorStudio: { active: true, handleKey(e) { keys++; return ['e', 'escape'].includes(e.key.toLowerCase()); } },
    isAnyEditorUIOpen: () => false, sceneManager: { renderer: { domElement: {} } },
    inventoryManager: { getCurrentItem: () => ({ type: 'weapon' }) }, constructionMenu: { toggle() { opened++; } },
    cameraController: { setUIOpen() {}, togglePause() { throw new Error('pause opened'); } }, inputManager: { reset() {} } };
  const c = new InteractionCoordinator(game); game.interaction = c;
  assert.equal(c.state, 'studio'); assert.equal(c.blocksMovement, true); assert.equal(c.canBuild, false); assert.equal(c.weaponEquipped, false); assert.equal(c.activeTool, 'edit');
  assert.equal(c.begin('pick', () => {}), true); assert.equal(c.blocksMovement, true);
  for (const key of ['e', 'Escape']) window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  assert.equal(keys, 2); assert.equal(opened, 0); c.dispose();
});

test('canvas insets resize all cameras and restore the original inline styles', () => {
  globalThis.window = { innerWidth: 1200, innerHeight: 800 };
  const style = { position: 'absolute', left: '2px', top: '3px', width: '40px', height: '50px' }, original = { ...style };
  const camera = () => ({ aspect: 0, updateProjectionMatrix() {} });
  const manager = Object.create(SceneManager.prototype);
  Object.assign(manager, { renderer: { domElement: { style }, setSize(w, h) { style.width = `${w}px`; style.height = `${h}px`; } }, camera: camera(), deathScene: { camera: camera() }, cameraShaders: { resize(w, h) { this.size = [w, h]; } } });
  manager.setViewportInsets({ left: 48, top: 44, right: 292, bottom: 44 });
  assert.equal(style.left, '48px'); assert.equal(style.top, '44px'); assert.equal(manager.camera.aspect, 860 / 712); assert.deepEqual(manager.cameraShaders.size, [860, 712]);
  manager.setViewportInsets(null); assert.deepEqual(style, original); assert.equal(manager.camera.aspect, 1.5);
});
