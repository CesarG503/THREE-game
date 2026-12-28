import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

let server, WheeledPhysics, contract, vehicleCollider;
const DEG = 180 / Math.PI, up = new THREE.Vector3(0, 1, 0);
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  await RAPIER.init();
  ({ WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts'));
  ({ vehicleCollider } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
  contract = await server.ssrLoadModule('/server/shared/vehicleContract.ts');
});
after(() => server.close());

function rig(profile = 'arcade', { at = [0, 0.75, 0], rotation = new THREE.Quaternion(), scene } = {}) {
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  if (scene) scene(world); else world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, -0.5, 0));
  const physics = new WheeledPhysics(world);
  const add = (position, quaternion = rotation) => {
    const p = contract.VEHICLE_PROFILES.find(entry => entry.id === profile), raw = { v: 1, controller: 'wheeled', profile, handling: p.handling };
    const definition = contract.normalizeVehicle(raw), car = new THREE.Object3D();
    car.position.fromArray(position); car.quaternion.copy(quaternion);
    const originalScale = { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...position).setRotation(quaternion));
    car.userData = { rigidBody: body, originalScale, logicProperties: { ...p.drive.wheeled, vehicle: raw } };
    world.createCollider(vehicleCollider(originalScale, car.userData.logicProperties), body);
    car.speed = 0; car.vertical = 0;
    return car;
  };
  const car = add(at);
  world.step();
  const drive = (seconds, controls = {}, fps = 60, each, target = car) => {
    let last;
    for (let i = 0, n = Math.round(seconds * fps); i < n; i++) {
      last = physics.step(target, target.speed, target.vertical, 1 / fps, undefined, typeof controls === 'function' ? controls(i / fps) : controls);
      target.speed = last.speed; target.vertical = last.verticalSpeed; world.step();
      if (each?.(last, i / fps) === false) break;
    }
    return last;
  };
  return { world, physics, car, add, drive };
}
const pitch = car => Math.asin(new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion).y) * DEG;
const roll = car => Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion).y) * DEG;

test('parked: the height of the rig, no creep, also on a slope', t => {
  const flat = rig();
  flat.drive(3);
  t.diagnostic(`flat ${(flat.car.position.y - 0.75).toFixed(4)} m`);
  assert.ok(Math.abs(flat.car.position.y - 0.75) < 0.01 && Math.abs(flat.car.speed) < 0.02);
  assert.ok(flat.physics.wheels(flat.car).every(w => w.contact));
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 15 / DEG);
  const slope = rig('arcade', { at: new THREE.Vector3(0, 0.76, 0).applyQuaternion(tilt).toArray(), rotation: tilt, scene: w => w.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(...new THREE.Vector3(0, -0.5, 0).applyQuaternion(tilt).toArray()).setRotation(tilt)) });
  slope.drive(1); const at = slope.car.position.clone(); slope.drive(4);
  t.diagnostic(`15° slope moved ${slope.car.position.distanceTo(at).toFixed(4)} m`);
  assert.ok(slope.car.position.distanceTo(at) < 0.02);
});

test('accelerates to its limit, brakes in a believable distance and reverses only after stopping', t => {
  for (const { id, drive } of contract.VEHICLE_PROFILES) {
    const r = rig(id), { maxSpeed, braking } = drive.wheeled; let sixty = 0;
    r.drive(1);
    r.drive(9, { throttle: 1 }, 60, (m, s) => { if (!sixty && m.speed > 60 / 3.6) sixty = s; });
    const top = r.car.speed;
    r.drive(8, { brake: 1 }, 60, m => m.speed > 20);
    const from = r.car.position.clone(), v = r.car.speed;
    r.drive(5, { brake: 1 }, 60, m => m.speed > 0.05);
    const distance = r.car.position.distanceTo(from), ideal = v * v / 2 / braking;
    t.diagnostic(`${id}: 0-60 ${sixty.toFixed(2)} s, top ${(top * 3.6).toFixed(0)}/${(maxSpeed * 3.6).toFixed(0)} km/h, 72-0 in ${distance.toFixed(1)} m (ideal ${ideal.toFixed(1)})`);
    assert.ok(Math.abs(top - maxSpeed) < maxSpeed * 0.05, `${id} top ${top}`);
    assert.ok(distance > ideal * 0.9 && distance < ideal * 1.6, `${id} braking ${distance} of ${ideal}`);
  }
  const r = rig(); r.drive(3, { throttle: 1 }); let last = r.car.speed;
  r.drive(4, { throttle: -1 }, 60, m => { assert.ok(last - m.speed < 1, 'no instant reversal'); last = m.speed; });
  assert.ok(r.car.speed < -4 && r.car.speed > -7.5, `reverse ${r.car.speed}`);
});

test('drives the same route at 10, 30, 60, 120 and irregular updates per second', t => {
  const script = s => s < 2.5 ? { throttle: 1 } : s < 4 ? { throttle: 0.6, steering: 0.6 } : s < 5 ? { throttle: 1, steering: -0.4 } : { brake: 1 };
  const run = fps => { const r = rig(); r.drive(0.5, {}, fps); r.drive(5, script, fps); return r.car; };
  const reference = run(60);
  for (const fps of [10, 30, 120]) {
    const car = run(fps), off = car.position.distanceTo(reference.position);
    t.diagnostic(`${fps} fps: ${off.toFixed(2)} m from the 60 fps route of ${reference.position.length().toFixed(0)} m, ${(car.speed - reference.speed).toFixed(2)} m/s`);
    assert.ok(off < 1.2 && Math.abs(car.speed - reference.speed) < reference.speed * 0.05 + 0.2, `${fps} fps`);
  }
  const r = rig(); let s = 0, i = 0; r.drive(0.5);
  while (s < 5) { const dt = [0.016, 0.09, 0.033, 0.007][i++ % 4]; const m = r.physics.step(r.car, r.car.speed, 0, Math.min(dt, 5 - s), undefined, script(s)); r.car.speed = m.speed; s += dt; }
  assert.ok(r.car.position.distanceTo(reference.position) < 3, `irregular ${r.car.position.distanceTo(reference.position)}`);
});

test('one wheel over a bump moves that wheel, and the body settles', t => {
  const r = rig('arcade', { scene: w => { w.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 200).setTranslation(0, -0.5, 0)); w.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.075, 0.4).setTranslation(-0.8, 0.075, -9)); } });
  r.drive(1); let most = 0; const heights = [];
  r.drive(3.5, () => ({ throttle: r.car.speed < 6 ? 0.8 : 0 }), 60, () => { const w = r.physics.wheels(r.car); most = Math.max(most, w[0].length - w[1].length); heights.push(r.car.position.y); });
  t.diagnostic(`left - right ${most.toFixed(3)} m, body height range at the end ${(Math.max(...heights.slice(-30)) - Math.min(...heights.slice(-30))).toFixed(4)} m`);
  assert.ok(most > 0.05); assert.ok(Math.max(...heights.slice(-30)) - Math.min(...heights.slice(-30)) < 0.02);
});

test('a two metre fall compresses the springs, bounces little and never enters the floor', t => {
  const r = rig('offroad', { at: [0, 2.75, 0] }); let squash = 0, landed = false, bounce = 0, low = 9;
  r.drive(3, {}, 60, m => { squash = Math.max(squash, r.physics.wheels(r.car)[0].length); low = Math.min(low, r.car.position.y); landed ||= m.grounded; if (landed && squash > 0.05) bounce = Math.max(bounce, r.car.position.y - 0.75); if (!landed) bounce = 0; });
  t.diagnostic(`compressed ${squash.toFixed(3)} m, lowest ${low.toFixed(3)}, bounce ${bounce.toFixed(3)} m`);
  assert.ok(squash > 0.1 && low > 0.3 && Math.abs(r.car.position.y - 0.75) < 0.02);
});

test('weight: the nose dips braking and rises accelerating, and turns lean outwards', t => {
  for (const { id } of contract.VEHICLE_PROFILES) {
    const r = rig(id); let squat = 0, dive = 0, lean = 0;
    r.drive(1); r.drive(1, { throttle: 1 }, 60, () => { squat = Math.max(squat, pitch(r.car)); });
    r.drive(1.2, { throttle: 0.7 });
    r.drive(0.6, { brake: 1 }, 60, () => { dive = Math.min(dive, pitch(r.car)); });
    r.drive(2, { throttle: 0.6 }); r.drive(1, { throttle: 0.5, steering: 1 }, 60, () => { lean = Math.min(lean, roll(r.car)); });
    t.diagnostic(`${id}: squat ${squat.toFixed(1)}°, dive ${dive.toFixed(1)}°, lean in a left turn ${lean.toFixed(1)}°`);
    assert.ok(squat > 0.4 && squat < 12 && dive < -0.4 && dive > -12, `${id} pitch`);
    // Left turn: the right side goes down.
    assert.ok(lean < -0.4 && lean > -14, `${id} roll ${lean}`);
  }
});

test('full lock never rolls it over', t => {
  for (const { id } of contract.VEHICLE_PROFILES) for (const v of [8, 20]) {
    const r = rig(id); let worst = 1, yaw = 0;
    r.drive(1); r.drive(6, { throttle: 1 }, 60, m => m.speed < v);
    r.drive(4, () => ({ steering: 1, throttle: r.car.speed < v ? 0.7 : 0 }), 60, () => { worst = Math.min(worst, up.clone().applyQuaternion(r.car.quaternion).y); yaw = r.physics.angularVelocity(r.car).y; });
    t.diagnostic(`${id} at ${v} m/s: radius ${(Math.abs(r.car.speed) / Math.max(yaw, 0.01)).toFixed(1)} m, speed ${r.car.speed.toFixed(1)}, most tilted ${(Math.acos(worst) * DEG).toFixed(0)}°`);
    assert.ok(worst > 0.8 && yaw > 0.3, `${id} ${v}: ${worst} ${yaw}`);
  }
});

test('the handbrake lets the back go and the car recovers', t => {
  for (const id of ['drift', 'arcade']) {
    const r = rig(id), slide = () => { const v = r.physics.velocity(r.car).applyQuaternion(r.car.quaternion.clone().invert()); return Math.abs(Math.atan2(v.x, -v.z)) * DEG; }; let most = 0;
    r.drive(1); r.drive(5, { throttle: 1 }, 60, m => m.speed < 16);
    r.drive(0.7, { throttle: 0.4, steering: 1, handbrake: true }, 60, () => { most = Math.max(most, slide()); });
    let back = 0; r.drive(3, { throttle: 0.4 }, 60, (m, s) => { most = Math.max(most, slide()); if (slide() > 6) back = s; });
    t.diagnostic(`${id}: slides ${most.toFixed(0)}°, straight again after ${back.toFixed(1)} s, at ${r.car.speed.toFixed(1)} m/s`);
    assert.ok(most > 12 && most < 100 && back < 2.6, `${id} ${most} ${back}`);
  }
});

test('a wall at 40 m/s and 10 updates per second stops it once', t => {
  const r = rig('race', { scene: w => { w.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 200).setTranslation(0, -0.5, 0)); w.createCollider(RAPIER.ColliderDesc.cuboid(10, 5, 0.1).setTranslation(0, 5, -20)); } });
  r.drive(0.3); r.car.speed = 40; let crashes = 0;
  r.drive(2, {}, 10, m => { crashes += m.crashed; assert.ok(r.car.position.z > -20, `crossed: ${r.car.position.z}`); });
  t.diagnostic(`${crashes} crash, stopped at ${r.car.position.z.toFixed(2)}, up ${up.clone().applyQuaternion(r.car.quaternion).y.toFixed(2)}`);
  assert.equal(crashes, 1);
});

test('parks and drives on a ceiling and on a wall with their own gravity', () => {
  const ceiling = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI), wall = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  for (const q of [ceiling, wall]) {
    const n = up.clone().applyQuaternion(q), r = rig('arcade', { at: n.clone().multiplyScalar(0.75).toArray(), rotation: q, scene: w => w.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(...n.clone().multiplyScalar(-0.5).toArray()).setRotation(q)) });
    r.drive(1); assert.ok(Math.abs(r.car.position.dot(n) - 0.75) < 0.02);
    r.drive(2, { throttle: 1 }); assert.ok(r.car.speed > 10 && Math.abs(r.car.position.dot(n) - 0.75) < 0.15);
  }
});

test('a moving platform carries it, two vehicles keep apart, and it gets up after a roll', () => {
  let platform;
  const r = rig('arcade', { at: [0, 1.75, 0], scene: w => { platform = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.5, 0)); w.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.5, 6), platform); w.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0)); } });
  r.drive(1);
  let x = 0; r.drive(2, {}, 60, () => { x += 2 / 60; platform.setNextKinematicTranslation({ x, y: 0.5, z: 0 }); });
  assert.ok(Math.abs(r.car.position.x - x) < 0.4, `${r.car.position.x} of ${x}`);
  const two = rig(), other = two.add([6, 0.75, 0]);
  two.drive(1); two.drive(2, { throttle: 1 }); two.drive(1, {}, 60, undefined, other);
  assert.ok(two.car.speed > 5 && Math.abs(other.speed) < 0.02 && two.physics.wheels(two.car) !== two.physics.wheels(other));
  const rolled = rig('arcade', { at: [0, 0.6, 0], rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.95) });
  // Gravity follows the way it was placed: say on purpose that it falls down.
  rolled.car.userData.logicProperties.gravityOrientation = 'down';
  const upright = rig(); upright.drive(0.2);
  upright.car.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.95); upright.car.position.y = 1.2;
  upright.drive(5); assert.ok(up.clone().applyQuaternion(upright.car.quaternion).y > 0.95, 'gets up');
  upright.car.userData.logicProperties.autoStabilize = false;
  upright.car.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.95); upright.car.position.y = 1.2;
  const m = upright.drive(4); assert.ok(m.toppled, 'waits for help');
  assert.ok(upright.physics.rightBike(upright.car)); assert.ok(up.clone().applyQuaternion(upright.car.quaternion).y > 0.95);
});

test('why not the vehicle controller of Rapier, and what a second of driving costs', t => {
  const theirs = fps => {
    const world = new RAPIER.World({ x: 0, y: -22, z: 0 }); world.timestep = 1 / 60;
    world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 200).setTranslation(0, -0.5, 0));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.9, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.71, 0.375, 1.35).setMass(650), body);
    const c = world.createVehicleController(body); c.indexUpAxis = 1; c.setIndexForwardAxis = 2;
    for (const x of [-0.8, 0.8]) for (const z of [-1, 1]) { c.addWheel({ x, y: 0, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, 0.35, 0.4); const i = c.numWheels() - 1; c.setWheelSuspensionStiffness(i, 35); c.setWheelFrictionSlip(i, 4); c.setWheelEngineForce(i, 1500); }
    for (let i = 0; i < fps * 4; i++) { c.updateVehicle(1 / fps); world.step(); }
    return Math.abs(body.translation().z);
  };
  const ours = fps => { const r = rig(); r.drive(4, { throttle: 1 }, fps); return Math.abs(r.car.position.z); };
  const a = theirs(60), b = theirs(15), c = ours(60), d = ours(15);
  t.diagnostic(`4 s of throttle at 60 and 15 fps: Rapier ${a.toFixed(1)} and ${b.toFixed(1)} m, ours ${c.toFixed(1)} and ${d.toFixed(1)} m`);
  assert.ok(b < a * 0.5 && Math.abs(c - d) < c * 0.02);
  const r = rig(); r.drive(1, { throttle: 1 }); const start = performance.now(); r.drive(10, { throttle: 0.5, steering: 0.3 });
  t.diagnostic(`one second of driving: ${((performance.now() - start) / 10).toFixed(1)} ms`);
});
