import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, VehicleMotions, VehicleChainPath, motionState, model, templates;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); ({ VehicleMotions, VehicleChainPath, motionState } = await server.ssrLoadModule('/src/client/vehicles/vehicleMotions.ts')); model = await server.ssrLoadModule('/src/client/vehicles/VehicleModel.ts'); templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts'); });
after(() => server.close());
const state = { speed: 2, maxSpeed: 10, grounded: true, ridden: true };
const pose = (once = false, style = 'smooth') => ({ id: 'step', when: 'walk', speed: 1, once, play: { kind: 'poses', duration: 2, style, keys: [{ t: 0, joints: { leg: { r: [0, 0, 0] } } }, { t: 1, joints: { leg: { r: [90, 0, 0] } } }] } });
test('poses loop from rest independently and stop at the last key once', () => {
  const a = new THREE.Group(), b = new THREE.Group(), one = new VehicleMotions([pose()], new Map([['leg', a]])), two = new VehicleMotions([pose(true)], new Map([['leg', b]]));
  one.animate(1, state); assert.ok(Math.abs(a.rotation.x - Math.PI / 2) < 1e-8); assert.equal(b.rotation.x, 0);
  one.animate(1, state); assert.ok(Math.abs(a.rotation.x) < 1e-12);
  two.animate(3, state); assert.ok(Math.abs(b.rotation.x - Math.PI / 2) < 1e-8);
});
test('run threshold uses hysteresis', () => { assert.equal(motionState({ ...state, speed: 4.5 }), 'run'); assert.equal(motionState({ ...state, speed: 4.2, previous: 'run' }), 'run'); assert.equal(motionState({ ...state, speed: 4.2, previous: 'walk' }), 'walk'); });

test('clips keep vertical root motion, own mixers, report missing clips and dispose', () => {
  const clip = new THREE.AnimationClip('walk', 2, [new THREE.VectorKeyframeTrack('Rig.position', [0, 2], [1, 0, 2, 5, 4, 8])]);
  const setup = () => { const root = new THREE.Group(), rig = new THREE.Group(); rig.name = 'Rig'; rig.position.set(1, 0, 2); root.add(rig); const controller = new VehicleMotions([{ id: 'go', when: 'walk', speed: 1, play: { kind: 'clip', clip: 'walk' } }, { id: 'missing', when: 'run', speed: 1, play: { kind: 'clip', clip: 'absent' } }], new Map(), root, [clip]); return { root, rig, controller }; };
  const a = setup(), b = setup(); a.controller.animate(0.5, state); assert.equal(a.rig.position.x, 1); assert.equal(a.rig.position.z, 2); assert.ok(a.rig.position.y > 0); assert.equal(b.rig.position.y, 0);
  assert.equal(a.controller.problems().length, 1); a.controller.dispose(); assert.equal(a.rig.position.y, 0);
});

test('segments follow the travelled curve and reset after teleport', () => {
  const root = new THREE.Group(), body = new THREE.Group(), segment = new THREE.Group(); root.add(body); body.add(segment);
  const chain = new VehicleChainPath({ segments: [{ id: 'tail', at: 2 }], sway: 0, wave: 1 }, root, new Map([['tail', segment]]));
  const radius = 8; for (let i = 0; i <= 120; i++) { const angle = i * 0.01; root.position.set(radius * (1 - Math.cos(angle)), 0, -radius * Math.sin(angle)); root.rotation.y = -angle; chain.update(0.02, 4); }
  const targetAngle = 1.2 - 2 / radius, expected = new THREE.Vector3(radius * (1 - Math.cos(targetAngle)), 0, -radius * Math.sin(targetAngle));
  assert.ok(segment.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 0.1);
  root.position.set(100, 0, 100); root.rotation.y = 0; chain.update(0.02, 4); assert.ok(segment.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(100, 0, 102)) < 0.01);
});

test('joint anchor returns its change in vehicle space', () => {
  const def = structuredClone(templates.freshVehicle('buggy').definition); def.joints = [{ id: 'jaw', pivot: [0, 0, 0] }]; def.motions = [pose(true)]; def.motions[0].play.keys.forEach(key => { key.joints.jaw = key.joints.leg; delete key.joints.leg; });
  const car = model.createVehicleModel({ x: def.size[0], y: def.size[1], z: def.size[2] }, def), out = new THREE.Matrix4();
  assert.equal(car.anchorMatrix('jaw', out), true); assert.deepEqual(out.elements, new THREE.Matrix4().elements);
  car.animate(1, state); assert.equal(car.anchorMatrix('jaw', out), true); const expected = new THREE.Matrix4().makeRotationX(Math.PI / 2); assert.ok(out.elements.every((n, i) => Math.abs(n - expected.elements[i]) < 1e-8)); assert.equal(car.anchorMatrix('missing', out), false);
});

test('wave changes private vertices and restores geometry on dispose', () => {
  const root = new THREE.Group(), shared = new THREE.PlaneGeometry(2, 2, 8, 8), a = new THREE.Mesh(shared), b = new THREE.Mesh(shared); root.add(a); const baseline = Array.from(shared.getAttribute('position').array);
  const motion = { id: 'cloth', when: 'walk', speed: 1, play: { kind: 'wave', height: 0.2, length: 1 } }, controller = new VehicleMotions([motion], new Map(), undefined, [], root);
  controller.animate(0.4, state); assert.notEqual(a.geometry, b.geometry); assert.notDeepEqual(Array.from(a.geometry.getAttribute('position').array), baseline); assert.deepEqual(Array.from(b.geometry.getAttribute('position').array), baseline);
  controller.dispose(); assert.equal(a.geometry, shared);
});
test('large waves use a private shader material', () => {
  const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4, 70, 70), new THREE.MeshStandardMaterial()); root.add(mesh); const geometry = mesh.geometry, material = mesh.material;
  const controller = new VehicleMotions([{ id: 'cloth', when: 'walk', speed: 1, play: { kind: 'wave', height: 0.2, length: 1 } }], new Map(), undefined, [], root);
  controller.animate(0.4, state); assert.equal(mesh.geometry, geometry); assert.notEqual(mesh.material, material); const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '' }; mesh.material.onBeforeCompile(shader, {}); assert.ok(shader.vertexShader.includes('vehicleWaveHeight')); const alternate = new THREE.MeshBasicMaterial(); mesh.material = alternate; controller.animate(0.1, state); assert.notEqual(mesh.material, alternate); controller.dispose(); assert.equal(mesh.material, alternate);
});

test('GLB clips are per vehicle and do not override a joint', async () => {
  const source = new THREE.Group(), rig = new THREE.Group(), flap = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); rig.name = 'Rig'; flap.name = 'Flap'; source.add(rig, flap);
  source.animations = [new THREE.AnimationClip('walk', 2, [new THREE.VectorKeyframeTrack('Rig.position', [0, 2], [0, 0, 0, 4, 2, 6]), new THREE.QuaternionKeyframeTrack('Flap.quaternion', [0, 2], [0, 0, 0, 1, 0, 0, 1, 0])])];
  const look = { kind: 'glb', path: '/motion-unit.glb', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }; model.rememberModel(look, source);
  const def = structuredClone(templates.freshVehicle('buggy').definition); Object.assign(def, { look, wheels: [], links: [], doors: [], rotors: [], joints: [{ id: 'wing', node: '1:Flap', pivot: [0, 0, 0] }], motions: [{ id: 'clip', when: 'walk', speed: 1, play: { kind: 'clip', clip: 'walk' } }] });
  const create = async () => { const v = model.createVehicleModel({ x: def.size[0], y: def.size[1], z: def.size[2] }, def); await new Promise((resolve, reject) => { v.onLoad = e => e ? reject(Error(e)) : resolve(); }); return v; };
  const a = await create(), b = await create(); a.animate(0.5, state); const arig = a.model.getObjectByName('Rig'), brig = b.model.getObjectByName('Rig'), aflap = a.model.getObjectByName('Flap');
  assert.equal(arig.position.x, 0); assert.equal(arig.position.z, 0); assert.ok(arig.position.y > 0); assert.equal(brig.position.y, 0); assert.equal(aflap.quaternion.z, 0); assert.deepEqual(a.motionProblems(), []);
  const out = new THREE.Matrix4(); assert.equal(a.anchorMatrix('node:0:Rig', out), true); assert.ok(out.elements[13] > 0);
  a.setDefinition({ ...def, wheels: [...def.wheels] }); assert.equal(a.anchorMatrix('wing', out), true); a.animate(0.5, state); assert.equal(a.anchorMatrix('node:0:Rig', out), true); assert.ok(out.elements[13] > 0);
});

test('segments retrace a curve while reversing', () => {
  const root = new THREE.Group(), body = new THREE.Group(), segment = new THREE.Group(); root.add(body); body.add(segment);
  const chain = new VehicleChainPath({ segments: [{ id: 'tail', at: 2 }], sway: 0, wave: 1 }, root, new Map([['tail', segment]]));
  const radius = 8, move = angle => { root.position.set(radius * (1 - Math.cos(angle)), 0, -radius * Math.sin(angle)); root.rotation.y = -angle; chain.update(0.02, 4); };
  for (let i = 0; i <= 120; i++) move(i * 0.01); for (let i = 119; i >= 90; i--) move(i * 0.01);
  const angle = 0.9 - 2 / radius, expected = new THREE.Vector3(radius * (1 - Math.cos(angle)), 0, -radius * Math.sin(angle)); assert.ok(segment.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 0.1);
});

test('all styles use the shared easing and stop motion holds frames', async () => {
  const { styleEase, resolveStyleParams } = await server.ssrLoadModule('/src/client/character/emotes/EmoteStyles.ts');
  for (const style of ['smooth', 'cartoon', 'elastic', 'heavy', 'stopmotion']) {
    const node = new THREE.Group(), controller = new VehicleMotions([pose(false, style)], new Map([['leg', node]])); controller.animate(0.31, state);
    const t = style === 'stopmotion' ? Math.floor(0.31 * resolveStyleParams().fps) / resolveStyleParams().fps : 0.31;
    assert.ok(Math.abs(node.rotation.x - Math.PI / 2 * styleEase(style, t)) < 1e-8, style);
  }
});
test('a GLB bone is posed from rest and has an anchor', async () => {
  const source = new THREE.Group(), bone = new THREE.Bone(); bone.name = 'Bone'; bone.position.x = 0.4; source.add(bone); const look = { kind: 'glb', path: '/bone-unit.glb', rotation: [0, 0, 0], scale: 1, offset: [0, 0, 0], hidden: [], tints: {} }; model.rememberModel(look, source);
  const def = structuredClone(templates.freshVehicle('buggy').definition); Object.assign(def, { look, wheels: [], links: [], doors: [], rotors: [], joints: [{ id: 'leg', node: '0:Bone', pivot: [0.4, 0, 0] }], motions: [pose(true)] });
  const v = model.createVehicleModel({ x: def.size[0], y: def.size[1], z: def.size[2] }, def); await new Promise((resolve, reject) => { v.onLoad = e => e ? reject(Error(e)) : resolve(); }); v.animate(1, state);
  assert.ok(Math.abs(v.model.getObjectByName('Bone').rotation.x - Math.PI / 2) < 1e-8); const out = new THREE.Matrix4(); assert.equal(v.anchorMatrix('leg', out), true); assert.notDeepEqual(out.elements, new THREE.Matrix4().elements);
});
test('chain seeds scaled segments against an injected ground height', () => {
  const root = new THREE.Group(), body = new THREE.Group(), segment = new THREE.Group(); root.scale.setScalar(2); root.add(body); body.add(segment);
  const chain = new VehicleChainPath({ segments: [{ id: 'tail', at: 2 }], sway: 0, wave: 1 }, root, new Map([['tail', segment]]), () => 3); chain.update(0, 0);
  const p = segment.getWorldPosition(new THREE.Vector3()); assert.ok(Math.abs(p.z - 4) < 0.01); assert.ok(Math.abs(p.y - 3) < 0.01);
});

test('clips crossfade between states over a quarter second', () => {
  const root = new THREE.Group(), holder = new THREE.Group(), part = new THREE.Group(); part.name = 'Part'; root.add(holder); holder.add(part);
  const clip = (name, value) => new THREE.AnimationClip(name, 2, [new THREE.VectorKeyframeTrack('Part.position', [0, 2], [0, value, 0, 0, value, 0])]);
  const moves = ['walk', 'idle'].map(name => ({ id: name, when: name, speed: 1, play: { kind: 'clip', clip: name } }));
  const controller = new VehicleMotions(moves, new Map(), root, [clip('walk', 4), clip('idle', 0)]); controller.animate(0.25, state); assert.ok(Math.abs(part.position.y - 4) < 1e-8);
  controller.animate(0.125, { ...state, speed: 0 }); assert.ok(Math.abs(part.position.y - 2) < 0.01); controller.animate(0.125, { ...state, speed: 0 }); assert.ok(Math.abs(part.position.y) < 0.01);
});
test('a definition without motion features adds no frame callback', () => {
  const def = structuredClone(templates.freshVehicle('buggy').definition), visual = model.createVehicleModel({ x: def.size[0], y: def.size[1], z: def.size[2] }, def); assert.equal(visual.animate, undefined); assert.deepEqual(visual.motionProblems(), []);
});

test('visibility, distance, parked sleep and distant update rate', async () => {
  const { VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts'); const car = new THREE.Group(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200); camera.updateProjectionMatrix();
  let calls = 0; car.animate = () => calls++; car.userData = { vehicleDriver: 'remote', vehicleMotion: { speed: 2, verticalSpeed: 0 }, logicProperties: { vehicle: templates.freshVehicle('buggy').definition }, visualRestOnly: true };
  const system = Object.assign(Object.create(VehicleSystem.prototype), { mounted: null, game: { sceneManager: { camera } } }); Object.defineProperty(system, 'bikes', { value: [car] });
  car.position.set(0, 0, -20); system.updateVisualMotions(0.016); assert.equal(calls, 1);
  car.position.z = -50; for (let i = 0; i < 4; i++) system.updateVisualMotions(0.016); assert.equal(calls, 1); system.updateVisualMotions(0.016); assert.equal(calls, 2);
  car.position.z = -91; system.updateVisualMotions(0.2); assert.equal(calls, 2);
  car.position.set(0, 0, 20); system.updateVisualMotions(0.2); assert.equal(calls, 2); car.userData.visualChain = true; system.updateVisualMotions(0.2); assert.equal(calls, 3);
  car.userData.visualChain = false; car.userData.vehicleDriver = undefined; car.userData.visualMotionSleep = 0.25; car.position.z = -20; system.updateVisualMotions(0.016); assert.equal(calls, 3);
});
test('state fallbacks and jump landing transition remain stable', async () => {
  const { selectMotion } = await server.ssrLoadModule('/src/client/vehicles/vehicleMotions.ts');
  const walk = { ...pose(), when: 'walk' }, fly = { ...pose(), id: 'fly', when: 'fly' }, idle = { ...pose(), id: 'idle', when: 'idle' };
  assert.equal(selectMotion([walk], 'run'), walk); assert.equal(selectMotion([fly], 'glide'), fly); assert.equal(selectMotion([idle], 'parked'), idle);
  assert.equal(motionState({ ...state, grounded: false, jumped: true }), 'jump'); assert.equal(motionState({ ...state, grounded: false, previous: 'jump', jumped: false }), 'jump'); assert.equal(motionState({ ...state, grounded: true, previous: 'jump' }), 'land');
});

test('GLB loading retains clips from the file', async () => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'); globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onloadend?.(); }); } };
  const root = new THREE.Group(), node = new THREE.Group(); node.name = 'root'; root.add(node); const clip = new THREE.AnimationClip('paso', 1, [new THREE.VectorKeyframeTrack('root.position', [0, 1], [0, 0, 0, 1, 2, 3])]);
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] }), loaded = await model.readVehicleFile(bytes); assert.equal(loaded.animations.length, 1); assert.equal(loaded.animations[0].name, 'paso');
});
test('a creature that someone else rides up a slope walks, and only flies when its driver says it left the ground', async () => {
  const { VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts'); const definition = templates.freshVehicle('buggy').definition, horse = new THREE.Group(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200); let seen;
  horse.position.z = -10; horse.animate = (dt, state) => { seen = state; }; horse.userData = { uuid: 'horse', originalScale: { x: definition.size[0], y: definition.size[1], z: definition.size[2] }, logicProperties: { vehicle: definition, maxSpeed: 20, maxConsumableUse: 60, consumableUse: 60 } };
  const receiver = Object.assign(Object.create(VehicleSystem.prototype), { game: { networkManager: { remotePlayers: new Map([['other', { state: { motorbike: null } }]]) }, sceneManager: { camera }, character: { getPosition: () => new THREE.Vector3() } }, mounted: null, seat: null,
    body: { receive() {} }, durability: { receive() {} }, boost: { receive() {} }, coasting: new Map(), recoverySensors: new WeakMap(), remoteMotionSamples: new WeakMap(), networkGravityFrame: () => new THREE.Quaternion(), applyRemoteTransform() {}, poseRemoteWheels() {}, endBikeTracks() {}, wheeled: { craft: () => null } });
  Object.defineProperty(receiver, 'bikes', { value: [horse] });
  const packet = { uuid: 'horse', seat: 'driver', position: { x: 0, y: 0, z: 0 }, yaw: 0, fuel: 30, speed: 10, verticalSpeed: 2.6, steering: 0, lean: 0, riderLean: 0, seatHeight: 1, seatOffsetZ: 0 };
  const as = (surfaceSupported) => { receiver.receiveSeat('other', { ...packet, surfaceSupported }); receiver.syncRemote(0.016); receiver.updateVisualMotions(0.016); return seen.grounded; };
  assert.equal(as(true), true); assert.equal(as(false), false); assert.equal(as(undefined), false, 'a game that does not say it is still read by its height');
});
