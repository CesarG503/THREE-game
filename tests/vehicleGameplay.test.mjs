import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, G;
before(async () => { kit = await vehicleTrack(); G = await kit.load('/server/shared/vehicleGameplay.ts'); });
after(() => kit.server.close());
const wall = (z, x = 0) => world => world.createCollider(kit.RAPIER.ColliderDesc.cuboid(30, 4, 0.5).setTranslation(x, 4, z));
const TURBO = { mode: 'recharge', power: 9, speed: 8, duration: 2, recharge: 4, delay: 1, activation: 'hold' };
const HURT = { durabilityEnabled: true, durability: 100, maxDurability: 100, impact: { profile: 'moderate' } };
const life = v => v.userData.logicProperties.durability;
/** Against a wall at the speed that `seconds` of throttle give. */
const crash = (seconds, logic = HURT, more = {}) => { const t = kit.track({ scene: wall(-60) }), v = t.add({ id: 'buggy', logic, ...more }); t.ride(v); t.run(1); t.run(seconds, { forward: true }); t.run(6); return { ...t, v }; };

for (const [id, plain] of [['buggy'], ['auto'], ['cafe'], ['lancha'], ['historica', true]]) test(`turbo: ${id} corre más, sin saltos, y vuelve a su máxima`, () => {
  const top = logic => { const t = kit.track(id === 'lancha' ? { } : {}), v = t.add({ id: plain ? undefined : id, plain, logic }); if (id === 'lancha') t.system.wheeled.water = () => 0.8; t.ride(v); t.run(11, { forward: true }); const before = t.system.speed; let last = before, jump = 0, peak = 0; t.run(1.9, { forward: true, turbo: true }, s => { jump = Math.max(jump, Math.abs(s.speed - last)); last = s.speed; peak = Math.max(peak, s.speed); }); t.run(14, { forward: true }); return { before, peak, jump, end: t.system.speed }; };
  // A boat takes its time to lose speed: both runs are compared at the same moment.
  const none = top({}), with_ = top({ turbo: TURBO });
  assert.ok(Math.abs(none.before - with_.before) < 0.05, 'sin usarlo, maneja igual');
  assert.ok(none.peak - none.before < 0.5, 'sin turbo la tecla no hace nada');
  assert.ok(with_.peak > with_.before + 3 && with_.peak <= with_.before + TURBO.speed + 0.6, JSON.stringify(with_));
  assert.ok(with_.jump < 1, `salto de velocidad ${with_.jump}`);
  assert.ok(Math.abs(with_.end - none.end) < 0.6, JSON.stringify(with_));
});

test('turbo: gasta, no parpadea vacío, espera y recarga; el limitado no vuelve', () => {
  for (const mode of ['recharge', 'limited']) {
    const t = kit.track(), v = t.add({ logic: { turbo: { ...TURBO, mode } } }); t.ride(v); t.run(2, { forward: true });
    let starts = 0, was = false; t.run(4, { forward: true, turbo: true }, s => { const now = s.boost.state(v).active; if (now && !was) starts++; was = now; });
    assert.equal(starts, 1); assert.ok(t.system.boost.state(v).reserve < 0.4);
    t.run(6, { forward: true }); assert.equal(t.system.boost.state(v).reserve, mode === 'recharge' ? 1 : 0);
  }
});
test('turbo: por combustible vacía más el tanque y por pads solo carga con pads', () => {
  const spent = turbo => { const t = kit.track(), v = t.add({ logic: { turbo } }); t.ride(v); t.run(2, { forward: true }); const a = v.userData.logicProperties.consumableUse; t.run(2, { forward: true, turbo: true }); return a - v.userData.logicProperties.consumableUse; };
  assert.ok(spent({ ...TURBO, mode: 'fuel', burn: 5 }) > spent(undefined) * 2);
  const t = kit.track(), v = t.add({ logic: { turbo: { ...TURBO, mode: 'pads' } } }); t.ride(v); t.run(1, { forward: true }); t.run(3, { forward: true, turbo: true }); t.run(5);
  assert.equal(t.system.boost.state(v).reserve, 0); t.system.boost.charge(v, 0.5); assert.equal(t.system.boost.state(v).reserve, 0.5);
});
test('turbo: en el aire no empuja si no lo permite', () => {
  const G2 = G.normalizeTurbo(TURBO), s = G.newTurboState();
  assert.equal(G.stepTurbo(G2, s, 0.1, { key: true, speed: 20, grounded: false, able: true, fuel: 5 }), 0);
});

test('choque: rozar y apoyarse no lastima, chocar fuerte sí, y una sola vez', () => {
  const soft = kit.track({ scene: wall(-2.6) }), a = soft.add({ logic: HURT }); soft.ride(a); soft.run(1); soft.run(12, { forward: true }); assert.equal(life(a), 100, 'empujar la pared');
  const hard = crash(4); assert.ok(life(hard.v) < 90 && life(hard.v) > 30, `quedó ${life(hard.v)}`);
  let hits = 0, last = life(hard.v); hard.run(6, { forward: true }, () => { if (life(hard.v) < last - 0.01) hits++; last = life(hard.v); }); assert.ok(hits <= 1, `${hits} golpes apoyado`);
  assert.ok(hard.character.health < 100, 'sacude a quien maneja');
});
test('choque: más rápido duele más; invulnerable y mapas viejos no cambian', () => {
  assert.ok(life(crash(1.3).v) > life(crash(5).v));
  assert.equal(life(crash(5, { ...HURT, durabilityEnabled: false }).v), 100);
  const old = crash(5, { durabilityEnabled: true, durability: 100, maxDurability: 100, impact: undefined }); assert.equal(life(old.v), 100, 'sin elegirlo no aparece daño por choque');
});
test('choque: la moto original con daño elegido también lo siente, y sin elegirlo no', () => {
  const go = logic => { const t = kit.track({ scene: wall(-60) }), v = t.add({ plain: true, logic }); t.ride(v); t.run(1); t.run(6, { forward: true }); return life(v); };
  assert.ok(go(HURT) < 95); assert.equal(go({ ...HURT, impact: undefined }), 100);
});
test('choque: caer suave no lastima y caer de muy alto sí', () => {
  const fall = y => { const t = kit.track(), v = t.add({ logic: HURT, at: [0, y, 0] }); t.ride(v); t.run(5); return life(v); };
  assert.equal(fall(0.6), 100); assert.ok(fall(30) < 100, `quedó ${fall(30)}`);
});
test('reparar la deja como nueva, con el turbo lleno', () => {
  const { v, system } = crash(5, { ...HURT, turbo: TURBO }); system.boost.state(v).reserve = 0; system.repair(v);
  assert.equal(life(v), 100); assert.equal(system.boost.state(v).reserve, 1);
});

/** One drives into another that is parked, side on. */
const ram = (mine, other, seconds = 3) => {
  const t = kit.track(), a = t.add({ id: 'buggy', ...mine }), b = t.add({ id: 'auto', at: [0, 0, -40], yaw: Math.PI / 2, ...other }), from = b.position.clone(); let deep = 0, high = 0;
  t.ride(a); t.run(1);
  const each = () => { high = Math.max(high, a.position.y, b.position.y); };
  t.run(seconds, { forward: true }, each); t.run(5, {}, each); return { ...t, a, b, moved: b.position.distanceTo(from), high, deep };
};
const heavy = (id, mass) => { const { definition } = kit.freshVehicle(id); definition.handling.mass = mass; return { id, definition }; };
test('choque entre vehículos: el estacionado se mueve, según el peso, y nadie sale volando', () => {
  const light = ram({}, heavy('auto', 300)), big = ram({}, heavy('auto', 5000));
  assert.ok(light.moved > 1, `liviano ${light.moved}`); assert.ok(big.moved < light.moved / 2, `pesado ${big.moved} liviano ${light.moved}`);
  for (const r of [light, big]) { assert.ok(r.high < 3, `altura ${r.high}`); assert.ok([...r.b.position.toArray(), ...r.a.position.toArray()].every(Number.isFinite)); assert.ok(!r.system.coasting.has(r.b), 'vuelve a dormir'); assert.ok(r.b.userData.rigidBody.isFixed()); }
});
test('choque entre vehículos: los dos se lastiman, sin contacto no pasa nada', () => {
  const r = ram({ logic: HURT }, { logic: HURT }, 4); assert.ok(life(r.a) < 100 && life(r.b) < 100, `${life(r.a)} ${life(r.b)}`);
  const t = kit.track(), a = t.add({}), b = t.add({ id: 'auto', at: [5, 0, -20] }), at = b.position.clone(); t.ride(a); t.run(5, { forward: true }); assert.ok(b.position.distanceTo(at) < 1e-6); assert.ok(b.userData.rigidBody.isFixed());
});
test('choque entre vehículos: una moto de un mapa viejo sigue siendo un poste', () => {
  const r = ram({}, { plain: true }); assert.ok(r.moved < 1e-6);
});
test('peso: sin elegirlo no cambia nada; eligiéndolo se nota al acelerar y frenar', () => {
  const go = (mass, weight) => { const d = heavy('buggy', mass); if (weight) d.definition.handling.weight = true; const t = kit.track(), v = t.add(d); t.ride(v); t.run(1.5, { forward: true }); return t.system.speed; };
  assert.ok(Math.abs(go(300) - go(3000)) < 0.01); assert.ok(go(300, true) > go(3000, true) + 2);
  assert.ok(Math.abs(go(720, true) - go(720)) < 0.3, 'el buggy de siempre sigue igual');
});
test('dos vehículos iguales tienen cada uno su turbo y su vida', () => {
  const t = kit.track(), a = t.add({ logic: { ...HURT, turbo: TURBO } }), b = t.add({ at: [30, 0, 0], logic: { ...HURT, turbo: TURBO } }); t.ride(a); t.run(1.5, { forward: true, turbo: true }); t.system.durability.damage(a, 20);
  assert.ok(t.system.boost.state(a).reserve < 1); assert.equal(t.system.boost.state(b).reserve, 1); assert.equal(life(b), 100);
});
