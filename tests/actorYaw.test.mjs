import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const THREE = await server.ssrLoadModule('three');
const { yawOf } = await server.ssrLoadModule('/src/client/actors/ActorBody.ts');

test('a character keeps facing the same way after its turn is restored from a quaternion', () => {
  for (const yaw of [0, 1, 2, 3.1, -2.5, -1]) {
    const object = new THREE.Object3D();
    // What undo does: the Euler angles that come back are a different way to write the same turn.
    object.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    assert.ok(Math.abs(yawOf(object) - yaw) < 1e-6, `${yaw} -> ${yawOf(object)}`);
  }
});
