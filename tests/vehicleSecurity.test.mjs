import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, VehicleSeats, registerHandlers, model, files, THREE;
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ VehicleSeats } = await vite.ssrLoadModule('/server/game/VehicleSeats.ts'));
  ({ registerHandlers } = await vite.ssrLoadModule('/server/handlers/Handlers.ts'));
  model = await vite.ssrLoadModule('/src/client/vehicles/VehicleModel.ts');
  files = await vite.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
  THREE = await vite.ssrLoadModule('three');
});
after(() => vite.close());

test('prototype names are ordinary vehicle ids and do not pollute objects', () => {
  const seats = new VehicleSeats();
  for (const id of ['__proto__', 'constructor']) seats.claim(id, { uuid: id });
  const snapshot = seats.snapshot();
  assert.equal(Object.hasOwn(snapshot, '__proto__'), true);
  assert.equal(JSON.parse(JSON.stringify(snapshot)).__proto__.driver, '__proto__');
  assert.equal(snapshot.constructor.driver, 'constructor');
  assert.equal({}.driver, undefined);
});
test('an older seat message cannot replace a newer claim', () => {
  const seats = new VehicleSeats(); seats.claim('a', { uuid: 'car', seat: 'passenger', seatTimestamp: 20 });
  assert.equal(seats.claim('a', { uuid: 'car', seat: 'driver', seatTimestamp: 19 }).ok, false);
  assert.equal(seats.snapshot().car.passenger, 'a');
});
test('a passenger cannot move a car when its driver leaves', () => {
  const seats = new VehicleSeats(); seats.claim('p', { uuid: 'car', seat: 'passenger' });
  assert.equal(seats.mayMove('p', 'car'), false); assert.equal(seats.mayMove('other', 'car'), true);
});
test('unauthorized park packets are not broadcast', () => {
  let action; registerHandlers({ register(type, fn) { if (type === 'playerAction') action = fn; } });
  const sent = [], room = { mayMoveVehicle: () => false, broadcast: (...args) => sent.push(args) };
  action({ ws: {}, roomId: 'r', playerId: 'p', room }, { actionType: 'motorbikePark', data: { uuid: 'car' } });
  assert.equal(sent.length, 0);
});
test('external buffer and image addresses including blob are rejected before loading', () => {
  for (const field of ['buffers', 'images']) for (const uri of ['http://example.invalid/a', '//example.invalid/a', 'file:///a', 'blob:https://example.invalid/id']) {
    const bytes = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, [field]: [{ uri }] }));
    assert.throws(() => model.checkVehicleModel(bytes.buffer), /fuera/);
  }
});
test('a GLB with a false declared size is rejected', () => {
  const bytes = new ArrayBuffer(20), view = new DataView(bytes); view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, 100, true);
  assert.throws(() => model.checkVehicleModel(bytes), /dañado/);
});
test('embedded rig cannot select an unrelated asset or path', () => {
  const root = new THREE.Group(); root.userData.viperVehicle = JSON.stringify({ definition: { v: 1, controller: 'motorbike', look: { kind: 'glb', assetId: 'foreign', path: '/assets/foreign.glb' } }, logic: {} });
  const rig = files.readGlbRig(root); assert.ok(rig); assert.notEqual(rig.document.definition.look.assetId, 'foreign'); assert.notEqual(rig.document.definition.look.path, '/assets/foreign.glb');
});
test('a passenger getting off frees the seat at once without moving the car', () => {
  let action; registerHandlers({ register(type, fn) { if (type === 'playerAction') action = fn; } });
  const seats = new VehicleSeats(), sent = []; seats.claim('d', { uuid: 'car', seat: 'driver' }); seats.claim('p', { uuid: 'car', seat: 'passenger' }); seats.claim('q', { uuid: 'bus', seat: 'driver' });
  const room = { mayMoveVehicle: (_, id, uuid) => seats.mayMove(id, uuid), seatOf: (_, id) => seats.vehicleOf(id), claimSeat: (_, id, state) => seats.claim(id, state).ok, broadcast: (...args) => sent.push(args) };
  action({ ws: {}, roomId: 'r', playerId: 'q', room }, { actionType: 'motorbikePark', data: { uuid: 'car' } });
  action({ ws: {}, roomId: 'r', playerId: 'p', room }, { actionType: 'motorbikePark', data: { uuid: 'car' } });
  assert.deepEqual(seats.snapshot(), { car: { driver: 'd' }, bus: { driver: 'q' } }); assert.equal(sent.length, 0);
  assert.equal(seats.mayTell('p', 'car'), true, 'getting off is still theirs to tell'); assert.equal(seats.mayTell('q', 'car'), false);
});
