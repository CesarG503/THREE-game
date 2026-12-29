import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const THREE = await server.ssrLoadModule('three');
const { ActorShotDirector } = await server.ssrLoadModule('/src/client/camera/ActorShotDirector.ts');
const shot = (view = 'actor', transition = 'smooth') => ({ view, transition, seconds: 2, objectId: '', emoteId: null, eye: { up: 0, forward: 0 } });
function setup(world) {
 const camera = new THREE.PerspectiveCamera(70, 1.5); camera.position.set(4, 2, 5);
 const game = { sceneManager: { camera }, character: { isDead: false }, world };
 const actor = { position: new THREE.Vector3(), yaw: 0, height: 2, scale: 1, model: new THREE.Group() };
 const player = { position: new THREE.Vector3(0, 0, 4), yaw: Math.PI, height: 2, model: new THREE.Group() };
 const subjects = { actor: () => actor, player: () => player, object: () => null };
 return { camera, game, actor, player, subjects, director: new ActorShotDirector(game) };
}
function normal(camera, x = 4) { camera.position.set(x, 2, 5); camera.quaternion.identity(); camera.fov = 75; }
for (const fps of [30, 144]) test(`continuous entry and exit at ${fps} Hz, returning to current pose`, () => {
 const { camera, subjects, director } = setup();
 assert.ok(director.play(shot(), subjects, 2)); let previous = camera.position.clone(); let maximum = 0;
 for (let i = 0; i < fps * 2; i++) { normal(camera, 4); director.update(1 / fps); maximum = Math.max(maximum, camera.position.distanceTo(previous)); previous.copy(camera.position); }
 assert.ok(maximum < (fps === 30 ? 0.8 : 0.2), `largest step ${maximum}`);
 normal(camera, 9); assert.equal(director.update(1 / fps), false); assert.equal(camera.position.x, 9); assert.equal(camera.fov, 75);
});
test('replacement blends from visible shot without ending it', () => {
 const { camera, subjects, director } = setup(); let ends = 0; director.onEnd = () => ends++;
 director.play(shot(), subjects, null); normal(camera); director.update(1); const before = camera.position.clone();
 director.play(shot('player'), subjects, null); normal(camera); director.update(1 / 144);
 assert.ok(camera.position.distanceTo(before) < 0.1); assert.equal(ends, 0);
 director.stop(); director.stop(); normal(camera); director.update(1); assert.equal(ends, 1);
});
test('wall pulls the camera in and ignores the first half metre', () => {
 const calls = []; const { camera, subjects, director } = setup({ castRay(ray, max) { calls.push({ ray, max }); return { timeOfImpact: 0.5 }; } });
 director.play(shot('actor', 'cut'), subjects, null); director.update(0.1);
 assert.ok(calls.length >= 1); assert.ok(camera.position.distanceTo(new THREE.Vector3(0, 1.45, 0)) < 1.1);
});
test('POV eyes, target and render visibility are restored', () => {
 const { camera, actor, player, subjects, director } = setup();
 director.play(shot('actor_pov', 'cut'), subjects, null); director.update(0.1);
 assert.ok(camera.position.distanceTo(ActorShotDirector.eyes(actor, { up: 0, forward: 0 })) < 1e-8);
 const direction = new THREE.Vector3(); camera.getWorldDirection(direction);
 assert.ok(direction.dot(player.position.clone().add(new THREE.Vector3(0, 1.5, 0)).sub(camera.position).normalize()) > 0.999);
 director.beforeRender(); assert.equal(actor.model.visible, false); director.afterRender(); assert.equal(actor.model.visible, true);
 normal(camera); director.cancel(); assert.equal(camera.fov, 75); assert.equal(actor.model.visible, true);
});
test('loss and camera takeovers end once', () => {
 for (const mode of ['lost', 'dead', 'logic', 'death']) {
  const { camera, game, subjects, director } = setup(); let reason; director.onEnd = value => reason = value;
  director.play(shot('actor_pov', 'cut'), subjects, null); director.update(0.1); director.beforeRender(); normal(camera);
  if (mode === 'lost') subjects.actor = () => null;
  if (mode === 'dead') game.character.isDead = true;
  if (mode === 'logic') game.logicCameraSystem = { isViewingLogicCamera: true };
  if (mode === 'death') game.deathManager = { isDeathCameraActive: true };
  assert.equal(director.update(0.1), false); assert.equal(reason, mode === 'lost' ? 'lost' : 'cancelled'); assert.equal(camera.fov, 75); director.dispose();
 }
});
test.after(async () => { await server.close(); });

test('eyes behind a partition frame the object instead of the partition, and keep that side', () => {
 // A wall on the plane z = 2 between the character and the screen at z = 4.
 const castRay = (ray, max) => { const t = (2 - ray.origin.z) / ray.dir.z; return t > 0 && t <= max ? { timeOfImpact: t } : null; };
 const { camera, subjects, director } = setup({ castRay }); const screen = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.05)); screen.position.set(0, 1.4, 4); screen.updateMatrixWorld(true); subjects.object = () => screen;
 director.play({ ...shot('actor_pov', 'cut'), objectId: 's' }, subjects, null); normal(camera); director.update(0.1);
 assert.ok(camera.position.z > 2, `camera at ${camera.position.toArray()}`); const first = camera.position.clone();
 const middle = screen.position.clone().project(camera); assert.ok(Math.abs(middle.x) < 0.2 && Math.abs(middle.y) < 0.2);
 normal(camera); director.update(0.1); assert.ok(camera.position.distanceTo(first) < 1e-6);
});
