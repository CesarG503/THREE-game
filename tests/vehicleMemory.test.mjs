import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const loader = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { RoomManager } = await loader.ssrLoadModule('/server/managers/RoomManager.ts'), { VehicleMemory } = await loader.ssrLoadModule('/server/game/VehicleMemory.ts'); test.after(() => loader.close());

const wire = () => { const sent = []; return { sent, readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m) => sent.push(JSON.parse(m)), on() {}, close() {} }; };
const pose = (uuid, more = {}) => ({ uuid, position: { x: 5, y: 1, z: 2 }, rotation: [0, 0, 0, 1], speed: 0, durability: 60, durabilityRevision: 4, ...more });

test('the room tells whoever arrives where the parked ones are, and not the driven ones', () => {
  const m = new VehicleMemory(); m.left(pose('a', { seat: 'driver', seatTimestamp: 9, pushed: true })); m.left(pose('b')); m.hurt({ uuid: 'c', durability: 12, durabilityRevision: 2 }); m.hurt({ uuid: 'a', durability: 40, durabilityRevision: 7 });
  const told = [...m.tell((id) => id === 'b')]; assert.deepEqual(told.map((t) => [t.actionType, t.data.uuid, t.data.durability]), [['motorbikePark', 'a', 40], ['motorbikeDurability', 'c', 12]]);
  assert.ok(!('seat' in told[0].data) && !('pushed' in told[0].data)); m.left(pose('d', { junk: 'x'.repeat(9000) })); assert.ok(![...m.tell(() => false)].some((t) => t.data.uuid === 'd')); for (let i = 0; i < 400; i++) m.left(pose(`v${i}`)); assert.equal([...m.tell(() => false)].length, 256);
});
test('losing the connection at the wheel leaves the vehicle where it was, and an empty room forgets', () => {
  const room = new RoomManager(), a = wire(), b = wire(), c = wire(); room.addPlayer('r', 'A', 'A', { x: 0, y: 0, z: 0 }, a); room.addPlayer('r', 'B', 'B', { x: 0, y: 0, z: 0 }, b);
  room.claimSeat('r', 'A', { uuid: 'moto', seat: 'driver', seatTimestamp: 1 }); room.updatePlayer('r', 'A', { state: { motorbike: pose('moto', { seat: 'driver', speed: 14 }) } });
  room.sendVehicles('r', 'B'); assert.ok(!b.sent.some((x) => x.actionType === 'motorbikePark')); room.removePlayer('r', 'A');
  room.addPlayer('r', 'C', 'C', { x: 0, y: 0, z: 0 }, c); room.sendVehicles('r', 'C'); const got = c.sent.find((x) => x.actionType === 'motorbikePark'); assert.equal(got.data.position.x, 5); assert.equal(got.data.speed, 0); assert.equal(got.playerId, '');
  room.removePlayer('r', 'B'); room.removePlayer('r', 'C'); const d = wire(); room.addPlayer('r', 'D', 'D', { x: 0, y: 0, z: 0 }, d); room.sendVehicles('r', 'D'); assert.ok(!d.sent.some((x) => x.actionType === 'motorbikePark'));
});
test('a made-up count does not outlive whoever said it, and an old word of the same person changes nothing', async (t) => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); t.after(() => server.close());
  const { VehicleDurability } = await server.ssrLoadModule('/src/client/vehicles/VehicleDurability.ts');
  const fresh = () => { const d = new VehicleDurability({ sceneManager: { scene: { children: [] } } }), v = { userData: { uuid: 'v', logicProperties: { durabilityEnabled: true, durability: 100, maxDurability: 100 } } }; return { d, v, left: () => v.userData.logicProperties.durability }; };
  let { d, v, left } = fresh(); d.receive(v, { durability: 90, durabilityRevision: 5 }, 'A'); d.receive(v, { durability: 10, durabilityRevision: 10000001 }, 'A'); assert.equal(left(), 90, 'nobody hits ten million times between two words');
  d.receive(v, { durability: 80, durabilityRevision: 6 }, 'A'); assert.equal(left(), 80); d.receive(v, { durability: 95, durabilityRevision: 5 }, 'A'); assert.equal(left(), 80);
  ({ d, v, left } = fresh()); d.receive(v, { durability: 10, durabilityRevision: 9000000 }, 'A'); assert.equal(left(), 10); d.receive(v, { durability: 77, durabilityRevision: 3 }, 'B'); assert.equal(left(), 77, 'another person answers for it now');
  d.receive(v, { durability: 70, durabilityRevision: 4 }, 'B'); assert.equal(left(), 70); d.receive(v, { durability: 1, durabilityRevision: Number.MAX_SAFE_INTEGER }, 'C'); assert.equal(left(), 70);
});
test('put back without a speed, it does not keep the one it was falling with', async (t) => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); t.after(() => server.close());
  const THREE = await server.ssrLoadModule('three'), body = new THREE.Object3D();
  for (const [file, name, field] of [['WheeledPhysics', 'WheeledPhysics', 'initial'], ['MotorbikePhysics', 'MotorbikePhysics', 'initialVelocities']]) {
    const Physics = (await server.ssrLoadModule(`/src/client/vehicles/${file}.ts`))[name], p = Object.assign(Object.create(Physics.prototype), { states: new WeakMap(), [field]: new WeakMap() });
    p.reset(body, [0, -9, -20]); assert.equal(p[field].get(body).z, -20); p.reset(body); assert.equal(p[field].get(body), undefined, name);
  }
});
