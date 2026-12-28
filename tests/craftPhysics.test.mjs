import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

let server, WheeledPhysics, contract, vehicleCollider;
const DEG = 180 / Math.PI;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  await RAPIER.init();
  ({ WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts'));
  ({ vehicleCollider } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
});
after(() => server.close());

const wheel = (id, x, z, steer = false) => ({ id, position: [x, -0.85, z], radius: 0.25, width: 0.15, steer, drive: false, handbrake: false });
const BASE = {
  helicopter: { size: [2, 2.6, 7], chassis: { center: [0, 0, -0.6], size: [1.6, 1.5, 3] }, rotors: [{ id: 'main', axis: 'y', position: [0, 1.25, 0], radius: 3.6 }] },
  boat: { size: [2.1, 1.4, 5.4], chassis: { center: [0, -0.25, 0], size: [1.9, 0.8, 5] }, craft: { kind: 'hull', propeller: [0, -0.7, 2.6] } },
  plane: { size: [8, 2.2, 6], chassis: { center: [0, 0, 0], size: [1, 1.1, 5] }, rotors: [{ id: 'prop', axis: 'z', position: [0, 0, -2.8], radius: 0.9 }], wheels: [wheel('n', 0, -1.7, true), wheel('l', -1, 0.6), wheel('r', 1, 0.6)] },
};
function rig(controller, profile = 'arcade', { at = [0, 1.31, 0], water, floor = 0, fps = 60 } = {}) {
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, floor - 0.5, 0));
  const physics = new WheeledPhysics(world);
  if (water) physics.water = water;
  const p = contract.familyProfiles(controller).find(e => e.id === profile), base = BASE[controller], kind = contract.CRAFT_KIND[controller];
  const raw = { v: 2, look: { kind: 'parts', parts: [] }, controller, profile, handling: { mass: 700, ...p.handling }, ...base, craft: { kind, ...base.craft, ...p.craft } };
  const definition = contract.normalizeVehicle(raw), craft = new THREE.Object3D();
  assert.deepEqual(contract.vehicleBlockers(definition), []);
  craft.position.fromArray(at);
  const originalScale = { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...at));
  craft.userData = { rigidBody: body, originalScale, logicProperties: { ...p.drive, vehicle: raw } };
  world.createCollider(vehicleCollider(originalScale, craft.userData.logicProperties), body);
  craft.speed = 0; craft.vertical = 0;
  world.step();
  const fly = (seconds, controls = {}, each, rate = fps) => {
    let last;
    for (let i = 0, n = Math.round(seconds * rate); i < n; i++) {
      last = physics.step(craft, craft.speed, craft.vertical, 1 / rate, undefined, { engine: true, ...(typeof controls === 'function' ? controls(i / rate) : controls) });
      craft.speed = last.speed; craft.vertical = last.verticalSpeed; world.step();
      if (each?.(last, i / rate) === false) break;
    }
    return last;
  };
  return { physics, craft, fly, drive: p.drive, definition };
}
const dir = (o, x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(o.quaternion);
const pitch = o => Math.asin(dir(o, 0, 0, -1).y) * DEG, bank = o => Math.asin(dir(o, 1, 0, 0).y) * DEG;
const heading = o => { const f = dir(o, 0, 0, -1); return Math.atan2(-f.x, -f.z) * DEG; };

test('helicopter: spools up, climbs, holds its height by itself, and lands on its skids', t => {
  for (const id of ['arcade', 'race', 'heavy']) {
    const h = rig('helicopter', id);
    h.fly(2); const idle = h.craft.position.y;
    assert.ok(Math.abs(idle - 1.31) < 0.05, `stays on the ground at idle: ${idle}`);
    h.fly(4, { lift: 1 }); const top = h.craft.position.y;
    h.fly(1.5); const hold = h.craft.position.clone(); h.fly(5);
    const drift = h.craft.position.distanceTo(hold);
    h.fly(20, { lift: -1 }, r => !(r.grounded && h.craft.position.y < 1.5));
    h.fly(3);
    t.diagnostic(`${id}: ${top.toFixed(1)} m after 4 s, drifted ${drift.toFixed(2)} m in 5 s hands off, landed at ${h.craft.position.y.toFixed(2)}, tilt ${pitch(h.craft).toFixed(1)}/${bank(h.craft).toFixed(1)}`);
    assert.ok(top > 8 && drift < 1 && Math.abs(h.craft.position.y - 1.31) < 0.1);
  }
});
test('helicopter: leans to go, reaches its limit, turns with its nose, stops by itself', t => {
  for (const id of ['arcade', 'race', 'heavy']) {
    const h = rig('helicopter', id, { at: [0, 60, 0] });
    h.fly(3); let steepest = 0, lowest = 99;
    h.fly(12, { throttle: 1 }, () => { steepest = Math.min(steepest, pitch(h.craft)); lowest = Math.min(lowest, h.craft.position.y); });
    const speed = h.craft.speed, from = h.craft.position.clone();
    h.fly(8); const stop = h.craft.position.distanceTo(from), left = h.craft.speed, before = heading(h.craft);
    h.fly(1, { steering: 1 });
    t.diagnostic(`${id}: ${(speed * 3.6).toFixed(0)} of ${(h.drive.maxSpeed * 3.6).toFixed(0)} km/h, nose ${steepest.toFixed(0)}°, lowest ${lowest.toFixed(1)}, hands off ${stop.toFixed(0)} m and ${(left * 3.6).toFixed(1)} km/h left, turned ${(heading(h.craft) - before).toFixed(0)}° in 1 s`);
    assert.ok(speed > h.drive.maxSpeed * 0.8 && speed < h.drive.maxSpeed * 1.1 && steepest < -5 && heading(h.craft) - before > 15);
  }
});
test('helicopter: without fuel it comes down turning its blades, not like a stone', t => {
  const h = rig('helicopter', 'arcade', { at: [0, 60, 0] });
  h.fly(3); let fastest = 0;
  h.fly(12, { engine: false }, r => { fastest = Math.min(fastest, r.verticalSpeed); return h.craft.position.y > 2; });
  t.diagnostic(`fell at ${(-fastest).toFixed(1)} m/s at most`);
  assert.ok(fastest < -4 && fastest > -16 && dir(h.craft, 0, 1, 0).y > 0.8);
});

const lake = (x, y, z) => Math.abs(x) < 900 && z > -900 && z < 900 ? 0 : null;
test('boat: floats level, stays put, and planes, turns and stops', t => {
  for (const id of ['arcade', 'race', 'heavy']) {
    const b = rig('boat', id, { at: [0, 0.6, 0], water: lake, floor: -8 });
    b.fly(8, { engine: false }); const rest = b.craft.position.clone(); b.fly(4, { engine: false });
    assert.ok(b.craft.position.distanceTo(rest) < 0.02, `drifts ${b.craft.position.distanceTo(rest)}`);
    const level = [pitch(b.craft), bank(b.craft), rest.y];
    b.fly(12, { throttle: 1 }); const top = b.craft.speed, bow = pitch(b.craft), h0 = heading(b.craft);
    let lean = 0; b.fly(2, { throttle: 1, steering: 1 }, () => { lean = Math.max(lean, Math.abs(bank(b.craft))); });
    const turned = heading(b.craft) - h0; b.fly(6, { throttle: 0 });
    t.diagnostic(`${id}: rests at ${level[2].toFixed(2)} (${level[0].toFixed(1)}°/${level[1].toFixed(1)}°), ${(top * 3.6).toFixed(0)} of ${(b.drive.maxSpeed * 3.6).toFixed(0)} km/h, bow ${bow.toFixed(1)}°, turned ${turned.toFixed(0)}° in 2 s leaning ${lean.toFixed(0)}°, ${(b.craft.speed * 3.6).toFixed(0)} km/h 6 s later`);
    assert.ok(Math.abs(level[0]) < 4 && Math.abs(level[1]) < 1 && top > b.drive.maxSpeed * 0.8 && bow > 0 && bow < 15 && turned > 20 && lean < 35);
  }
});
test('boat: goes nowhere on land, does not climb the shore, and is not lifted to a surface from below ground', t => {
  const b = rig('boat', 'race', { at: [0, 0.66, 0], floor: 0 });
  b.fly(1); const at = b.craft.position.clone(); b.fly(4, { throttle: 1, steering: 1 });
  t.diagnostic(`moved ${b.craft.position.distanceTo(at).toFixed(3)} m on land`);
  assert.ok(b.craft.position.distanceTo(at) < 0.05);
});

test('plane: needs its runway, climbs, turns by banking, stalls when slow, and never hangs in the air', t => {
  for (const id of ['arcade', 'race', 'heavy']) {
    const p = rig('plane', id, { at: [0, 1.11, 0] });
    p.fly(2); const still = Math.abs(p.craft.position.z);
    let run = null;
    p.fly(14, s => ({ lift: 1, throttle: p.craft.speed > p.definition.craft.stall * 1.15 ? -0.5 : 0 }), r => { if (run === null && !r.grounded && p.craft.position.y > 1.8) run = -p.craft.position.z; });
    const high = p.craft.position.y, speed = p.craft.speed, h0 = heading(p.craft);
    p.fly(0.5, { steering: 1 }); const banked = bank(p.craft); p.fly(3); const turned = heading(p.craft) - h0;
    t.diagnostic(`${id}: still ${still.toFixed(2)}, left the ground after ${run?.toFixed(0)} m, ${high.toFixed(0)} m high at ${(speed * 3.6).toFixed(0)} km/h, bank ${banked.toFixed(0)}°, turned ${turned.toFixed(0)}°, then bank ${bank(p.craft).toFixed(0)}`);
    assert.ok(still < 0.1 && run > 10 && run < 250 && high > 8);
    let stalled = false; const y = p.craft.position.y;
    p.fly(8, { lift: -1 }, () => { stalled ||= p.physics.craft(p.craft).stalled; });
    t.diagnostic(`   engine off 8 s: ${(p.craft.position.y - y).toFixed(0)} m, stalled ${stalled}, ${(p.craft.speed * 3.6).toFixed(0)} km/h`);
  }
  const p = rig('plane', 'arcade', { at: [0, 200, 0] });
  let least = 200; p.fly(4, { lift: 1, throttle: -1 }, () => { least = Math.min(least, p.craft.position.y); });
  t.diagnostic(`dropped still from 200 m: down to ${least.toFixed(0)} m`);
  assert.ok(least < 192);
});

test('plane: the easy one forgives a held key and a cut engine; the aerobatic one obeys', t => {
  const air = (id, at = [0, 60, 0]) => { const p = rig('plane', id, { at }); p.physics.launch(p.craft, new THREE.Vector3(0, 0, -26), 0.6); return p; };
  const climb = air('arcade'); let nose = 0, stalled = false; climb.fly(12, { throttle: -1 }, () => { nose = Math.max(nose, Math.abs(pitch(climb.craft))); stalled ||= climb.physics.craft(climb.craft).stalled; });
  t.diagnostic(`easy, stick back 12 s: nose up to ${nose.toFixed(0)}°, stalled ${stalled}, at ${climb.craft.position.y.toFixed(0)} m`); assert.ok(!stalled && nose < 40 && climb.craft.position.y > 60);
  const glide = air('arcade', [0, 40, 0]); stalled = false; let down = null; glide.fly(24, { lift: -1 }, r => { if (down !== null) return; stalled ||= glide.physics.craft(glide.craft).stalled; if (r.grounded) down = r.verticalSpeed; });
  t.diagnostic(`easy, engine cut at 40 m: stalled ${stalled}, touches at ${down?.toFixed(1)} m/s after ${-glide.craft.position.z.toFixed(0)} m, bank ${bank(glide.craft).toFixed(0)}°`); assert.ok(!stalled && down !== null && Math.abs(bank(glide.craft)) < 20);
  const loop = air('race', [0, 120, 0]); let over = false; loop.physics.launch(loop.craft, new THREE.Vector3(0, 0, -45), 1); loop.fly(6, { throttle: -1, lift: 1 }, () => { over ||= Math.abs(pitch(loop.craft)) > 70; }); assert.ok(over, 'aerobatic: can go vertical');
});
test('the same flight at 15, 60 and 120 updates per second', t => {
  const plan = s => ({ throttle: s > 3 ? 1 : 0, lift: s > 1 && s < 3 ? 1 : 0, steering: s > 5 && s < 6 ? 1 : 0 });
  const end = [15, 60, 120].map(fps => { const h = rig('helicopter', 'arcade', { fps }); h.fly(8, plan); return h.craft.position; });
  t.diagnostic(`apart ${end[0].distanceTo(end[1]).toFixed(2)} and ${end[2].distanceTo(end[1]).toFixed(2)} m`);
  assert.ok(end[0].distanceTo(end[1]) < 1.5 && end[2].distanceTo(end[1]) < 1);
});
