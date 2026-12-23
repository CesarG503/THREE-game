import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const canvasContext = new Proxy({}, { get: (t, k) => k in t ? t[k] : String(k).endsWith('Gradient') ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 1 }) : () => {} });
const domTarget = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, getElementById() { return null; }, createElement() { return { style: {}, getContext() { return canvasContext; }, toDataURL() { return ''; } }; } });
globalThis.document ??= domTarget();
globalThis.window ??= { ...domTarget(), location: { pathname: '/play/test' } };
globalThis.requestAnimationFrame ??= (callback) => setTimeout(() => callback(performance.now()), 16);
globalThis.cancelAnimationFrame ??= (handle) => clearTimeout(handle);

test('saving and reloading a map keeps the look of translucent objects', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    const { loadMap, saveMap } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
    const { MapObjectItem } = await server.ssrLoadModule('/src/client/items/MapObjectItem.ts');
    const context = {
      sceneManager: { scene: new THREE.Scene() }, world: new RAPIER.World({ x: 0, y: -9.81, z: 0 }), editableMapObjects: [],
      updateEnvironmentConfig() {}, refreshSettings() {}
    };
    const types = ['logic_light', 'interactive_collision', 'spawn_point', 'movement_controller', 'damage_controller', 'grass', 'fuel_zone', 'wall', 'stairs'];
    for (const type of types) new MapObjectItem(type, type, type, '', 0xffffff, { x: 2, y: 2, z: 2 })
      .spawnObject(context.sceneManager.scene, context.world, new THREE.Vector3(), 0);
    const faded = new MapObjectItem('stairs', 'faded', 'stairs', '', 0xffffff, { x: 2, y: 2, z: 2 });
    faded.opacity = 0.4;
    faded.spawnObject(context.sceneManager.scene, context.world, new THREE.Vector3(), 0);
    const look = () => context.sceneManager.scene.children.filter((o) => o.userData.isEditableMapObject).map((object) => {
      const materials = [];
      object.traverse((o) => { for (const m of [o.material].flat()) if (m) materials.push([m.type, m.transparent, m.opacity]); });
      return [object.userData.mapObjectType, materials];
    });

    const placed = look();
    assert.ok(placed.flatMap(([, m]) => m).some(([, transparent, opacity]) => transparent && opacity < 1));
    for (let round = 0; round < 3; round++) {
      loadMap.call(context, JSON.parse(JSON.stringify(saveMap.call(context))));
      assert.deepEqual(look(), placed, `round ${round + 1}`);
    }
    assert.ok(look().at(-1)[1].every(([, transparent, opacity]) => transparent && opacity === 0.4), 'a chosen opacity survives');
  } finally {
    await server.close();
  }
});
