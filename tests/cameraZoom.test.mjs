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
      return { controller, step: () => controller.update(at, 0, 1 / 60, null, scene), wheel: (deltaY) => dom.on.wheel({ deltaX: 0, deltaY, deltaMode: 0, shiftKey: true, preventDefault() {} }) }; };
    const pad = make(); pad.step(); const start = pad.controller.thirdPersonDistance;
    for (let i = 0; i < 20; i++) { pad.wheel(4); pad.step(); } for (let i = 0; i < 60; i++) pad.step();
    assert.ok(pad.controller.thirdPersonDistance / start < 1.25, `80 px on a touchpad went from ${start} to ${pad.controller.thirdPersonDistance}`);
    const wheel = make(); for (let i = 0; i < 30; i++) wheel.step(); let before = wheel.controller.thirdPersonDistance;
    for (let i = 0; i < 90; i++) { if (i % 8 === 0 && i < 40) wheel.wheel(-100); wheel.step(); const now = wheel.controller.thirdPersonDistance; assert.ok(Math.abs(now - before) < 0.3, `frame ${i}: ${(before - now).toFixed(2)} m`); before = now; }
    assert.ok(before < start * 0.5 && before >= wheel.controller.minDistance, `five notches in end at ${before}`);
    wheel.wheel(100); wheel.controller.applyProfile(profile, { immediate: true }); for (let i = 0; i < 30; i++) wheel.step();
    assert.ok(Math.abs(wheel.controller.thirdPersonDistance - start) < 0.01);
  } finally { await server.close(); }
});
