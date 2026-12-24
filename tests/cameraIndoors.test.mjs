import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('the camera stays in the room with the character and never jumps while walking', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { findCameraPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const make = (presetId, size) => {
      const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500), controller = new CameraController(camera, target()), scene = new THREE.Scene();
      if (presetId) controller.applyProfile({ ...findCameraPreset(presetId).profile, id: presetId }, { immediate: true });
      if (size) for (const [x, y, z, sx, sy, sz] of [[0, 1.3, -size.z / 2, size.x, 2.6, 0.1], [0, 1.3, size.z / 2, size.x, 2.6, 0.1], [-size.x / 2, 1.3, 0, 0.1, 2.6, size.z], [size.x / 2, 1.3, 0, 0.1, 2.6, size.z], [0, 2.65, 0, size.x, 0.1, size.z]]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial()); wall.position.set(x, y, z); scene.add(wall);
      }
      scene.updateMatrixWorld(true);
      return { camera, controller, scene };
    };
    // Every corner of a 4x4 m room and a 1.3 m corridor, looking all around, with the engine camera and on-foot presets.
    for (const preset of [null, 'classic-third', 'over-shoulder', 'open-world-explore']) for (const size of [{ x: 4, z: 4 }, { x: 1.3, z: 8 }]) {
      for (const [fx, fz] of [[0, 0], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9]]) {
        const { camera, controller, scene } = make(preset, size);
        const at = new THREE.Vector3(fx * (size.x / 2 - 0.45), 0, fz * (size.z / 2 - 0.45));
        for (let i = 0; i < 72; i++) {
          controller.theta = i * Math.PI / 36; controller.phi = Math.max(controller.minPhi, Math.min(controller.maxPhi, 0.3)); controller.manualInputAge = 0;
          controller.update(at, 0, 1 / 60, null, scene);
          const p = camera.position;
          assert.ok(Math.abs(p.x) < size.x / 2 - 0.05 && Math.abs(p.z) < size.z / 2 - 0.05 && p.y < 2.6 && p.y > 0, `${preset} ${size.x}x${size.z} at ${at.toArray()} yaw ${i * 5}: camera ${p.toArray().map(n => n.toFixed(2))}`);
        }
      }
    }
    // An open door leaf beside the character: the camera never watches it from the other side.
    {
      const { camera, controller, scene } = make(null, null); const at = new THREE.Vector3();
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 1.1), new THREE.MeshBasicMaterial()); scene.add(leaf);
      for (const side of [-1, 1]) for (const gap of [0.5, 0.6, 0.7]) for (const behind of [0.8, 1.4, 2]) {
        leaf.position.set(side * gap, 1.05, behind); scene.updateMatrixWorld(true);
        for (let i = 0; i < 40; i++) { controller.theta = Math.PI; controller.manualInputAge = 0; controller.update(at, 0, 1 / 60, null, scene); }
        const chest = new THREE.Vector3(0, 1.2, 0), way = camera.position.clone().sub(chest), reach = way.length();
        assert.equal(new THREE.Raycaster(chest, way.normalize(), 0, reach).intersectObject(leaf).length, 0, `leaf at ${leaf.position.toArray()} hides the character from ${camera.position.toArray()}`);
      }
    }
    // A lamp's marker is an authoring aid, not an obstacle.
    {
      const { camera, controller, scene } = make(null, null); const at = new THREE.Vector3();
      const settle = () => { for (let i = 0; i < 40; i++) { controller.theta = Math.PI; controller.manualInputAge = 0; controller.update(at, 0, 1 / 60, null, scene); } return camera.position.clone(); };
      const free = settle(), lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial());
      lamp.userData.mapObjectType = 'logic_light'; lamp.position.copy(free).lerp(at.clone().setY(1.2), 0.5); scene.add(lamp); scene.updateMatrixWorld(true);
      assert.ok(settle().distanceTo(free) < 0.01);
    }
    // Alternating keys on foot: the view turns by degrees, never in one frame.
    for (const preset of ['classic-third', 'open-world-explore']) {
      const { controller } = make(preset); const at = new THREE.Vector3(); let most = 0;
      for (let i = 0; i < 600; i++) {
        const before = controller.theta, heading = [0, Math.PI, Math.PI / 2, -Math.PI / 2][Math.floor(i / 60) % 4];
        at.addScaledVector(new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading)), 0.1);
        controller.update(at, heading, 1 / 60, null, null);
        most = Math.max(most, Math.abs(controller.theta - before));
      }
      assert.ok(most < 0.07, `${preset}: ${THREE.MathUtils.radToDeg(most).toFixed(1)} degrees in one frame`);
      // Walking steadily away still ends with the camera behind.
      for (let i = 0; i < 300; i++) { at.z -= 0.1; controller.update(at, 0, 1 / 60, null, null); }
      const start = Math.abs(Math.atan2(Math.sin(Math.PI - controller.theta), Math.cos(Math.PI - controller.theta)));
      controller.theta = Math.PI + 1; for (let i = 0; i < 300; i++) { at.z -= 0.1; controller.update(at, 0, 1 / 60, null, null); }
      assert.ok(Math.abs(controller.theta - Math.PI) < 0.2, `${preset}: ends behind (${controller.theta}, first ${start})`);
    }
  } finally { await server.close(); }
});
