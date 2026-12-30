import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';
import * as THREE from 'three';
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-room-test', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { roomGrid, roomBox, suggestRoom, settleRoom } = await server.ssrLoadModule('/src/client/vehicles/vehicleRoom.ts');
after(() => server.close());
function box(w, h, d) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); }
function vessel(roof = false) {
 const group = new THREE.Group();
 for (const [w,h,d,x,y,z] of [[2,.05,3,0,-.75,0],[.05,1.5,3,-1,0,0],[.05,1.5,3,1,0,0],[2,1.5,.05,0,0,-1.5],[2,1.5,.05,0,0,1.5],...(roof ? [[2,.05,3,0,.75,0]] : [])]) { const mesh = box(w,h,d); mesh.position.set(x,y,z); group.add(mesh); } return group;
}
test('grid separates glass and opaque triangles', () => { const g = new THREE.Group(), wall = box(1,1,.01); wall.material.transparent = true; g.add(wall); const grid = roomGrid(g,[2,2,2]); assert(grid.cells.some(v => v & 2)); assert(!grid.cells.some(v => v & 1)); });
test('open cart suggests a seat inside', () => { const grid = roomGrid(vessel(), [2,1.5,3]); const r = suggestRoom(grid,[2,1.5,3],'wheeled'); assert.equal(r.kind,'tina'); assert(Math.abs(r.seats[0].position[0]) < .5); });
test('solid tank hides the rider', () => { const model = new THREE.Group(); for (let y = -.7; y <= .7; y += .1) { const slab = box(2,.08,3); slab.position.y = y; model.add(slab); } const grid = roomGrid(model,[2,1.5,3]); const r = suggestRoom(grid,[2,1.5,3],'tracked'); assert.equal(r.kind,'cerrado'); assert.equal(r.seats[0].hidden,true); });
test('box measurement detects opaque surface', () => { const grid = roomGrid(box(1,1,1),[2,2,2]); assert(roomBox(grid,[-.6,-.6,-.6],[.6,.6,.6]).occupied > 0); });
test('50 thousand small triangles cost less than 300 ms', () => { const count = 50000, positions = new Float32Array(count*9); for (let i=0;i<count;i++) { const j=i*9, x=(i%200)/100-1, z=(Math.floor(i/200)%250)/125-1; positions.set([x,0,z,x+.003,0,z,x,0,z+.003],j); } const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.BufferAttribute(positions,3)); const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial()); const start=performance.now(); const grid = roomGrid(mesh,[2,1,2]); suggestRoom(grid,[2,1,2],'hover'); const ms=performance.now()-start; console.log(`50k triangles, grid and suggestion: ${ms.toFixed(1)} ms`); assert(ms < 300); });
test('low cabin with transparent sides scales the driver', () => { const model = vessel(true); model.children[5].position.y = .4; for (const n of model.children.slice(1,5)) n.material.transparent = true; const r = suggestRoom(roomGrid(model,[2,1.5,3]),[2,1.5,3],'wheeled'); assert.equal(r.kind,'cabina'); assert(r.seats[0].body?.scale < 1); });
test('closed capsule hides its occupant', () => { const r = suggestRoom(roomGrid(vessel(true),[2,1.5,3]),[2,1.5,3],'hover'); assert.equal(r.kind,'cerrado'); assert.equal(r.seats[0].hidden,true); });
test('quadruped back stays central', () => { const m = box(1,1,3), r = suggestRoom(roomGrid(m,[1,1,3]),[1,1,3],'creature'); assert.equal(r.kind,'lomo'); assert(Math.abs(r.seats[0].position[2]) <= .75); });
test('long body keeps the rider away from its ends', () => { const m = box(1,1,8), r = suggestRoom(roomGrid(m,[1,1,8]),[1,1,8],'creature'); assert.equal(r.kind,'lomo'); assert(Math.abs(r.seats[0].position[2]) <= 2); });
test('a carpet is left as the reference has it', () => { const m = box(2,.1,3), r = suggestRoom(roomGrid(m,[2,.1,3]),[2,.1,3],'hover'); assert(r.confidence < .7); });
test('feet rest on the floor of a low car instead of going through it, and one with room keeps the plain posture', () => {
 const def = (y) => ({ controller: 'wheeled', size: [2,1.5,3], seats: [{ id: 'driver', pose: 'sit', position: [0, y, 0] }] }), low = def(-.55), high = def(-.2);
 for (const d of [low, high]) settleRoom(d, vessel(), new Set(), true);
 const { footL, footR } = low.seats[0].body; for (const foot of [footL, footR]) assert(foot[1] > -.75 && foot[1] < -.45, String(foot)); assert.equal(high.seats[0].body?.footL, undefined);
});
test('whoever drives an open car sits behind its windshield, beside the passenger, and not in the bed', () => {
 const size = [2, 1.5, 4.4], low = new THREE.Group(), put = (m, x, y, z) => { m.position.set(x, y, z); low.add(m); return m; };
 put(box(2,.05,4.4),0,-.75,0); for (const x of [-1,1]) put(box(.05,.9,4.4),x,-.3,0); for (const z of [-2.2,2.2]) put(box(2,.9,.05),0,-.3,z);
 const bed = suggestRoom(roomGrid(low, size), size, 'wheeled').seats[0].position; const glass = put(box(1.8,.7,.05),0,.45,-.7); glass.material.transparent = true;
 const seat = suggestRoom(roomGrid(low, size), size, 'wheeled').seats[0].position; assert.ok(seat[2] > -0.1 && seat[2] < 0.9, `${bed} -> ${seat}`); assert.ok(seat[0] < -0.2, String(seat));
});
