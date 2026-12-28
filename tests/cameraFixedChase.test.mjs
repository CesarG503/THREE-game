import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('fixed racing chase preset uses locked target heading and drive preview', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { CAMERA_PRESETS, createProfileFromPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const fixed = CAMERA_PRESETS.find((preset) => preset.id === 'fixed-chase');
    assert.equal(fixed.name, 'Persecución fija');
    assert.equal(fixed.experience, 'Carreras');
    assert.equal(fixed.demo, 'drive');
    const profile = createProfileFromPreset('fixed-chase', []);
    assert.equal(profile.orientationMode, 'locked');
    assert.equal(profile.orientationReference, 'target-heading');
    // The preset now uses the tighter 14 degree lag from the current racing camera tuning.
    assert.equal(profile.maxAngularLagDeg, 14);
    assert.ok(profile.speedFov > 0);
  } finally {
    await server.close();
  }
});

test('max angular lag is normalized and validated on the server', async () => {
  process.env.DATABASE_URL ??= 'postgresql://camera-test:camera-test@localhost:5432/camera_test';
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeCameraProfiles } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const { validateCameraProfiles } = await server.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    const profile = { id: 'race', name: 'Race', style: 'third-person', distance: 7, height: 2.8, shoulder: 0, fov: 68, smoothing: 0.24, orientationMode: 'locked', maxAngularLagDeg: 24 };
    assert.equal(normalizeCameraProfiles([profile])[0].maxAngularLagDeg, 24);
    assert.doesNotThrow(() => validateCameraProfiles([profile]));
    assert.throws(() => validateCameraProfiles([{ ...profile, maxAngularLagDeg: 46 }]), /maxAngularLagDeg/);
  } finally {
    await server.close();
  }
});
