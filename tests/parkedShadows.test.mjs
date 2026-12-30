import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as THREE from "three";
import { createServer } from "vite";
const server = await createServer({ configFile: false, cacheDir: "node_modules/.cache/vite-parked", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { ParkedShadows } = await server.ssrLoadModule("/src/client/vehicles/parkedShadows.ts"), { StillShadow } = await server.ssrLoadModule("/src/client/map/StillShadow.ts");
const car = () => { const root = new THREE.Group(), door = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); door.castShadow = true; root.add(door); return { root, door }; };
const wait = (p, list, n, each) => { for (let i = 0; i < n; i++) { each?.(i); p.update(list); } };
test("a parked vehicle is kept; moving it, opening a door or hiding a piece takes it out and later it returns under another name", () => {
	const p = new ParkedShadows(), a = car(), b = car(), list = [a.root, b.root]; wait(p, list, 5); assert.equal(p.shown.length, 0); wait(p, list, 40); assert.equal(p.shown.length, 2);
	for (const change of [() => { a.root.position.x += 0.01; }, () => { a.door.rotation.y += 0.2; }, () => { a.door.geometry = new THREE.SphereGeometry(); }, () => { a.door.visible = !a.door.visible; }]) { const name = p.version; change(); wait(p, list, 13); assert.deepEqual([...p.shown], [b.root]); wait(p, list, 40); assert.equal(p.shown.length, 2); assert.notEqual(p.version, name); }
});
test("what never stops is never kept, and what leaves is forgotten", () => {
	const p = new ParkedShadows(), a = car(), b = car(); wait(p, [a.root, b.root], 120, (i) => { a.door.rotation.x = Math.sin(i / 7); }); assert.deepEqual([...p.shown], [b.root]); p.update([a.root]); assert.equal(p.shown.length, 0); b.root.visible = false; wait(p, [b.root], 60); assert.equal(p.shown.length, 0);
});
test("everything is visible again after each shadow, even when drawing it fails, and the renderer is given back", () => {
	const light = new THREE.DirectionalLight(), a = car(), drawn = []; light.shadow.map = { depthTexture: { type: THREE.UnsignedIntType }, width: 8, height: 8 }; let fail = false;
	const render = (lights, root) => { light.shadow.updateMatrices(light); drawn.push([...root.children].filter((c) => c.visible).length); if (fail) throw new Error("x"); };
	const gl = new Proxy({}, { get: (_, k) => typeof k === "string" && k === k.toUpperCase() ? 1 : () => {} }), renderer = { shadowMap: { render, type: THREE.PCFShadowMap }, getContext: () => gl, properties: { get: () => ({ __webglFramebuffer: {} }) }, initRenderTarget() {} };
	const s = new StillShadow(renderer, light, new THREE.PerspectiveCamera(), () => ({ shown: [], version: 0 }), () => ({ shown: [a.root], version: "a" })), scene = { children: [a.root, car().root] };
	renderer.shadowMap.render([light], scene); assert.deepEqual(drawn, [1, 1]); assert.equal(a.root.visible, true); assert.equal(s.redrawn, 1);
	renderer.shadowMap.render([light], scene); assert.deepEqual(drawn, [1, 1, 1]); assert.equal(s.redrawn, 1); fail = true; assert.throws(() => renderer.shadowMap.render([light], scene)); assert.equal(a.root.visible, true);
	s.dispose(); assert.equal(renderer.shadowMap.render, render);
});
test("a vehicle is shown when all of it is ready, the closest first, and the one being ridden always", async () => {
	const { VehicleShaders } = await server.ssrLoadModule("/src/client/vehicles/vehicleShaders.ts"), held = new Set(), scene = new THREE.Scene(), shaders = new VehicleShaders(scene, new THREE.MeshBasicMaterial(), held), camera = new THREE.PerspectiveCamera(), order = [], programs = new Map(); let ready = false;
	const make = (x) => { const g = new THREE.Group(); g.position.x = x; g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); scene.add(g); return g; }, far = make(60), near = make(5), away = make(400), list = [far, near, away];
	const renderer = { properties: { get: (m) => ({ currentProgram: programs.get(m) }) }, compile(one) { const s = new Set(); one.traverse((o) => { if (o.parent) order.push(o.parent); programs.set(o.material, { isReady: () => ready, getUniforms() {} }); s.add(o.material); }); return s; }, initTexture() {} };
	shaders.before(list); assert.deepEqual([held.has(near), held.has(far), held.has(away)], [true, true, true]); shaders.before(list, near); assert.equal(held.has(near), false);
	held.add(near); shaders.drew(renderer, camera, list); assert.equal(held.has(near), true); ready = true; let nearAt = 0, farAt = 0; for (let i = 1; i < 40; i++) { shaders.drew(renderer, camera, list); if (!nearAt && !held.has(near)) nearAt = i; if (!farAt && !held.has(far)) farAt = i; }
	assert.ok(nearAt > 0 && nearAt < farAt, `${nearAt} ${farAt}`); assert.deepEqual(order.filter((o) => o === near || o === far), [near, near, far, far]); assert.equal(held.size, 0); shaders.dispose();
});
test("what is already made does not cost a picture each, and nobody is shown while the last shader is still being made", async () => {
	const { VehicleShaders } = await server.ssrLoadModule("/src/client/vehicles/vehicleShaders.ts"), held = new Set(), scene = new THREE.Scene(), shaders = new VehicleShaders(scene, new THREE.MeshBasicMaterial(), held), camera = new THREE.PerspectiveCamera(), of = new Map(), info = { programs: [] }; let ready = true, shared = null, sent = 0, most = 0, now = 0;
	const program = () => { const p = { isReady: () => ready, getUniforms() {} }; info.programs.push(p); return p; }, texture = (size) => Object.assign(new THREE.Texture({ width: size, height: size }), { needsUpdate: true }), known = new Map();
	const garage = Array.from({ length: 40 }, (_, i) => { const g = new THREE.Group(); g.position.x = i; for (let k = 0; k < 10; k++) g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: texture(256) }))); scene.add(g); return g; });
	const renderer = { info, properties: { get: (o) => o.isTexture ? known.get(o) ?? {} : { currentProgram: of.get(o) } }, compile(one) { const s = new Set(); one.traverse((o) => { of.set(o.material, o.material.isMeshStandardMaterial ? shared ??= program() : program()); s.add(o.material); }); return s; }, initTexture(t) { sent += t.image.width ** 2; known.set(t, { __webglTexture: 1, __version: t.version }); } };
	const real = performance.now; performance.now = () => now; let pictures = 0; try {
		shaders.before(garage); assert.equal(held.size, 40); while (held.size && pictures < 5000) { sent = 0; now += 16; shaders.drew(renderer, camera, garage); most = Math.max(most, sent); pictures++; }
		assert.ok(pictures < 60, `${pictures} pictures`); assert.ok(most <= 1024 * 1024 + 256 * 256, `${most} pixels`);
		const late = new THREE.Group(); late.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); scene.add(late); shared = null; ready = false; for (let i = 0; i < 9; i++) { now += 16; shaders.drew(renderer, camera, [late]); } assert.equal(held.has(late), true, "still being made");
		ready = true; for (let i = 0; i < 3; i++) { now += 16; shaders.drew(renderer, camera, [late]); } assert.equal(held.has(late), false);
	} finally { performance.now = real; } shaders.dispose();
});
test("the loading screen waits for the vehicle beside the player and not for one that failed or is away, and its shader outlives the model", async () => {
	const { VehicleShaders } = await server.ssrLoadModule("/src/client/vehicles/vehicleShaders.ts"), scene = new THREE.Scene(), shaders = new VehicleShaders(scene, new THREE.MeshBasicMaterial()), at = new THREE.Vector3(), camera = new THREE.PerspectiveCamera(), of = new Map(), info = { programs: [] };
	const vehicle = (x) => Object.assign(new THREE.Group(), { model: null, userData: { logicProperties: { vehicle: { look: { kind: "glb" } } } } }), near = vehicle(4), away = vehicle(90), broken = vehicle(6); near.position.x = 4; away.position.x = 90; broken.position.x = 6; broken.userData.vehicleError = "x"; scene.add(near, away, broken);
	assert.equal(shaders.busy(at, [away, broken], 40), false); assert.equal(shaders.busy(at, [near], 40), true, "still loading");
	const renderer = { info, properties: { get: (o) => ({ currentProgram: of.get(o) }) }, compile(one) { const s = new Set(); one.traverse((o) => { const p = { isReady: () => true, getUniforms() {}, usedTimes: 1 }; info.programs.push(p); of.set(o.material, p); s.add(o.material); }); return s; }, initTexture() {} };
	near.model = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); near.add(near.model); shaders.before([near]); assert.equal(shaders.busy(at, [near], 40), true, "being prepared");
	for (let i = 0; i < 20; i++) shaders.drew(renderer, camera, [near]); assert.equal(shaders.busy(at, [near], 40), false); const program = of.get(near.model.material); assert.equal(program.usedTimes, 2); shaders.dispose(); assert.equal(program.usedTimes, 1);
});
test("behind the loading screen the driver makes several shaders at a time, and nobody is shown before its own are ready", async () => {
	const { VehicleShaders } = await server.ssrLoadModule("/src/client/vehicles/vehicleShaders.ts"), of = new Map(), camera = new THREE.PerspectiveCamera(); let ready = false;
	const run = (rush) => { const held = new Set(), scene = new THREE.Scene(), shaders = new VehicleShaders(scene, new THREE.MeshBasicMaterial(), held), info = { programs: [] }; shaders.rush = rush; ready = false;
		const garage = Array.from({ length: 12 }, (_, i) => { const g = new THREE.Group(); g.position.x = i; g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); scene.add(g); return g; });
		const renderer = { info, properties: { get: (o) => ({ currentProgram: of.get(o) }) }, compile(one) { const s = new Set(); one.traverse((o) => { const p = { isReady: () => ready, getUniforms() {} }; info.programs.push(p); of.set(o.material, p); s.add(o.material); }); return s; }, initTexture() {} };
		const real = performance.now; performance.now = () => 1000; try { for (let i = 0; i < 5; i++) shaders.drew(renderer, camera, garage); const asked = info.programs.length, waiting = held.size; ready = true; for (let i = 0; i < 40; i++) shaders.drew(renderer, camera, garage); return [asked, waiting, held.size]; } finally { performance.now = real; shaders.dispose(); } };
	assert.deepEqual(run(false), [1, 12, 0]); assert.deepEqual(run(true), [6, 12, 0]);
});
test("a model that leaves before its turn is not sent to the card, and freeing one takes its lines along", async () => {
	const { VehicleShaders } = await server.ssrLoadModule("/src/client/vehicles/vehicleShaders.ts"), { freeModel } = await server.ssrLoadModule("/src/client/vehicles/VehicleModel.ts"), scene = new THREE.Scene(), held = new Set(), shaders = new VehicleShaders(scene, new THREE.MeshBasicMaterial(), held), sent = [], of = new Map();
	const vehicle = Object.assign(new THREE.Group(), { model: null, userData: { logicProperties: { vehicle: { look: { kind: "glb" } } } } }), give = () => { const map = new THREE.Texture({ width: 4, height: 4 }), m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map })); vehicle.model = m; vehicle.add(m); return map; }; scene.add(vehicle);
	const renderer = { properties: { get: (o) => ({ currentProgram: of.get(o) }) }, compile(one) { const s = new Set(); one.traverse((o) => { of.set(o.material, { isReady: () => true, getUniforms() {} }); s.add(o.material); }); return s; }, initTexture: (t) => sent.push(t) }, camera = new THREE.PerspectiveCamera();
	const gone = give(); shaders.before([vehicle]); assert.equal(held.has(vehicle), true); vehicle.model.removeFromParent(); vehicle.model = null; for (let i = 0; i < 10; i++) shaders.drew(renderer, camera, [vehicle]); assert.equal(sent.includes(gone), false); assert.equal(held.size, 0);
	const back = give(); for (let i = 0; i < 10; i++) shaders.drew(renderer, camera, [vehicle]); assert.equal(sent.includes(back), true); assert.equal(held.size, 0); shaders.dispose();
	const root = new THREE.Group(), line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial()); let freed = 0; root.add(line); for (const x of [line.geometry, line.material]) x.addEventListener("dispose", () => freed++); freeModel(root); assert.equal(freed, 2);
});
