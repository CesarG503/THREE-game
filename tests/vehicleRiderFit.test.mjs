import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, RiderPose, headTouches, riderPoints, riderFit, riderWheel, normalizeVehicle, seatFrame, seatPosition, templates;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ RiderPose } = await server.ssrLoadModule('/src/client/vehicles/RiderPose.ts'));
  ({ headTouches, riderPoints, riderFit, riderWheel } = await server.ssrLoadModule('/src/client/vehicles/riderFit.ts'));
  ({ normalizeVehicle } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
  ({ seatFrame, seatPosition } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
  ({ VEHICLE_TEMPLATES: templates } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'));
});
test('everybody fits: whole inside the car, and never through a roof, a wall or a panel in the rest', () => {
  const car = templates.find(template => template.id === 'auto').definition;
  for (const seat of car.seats) assert.deepEqual(riderFit(car, seat), [], `auto: ${seat.id}`);
  for (const id of ['buggy', 'helicoptero', 'lancha', 'avioneta', 'oruga', 'camion']) {
    const def = templates.find(template => template.id === id).definition;
    for (const seat of def.seats) assert.deepEqual(riderFit(def, seat).filter(hit => hit.body === 'head' || hit.surface === 'roof' || hit.depth > 0.1), [], `${id}: ${seat.id}`);
  }
});

test('fit measures rotated and mirrored solids while skipping glass', () => {
  const part = (id, position, size, extra = {}) => ({ id, shape: 'box', position, size, color: '#ffffff', finish: 'paint', ...extra });
  const def = normalizeVehicle({ name: 'fit', controller: 'wheeled', look: { kind: 'parts', parts: [
    part('techo', [0, 1.1, 0], [2, 0.2, 2], { rotation: [0, 15, 0] }),
    part('puerta', [0.28, 0.6, 0], [0.2, 1.3, 2], { mirror: true }),
    part('vidrio', [0, 0.9, 0], [2, 1, 2], { finish: 'glass' })
  ] }, seats: [{ id: 'driver', position: [0, 0, 0], pose: 'sit' }] });
  const seat = def.seats[0], points = riderPoints(def, seat), hits = riderFit(def, seat);
  assert.ok(Math.abs(points.head.center[1] + points.head.size[1] / 2 - 1.1475) < 1e-8);
  assert.ok(hits.some(hit => hit.surface === 'roof' && hit.body === 'head' && hit.depth > 0));
  assert.ok(hits.some(hit => hit.surface === 'door' && hit.body === 'head'));
  assert.ok(!hits.some(hit => hit.part === 'vidrio'));
  seat.body = { scale: 0.5, handL: [-0.12, 0.2, -0.2] };
  assert.ok(new THREE.Vector3(...riderPoints(def, seat).handL).distanceTo(new THREE.Vector3(-0.12, 0.2, -0.2)) < 1e-8);
  assert.ok(!riderFit(def, seat).some(hit => hit.surface === 'roof'));
});
test('fit accepts a GLB scene in its own local space', () => {
  const def = normalizeVehicle({ name: 'fit', controller: 'wheeled', seats: [{ id: 'driver', position: [0, 0, 0], pose: 'sit' }] });
  const root = new THREE.Group(), roof = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 2), new THREE.MeshBasicMaterial());
  roof.name = 'roof'; roof.position.y = 1.1; root.add(roof); root.position.set(20, 3, -4); root.updateMatrixWorld(true);
  assert.ok(riderFit(def, def.seats[0], root).some(hit => hit.part === 'roof' && hit.body === 'head'));
});
test('GLB steering uses its node reference and the look transform', () => {
  const root = new THREE.Group(), wheel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), new THREE.MeshBasicMaterial());
  wheel.name = 'wheel'; wheel.position.set(0.1, 0.2, -0.3); root.add(wheel); root.updateMatrixWorld(true);
  const def = normalizeVehicle({ name: 'GLB', controller: 'wheeled', look: { kind: 'glb', assetId: 'vehicle', scale: 2, offset: [0, 0.1, 0], steering: '0:wheel' } });
  const result = riderWheel(def, root);
  assert.ok(result); assert.ok(new THREE.Vector3(...result.center).distanceTo(new THREE.Vector3(0.2, 0.5, -0.6)) < 1e-6);
  assert.ok(Math.abs(result.radius - 0.3) < 1e-6);
});
test('seat follows an anchor and the hip offset respects its rotation and scale', () => {
  const def = normalizeVehicle({ name: 'anchor', controller: 'wheeled', size: [2, 2, 2], doors: [{ id: 'door', hinge: [0, 0, 0], axis: 'z', angle: 90 }], seats: [{ id: 'driver', position: [1, 0, 0], pose: 'sit', anchor: 'door', body: { scale: 0.5 } }] });
  const vehicle = new THREE.Group(); vehicle.userData.logicProperties = { vehicle: def }; vehicle.userData.originalScale = new THREE.Vector3(2, 2, 2);
  vehicle.anchorMatrix = (id, out) => { assert.equal(id, 'door'); out.makeRotationZ(Math.PI / 2); return true; };
  const frame = seatFrame(vehicle, 'driver'), at = seatPosition(vehicle, 'driver', {}, 0.6, undefined, frame);
  assert.ok(at.distanceTo(new THREE.Vector3(0.3, 1, 0)) < 1e-8);
  vehicle.anchorMatrix = () => false;
  assert.equal(seatFrame(vehicle, 'driver'), null);
});
test('mounted scale is applied to each model and restored on reset', () => {
  const rider = avatar(), pose = new RiderPose(), vehicle = new THREE.Group();
  rider.polygonModel = { model: new THREE.Group() }; rider.glbModel = { model: new THREE.Group() };
  rider.polygonModelSkin.model.scale.set(2, 3, 4);
  const definition = normalizeVehicle({ name: 'scale', controller: 'wheeled', seats: [{ id: 'driver', position: [0, 0, 0], pose: 'ride', body: { scale: 0.5 } }] });
  const context = { vehicle, definition, seat: definition.seats[0] };
  pose.apply(rider, 0, 0, 0, 0, false, 0, 0, false, 'ride', context);
  assert.deepEqual(rider.polygonModelSkin.model.scale.toArray(), [1, 1.5, 2]);
  assert.deepEqual(rider.polygonModel.model.scale.toArray(), [0.5, 0.5, 0.5]);
  pose.reset(rider);
  assert.deepEqual(rider.polygonModelSkin.model.scale.toArray(), [2, 3, 4]);
  assert.deepEqual(rider.polygonModel.model.scale.toArray(), [1, 1, 1]);
});
test('fit joints match the actual skin IK in vehicle space', () => {
  const rider = avatar(), skin = rider.polygonModelSkin, content = new THREE.Group(), vehicle = new THREE.Group(), pose = new RiderPose();
  skin.model.position.y = -0.625; skin.model.rotation.y = Math.PI;
  skin.model.add(skin.pivotGroup); skin.pivotGroup.position.y = 0.9; skin.pivotGroup.add(content); content.position.y = -0.9;
  content.add(skin.upperBodyGroup, skin.leftLegGroup, skin.rightLegGroup);
  skin.upperBodyGroup.add(skin.leftArmGroup, skin.rightArmGroup);
  skin.leftArmGroup.position.set(-0.3375, 1.1875, 0); skin.rightArmGroup.position.set(0.3375, 1.1875, 0);
  skin.leftLegGroup.position.set(-0.1125, 0.625, 0); skin.rightLegGroup.position.set(0.1125, 0.625, 0);
  const definition = normalizeVehicle({ name: 'IK', controller: 'wheeled', seats: [{ id: 'driver', position: [0, 0, 0], pose: 'sit', body: { handL: [-0.28, 0.3, -0.25], handR: [0.28, 0.3, -0.25], footL: [-0.13, -0.25, -0.3], footR: [0.13, -0.25, -0.3] } }] });
  const seat = definition.seats[0], points = riderPoints(definition, seat);
  pose.apply(rider, 0, 0, 0, 0, false, 0, 0, false, 'sit', { vehicle, definition, seat });
  skin.model.updateMatrixWorld(true);
  const atJoint = (group, distance) => group.localToWorld(new THREE.Vector3(0, -distance, 0));
  assert.ok(atJoint(skin.rightLegGroup, 0.3375).distanceTo(new THREE.Vector3(...points.kneeL)) < 1e-6);
  assert.ok(atJoint(skin.rightArmGroup, 0.225).distanceTo(new THREE.Vector3(...points.elbowL)) < 1e-6);
  pose.reset(rider);
});
after(() => server.close());

function avatar() {
  const limb = () => { const group = new THREE.Group(); group.add(new THREE.Mesh(new THREE.BoxGeometry(4, 12, 4, 1, 6, 1))); return group; };
  const skin = { model: new THREE.Group(), pivotGroup: new THREE.Group(), upperBodyGroup: new THREE.Group(), leftArmGroup: limb(), rightArmGroup: limb(), leftLegGroup: limb(), rightLegGroup: limb() };
  return { polygonModelSkin: skin };
}
test('sitting keeps the torso upright and folds elbows; reset restores the mesh', () => {
  const rider = avatar(), pose = new RiderPose(), skin = rider.polygonModelSkin;
  const vertices = skin.leftArmGroup.children[0].geometry.attributes.position;
  const original = Array.from(vertices.array);
  pose.apply(rider, 0, 0, 0, 30, false, 0, 0, false, 'sit');
  assert.ok(Math.abs(skin.upperBodyGroup.rotation.x) < 1e-8);
  assert.notDeepEqual(Array.from(vertices.array), original);
  pose.reset(rider);
  assert.deepEqual(Array.from(vertices.array), original);
});
test('legacy ride keeps its original lean and arm deformation', () => {
  const rider = avatar(), pose = new RiderPose(), skin = rider.polygonModelSkin;
  const vertices = skin.leftArmGroup.children[0].geometry.attributes.position;
  const original = Array.from(vertices.array);
  pose.apply(rider, 0, 0, 0, 30);
  assert.ok(Math.abs(skin.upperBodyGroup.rotation.x - Math.PI / 6) < 1e-8);
  assert.deepEqual(Array.from(vertices.array), original);
  pose.reset(rider);
});
test('asking many times what the head touches answers the same as measuring the whole body each time', () => {
  for (const { id, definition } of templates) for (const seat of definition.seats.slice(0, 2)) {
    const touches = headTouches(definition, seat);
    for (const by of [[0, 0, 0], [0, 0.36, 0], [0.3, 0, 0], [0, -0.1, -0.3]]) {
      const whole = new Map(); for (const i of riderFit(definition, { ...seat, position: seat.position.map((n, k) => n + by[k]) })) if (i.body === 'head') whole.set(i.part, Math.max(i.depth, whole.get(i.part) ?? 0));
      const now = touches(new THREE.Vector3(...by)); assert.deepEqual([...now.keys()].sort(), [...whole.keys()].sort(), `${id} ${seat.id} ${by}`);
      for (const [part, depth] of whole) assert.ok(Math.abs(now.get(part) - depth) < 1e-9);
    }
  }
});
