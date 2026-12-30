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
  assert.deepEqual([c.length, c.depth, c.tilt], [65, 0.1, -1]);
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
  const dispose = makeChannel(g, cast());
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
      rules: { riftKits: [{ role: 'mage', slot: 4, settings: { damage: 26, depth: 14, cascade: true } }] },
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
  assert.deepEqual([cut.owner, cut.damage, cut.depth, cut.cascade], ['b', 26, 14, undefined]);
});

test('RIFT keeps the dry cut walls inside the map when cast along an edge', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
  const scene = new THREE.Scene();
  const g = {
    world,
    sceneManager: { scene },
    environmentConfig: { shapeType: 'rect', mapSizeX: 30, mapSizeZ: 80 },
    proceduralTerrain: { settings: { enabled: false } },
  };
  const dispose = makeChannel(g, { ...cast(), x: 14, z: 10 });
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry.computeBoundingBox();
    assert.ok(obj.geometry.boundingBox.max.x <= 15);
    assert.ok(obj.geometry.boundingBox.min.x >= -15);
  });
  dispose();
  world.free();
});

test('RIFT joins both arms of a crossing in Rapier, including both end caps without water', async () => {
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
    const dispose = makeChannel(g, cuts);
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
    assert.equal(water.length, 0);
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
    assert.equal(shape.water,undefined);
    for(const layer of shape.walls)assert.ok(layer.outline.length && Number.isFinite(layer.bottom));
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

test('RIFT retains the load-bearing ends and real collision of a partly cut prefab, then frees both',async()=>{
  await RAPIER.init();
  const {structuralBreaks}=await load('src/client/magic/RiftStructures');
  const {RiftRemnants}=await load('src/client/magic/RiftFracture');
  const world=new RAPIER.World({x:0,y:-10,z:0}), scene=new THREE.Scene();
  const prefab=new THREE.Group();
  prefab.position.set(0,0,-12);
  scene.add(prefab);
  function wall(x,y,w,h){
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,1),new THREE.MeshStandardMaterial());
    m.userData={mapObjectType:'wall',isEditableMapObject:true};
    m.position.set(x,y,0);prefab.add(m);return m;
  }
  const foundation=wall(0,2,20,4);
  const center=wall(0,5,2,2);
  wall(8,5,2,2);
  const get=(cuts)=>structuralBreaks(scene,cuts,()=>0);
  assert.deepEqual(get([cast({structuralGravity:false})]).map(b=>b.object),[foundation]);
  assert.equal(get([cast({keepRemnants:false})]).length,3);
  const broken=get([cast()]);
  assert.deepEqual(broken.map(b=>b.object),[foundation,center]);
  const remains=new RiftRemnants({sceneManager:{scene},world});
  remains.reconcile(broken);
  const group=scene.getObjectByName('RIFT · restos de construcción'),piece=group.children[0];
  assert.equal(piece.material[0].color.getHex(),foundation.material.color.getHex());
  assert.equal(piece.geometry.groups.length,2);
  assert.equal(piece.geometry.attributes.position.count,piece.geometry.attributes.uv.count);
  assert.ok(piece.geometry.attributes.position.array.every(Number.isFinite));
  const solid=x=>!!world.castRay(new RAPIER.Ray({x,y:2,z:0},{x:0,y:0,z:-1}),15,true);
  world.step();
  assert.deepEqual([-7,0,7].map(solid),[true,false,true]);
  remains.reconcile(get([cast(),{...cast(),id:'next',x:8}]));
  world.step();
  assert.deepEqual([-7,0,7].map(solid),[true,false,false]);
  assert.equal(world.colliders.len(),1);
  // The last, left-hand footing falls with its existing open face.
  const {PrefabFall}=await load('src/client/magic/RiftCollapse');
  const fragment=scene.getObjectByName('RIFT · restos de construcción');
  const last={...cast(),id:'last',x:-8};
  const game={sceneManager:{scene},world,proceduralTerrain:{settings:{enabled:false}}};
  const fall=new PrefabFall(game,last,[{...broken[0],prefab:'house',owner:last,collapse:true}],remains);
  remains.reconcile([]);
  assert.equal(world.colliders.len(),1);
  assert.equal(world.bodies.len(),1);
  assert.equal(fragment.parent,scene.getObjectByName('RIFT · caída de prefab'));
  const moving=world.bodies.getAll()[0];
  assert.ok(moving.translation().x<0 && moving.isDynamic());
  world.step();
  assert.ok(moving.linvel().y<0);
  let released=0;
  fragment.children[0].geometry.addEventListener('dispose',()=>released++);
  fall.dispose();
  assert.equal(released,1);
  assert.equal(world.colliders.len(),0);
  assert.equal(scene.children.length,1);
  world.free();
});

test('RIFT gravity collapses suspended foundations and their storeys in the affected region',async()=>{
  const {structuralBreaks}=await load('src/client/magic/RiftStructures');
  const scene=new THREE.Scene();
  for(const x of [0,60])for(const y of [6,8,10]){
    const m=new THREE.Mesh(new THREE.BoxGeometry(4,2,1));
    m.userData={mapObjectType:'pillar',isEditableMapObject:true};
    m.position.set(x,y,-14);scene.add(m);
  }
  const hits=structuralBreaks(scene,[cast()],()=>0);
  assert.equal(hits.length,3);
  assert.ok(hits.every(h=>h.collapse&&h.object.position.x===0));
  assert.equal(structuralBreaks(scene,[cast({structuralGravity:false})],()=>0).length,0);
});

test('RIFT scales debris energy and impulse independently, respects caps, settings and self immunity',async()=>{
  const {debrisImpact}=await load('server/shared/rift');
  const hit=(opts={},speed=10,victim='other')=>debrisImpact(cast(opts),{id:'id',shard:0,victim,velocity:[speed*100,0,0]},790);
  assert.equal(hit({},4),undefined);
  assert.equal(hit({},10,'one'),undefined);
  assert.equal(hit({debrisPlayers:false}),undefined);
  assert.equal(hit({debrisPhysics:false}),undefined);
  assert.ok(hit({impactSelf:true},10,'one').damage>0);
  const a=hit(),b=hit({debrisMass:8}),d=hit({},14);
  assert.ok(b.damage>a.damage && d.damage>a.damage && b.impulse.x>a.impulse.x && d.impulse.x>a.impulse.x);
  assert.equal(hit({impactPush:0}).impulse.x,0);
  assert.equal(hit({impactDamage:0}).damage,0);
  const limited=hit({impactMaxDamage:7,impactMaxPush:3},35);
  assert.equal(limited.damage,7);
  assert.ok(Math.abs(Math.hypot(...Object.values(limited.impulse))-3)<1e-6);
});

test('RIFT validates contacts and consumes a shard once per victim across handoff, respawn and late join',async()=>{
  const {CombatTracker}=await load('server/game/CombatTracker');
  const room=new RoomRifts(),combat=new CombatTracker(()=>1600);
  const cut=room.cast('owner',pos,aim,{damage:0},1000,()=> 'shot').cuts[0];
  const id=cut.id;
  const contact={id,shard:0,victim:'v',velocity:[0,-1000,0],damage:10000};
  const at={x:0,y:0,z:-12};
  const packet={id,pose:[0,50,-1200,0,0,0,1000,0,50,-1200,0,0,0,1000],shape:[45,45,45,0,45,45,45,0]};
  assert.equal(room.contact('owner',contact,at,1500),undefined);
  assert.ok(room.debris('owner',packet,1510));
  assert.equal(room.contact('other',contact,at,1520),undefined);
  assert.equal(room.contact('owner',contact,pos,1520),undefined);
  for(const bad of [{victim:'owner'},{velocity:[0,-4000,0]},{shard:-1},{shard:2},{velocity:[1,2]},{velocity:[0,0,0]}])
    assert.equal(room.contact('owner',{...contact,...bad},at,1520),undefined);
  const {event}=room.contact('owner',contact,at,1580);
  assert.equal(event.damage,12);
  combat.recordDebrisHit('r','v',cut,event.damage);
  const death=combat.recordDeath('r','v',{projectileId:'shot',cause:'projectile'},{victim:at},()=>true);
  assert.equal(death.killerDamage,12);
  assert.equal(death.weaponId,'magic_rift');
  assert.equal(death.killerId,'owner');
  combat.recordRespawn('r','v');
  assert.equal(room.contact('owner',contact,at,1581),undefined);
  assert.equal(room.contact('owner',{...contact,shard:1},at,1582),undefined);
  assert.ok(room.contact('owner',{...contact,victim:'second'},at,1583));
  assert.equal(JSON.stringify(room.snapshot(undefined,1600)).includes('riftImpact'),false);
  room.transfer('owner','peer',1610);
  assert.equal(room.contact('peer',contact,at,1850),undefined);
  assert.equal(room.contact('peer',{...contact,shard:1},at,1850),undefined);
  assert.equal(room.contact('owner',{...contact,victim:'last'},at,1850),undefined);
  assert.equal(room.contact('peer',{...contact,victim:'last'},at,9800),undefined);
  room.clear();
  assert.equal(room.contact('peer',contact,at,1850),undefined);
});

test('RIFT reports real Rapier contact once and the victim applies it once, without sending playerHit',async()=>{
  const {RiftPhysics}=await load('src/client/magic/RiftPhysics');
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-20,z:0});
  const avatar=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,0,-12));
  const collider=world.createCollider(RAPIER.ColliderDesc.capsule(.5,.4).setTranslation(0,.9,0).setCollisionGroups(0x0002fffd),avatar);
  let now=610;
  const room=new RoomRifts(), cut=room.cast('one',pos,aim,{debrisCount:1,debrisForce:0},100,()=>'shot').cuts[0];
  const reports=[],impacts=[],damage=[],push=[];
  const host=new RiftPhysics({world,sceneManager:{scene:new THREE.Scene()},networkManager:{
    isConnected:true,riftPhysics:true,riftSync:true,socket:{bufferedAmount:0},playerId:'one',
    remotePlayers:new Map([['v',{collider}]]),sendPlayerAction(type,data){
      if(type==='riftDebris'){room.debris('one',data,now);return;}
      assert.equal(type,'riftContact');reports.push(data);
      const result=room.contact('one',data,{x:0,y:0,z:-12},now);
      if(result)impacts.push(result.event);
    }
  }});
  const victim=new RiftPhysics({character:{takeDamage:(amount)=>damage.push(amount),applyImpulse:v=>push.push(v)},networkManager:{playerId:'v',isConnected:true}});
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,2));mesh.position.set(0,5,-12);
  host.launch(cut,[{object:mesh,bounds:new THREE.Box3().setFromObject(mesh),owner:cut,collapse:true}]);
  for(let i=0;i<150;i++){now=610+Math.round(1000*i/60);world.step();host.update(now)}
  assert.equal(reports.length,1);
  assert.equal(impacts.length,1);
  for(let i=0;i<2;i++)victim.impact(impacts[0],cut,impacts[0].stamp+10);
  assert.equal(damage.length,1);
  assert.ok(damage[0]>0);
  assert.equal(push.length,1);
  assert.ok(push[0].length()>0);
  host.clear();world.free();
});

test('RIFT treats each prefab instance as one building, including loose upper details and outside supports', async()=>{
  const {structuralBreaks}=await load('src/client/magic/RiftStructures');
  const {PrefabFall}=await load('src/client/magic/RiftCollapse');
  const scene=new THREE.Scene(),membership=new Map();
  const box=(x,y,w,h,id)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,1));
    m.position.set(x,y,-15);
    m.userData={mapObjectType:'wall',isEditableMapObject:true};
    scene.add(m);
    if(id)membership.set(m,id);
    return m;
  };
  const a=box(0,1.5,1,3,'A');
  const b=box(10,1.5,1,3,'A');
  const roof=box(5,3.5,12,1,'A');
  const ornament=box(5,6,1,1,'A');
  box(25,1,1,2,'B');box(26,7,2,1,'B');
  const left=cast(),right={...cast(),id:'right',time:8000,x:10};
  const get=cuts=>structuralBreaks(scene,cuts,()=>0,m=>membership.get(m));
  assert.deepEqual(get([left]).map(h=>h.object),[a]);
  const hits=get([left,right]);
  assert.deepEqual(new Set(hits.map(h=>h.object)),new Set([a,b,roof,ornament]));
  const fallen=hits.filter(h=>h.prefab==='A');
  assert.equal(fallen.length,3);
  assert.ok(fallen.every(h=>h.collapse && h.owner.id==='right'));
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-20,z:0});
  const game={sceneManager:{scene},world,proceduralTerrain:{settings:{enabled:false}}};
  const fall=new PrefabFall(game,right,fallen);
  const group=scene.getObjectByName('RIFT · caída de prefab');
  assert.equal(group.children.length,3);
  const y=group.position.y;
  assert.equal(world.bodies.len(),1);
  assert.equal(world.colliders.len(),3);
  for(let i=1;i<=18;i++){world.step();fall.update(8510+i*1000/60)}
  assert.ok(group.position.y<y);
  assert.equal(roof.position.y,3.5);
  fall.dispose();assert.equal(group.parent,null);assert.equal(world.bodies.len(),0);world.free();
  const column=box(5,1.5,1,3,null);
  column.userData.logicProperties={indestructible:true};
  assert.deepEqual(get([left,right]).map(h=>h.object),[a,b]);
});

test('RIFT drops only the disconnected half of a split elevated slab',async()=>{
  const {structuralBreaks}=await load('src/client/magic/RiftStructures');
  const {RiftRemnants}=await load('src/client/magic/RiftFracture');
  await RAPIER.init();
  const scene=new THREE.Scene(),world=new RAPIER.World({x:0,y:-20,z:0});
  for(const [x,y,w,h] of [[-8,.75,1,1.5],[0,1.75,20,.5]]){
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,1));
    m.userData={mapObjectType:'wall',isEditableMapObject:true};m.position.set(x,y,-12);scene.add(m);
  }
  const broken=structuralBreaks(scene,[cast()],()=>0);
  assert.equal(broken[0].detached.length,1);
  const remains=new RiftRemnants({world,sceneManager:{scene}});
  const loose=remains.separated(broken[0]);
  assert.ok(new THREE.Box3().setFromObject(loose.group).min.x>0);
  loose.dispose();
  remains.reconcile(broken);world.step();
  const solid=x=>!!world.castRay(new RAPIER.Ray({x,y:4,z:-12},{x:0,y:-1,z:0}),10,true);
  assert.deepEqual([-7,0,7].map(solid),[true,false,false]);
  remains.reconcile([]);world.free();
});

test('RIFT uses decimetre depths, preserves map water and has no spell water even on old kits',async()=>{
  const c=cast({depth:.1,cascade:true});
  assert.equal(c.depth,.1);
  assert.equal(cast({depth:2.37}).depth,2.4);
  assert.equal('cascade' in c,false);
  const settings=normalizeTerrain({enabled:true,height:0,baseHeight:0,waterEnabled:true});
  const point=riftPoint(c,12);
  const old=new TerrainField(settings);
  const changed=new TerrainField({...settings,strokes:[{tool:'lower',...point,radius:32,height:0,strength:.1,fracture:c}]});
  const a=old.sample(point.x,point.z),b=changed.sample(point.x,point.z);
  assert.ok(Math.abs(a.height-b.height-.1)<1e-5);
  assert.equal(a.water,b.water);
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-20,z:0}),scene=new THREE.Scene();
  const dispose=makeChannel({world,sceneManager:{scene},environmentConfig:{},proceduralTerrain:{settings:{enabled:false}}},c);
  world.step();
  const ray=new RAPIER.Ray({x:0,y:1,z:-12},{x:0,y:-1,z:0});
  assert.ok(Math.abs(world.castRay(ray,3,true).timeOfImpact-1.1)<1e-5);
  assert.ok(!scene.children[0].children.some(m=>m.material.isShaderMaterial));
  dispose();world.free();
});

test('RIFT ridge surface follows the same moving profile as the player and recedes on cancel',async()=>{
  const {RiftRidge,ridgeLift}=await load('src/client/magic/RiftRidge');
  const ridge=new RiftRidge(),c=cast();
  const p=riftPoint(c,20,5.1);
  ridge.update(c,null,0,1,1);
  const first=ridge.lift(p.x,p.z);
  assert.ok(first>1.45 && first<2.55);
  assert.equal(ridge.lift(0,-20),0);
  assert.equal(ridgeLift({...c,ridgeHeight:0},p.x,p.z,1,1),0);
  ridge.update(c,null,0,1.5,1);
  assert.notEqual(ridge.lift(p.x,p.z),first);
  const rotated=cast({},{dx:1,dz:0,tilt:0});
  const before=ridge.lift(p.x,p.z);
  ridge.update(rotated,null,0,1.54,1);
  assert.ok(ridge.lift(p.x,p.z)>0 && ridge.lift(p.x,p.z)<before);
  const rising=ridge.lift(20,5);
  assert.ok(rising>0&&rising<.7);
  ridge.update(rotated,null,0,1.81,1);
  assert.equal(ridge.lift(p.x,p.z),0);
  assert.ok(ridge.lift(20,5)>rising);
  ridge.update(rotated,null,0,1.85,0);
  assert.equal(ridge.lift(20,5),0);
});

test('RIFT physical collapse strikes an actual player or wall, validates energy, commits once and persists destruction',async()=>{
  const {PrefabFall}=await load('src/client/magic/RiftCollapse');
  const {structuralBreaks}=await load('src/client/magic/RiftStructures');
  const {RiftPhysics}=await load('src/client/magic/RiftPhysics');
  const {crushImpact}=await load('server/shared/rift');
  await RAPIER.init();
  for(const kind of ['wall','player','protected','disabled']){
    const world=new RAPIER.World({x:0,y:-20,z:0}),scene=new THREE.Scene(),room=new RoomRifts();
    const cut=room.cast('one',pos,aim,{chainBreak:kind!=='disabled',fallDensity:40,fallStrength:1,fallMaxDamage:500},1000,()=>'shot').cuts[0];
    const box=(x,y,w,h,id)=>{
      const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,1),new THREE.MeshStandardMaterial());
      o.position.set(x,y,-13);
      o.userData={uuid:id,isEditableMapObject:true,mapObjectType:'wall'};
      scene.add(o);return o;
    };
    const roof=box(8,9,3,1,'roof'),target=box(8,1,2,2,'ground-wall');
    const body=world.createRigidBody((kind==='player'?RAPIER.RigidBodyDesc.kinematicPositionBased():RAPIER.RigidBodyDesc.fixed()).setTranslation(8,1,-13));
    const col=world.createCollider(kind==='player'?RAPIER.ColliderDesc.capsule(.55,.45).setCollisionGroups(0x0002fffd):RAPIER.ColliderDesc.cuboid(1,1,.5),body);
    if(kind==='protected')target.userData.logicProperties={indestructible:true};
    if(kind!=='player')target.userData.rigidBody=body;
    let now=1510;
    const contacts=[],shots=[],broken=[],reports=[];
    const position=id=>id==='two'?{x:8,y:0,z:-13}:undefined;
    const net={isConnected:true,riftSync:true,playerId:'one',remotePlayers:new Map(kind==='player'?[['two',{collider:col}]]:[]),
      sendPlayerAction(action,msg){
        assert.equal(action,'riftFall');
        const result=room.fall('one',msg,position,now);
        assert.ok(result,'valid fall frame '+JSON.stringify(msg));
        reports.push(result.frame);
        if(msg.done){
          contacts.push(msg);
          assert.equal(room.fall('one',msg,position,now+100),undefined);
          shots.push(...result.victims.values());
          broken.push(...(result.frame.crushed??[]));
        }
      }
    };
    const events={shatter(list){assert.ok(list[0].fallSpeed>7)},crush(){assert.fail()},impact(){assert.fail()}};
    const rig=new PrefabFall({world,sceneManager:{scene},networkManager:net},cut,[{object:roof,owner:cut,bounds:new THREE.Box3().setFromObject(roof),collapse:true,solid:true}],undefined,events,now);
    for(let i=1;i<=100;i++){
      now=1510+Math.round(i*1000/60);
      world.step();rig.update(now);
      if(i===15){
        const replay=room.snapshot(undefined,now);
        assert.equal(replay.falls.length,1);
        assert.ok(replay.falls[0].pose[1]<9);
        assert.equal(room.fall('two',replay.falls[0],position,now),undefined);
      }
    }
    assert.equal(contacts.length,1);
    assert.ok(reports.length<15);
    assert.equal(rig.active,false);
    const late=room.snapshot(undefined,now);
    assert.equal(late.falls.length,0);
    assert.deepEqual(broken,kind==='wall'?['ground-wall']:[]);
    assert.deepEqual(late.cuts[0].crushed??[],broken);
    assert.equal(structuralBreaks(scene,[cut],()=>0).some(p=>p.object===target),kind==='wall');
    assert.equal(shots.length,kind==='player'?1:0);
    if(kind==='player'){
      const result=shots[0],frame=reports.at(-1);
      assert.ok(result.damage>0);
      assert.ok(crushImpact({...cut,fallDensity:80},frame,'two').damage>result.damage);
      assert.ok(crushImpact(cut,{...frame,pose:[8,6,-13]},'two').damage<result.damage);
      assert.equal(crushImpact({...cut,fallPlayers:false},frame,'two'),undefined);
      assert.equal(crushImpact({...cut,fallMinHeight:10},frame,'two'),undefined);
      const hp=[];
      const client=new RiftPhysics({character:{takeDamage:n=>hp.push(n)},networkManager:{playerId:'two'}});
      client.impact(result,cut,result.stamp);client.impact(result,cut,result.stamp);
      assert.deepEqual(hp,[result.damage]);
    }
    rig.dispose();assert.equal(world.bodies.len(),1);
    world.free();
  }
});

test('RIFT falls transfer authority mid-air and reject duplicate, malformed and distant impacts',async()=>{
  const room=new RoomRifts(),cut=room.cast('a',pos,aim,{},1000,()=>'shot').cuts[0];
  const at=()=>({x:0,y:0,z:-10});
  const start={id:cut.id,slot:0,key:'p:house',shape:[0,8,-10,2,2,1,12],pose:[0,8,-10,0,0,0,1,0,0,0],done:false};
  const end={...start,done:true,pose:[0,4,-10,0,0,0,1,0,-10,0],contacts:[{player:'b',point:[0,2,-10]},{player:'b',point:[0,2,-10]},{player:'c',point:[32,2,-10]}]};
  assert.equal(room.fall('a',end,at,1510),undefined);
  assert.ok(room.fall('a',start,at,1510));
  assert.equal(room.fall('a',end,at,1520),undefined);
  const updates=room.transfer('a','b',1800);
  assert.equal(updates.find(u=>u.type==='riftFall').driver,'b');
  assert.equal(room.fall('a',end,at,2100),undefined);
  assert.equal(room.fall('b',{...end,shape:[0,8,-10,2,2,1,123]},at,2100),undefined);
  const result=room.fall('b',end,at,2100);
  assert.equal(result.victims.size,1);
  assert.ok(result.victims.get('b').damage>0);
  assert.equal(room.fall('b',end,at,2200),undefined);
  room.clear();
  assert.equal(room.fall('b',start,at,2500),undefined);
});

test('RIFT shake attenuates along the cut and never changes the actual aim',async()=>{
  const {RiftShake,shakeAt}=await load('src/client/magic/RiftShake');
  const camera=new THREE.PerspectiveCamera(),c=cast({shake:100,shakeRadius:20});
  camera.position.set(0,1,-19);
  const before=camera.quaternion.clone(),pos=camera.position.clone();
  assert.equal(shakeAt(c,pos),1);
  assert.ok(shakeAt(c,new THREE.Vector3(9,1,-19))<1);
  assert.equal(shakeAt(c,new THREE.Vector3(22,1,-19)),0);
  assert.equal(shakeAt({...c,shake:0},pos),0);
  const fx=new RiftShake();
  fx.add(c,pos,1);fx.before(camera,123);
  assert.ok(!camera.quaternion.equals(before));
  fx.after(camera);
  assert.ok(camera.quaternion.equals(before)&&camera.position.equals(pos));
});

test('Vortex attracts nearby dynamic bodies, never sensors, and repels once without changing gravity',async()=>{
  await RAPIER.init();
  const {VortexGravity}=await load('src/client/combat/VortexGravity');
  const {createVortex,blastTime}=await load('server/shared/vortex');
  const v=createVortex({id:'v',owner:'a',origin:{x:0,y:0,z:0},stamp:0,dx:1,dz:0},16);
  const world=new RAPIER.World({x:0,y:-20,z:0});
  try {
    const make=(x,sensor=false)=>{
      const b=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,1,0));
      world.createCollider(RAPIER.ColliderDesc.ball(.1).setSensor(sensor),b);
      return b;
    };
    const near=make(5),far=make(60),sensor=make(8,true),landing=make(34);
    world.step();
    const field=new VortexGravity();
    field.update(world,v,1500,1500-blastTime(v));
    assert.ok(near.linvel().x<0 && near.linvel().y>0);
    assert.equal(sensor.linvel().x,0);
    assert.equal(far.linvel().x,0);
    assert.equal(near.gravityScale(),1);
    assert.equal(world.gravity.y,-20);
    field.update(world,v,blastTime(v),0);
    assert.ok(landing.linvel().x>0);
    const x=landing.linvel().x;
    field.update(world,v,blastTime(v)+100,100);
    assert.equal(landing.linvel().x,x);
  } finally {world.free()}
});

test('destruction 2 matches both irregular banks and leaves no internal wall at crossings',async()=>{
 const {cutFloor}=await load('src/client/magic/RiftGround')
 const {footprint,basin}=await load('src/client/magic/RiftBasin')
 const {riftWidth}=await load('server/shared/rift')
 const old=cast(), c=cast({destruction:2})
 assert.equal(old.destruction,1)
 assert.equal(footprint(old)[0].length,8)
 assert.ok(footprint(c)[0].length>24)
 assert.deepEqual(footprint(c),footprint(JSON.parse(JSON.stringify(c))))
 assert.notEqual(riftWidth(c,14,1),riftWidth(c,14,-1))
 const other=makeRift('cross','b',120,{x:-22,y:0,z:-18},{dx:1,dz:0,tilt:0},{destruction:2})
 const cuts=[c,other]
 const g={environmentConfig:{},proceduralTerrain:{settings:{enabled:false}}}
 const {walls}=basin(g,cuts)
 assert.equal(walls.length,1)
 assert.equal(walls[0].outline.length,1)
 const plane=new THREE.PlaneGeometry(100,100).rotateX(-Math.PI/2)
 const geo=cutFloor(plane,cuts)
 const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
 const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
 for(let i=0;i<100;i++){
   const d=1+i*.37
   for(const side of [-1,1])for(const pad of [-.2,.2]){
     const p=riftPoint(c,d,side*(riftWidth(c,d,side)+pad))
     ray.ray.origin.set(p.x,1,p.z)
     assert.equal(ray.intersectObject(mesh).length===0,cuts.some(r=>riftMask(r,p.x,p.z)>0))
   }
 }
 const batch=Array.from({length:MAX_RIFTS},(_,i)=>cast({destruction:2},{dx:Math.sin(i),dz:Math.cos(i),tilt:0}))
 const many=cutFloor(plane,batch)
 assert.ok(many.attributes.position.count<80000)
 many.dispose();plane.dispose();geo.dispose();mesh.material.dispose()
})

test('Fractured terrain throws real rocks with no props, then keeps matching inert poses for late players', async () => {
  const {RiftPhysics}=await load('src/client/magic/RiftPhysics')
  const {rockCast,debrisEnd}=await load('server/shared/rift')
  await RAPIER.init()
  const room=new RoomRifts()
  const c=room.cast('one',pos,aim,{breakProps:false,destruction:2,rockCount:12},100,()=>'shot').cuts[0]
  const end=debrisEnd(rockCast(c))
  let now=610,accepted=0
  function peer(playerId){
    const world=new RAPIER.World({x:0,y:-20,z:0})
    const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(70,.5,70).setTranslation(0,-.5,0))
    const scene=new THREE.Scene()
    const networkManager={playerId,isConnected:true,riftSync:true,riftPhysics:true,socket:{bufferedAmount:0},
      sendPlayerAction(type,data){
        assert.equal(type,'riftDebris')
        const result=room.debris(playerId,data,now)
        if(result)accepted++
      }}
    const physics=new RiftPhysics({world,sceneManager:{scene},networkManager})
    world.step()
    return {world,floor,scene,physics}
  }
  const a=peer('one'),b=peer('two')
  assert.equal(a.physics.launchRocks(cast()),false)
  assert.equal(a.physics.launchRocks(c),true)
  assert.equal(a.physics.launchRocks(c),false)
  assert.equal(b.physics.launchRocks(c),false)
  const batch=a.physics.batches.get(c.id+'/rocks')
  assert.equal(batch.count,12)
  assert.ok(new Set(batch.chunks.map(s=>s.scale.x)).size>4)
  let collision=false,high=0
  for(let frame=0;frame<=308;frame++){
    now=610+frame*1000/60
    a.world.step()
    const body=batch.chunks[0].body
    if(body.isValid()){
      high=Math.max(high,body.translation().y)
      a.world.contactPair(body.collider(0),a.floor,m=>{if(m.numSolverContacts())collision=true})
    }
    a.physics.update(now)
  }
  assert.ok(collision&&high>1.5)
  assert.ok(accepted>3&&accepted<=34)
  assert.ok(batch.settled)
  assert.ok(a.world.bodies.len()<=4)
  const snapshot=room.snapshot(undefined,end+90000)
  assert.equal(snapshot.debris.length,1)
  assert.equal(room.debris('one',snapshot.debris[0],end+90000),undefined)
  b.physics.receive(snapshot.debris[0],snapshot.cuts,end+90000)
  b.physics.update(end+90000)
  assert.equal(b.world.bodies.len(),a.world.bodies.len())
  assert.deepEqual(b.scene.children[0].instanceMatrix.array,a.scene.children[0].instanceMatrix.array)
  for(const p of [a,b]){
    p.physics.prune([],now)
    assert.equal(p.world.bodies.len(),0)
    assert.equal(p.scene.children.length,0)
    p.world.free()
  }
  assert.deepEqual(room.clear().debris,[])
})

test('Rock budget is shared across casts and the room only accepts one physics driver',async()=>{
  const {MAX_ROCKS}=await load('server/shared/rift')
  const r=new RoomRifts()
  for(const id of ['a','b','c']) r.cast(id,pos,aim,{rockCount:16,destruction:2},100,()=>id)
  const cuts=r.snapshot(undefined,600).cuts
  assert.equal(cuts.reduce((s,c)=>s+c.rockCount,0),MAX_ROCKS)
  const packet={id:cuts[0].id+'/rocks',pose:[0,50,-420,0,0,0,1000],shape:[80,50,80,0x668833]}
  assert.equal(r.debris('b',packet,610),undefined)
  assert.ok(r.debris('a',packet,610))
  assert.ok(r.transfer('a','b',700).some(f=>f.id===packet.id&&f.driver==='b'))
  assert.equal(r.debris('a',packet,910),undefined)
  assert.ok(r.debris('b',packet,910))
  assert.ok(!r.transfer('b','c',8000).some(f=>f.id===packet.id))
})

test('Impact weather follows the explosion, spatial falloff and server time without mutating the biome', async () => {
  const { createVortex, vortexScar, blastTime, vortexOptions } = await load('server/shared/vortex');
  const { climateArea } = await load('server/shared/rift');
  const { climateWeight, endOfClimate } = await load('server/shared/impactEnvironment');
  const { impactWeather } = await load('src/client/weather/ImpactWeather');
  const { climateFor } = await load('src/client/weather/BiomeManager');
  const { sampleWeather } = await load('src/client/weather/DynamicWeather');
  const options = vortexOptions({ impactClimate: {
    radius: 20, feather: 50, delay: 1, fadeIn: 2, hold: 5, fadeOut: 4, profile: { intensity: 100 },
  }});
  const v = createVortex({ id:'a', owner:'caster', stamp:1000, origin:pos, dx:1, dz:0 },12,options);
  assert.equal(climateArea(vortexScar(v,0)), undefined);
  assert.equal(climateArea(vortexScar(v,1)), undefined);
  const a = climateArea(vortexScar(v,2));
  assert.equal(a.profile.mode,'ash');
  assert.equal(a.start,blastTime(v)+1000);
  assert.equal(a.x,v.distance);
  assert.equal(a.z,0);
  const sample=(time,dist=0)=>climateWeight(a,a.start+time,a.x+dist,a.z);
  assert.deepEqual([-1,0,1000,2000,7000,9000,11000].map(t=>sample(t)),[0,0,.5,1,1,.5,0]);
  assert.deepEqual([0,10,15,20,200].map(d=>sample(4000,d)),[1,1,.5,0,0]);
  const p = climateFor('Pradera',{mode:'rain',intensity:100});
  const base={p,w:sampleWeather(p,31,180,.4),lighting:1,sky:1};
  const original=structuredClone(base);
  const mid=impactWeather([a],a.start+9000,a.x,0,.4,base);
  assert.equal(mid.w.ash,.5);
  assert.equal(mid.w.rain,base.w.rain*.5);
  assert.deepEqual(impactWeather([JSON.parse(JSON.stringify(a))],a.start+9000,a.x,0,.4,base),mid);
  const snow=structuredClone(a);
  snow.id='snow';
  snow.profile.mode='snow';
  const both=impactWeather([a,snow],a.start+4000,a.x,0,.4,base);
  assert.equal(both.w.ash,0);
  assert.equal(both.w.mode,'snow');
  assert.equal(both.lighting,1);
  assert.equal(impactWeather([a],endOfClimate(a),a.x,0,.4,base),undefined);
  assert.deepEqual(base,original);
});

test('Temporary climate survives displaced craters until expiry, and respects reset and opt-out', async () => {
  const { climateArea }=await load('server/shared/rift');
  const { impactClimate,endOfClimate }=await load('server/shared/impactEnvironment');
  assert.equal(climateArea(cast()),undefined);
  const room=new RoomRifts();
  const first=room.cast('caster',pos,aim,{impactClimate:impactClimate()},100,()=>'initial').cuts[0];
  for(let i=0;i<MAX_RIFTS;i++) room.cast('other'+i,pos,aim,{},200+i,()=>'other');
  const area=climateArea(first);
  assert.deepEqual(room.snapshot(undefined,2500).pastAreas,[area]);
  assert.equal(room.snapshot(undefined,endOfClimate(area)).pastAreas,undefined);
  assert.equal(room.clear().pastAreas,undefined);
});

test('Rocks use the actual rotated bottom and stay seated after another trench changes the ground', async () => {
  const { RiftPhysics }=await load('src/client/magic/RiftPhysics');
  const { rockShape }=await load('server/shared/impactEnvironment');
  const shape=rockShape({small:1.3,large:.25,thickness:400,bank:800,embed:-2,outerShare:100});
  assert.deepEqual([shape.small,shape.large,shape.thickness,shape.bank,shape.embed],[1.3,1.3,120,200,0]);
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-20,z:0});
  let ground=0;
  const scene=new THREE.Scene();
  const physics=new RiftPhysics({world,sceneManager:{scene},rifts:{surfaceY:()=>ground}});
  const c=cast({destruction:2,rocks:shape,rockCount:6});
  try {
    assert.ok(physics.launchRocks(c));
    const mesh=scene.children[0], positions=mesh.geometry.getAttribute('position');
    const matrix=new THREE.Matrix4(),vertex=new THREE.Vector3();
    for(const floor of [0,-7.25,1.5]) {
      ground=floor;
      physics.terrainChanged();
      physics.update(7000);
      world.step();
      assert.equal(world.bodies.len(),4);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        let min=Infinity;
        for(let j=0;j<positions.count;j++)
          min=Math.min(min,vertex.fromBufferAttribute(positions,j).applyMatrix4(matrix).y);
        assert.ok(Math.abs(min-floor)<.00001);
      }
      world.forEachRigidBody(b=>{
        assert.ok(!b.isDynamic());
        assert.ok(b.translation().y>=floor && b.translation().y<floor+2);
      });
    }
  } finally { physics.clear();world.free(); }
});

test('The second bank layer adds grounded stones without extra meshes or bodies',async()=>{
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-20,z:0});
  const scene=new THREE.Scene();
  const g={world,sceneManager:{scene},environmentConfig:{},proceduralTerrain:{settings:{enabled:false}}};
  const count=(bank)=>{
    const dispose=makeChannel(g,cast({destruction:2,scree:0,rocks:{bank}}));
    const meshes=scene.children[0].children.filter(x=>x.isInstancedMesh);
    assert.equal(meshes.length,1);
    const n=meshes[0].count;
    dispose();
    assert.equal(world.bodies.len(),0);
    return n;
  };
  try {
    const bare=count(0), medium=count(100), dense=count(200);
    assert.ok(medium>bare && dense>medium && dense-bare<=320);
  }finally{world.free()}
});

test('The largest landed rocks keep hulls on slopes and the collision count can be zero',async()=>{
  const { RiftPhysics }=await load('src/client/magic/RiftPhysics');
  const { terrainSurface }=await load('src/client/terrain/TerrainVolume');
  await RAPIER.init();
  const field=new TerrainField(normalizeTerrain({
    enabled:true, height:0, baseHeight:4, spawnPlateau:0, waterEnabled:false,
    strokes:[{tool:'ramp',x:-30,z:-60,x2:30,z2:10,radius:12,strength:6,height:1,endHeight:10,blend:1}],
  }));
  const terrain={settings:{enabled:true}, field,bounds:null};
  for (const solids of [0,2,7]) {
    const world=new RAPIER.World({x:0,y:-20,z:0});
    const scene=new THREE.Scene();
    const physics=new RiftPhysics({world,sceneManager:{scene},proceduralTerrain:terrain});
    const cut=cast({destruction:2,rocks:{solids,embed:0},rockCount:12});
    try {
      physics.launchRocks(cut);
      physics.update(7000);
      world.step();
      const batch=physics.batches.get(cut.id+'/rocks');
      const sorted=[...batch.chunks].sort((a,b)=>
        b.scale.x*b.scale.y*b.scale.z-a.scale.x*a.scale.y*a.scale.z);
      assert.equal(world.bodies.len(),solids);
      sorted.forEach(({body},i)=>{
        assert.equal(body.isValid(),i<solids);
        if(i<solids) assert.equal(body.collider(0).shapeType(),RAPIER.ShapeType.ConvexPolyhedron);
      });
      const mesh=scene.children[0], positions=mesh.geometry.getAttribute('position');
      const matrix=new THREE.Matrix4(),p=new THREE.Vector3();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        let min=Infinity;
        for(let j=0;j<positions.count;j++){
          p.fromBufferAttribute(positions,j).applyMatrix4(matrix);
          min=Math.min(min,p.y-terrainSurface(field,null,p.x,p.z).height);
        }
        assert.ok(Math.abs(min)<.0001, 'bottom should touch the terrain, got '+min);
      }
    } finally {physics.clear();world.free();}
  }
});

test('a capsule falls through a curved Hellfire trench at every seam, without slivers or a false floor',async()=>{
 const {artOptions,makeArt,advancePillar,pillarTrail}=await load('server/shared/bladeArts')
 const origin={x:0,y:0,z:0},cue={origin,id:'turn',stamp:0,dx:0,dz:1,owner:'mage'}
 const o=artOptions(),a=makeArt('pillar',o,origin,true,{target:origin})
 const path=pillarTrail(origin),cuts=[],samples=[]
 for(let i=1;i<=60;i++){
   const t=i/60,d=24*t*t*(3-2*t)
   const p={x:Math.max(0,d-12),y:7,z:Math.min(12,d)}
   const segment=advancePillar(path,cue,a,p,a.start+t*a.o.travel)
   if(segment.cut)cuts.push(segment.cut)
   samples.push(p)
 }
 await RAPIER.init()
 const world=new RAPIER.World({x:0,y:-9.81,z:0})
 try{
  const groundBody=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-.5,0))
  const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50),groundBody)
  const groundGroup=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(100,1,100))
  mesh.userData.mapObjectType='environment_ground';groundGroup.add(mesh)
  const g={world,groundBody,groundGroup,groundColliders:[floor],sceneManager:{scene:new THREE.Scene()},environmentConfig:{shapeType:'rect'},proceduralTerrain:{settings:{enabled:false}}}
  const carved=new RiftGround(g)
  carved.rebuild(cuts)
  const dispose=makeChannel(g,cuts)
  world.step()
  for(const p of samples){
   const hit=world.castShape({x:p.x,y:3,z:p.z},{x:0,y:0,z:0,w:1},{x:0,y:-1,z:0},new RAPIER.Capsule(.5,.3),0,10,true)
   assert.ok(hit&&Math.abs(hit.time_of_impact-4.7)<.025,JSON.stringify([p,hit?.time_of_impact]))
  }
  dispose();carved.reset()
 }finally{world.free()}
})

test('Descent can abandon a detached crater and invalidates support plans when structures move', async () => {
  const { ImpactPreparation } = await load('src/client/magic/ImpactPreparation');
  await RAPIER.init();
  const world = new RAPIER.World({x:0,y:-9.81,z:0});
  const scene = new THREE.Scene(), groundGroup = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(100,1,100));
  const original = mesh.geometry;
  mesh.userData.mapObjectType = 'environment_ground';
  groundGroup.add(mesh);
  const building = new THREE.Mesh(new THREE.BoxGeometry(2,3,2));
  building.position.set(0,1.5,-12);
  building.userData={mapObjectType:'wall',isEditableMapObject:true,uuid:'house'};
  scene.add(groundGroup,building);
  const g={world,sceneManager:{scene},groundGroup,environmentConfig:{},proceduralTerrain:{settings:{enabled:false}}};
  const cut = cast({destruction:2,breakProps:true});
  const plan = new ImpactPreparation(g,new RiftGround(g),[cut],9000);
  try {
    for(let i=0;i<300&&!plan.complete;i++)plan.step();
    assert.ok(plan.complete);
    assert.equal(plan.channel.root.parent,null);
    assert.equal(world.colliders.len(),0);
    assert.equal(mesh.geometry,original);
    assert.ok(plan.matches([{...cut,rockCount:0}]));
    assert.equal(plan.matches([{...cut,depth:cut.depth+.1}]),false);
    assert.equal(plan.breaks([cut])[0].object,building);
    building.position.x=36;
    assert.equal(plan.breaks([cut]),undefined);
    let disposed=false;
    plan.floors.get(mesh).geo.addEventListener('dispose',()=>{disposed=true;});
    plan.dispose();
    assert.ok(disposed);
    assert.equal(mesh.geometry,original);
    assert.equal(scene.children.length,2);
    assert.equal(world.colliders.len(),0);
  } finally {
    plan.dispose();
    world.free();
  }
});

test('Descent prepares procedural sectors without moving the live floor or colliders', async () => {
  const { ProceduralTerrain } = await load('src/client/terrain/ProceduralTerrain');
  await RAPIER.init();
  const scene=new THREE.Scene(), world=new RAPIER.World({x:0,y:-9.81,z:0});
  const terrain=new ProceduralTerrain(scene,world);
  const focus=new THREE.Vector3(0,0,-10);
  const raw=normalizeTerrain({enabled:true,height:0,baseHeight:3,spawnPlateau:0,chunkSize:16,resolution:32,
    grassEnabled:false,foliage:false,waterEnabled:false});
  const env={mapSizeX:42,mapSizeZ:42};
  const drain=()=>{
    let count=0;
    do {terrain.update(focus);assert.ok(++count<1000);} while(terrain.stats.pendingSectors);
    world.step();
  };
  try {
    terrain.configure(raw,env);
    drain();
    const before=terrain.surfaceHeight(0,-10), original=terrain.chunks.get('0,-1');
    const cut=cast({depth:4,width:10,length:20});
    const future=terrain.upcoming(raw,[cut]);
    let steps=0;
    for(const _ of terrain.prepareVolumes(future))steps++;
    assert.ok(steps>5);
    assert.ok(future.volumes.size>0 && future.volumes.size<=6);
    const volume=future.volumes.get('0,-1');
    assert.ok(volume);
    assert.equal(terrain.surfaceHeight(0,-10),before);
    assert.equal(terrain.chunks.get('0,-1'),original);
    assert.ok(original.collider.isEnabled());
    terrain.fractures=[cut];
    terrain.configure(raw,env,future);
    drain();
    const next=terrain.chunks.get('0,-1');
    assert.equal(next.mesh.geometry.getAttribute('position').array,volume.positions);
    assert.ok(Math.abs(terrain.surfaceHeight(0,-10)-(before-4))<.01);
    const hit=world.castRay(new RAPIER.Ray({x:0,y:9,z:-10},{x:0,y:-1,z:0}),40,false);
    assert.ok(Math.abs(9-hit.timeOfImpact-terrain.surfaceHeight(0,-10))<.01);
  } finally {
    terrain.dispose();
    world.free();
  }
});

test('Vortex reuses crater materials across growing cuts and discards mismatched predictions', async () => {
  const { ImpactPreparation } = await load('src/client/magic/ImpactPreparation');
  const { ChannelMaterials } = await load('src/client/magic/RiftChannel');
  const scene=new THREE.Scene(), groundGroup=new THREE.Group();
  const floor=new THREE.Mesh(new THREE.BoxGeometry(100,1,100));
  floor.userData.mapObjectType='environment_ground';
  groundGroup.add(floor);
  scene.add(groundGroup);
  const g={sceneManager:{scene},groundGroup,environmentConfig:{},proceduralTerrain:{settings:{enabled:false}}};
  const materials=new ChannelMaterials();
  let releases=0;
  for(const mat of [materials.pieces,materials.walls])mat.addEventListener('dispose',()=>releases++);
  for(const width of [5,10]){
    const cut={...cast({destruction:2,breakProps:true}),vortex:'v',width};
    const plan=new ImpactPreparation(g,new RiftGround(g),[cut],9000,cut,materials);
    try {
      for(let i=0;i<300&&!plan.complete;i++)plan.step();
      assert.ok(plan.complete);
      assert.ok(plan.channel.root.children.some(child=>child.material===materials.pieces));
      assert.equal(plan.matches([{...cut,width:width+1}]),false);
      assert.equal(plan.matches([{...cut,x:cut.x+1}]),false);
      const moved=[{...cut,y:cut.y+.1}];
      assert.equal(plan.matches(moved),true);
      assert.equal(plan.breaks(moved),undefined);
    } finally { plan.dispose(); }
    assert.equal(releases,0);
    assert.equal(scene.children.length,1);
  }
  materials.dispose();
  assert.equal(releases,2);
});
