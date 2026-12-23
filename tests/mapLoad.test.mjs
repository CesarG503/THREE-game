import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const canvasContext = new Proxy({ fillStyle: '', strokeStyle: '' }, {
  get(target, key) { return key in target ? target[key] : key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}; }
});
const domTarget = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, getElementById() { return null; }, createElement() { return { style: {}, getContext() { return canvasContext; }, toDataURL() { return ''; } }; } });
globalThis.document ??= domTarget();
globalThis.window ??= { ...domTarget(), location: { pathname: '/play/test' } };
globalThis.requestAnimationFrame ??= (callback) => setTimeout(() => callback(performance.now()), 16);
globalThis.cancelAnimationFrame ??= (handle) => clearTimeout(handle);

test('map load creates logic lights, skips broken objects, and preserves unique saved UUID links', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    const { loadMap, saveMap } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const context = {
      sceneManager: { scene: new THREE.Scene() }, world, editableMapObjects: [],
      updateEnvironmentConfig() {}, refreshSettings() {}
    };
    const savedObjects = [
      { type: 'logic_light', uuid: 'light-1', pos: { x: 1, y: 2, z: 3 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 }, logicProperties: { lightType: 'point' } },
      { type: 'wall', uuid: 'bad-object', pos: null, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 } },
      { type: 'interaction_button', uuid: 'button-1', pos: { x: 4, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 }, logicProperties: { holdTime: 0 } },
      { type: 'wall', uuid: 'door-1', pos: { x: 5, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 }, logicProperties: { targetUuid: 'button-1' } },
      { type: 'wall', uuid: 'door-1', pos: { x: 6, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 } },
      { type: 'wall', pos: { x: 7, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 1, y: 1, z: 1 } },
    ];
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try { loadMap.call(context, { objects: savedObjects }); } finally { console.warn = originalWarn; }

    const objects = context.sceneManager.scene.children.filter((obj) => obj.userData.isEditableMapObject);
    assert.equal(objects.length, 5, 'broken object is skipped while remaining objects load');
    assert.ok(warnings.some((line) => line.includes('type=wall') && line.includes('uuid=bad-object')));
    const light = objects.find((obj) => obj.userData.mapObjectType === 'logic_light');
    assert.ok(light?.userData.physicalLight, 'logic_light has a physical light and scene object');
    assert.equal(objects.find((obj) => obj.userData.uuid === 'door-1').userData.logicProperties.targetUuid, 'button-1');
    assert.equal(objects.filter((obj) => obj.userData.uuid === 'door-1').length, 1, 'first unique saved UUID survives');
    assert.ok(objects.every((obj) => typeof obj.userData.uuid === 'string' && obj.userData.uuid.length > 0));
    const savedAgain = saveMap.call(context);
    assert.equal(savedAgain.objects.find((obj) => obj.type === 'interaction_button').uuid, 'button-1');
    assert.equal(savedAgain.objects.find((obj) => obj.uuid === 'door-1').logicProperties.targetUuid, 'button-1');
  } finally {
    await server.close();
  }
});
test('actor definitions survive load and save without sharing the input', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    const { createDefaultActor } = await server.ssrLoadModule('/server/shared/actorContract.ts');
    const { loadMap, saveMap } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
    const context = { sceneManager: { scene: new THREE.Scene() }, world: new RAPIER.World({ x: 0, y: -9.81, z: 0 }), editableMapObjects: [], updateEnvironmentConfig() {}, refreshSettings() {} };
    const actor = createDefaultActor(); actor.scale = 2; actor.name = 'Test';
    const object = { type: 'viper_actor', uuid: 'actor-1', pos: { x: 1, y: 0, z: 3 }, rot: { x: 0, y: 0, z: 0 }, originalScale: { x: 0.8, y: 1.8, z: 0.8 }, logicProperties: { actor } };
    loadMap.call(context, { objects: [object] });
    const loaded = context.sceneManager.scene.children.find((item) => item.userData.mapObjectType === 'viper_actor');
    assert.ok(loaded);
    assert.notEqual(loaded.userData.logicProperties.actor, actor);
    assert.deepEqual(saveMap.call(context).objects[0].logicProperties.actor, actor);
  } finally { await server.close(); }
});
