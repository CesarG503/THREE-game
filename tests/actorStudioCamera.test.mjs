import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const server = await createServer({ configFile: false, cacheDir: join(tmpdir(), 'actor-studio-vite-cache'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const THREE = await server.ssrLoadModule('three');
const { StudioCamera } = await server.ssrLoadModule('/src/client/ui/actors/studio/StudioCamera.ts');
const listeners = new Map();
const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }), setPointerCapture() {}, releasePointerCapture() {} };
globalThis.window = {
  innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: true }),
  addEventListener(type, fn, options) {
    const group = listeners.get(type) || new Set(); group.add(fn); listeners.set(type, group);
    options.signal.addEventListener('abort', () => group.delete(fn), { once: true });
  }
};
globalThis.document = { activeElement: null, pointerLockElement: null, hidden: false, addEventListener(type, fn, options) { window.addEventListener(type, fn, options); } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
function event(type, extra = {}) {
  const e = { type, target: canvas, pointerId: 1, clientX: 500, clientY: 400, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra };
  for (const fn of listeners.get(type) || []) fn(e);
  return e;
}
function setup() {
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.2, 500);
  camera.position.set(2, 4, 8); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  const subject = { position: new THREE.Vector3(), yaw: 0, height: 1.8, model: new THREE.Object3D() };
  const studio = new StudioCamera({ sceneManager: { camera, renderer: { domElement: canvas } } }, { subject: () => subject, blocked: () => false });
  studio.open();
  return { camera, studio, subject };
}
function travel(fps) {
  const { camera, studio } = setup(); const initial = camera.position.clone();
  event('pointerdown', { button: 2 });
  event('keydown', { code: 'KeyW' });
  for (let n = 0; n < fps; n++) studio.update(1 / fps);
  event('keyup', { code: 'KeyW' });
  for (let n = 0; n < fps; n++) studio.update(1 / fps);
  const result = camera.position.clone().sub(initial); studio.close(); return result;
}
test('movement follows the view, is frame independent, and stops', () => {
  const values = [30, 60, 144].map(travel);
  for (const value of values) { assert.ok(value.y < 0); assert.ok(value.distanceTo(values[0]) < 0.01); }
  const { camera, studio } = setup(); event('pointerdown', { button: 2 }); event('keydown', { code: 'KeyW' }); studio.update(0.1); event('keyup', { code: 'KeyW' });
  for (let i = 0; i < 100; i++) studio.update(0.1);
  const stopped = camera.position.clone(); studio.update(0.1); assert.ok(camera.position.distanceTo(stopped) < 1e-8); studio.close();
});
test('look is immediate and blur and input focus release movement', () => {
  const { camera, studio } = setup(); event('pointerdown', { button: 2 }); const before = camera.quaternion.clone();
  event('pointermove', { clientX: 530, clientY: 410 }); studio.update(0); const looked = camera.quaternion.clone(); assert.ok(before.angleTo(looked) > 0.01);
  event('pointerup', { button: 2 }); studio.update(0.1); assert.ok(looked.angleTo(camera.quaternion) < 1e-7);
  event('keydown', { code: 'KeyW' }); event('blur', { target: window }); const p = camera.position.clone(); studio.update(0.1); assert.ok(p.equals(camera.position));
  document.activeElement = { tagName: 'INPUT' }; event('keydown', { code: 'KeyW' }); studio.update(0.1); assert.ok(p.equals(camera.position)); document.activeElement = null; studio.close();
});
test('pan preserves the grabbed screen point and alt orbit preserves distance', () => {
  const { camera, studio, subject } = setup();
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(0, 0), camera); const point = ray.ray.at(10, new THREE.Vector3());
  const before = point.clone().project(camera); event('pointerdown', { button: 1, clientX: 600, clientY: 400 }); event('pointermove', { clientX: 650, clientY: 420 }); studio.update(0);
  const after = point.clone().project(camera); assert.ok(Math.abs(after.x - before.x - 100 / 1200) < 1e-6); assert.ok(Math.abs(after.y - before.y + 40 / 800) < 1e-6); event('pointerup', { button: 1 });
  const target = subject.position.clone().add(new THREE.Vector3(0, subject.height * 0.55, 0)); const distance = camera.position.distanceTo(target);
  event('pointerdown', { button: 0, altKey: true }); event('pointermove', { clientX: 530 }); studio.update(0); assert.ok(Math.abs(camera.position.distanceTo(target) - distance) < 1e-8); event('pointerup', { button: 0 }); studio.close();
});
test('fifty open and close cycles restore camera and remove listeners', () => {
  const { camera, studio } = setup(); studio.close(); camera.setViewOffset(1200, 800, 10, 20, 1000, 700);
  const original = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), up: camera.up.clone(), fov: camera.fov, near: camera.near, far: camera.far, zoom: camera.zoom, view: { ...camera.view } };
  for (let i = 0; i < 50; i++) { studio.open(); studio.update(0.1); studio.close(); }
  assert.ok(camera.position.equals(original.position)); assert.ok(camera.quaternion.equals(original.quaternion)); assert.ok(camera.up.equals(original.up));
  assert.deepEqual([camera.fov, camera.near, camera.far, camera.zoom, camera.view], [original.fov, original.near, original.far, original.zoom, original.view]);
  assert.equal([...listeners.values()].reduce((sum, group) => sum + group.size, 0), 0);
});
test('alt orbit starts without a jump when the character is off centre', () => {
  const { camera, studio, subject } = setup(); subject.position.set(5, 0, -3);
  const before = camera.quaternion.clone(), at = camera.position.clone();
  event('pointerdown', { button: 0, altKey: true }); event('pointermove', { clientX: 501 }); studio.update(0);
  assert.ok(camera.quaternion.angleTo(before) < 0.01); assert.ok(camera.position.distanceTo(at) < 0.1); studio.close();
});
test('a borrowed scene camera never leaks into the studio pose, and taking the controls interrupts a transition', () => {
  const { camera, studio, subject } = setup(); const pose = studio.pose();
  camera.position.set(99, 99, 99); studio.update(0.016); assert.ok(camera.position.distanceTo(pose.position) < 1e-9);
  window.matchMedia = () => ({ matches: false }); subject.position.set(30, 0, 0); studio.focus(); studio.update(0.1); const middle = camera.position.clone();
  event('pointerdown', { button: 2 }); studio.update(0.1); assert.ok(camera.position.distanceTo(middle) < 1e-9); event('pointerup', { button: 2 });
  window.matchMedia = () => ({ matches: true }); studio.close();
});
test('orbit and follow keep the character at the same distance, and flying from there does not jump', () => {
  const { camera, studio, subject } = setup(); assert.equal(studio.setMode('follow'), true); studio.update(0.016);
  const chest = () => subject.position.clone().add(new THREE.Vector3(0, subject.height * 0.55, 0)), distance = camera.position.distanceTo(chest());
  for (let i = 0; i < 200; i++) { subject.position.x += 0.03; subject.yaw += 0.1; studio.update(1 / 60); }
  assert.ok(Math.abs(camera.position.distanceTo(chest()) - distance) < 0.4); const at = camera.position.clone();
  event('pointerdown', { button: 2 }); event('keydown', { code: 'KeyD' }); studio.update(1 / 60); assert.equal(studio.mode, 'free'); assert.ok(camera.position.distanceTo(at) < 0.2); studio.close();
});
test.after(async () => { await server.close(); });

test('suspension restores the studio pose and POV visibility is scoped to rendering', () => {
  const { camera, studio, subject } = setup();
  studio.suspend(); const studioPosition = studio.pose().position; camera.position.set(40, 50, 60);
  assert.equal(studio.update(0.1), false); studio.resume(); studio.update(0.016); assert.ok(camera.position.distanceTo(studioPosition) < 1e-9);
  assert.equal(studio.setMode('pov'), true); studio.update(0.1); studio.beforeRender(); assert.equal(subject.model.visible, false);
  studio.afterRender(); assert.equal(subject.model.visible, true); studio.beforeRender(); studio.close(); assert.equal(subject.model.visible, true);
});


test('flight requires right button and release forgets movement', () => {
  const { camera, studio } = setup(); const start = camera.position.clone();
  assert.equal(event('keydown', { code: 'KeyW' }).prevented, undefined); studio.update(0.1); assert.ok(camera.position.equals(start));
  event('pointerdown', { button: 2 }); event('keydown', { code: 'KeyW', repeat: true }); studio.update(0.1); assert.ok(camera.position.y < start.y);
  event('pointerup', { button: 2 }); const stopped = camera.position.clone(); studio.update(0.1); assert.ok(camera.position.equals(stopped));
  event('pointerdown', { button: 2 }); studio.update(0.1); assert.ok(camera.position.equals(stopped)); studio.close();
});
test('diagonal movement is normalized and smooth false stops immediately', () => {
  function move(diagonal) { const { camera, studio } = setup(); studio.configure({ smooth: false }); const start = camera.position.clone(); event('pointerdown', { button: 2 }); event('keydown', { code: 'KeyW' }); if (diagonal) event('keydown', { code: 'KeyD' }); studio.update(0.1); const distance = camera.position.distanceTo(start); event('keyup', { code: 'KeyW' }); event('keyup', { code: 'KeyD' }); const stopped = camera.position.clone(); studio.update(0.1); assert.ok(camera.position.equals(stopped)); studio.close(); return distance; }
  assert.ok(Math.abs(move(false) - move(true)) < 1e-8);
});
test('axis views restore free pose and rotation clears axis', () => {
  const { studio } = setup(); const pose = studio.pose(); studio.setAxis('top'); studio.update(1); studio.setAxis('front'); studio.update(1); assert.equal(studio.perspective(), true); studio.update(1); assert.ok(studio.pose().position.distanceTo(pose.position) < 1e-8); assert.ok(studio.pose().quaternion.angleTo(pose.quaternion) < 1e-7);
  studio.setAxis('top'); event('pointerdown', { button: 2 }); event('pointermove', { clientX: 520 }); assert.equal(studio.axis, null); studio.close();
});
test('frameBox fits all corners inside the free area', () => {
  const { camera, studio } = setup(); studio.setInsets({ left: 100, right: 200, top: 20, bottom: 30 }); studio.setFree({ left: 300, right: 120, top: 100, bottom: 80 });
  const box = new THREE.Box3(new THREE.Vector3(-5, -2, -3), new THREE.Vector3(8, 6, 4)); studio.frameBox(box); studio.update(1);
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) { const p = new THREE.Vector3(x, y, z).project(camera); assert.ok(p.x >= -0.5 - 1e-7 && p.x <= 0.8 + 1e-7 && p.y >= -0.8 - 1e-7 && p.y <= 0.75 + 1e-7, p.toArray()); } studio.close();
});
test('offscreen subject is not used as orbit pivot', () => {
  const { camera, studio, subject } = setup(); subject.position.set(1000, 0, 0); const before = camera.position.clone(); event('pointerdown', { button: 0, altKey: true }); event('pointermove', { clientX: 510 }); studio.update(0); assert.ok(camera.position.distanceTo(before) < 1); studio.close();
});
