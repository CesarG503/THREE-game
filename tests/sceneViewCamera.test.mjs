import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { SceneViewCamera } = await server.ssrLoadModule('/src/client/editor/scene/SceneViewCamera.ts');
test.after(() => server.close());

/** Counts what is listening, so a camera that closes can be shown to leave nothing behind. */
class Target extends EventTarget {
  listening = 0;
  addEventListener(type, handler, options) {
    super.addEventListener(type, handler, options);
    this.listening++;
    options?.signal?.addEventListener('abort', () => { this.listening--; });
  }
}
function setup({ depth = () => null, lock, onContext, direct, anchored, onTap } = {}) {
  const window = new Target(), document = new Target(), canvas = new Target();
  window.matchMedia = () => ({ matches: false });
  Object.assign(document, { hidden: false, activeElement: null, pointerLockElement: null, exits: 0, exitPointerLock() { this.exits++; this.pointerLockElement = null; this.dispatchEvent(new Event('pointerlockchange')); } });
  Object.assign(canvas, { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), captured: null, setPointerCapture(id) { this.captured = id; }, hasPointerCapture(id) { return this.captured === id; }, releasePointerCapture() { this.captured = null; } });
  if (lock) canvas.requestPointerLock = lock;
  globalThis.window = window; globalThis.document = document;
  const camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 500);
  camera.position.set(1, 2, 3); camera.updateMatrixWorld();
  const view = new SceneViewCamera({ camera, canvas, inViewport: (target) => target === canvas, depthAt: depth, onContext, direct, anchored, onTap });
  const send = (type, props = {}, target = canvas) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: 300, movementX: 0, movementY: 0, deltaY: 0, deltaMode: 0, altKey: false, ...props });
    Object.defineProperty(event, 'target', { value: target });
    window.dispatchEvent(event);
    return event;
  };
  const key = (code, type = 'keydown') => type === 'keydown' ? view.handleKey({ code }) : send('keyup', { code });
  const run = (seconds, fps = 60) => { const frames = Math.round(seconds * fps); for (let i = 0; i < frames; i++) view.update(1 / fps); };
  return { window, document, canvas, camera, view, send, key, run };
}
const at = (x, y, z, yaw = 0, pitch = 0, pivotDistance = 10) => ({ position: new THREE.Vector3(x, y, z), yaw, pitch, pivotDistance });
const near = (a, b, tolerance = 1e-3) => assert.ok(a.distanceTo(b) <= tolerance, `${a.toArray()} vs ${b.toArray()}`);

test('nothing moves without the right button', () => {
  const { view, key, run } = setup();
  view.open(at(0, 5, 0));
  assert.equal(key('KeyW'), false); assert.equal(key('KeyE'), false);
  run(0.5);
  near(view.pose.position, new THREE.Vector3(0, 5, 0), 0);
  view.close();
});
test('W follows the look also up and down, Q and E follow the world', () => {
  const { view, send, key, run } = setup();
  view.setSettings({ smooth: false, speed: 10 });
  view.open(at(0, 0, 0, 0, -Math.PI / 4));
  send('pointerdown', { button: 2 });
  assert.equal(key('KeyW'), true); run(1); key('KeyW', 'keyup');
  near(view.pose.position, new THREE.Vector3(0, -Math.SQRT1_2 * 10, -Math.SQRT1_2 * 10), 1e-6);
  assert.equal(key('KeyE'), true, 'E belongs to the camera while flying'); run(1); key('KeyE', 'keyup');
  near(view.pose.position, new THREE.Vector3(0, 10 - Math.SQRT1_2 * 10, -Math.SQRT1_2 * 10), 1e-6);
  view.close();
});
test('a diagonal is not faster and Shift runs', () => {
  const { view, send, key, run } = setup();
  view.setSettings({ smooth: false, speed: 10 });
  view.open(at(0, 0, 0));
  send('pointerdown', { button: 2 });
  key('KeyW'); key('KeyD'); run(1);
  assert.ok(Math.abs(view.pose.position.length() - 10) < 1e-6);
  key('ShiftLeft'); run(1);
  assert.ok(Math.abs(view.pose.position.length() - 40) < 1e-6);
  view.close();
});
test('the distance does not depend on the frame rate and it stops at once', () => {
  const travelled = [144, 60, 20, 8].map((fps) => {
    const { view, send, key, run } = setup();
    view.setSettings({ speed: 10 }); view.open(at(0, 0, 0));
    send('pointerdown', { button: 2 }); key('KeyW'); run(1, fps);
    const moving = -view.pose.position.z;
    key('KeyW', 'keyup'); run(0.25, fps);
    const stopped = -view.pose.position.z;
    assert.ok(stopped - moving < 10 * 0.08, `slides ${stopped - moving}`);
    run(0.25, fps);
    assert.ok(-view.pose.position.z - stopped < 0.01);
    view.close();
    return moving;
  });
  for (const distance of travelled) assert.ok(Math.abs(distance - travelled[0]) < travelled[0] * 0.01, travelled.join());
});
test('the mouse turns at once, the pitch stops at the vertical and there is no roll', () => {
  const { view, camera, send } = setup();
  view.open(at(0, 0, 0));
  send('pointermove', { movementX: 100 });
  assert.equal(view.orientation.yaw, 0, 'only with the button');
  send('pointerdown', { button: 2 });
  send('pointermove', { movementX: 100 });
  assert.ok(Math.abs(view.orientation.yaw + THREE.MathUtils.degToRad(15)) < 1e-9);
  for (let i = 0; i < 40; i++) send('pointermove', { movementY: 100 });
  assert.ok(view.orientation.pitch > -Math.PI / 2 && view.orientation.pitch < -1.56);
  assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y) < 1e-9);
  const before = view.orientation.yaw;
  send('pointermove', { movementX: 700 });
  assert.equal(view.orientation.yaw, before, 'a jump the browser made up is ignored');
  view.close();
});
test('the wheel changes the speed while flying and approaches what is under the cursor otherwise', () => {
  const { view, send, run } = setup({ depth: () => 10 });
  view.open(at(0, 0, 0));
  const { speed } = view.settings;
  send('wheel', { deltaY: -100 });
  view.update(1 / 60);
  const first = -view.pose.position.z;
  assert.ok(first > 0 && first < 1.6 * 0.4, `first frame ${first}`);
  run(0.5);
  assert.ok(Math.abs(-view.pose.position.z - 1.6) < 0.01);
  assert.equal(view.settings.speed, speed);
  send('pointerdown', { button: 2 }); send('wheel', { deltaY: -100 });
  assert.ok(view.settings.speed > speed);
  view.close();
});
test('the wheel goes through a wall that is right in front', () => {
  const wall = -2;
  const { view, send, run } = setup({ depth: (ray) => (ray.origin.z > wall ? ray.origin.z - wall : null) });
  view.open(at(0, 0, 0));
  for (let i = 0; i < 20; i++) { send('wheel', { deltaY: -100 }); run(0.2); }
  assert.ok(view.pose.position.z < wall);
  view.close();
});
test('Alt and the left button turn around the pivot, the middle button carries the picture', () => {
  const { view, send } = setup({ depth: () => 10 });
  view.open(at(0, 4, 10, 0, -0.3));
  send('pointerdown', { altKey: true });
  const { pivot } = view;
  for (let i = 0; i < 30; i++) send('pointermove', { movementX: 9, movementY: 4 });
  near(view.pivot, pivot, 1e-6);
  assert.ok(Math.abs(view.pose.position.distanceTo(pivot) - 10) < 1e-6);
  send('pointerup');
  view.setPose(at(0, 0, 0));
  send('pointerdown', { button: 1 }); send('pointermove', { movementX: 60 }); send('pointerup', { button: 1 });
  near(view.pose.position, new THREE.Vector3(-60 * 2 * 10 * Math.tan(Math.PI / 6) / 600, 0, 0), 1e-6);
  view.close();
});
test('focus frames the box without turning', () => {
  const { view, camera, run } = setup();
  view.open(at(30, 20, 30, 0.7, -0.4));
  const box = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  view.focus(box); run(0.5);
  assert.ok(Math.abs(view.orientation.yaw - 0.7) < 1e-9 && Math.abs(view.orientation.pitch + 0.4) < 1e-9);
  near(view.pivot, new THREE.Vector3(0, 1, 0));
  for (const x of [-1, 1]) for (const y of [0, 2]) for (const z of [-1, 1]) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    assert.ok(Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1);
  }
  view.focus(box, { free: { x: 0.4, y: 0.8 } }); run(0.5); near(view.pivot, new THREE.Vector3(0, 1, 0));
  for (const x of [-1, 1]) for (const y of [0, 2]) for (const z of [-1, 1]) assert.ok(Math.abs(new THREE.Vector3(x, y, z).project(camera).x) <= 0.4, 'clear of the panels');
  view.close();
});
test('the view from above is one more angle, and free brings back the one before', () => {
  const { view, camera, run, send } = setup();
  view.open(at(5, 6, 5, 0.6, -0.5));
  const before = view.pose;
  view.lookFrom('top'); run(0.5);
  assert.equal(view.view, 'top');
  near(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0, -1, 0), 0.01);
  view.lookFrom('free'); run(0.5);
  near(view.pose.position, before.position);
  assert.ok(Math.abs(view.orientation.yaw - 0.6) < 1e-6);
  view.lookFrom('front'); run(0.5);
  near(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0, 0, -1), 1e-6);
  send('pointerdown', { button: 2 }); send('pointermove', { movementX: 5 });
  assert.equal(view.view, 'free');
  view.close();
});
test('closing gives the camera back exactly and leaves nobody listening', () => {
  const { view, camera, window, document, send, key, run } = setup();
  const state = () => JSON.stringify([camera.position.toArray(), camera.quaternion.toArray(), camera.fov, camera.near, camera.far, camera.zoom]);
  const before = state();
  view.open(); view.open();
  send('pointerdown', { button: 2 }); send('pointermove', { movementX: 50 }); key('KeyW'); run(0.3);
  assert.notEqual(state(), before);
  view.close(); view.close();
  assert.equal(state(), before);
  assert.equal(window.listening + document.listening, 0);
  assert.equal(view.update(0.1), false);
});
test('losing the window, Escape and a cancelled pointer let go of everything', () => {
  for (const release of [({ send, window }) => send('blur', {}, window), ({ key }) => key('Escape'), ({ send }) => send('pointercancel')]) {
    const env = setup(), { view, send, key, run } = env;
    view.open(at(0, 0, 0)); view.setSettings({ smooth: false });
    send('pointerdown', { button: 2 }); key('KeyW');
    release(env);
    assert.equal(view.dragging, false);
    run(0.5);
    near(view.pose.position, new THREE.Vector3(), 0);
    view.close();
  }
});
test('a lock that arrives after letting go is released', () => {
  const env = setup({ lock: () => Promise.resolve() }), { view, send, document, canvas } = env;
  view.open(at(0, 0, 0));
  send('pointerdown', { button: 2 }); send('pointermove', { movementX: 10 }); send('pointerup', { button: 2 });
  document.pointerLockElement = canvas; document.dispatchEvent(new Event('pointerlockchange'));
  assert.equal(document.exits, 1); assert.equal(document.pointerLockElement, null);
  view.close();
});
test('the browser ending the lock ends the flight', () => {
  const { view, send, document, canvas } = setup({ lock: () => Promise.resolve() });
  view.open(at(0, 0, 0));
  send('pointerdown', { button: 2 }); send('pointermove', { movementX: 10 });
  document.pointerLockElement = canvas; document.dispatchEvent(new Event('pointerlockchange'));
  assert.equal(view.flying, true);
  document.pointerLockElement = null; document.dispatchEvent(new Event('pointerlockchange'));
  assert.equal(view.flying, false);
  view.close();
});
test('what happens in a panel is not for the camera, and the game never hears what is', () => {
  const { view, send, window } = setup(), panel = new Target();
  view.open(at(0, 0, 0));
  let heard = 0;
  for (const type of ['mousedown', 'mouseup', 'contextmenu', 'wheel', 'pointerdown']) window.addEventListener(type, () => heard++, { capture: true });
  for (const [type, props] of [['pointerdown', { button: 2 }], ['wheel', { deltaY: 100 }], ['contextmenu', { button: 2 }]]) assert.equal(send(type, props, panel).defaultPrevented, false);
  assert.equal(heard, 3); assert.equal(view.dragging, false);
  send('pointerdown', { button: 2 }); send('mousedown', { button: 2 }); send('pointerup', { button: 2 }); send('mouseup', { button: 2 }); send('contextmenu', { button: 2 });
  assert.equal(heard, 3);
  send('pointerdown'); send('mousedown');
  assert.equal(heard, 5, 'the left button stays with the tools');
  view.close();
});

test('free flight works without a pointer lock and leaves left clicks available', () => {
  const { view, key, send, run } = setup(); view.open(at(0, 0, 0)); view.setSettings({ smooth: false });
  key('Space'); assert.equal(view.flying, true); assert.equal(send('pointerdown', { button: 0 }).defaultPrevented, false);
  send('pointermove', { movementX: 20 }); assert.notEqual(view.orientation.yaw, 0);
  key('KeyW'); run(.5); assert.ok(view.pose.position.length() > 2); key('KeyW', 'keyup');
  send('pointerdown', { button: 2 }); send('pointerup', { button: 2 }); assert.equal(view.flying, true);
  key('Space'); assert.equal(view.flying, false); view.close();
});
test('arrows move outside flight and look inside it at either frame rate', () => {
  const results = [20, 144].map(fps => {
    const { view, key, run } = setup(); view.open(at(0, 0, 0)); key('ArrowUp'); run(1, fps); key('ArrowUp', 'keyup'); run(.3, fps);
    const distance = -view.pose.position.z; key('Space'); key('ArrowRight'); run(1, fps); key('ArrowRight', 'keyup'); run(.3, fps);
    const yaw = view.orientation.yaw; view.close(); return [distance, yaw];
  });
  assert.ok(results[0][0] > 5); assert.ok(results[0][1] < -1); assert.ok(Math.abs(results[0][0] - results[1][0]) < .01); assert.ok(Math.abs(results[0][1] - results[1][1]) < .01);
});
test('touchpad detection, pinch, and mouse detection after silence', () => {
  const { view, send } = setup(); view.open(at(0, 0, 0));
  for (let i = 0; i < 4; i++) send('wheel', { deltaY: 7, deltaX: 2 });
  const angle = view.orientation.yaw; assert.notEqual(angle, 0);
  const before = view.pose.position.clone(); send('wheel', { deltaY: -10, deltaX: 0, ctrlKey: true }); assert.ok(view.pose.position.distanceTo(before) > 0);
  view.setSettings({ device: 'mouse' }); send('wheel', { deltaY: 120, deltaX: 0, ctrlKey: true }); assert.equal(view.orientation.yaw, angle); view.close();
});
test('blur clears keyboard movement even when no gesture is active', () => {
  const { view, key, send, run, window } = setup(); view.open(at(0, 0, 0)); view.setSettings({ smooth: false });
  key('ArrowUp'); send('blur', {}, window); run(.5); near(view.pose.position, new THREE.Vector3(), 0); view.close();
});

test('short right click opens context only without movement or flight keys', () => {
  let opened = 0; const { view, send, key } = setup({ onContext: () => opened++ }); view.open(at(0, 0, 0));
  send('pointerdown', { button: 2 }); send('pointerup', { button: 2 }); assert.equal(opened, 1);
  send('pointerdown', { button: 2 }); send('pointermove', { movementX: 5 }); send('pointerup', { button: 2 }); assert.equal(opened, 1);
  send('pointerdown', { button: 2 }); key('KeyW'); send('pointerup', { button: 2 }); assert.equal(opened, 1); view.close();
});

test('auto switches back to mouse after a quiet wheel notch', () => {
  const { view, send, run } = setup(); view.open(at(0, 0, 0));
  for (let i = 0; i < 4; i++) send('wheel', { deltaX: 2, deltaY: 5 });
  const yaw = view.orientation.yaw; view.lastWheel = performance.now() - 501;
  send('wheel', { deltaX: 0, deltaY: 120, wheelDeltaY: -120 }); run(.3);
  assert.equal(view.orientation.yaw, yaw); assert.ok(view.pose.position.length() > 0); view.close();
});
test('free flight exits when pointer lock is lost', () => {
  const { view, key, document, canvas } = setup({ lock: () => Promise.resolve() }); view.open(at(0, 0, 0));
  key('Space'); document.pointerLockElement = canvas; document.dispatchEvent(new Event('pointerlockchange')); assert.equal(view.flying, true);
  document.pointerLockElement = null; document.dispatchEvent(new Event('pointerlockchange')); assert.equal(view.flying, false); view.close();
});


test('direct camera moves and looks without flight and supports taps', () => {
  const taps = [], { view, key, run, send } = setup({ direct: true, onTap: (x, y) => taps.push([x, y]) });
  view.setSettings({ smooth: false }); view.open(at(0, 0, 0));
  assert.equal(key('KeyW'), true); run(.5); key('KeyW', 'keyup'); assert.ok(view.pose.position.z < 0);
  const before = view.orientation.yaw; key('ArrowRight'); run(.1); key('ArrowRight', 'keyup'); assert.notEqual(view.orientation.yaw, before);
  send('pointerdown'); send('pointerup'); assert.deepEqual(taps, [[400, 300]]);
  const yaw = view.orientation.yaw; send('pointerdown'); send('pointermove', { movementX: 20 }); send('pointerup'); assert.notEqual(view.orientation.yaw, yaw);
  view.close();
});
test('direct anchored orbit and zoom keep the pivot and minimum distance', () => {
  const { view, send } = setup({ direct: true, anchored: () => true }); view.open(at(0, 0, 10));
  const pivot = view.pivot; send('pointerdown'); send('pointermove', { movementX: 30 }); send('pointerup'); near(view.pivot, pivot);
  for (let i = 0; i < 100; i++) send('wheel', { deltaY: -300 });
  near(view.pivot, pivot); assert.ok(view.pose.pivotDistance >= 1.2); view.close();
});
test('ordinary left drag stays unowned', () => {
  const { view, send } = setup(); view.open(at(0, 0, 0)); send('pointerdown'); send('pointermove', { movementX: 20 }); assert.equal(view.orientation.yaw, 0); view.close();
});
