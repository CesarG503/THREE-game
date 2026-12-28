import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

let server, normalizeVehicle, transferRig, WheeledPhysics, vehicleCollider, files, PrefabSerializer;
before(async () => {
 server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
 await RAPIER.init();
 ({ normalizeVehicle } = await server.ssrLoadModule('/server/shared/vehicleContract.ts'));
 ({ transferRig } = await server.ssrLoadModule('/src/client/vehicles/vehicleRigs.ts'));
 ({ WheeledPhysics } = await server.ssrLoadModule('/src/client/vehicles/WheeledPhysics.ts'));
 ({ vehicleCollider } = await server.ssrLoadModule('/src/client/vehicles/vehicleDefinition.ts'));
 files = await server.ssrLoadModule('/src/client/ui/vehicles/vehicleFiles.ts');
 ({ PrefabSerializer } = await server.ssrLoadModule('/src/client/editor/prefabs/PrefabSerializer.ts'));
});
after(() => server?.close());

test('optional values are bounded and survive packages and transfers', () => {
 const d = normalizeVehicle({ controller: 'wheeled' });
 d.wheels[2].suspension = { springHz: 99, bump: -1, droop: 2, compression: 0, rebound: 3 };
 d.wheels[3].suspension = { ...d.wheels[2].suspension };
 const n = normalizeVehicle(d);
 assert.deepEqual(n.wheels[2].suspension, { springHz: 5, bump: 0.03, droop: 0.8, compression: 0.1, rebound: 1.5 });
 const text = PrefabSerializer.exportToPackageJson(files.vehiclePayload({ definition: n, logic: {} }), 'test');
 assert.deepEqual(files.readVehiclePackage(text).definition.wheels, n.wheels);
 const target = normalizeVehicle({ controller: 'wheeled' });
 const copied = transferRig({ definition: target, logic: {} }, { definition: n, logic: {} }, ['wheels']).definition;
 assert.deepEqual(copied.wheels.map(w => w.suspension), n.wheels.map(w => w.suspension));
 target.wheels.forEach(w => { w.radius *= 2; });
 const scaled = transferRig({ definition: target, logic: {} }, { definition: n, logic: {} }, ['wheels']).definition;
 assert.equal(scaled.wheels[2].suspension.bump, 0.06);
 assert.equal(scaled.wheels[2].suspension.droop, 0.8);
 assert.equal(scaled.wheels[2].suspension.springHz, 5);
});

function run(definition, seconds = 3, height = 0.75) {
 const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
 world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
 const car = new THREE.Object3D(); car.position.y = height;
 const originalScale = { x: definition.size[0], y: definition.size[1], z: definition.size[2] };
 const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, height, 0));
 car.userData = { rigidBody: body, originalScale, logicProperties: { vehicle: definition } };
 world.createCollider(vehicleCollider(originalScale, car.userData.logicProperties), body); world.step();
 const physics = new WheeledPhysics(world); let speed = 0, vertical = 0, peak = 0;
 for (let i = 0; i < seconds * 60; i++) { const out = physics.step(car, speed, vertical, 1 / 60, undefined, {}); speed = out.speed; vertical = out.verticalSpeed; world.step(); peak = Math.max(peak, physics.wheels(car)[2].length); }
 return { car, physics, peak };
}

test('wheels without overrides resolve to the same spring values', () => {
 const d = normalizeVehicle({ controller: 'wheeled' }), a = run(d), b = run(normalizeVehicle(structuredClone(d)));
 assert.deepEqual(a.car.position.toArray(), b.car.position.toArray());
 assert.deepEqual(a.physics.wheels(a.car).map(w => w.length), b.physics.wheels(b.car).map(w => w.length));
});

test('stiffer rear resists a fall more while the front spring stays unchanged', () => {
 const d = normalizeVehicle({ controller: 'wheeled' }), firm = structuredClone(d);
 for (const w of firm.wheels.slice(2)) w.suspension = { springHz: 4.5 };
 const base = run(d, 1, 1.4), changed = run(firm, 1, 1.4);
 assert.ok(changed.peak < base.peak, `${changed.peak} < ${base.peak}`);
 const a = base.physics.rig(base.car), b = changed.physics.rig(changed.car);
 assert.equal(a.wheels[0].omega, b.wheels[0].omega);
});

test('six wheels with three spring rates settle level', () => {
 const d = normalizeVehicle({ controller: 'wheeled' });
 d.wheels = [-1, 0, 1].flatMap((z, i) => [-1, 1].map((x, j) => ({ ...structuredClone(d.wheels[j]), id: `${i}-${j}`, position: [x * 0.8, d.wheels[j].position[1], z], suspension: { springHz: 1.5 + i } })));
 const r = run(d, 5);
 assert.ok(r.physics.wheels(r.car).every(w => w.contact));
 assert.ok(Math.abs(r.car.quaternion.x) < 0.03 && Math.abs(r.car.quaternion.z) < 0.03);
 assert.ok(Math.abs(r.car.position.y - 0.75) < 0.03);
});
