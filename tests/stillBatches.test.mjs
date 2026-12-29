import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('still batches preserve editable objects across render passes', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { MapVisualZones } = await server.ssrLoadModule('/src/client/map/MapVisualZones.ts');
    const scene = new THREE.Scene(), zones = new MapVisualZones(scene);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000); camera.position.z = 10; camera.updateMatrixWorld();
    const source = new THREE.Texture(); source.offset.set(.2, .3); source.repeat.set(.4, .7); source.rotation = .2;
    const objects = Array.from({ length: 4 }, () => {
      const material = new THREE.MeshStandardMaterial({ map: source.clone() });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
      mesh.userData.isEditableMapObject = true; mesh.userData.mapObjectType = 'wall'; scene.add(mesh); return mesh;
    });
    const render = (now, fn = () => {}) => zones.render(camera, 100, fn, now);
    const batch = () => scene.children.find(o => o.name === 'still-batch');
    render(0); render(1100, () => { assert.ok(batch()); assert.ok(objects.some(o => !o.visible)); });
    for (let n = 0; n < 10 && objects.some(o => o.visible); n++) render(1200 + n);
    render(1300, () => { assert.equal(scene.children.filter(o => o.name === 'still-batch').length, 1); assert.ok(objects.every(o => !o.visible)); });
    assert.ok(objects.every(o => o.visible)); assert.equal(batch().visible, false);
    const expected = new THREE.Vector2().fromBufferAttribute(objects[0].geometry.attributes.uv, 0); source.updateMatrix(); expected.applyMatrix3(source.matrix);
    const actual = new THREE.Vector2().fromBufferAttribute(batch().geometry.attributes.uv, 0); assert.ok(expected.distanceTo(actual) < 1e-6);
    // What only moves follows inside its batch; mirrored, it has to leave.
    const has = (x) => { const m = new THREE.Matrix4(); return [0, 1, 2, 3].some((i) => { batch().getMatrixAt(i, m); return m.elements[12] === x; }); };
    objects[0].position.x = 2;
    render(1400, () => { assert.equal(objects[0].visible, false); assert.ok(has(2)); });
    objects[0].scale.x = -1; render(1450, () => assert.equal(objects[0].visible, true)); objects[0].scale.x = 1;
    objects[1].material.color.set('red'); render(1500, () => assert.equal(objects[1].visible, true));
    objects[2].material.map = new THREE.Texture(); render(1600, () => assert.equal(objects[2].visible, true));
    objects[3].visible = false; render(1700); assert.equal(batch(), undefined);
    objects[3].visible = true; scene.remove(objects[2]);
    assert.throws(() => render(1800, () => { throw new Error('draw'); }), /draw/);
    assert.ok(objects.filter(o => o.parent).every(o => o.visible));
    zones.dispose(); assert.equal(batch(), undefined);
  } finally { await server.close(); }
});

test('ineligible materials and logic stay unbatched', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { StillBatches } = await server.ssrLoadModule('/src/client/map/StillBatches.ts');
    const scene = new THREE.Scene(), manager = new StillBatches(scene), hidden = [];
    const objects = Array.from({ length: 4 }, (_, i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      Object.assign(mesh.userData, { isEditableMapObject: true, mapObjectType: 'wall' });
      if (i === 0) mesh.material.transparent = true;
      if (i === 1) mesh.userData.logicProperties = { sequences: [{}] };
      if (i === 2) mesh.userData.textureSettings = { subsurface: { enabled: true } };
      if (i === 3) mesh.onBeforeRender = () => {};
      scene.add(mesh); return mesh;
    });
    manager.prepare(hidden, 0); manager.prepare(hidden, 2000);
    assert.equal(scene.children.length, 4); assert.ok(objects.every(o => o.visible));
    manager.dispose();
  } finally { await server.close(); }
});
