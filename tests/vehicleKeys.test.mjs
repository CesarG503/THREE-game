import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, comfort;
before(async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify({ turboKey: 'KeyN', lightsKey: 'KeyH', hornKey: 'KeyH' }), setItem() {} } });
  kit = await vehicleTrack(); comfort = await kit.load('/src/client/vehicles/vehicleComfort.ts');
});
after(() => { delete globalThis.localStorage; return kit.server.close(); });

test('saved duplicates keep the first and selecting a used key swaps', () => {
  assert.deepEqual([comfort.vehicleComfort().turboKey, comfort.vehicleComfort().lightsKey, comfort.vehicleComfort().hornKey], ['KeyN', 'KeyH', 'KeyJ']);
  comfort.setVehicleComfort({ hornKey: 'KeyH' });
  assert.deepEqual([comfort.vehicleComfort().turboKey, comfort.vehicleComfort().lightsKey, comfort.vehicleComfort().hornKey], ['KeyN', 'KeyJ', 'KeyH']);
});

test('shift brakes immediately and stops braking while a signal is held', () => {
  const t = kit.track(), v = t.add({}), seen = [], step = t.system.wheeled.step.bind(t.system.wheeled); t.ride(v);
  t.system.wheeled.step = (...args) => { seen.push(args[5]); return step(...args); };
  t.run(0.1, { crouch: true }); assert.equal(seen.at(-1).handbrake, true);
  t.system.body.control = () => true; t.system.signalKey('Comma', true, true);
  t.run(0.1, { crouch: true }); assert.equal(seen.at(-1).handbrake, false);
  t.system.signalKey('Comma', false, true); t.run(0.1, { crouch: true }); assert.equal(seen.at(-1).handbrake, true);
});
