import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => { const on = {}; return { on, addEventListener(type, fn) { on[type] = fn; }, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null }; };
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('the wheel zooms in proportion to the gesture, smoothly, and a new profile forgets the pending zoom', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { findCameraPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const profile = { ...findCameraPreset('classic-third').profile, id: 'classic' };
    const make = () => { const dom = target(), controller = new CameraController(new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500), dom); controller.applyProfile(profile, { immediate: true }); const at = new THREE.Vector3(), scene = new THREE.Scene();
      return { controller, scene, step: () => controller.update(at, 0, 1 / 60, null, scene), wheel: (deltaY) => dom.on.wheel({ deltaX: 0, deltaY, deltaMode: 0, shiftKey: true, preventDefault() {} }) }; };
    const pad = make(); pad.step(); const start = pad.controller.thirdPersonDistance;
    for (let i = 0; i < 20; i++) { pad.wheel(4); pad.step(); } for (let i = 0; i < 60; i++) pad.step();
    assert.ok(pad.controller.thirdPersonDistance / start < 1.25, `80 px on a touchpad went from ${start} to ${pad.controller.thirdPersonDistance}`);
    const wheel = make(); for (let i = 0; i < 30; i++) wheel.step(); let before = wheel.controller.thirdPersonDistance;
    for (let i = 0; i < 90; i++) { if (i % 8 === 0 && i < 40) wheel.wheel(-100); wheel.step(); const now = wheel.controller.thirdPersonDistance; assert.ok(Math.abs(now - before) < 0.3, `frame ${i}: ${(before - now).toFixed(2)} m`); before = now; }
    assert.ok(before < start * 0.6 && before >= wheel.controller.minDistance, `five notches in end at ${before}`);
    wheel.wheel(100); wheel.controller.applyProfile(profile, { immediate: true }); for (let i = 0; i < 30; i++) wheel.step();
    assert.ok(Math.abs(wheel.controller.thirdPersonDistance - start) < 0.01);
    // With a wall right behind, moving back does not save up a distance that would show all at once later.
    const wall = make(); wall.scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 10, 0.2), new THREE.MeshBasicMaterial())); wall.scene.children[0].position.set(0, 2, -1.5); wall.scene.updateMatrixWorld(true);
    for (let i = 0; i < 60; i++) wall.step(); const chosen = wall.controller.thirdPersonDistance; for (let i = 0; i < 10; i++) { wall.wheel(100); wall.step(); } for (let i = 0; i < 60; i++) wall.step();
    assert.ok(Math.abs(wall.controller.thirdPersonDistance - chosen) < 0.01, `went to ${wall.controller.thirdPersonDistance}`);
    wall.wheel(-100); for (let i = 0; i < 60; i++) wall.step(); assert.ok(wall.controller.thirdPersonDistance > chosen * 0.8, 'one notch never collapses the whole distance');
  } finally { await server.close(); }
});

test('a character fades with the camera on their neck, keeps their shadow and gets their materials back', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { fadeCharacter } = await server.ssrLoadModule('/src/client/camera/characterFade.ts');
    const skin = new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.5 }), solid = new THREE.MeshStandardMaterial(), group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(), skin), new THREE.Mesh(new THREE.BoxGeometry(), skin), new THREE.Mesh(new THREE.BoxGeometry(), [solid]));
    const read = () => [skin, solid].map((m) => [m.transparent, m.opacity, m.alphaTest, m.colorWrite, m.depthWrite]), before = read();
    fadeCharacter(group, 1)(); assert.deepEqual(read(), before);
    const half = fadeCharacter(group, 0.4); assert.ok(skin.opacity === 0.4 && skin.alphaTest === 0.2 && solid.transparent, 'shared materials fade once'); half(); assert.deepEqual(read(), before);
    // The nearest surface is drawn alone: a depth twin per mesh goes first, and is gone when the frame ends.
    const twinned = fadeCharacter(group, 0.4), twin = group.children[0].children[0]; assert.ok(twin && !twin.material.colorWrite && twin.material.depthWrite && !twin.castShadow && twin.renderOrder < group.children[0].renderOrder); twinned();
    assert.ok(group.children.every((mesh) => mesh.children.length === 0 && mesh.renderOrder === 0)); assert.deepEqual(read(), before);
    const { fadeStep } = await server.ssrLoadModule('/src/client/camera/characterFade.ts'); let o = 1;
    for (let i = 0; i < 20; i++) o = fadeStep(o, 1, 1.15, 1.35, 1 / 60); assert.equal(o, 0);
    for (let i = 0; i < 20; i++) o = fadeStep(o, 1.25, 1.15, 1.35, 1 / 60); assert.equal(o, 0, 'between both limits it stays as it was');
    for (let i = 0; i < 20; i++) o = fadeStep(o, 1.4, 1.15, 1.35, 1 / 60); assert.equal(o, 1);
    const gone = fadeCharacter(group, 0); assert.ok(group.visible && !skin.colorWrite && !solid.depthWrite); gone(); assert.deepEqual(read(), before);
  } finally { await server.close(); }
});
