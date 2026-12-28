import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, VehicleSeats, RoomManager, seats;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ VehicleSeats } = await server.ssrLoadModule('/server/game/VehicleSeats.ts')); ({ RoomManager } = await server.ssrLoadModule('/server/managers/RoomManager.ts')); seats = await server.ssrLoadModule('/src/client/vehicles/VehicleSeats.ts');
});
after(() => server.close());
const at = (uuid, seat, seatTimestamp = 1) => ({ uuid, seat, seatTimestamp });
const socket = () => { const got = []; return { got, readyState: 1, send: text => got.push(JSON.parse(text)), seats() { return got.filter(m => m.type === 'vehicleSeats').at(-1); } }; };

test('two people ask for the driver seat at once: the first one drives, the second one is told once', () => {
  const room = new VehicleSeats();
  assert.deepEqual(room.claim('ana', at('v', 'driver')), { ok: true, changed: true, answer: { stamp: 1, ok: true } });
  assert.deepEqual(room.claim('beto', at('v', 'driver', 7)), { ok: false, changed: false, answer: { stamp: 7, ok: false } });
  assert.deepEqual(room.claim('beto', at('v', 'driver', 7)), { ok: false, changed: false }, 'the same question is not answered at every update');
  assert.equal(room.claim('ana', at('v', 'driver')).changed, false); assert.deepEqual(room.snapshot(), { v: { driver: 'ana' } });
  assert.equal(room.claim('beto', at('v', 'passenger', 8)).ok, true); assert.deepEqual(room.snapshot(), { v: { driver: 'ana', passenger: 'beto' } });
});
test('changing driver: a taken seat is refused without losing the own one, and leaving frees it', () => {
  const room = new VehicleSeats(); room.claim('ana', at('v', 'driver')); room.claim('beto', at('v', 'passenger'));
  assert.equal(room.claim('beto', at('v', 'driver', 2)).ok, false); assert.equal(room.snapshot().v.passenger, 'beto');
  assert.equal(room.claim('ana', null).changed, true); assert.equal(room.claim('beto', at('v', 'driver', 3)).ok, true);
  assert.deepEqual(room.snapshot(), { v: { driver: 'beto' } }); room.claim('beto', at('w', 'driver', 4)); assert.deepEqual(room.snapshot(), { w: { driver: 'beto' } }, 'nobody is in two vehicles');
});
test('what is not a seat is refused, and an old client that names none is the driver', () => {
  const room = new VehicleSeats();
  for (const bad of [{ uuid: 3 }, { uuid: '' }, { uuid: 'x'.repeat(200) }, at('v', 'roof'), at('v', '__proto__')]) assert.equal(room.claim('x', bad).ok, false);
  assert.deepEqual(room.snapshot(), {}); room.claim('x', { uuid: 'v' }); assert.deepEqual(room.snapshot(), { v: { driver: 'x' } });
});
test('a room tells everyone, and who disconnects leaves the seat to the others', () => {
  const rooms = new RoomManager(), a = socket(), b = socket(), c = socket(), p = { x: 0, y: 0, z: 0 };
  rooms.addPlayer('r', 'a', 'A', p, a); rooms.addPlayer('r', 'b', 'B', p, b);
  assert.equal(rooms.claimSeat('r', 'a', at('v', 'driver')), true); assert.deepEqual(b.seats().vehicles, { v: { driver: 'a' } }); assert.equal(b.seats().answer, undefined); assert.equal(a.seats().answer.ok, true);
  assert.equal(rooms.claimSeat('r', 'b', at('v', 'driver', 5)), false); assert.deepEqual(b.seats().answer, { stamp: 5, ok: false });
  rooms.addPlayer('r', 'c', 'C', p, c); rooms.sendSeats('r', 'c'); assert.deepEqual(c.seats().vehicles, { v: { driver: 'a' } }, 'who arrives late knows it too');
  rooms.removePlayer('r', 'a'); assert.deepEqual(b.seats().vehicles, {}); assert.equal(rooms.claimSeat('r', 'b', at('v', 'driver', 6)), true);
  rooms.resetStage('r'); assert.deepEqual(c.seats().vehicles, {}); assert.equal(rooms.claimSeat('r', 'c', at('v', 'driver')), true);
});
test('on screen: optimistic until the answer, then what the server says', () => {
  const all = ['driver', 'passenger'], claims = [{ id: 'other', seat: 'driver' }, { id: 'me', seat: 'driver' }], me = waiting => ({ id: 'me', seat: 'driver', waiting });
  assert.equal(seats.decidedSeats(claims, { driver: 'other' }, all, me(true)).seats.get('me'), 'driver');
  assert.deepEqual([...seats.decidedSeats(claims, { driver: 'other' }, all, me(false)).seats], [['other', 'driver'], ['me', 'passenger']]);
  assert.deepEqual({ ...seats.decidedSeats(claims, { driver: 'other' }, ['driver'], me(false)), seats: 0 }, { seats: 0, lost: true });
  assert.deepEqual([...seats.decidedSeats(claims, { driver: 'other', passenger: 'me' }, all, me(false)).seats], [['other', 'driver'], ['me', 'passenger']], 'a refused change of seat goes back');
  assert.deepEqual([...seats.decidedSeats([], { driver: 'gone' }, all).seats], [], 'nobody is drawn who is not here');
});
