import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const makeTarget = () => {
  const listeners = {};
  return {
    listeners,
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener() {},
    dispatchEvent() { return true; },
    requestPointerLock() {},
    getElementById() { return null; },
    exitPointerLock() {},
    pointerLockElement: null,
  };
};

globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};
globalThis.document ??= makeTarget();
globalThis.window ??= makeTarget();
globalThis.window.performance ??= globalThis.performance;
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('standard camera preset matches original main camera behavior, Tab FP/TP toggle, and new map default', async () => {
  process.env.DATABASE_URL ??= 'postgresql://camera_test:camera_test@127.0.0.1:5432/camera_test?schema=public';
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { CAMERA_PRESETS, STANDARD_CAMERA_PROFILE_ID, createProfileFromPreset, createStandardCameraProfile, matchCameraPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const { resolveRoleCamera } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const { createEmptyMapData } = await server.ssrLoadModule('/src/client/platform/mapDefaults.ts');
    const { cameraPresetThumbnail } = await server.ssrLoadModule('/src/client/ui/camera/CameraGallery.ts');
    const { validateMapMotion } = await server.ssrLoadModule('/server/services/ViperMotionValidation.ts');

    const preset = CAMERA_PRESETS.find((item) => item.id === STANDARD_CAMERA_PROFILE_ID);
    assert.ok(preset, 'standard preset exists in gallery');
    assert.equal(preset.name, 'Cámara estándar');
    assert.equal(preset.profile.behavior, 'standard');
    assert.match(cameraPresetThumbnail(preset), /<svg/);

    const standardProfile = createStandardCameraProfile();
    assert.equal(matchCameraPreset(standardProfile)?.id, 'standard');
    assert.notEqual(matchCameraPreset(createProfileFromPreset('classic-third', [], {}, 'c'))?.id, 'standard');

    // New maps include Cámara estándar and validate cleanly on the server.
    const emptyMap = createEmptyMapData();
    assert.equal(emptyMap.gameConfig.cameraProfiles[0].id, 'standard');
    assert.equal(emptyMap.gameConfig.cameraProfiles[0].behavior, 'standard');
    assert.doesNotThrow(() => validateMapMotion(emptyMap));
    const resolved = resolveRoleCamera({ profiles: emptyMap.gameConfig.cameraProfiles, roleProfile: { cameraProfileId: 'standard' } });
    assert.equal(resolved.profile?.id, 'standard');

    // Runtime behavior matches original main third-person & first-person camera.
    const dom = makeTarget();
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
    const controller = new CameraController(camera, dom);
    controller.applyProfile(standardProfile, { immediate: true });
    assert.equal(controller.thirdPersonDistance, 1.5);
    assert.equal(controller.thirdPersonHeight, 2);
    assert.equal(controller.horizontalOffset, 0.4);
    assert.equal(camera.fov, 75);
    assert.equal(controller.smoothing, 0);

    // Free orientation: moving away does not force yaw recentering, and follow has zero lag.
    const pos = new THREE.Vector3(0, 0, 0);
    controller.theta = 0;
    controller.phi = Math.PI / 4;
    for (let i = 0; i < 60; i++) {
      pos.z += 0.1;
      controller.update(pos, Math.PI / 2, 1 / 60, null, null);
    }
    assert.equal(controller.theta, 0);
    assert.ok(Math.abs(controller.currentLookAt.z - pos.z) < 1e-6, 'rigid immediate lookAt follow');
    assert.equal(controller.fadeSubject(1 / 60), 1, 'standard camera does not fade character');

    // Direct Shift+Wheel zoom changes distance immediately.
    const beforeZoom = controller.thirdPersonDistance;
    dom.listeners.wheel.forEach((fn) => fn({ deltaY: 100, deltaX: 0, deltaMode: 0, shiftKey: true, preventDefault() {} }));
    assert.equal(controller.thirdPersonDistance, beforeZoom + 100 * 0.0125);

    // Tab toggles TP -> FP -> TP preserving viewing orientation.
    controller.toggleCameraMode();
    assert.equal(controller.isFirstPerson, true);
    assert.equal(controller.mode, 'first-person');
    controller.fpYaw = 0.5;
    controller.fpPitch = -0.2;
    controller.update(pos, 0, 1 / 60, null, null);
    assert.ok(Math.abs(camera.position.y - (pos.y + 1.5)) < 1e-5);
    controller.toggleCameraMode();
    assert.equal(controller.isFirstPerson, false);
    assert.equal(controller.mode, 'third-person-collision');
    assert.ok(Math.abs(controller.theta - 0.5) < 1e-6);
    assert.ok(Math.abs(controller.phi - 0.2) < 1e-6);

    // Standard single-ray collision pulls in without climbing (`currentCollisionRise === 0`).
    const scene = new THREE.Scene();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 2.8, 0.5), new THREE.MeshBasicMaterial());
    wall.position.set(0, 1.4, -0.6);
    scene.add(wall);
    scene.updateMatrixWorld(true);
    controller.collidableCache = [wall];
    controller.lastCacheTime = performance.now();
    controller.theta = 0;
    controller.phi = 0.1;
    for (let i = 0; i < 30; i++) {
      controller.updateThirdPersonStandard(new THREE.Vector3(), 1 / 60, scene);
    }
    assert.equal(controller.currentCollisionRise, 0);
    assert.ok(controller.currentCollisionDistance < 1.0, `pulled in to ${controller.currentCollisionDistance}`);
    controller.dispose();

    // The follow arm can descend below map zero, but never through a physical
    // floor. An overhead platform and a trigger must not lift it out of a pit.
    const { default: R } = await import('@dimforge/rapier3d-compat');
    await R.init();
    const world = new R.World({x:0,y:-9.81,z:0});
    try {
      const slab = y => R.ColliderDesc.cuboid(30,.5,30).setTranslation(0,y-.5,0);
      const ground=world.createCollider(slab(-8));
      world.createCollider(slab(-7).setSensor(true));
      world.createCollider(slab(0));
      world.step();
      for(const profile of [standardProfile,createProfileFromPreset('classic-third', [], {}, 'c')]){
        const view = new THREE.PerspectiveCamera(70,16/9,.1,500);
        const follow = new CameraController(view,makeTarget());
        follow.character = {world};
        follow.applyProfile(profile,{immediate:true});
        follow.thirdPersonDistance=6;
        follow.phi=-Math.PI / 3;
        const followAt = height => {
          for(let i=0;i<90;i++)follow.update(new THREE.Vector3(0,height,0),0,1/60,null,null);
          return view.position.y;
        };
        assert.ok(Math.abs(followAt(-8)+7.5)<.01,'tracks the floor inside a crater');
        assert.ok(Math.abs(followAt(0)-.5)<.01,'tracks the original surface');
        ground.setTranslation({x:0,y:4.5,z:0});
        world.step();
        assert.ok(Math.abs(followAt(5)-5.5)<.01,'tracks a raised platform');
        ground.setTranslation({x:0,y:-8.5,z:0});
        world.step();
        follow.dispose?.();
      }
    } finally {
      world.free();
    }

    // PlayerConfigManager assigns Cámara estándar by default to built-in and newly added roles on new maps.
    globalThis.localStorage ??= { getItem() { return null; }, setItem() {}, removeItem() {} };
    const { PlayerConfigManager } = await server.ssrLoadModule('/src/client/managers/PlayerConfigManager.ts');
    const mockController = { applied: null, setCameraMode() {}, applyProfile(p) { this.applied = p; }, orientationSuppressed: false, cycleCameraCallback: null };
    const mockGame = { gameMode: 'editor', gameConfig: emptyMap.gameConfig, cameraController: mockController, logicCameraSystem: { getLogicCameras: () => [] } };
    const pcm = new PlayerConfigManager(mockGame);
    assert.equal(pcm.getProfile('admin_tester').cameraProfileId, 'standard');
    assert.equal(pcm.getProfile('default').cameraProfileId, 'standard');
    assert.equal(pcm.addProfile('Corredor').cameraProfileId, 'standard');
    pcm.refreshRoleCamera();
    assert.equal(mockController.applied?.id, 'standard');
    assert.equal(pcm.lastCameraResolution?.source, 'role');

    // Legacy maps without cameraProfiles degrade cleanly to engine camera without errors.
    mockGame.gameConfig = { sequences: [] };
    pcm.refreshRoleCamera();
    assert.equal(mockController.applied, null);
    assert.equal(pcm.lastCameraResolution?.source, 'engine');
    assert.equal(pcm.addProfile('Legado').cameraProfileId, undefined);
  } finally {
    await server.close();
  }
});
