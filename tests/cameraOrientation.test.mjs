import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target(); globalThis.window ??= target();

test('camera orientation policies, legacy profiles and validation', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { normalizeCameraProfiles } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const profile = (over = {}) => ({ id: 'p', name: 'p', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0, transition: 'cut', ...over });
    const make = (over = {}) => { const c = new CameraController(new THREE.PerspectiveCamera(), target()); c.applyProfile(profile(over), { immediate: true }); return c; };
    const tick = (c, heading = 1, n = 120) => { for (let i = 0; i < n; i++) c.update(new THREE.Vector3(), heading, 1 / 60); };
    const auto = make({ orientationMode: 'auto', recenterDelaySeconds: 0.2, recenterSpeed: 3, recenterDeadZoneDeg: 0 });
    tick(auto, 1, 120); assert.ok(Math.abs(Math.atan2(Math.sin(1 + Math.PI - auto.theta), Math.cos(1 + Math.PI - auto.theta))) < 0.08, `auto returns behind target after delay (${auto.theta})`);
    const free = make(); tick(free, 1, 120); assert.equal(free.theta, 0, 'free keeps the old heading behavior');
    const cross = make({ orientationMode: 'auto', recenterDelaySeconds: 0, recenterSpeed: 3, recenterDeadZoneDeg: 0 }); cross.theta = Math.PI * 2 - 0.1; tick(cross, -Math.PI + 0.1, 1); assert.ok(cross.theta > Math.PI * 2 - 0.1, 'wrap crossing follows the short path toward the rear yaw');
    const interrupted = make({ orientationMode: 'auto', recenterDelaySeconds: 1, recenterSpeed: 3 }); tick(interrupted, 1, 30); interrupted.handleTouchLook(1, 0); const before = interrupted.theta; tick(interrupted, 1, 30); assert.ok(Math.abs(interrupted.theta - before) < 1e-8, 'manual input restarts delay');
    const temporal = make({ orientationMode: 'auto', recenterDelaySeconds: 0 }); temporal.orientationSuppressed = true; tick(temporal, 1); assert.equal(temporal.theta, 0, 'no correction while a temporary camera owns view');
    const locked = make({ orientationMode: 'locked' }); tick(locked, 1, 60); assert.ok(Math.abs(Math.atan2(Math.sin(1 + Math.PI - locked.theta), Math.cos(1 + Math.PI - locked.theta))) < THREE.MathUtils.degToRad(24.01), 'locked follows target heading from behind within its angular lag');
    const roleCamera = make({ orientationMode: 'auto', recenterDelaySeconds: 20 });
    roleCamera.theta = -0.21;
    tick(roleCamera, 0, 1);
    roleCamera.setYawConstraint(0);
    roleCamera.applyProfile(profile({ orientationMode: 'locked' }), { immediate: true });
    tick(roleCamera, 0, 30);
    assert.ok(Math.abs(Math.atan2(Math.sin(Math.PI - roleCamera.theta), Math.cos(Math.PI - roleCamera.theta))) < THREE.MathUtils.degToRad(24.01), `editing the active role profile to locked recenters behind (${roleCamera.theta})`);
    const passengerCamera = make();
    passengerCamera.theta = 0;
    passengerCamera.setYawConstraint(0, THREE.MathUtils.degToRad(20));
    assert.ok(Math.abs(Math.atan2(Math.sin(Math.PI - passengerCamera.theta), Math.cos(Math.PI - passengerCamera.theta))) <= THREE.MathUtils.degToRad(20.01), 'passenger yaw constraint is centered on rear-facing camera yaw');
    const old = normalizeCameraProfiles([profile()])[0]; assert.equal(old.orientationMode, 'free'); assert.equal(old.orientationReference, 'target-heading'); assert.equal(old.recenterDelaySeconds, 1.5);
    for (const bad of [{ recenterSpeed: NaN }, { orientationMode: 'wat' }, { orientationReference: 'model-front' }]) assert.equal(normalizeCameraProfiles([profile(bad)]).length, 0, JSON.stringify(bad));
    assert.equal(normalizeCameraProfiles([profile({ recenterSpeed: 12.1 })])[0].recenterSpeed, 12);
    assert.equal(normalizeCameraProfiles([profile({ recenterDelaySeconds: -1 })])[0].recenterDelaySeconds, 0);
    assert.equal(normalizeCameraProfiles([profile({ recenterDeadZoneDeg: 31 })])[0].recenterDeadZoneDeg, 30);
  } finally { await server.close(); }
});
