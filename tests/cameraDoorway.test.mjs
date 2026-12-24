import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('running through a doorway keeps the camera behind the character: no snap onto the neck, no sideways jerk', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { findCameraPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    for (const preset of [null, 'classic-third']) for (const phi of preset ? [0.15] : [0, 0.3, 0.785]) for (const lane of [0, -0.12, 0.12]) for (const heading of [1, -1]) {
      const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500), controller = new CameraController(camera, target()), scene = new THREE.Scene();
      if (preset) controller.applyProfile({ ...findCameraPreset(preset).profile, id: preset }, { immediate: true });
      // A 0.2 m wall with a 1.10 x 2.10 m opening, as in the houses of the library.
      for (const [x, y, sx, sy] of [[-2.55, 1.3, 4, 2.6], [2.55, 1.3, 4, 2.6], [0, 2.35, 1.1, 0.5]]) { const part = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.2), new THREE.MeshBasicMaterial()); part.position.set(x, y, 0); scene.add(part); }
      scene.updateMatrixWorld(true);
      const at = new THREE.Vector3(lane, 0, -4 * heading), relative = new THREE.Vector3(), before = new THREE.Vector3(); let nearest = Infinity;
      for (let i = 0; i < 90; i++) {
        controller.theta = heading > 0 ? 0 : Math.PI; controller.phi = phi; controller.manualInputAge = 0;
        if (i > 20) at.z += heading * 9 / 60;
        controller.update(at, 0, 1 / 60, null, scene);
        relative.copy(camera.position).sub(at);
        if (i > 1) assert.ok(relative.distanceTo(before) < 0.2, `${preset} phi ${phi} lane ${lane} heading ${heading} z ${at.z.toFixed(2)}: jumped ${relative.distanceTo(before).toFixed(2)} m`);
        nearest = Math.min(nearest, Math.abs(relative.z)); before.copy(relative);
      }
      assert.ok(nearest > 0.95, `the camera ended ${nearest.toFixed(2)} m from the character`);
    }
  } finally { await server.close(); }
});
