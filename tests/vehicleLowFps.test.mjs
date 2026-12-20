import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('motorcycle physics covers comparable ground at 10 and 60 updates per second', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
    await RAPIER.init();
    const { MotorbikePhysics, motorbikeCollider } = await server.ssrLoadModule('/src/client/vehicles/MotorbikePhysics.ts');
    const { VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts');
    const system = Object.create(VehicleSystem.prototype);
    let elapsed = 0;
    Object.assign(system, {
      game: { environmentConfig: {}, cameraController: {}, character: {}, hud: {}, inputManager: { enabled: true }, sceneManager: { scene: { children: [] } } },
      coasting: new Map(), mounted: null,
      tireTracks: { update() {} }, durability: { update() {} }, damageEffects: { update() {} },
      speedTrails: { update() {} }, tronWalls: { update() {} }, speedLines: { update() {} },
      stunts: { update() {} }, fall: { update() { return false; } },
      updateCoasting(dt) { elapsed += dt; }, nearest() { return null; }
    });
    for (let i = 0; i < 10; i++) system.update(0.1);
    assert.ok(Math.abs(elapsed - 1) < 1e-9, `10 fps must advance one second, got ${elapsed}`);
    system.update(3);
    assert.ok(Math.abs(elapsed - 1.25) < 1e-9, 'long tab stalls are capped');
    const run = (fps) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 200).setTranslation(0, -0.5, 0));
      const bike = new THREE.Object3D(); bike.position.set(0, 1, 0);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1, 0));
      const dims = { x: 0.85, y: 1.25, z: 2.4 };
      world.createCollider(motorbikeCollider(dims), body);
      bike.userData = { rigidBody: body, originalScale: dims, logicProperties: {} };
      world.step();
      const physics = new MotorbikePhysics(world);
      let speed = 45, vertical = 0;
      for (let i = 0; i < fps; i++) {
        const result = physics.step(bike, speed, vertical, 1 / fps);
        speed = result.speed; vertical = result.verticalSpeed;
        world.step();
      }
      const distance = Math.abs(bike.position.z);
      physics.dispose(); world.free();
      return distance;
    };
    const fast = run(60), slow = run(10);
    assert.ok(fast > 30 && slow > 30, `distances 60fps=${fast}, 10fps=${slow}`);
    assert.ok(Math.abs(fast - slow) < 3, `distance differs: 60fps=${fast}, 10fps=${slow}`);
  } finally { await server.close(); }
});
