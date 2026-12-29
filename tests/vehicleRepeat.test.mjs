import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, R, L, C, T;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); R = await server.ssrLoadModule('/src/client/vehicles/vehicleRepeat.ts'); L = await server.ssrLoadModule('/src/client/vehicles/vehicleLighting.ts'); C = await server.ssrLoadModule('/server/shared/vehicleContract.ts'); T = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); });
after(() => server.close());
const box = (id, position, size = [0.2, 0.4, 0.2], more = {}) => ({ id, shape: 'box', position, rotation: [0, 0, 0], size, color: '#ffffff', finish: 'matte', ...more });

test('a round keeps the distance to the middle and never repeats an id', () => {
  const one = box('diente', [0, 2, 0]), out = R.repeatAround([one], 8, 'z', [0, 0, 0], new Set(['diente', 'diente-2'])), all = [one, ...out];
  assert.equal(out.length, 7); assert.equal(new Set(all.map(p => p.id)).size, 8); for (const p of all) assert.ok(Math.abs(Math.hypot(p.position[0], p.position[1]) - 2) < 0.002);
  assert.ok(!out.some(p => p.id === 'diente-2'), 'an id already in use is left alone');
  const arc = R.repeatAround([one], 3, 'z', [0, 0, 0], new Set(), 180).at(-1); assert.ok(Math.abs(arc.position[1] + 2) < 0.002, 'an arc ends where asked');
});
test('a ring becomes a body: in line, thinner to the tail, on the same floor, and it is valid', () => {
  const d = structuredClone(T.freshVehicle('caballo').definition), ring = [box('anillo', [0, 1, 1], [2, 2, 1])], made = R.longBody(ring, { count: 12, gap: 0.8, tail: 0.3 }, new Set());
  assert.equal(made.segments.length, 12); made.parts.forEach((p, i) => { assert.ok(Math.abs(p.position[1] - p.size[1] / 2) < 0.002, 'rests on the floor'); assert.ok(Math.abs(p.position[2] - 1 - i * 0.8) < 0.002); }); assert.ok(Math.abs(made.parts.at(-1).size[0] - 0.6) < 0.002);
  d.look.parts = made.parts; d.chain = { segments: made.segments, sway: 0, wave: 1 }; const clean = C.normalizeVehicle(d); assert.equal(clean.chain.segments.length, 12); assert.equal(clean.look.parts.length, 12); assert.deepEqual(clean.look.parts.map(p => p.position), made.parts.map(p => p.position), 'nothing is pulled back');
});
test('what fits is said before: segments, pieces and length', () => {
  assert.equal(R.longBodyMost([box('a', [0, 0, 0])], 1, 0.5), 24); assert.equal(R.longBodyMost([box('a', [0, 0, 0])], 1, 6), 11); assert.ok(R.longBodyMost(Array.from({ length: 40 }, (_, i) => box(`p${i}`, [0, 0, 0])), 100, 0.5) <= 4);
});
test('light inside: one per vehicle, over the driver, and a mood recolours everything that shines there', () => {
  const d = structuredClone(T.freshVehicle('buggy').definition), before = d.lights?.length ?? 0; assert.ok(L.lightCabin(d)); assert.equal(d.lights.length, before + 1); const light = d.lights.find(L.isCabin), seat = d.seats[0]; assert.ok(light.position[1] > seat.position[1] + 0.5 && light.pitch < 0);
  assert.ok(L.lightCabin(d, 'roja')); assert.equal(d.lights.length, before + 1); assert.equal(d.lights.find(L.isCabin).color, '#ff5a48');
  const car = structuredClone(T.freshVehicle('auto').definition); L.lightCabin(car, 'noche'); assert.ok(car.look.parts.filter(p => p.signal === 'cabin').length > 2); assert.ok(car.look.parts.filter(p => p.signal === 'cabin').every(p => p.color === '#6f9dff'));
});
test('every cabin of VIPER has a light inside and lamps that answer to the same key', () => {
  for (const id of ['auto', 'camion', 'oruga', 'helicoptero', 'avioneta', 'lancha']) { const { definition: d } = T.freshVehicle(id); assert.equal(d.lights.filter(L.isCabin).length, 1, id); assert.ok(d.lights.some(l => l.signal === 'head'), id); assert.ok(d.look.parts.some(p => p.signal === 'cabin'), id); assert.ok(d.look.parts.length <= C.VEHICLE_LIMITS.parts); assert.deepEqual(C.vehicleErrors?.(d) ?? [], []); }
});
test('a sail is not hull: the box and the weight stay low, and nobody sits up the mast', async () => {
  const { hullOf } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts'), tall = hullOf('boat', { center: [0, 0, 0], size: [1.4, 8, 5.5] }, [1.4, 8, 5.5]);
  assert.ok(tall.size[1] < 1 && Math.abs(tall.center[1] - tall.size[1] / 2 + 4) < 1e-9); assert.equal(hullOf('boat', { center: [0, 0, 0], size: [2, 1, 5] }, [2, 1, 5]), null); assert.equal(hullOf('wheeled', { center: [0, 0, 0], size: [2, 3, 5] }, [2, 3, 5]), null);
});
test('a creature that already bends starts with a short body, everything else with a long one', () => {
  assert.equal(R.longBodyStart('creature', [{}]), 3); assert.equal(R.longBodyStart('creature'), 10); assert.equal(R.longBodyStart('wheeled', [{}]), 10);
});
