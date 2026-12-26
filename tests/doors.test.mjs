import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('a door works wherever it is placed: it turns about its hinge, comes back exactly, and only stops whom it should', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const R = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default; await R.init();
    const { startRelativeSequence, stepRelativeSequence, authoredState } = await server.ssrLoadModule('/src/client/utils/RelativeMotion.ts');
    const D = await server.ssrLoadModule('/src/client/utils/Doors.ts');
    const { collectionEntry } = await server.ssrLoadModule('/src/client/procedural/collection/Collection.ts');
    const { planWalk } = await server.ssrLoadModule('/src/client/actors/actorNavigation.ts');
    const world = new R.World({ x: 0, y: -9.8, z: 0 });
    world.createCollider(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0));
    // A long wall along x with the door in its gap, turned a quarter and moved.
    const place = new THREE.Matrix4().compose(new THREE.Vector3(5, 0, -3), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6), new THREE.Vector3(1, 1, 1));
    const here = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(place), turn = new THREE.Quaternion().setFromRotationMatrix(place);
    for (const s of [-1, 1]) world.createCollider(R.ColliderDesc.cuboid(5, 1.5, 0.1).setTranslation(...here(s * 5.55, 1.5, 0).toArray()).setRotation(turn));
    const parts = collectionEntry('door').data.objects.map((o) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(o.pos.x, o.pos.y, o.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), new THREE.Vector3(1, 1, 1)).premultiply(place);
      const obj = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), userData: { uuid: o.uuid, logicProperties: structuredClone(o.logicProperties) } };
      m.decompose(obj.position, obj.quaternion, new THREE.Vector3());
      const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(obj.position.x, obj.position.y, obj.position.z).setRotation(obj.quaternion));
      if (!o.logicProperties.isTraversable) world.createCollider(R.ColliderDesc.cuboid(o.originalScale.x / 2, o.originalScale.y / 2, o.originalScale.z / 2), body);
      obj.userData.rigidBody = body; obj.home = { position: obj.position.clone(), quaternion: obj.quaternion.clone() };
      D.syncDoorBody(obj.userData.rigidBody, obj.userData.logicProperties); return obj;
    });
    world.step();
    const leaf = parts.find((p) => D.doorOf(p)), knobs = parts.filter((p) => p !== leaf);
    assert.equal(knobs.length, 2);
    const seq = (p) => p.userData.logicProperties.sequences[0];
    const run = (seconds, held = false) => { for (let t = 0; t < seconds; t += 1 / 60) for (const p of parts) if (seq(p).active) { stepRelativeSequence(p, seq(p), 1 / 60, () => {}, held); D.syncDoorBody(p.userData.rigidBody, p.userData.logicProperties); } };
    const press = () => { for (const p of parts) if (seq(p).triggerSignals.includes(leaf.userData.uuid)) startRelativeSequence(p, seq(p)); };
    const { hinge, end } = D.doorway(leaf), reach = knobs.map((k) => Math.hypot(k.position.x - hinge.x, k.position.z - hinge.z));

    press(); run(1.5);
    assert.ok(Math.abs(leaf.quaternion.angleTo(leaf.home.quaternion) - Math.PI / 2) < 1e-6);
    assert.ok(Math.abs(Math.hypot(leaf.position.x - hinge.x, leaf.position.z - hinge.z) - 0.52) < 1e-6, 'the hinge stays put');
    knobs.forEach((k, i) => { assert.ok(Math.abs(Math.hypot(k.position.x - hinge.x, k.position.z - hinge.z) - reach[i]) < 1e-4); assert.ok(k.position.distanceTo(leaf.position) < 0.5); });
    assert.ok(D.doorway(leaf).end.distanceTo(end) < 1e-6, 'the opening is the same with the door open');
    assert.ok(leaf.userData.rigidBody.collider(0).isSensor(), 'an open leaf traps nobody');
    for (const p of parts) {
      p.rotation = new THREE.Euler().setFromQuaternion(p.quaternion); const saved = authoredState(p);
      assert.ok(p.home.position.distanceTo(saved.pos) < 1e-6 && new THREE.Quaternion().setFromEuler(new THREE.Euler(saved.rot.x, saved.rot.y, saved.rot.z)).angleTo(p.home.quaternion) < 1e-6, 'an open door is saved closed');
      assert.ok(!('motionOffset' in saved.logicProperties) && !saved.logicProperties.sequences[0].active && !('currentState' in saved.logicProperties.sequences[0]));
    }
    run(6, true); assert.ok(leaf.quaternion.angleTo(leaf.home.quaternion) > 1.5, 'it waits for whoever is under it');
    run(3);
    for (const p of parts) { assert.ok(p.position.distanceTo(p.home.position) < 1e-6); assert.ok(p.quaternion.angleTo(p.home.quaternion) < 1e-6); }
    assert.ok(!leaf.userData.rigidBody.collider(0).isSensor());

    const a = here(0, 0, 3), b = here(0, 0, -3), beside = here(3, 0, 3);
    world.step();
    assert.ok(D.walksThrough(leaf, here(0, 0, 1.5), b) && !D.walksThrough(leaf, a, b) && !D.walksThrough(leaf, here(0, 0, 1.5), beside));
    assert.ok(D.inDoorway(leaf, here(0, 0, 0.3)) && !D.inDoorway(leaf, here(0, 0, 1)) && !D.inDoorway(leaf, here(0, 3.2, 0)));
    const through = planWalk(world, a, b, 1); assert.ok(through.ok && through.length < 6.5, 'a route goes through a closed door');
    // The player's body does meet it.
    const player = new R.Capsule(0.5, 0.4), from = here(0, 1, 1), way = new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
    const hits = (groups) => world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, way, player, 0, 1, true, undefined, groups);
    assert.ok(hits((0x0002 << 16) | 0xfffd) && !hits(D.ACTOR_GROUPS));
    leaf.userData.logicProperties.door.characters = false; D.syncDoorBody(leaf.userData.rigidBody, leaf.userData.logicProperties); world.step();
    const round = planWalk(world, a, b, 1); assert.ok(!round.ok || round.length > 12, 'one they may not open is a wall to them');
  } finally { await server.close(); }
});
