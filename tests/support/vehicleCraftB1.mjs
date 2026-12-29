import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

let shared;
async function modules() {
  if (!shared) shared = (async () => {
    const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
    await RAPIER.init();
    const { WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts');
    const { normalizeVehicle, familyProfiles } = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
    const { freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
    const { vehicleCollider, vehicleFloor } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts');
    const { vehicleGravity } = await server.ssrLoadModule('/src/client/vehicles/VehicleGravity.ts');
    return { server, WheeledPhysics, normalizeVehicle, familyProfiles, freshVehicle, vehicleCollider, vehicleFloor, vehicleGravity };
  })();
  return shared;
}
export async function closeSimulator() { if (shared) { await (await shared).server.close(); shared = undefined; } }
export async function simulator(kind, options = {}) {
  const { WheeledPhysics, normalizeVehicle, familyProfiles, freshVehicle, vehicleCollider, vehicleFloor, vehicleGravity } = await modules();
  const plane = kind === 'plane', base = freshVehicle(options.template ?? (plane ? 'avioneta' : 'buggy')), profile = familyProfiles(kind).find(p => p.id === (options.profile ?? 'arcade'));
  const d = options.template ? base.definition : normalizeVehicle({ ...base.definition, ...(plane ? {} : { controller: kind }), handling: { ...base.definition.handling, ...profile.handling }, craft: { kind: plane ? 'wing' : kind === 'hover' ? 'hover' : 'legs', ...profile.craft, ...options.craft } });
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  if (options.floor !== false) world.createCollider(RAPIER.ColliderDesc.cuboid(500, 0.5, 500).setTranslation(0, -0.5, 0));
  options.scene?.(world, RAPIER);
  const object = new THREE.Object3D(); object.userData.logicProperties = {}; vehicleGravity(object); object.position.set(...(options.at ?? [0, -vehicleFloor(d) + 0.02, 0]));
  if (options.rotation) object.rotation.set(...options.rotation);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...object.position.toArray()));
  const originalScale = { x: d.size[0], y: d.size[1], z: d.size[2] };
  object.userData = { rigidBody: body, originalScale, logicProperties: { ...base.logic, ...(options.template ? {} : profile.drive), vehicle: d } };
  world.createCollider(vehicleCollider(originalScale, object.userData.logicProperties), body); world.step();
  const physics = new WheeledPhysics(world); if (options.water) physics.water = options.water;
  if (options.velocity) physics.launch(object, new THREE.Vector3(...options.velocity), options.power ?? 0);
  let speed = 0, vertical = 0, time = 0;
  function run(seconds, controls = {}, fps = 60, each = () => {}) {
    for (let n = 0; n < Math.round(seconds * fps); n++) {
      const result = physics.step(object, speed, vertical, 1 / fps, undefined, { engine: true, ...(typeof controls === 'function' ? controls(time) : controls) });
      speed = result.speed; vertical = result.verticalSpeed; world.step(); time += 1 / fps; each(result, time);
    }
  }
  return { server: { close: async () => {} }, world, object, physics, run, definition: d };
}
