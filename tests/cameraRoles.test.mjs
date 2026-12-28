import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('camera role helpers report simulation state and essentials', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { cameraRoleStatus, getCameraRoleLevelKeys } = await server.ssrLoadModule('/src/client/ui/camera/CameraRoles.ts');
    assert.match(cameraRoleStatus({ name: 'Seguimiento' }, null), /Activa: Seguimiento · motivo: cámara inicial del rol/);
    assert.match(cameraRoleStatus(null, 'El rol no tiene un perfil de cámara asignado.'), /sin cámara asignada/);
    assert.match(cameraRoleStatus({ name: 'Fija', style: 'fixed' }, null, false), /cámara del mapa no encontrada/);
    const profile = { distance: 5, height: 2, shoulder: 0, fov: 75, smoothing: .2, pitchMin: 0 };
    assert.deepEqual(getCameraRoleLevelKeys(profile, null), ['distance', 'height', 'shoulder', 'fov', 'smoothing']);
  } finally { await server.close(); }
});

test('choosing an initial camera keeps it inside the role allowed list', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { roleInitialCameraPatch, resolveRoleCamera, deleteCameraProfile } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    assert.deepEqual(roleInitialCameraPatch({}, 'a'), { cameraProfileId: 'a' });
    assert.deepEqual(roleInitialCameraPatch({ allowedCameraProfileIds: ['b'] }, 'a'), { cameraProfileId: 'a', allowedCameraProfileIds: ['b', 'a'] });
    assert.deepEqual(roleInitialCameraPatch({ allowedCameraProfileIds: ['a'] }, 'a'), { cameraProfileId: 'a' });
    assert.deepEqual(roleInitialCameraPatch({ allowedCameraProfileIds: ['b'] }, ''), { cameraProfileId: '' });
    const profiles = [{ id: 'a', name: 'A', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0.1 }];
    const role = { allowedCameraProfileIds: ['b'], ...roleInitialCameraPatch({ allowedCameraProfileIds: ['b'] }, 'a') };
    assert.equal(resolveRoleCamera({ profiles, roleProfile: role }).profile.id, 'a');
    const cleaned = deleteCameraProfile(profiles, 'a', [{ id: 'r', cameraProfileId: 'a', vehicleCameraProfileId: 'a', allowedCameraProfileIds: ['b', 'a'] }]).roleProfiles[0];
    assert.deepEqual([cleaned.cameraProfileId, cleaned.vehicleCameraProfileId, cleaned.allowedCameraProfileIds], ['', '', ['b']]);
  } finally { await server.close(); }
});
