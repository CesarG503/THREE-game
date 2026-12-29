import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let server, M, R, D, P;
before(async () => {
 server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
 [M, R, D, P] = await Promise.all(['/src/client/vehicles/VehicleModel.ts', '/src/client/vehicles/vehicleRigs.ts', '/src/client/ui/vehicles/vehicleDraft.ts', '/src/client/vehicles/modelPieces.ts'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const box = (name, size, position) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial()); m.name = name; m.position.set(...position); return m; };
const car = () => { const root = new THREE.Group(); root.add(box('body', [1.8, .6, 4], [0, .7, 0])); for (const x of [-.95, .95]) for (const z of [-1.3, 1.3]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .28, 24).rotateZ(Math.PI / 2)); w.name = `wheel_${x < 0 ? 'l' : 'r'}${z < 0 ? 'f' : 'r'}`; w.position.set(x, .36, z); root.add(w); } return root; };

test('a cloth under the vehicle is told apart and stays in the model', () => {
 const root = car(), cloth = box('Fabric', [4.2, .08, 6.4], [0, -.04, 0]); root.add(cloth);
 assert.deepEqual(P.findBase(root), [cloth]); assert.equal(cloth.parent, root);
 const tree = M.readModelTree(root), refs = P.baseRefs(root, tree);
 assert.deepEqual(refs, tree.filter((n) => n.name === 'Fabric').map((n) => n.ref));
});

test('nothing of a plain vehicle is taken for a base', () => {
 assert.equal(P.findBase(car()).length, 0);
 // A wide wing on top, and a flat floor no wider than the body.
 const plane = car(); plane.add(box('wing', [9, .1, 1.2], [0, 1.2, 0]), box('floor', [1.8, .05, 4], [0, .38, 0]));
 assert.equal(P.findBase(plane).length, 0);
});

test('symmetry says which side is the width, even with wings longer than the body', () => {
 const craft = new THREE.Group(); craft.add(box('hull', [.8, .6, 2], [0, 0, 0]), box('nose', [.3, .3, .8], [0, 0, -1.4]), box('wings', [3.6, .1, .7], [0, 0, .5]));
 assert.equal(P.lengthAlongX(craft), false);
 craft.rotation.y = Math.PI / 2; assert.equal(P.lengthAlongX(craft), true);
});

test('a shape symmetric both ways leaves the longer side decide', () => {
 assert.equal(P.lengthAlongX(box('hull', [1, .5, 3], [0, 0, 0])), undefined);
 const fit = (alongX) => D.fitModel(new THREE.Vector3(3, 1, 2), new THREE.Vector3(), alongX);
 assert.equal(fit().rotation[1], 90); assert.equal(fit(undefined).rotation[1], 90); assert.equal(fit(false).rotation[1], 0);
});

test('a tilted round piece is measured by its points, not by the box of its box', () => {
 const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .2, 64).rotateZ(Math.PI / 2)); wheel.name = 'wheel'; wheel.rotation.x = Math.PI / 4;
 const root = new THREE.Group(); root.add(wheel);
 const n = M.readModelTree(root).find((x) => x.name === 'wheel');
 assert.ok(Math.abs(n.box.max[1] - n.box.min[1] - 1) < .01, String(n.box.max[1] - n.box.min[1]));
});

test('the front is unknown unless the names say it', () => {
 const root = car(); assert.equal(R.frontOf(M.readModelTree(root), [2.2, 1.4, 4]), null);
 root.add(box('headlight', [.2, .1, .1], [0, .7, 2])); assert.equal(R.frontOf(M.readModelTree(root), [2.2, 1.4, 4]), 'back');
 root.children.at(-1).position.z = -2; const tree = M.readModelTree(root); assert.equal(R.frontOf(tree, [2.2, 1.4, 4]), 'front'); assert.equal(R.facesBack(tree, [2.2, 1.4, 4]), false);
});

test('tracks in the name beat the rollers that look like wheels', () => {
 const tree = M.readModelTree(car());
 assert.equal(R.analyzeModel(tree, [2.2, 1.4, 4], 'bulldozer').families[0].controller, 'tracked');
 assert.equal(R.analyzeModel(tree, [2.2, 1.4, 4], 'tank truck').families[0].controller, 'wheeled');
 assert.equal(R.analyzeModel(tree, [2.2, 1.4, 4], 'car').families[0].controller, 'wheeled');
});

test('a guessed seat beside the body or under it is brought over it', () => {
 const root = new THREE.Group(); root.add(box('body', [.8, .6, 4], [0, 0, 0]), box('rotor', [9, .02, .2], [0, 1, 0]));
 const rotor = M.readModelTree(root).find((n) => n.name === 'rotor').ref;
 const seats = [{ position: [-1.5, -.4, 0] }, { position: [0, -1, .5] }, { position: [.1, .2, 0] }];
 assert.equal(P.settleSeats(root, seats, new Set([rotor])), 2);
 assert.equal(seats[0].position[0], 0); assert.ok(seats[1].position[1] >= -.3); assert.deepEqual(seats[2].position, [.1, .2, 0]);
});

test('front glass moves all guessed seats together into the cabin', () => {
 const root = new THREE.Group(); root.add(box('body', [2, .2, 4], [0, -.1, 0]), box('windshield', [1.5, 1, 1], [0, .8, -1]));
 const seats = [{ id: 'driver', position: [0, .2, .8] }, { id: 'passenger', position: [.3, .2, 1.3] }];
 assert.equal(P.settleSeats(root, seats, new Set()), 2);
 assert.ok(Math.abs(seats[0].position[2] + 1) < 1e-9); assert.ok(Math.abs(seats[1].position[2] + .5) < 1e-9);
});

test('transparent headlights and absent glass do not count as a cabin', () => {
 const root = new THREE.Group(), body = box('body', [2, .2, 4], [0, -.1, 0]); root.add(body);
 const seat = [{ position: [0, .2, .8] }]; assert.equal(P.cabinOf(root, new Set()), null); assert.equal(P.settleSeats(root, seat, new Set()), 0);
 const lamp = box('headlight', [.3, .3, .2], [0, .4, -1.8]); lamp.material.transparent = true; lamp.material.opacity = .4; root.add(lamp);
 assert.equal(P.cabinOf(root, new Set()), null); assert.equal(P.settleSeats(root, seat, new Set()), 0); assert.deepEqual(seat[0].position, [0, .2, .8]);
});

test('a low roof limits the seat and replaces the generic warning', () => {
 const root = new THREE.Group(); root.add(box('body', [2, .2, 4], [0, -.1, 0]), box('window', [1.5, .5, 1.2], [0, .5, -1]), box('roof', [1.5, .1, 1.2], [0, .85, -1]));
 const seats = [{ id: 'driver', position: [0, .4, -1] }], result = {};
 P.settleSeats(root, seats, new Set(), result); assert.equal(seats[0].position[1], -.1); assert.equal(result.headOutside, true);
 const report = { found: [], check: [{ text: 'Es mucho más bajo que la referencia: quien maneja puede atravesar la carrocería.' }], missing: [], clash: [], optional: [] };
 R.reportSeatClearance(report, result.headOutside); assert.deepEqual(report.check.map((n) => n.text), ['Es bajo para una persona sentada: la cabeza asoma por el techo. Podés agrandarlo o dejarlo así.']);
});

test('a seat inside a tall cabin with enough headroom stays put', () => {
 const root = new THREE.Group(); root.add(box('body', [2, .2, 4], [0, -.1, 0]), box('window', [.1, 1, 1], [.8, 1, -1]), box('roof', [1.5, .1, 1.2], [0, 2, -1]));
 const seat = [{ id: 'driver', position: [0, .2, -1] }], result = {};
 assert.equal(P.settleSeats(root, seat, new Set(), result), 0); assert.deepEqual(seat[0].position, [0, .2, -1]); assert.equal(result.headOutside, undefined);
});

test('a cloth that hangs lower than the car is tall is a base when its name says so, and a hull is not', () => {
 const drape = (name) => { const root = car(); root.add(box(name, [6, 3, 8], [0, -1.4, 0])); return P.findBase(root).map((m) => m.name); };
 assert.deepEqual(drape('Fabric'), ['Fabric']); assert.deepEqual(drape('hull'), []); assert.deepEqual(drape('fabrication'), []);
});
