import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
let server, leanContactFromPoints;
before(async () => { server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-lean', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ leanContactFromPoints } = await server.ssrLoadModule('/src/client/vehicles/vehicleLeanContact.ts')); });
after(() => server.close());
test('support follows the measured outline, even when it is not cylindrical', () => {
 const points = [{ x: 0, y: 0 }, { x: -0.04, y: 0.04 }, { x: 0.04, y: 0.04 }, { x: 0, y: 0.5 }], lift = leanContactFromPoints(points);
 for (const degrees of [-18, -9, 0, 9, 18]) { const a = degrees * Math.PI / 180, low = Math.min(...points.map(p => p.x * Math.sin(a) + p.y * Math.cos(a))); assert.ok(Math.abs(low + lift(a)) < 1e-9); }
});
test('an imported bike keeps its tyres on the ground while it leans, and the original one is left alone', async () => {
 const THREE = await import('three'), { createVehicleModel } = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'), { VEHICLE_TEMPLATES, freshVehicle } = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
 const lowest = root => { root.updateMatrixWorld(true); let low = Infinity; const v = new THREE.Vector3(); for (const wheel of root.wheelObjects) wheel.traverse(n => { if (!n.isMesh) return; const p = n.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) low = Math.min(low, v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld).y); }); return low; };
 const { definition } = freshVehicle(VEHICLE_TEMPLATES.find(t => t.definition.controller === 'motorbike' && t.definition.look.kind !== 'motorbike').id), [x, y, z] = definition.size, bike = createVehicleModel({ x, y, z }, definition);
 bike.animateMotorbike(0, 0, 0); const level = lowest(bike);
 for (const degrees of [-28, -18, -9, 9, 18, 28]) { bike.animateMotorbike(0, 0, degrees * Math.PI / 180); assert.ok(Math.abs(lowest(bike) - level) < 0.005, `${degrees}: ${lowest(bike) - level}`); }
 bike.animateMotorbike(0, 0, 0); assert.ok(Math.abs(lowest(bike) - level) < 1e-9);
});
