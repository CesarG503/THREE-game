import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cacheDir = mkdtempSync(join(tmpdir(), 'actor-director-'));

const server = await createServer({ cacheDir, configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const THREE = await server.ssrLoadModule('three');
const { ActorDirectorView } = await server.ssrLoadModule('/src/client/ui/actors/ActorDirectorView.ts');
const listeners = new Map();
const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }) };
globalThis.window = { matchMedia: () => ({ matches: true }), addEventListener(type, fn) { const a = listeners.get(type) || []; a.push(fn); listeners.set(type, a); }, removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter(x => x !== fn)); } };
globalThis.document = { activeElement: null, body: {} };
let panel = '';
globalThis.getComputedStyle = () => ({ getPropertyValue: () => panel });
function event(type, extra = {}) { const e = { type, target: canvas, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra }; for (const fn of listeners.get(type) || []) { fn(e); if (e.stopped) break; } return e; }
function setup(aspect = 16 / 9) { const camera = new THREE.PerspectiveCamera(60, aspect, 0.5, 800); camera.position.set(4, 8, 12); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); const scene = new THREE.Scene(); const view = new ActorDirectorView({ sceneManager: { camera, scene, renderer: { domElement: canvas } } }); return { camera, scene, view }; }
function box(scene, x, y, z, w, h, d) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); o.position.set(x, y, z); o.userData.isEditableMapObject = true; o.userData.mapObjectType = 'wall'; scene.add(o); return o; }

test('frames points and restores camera', () => { for (const aspect of [16 / 9, 9 / 16]) for (const tilt of ['top', 'tilted']) { const { camera, view } = setup(aspect); const original = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov, near: camera.near, far: camera.far, zoom: camera.zoom, up: camera.up.clone() }; const points = [new THREE.Vector3(-8, 0, -5), new THREE.Vector3(9, 0, 6)]; view.open(points, 0); view.setTilt(tilt); view.frame(points); view.update(1); for (const p of points) { const v = p.clone().project(camera); assert.ok(Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1, `${aspect} ${tilt}: ${v.toArray()}`); } view.close(); assert.ok(camera.position.equals(original.position)); assert.ok(camera.quaternion.equals(original.quaternion)); assert.deepEqual([camera.fov, camera.near, camera.far, camera.zoom], [original.fov, original.near, original.far, original.zoom]); assert.ok(camera.up.equals(original.up)); view.close(); } });
test('floors, lights, fog and interrupted render restore', () => { const { scene, view } = setup(); box(scene, 0, -0.1, 0, 8, 0.2, 8); const upper = box(scene, 0, 3, 0, 8, 0.2, 8); const roof = box(scene, 0, 6, 0, 8, 0.2, 8); const wall = box(scene, 0, 1.5, 0, 0.2, 3, 8); const light = box(scene, 0, 5, 0, 1, 1, 1); light.add(new THREE.PointLight()); scene.fog = new THREE.Fog(0xff0000, 5, 100); view.open([], 0); assert.ok(view.levels.length >= 2); assert.equal(view.isCutAway(roof), true); view.beforeRender(); assert.equal(upper.visible, false); assert.equal(roof.visible, false); assert.equal(wall.visible, true); assert.equal(light.visible, true); assert.ok(scene.fog.near > 100); view.afterRender(); assert.equal(roof.visible, true); assert.equal(scene.fog.near, 5); view.beforeRender(); view.close(); assert.equal(upper.visible, true); assert.equal(roof.visible, true); assert.equal(scene.fog.far, 100); });
test('zoom anchors cursor and captures only navigation', () => { const { camera, view } = setup(); view.open([], 0); view.update(5); const ground = () => { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(0.5, 0.2), camera); return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); }; const before = ground(); const wheel = event('wheel', { clientX: 1200, clientY: 360, deltaY: 100 }); assert.ok(wheel.stopped && wheel.prevented); const from = camera.position.y; view.update(1 / 60); const first = camera.position.y - from; for (let i = 0; i < 90; i++) view.update(1 / 60); const total = camera.position.y - from; assert.ok(total > 0.5 && first > 0 && first < total / 3, `eases: ${first} of ${total}`); assert.ok(before.distanceTo(ground()) < 1e-6); assert.ok(event('pointerdown', { button: 2, pointerType: 'mouse', clientX: 10, clientY: 10 }).stopped); event('pointerup', { button: 2, pointerType: 'mouse' }); assert.equal(event('pointerdown', { button: 0, pointerType: 'mouse' }).stopped, undefined); view.dispose(); assert.equal((listeners.get('wheel') || []).length, 0); });
test.after(async () => { await server.close(); rmSync(cacheDir, { recursive: true, force: true }); });

test('the framed route stays in the part of the picture the panel leaves free', () => {
  const { camera, view } = setup(); panel = '640px';
  try { const points = [new THREE.Vector3(-9, 0, 0), new THREE.Vector3(9, 0, 3)]; view.open(points, 0); view.update(1);
    for (const point of points) { const x = (point.clone().project(camera).x + 1) / 2 * 1600; assert.ok(x > 0 && x < 1600 - 640, `x=${x}`); }
  } finally { panel = ''; view.dispose(); }
});
