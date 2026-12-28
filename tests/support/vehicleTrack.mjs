import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/** The real vehicle system on a flat world, without a browser: what decides how a vehicle drives, crashes and spends. */
export async function vehicleTrack() {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  await RAPIER.init();
  const load = path => server.ssrLoadModule(path);
  const { VehicleSystem } = await load('/src/client/vehicles/VehicleSystem.ts'), { vehicleCollider, vehicleFloor } = await load('/src/client/vehicles/vehicleDefinition.ts'), { freshVehicle } = await load('/src/client/vehicles/vehicleTemplates.ts'), { motorbikeBodies } = await load('/src/client/vehicles/MotorbikePhysics.ts');
  const KEYS = { forward: false, backward: false, left: false, right: false, crouch: false, jump: false };
  function track({ scene: build, network = null, inventory = null } = {}) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), scene = new THREE.Scene(), events = [];
    world.createCollider(RAPIER.ColliderDesc.cuboid(900, 0.5, 900).setTranslation(0, -0.5, 0));
    build?.(world, scene);
    const seatBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 50, 0)), collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3), seatBody);
    let system;
    const up = new THREE.Vector3(0, 1, 0), character = { collider, rigidBody: seatBody, maxHealth: 100, health: 100, isDead: false, momentum: new THREE.Vector3(), capsuleHalfHeight: 0.5, capsuleRadius: 0.3, capsuleCenterOffset: 0.8,
      getPosition: () => system.lastRiderPosition.clone(), getRotation: () => 0, getGravityUpVector: () => up.clone(), updateModelVisuals() {}, takeDamage(n) { this.health -= n; if (this.health <= 0) this.isDead = true; }, emit() {} };
    const game = { world, scene, sceneManager: { scene }, character, networkManager: network, inventoryManager: inventory, animationFrameId: 0, environmentConfig: { fallDeath: false }, inputManager: { enabled: true, keys: { ...KEYS } }, cameraController: null, showToast: text => events.push(text), hud: { updateVehicle: data => { game.dash = data; }, updateStunts() {} } };
    // Only its overlays ask for a page.
    const blank = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : blank, set: () => true, apply: () => blank }), page = { document: globalThis.document, window: globalThis.window };
    globalThis.document = globalThis.window = blank; try { system = game.vehicleSystem = new VehicleSystem(game); } finally { for (const key of ['document', 'window']) if (page[key]) globalThis[key] = page[key]; else delete globalThis[key]; }
    system.speedLines = { update() {}, reset() {} }; system.hud = system.readout = system.fuelBar = null;
    // The body of the rider is drawing: it does not decide anything here.
    system.syncRider = () => {}; system.pose = { reset() {}, apply() {}, updatePassengerAnimations() {} };
    const add = ({ id = 'buggy', definition, logic = {}, at = [0, 0, 0], yaw = 0, uuid = `v${scene.children.length}`, plain = false, size = [0.85, 1.25, 2.4] }) => {
      const base = freshVehicle(id), d = definition ?? base.definition, vehicle = new THREE.Object3D(), [x, y, z] = plain ? size : d.size;
      vehicle.position.set(at[0], at[1] + (plain ? y / 2 : -vehicleFloor(d)) + 0.02, at[2]); vehicle.rotation.y = yaw;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...vehicle.position.toArray()).setRotation(vehicle.quaternion));
      vehicle.userData = { uuid, mapObjectType: 'motorbike', rigidBody: body, originalScale: { x, y, z }, logicProperties: { ...(plain ? {} : base.logic), ...logic, ...(plain ? {} : { vehicle: d }) } };
      world.createCollider(vehicleCollider(vehicle.userData.originalScale, vehicle.userData.logicProperties), body); motorbikeBodies.set(body, vehicle);
      scene.add(vehicle); world.step(); return vehicle;
    };
    const ride = vehicle => { system.lastRiderPosition.copy(vehicle.position); game.animationFrameId++; return system.mountAtSpawn(vehicle); };
    const run = (seconds, keys = {}, each, fps = 60) => { for (let i = 0; i < Math.round(seconds * fps); i++) { Object.assign(game.inputManager.keys, KEYS, keys); game.animationFrameId++; world.step(); system.update(1 / fps); if (each?.(system, i / fps) === false) break; } };
    return { world, scene, game, system, character, events, add, ride, run };
  }
  return { server, load, track, freshVehicle, THREE, RAPIER };
}
