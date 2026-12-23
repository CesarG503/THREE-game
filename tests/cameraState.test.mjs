import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('camera state: save fingerprint, usage per role, active camera sentence', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { cameraConfigSnapshot, cameraProfileUsage, describeActiveCamera } = await server.ssrLoadModule('/src/client/camera/cameraState.ts');
    const p = { id: 'a', name: 'Lejana', style: 'third-person', distance: 9, height: 3, shoulder: 0, fov: 70, smoothing: 0.2 };
    const roles = [{ id: 'r1', name: 'Conductor', cameraProfileId: 'a', skin: 'x' }, { id: 'r2', name: 'Peatón', allowedCameraProfileIds: ['a'], vehicleCameraProfileId: 'a' }];
    const s0 = cameraConfigSnapshot({ cameraProfiles: [p] }, roles);
    assert.equal(cameraConfigSnapshot({ cameraProfiles: [{ ...p }] }, roles.map((r) => ({ ...r, skin: 'other' }))), s0, 'non-camera changes do not count');
    assert.notEqual(cameraConfigSnapshot({ cameraProfiles: [{ ...p, distance: 12 }] }, roles), s0, 'a profile edit is an unsaved change');
    assert.notEqual(cameraConfigSnapshot({ cameraProfiles: [p] }, [{ ...roles[0], cameraProfileId: null }, roles[1]]), s0, 'an assignment change is an unsaved change');
    assert.deepEqual(cameraProfileUsage('a', roles), [{ role: 'Conductor', how: 'inicial' }, { role: 'Peatón', how: 'con Tab' }, { role: 'Peatón', how: 'en vehículo' }]);
    assert.match(describeActiveCamera({ profiles: [p], resolution: { source: 'role', profileId: 'a' }, roleName: 'Conductor' }), /«Lejana» · cámara inicial de tu rol/);
    assert.match(describeActiveCamera({ profiles: [p], resolution: { source: 'role', profileId: 'a' }, viewingLogicCamera: true, gameplayLogicCamera: false }), /presentación/);
    assert.match(describeActiveCamera({ profiles: [p], resolution: null, testingName: 'Lejana' }), /Probando «Lejana»/);
    assert.match(describeActiveCamera({ profiles: [p], resolution: { source: 'engine', profileId: null }, roleName: null }), /no tienes rol/);
  } finally { await server.close(); }
});
