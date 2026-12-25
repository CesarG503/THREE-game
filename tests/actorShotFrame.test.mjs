import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, cacheDir: process.env.TEMP + '/actor-shot-frame-vite', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const THREE = await server.ssrLoadModule('three');
const { captureFrame, resolveFrame } = await server.ssrLoadModule('/src/client/camera/shotFrame.ts');
const { createDefaultActor, createDefaultShot, normalizeActor, offsetActorRoutes, findActorIssues } = await server.ssrLoadModule('/server/shared/actorContract.ts');
const { ActorShotDirector } = await server.ssrLoadModule('/src/client/camera/ActorShotDirector.ts');
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-8, `${a.toArray()} != ${b.toArray()}`);
const shotActor = (shot) => {
 const actor = createDefaultActor();
 actor.routines[0].points.push({ id: 'p', kind: 'world', pos: { x: 0, y: 0, z: 0 }, stop: true, actions: [{ id: 'a', type: 'shot', shot }] });
 return actor;
};

test('capture and resolve relative frames with rotation and scale', () => {
 const pose = { position: new THREE.Vector3(3, 4, 5), quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0.8, 0)), fov: 70 };
 const subject = { position: new THREE.Vector3(1, 2, -3), yaw: 1.2, scale: 2 };
 for (const anchor of ['world', 'actor', 'object']) {
  const frame = captureFrame(pose, anchor, subject);
  const resolved = resolveFrame(frame, subject);
  near(resolved.position, pose.position);
  near(resolved.target, new THREE.Vector3(0, 0, -1).applyQuaternion(pose.quaternion).add(pose.position));
  assert.equal(resolved.fov, 70);
  if (anchor !== 'world') {
   const moved = { ...subject, position: subject.position.clone().add(new THREE.Vector3(2, 0, 0)) };
   near(resolveFrame(frame, moved).position, pose.position.clone().add(new THREE.Vector3(2, 0, 0)));
   assert.equal(resolveFrame(frame, null), null);
  }
 }
});

test('normalization validates frames and leaves old shots untouched', () => {
 const old = createDefaultShot();
 let normalized = normalizeActor(shotActor(old)).routines[0].points[0].actions[0].shot;
 assert.equal('frame' in normalized, false);
 const frame = { anchor: 'world', pos: { x: 1, y: 2, z: 3 }, look: { x: 1, y: 2, z: 4 }, fov: 60 };
 for (const bad of [{ ...frame, fov: 101 }, { ...frame, pos: frame.look }, { ...frame, pos: { x: Infinity, y: 0, z: 0 } }]) {
  normalized = normalizeActor(shotActor({ ...old, view: 'frame', frame: bad })).routines[0].points[0].actions[0].shot;
  assert.equal('frame' in normalized, false);
 }
 const actor = normalizeActor(shotActor({ ...old, view: 'frame', frame: { ...frame, anchor: 'object' } }));
 assert.ok(findActorIssues(actor, { hasPlace: () => true, hasObject: () => false }).some(i => i.message.includes('objeto')));
});

test('world frames move with routes', () => {
 const frame = { anchor: 'world', pos: { x: 1, y: 2, z: 3 }, look: { x: 1, y: 2, z: 4 }, fov: 60 };
 const actor = shotActor({ ...createDefaultShot(), view: 'frame', frame });
 const moved = offsetActorRoutes(actor, { x: 5, y: 0, z: -2 });
 assert.deepEqual(moved.routines[0].points[0].actions[0].shot.frame.pos, { x: 6, y: 2, z: 1 });
 assert.equal(actor.routines[0].points[0].actions[0].shot.frame.pos.x, 1);
});

test('director keeps the selected position and lens', () => {
 const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
 const frame = { anchor: 'world', pos: { x: 2, y: 3, z: 4 }, look: { x: 0, y: 1, z: 0 }, fov: 72 };
 const actor = { position: new THREE.Vector3(), yaw: 0, height: 1.8, scale: 1, model: null };
 let rays = 0;
 const director = new ActorShotDirector({ sceneManager: { camera }, world: { castRay: () => { rays++; return { timeOfImpact: 0.1 }; } } });
 assert.equal(director.play({ ...createDefaultShot(), view: 'frame', transition: 'cut', frame }, { actor: () => actor, player: () => actor, object: () => null }, 3), true);
 assert.equal(director.update(0.1), true);
 near(camera.position, new THREE.Vector3(2, 3, 4));
 assert.equal(camera.fov, 72);
 assert.equal(rays, 0);
 director.dispose();
});
