import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

// A simulated gamepad: nothing here says anything about real hardware.
let kit, InputManager, stickCurve, comfort, contract;
const asked = { count: 0 }, rumbled = [];
let device = null;
const pad = () => ({ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (_, o) => { rumbled.push(o); return Promise.resolve(); } } });
const press = (i, value = 1) => { device.buttons[i] = { pressed: value > 0.5, value }; };

before(async () => {
  kit = await vehicleTrack();
  ({ InputManager, stickCurve } = await kit.load('/src/client/input/InputManager.ts'));
  comfort = await kit.load('/src/client/vehicles/vehicleComfort.ts'); contract = await kit.load('/server/shared/vehicleContract.ts');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => { asked.count++; return [device]; } } });
});
after(() => kit.server.close());

/** The real input, with its listeners on a page that only hears events. */
function input() {
  const page = { document: globalThis.document, window: globalThis.window };
  const window = new EventTarget(), document = Object.assign(new EventTarget(), { activeElement: null });
  globalThis.window = window; globalThis.document = document;
  const manager = new InputManager();
  for (const key of ['window', 'document']) if (page[key]) globalThis[key] = page[key]; else delete globalThis[key];
  const plug = (type) => window.dispatchEvent(Object.assign(new Event(type), { gamepad: { index: 0 } }));
  // Reading asks whether somebody is typing, so a page has to be there.
  const poll = manager.pollPad.bind(manager);
  manager.pollPad = () => { globalThis.document = document; try { return poll(); } finally { if (page.document) globalThis.document = page.document; else delete globalThis.document; } };
  return { manager, plug };
}
function drive({ id = 'buggy', logic, definition, connected = true } = {}) {
  device = pad(); asked.count = 0; rumbled.length = 0;
  const t = kit.track(), { manager, plug } = input(); t.game.inputManager = manager; if (connected) plug('gamepadconnected');
  const v = t.add({ id, definition, logic }); t.ride(v); return { ...t, v, manager, plug };
}
const trace = (t, seconds, keys) => { const out = []; t.run(seconds, keys, () => { out.push(...t.v.position.toArray(), t.system.speed); }); return out; };

test('the sticks ignore the dead zone and start gently', () => {
  for (const v of [0, 0.05, 0.12, -0.12]) assert.equal(stickCurve(v), 0);
  assert.equal(stickCurve(1), 1); assert.equal(stickCurve(-1), -1);
  assert.ok(stickCurve(0.56) > 0 && stickCurve(0.56) < 0.5);
});

test('without a gamepad nothing is asked for, and driving is the same', () => {
  const none = drive({ connected: false }); const a = trace(none, 2, { forward: true, left: true });
  assert.equal(asked.count, 0);
  const idle = drive(); const b = trace(idle, 2, { forward: true, left: true });
  assert.ok(asked.count > 0); assert.deepEqual(a, b, 'a gamepad at rest changes nothing');
  idle.system.dismount(); idle.plug('gamepaddisconnected'); asked.count = 0; idle.run(0.1); assert.equal(asked.count, 0, 'an unplugged pad is not read on foot');
});

test('full triggers and stick drive like the keys, and half of them in between', () => {
  for (const id of ['buggy', 'moto']) {
    const keys = drive({ id }); const want = trace(keys, 2, { forward: true, left: true });
    const full = drive({ id }); press(7); device.axes[0] = -1; assert.deepEqual(trace(full, 2), want, `${id} full`);
    const speed = (value) => { const t = drive({ id }); press(7, value); t.run(1.5); return t.system.speed; };
    const half = speed(0.4), all = speed(1);
    assert.ok(half > 0.5 && half < all * 0.85, `${id}: ${half} of ${all}`);
    const turned = (x) => { const t = drive({ id }); press(7); t.run(1); device.axes[0] = x; t.run(0.6); return Math.abs(new kit.THREE.Vector3(0, 0, -1).applyQuaternion(t.v.quaternion).x); };
    const some = turned(0.6), most = turned(1); assert.ok(some > 0.02 && some < most * 0.85, `${id}: ${some} of ${most}`);
  }
});

test('half a trigger or half a stick count in every family', () => {
  for (const id of ['lancha', 'helicoptero', 'avioneta', 'oruga']) {
    let base; try { base = kit.freshVehicle(id); } catch { continue; } if (!base?.definition) continue;
    const t = drive({ id }), seen = [], wheeled = t.system.wheeled, step = wheeled.step.bind(wheeled);
    wheeled.step = (...args) => { seen.push(args[5]); return step(...args); };
    press(7, 0.5); device.axes[0] = 0.6; t.run(0.3);
    const c = seen.at(-1); assert.ok(Math.abs(c.throttle - 0.5) < 1e-9, `${id} throttle ${c.throttle}`); assert.ok(c.steering < -0.2 && c.steering > -0.8, `${id} steering ${c.steering}`);
  }
});

test('A, B and X are the handbrake or up, down and turbo', () => {
  const car = drive({ logic: { turbo: { mode: 'recharge' } } }), sent = [], step = car.system.wheeled.step.bind(car.system.wheeled);
  car.system.wheeled.step = (...args) => { sent.push(args[5]); return step(...args); };
  press(7); car.run(1); press(0); car.run(0.2); assert.equal(sent.at(-1).handbrake, true); press(0, 0); press(2); car.run(0.5); assert.equal(car.system.boost.state(car.v).active, true);
  const air = drive({ id: 'helicoptero' }), lifts = [], fly = air.system.wheeled.step.bind(air.system.wheeled);
  air.system.wheeled.step = (...args) => { lifts.push(args[5].lift); return fly(...args); };
  press(0); air.run(0.2); assert.equal(lifts.at(-1), 1); press(0, 0); press(1); air.run(0.2); assert.equal(lifts.at(-1), -1);
});

test('Y gets off, up turns the lights on, L3 honks, the right stick looks and R3 changes camera, once a press', () => {
  const t = drive(), looked = [], cameras = [];
  t.game.cameraController = { rotationSpeed: 0.004, handleTouchLook: (x, y) => looked.push([x, y]), cycleCameraCallback: () => (cameras.push(1), true), applyProfile() {}, setUIOpen() {} };
  t.run(0.1);
  press(12); t.run(0.3); assert.equal(t.system.body.wanted, true, 'held, it toggles once'); press(12, 0);
  press(11); t.run(0.3); assert.equal(cameras.length, 1); press(11, 0);
  device.axes[2] = 1; t.run(0.1); assert.ok(looked.length && looked.at(-1)[0] > 0 && looked.at(-1)[1] === 0); device.axes[2] = 0;
  press(10); t.run(0.1); assert.equal(t.system.horn, true); press(10, 0); t.run(0.1); assert.equal(t.system.horn, false);
  press(3); t.run(0.1); assert.equal(t.system.mounted, null);
});

test('a button already held when one gets on does nothing', () => {
  const t = drive(); press(3); t.run(0.5); assert.equal(t.system.mounted, t.v);
  press(3, 0); t.run(0.1); press(3); t.run(0.1); assert.equal(t.system.mounted, null);
});

test('a paused or typing player is not driven, and unplugging leaves the keys', () => {
  const t = drive(); press(7); t.manager.movementCheckCallback = () => true; t.run(1); assert.ok(Math.abs(t.system.speed) < 0.1);
  t.manager.movementCheckCallback = null; t.run(1); assert.ok(t.system.speed > 1);
  t.plug('gamepaddisconnected'); asked.count = 0; t.run(0.5); assert.equal(asked.count, 0);
});

test('the controller shakes as much as the screen is allowed to, and not at all at zero', () => {
  const t = drive(); t.run(0.1);
  comfort.setVehicleComfort({ shake: 0.5 }); t.system.rumble(0.8); assert.equal(rumbled.at(-1).strongMagnitude, 0.4);
  rumbled.length = 0; comfort.setVehicleComfort({ shake: 0 }); t.system.rumble(1); assert.equal(rumbled.length, 0);
  comfort.setVehicleComfort({ shake: 1 });
});

test('preferences default to what there was, and each one does its thing', () => {
  const c = comfort.vehicleComfort(); assert.equal(c.steering, 1); assert.equal(c.invertPitch, false); assert.equal(c.turboMode, 'hold');
  const sent = (id, keys, logic) => { const t = drive({ id, logic }), seen = [], step = t.system.wheeled.step.bind(t.system.wheeled); t.system.wheeled.step = (...a) => { seen.push(a[5]); return step(...a); }; t.run(0.2, keys); return { t, last: () => seen.at(-1) }; };
  try {
    comfort.setVehicleComfort({ steering: 0.5 }); assert.equal(sent('buggy', { left: true }).last().steering, 0.5);
    comfort.setVehicleComfort({ steering: 1.5 }); assert.equal(sent('buggy', { left: true }).last().steering, 1);
    comfort.setVehicleComfort({ steering: 1, invertPitch: true });
    assert.equal(sent('helicoptero', { forward: true }).last().throttle, -1); assert.equal(sent('buggy', { forward: true }).last().throttle, 1);
    assert.equal(sent('avioneta', { forward: true }).last().lift, 1, 'on the runway W still gives engine');
    comfort.setVehicleComfort({ invertPitch: false, turboMode: 'toggle' });
    const { t } = sent('buggy', { forward: true }, { turbo: { mode: 'recharge' } }), on = () => t.system.boost.state(t.v).active, tap = () => { t.manager.keys.turbo = true; t.run(0.1, { forward: true }); t.manager.keys.turbo = false; t.run(0.3, { forward: true }); };
    t.run(1, { forward: true }); tap(); assert.equal(on(), true, 'stays on after letting go'); tap(); assert.equal(on(), false);
    tap(); t.system.dismount(); t.ride(t.v); t.run(0.3, { forward: true }); assert.equal(on(), false, 'getting on again starts without it');
  } finally { comfort.setVehicleComfort({ steering: 1, invertPitch: false, turboMode: 'hold' }); }
});

 test('Y mounts a nearby vehicle and B jumps on wheels', () => {
  const t = drive({ logic: { jumpForce: 6 } }); t.system.dismount(); t.system.lastRiderPosition.copy(t.v.position); t.run(0.1); press(3); t.run(0.1); assert.equal(t.system.mounted, t.v);
  press(3, 0); t.run(0.5); const seen = [], step = t.system.wheeled.step.bind(t.system.wheeled); t.system.wheeled.step = (...args) => { seen.push(args[5]); return step(...args); }; press(1); t.run(0.1); assert.ok(seen.some(c => c.jump > 0));
 });
