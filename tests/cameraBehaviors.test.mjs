import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Minimal DOM so the real CameraController can run in Node.
const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('camera behaviours: yaw lock, top-down, first person restore, speed FOV, pair framing', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { createProfileFromPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const { ScopeSettings } = await server.ssrLoadModule('/src/client/camera/scope/ScopeSettings.ts');
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
    const c = new CameraController(camera, target());
    const at = new THREE.Vector3(0, 0, 0);
    const run = (frames, pos = at, dt = 1 / 60) => { for (let i = 0; i < frames; i++) c.update(typeof pos === 'function' ? pos(i) : pos, 0, dt, null, null); };
    const preset = (id) => createProfileFromPreset(id, [], {}, `t-${id}`);

    // Isometric: the mouse cannot change the fixed yaw or pitch.
    c.applyProfile(preset('isometric'), { immediate: true });
    c.theta = 2; c.phi = -0.5; run(30);
    assert.ok(Math.abs(c.theta - Math.PI / 4) < 1e-6, 'yaw locked at 45°');
    assert.ok(Math.abs(c.phi - preset('isometric').pitchMin) < 1e-6, 'pitch stays locked to the preset angle');
    assert.equal(c.mode, 'third-person-free', 'fixed-angle views skip wall collision');
    const iso = camera.position.clone();
    assert.ok(iso.y > 5, 'elevated view');

    // Strategy (top-down): near vertical, no collision mode, restored afterwards.
    c.applyProfile(preset('strategy'), { immediate: true }); run(60);
    assert.equal(c.mode, 'third-person-free');
    assert.ok(camera.position.y > 15, 'high above the target');
    c.applyProfile(null, { immediate: true });
    assert.equal(c.mode, 'third-person-collision', 'original mode restored after chained fixed-angle profiles');
    assert.equal(c.profileYawLock, null);

    // First person profile forces first person and gives it back.
    c.applyProfile(preset('first-person'), { immediate: true });
    assert.equal(c.isFirstPerson, true);
    c.applyProfile(preset('classic-third'), { immediate: true });
    assert.equal(c.isFirstPerson, false);

    // Chase: the scope's base FOV opens with speed and stays within limits.
    c.applyProfile(preset('chase'), { immediate: true });
    // High jumps at racing speed: the real subject stays visible on ascent and descent.
    c.smoothing = 1;
    for (const fps of [30, 60, 144]) {
      const jumpCamera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
      const jumpController = new CameraController(jumpCamera, target());
      jumpController.applyProfile(preset('chase'), { immediate: true });
      jumpController.smoothing = 1;
      for (let i = 0; i <= fps * 2; i++) {
        const t = i / fps;
        const subject = new THREE.Vector3(0, 32 * t - 16 * t * t, t * 50); // 180 km/h, 16 m apex
        jumpController.update(subject, 0, 1 / fps, null, null);
        jumpCamera.updateMatrixWorld(true);
        const projected = subject.clone().add(new THREE.Vector3(0, 1, 0)).project(jumpCamera);
        assert.ok(Math.abs(projected.y) < 0.95 && projected.z < 1, `subject visible at ${fps} fps, t=${t}, y=${projected.y}`);
      }
    }
    c.applyProfile(preset('chase'), { immediate: true });
    const chaseBaseFov = preset('chase').fov;
    run(120, (i) => new THREE.Vector3(0, 0, i * 0.5)); // 30 m/s
    const fovAt108 = ScopeSettings.defaultFov;
    assert.ok(fovAt108 > chaseBaseFov + 3 && fovAt108 < chaseBaseFov + 5, `fov ${fovAt108}`);
    run(120, (i) => new THREE.Vector3(0, 0, 60 + i * (50 / 60))); // 180 km/h
    assert.ok(ScopeSettings.defaultFov > fovAt108 + 1.5 && ScopeSettings.defaultFov <= chaseBaseFov + 8 + 1e-6, 'FOV continues to respond above 150 km/h');
    run(240, new THREE.Vector3(0, 0, 60 + 119 * (50 / 60)));
    assert.ok(Math.abs(ScopeSettings.defaultFov - preset('chase').fov) < 1e-5, 'returns to the updated preset base FOV when stopped');

    // Chases direct attention into the road from smoothed planar velocity, but do not aim above the player during jumps.
    c.applyProfile({ ...preset('chase'), anticipationSeconds: 0.25 }, { immediate: true });
    c.lastCharacterPos = null;
    run(1, new THREE.Vector3(0, 0, 0));
    run(30, (i) => new THREE.Vector3(0, 0, i * 0.4));
    const movingTarget = new THREE.Vector3(0, 0, 11.6);
    assert.ok(c.anticipationOffset.z > 0.5 && c.anticipationOffset.z < 2, 'look-ahead remains bounded at speed');
    run(90, movingTarget);
    assert.ok(Math.abs(c.currentLookAt.z - movingTarget.z) < 0.15, 'anticipation settles when the target stops');
    const jumpTargetY = (anticipationSeconds) => {
      const jumpCamera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
      const jumpController = new CameraController(jumpCamera, target());
      jumpController.applyProfile({ ...preset('classic-third'), anticipationSeconds }, { immediate: true });
      jumpController.update(new THREE.Vector3(0, 0, 0), 0, 1 / 60, null, null);
      jumpController.update(new THREE.Vector3(0, 5, 0), 0, 1 / 60, null, null);
      const y = jumpController.currentLookAt.y;
      jumpController.dispose();
      return y;
    };
    assert.ok(Math.abs(jumpTargetY(0.5) - jumpTargetY(0)) < 1e-6, 'vertical movement changes subject height without predicting upward');

    const seededCamera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
    const seeded = new CameraController(seededCamera, target());
    seeded.applyProfile({ ...preset('chase'), anticipationSeconds: 0.18 }, { immediate: true });
    seeded.seedFollowTarget(new THREE.Vector3(5, 1, 2));
    seeded.updateThirdPerson(new THREE.Vector3(5, 1, 2), Number.NaN, null);
    assert.ok(seededCamera.position.toArray().every(Number.isFinite), 'a seeded runtime preview starts with finite rig state even if its first delta is invalid');
    seeded.dispose();

    // Fight: pair framing pulls back with separation and follows the midpoint.
    c.applyProfile(preset('fight-side'), { immediate: true });
    let rival = new THREE.Vector3(0, 0, 2);
    c.pairTargetProvider = () => rival;
    run(240); const near = camera.position.distanceTo(new THREE.Vector3(0, 1, 1));
    rival = new THREE.Vector3(0, 0, 14);
    run(240); const far = camera.position.distanceTo(new THREE.Vector3(0, 1, 7));
    assert.ok(far > near + 4, `pulls back (${near.toFixed(1)} → ${far.toFixed(1)})`);
    assert.ok(Math.abs(camera.position.z - 7) < 1.5, 'centred on the midpoint');
    rival = new THREE.Vector3(0, 0, 500); run(240);
    assert.ok(camera.position.distanceTo(at) < near + 2, 'ignores a subject that is too far');
    c.dispose();
  } finally {
    await server.close();
  }
});
