import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('camera presets use the profile contract and pass client and server validation', async () => {
  // Server-side validation imports Prisma; this test exercises only pure validation and never connects.
  process.env.DATABASE_URL ??= 'postgresql://camera_test:camera_test@127.0.0.1:5432/camera_test?schema=public';
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { CAMERA_PRESETS, createProfileFromPreset, matchCameraPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const { normalizeCameraProfiles } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const { validateMapMotion } = await server.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    assert.equal(CAMERA_PRESETS.length, 14, 'the catalog includes standard, the two open-world profiles and map-anchored cinematic preset');
    assert.equal(new Set(CAMERA_PRESETS.map((p) => p.id)).size, CAMERA_PRESETS.length);
    assert.equal(new Set(CAMERA_PRESETS.map((p) => p.profile.style)).size >= 4, true, 'at least four distinct behaviours');
    const profiles = [];
    for (const preset of CAMERA_PRESETS) {
      const profile = createProfileFromPreset(preset.id, profiles, {}, `p-${preset.id}`);
      assert.ok(profile, `${preset.id} normalizes`);
      assert.equal(matchCameraPreset(profile)?.profile.style, preset.profile.style);
      profiles.push(profile);
    }
    assert.equal(normalizeCameraProfiles(profiles).length, profiles.length);
    assert.doesNotThrow(() => validateMapMotion({ gameConfig: { cameraProfiles: profiles } }));
    assert.equal(createProfileFromPreset('classic-third', profiles, {}, 'x').name, 'Tercera persona clásica 2');
    assert.equal(createProfileFromPreset('nope', profiles), null);
    const bad = { id: 'b', name: 'b', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0.1 };
    assert.equal(normalizeCameraProfiles([{ ...bad, yawLock: Infinity }]).length, 0);
    assert.equal(normalizeCameraProfiles([{ ...bad, speedFov: 99 }])[0].speedFov, 30);
    assert.equal(normalizeCameraProfiles([{ ...bad, anticipationSeconds: 5 }])[0].anticipationSeconds, 1);
    assert.equal(normalizeCameraProfiles([{ ...bad, pitchMin: 1, pitchMax: 0 }]).length, 0);
    assert.throws(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...bad, speedFov: 99 }] } }));
    assert.throws(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...bad, anticipationSeconds: 5 }] } }));
    assert.throws(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...bad, yawLock: '45' }] } }));
    assert.throws(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...bad, pitchMin: 1, pitchMax: 0 }] } }));
    const get = (id) => CAMERA_PRESETS.find((preset) => preset.id === id).profile;
    assert.equal(get('standard').behavior, 'standard');
    assert.deepEqual([get('standard').distance, get('standard').height, get('standard').shoulder, get('standard').fov], [1.5, 2, 0.4, 75]);
    assert.deepEqual([get('classic-third').distance, get('classic-third').height, get('classic-third').collisionResponse], [4.5, 1.8, 'pull-in']);
    assert.deepEqual([get('over-shoulder').distance, get('over-shoulder').shoulder], [2.8, 0.65]);
    assert.equal(get('first-person').fov, 90);
    assert.equal(get('chase').speedFov, 8);
    assert.deepEqual([get('chase').distance, get('chase').fov, get('chase').anticipationSeconds], [4.8, 68, 0.18]);
    assert.equal(get('fixed-chase').anticipationSeconds, 0.22);
    assert.equal(get('fixed-chase').maxAngularLagDeg, 14);
    assert.equal(get('fight-side').framing, 'pair');
    assert.equal(get('cinematic').transitionSeconds, 0.9);
  } finally {
    await server.close();
  }
});
