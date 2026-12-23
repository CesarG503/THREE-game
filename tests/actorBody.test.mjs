import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('actor bodies scale, collide and release Rapier resources', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    const originalLoad = THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load = function () { return new THREE.Texture(); };
    try {
      const { ActorBody } = await server.ssrLoadModule('/src/client/actors/ActorBody.ts');
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0));
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 3, 3).setTranslation(2, 3, 0));
      world.step();
      const beforeBodies = world.bodies.len(), beforeColliders = world.colliders.len();
      const scene = new THREE.Scene();
      const a = new ActorBody(scene, world), b = new ActorBody(scene, world);
      a.setAppearance({ kind: 'skin', assetId: null }); b.setAppearance({ kind: 'skin', assetId: null });
      assert.notEqual(a.emotePlayer, b.emotePlayer);
      const materials = scene.children.map((root) => { let material; root.traverse((node) => { if (!material && node.isMesh) material = node.material; }); return material; });
      assert.ok(materials[0] && materials[1]);
      assert.notEqual(materials[0], materials[1]);
      a.setScale(2); a.placeAt(new THREE.Vector3(0, 0.1, 0), 0);
      assert.equal(a.height, 3.6);
      let blocked = false;
      for (let i = 0; i < 100; i++) { const result = a.moveTowards(new THREE.Vector3(5, 0, 0), 2, 1 / 60); blocked ||= result.blocked; world.step(); }
      assert.ok(blocked); assert.ok(a.position.x < 2); assert.ok(a.position.y >= -0.03);
      a.dispose(); b.dispose();
      assert.equal(world.bodies.len(), beforeBodies); assert.equal(world.colliders.len(), beforeColliders);
    } finally { THREE.TextureLoader.prototype.load = originalLoad; }
  } finally { await server.close(); }
});
