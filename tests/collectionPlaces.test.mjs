import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// A place where nobody fits cannot be reached by any route: the character ends up sent through the wall.
test('homes and buildings: there is room to stand at every place they offer', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three');
    const R = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default; await R.init();
    const { collectionEntry, COLLECTION_IDS } = await server.ssrLoadModule('/src/client/procedural/collection/Collection.ts');
    const { planWalk } = await server.ssrLoadModule('/src/client/actors/actorNavigation.ts');
    const failures = []; let places = 0;
    for (const id of COLLECTION_IDS) {
      const entry = collectionEntry(id); if (entry.category !== 'edificios') continue;
      const world = new R.World({ x: 0, y: -9.8, z: 0 });
      world.createCollider(R.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0));
      for (const o of entry.data.objects) {
        if (o.logicProperties?.isTraversable || o.type.startsWith('logic_')) continue;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), s = o.originalScale;
        world.createCollider(R.ColliderDesc.cuboid(s.x / 2, s.y / 2, s.z / 2).setTranslation(o.pos.x, o.pos.y, o.pos.z).setRotation(q));
      }
      world.step();
      for (const o of entry.data.objects) for (const place of o.logicProperties?.places ?? []) for (const spot of ['approach', 'use']) {
        places++;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), v = place[spot];
        const p = new THREE.Vector3(v.x, v.y, v.z).applyQuaternion(q).add(o.pos);
        // The planner with nowhere to go only answers whether the body fits.
        const plan = planWalk(world, p, p, 1);
        if (!plan.ok) failures.push(`${entry.name}: ${o.customName} (${place.name}, ${spot}) en ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}: ${plan.reason}`);
      }
      world.free();
    }
    assert.ok(places > 10, `${places}`);
    assert.deepEqual(failures, []);
  } finally { await server.close(); }
});
