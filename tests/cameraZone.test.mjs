import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('camera zones enter, exit, nest, yield to sequences, and ignore missing cameras', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { CameraZoneStack } = await server.ssrLoadModule('/src/client/camera/cameraZones.ts');
    const { describeActiveCamera } = await server.ssrLoadModule('/src/client/camera/cameraState.ts');
    const cameras = [{ userData: { uuid: 'cam-a' } }, { userData: { uuid: 'cam-b' } }];
    const stack = new CameraZoneStack();
    stack.enter('outer', { cameraId: 'cam-a', restore: 'on-exit', name: 'Exterior' });
    assert.equal(stack.resolve(cameras).camera, cameras[0]);
    stack.enter('inner', { cameraId: 'cam-b', restore: 'on-exit', name: 'Interior' });
    assert.equal(stack.resolve(cameras).camera, cameras[1]);
    assert.equal(stack.resolve(cameras, true).blockedBySequence, true);
    assert.equal(stack.resolve(cameras, true).camera, null);
    stack.exit('inner');
    assert.equal(stack.resolve(cameras).camera, cameras[0]);
    stack.exit('outer');
    assert.equal(stack.resolve(cameras).zone, null);
    stack.enter('missing', { cameraId: 'gone', restore: 'on-exit', name: 'Rota' });
    const missing = stack.resolve(cameras);
    assert.equal(missing.camera, null);
    assert.match(missing.reason, /zona «Rota» ignorada.*no existe/);
    assert.match(describeActiveCamera({ profiles: [], resolution: { source: 'map-camera', profileId: 'cam-a', cameraName: 'Interior' } }), /zona: Interior/);
  } finally {
    await server.close();
  }
});

test('server validates bounded cameraZone ids and restore enum', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { validateCameraZones } = await server.ssrLoadModule('/server/shared/raceValidation.ts');
    assert.deepEqual(validateCameraZones([{ logicProperties: { cameraZone: { cameraId: 'camera-uuid_1', restore: 'on-exit' } } }]), []);
    assert.ok(validateCameraZones([{ logicProperties: { cameraZone: { cameraId: 'x'.repeat(65), restore: 'on-exit' } } }]).some((error) => error.includes('cameraId')));
    assert.ok(validateCameraZones([{ logicProperties: { cameraZone: { cameraId: 'cam', restore: 'immediate' } } }]).some((error) => error.includes('restore')));
    assert.ok(validateCameraZones([{ logicProperties: { cameraZone: null } }]).length === 0);
  } finally {
    await server.close();
  }
});
