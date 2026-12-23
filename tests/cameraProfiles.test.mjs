import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('camera profiles normalize and resolve by role', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeCameraProfiles, resolveRoleCamera, cycleAllowedCamera, resolveVehicleCamera, createCameraProfile, duplicateCameraProfile, renameCameraProfile, deleteCameraProfile, findAnchorCamera, blendCameraSettings } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const created = createCameraProfile('Prueba', 'test');
    assert.equal(created.name, 'Prueba');
    const from = { distance: 0, height: 0, shoulder: 0, fov: 0, smoothing: 0 };
    const to = { distance: 10, height: 10, shoulder: 10, fov: 10, smoothing: 1 };
    assert.deepEqual(blendCameraSettings(from, to, 0), from);
    assert.deepEqual(blendCameraSettings(from, to, 1), to);
    assert.deepEqual(blendCameraSettings(from, to, 0.5), { distance: 5, height: 5, shoulder: 5, fov: 5, smoothing: 0.5 });
    assert.equal(blendCameraSettings(from, to, -1).distance, 0);
    assert.equal(blendCameraSettings(from, to, 2).distance, 10);
    const duplicated = duplicateCameraProfile([created], 'test', 'copy');
    assert.equal(duplicated[1].name, 'Prueba (copia)');
    assert.equal(renameCameraProfile(duplicated, 'copy', 'Otra')[1].name, 'Otra');
    const deleted = deleteCameraProfile(duplicated, 'test', [{ cameraProfileId: 'test', name: 'Rol' }]);
    assert.equal(deleted.profiles.some((item) => item.id === 'test'), false);
    assert.equal(deleted.roleProfiles[0].cameraProfileId, '');
    const profile = { id: 'wide', name: 'Wide', style: 'third-person', distance: 100, height: 2, shoulder: -30, fov: 90, smoothing: 0.5, extra: 'kept' };
    const normalized = normalizeCameraProfiles([profile, { ...profile }, { ...profile, id: 'bad', style: 'unknown' }, { ...profile, id: 'nan', fov: NaN }]);
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].distance, 20);
    assert.equal(normalized[0].shoulder, -10);
    assert.equal(normalized[0].extra, 'kept');
    assert.equal(normalized[0].transition, 'smooth');
    assert.equal(normalized[0].transitionSeconds, 0.6);
    assert.equal(normalizeCameraProfiles([{ ...profile, id: 'cut', transition: 'cut', transitionSeconds: 9 }])[0].transitionSeconds, 5);
    assert.equal(normalizeCameraProfiles([{ ...profile, id: 'invalid-transition', transition: 'teleport' }]).length, 0);
    assert.equal(resolveRoleCamera({ profiles: normalized, roleProfile: { cameraProfileId: 'wide' } }).profile.id, 'wide');
    assert.equal(resolveRoleCamera({ profiles: normalized, roleProfile: { cameraProfileId: 'wide', allowedCameraProfileIds: ['wide', 'other'] }, selectedId: 'other' }).profile.id, 'wide');
    assert.equal(resolveRoleCamera({ profiles: normalized, roleProfile: { cameraProfileId: 'wide', allowedCameraProfileIds: [] } }).profile, null);
    assert.match(resolveRoleCamera({ profiles: normalized, roleProfile: {} }).reason, /no tiene/);
    assert.equal(normalizeCameraProfiles(Array.from({ length: 33 }, (_, i) => ({ ...profile, id: `p${i}` }))).length, 32);
    const placedCamera = { userData: { mapObjectType: 'logic_camera', uuid: 'anchor-1' } };
    const second = { ...profile, id: 'near', style: 'first-person' };
    const cameras = [profile, second];
    const role = { allowedCameraProfileIds: ['wide', 'missing', 'near'] };
    assert.equal(cycleAllowedCamera(cameras, role, 'wide'), 'near');
    assert.equal(cycleAllowedCamera(cameras, role, 'near'), 'wide');
    assert.equal(cycleAllowedCamera(cameras, role, 'unknown'), 'wide');
    assert.equal(cycleAllowedCamera(cameras, { allowedCameraProfileIds: ['wide', 'missing'] }, 'wide'), null);
    assert.equal(resolveVehicleCamera(cameras, { vehicleCameraProfileId: 'near' }).id, 'near');
    assert.equal(resolveVehicleCamera([{ ...profile, id: 'fixed', style: 'fixed', anchorCameraId: 'anchor-1' }], { vehicleCameraProfileId: 'fixed' }), null);
    assert.equal(findAnchorCamera([placedCamera], 'anchor-1'), placedCamera);
    assert.equal(findAnchorCamera([placedCamera], 'missing'), null);
    assert.equal(normalizeCameraProfiles([{ ...profile, id: 'fixed', style: 'fixed', anchorCameraId: 'anchor-1' }]).length, 1);
    assert.equal(normalizeCameraProfiles([{ ...profile, id: 'fixed-bad', style: 'fixed', anchorCameraId: 'x'.repeat(65) }]).length, 0);
    assert.equal(normalizeCameraProfiles([{ ...profile, id: 'fixed-missing', style: 'fixed' }]).length, 0);
  } finally {
    await server.close();
  }
});

test('server rejects invalid camera profiles on map save and accepts absent profiles', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { validateMapMotion } = await server.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    const profile = { id: 'wide', name: 'Wide', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 90, smoothing: 0.5 };
    assert.doesNotThrow(() => validateMapMotion({ gameConfig: { cameraProfiles: [profile] } }));
    assert.doesNotThrow(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...profile, transition: 'smooth', transitionSeconds: 0 }] } }));
    assert.doesNotThrow(() => validateMapMotion({ gameConfig: {} }));
    for (const cameraProfiles of [Array(33).fill(profile), [{ ...profile, id: 'x'.repeat(65) }], [profile, profile], [{ ...profile, style: 'unknown' }], [{ ...profile, distance: Infinity }], [{ ...profile, fov: 121 }], [{ ...profile, transition: 'snap' }], [{ ...profile, transitionSeconds: 5.1 }], [{ ...profile, transitionSeconds: Infinity }], [{ ...profile, style: 'fixed' }], [{ ...profile, style: 'fixed', anchorCameraId: 'x'.repeat(65) }]]) {
      assert.throws(() => validateMapMotion({ gameConfig: { cameraProfiles } }));
    }
    assert.doesNotThrow(() => validateMapMotion({ gameConfig: { cameraProfiles: [{ ...profile, style: 'fixed', anchorCameraId: 'anchor-1' }] } }));
  } finally {
    await server.close();
  }
});
