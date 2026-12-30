import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('camera collision profiles control entry, clearance and frame-rate independent recovery', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { normalizeCameraProfiles } = await server.ssrLoadModule('/src/client/camera/cameraProfiles.ts');
    const make = (over = {}) => {
      const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
      const controller = new CameraController(camera, target());
      controller.applyProfile({ id: 'collision', name: 'Collision', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0, ...over }, { immediate: true });
      const scene = new THREE.Scene();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 2.8, 0.5), new THREE.MeshBasicMaterial());
      wall.position.set(0, 1.4, -1.2);
      scene.add(wall);
      scene.updateMatrixWorld(true);
      return { camera, controller, scene, wall, update: (dt = 1 / 60) => { scene.updateMatrixWorld(true); controller.update(new THREE.Vector3(), 0, dt, null, scene); } };
    };

    // The minimum distance never puts the camera behind the wall it is avoiding.
    { const { camera, controller, update } = make({ collisionResponse: 'pull-in', collisionMinDistance: 1.4 }); for (let i = 0; i < 60; i++) update();
      assert.ok(camera.position.z > -0.95 + 0.1, `camera z ${camera.position.z}, distance ${controller.currentCollisionDistance}`); }

    // Rise finds free air above the wall; the final camera sphere is outside it.
    { const { camera, controller, update, scene } = make({ collisionResponse: 'rise', collisionMinDistance: 1.5, collisionMaxRise: 3 }); for (let i = 0; i < 60; i++) update();
      const probeRay = new THREE.Raycaster(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 0, -1), 0.05, 5);
      assert.ok(probeRay.intersectObjects(controller.collidableCache, false).some(hit => hit.object === scene.children[0]), 'the same Three.js raycast used by the camera sees the wall');
      const raycaster = controller.cameraRaycaster;
      const intersectionBuffer = controller.cameraIntersectionBuffer;
      assert.ok(controller.raycastCameraObstacles(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 0, -1), 5).some(hit => hit.object === scene.children[0]), 'the controller raycast helper sees the verified blocker');
      controller.raycastCameraObstacles(new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 0, -1), 5);
      assert.equal(controller.cameraRaycaster, raycaster, 'camera obstruction reuses its Raycaster between queries');
      assert.equal(controller.cameraIntersectionBuffer, intersectionBuffer, 'camera obstruction reuses its intersection buffer between queries');
      const distant = Array.from({ length: 50 }, (_, index) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
        mesh.position.set(40 + index * 2, 1.4, -2); scene.add(mesh); return mesh;
      });
      controller.collidableCache = [scene.children[0], ...distant];
      for (const wallZ of [-1.2, -3, 20, -2]) {
        scene.children[0].position.z = wallZ;
        scene.updateMatrixWorld(true);
        const origin = new THREE.Vector3(0, 1.4, 0), direction = new THREE.Vector3(0, 0, -1);
        const expected = new THREE.Raycaster(origin, direction, 0.05, 5).intersectObjects(controller.collidableCache, false)[0]?.distance ?? Infinity;
        const actual = controller.raycastCameraObstacles(origin, direction, 5)[0]?.distance ?? Infinity;
        assert.ok(Math.abs(actual - expected) < 1e-5 || (actual === Infinity && expected === Infinity), `moving wall at ${wallZ}`);
        assert.ok(controller.cameraRayCandidates.length <= 1, 'distant props never reach triangle raycasts');
      }
      const roadPositions = [], roadIndices = [];
      for (let i = 0; i <= 200; i++) roadPositions.push(-2, 1 + i / 100, i / 5 - 20, 2, 1 + i / 100, i / 5 - 20);
      for (let i = 0; i < 200; i++) { const a = i * 2; roadIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const roadGeometry = new THREE.BufferGeometry();
      roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
      roadGeometry.setIndex(roadIndices);
      const longRoad = new THREE.Mesh(roadGeometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      longRoad.userData.mapObjectType = 'road_track';
      scene.add(longRoad); scene.updateMatrixWorld(true);
      controller.collidableCache = [longRoad];
      for (const [origin, direction] of [
        [new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0)],
        [new THREE.Vector3(0, 5, -15), new THREE.Vector3(0, -1, 0)],
        [new THREE.Vector3(0, 5, 15), new THREE.Vector3(0, -1, 0)],
        [new THREE.Vector3(5, 5, 0), new THREE.Vector3(0, -1, 0)]
      ]) {
        const expected = new THREE.Raycaster(origin, direction, 0.05, 8).intersectObject(longRoad, false)[0]?.distance ?? Infinity;
        const actual = controller.raycastCameraObstacles(origin, direction, 8)[0]?.distance ?? Infinity;
        assert.ok(Math.abs(actual - expected) < 1e-5 || (actual === Infinity && expected === Infinity), `long road ray at ${origin.toArray()}`);
        assert.equal(longRoad.geometry.drawRange.count, Infinity, 'road draw range is restored after camera query');
      }
      longRoad.userData.mapObjectType = 'barrier';
      const barrierOrigin = new THREE.Vector3(0, 5, 10), down = new THREE.Vector3(0, -1, 0);
      const barrierExpected = new THREE.Raycaster(barrierOrigin, down, 0.05, 8).intersectObject(longRoad, false)[0]?.distance ?? Infinity;
      assert.ok(Math.abs(controller.raycastCameraObstacles(barrierOrigin, down, 8)[0].distance - barrierExpected) < 1e-5, 'the same chunk query works for a long barrier mesh');
      longRoad.geometry = longRoad.geometry.toNonIndexed();
      const nonIndexedExpected = new THREE.Raycaster(barrierOrigin, down, 0.05, 8).intersectObject(longRoad, false)[0]?.distance ?? Infinity;
      assert.ok(Math.abs(controller.raycastCameraObstacles(barrierOrigin, down, 8)[0].distance - nonIndexedExpected) < 1e-5, 'non-indexed barrier geometry is also spatially filtered');
      scene.children[0].position.z = -1.2;
      scene.updateMatrixWorld(true);
      assert.ok(controller.currentCollisionRise > 0, `rise ${controller.currentCollisionRise}; mode=${controller.mode}; obstacles=${controller.collidableCache.length}; camera=${camera.position.toArray()}; distance=${controller.currentCollisionDistance}`);
      const box = new THREE.Box3().setFromObject(scene.children[0]); const sphere = new THREE.Sphere(camera.position, 0.18);
      assert.ok(!box.intersectsSphere(sphere), 'camera sphere is clear of the blocking wall'); }

    // none preserves the full arm despite the same wall.
    { const blocked = make({ collisionResponse: 'none' }); blocked.update();
      const direction = blocked.camera.position.clone().sub(blocked.controller.currentLookAt).normalize();
      const ray = new THREE.Raycaster(blocked.controller.currentLookAt.clone(), direction, 0.05, blocked.camera.position.distanceTo(blocked.controller.currentLookAt));
      assert.ok(ray.intersectObjects([blocked.wall], false).length > 0, 'none keeps the ideal camera beyond the verified blocker');
      const clear = make({ collisionResponse: 'none' }); clear.scene.clear(); clear.update();
      assert.ok(Math.abs(blocked.controller.currentCollisionDistance - clear.controller.currentCollisionDistance) < 1e-6); }

    // Recovery uses a distance-per-second cap and converges equally at 30 and 144 Hz.
    const recover = (fps) => { const state = make({ collisionResponse: 'rise', collisionRecoverSpeed: 6 }); state.update(); state.wall.position.z = 20; state.wall.position.y = 20;
      for (let i = 0; i < fps; i++) state.update(1 / fps);
      assert.ok(state.controller.currentCollisionDistance > 2, 'camera begins to recover'); return state.camera.position.clone(); };
    assert.ok(recover(30).distanceTo(recover(144)) < 0.08, 'recovery is independent of frame rate');

    const [normalized] = normalizeCameraProfiles([{ id: 'legacy', name: 'legacy', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0 }]);
    assert.equal(normalized.collisionResponse, 'rise'); assert.equal(normalized.collisionMinDistance, 1.5); assert.equal(normalized.collisionMaxRise, 3); assert.equal(normalized.collisionRecoverSpeed, 6);
    const [clamped] = normalizeCameraProfiles([{ id: 'clamp', name: 'clamp', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0, collisionMinDistance: 99, collisionMaxRise: -4, collisionRecoverSpeed: 40 }]);
    assert.equal(clamped.collisionMinDistance, 6); assert.equal(clamped.collisionMaxRise, 0); assert.equal(clamped.collisionRecoverSpeed, 20);
    assert.equal(normalizeCameraProfiles([{ id: 'bad', name: 'bad', style: 'third-person', distance: 5, height: 2, shoulder: 0, fov: 70, smoothing: 0, collisionResponse: 'teleport' }]).length, 0);
  } finally { await server.close(); }
});

test('camera obstruction separates visible walls, gameplay triggers and explicitly enabled invisible barriers', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const controller = new CameraController(new THREE.PerspectiveCamera(), target());
    const visibleWall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const invisibleTrigger = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    invisibleTrigger.userData = { invisible: true, isTrigger: true };
    const cameraBarrier = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    cameraBarrier.userData = { invisible: true, logicProperties: { cameraOcclusion: true } };
    const ignoredWall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    ignoredWall.userData.logicProperties = { cameraOcclusion: false };
    assert.equal(controller.isCollisionExcluded(visibleWall), false, 'visible walls remain camera blockers by default');
    assert.equal(controller.isCollisionExcluded(invisibleTrigger), true, 'invisible gameplay triggers never alter the camera by default');
    assert.equal(controller.isCollisionExcluded(cameraBarrier), false, 'an explicitly enabled invisible barrier blocks camera movement');
    assert.equal(controller.isCollisionExcluded(ignoredWall), true, 'creators can explicitly exempt a visible object');
    const road = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    road.userData = { mapObjectType: 'road_track', roadSettings: { banking: 0, heightPoints: [{ height: 0 }, { height: 0 }], autoBridges: [] } };
    assert.equal(controller.isCollisionExcluded(road), true, 'a flat road surface below the camera is not an obstacle');
    road.userData.roadSettings.autoBridges = [{ height: 8 }];
    assert.equal(controller.isCollisionExcluded(road), false, 'an overpass can still obstruct the camera');
  } finally { await server.close(); }
});

test('observer resolves visible nested bikes and race triggers while filtering hidden targets', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three');
    const { resolveObserverTargets } = await server.ssrLoadModule('/src/client/observer/ObserverCamera.ts');
    const scene = new THREE.Scene();
    const group = new THREE.Group(); scene.add(group);
    const bike = new THREE.Group(); bike.userData = { uuid: 'bike-1', mapObjectType: 'motorbike' }; group.add(bike);
    const raceStart = new THREE.Group(); raceStart.userData = { uuid: 'race-start', isEditableMapObject: true, logicProperties: { race: { id: 'race-1', role: 'start' } } }; group.add(raceStart);
    const hiddenRace = new THREE.Group(); hiddenRace.visible = false; hiddenRace.userData = { uuid: 'hidden-race', isEditableMapObject: true, logicProperties: { race: { id: 'race-1', role: 'checkpoint' } } }; group.add(hiddenRace);
    const privateRace = new THREE.Group(); privateRace.userData = { uuid: 'private-race', logicProperties: { race: { id: 'race-1', role: 'finish' } } }; group.add(privateRace);
    const camera = new THREE.Group(); camera.userData = { uuid: 'logic-camera', isEditableMapObject: true, mapObjectType: 'logic_camera' }; scene.add(camera);
    const peer = new THREE.Group(); peer.userData.uuid = 'peer-model'; scene.add(peer);
    // As the network builds them: three bodies, one shown.
    const shown = new THREE.Group(), other = new THREE.Group(); other.visible = false; scene.add(shown, other);
    const remote = { playerId: 'peer-2', polygonModelSkin: { model: shown }, polygonModel: { model: other }, glbModel: { model: null } };
    assert.equal(resolveObserverTargets(scene, [remote]).find(t => t.id === 'peer-2')?.object, shown);
    shown.visible = false; other.visible = true;
    assert.equal(resolveObserverTargets(scene, [remote]).find(t => t.id === 'peer-2')?.object, other);
    scene.remove(shown, other);
    const targets = resolveObserverTargets(scene, [{ playerId: 'peer-1', model: peer }]);
    assert.deepEqual(targets.map(({ id, kind }) => [id, kind]), [['peer-1', 'player'], ['bike-1', 'vehicle'], ['race-start', 'race']]);
  } finally { await server.close(); }
});

test('observer director handles the real race signal names', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { ObserverCamera } = await server.ssrLoadModule('/src/client/observer/ObserverCamera.ts');
    const seen = { shot: null, target: null, status: '' };
    const fake = {
      open: true, director: true, target: null,
      listTargets: () => [{ id: 'bike-1', kind: 'vehicle' }],
      setShot: shot => { seen.shot = shot; },
      status: { set textContent(value) { seen.status = value; } },
    };
    ObserverCamera.prototype.onRaceEvent.call(fake, 'started');
    seen.target = fake.target?.id;
    assert.deepEqual(seen, { shot: 'overview', target: 'bike-1', status: 'Automático: largada' });
    ObserverCamera.prototype.onRaceEvent.call(fake, 'checkpoint');
    assert.equal(seen.shot, 'follow');
    assert.equal(seen.status, 'Automático: punto de control');
  } finally { await server.close(); }
});

test('the skin of an animated mount of a map is not looked at triangle by triangle, and its fixed pieces still are', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await import('three'), { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    for (const mark of [{ mapObjectType: 'motorbike' }, { type: 'motorbike' }]) {
      const controller = new CameraController(new THREE.PerspectiveCamera(), target()), scene = new THREE.Scene(), mount = new THREE.Group(), geometry = new THREE.BoxGeometry(); mount.userData = mark;
      geometry.morphAttributes.position = [geometry.attributes.position.clone()]; const skin = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()), saddle = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); assert.ok(skin.morphTargetInfluences);
      mount.add(skin, saddle); const statue = skin.clone(); scene.add(mount, statue); controller.refreshCollidables(scene, 10);
      assert.deepEqual([skin, saddle, statue].map((o) => controller.collidableCache.includes(o)), [false, true, true], JSON.stringify(mark));
    }
  } finally { await server.close(); }
});
