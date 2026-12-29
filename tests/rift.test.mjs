import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
after(() => vite.close());
const load = (name) => vite.ssrLoadModule('/' + name + '.ts');
const { makeRift, riftPoint, riftMask, MAX_RIFTS } = await load('server/shared/rift');
const { RoomRifts } = await load('server/game/RoomRifts');
const { RiftGround } = await load('src/client/magic/RiftGround');
const { makeChannel } = await load('src/client/magic/RiftChannel');
const { TerrainField } = await load('src/client/terrain/TerrainField');
const { normalizeTerrain } = await load('src/client/terrain/TerrainSettings');
const pos = { x: 0, y: 1, z: 0 },
  aim = { dx: 0, dz: -1, tilt: 0.45 };
const cast = (options = {}, vector = aim) => makeRift('id', 'one', 100, pos, vector, options);

test('RIFT rejects invalid axes, normalizes tilt, keeps caster safe and limits room history', () => {
  assert.equal(cast({}, { dx: 0, dz: 0, tilt: 0 }), null);
  assert.equal(cast({}, { ...aim, tilt: Infinity }), null);
  const c = cast({ length: 1e5, depth: -5 }, { ...aim, dx: 5, tilt: -6 });
  assert.deepEqual([c.length, c.depth, c.tilt], [65, 4, -1]);
  assert.equal(riftMask(c, 0, 0), 0);
  const p = riftPoint(c, 19);
  assert.equal(riftMask(c, p.x, p.z), 1);
  const r = new RoomRifts();
  const fire = (t) => r.cast('one', pos, aim, {}, t, () => 'shot');
  const first = fire(0);
  assert.ok(first.live);
  assert.equal(fire(500), undefined);
  assert.equal(r.snapshot().live, undefined);
  for (let i = 1; i <= MAX_RIFTS; i++) fire(i * 7100);
  assert.equal(r.snapshot().cuts.length, MAX_RIFTS);
  assert.equal(
    r.snapshot().cuts.find((x) => x.id === first.live),
    undefined,
  );
  assert.deepEqual(r.clear().cuts, []);
});

test('RIFT preserves saved terrain, removes grass and never stacks depth at crossings', () => {
  const original = normalizeTerrain({
    enabled: true,
    height: 0,
    baseHeight: 4,
    spawnPlateau: 0,
    grassEnabled: true,
  });
  const c = cast(),
    point = riftPoint(c, 14);
  const mark = { tool: 'lower', ...point, radius: 32, height: 0, strength: 11, fracture: c };
  const f = new TerrainField({ ...original, strokes: [mark, mark] });
  assert.equal(f.height(0, 0), 4);
  assert.equal(f.height(0, -19), -7);
  assert.equal(f.height(13, -19), 4);
  assert.equal(f.sample(0, -21).grassMask, 0);
  assert.equal(f.grassDensity(0, -21, 0, null), 0);
  assert.equal(new TerrainField(original).height(0, -19), 4);
  assert.deepEqual(original.strokes, []);
});

test('RIFT actually changes Rapier ground, keeps ceilings and restores the original collider', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), groundBody);
  const ceiling = world.createCollider(
    RAPIER.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, 10, 0),
    groundBody,
  );
  const groundGroup = new THREE.Group(),
    mesh = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 100));
  mesh.userData.mapObjectType = 'environment_ground';
  groundGroup.add(mesh);
  const orig = mesh.geometry;
  const g = {
    groundGroup,
    groundBody,
    world,
    groundColliders: [floor, ceiling],
    proceduralTerrain: { settings: { enabled: false } },
    environmentConfig: {},
    sceneManager: { scene: new THREE.Scene() },
  };
  const ground = new RiftGround(g);
  const height = (x, z) =>
    4 - world.castRay(new RAPIER.Ray({ x, y: 4, z }, { x: 0, y: -1, z: 0 }), 50, true).timeOfImpact;
  world.step();
  assert.equal(height(0, -15), 0);
  ground.floorCount = 1;
  ground.rebuild([cast()]);
  const dispose = makeChannel(g, cast(), { value: 0 });
  world.step();
  assert.equal(floor.isEnabled(), false);
  assert.equal(ceiling.isEnabled(), true);
  assert.ok(Math.abs(height(0, -15) + 11) < 0.01);
  assert.equal(height(0, 0), 0);
  assert.equal(height(15, -15), 0);
  ground.reset();
  dispose();
  world.step();
  assert.equal(height(0, -15), 0);
  assert.equal(mesh.geometry, orig);
  assert.equal(world.colliders.len(), 2);
  assert.equal(g.sceneManager.scene.children.length, 0);
  world.free();
});

test('Play uses the role kit, rejects unauthorized casts and keeps the spell settings on transfer', async () => {
  const { MessageRouter } = await load('server/handlers/MessageRouter');
  const { registerHandlers } = await load('server/handlers/Handlers');
  const router = new MessageRouter();
  registerHandlers(router);
  const rifts = new RoomRifts(),
    updates = [],
    drops = new Map();
  const roomId = 'test',
    session = {
      stage: 'lobby',
      isReady: () => true,
      seats: new Map([
        ['a', { role: 'mage' }],
        ['b', { role: 'scout' }],
      ]),
      rules: { riftKits: [{ role: 'mage', slot: 4, settings: { damage: 26, depth: 14, cascade: false } }] },
    };
  const room = {
    rifts: new Map([[roomId, rifts]]),
    sessions: new Map([[roomId, session]]),
    getPlayer: () => ({ position: pos, state: {} }),
    combat: { isDead: () => false, registerShot: () => ({ projectileId: 'shot' }) },
    addGroundItem: (_, item) => drops.set(item.dropId, item),
    getGroundItem: (_, id) => drops.get(id),
    removeGroundItem: (_, id) => drops.delete(id),
    broadcast: (_, update) => updates.push(update),
  };
  const fire = { ...aim, slot: 4, uid: 'wand', rift: { damage: 149, depth: 18 } };
  const send = (playerId, actionType = 'riftCast', data = fire) =>
    router.dispatch({ roomId, playerId, room, ws: { editor: false } }, { type: 'playerAction', actionType, data });
  await send('a');
  session.stage = 'game';
  await send('b');
  await send('a', 'riftCast', { ...fire, slot: 3 });
  assert.equal(updates.length, 0);
  await send('a');
  assert.equal(updates[0].cuts[0].damage, 26);
  const drop = {
    dropId: 'drop',
    itemData: { id: 'magic_rift', uid: 'wand', rift: { damage: 150 } },
    position: pos,
    direction: aim,
    slot: 4,
  };
  await send('b', 'dropItem', structuredClone(drop));
  assert.equal(drops.size, 0);
  await send('a', 'dropItem', drop);
  await send('b', 'pickupItem', { dropId: 'drop' });
  await send('b', 'riftCast', { ...fire, slot: 1 });
  assert.equal(updates.length, 4);
  const cut = updates.at(-1).cuts.at(-1);
  assert.deepEqual([cut.owner, cut.damage, cut.depth, cut.cascade], ['b', 26, 14, false]);
});

test('RIFT keeps the walls, stream and waterfall inside the map when cast along an edge', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
  const scene = new THREE.Scene();
  const g = {
    world,
    sceneManager: { scene },
    environmentConfig: { shapeType: 'rect', mapSizeX: 30, mapSizeZ: 80 },
    proceduralTerrain: { settings: { enabled: false } },
  };
  const dispose = makeChannel(g, { ...cast(), x: 14, z: 10 }, { value: 0 });
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry.computeBoundingBox();
    assert.ok(obj.geometry.boundingBox.max.x <= 15);
    assert.ok(obj.geometry.boundingBox.min.x >= -15);
  });
  dispose();
  world.free();
});

test('RIFT joins both arms of a crossing in Rapier, including the two end caps and the water', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
  const scene = new THREE.Scene();
  const g = {
    sceneManager: { scene },
    environmentConfig: {},
    proceduralTerrain: { settings: { enabled: false } },
    world,
  };
  const straight = cast();
  const cross = { ...cast({}, { dx: 1, dz: 0, tilt: 0 }), x: -23.6, z: -23.6, id: 'other' };
  for (const cuts of [
    [straight, cross],
    [cross, straight],
    [straight, cross, { ...straight, id: 'again' }],
    [straight, { ...cross, x: -4 }],
    [straight, { ...cross, depth: 16 }],
  ]) {
    const dispose = makeChannel(g, cuts, { value: 1 });
    world.step();
    assert.equal(world.colliders.len(), 1);
    for (const y of [-1, -6, -10]) {
      const along = (x, z, dx, dz) => world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: 0, z: dz }), 15, true);
      assert.equal(along(0, -16, 0, -1), null, 'wall across the original cut');
      if (cuts[1].x < -5) assert.equal(along(-7, -23.6, 1, 0), null, 'wall across the second cut');
    }
    const floor = world.castRay(new RAPIER.Ray({ x: 0, y: 1, z: -23.6 }, { x: 0, y: -1, z: 0 }), 25, true);
    assert.ok(Math.abs(floor.timeOfImpact - 1 - Math.max(...cuts.map((c) => c.depth))) < 0.001);
    const group = scene.getObjectByName('RIFT · cauce');
    group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.24, 3, -23.23), new THREE.Vector3(0, -1, 0));
    const water = [];
    for (const mesh of group.children.filter((o) => o.geometry?.attributes?.fall))
      THREE.Mesh.prototype.raycast.call(mesh, ray, water);
    assert.equal(water.length, 1);
    assert.ok(Math.abs(water[0].point.y + 9) < 0.01);
    dispose();
    assert.equal(world.colliders.len(), 0);
  }
  world.free();
});

test('RIFT breaks the rotated footprint and respects remaining supports, fixed pieces and floating props', async () => {
  const { structuralBreaks } = await load('src/client/magic/RiftStructures');
  const scene = new THREE.Scene();
  const box = (x, y, z, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.userData = { isEditableMapObject: true, mapObjectType: 'wall' };
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const first = box(0, 9, -16, 1, 18, 1);
  const second = box(9, 9, -16, 1, 18, 1);
  const beam = box(4.5, 18.5, -16, 11, 1, 1);
  const peak = box(6, 20, -16, 2, 2, 1);
  const fixed = box(1, 1, -9, 1, 2, 1);
  fixed.userData.logicProperties = { indestructible: true };
  box(8, 23, -16, 2, 1, 1);
  const wide = box(6, 1, -26, 6, 2, 0.2);
  wide.rotation.y = Math.PI / 4;
  const direct = cast();
  const breaks = (cuts) => structuralBreaks(scene, cuts, () => 0).map((b) => b.object);
  assert.deepEqual(breaks([cast({ breakProps: false })]), []);
  assert.deepEqual(breaks([direct]), [first, wide]);
  assert.deepEqual(breaks([direct, { ...direct, x: 9 }]), [first, second, wide, beam, peak]);
  assert.deepEqual(breaks([{ ...direct, x: 9 }]), [second, wide]);
});

test('RIFT collapses inset wall courses but keeps a floating panel separate', async () => {
  const { structuralBreaks } = await load('src/client/magic/RiftStructures');
  const scene = new THREE.Scene();
  const panels = [1.4, 4.28, 7.16, 10.04, 13.55].map((y) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.5));
    mesh.userData = { isEditableMapObject: true, mapObjectType: 'wall' };
    mesh.position.set(0, y, -18);
    scene.add(mesh);
    return mesh;
  });
  const hits = structuralBreaks(scene, [cast()], () => 0);
  assert.deepEqual(
    hits.map((h) => h.object),
    panels.slice(0, 4),
  );
  assert.deepEqual(
    hits.map((h) => h.collapse),
    [false, true, true, true],
  );
});

test('RIFT raised lips never refill a procedural crossing, even with reversed arrival order', () => {
  const original = normalizeTerrain({ enabled: true, height: 0, baseHeight: 4, spawnPlateau: 0 });
  const a = cast(),
    b = { ...a, x: -23.6, z: -23.6, dx: 1, dz: 0 };
  for (const order of [
    [a, b],
    [b, a],
  ]) {
    const field = new TerrainField({
      ...original,
      strokes: order.map((c) => ({ tool: 'lower', ...riftPoint(c, 20), radius: 32, strength: 11, fracture: c })),
    });
    assert.ok(field.height(7, -11) > 4);
    assert.equal(field.height(7, -23.6), -7);
    assert.equal(field.height(0, -23.6), -7);
    assert.equal(field.height(11, -11), 4);
  }
});

test('RIFT handles 100 dense arrangements at the ten-cut room limit without clipping shared edges twice', async () => {
  const { basin } = await load('src/client/magic/RiftBasin');
  const g = { proceduralTerrain: { settings: { enabled: false } }, environmentConfig: {} };
  for (let k = 0; k < 100; k++) {
    const cuts = Array.from({ length: MAX_RIFTS }, (_, i) =>
      makeRift(
        String(i),
        String(i),
        1,
        { x: Math.sin(i * k) * 5, y: 1, z: -23 },
        { dx: Math.sin(i + k), dz: Math.cos(i + k), tilt: 0 },
        { depth: 4 + (i % 4) },
      ),
    );
    const shape = basin(g, cuts);
    assert.equal(shape.walls.length, 4);
    assert.ok(shape.water.length);
    for (const surface of shape.water) assert.ok(Number.isFinite(surface.level));
    assert.equal(new Set(shape.water.flatMap((w) => w.sources)).size, MAX_RIFTS);
  }
});

test('RIFT has stable branching geometry across frame rates and frees its pool', async () => {
  const { SpellLightning } = await load('src/client/magic/lightning/SpellLightning');
  const scene = new THREE.Group();
  const generate = () => {
    const lightning = new SpellLightning(scene, 2);
    lightning.nodes[1].set(-7, 9, 13);
    lightning.nodes[3].set(5, 3, 14);
    return lightning;
  };
  const first = generate(),
    second = generate();
  first.update(0.1, 1);
  first.update(0.2, 1);
  first.update(1.521, 1);
  second.update(1.52, 1);
  for (let i = 0; i < 2; i++) {
    const geo = scene.children[0].children[i].geometry;
    const other = scene.children[1].children[i].geometry;
    assert.ok(geo.drawRange.count > 0 && Number.isFinite(geo.drawRange.count));
    assert.equal(geo.drawRange.count, other.drawRange.count);
    for (let j = 0; j < geo.drawRange.count; j++) {
      const index = geo.index.getX(j);
      assert.equal(index, other.index.getX(j));
      const a = new THREE.Vector3().fromBufferAttribute(geo.attributes.position, index);
      const b = new THREE.Vector3().fromBufferAttribute(other.attributes.position, index);
      assert.ok(a.distanceTo(b) < 1e-5);
    }
  }
  first.dispose();
  second.dispose();
  assert.equal(scene.children.length, 0);
});

test('RIFT collides with the Rapier floor and optionally the actual player collision group', async () => {
  const { RiftPhysics } = await load('src/client/magic/RiftPhysics');
  await RAPIER.init();
  for (const debrisPlayers of [true, false]) {
    const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
    const g = { world, sceneManager: { scene: new THREE.Scene() }, networkManager: { isConnected: false } };
    const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 30).setTranslation(0, -0.5, 0));
    const avatar = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, -12));
    const capsule = world.createCollider(
      RAPIER.ColliderDesc.capsule(0.5, 0.4).setTranslation(0, 0.9, 0).setCollisionGroups(0x0002fffd),
      avatar,
    );
    const physics = new RiftPhysics(g);
    const c = cast({
      debrisPlayers,
      debrisMass: 7,
      debrisForce: 0,
      debrisCount: 1,
      debrisLife: 8,
      debrisBounce: 30,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    mesh.position.set(0, 4, -12);
    const parts = [{ object: mesh, bounds: new THREE.Box3().setFromObject(mesh), owner: c, collapse: false }];
    assert.equal(physics.launch(c, parts), true);
    assert.equal(world.bodies.len(), 2);
    const shard = physics.batches.get(c.id).chunks[0].body;
    assert.ok(shard.isDynamic());
    assert.ok(Math.abs(shard.mass() - 7) < 0.001);
    let playerHit = false,
      groundHit = false,
      bounced = false;
    for (let i = 0; i < 240; i++) {
      if (i === 70) avatar.setNextKinematicTranslation({ x: 3, y: 0, z: -12 });
      world.step();
      physics.update(610 + (i * 1000) / 60);
      // Broad-phase pairs also include filtered neighbours. Count real contacts only.
      world.contactPair(shard.collider(0), capsule, (m) => {
        if (m.numSolverContacts() > 0) playerHit = true;
      });
      world.contactPair(shard.collider(0), floor, (m) => {
        if (m.numSolverContacts() > 0) groundHit = true;
      });
      if (i === 64) assert.equal(shard.translation().y > 1.5, debrisPlayers);
      if (shard.linvel().y > 0.2) bounced = true;
    }
    assert.equal(playerHit, debrisPlayers);
    assert.equal(groundHit, true);
    assert.equal(bounced, true);
    assert.ok(shard.translation().y > 0);
    physics.update(8610);
    assert.equal(world.colliders.len(), 2);
    assert.equal(world.bodies.len(), 1);
    assert.equal(g.sceneManager.scene.children.length, 0);
    assert.equal(physics.launch({ ...c, debrisPhysics: false }, parts), false);
    world.free();
  }
});

test('RIFT bounds room physics and rejects stale, unauthorized and out-of-range frames', async () => {
  const r = new RoomRifts();
  const fire = (owner) =>
    r.cast(owner, pos, aim, { debrisCount: 24, debrisLife: 4 }, 1000, () => owner).cuts.at(-1);
  const a = fire('a'),
    b = fire('b'),
    c = fire('c');
  assert.equal(a.debrisCount + b.debrisCount, 36);
  assert.equal(c.debrisPhysics, false);
  const first = { id: a.id, shape: [60, 45, 32, 0x112233], pose: [0, 67, -1200, 0, 0, 0, 1000] };
  for (const packet of [
    { ...first, shape: [60, 500, 32, 1] },
    { ...first, pose: [0, 0, 0, 0, 0, 0, 0] },
    { ...first, pose: [1, 3] },
    { ...first, pose: [0, 0, 3000, 0, 0, 0, 1000] },
  ])
    assert.equal(r.debris('a', packet, 1510), undefined);
  assert.equal(r.debris('b', first, 1510), undefined);
  assert.equal(r.debris('a', first, 1100), undefined);
  assert.deepEqual(r.debris('a', first, 1510).shape, first.shape);
  assert.equal(r.debris('a', first, 1560), undefined);
  assert.equal(r.debris('a', { ...first, pose: [3000, 67, -1200, 0, 0, 0, 1000] }, 1610), undefined);
  const second = { id: a.id, pose: [0, 87, -1210, 0, 0, 0, 1000] };
  assert.equal(r.debris('a', second, 1610).shape, undefined);
  const late = r.snapshot(undefined, 1650).debris[0];
  assert.deepEqual(late.pose, second.pose);
  assert.deepEqual(late.shape, first.shape);
  assert.deepEqual(r.transfer('a', 'b', 1700)[0].velocity, [0, 200, -100]);
  assert.equal(r.debris('a', first, 1800), undefined);
  assert.equal(r.debris('b', second, 1800).driver, 'b');
  assert.equal(r.debris('b', second, 5510), undefined);
  assert.deepEqual(r.snapshot(undefined, 5510).debris, []);
  assert.deepEqual(r.clear().debris, []);
});

test('RIFT kinematic replicas follow authoritative movement and a late client receives the latest pose', async () => {
  const { RiftPhysics } = await load('src/client/magic/RiftPhysics');
  await RAPIER.init();
  const r = new RoomRifts(),
    cut = r.cast('a', pos, aim, { debrisCount: 3 }, 1000, () => 'ok').cuts[0];
  let now = 1510,
    n = 0;
  const peer = (id) => ({
    world: new RAPIER.World({ x: 0, y: -20, z: 0 }),
    sceneManager: { scene: new THREE.Scene() },
    networkManager: {
      isConnected: true,
      riftSync: true,
      riftPhysics: true,
      socket: { bufferedAmount: 0 },
      playerId: id,
    },
  });
  const host = peer('a'),
    view = peer('b');
  const run = new RiftPhysics(host),
    other = new RiftPhysics(view);
  host.networkManager.sendPlayerAction = (type, data) => {
    assert.equal(type, 'riftDebris');
    const frame = r.debris('a', data, now);
    assert.ok(frame);
    other.receive(frame, [cut], now);
    n++;
  };
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.5));
  mesh.position.set(0, 4, -18);
  const parts = [{ object: mesh, bounds: new THREE.Box3().setFromObject(mesh), owner: cut, collapse: false }];
  run.launch(cut, parts);
  other.launch(cut, parts);
  assert.equal(other.count, 0);
  for (let i = 0; i <= 60; i++) {
    now = 1510 + Math.round((i * 1000) / 60);
    host.world.step();
    run.update(now);
    other.update(now);
    view.world.step();
  }
  assert.ok(n >= 9 && n <= 11);
  other.update(now + 150);
  view.world.step();
  const latest = r.snapshot(undefined, now + 150).debris[0];
  const replica = other.batches.get(cut.id).chunks[0].body;
  assert.ok(replica.isKinematic());
  assert.ok(Math.abs(replica.translation().y - cut.y - latest.pose[1] * 0.01) < 0.001);
  other.clear();
  other.receive(latest, [cut], now + 150);
  assert.equal(other.count, 3);
  assert.ok(Math.abs(other.batches.get(cut.id).chunks[0].body.translation().y - replicaY(latest)) < 0.001);
  function replicaY(f) {
    return cut.y + f.pose[1] * 0.01;
  }
  other.receive(r.transfer('a', 'b', now + 180)[0], [cut], now + 180);
  assert.ok(other.batches.get(cut.id).chunks[0].body.isDynamic());
  assert.equal(view.world.bodies.len(), 3);
  run.clear();
  other.clear();
  host.world.free();
  view.world.free();
});

test('RIFT lets the room move responsibility before the first falling body is published', () => {
  const r = new RoomRifts();
  const cut = r.cast('a', pos, aim, {}, 1100, () => 'shot').cuts[0];
  const first = { id: cut.id, shape: [50, 50, 50, 0xaabbcc], pose: [0, 30, -1220, 0, 0, 0, 1000] };
  const change = r.transfer('a', 'b', 1300);
  assert.equal(change[0].driver, 'b');
  assert.equal(change[0].pose.length, 0);
  assert.equal(r.debris('a', first, 1620), undefined);
  assert.equal(r.debris('b', first, 1620).driver, 'b');
  assert.equal(r.snapshot(undefined, 1700).cuts[0].owner, 'a');
});
