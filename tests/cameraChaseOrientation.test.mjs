import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('chase profiles keep the camera behind physical forward through turns, braking, and reverse', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { CAMERA_PRESETS } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const profiles = ['fixed-chase', 'chase'].map(id => CAMERA_PRESETS.find(preset => preset.id === id));
    assert.ok(profiles.every(Boolean));

    for (const preset of profiles) {
      assert.equal(preset.profile.orientationReference, 'target-heading', `${preset.id} must follow the vehicle's nose, not signed velocity`);
      const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
      const controller = new CameraController(camera, target());
      controller.applyProfile({ ...preset.profile, id: preset.id, smoothing: 0, transition: 'cut', transitionSeconds: 0, recenterDelaySeconds: 0 }, { immediate: true });
      const position = new THREE.Vector3();
      const headings = [0, Math.PI / 2, Math.atan2(1, 1), -Math.PI * 0.72]; // -Z, -X, curved +X/-Z, then another curve

      for (const heading of headings) {
        const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading);
        for (let frame = 0; frame < 180; frame++) {
          position.addScaledVector(forward, 1 / 60);
          controller.update(position, heading, 1 / 60, null, null);
          if (preset.id === 'fixed-chase') {
            const desiredYaw = heading + Math.PI;
            const lag = Math.abs(Math.atan2(Math.sin(desiredYaw - controller.theta), Math.cos(desiredYaw - controller.theta)));
            assert.ok(lag <= THREE.MathUtils.degToRad(14.01), `fixed lag ${THREE.MathUtils.radToDeg(lag).toFixed(2)}° exceeds 14°`);
          } else {
            const desiredYaw = heading + Math.PI;
            const lag = Math.abs(Math.atan2(Math.sin(desiredYaw - controller.theta), Math.cos(desiredYaw - controller.theta)));
            assert.ok(lag <= THREE.MathUtils.degToRad(24.01), `auto lag ${THREE.MathUtils.radToDeg(lag).toFixed(2)}° exceeds 24°`);
          }
        }
        const offset = camera.position.clone().sub(position);
        const dot = offset.x * forward.x + offset.z * forward.z;
        assert.ok(dot < 0, `${preset.id}: camera is in front at heading ${heading}: dot=${dot.toFixed(3)}`);

        // A bike can roll backwards while its physical nose keeps the same heading.
        // Decelerating to rest also leaves orientation stable because no velocity heading is sampled.
        for (let frame = 0; frame < 90; frame++) {
          position.addScaledVector(forward, frame < 30 ? -1 / 60 : 0);
          controller.update(position, heading, 1 / 60, null, null);
          const offset = camera.position.clone().sub(position);
          assert.ok(offset.x * forward.x + offset.z * forward.z < 0, `${preset.id}: braking/reverse moved camera to the nose`);
        }
      }
    }

    // Walking uses the same model-forward convention: heading 0 faces -Z,
    // so a target-heading third-person camera remains behind the character.
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    const onFoot = new CameraController(camera, target());
    onFoot.applyProfile({ id: 'on-foot', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0, orientationMode: 'locked', orientationReference: 'target-heading', maxAngularLagDeg: 14, transition: 'cut', transitionSeconds: 0 }, { immediate: true });
    const origin = new THREE.Vector3();
    onFoot.update(origin, 0, 1 / 60, null, null);
    assert.ok(camera.position.z > origin.z, 'on-foot target-heading remains behind a character facing -Z');
  } finally { await server.close(); }
});
