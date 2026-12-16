import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { CheckpointSystem } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointSystem.ts');
const { CHECKPOINT, circuits, lapId, resizeCheckpoint } = await server.ssrLoadModule('/src/client/checkpoints/CheckpointCircuit.ts');
const { MapObjectItem } = await server.ssrLoadModule('/src/client/items/MapObjectItem.ts');
const { loadMap, saveMap, emitSignal, setObjectBodyType } = await server.ssrLoadModule('/src/client/core/GameEditor.ts');
const { regenerateObjectPhysics } = await server.ssrLoadModule('/src/client/core/GamePhysics.ts');
await RAPIER.init();

const storage = new Map();
const original = MapObjectItem.prototype.generateIcon;
MapObjectItem.prototype.generateIcon = () => '';
globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
beforeEach(() => storage.clear());
after(() => {
  delete globalThis.localStorage;
  MapObjectItem.prototype.generateIcon = original;
  return server.close();
});

function fixture(t, playerId = 'p1') {
  const scene = new THREE.Scene();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  t.after(() => world.free());
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.35));
  const signals = [], messages = [], events = [];
  const game = { world, setObjectBodyType, sceneManager: { scene }, character: { collider }, updateEnvironmentConfig() {},
    networkManager: { playerId, sendPlayerAction: (kind, data) => messages.push(structuredClone(data)) },
    emitSignal(id) { signals.push(id); emitSignal.call(game, id); }, roomId: 'city', gameMode: 'play' };
  storage.set('playerName', playerId);
  const system = game.checkpointSystem = new CheckpointSystem(game);
  for (const type of ['checkpoint', 'lap']) system.addEventListener(type, e => events.push({ type, ...e.detail }));
  const item = new MapObjectItem(CHECKPOINT, 'Punto', CHECKPOINT, '', 0x10b981, { x: 0.2, y: 2, z: 2 });
  function place(x, patch = {}) {
    item.logicProperties = patch;
    item.spawnObject(scene, world, new THREE.Vector3(x, -1, 0));
    return scene.children.at(-1);
  }
  function at(x, z = 0, dt = 1 / 60) {
    collider.setTranslation({ x, y: 0, z });
    system.update(dt);
  }
  return { game, scene, system, signals, events, messages, place, at };
}

test('three sensors count one lap in order and activate movement signals once', t => {
  const { game, scene, system, place, at, signals, events } = fixture(t);
  const points = [place(0, { lapSignal: 'reward' }), place(10, { pointSignal: 'middle' }), place(20)];
  const id = points[0].userData.logicProperties.circuitId;
  assert.equal(circuits(scene).size, 1);
  assert.ok(points.every(p => p.userData.rigidBody.collider(0).isSensor()));
  const target = new THREE.Object3D();
  const seq = { waypoints: [], triggerType: 'signal', triggerSignals: [{ id: lapId(id) }] };
  target.userData.logicProperties = { sequences: [seq] };
  scene.add(target);
  at(10); at(20); at(0); at(0); at(20); at(0); at(10); at(10);
  assert.equal(seq.active, undefined);
  at(20); at(20);
  assert.equal(seq.active, true);
  const [a, b, c] = points.map(p => p.userData.uuid);
  assert.deepEqual(signals, [a, b, 'middle', c, lapId(id), 'reward']);
  assert.deepEqual(events.map(e => e.type), ['checkpoint', 'checkpoint', 'checkpoint', 'lap']);
  assert.equal(events.at(-1).playerId, 'p1');
  assert.equal(system.standings(points)[0].laps, 1);
  assert.equal(JSON.stringify(saveMap.call(game)).includes('visited'), false);
  at(0); at(10); at(20);
  assert.equal(system.standings(points)[0].laps, 2);
});

test('partial progress and counts survive map reload and stay isolated by player and map', t => {
  const a = fixture(t);
  const points = [a.place(0), a.place(10)];
  const saved = JSON.parse(JSON.stringify(saveMap.call(a.game)));
  a.at(0); a.at(10); a.at(0);
  loadMap.call(a.game, structuredClone(saved));
  const restored = [...circuits(a.scene).values()][0];
  a.at(10);
  assert.equal(a.system.standings(restored)[0].laps, 2);
  const b = fixture(t, 'p2');
  loadMap.call(b.game, structuredClone(saved));
  const second = [...circuits(b.scene).values()][0];
  b.at(10);
  b.system.receive('p1', a.messages.at(-1));
  assert.deepEqual(b.system.standings(second).map(row => row.laps), [0, 2]);
  assert.equal(b.events.at(-1).local, false);
  assert.deepEqual(b.signals, []);
  b.at(0); b.at(10);
  assert.deepEqual(b.system.standings(second).map(row => row.laps), [1, 2]);
  assert.equal(a.system.standings(restored)[0].laps, 2);
  a.game.roomId = 'other';
  loadMap.call(a.game, saved);
  assert.equal(a.system.standings(points)[0].laps, 0);
});

test('sweep detects thin rotated gates in travel order and ignores respawns', t => {
  const { game, place, at, system, events } = fixture(t);
  const p = place(-1);
  p.rotation.y = Math.PI / 4;
  regenerateObjectPhysics.call(game, p);
  const points = [p, place(1)];
  at(-2); at(2);
  assert.equal(system.standings(points)[0].laps, 1);
  assert.equal(events.length, 3);
  game.character.isDead = true;
  at(-1);
  game.character.isDead = false;
  at(-2); at(30);
  assert.equal(events.length, 3);
});

test('touch, center, disabled points, arbitrary order and independent circuits', t => {
  const { game, place, at, system } = fixture(t);
  const p = place(0, { ordered: false });
  const q = place(10);
  const center = place(0, { circuitName: 'Bonus', detection: 'center' });
  place(24, { checkpointEnabled: false });
  at(10); at(20); at(10); at(0.3);
  assert.equal(system.standings([p, q])[0].laps, 1);
  assert.equal(system.standings([center])[0].laps, 0);
  at(0); at(0); at(0);
  assert.equal(system.standings([center])[0].laps, 1);
  system.reset([center]);
  at(0);
  assert.equal(system.standings([center])[0].laps, 0);
  at(10);
  game.gameMode = 'editor';
  system.clear();
  at(0);
  assert.equal(system.standings([center])[0].laps, 0);
  system.testing.add(center.userData.logicProperties.circuitId);
  at(0);
  assert.equal(system.standings([center])[0].laps, 1);
});

test('round sensors resize with physics, match spherical corners and work while riding', t => {
  const { game, place, at, system } = fixture(t);
  const p = place(0);
  p.userData.originalScale = { x: 4, y: 1, z: 1, shapeType: 'sphere' };
  p.userData.shapeType = 'sphere';
  resizeCheckpoint(p, 'x');
  regenerateObjectPhysics.call(game, p);
  assert.equal(p.geometry.parameters.radius, 2);
  assert.equal(p.userData.rigidBody.collider(0).radius(), 2);
  assert.equal(p.userData.rigidBody.collider(0).isSensor(), true);
  at(1.9, 1.9);
  assert.equal(system.standings([p])[0].laps, 0);
  const bike = game.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  game.world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.5, 1), bike);
  game.vehicleSystem = { mounted: { userData: { rigidBody: bike } } };
  at(15);
  assert.equal(system.standings([p])[0].laps, 1);
});

test('late players receive standings without replaying signals, and disconnect clears their row', t => {
  const a = fixture(t);
  const points = [a.place(0)];
  a.at(0);
  const b = fixture(t, 'other');
  loadMap.call(b.game, JSON.parse(JSON.stringify(saveMap.call(a.game))));
  const sync = b.messages.at(-1);
  assert.equal(sync.request, true);
  a.system.receive('other', sync);
  assert.equal(a.system.standings(points).length, 2);
  b.system.receive('p1', a.messages.at(-1));
  assert.equal(b.system.standings(points)[1].laps, 1);
  assert.deepEqual(b.signals, []);
  assert.deepEqual(b.events, []);
  a.system.leave('other');
  assert.equal(a.system.standings(points).length, 1);
});
