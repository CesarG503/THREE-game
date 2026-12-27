import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { InteractionCoordinator } = await server.ssrLoadModule('/src/client/input/InteractionCoordinator.ts');
const { SceneManager } = await server.ssrLoadModule('/src/client/core/SceneManager.ts');
const { ActorStudio } = await server.ssrLoadModule('/src/client/ui/actors/studio/ActorStudio.ts');
const THREE = await server.ssrLoadModule('three');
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


test('studio follows the previewed character, also when it starts over, and stays when it is another one', () => {
  globalThis.document = { hasFocus: () => true };
  const studio = Object.create(ActorStudio.prototype), translated = [], position = new THREE.Vector3();
  Object.assign(studio, { game: { actorSystem: { previewState: { status: 'playing', uuid: 'a' }, getBody: () => ({ position }) }, actorShots: null },
    camera: { active: true, dragging: false, orientation: { yaw: 0, pitch: 0 }, view: 'free', translate: d => translated.push(d.clone()), update: () => true },
    cutaway: { update() {} }, follow: true, followPosition: null, tool: 'move', lastFrame: performance.now(), renderAge: 0, view: null });
  studio.update(); position.x = 2; studio.update(); position.x = 10; studio.update();
  assert.deepEqual(translated.map((d) => d.x), [2, 8]);
  studio.game.actorSystem.previewState.uuid = 'b'; position.x = 40; studio.update(); assert.equal(translated.length, 2);
});

test('escape cancels gizmo before route and popover', () => {
  const studio = Object.create(ActorStudio.prototype), calls = [];
  Object.assign(studio, { game: { objectInspector: { transformGizmo: { cancelInteraction: () => { calls.push('gizmo'); return true; } } }, interaction: { state: 'studio' } },
    camera: { active: true, handleKey: () => false }, tool: 'route', adding: false, view: { closePopover: () => calls.push('popover') } });
  assert.equal(studio.handleKey({ key: 'Escape' }), true); assert.deepEqual(calls, ['gizmo']);
});

test('route resumes after another gesture ends and stays off after finishing', () => {
  globalThis.document = { hasFocus: () => true };
  let starts = 0;
  const studio = Object.create(ActorStudio.prototype), overlay = { picking: false, endPick() { this.picking = false; } };
  const panel = { object: { userData: { mapObjectType: 'viper_actor', uuid: 'a' } }, overlay, startStudioRoute() { starts++; overlay.picking = true; }, openTab() {} };
  Object.assign(studio, { game: { actorPanel: panel, actorSystem: { previewState: { status: 'stopped' } }, interaction: { sync() {} } }, camera: { active: true, dragging: false, orientation: { yaw: 0, pitch: 0 }, view: 'free', update: () => true }, cutaway: { update() {} }, tool: 'route', routeActor: 'a', lastFrame: performance.now(), renderAge: 0, view: null });
  studio.update(); assert.equal(starts, 1);
  overlay.picking = false; studio.update(); assert.equal(starts, 2);
  studio.finishTool(); studio.update(); assert.equal(starts, 2); assert.equal(studio.routing, false);
});

test('top view restores roof choice unless the switch was changed', () => {
  const studio = Object.create(ActorStudio.prototype);
  const camera = { view: 'free', lookFrom(view) { this.view = view; } };
  Object.assign(studio, { game: { actorPanel: { object: null, overlay: { refreshControls() {} }, refresh() {} }, actorSystem: {}, sceneManager: { scene: { add() {} } } }, camera, cutaway: { levels: [{ y: 0 }], floor: 0 }, sight: { level: 0, roofsHidden: false, fog: true, grid: false, avatar: true }, topRoofs: null, view: null });
  studio.lookFrom('top'); assert.equal(studio.sight.roofsHidden, true);
  studio.lookFrom('free'); assert.equal(studio.sight.roofsHidden, false);
  studio.lookFrom('top'); studio.setSight({ roofsHidden: true }); studio.lookFrom('free'); assert.equal(studio.sight.roofsHidden, true);
  if (studio.saveTimer) clearTimeout(studio.saveTimer);
});

test('close restores the camera and editor and releases temporary state', () => {
  const calls = [], studio = Object.create(ActorStudio.prototype);
  globalThis.document = { body: { classList: { remove() {} }, style: { removeProperty() {} } } };
  globalThis.localStorage = { setItem() {} };
  const game = { roomId: 'm', objectInspector: { transformGizmo: { cancelInteraction: () => calls.push('gizmo'), setSpace: () => calls.push('space') } },
    interaction: { cancelGesture: () => calls.push('gesture'), sync: () => calls.push('sync') },
    actorPanel: { cancelStudioDrag: () => calls.push('drag'), exitStudio: () => calls.push('panel'), refresh() {} },
    actorSystem: { stopPreview: () => calls.push('preview') }, actorShots: { cancel: () => calls.push('shot') },
    sceneManager: { setViewportInsets: value => { assert.equal(value, null); calls.push('insets'); } }, editorExplorer: { isVisible: false, toggleVisibility: () => calls.push('explorer') } };
  Object.assign(studio, { game, camera: { active: true, pose: {}, settings: {}, close: () => calls.push('camera') }, cutaway: { clear: () => calls.push('cutaway') },
    view: { dispose: () => calls.push('view') }, events: { abort: () => calls.push('events') }, sight: { level: 0 }, explorerWasVisible: true, grid: null });
  studio.close();
  for (const name of ['gizmo', 'gesture', 'drag', 'preview', 'shot', 'camera', 'cutaway', 'view', 'insets', 'panel', 'explorer', 'sync']) assert.ok(calls.includes(name), name);
});

test('studio keys switch route, grid and cast without treating shifted numbers as tools', () => {
  const studio = Object.create(ActorStudio.prototype), selected = [];
  Object.assign(studio, { game: { interaction: { state: 'studio' } }, camera: { active: true, handleKey: () => false }, sight: { grid: false }, castOpen: false, view: null });
  studio.setTool = tool => selected.push(tool); studio.setSight = value => Object.assign(studio.sight, value);
  for (const event of [{ key: '5', code: 'Digit5' }, { key: '%', code: 'Digit5', shiftKey: true }, { key: 'g' }, { key: 'h' }]) assert.equal(studio.handleKey(event), true);
  assert.deepEqual(selected, ['route']); assert.equal(studio.sight.grid, true); assert.equal(studio.castOpen, true);
});

test('Unity tool keys select their corresponding tools', () => {
  const studio = Object.create(ActorStudio.prototype), tools = [];
  Object.assign(studio, { game: { interaction: { state: 'studio' } }, camera: { active: true, handleKey: () => false }, contextMenu: null });
  studio.setTool = tool => tools.push(tool);
  for (const key of ['q', 'w', 'e', 'r', 't', 'v']) assert.equal(studio.handleKey({ key }), true);
  assert.deepEqual(tools, ['hand', 'move', 'rotate', 'scale', 'route', 'select']);
});

test('context menu lists actions appropriate to the target', () => {
  class Element {
    constructor() { this.children = []; this.style = {}; this.dataset = {}; }
    append(...children) { this.children.push(...children); }
    setAttribute() {} addEventListener() {} focus() {} remove() {}
    get firstElementChild() { return this.children[0]; }
    getBoundingClientRect() { return { width: 180, height: 160 }; }
  }
  globalThis.document = { createElement: () => new Element(), body: new Element() };
  const studio = Object.create(ActorStudio.prototype), canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600 }) };
  Object.assign(studio, { camera: { flying: false }, tool: 'move', contextMenu: null, game: { sceneManager: { renderer: { domElement: canvas } }, actorPanel: { definition: { name: 'Luz' } } } });
  studio.select = () => {}; studio.actorId = () => 'a';
  const floor = new THREE.Vector3(1, 0, 1);
  const labels = hit => { studio.mapHit = () => hit; studio.openContext(100, 100); return studio.contextMenu.children.map(item => item.children.join('')); };
  assert.deepEqual(labels({ object: { userData: { uuid: 'a', mapObjectType: 'viper_actor' } }, floor, point: floor }), ['Enfocar (F)', 'Dibujar su ruta (T)', 'Probar', 'Duplicar (Ctrl+D)', 'Borrar (Supr)']);
  assert.deepEqual(labels({ object: null, floor, point: null }), ['Que Luz vaya acá', 'Que Luz pasee por acá', 'Mirar este lugar', 'Agregar un personaje acá']);
  assert.deepEqual(labels({ object: { userData: { uuid: 'b', mapObjectType: 'wall' } }, floor, point: floor }), ['Enfocar (F)', 'Mirar este lugar', 'Duplicar (Ctrl+D)', 'Borrar (Supr)']);
});
