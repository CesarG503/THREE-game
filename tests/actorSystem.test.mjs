import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const ctx = new Proxy({}, { get: (_, key) => key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {} });
globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => ctx, toDataURL: () => '' }), getElementById: () => null };
globalThis.document.createElementNS = () => ({ addEventListener() {}, removeEventListener() {}, set src(value) {} });
// Rapier reads its clock from window.performance when a window exists.
globalThis.window ??= { performance: globalThis.performance, location: { pathname: '/' }, addEventListener() {}, removeEventListener() {} };

let server, THREE, RAPIER, ActorSystem, createDefaultActor;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
  THREE = await server.ssrLoadModule('three');
  RAPIER = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default; await RAPIER.init();
  ({ ActorSystem } = await server.ssrLoadModule('/src/client/actors/ActorSystem.ts'));
  ({ createDefaultActor } = await server.ssrLoadModule('/server/shared/actorContract.ts'));
});
after(() => server.close());

const point = (id, x, z, actions = [], more = {}) => ({ id, kind: 'world', pos: { x, y: 0, z }, stop: true, actions, ...more });
function stage({ floor = true } = {}) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), scene = new THREE.Scene(), signals = [];
  if (floor) world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.1, 20).setTranslation(0, -0.1, 0));
  const game = { sceneManager: { scene }, world, gameMode: 'editor', emitSignal: (id) => signals.push(id) };
  const system = new ActorSystem(game);
  const add = (uuid, at, points, more = {}) => {
    const definition = { ...createDefaultActor(), gait: 'walk', speed: 2, ...more };
    definition.routines[0].mode = 'once'; definition.routines[0].points = points;
    const object = new THREE.Object3D(); object.position.set(...at);
    object.userData = { uuid, mapObjectType: 'viper_actor', logicProperties: { actor: definition } };
    scene.add(object); return object;
  };
  const run = (seconds, each) => { for (let i = 0; i < seconds * 30; i++) { system.update(1 / 30); world.step(); each?.(); } };
  return { world, scene, signals, game, system, add, run };
}

test('preview runs for real, keeps the map data and never sends signals', () => {
  const s = stage(); const object = s.add('a', [0, 0, 0], [point('p', 3, 0, [{ id: 's', type: 'signal', signal: 'hola' }])]);
  const saved = JSON.stringify(object.userData), bodies = s.world.bodies.len();
  assert.equal(s.system.startPreview('a'), true); s.run(3);
  assert.ok(s.system.getBody('a').position.x > 2.9);
  assert.deepEqual(s.signals, []); assert.ok(s.system.previewState.log.some((x) => x.level === 'signal'));
  s.system.stopPreview();
  assert.equal(JSON.stringify(object.userData), saved); assert.equal(s.system.getBody('a').position.x, 0);
  s.game.gameMode = 'play'; s.run(3); assert.deepEqual(s.signals, ['hola']);
  s.system.dispose(); assert.equal(s.world.bodies.len(), bodies);
});

test('pausing holds the actor and resuming continues from there', () => {
  const s = stage(); s.add('a', [0, 0, 0], [point('p', 5, 0)]);
  s.system.startPreview('a'); s.run(1); s.system.pausePreview();
  const x = s.system.getBody('a').position.x; assert.ok(x > 1 && x < 3);
  s.run(1); assert.equal(s.system.getBody('a').position.x, x);
  s.system.resumePreview(); s.run(2); assert.ok(s.system.getBody('a').position.x > 4.9, `x=${s.system.getBody('a').position.x} ${s.system.previewState.label}`);
  s.system.dispose();
});

test('an actor waits for the floor instead of falling through it, and stays put while editing', () => {
  const s = stage({ floor: false }); s.add('a', [0, 0, 0], [point('p', 3, 0)]);
  s.run(2); assert.equal(s.system.getBody('a').position.y, 0);
  s.system.startPreview('a'); s.run(4);
  assert.equal(s.system.getBody('a').position.y, 0); assert.equal(s.system.previewState.label, 'Sin suelo debajo');
  s.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.1, 20).setTranslation(0, -0.1, 0));
  s.run(3); assert.ok(s.system.getBody('a').position.x > 2.9); assert.ok(Math.abs(s.system.getBody('a').position.y) < 0.1);
  s.system.dispose();
});

test('a wall stops the actor, says so, and it is never crossed or skipped', () => {
  const s = stage(); s.world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 3, 20).setTranslation(3, 3, 0));
  s.add('a', [0, 0, 0], [point('p', 6, 0)]); s.system.startPreview('a');
  let last = 0; s.run(12, () => { const x = s.system.getBody('a').position.x; assert.ok(x < 3); assert.ok(Math.abs(x - last) < 0.2); last = x; });
  assert.ok(s.system.previewState.log.some((l) => l.level === 'warn' && /bloqueado/.test(l.text)));
  s.system.dispose();
});

test('two actors share one place in turns, the place follows its object, and removal frees it', () => {
  const s = stage(); const desk = new THREE.Object3D(); desk.position.set(0, 0, 4); desk.rotation.y = Math.PI;
  desk.userData = { uuid: 'desk', logicProperties: { places: [{ id: 'w', name: 'Terminal', activity: 'work', approach: { x: 0, y: 0, z: 2 }, use: { x: 0, y: 0, z: 1 }, yaw: Math.PI, enabled: true }] } };
  s.scene.add(desk);
  const use = () => [{ id: 'q', kind: 'place', objectId: 'desk', placeId: 'w', stop: true, actions: [{ id: 'e', type: 'wait', seconds: 60 }] }];
  const first = s.add('a', [0, 0, 0], use()); s.add('b', [5, 0, 0], use());
  s.game.gameMode = 'play'; s.run(8);
  const a = s.system.getBody('a').position, b = s.system.getBody('b').position;
  assert.ok(Math.abs(a.z - 3) < 0.1, 'uses the rotated point in front of the desk'); assert.ok(Math.cos(s.system.getBody('a').yaw) > 0.99, 'faces the desk');
  assert.ok(a.distanceTo(b) > 0.75, 'nobody overlaps');
  s.scene.remove(first); s.run(3); assert.ok(Math.abs(b.z - 3) < 0.1, 'the next one takes it');
  s.system.dispose();
});

test('a standing actor of any size does not creep', () => {
  const s = stage(); s.add('a', [0, 0, 0], [], { scale: 2 }); s.add('b', [1.3, 0, 0], []);
  s.game.gameMode = 'play'; s.run(20);
  assert.equal(s.system.getBody('a').position.x, 0); assert.equal(s.system.getBody('b').position.x, 1.3);
  s.system.dispose();
});

test('a long flat walk keeps its pace: no hiccups and no sinking', () => {
  const s = stage(); s.add('a', [-15, 0, -15], [point('p', 15, 15), point('q', 15, -15), point('r', -14, 9)], { speed: 1.8 });
  s.system.startPreview('a'); s.run(1); let slow = 0, last = s.system.getBody('a').position.clone();
  s.run(45, () => { const p = s.system.getBody('a').position; if (p.distanceTo(last) < 0.03) slow++; assert.ok(p.y > -0.01 && p.y < 0.12, `y=${p.y}`); last = p.clone(); });
  assert.ok(slow < 6, `slow frames: ${slow}`); assert.equal(s.system.previewState.log.length, 0);
  s.system.dispose();
});

test('an actor climbs steps and ramps, comes down, and refuses a cliff face', () => {
  const s = stage(); const box = (hx, hy, hz, x, y, z, rz = 0) => s.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: 0, z: Math.sin(rz / 2), w: Math.cos(rz / 2) }));
  box(1, 0.2, 2, 3, 0.2, 0); box(1, 0.4, 2, 5, 0.4, 0); // 0.4 and 0.8 high steps
  box(4, 0.1, 2, 0, 0, 8, Math.PI / 7); // ramp
  box(1, 1, 2, 3, 1, -8); // 2 m block
  s.add('steps', [0, 0, 0], [point('p', 9, 0)]); s.add('ramp', [-6, 0, 8], [point('p', 3, 8)]); s.add('cliff', [0, 0, -8], [point('p', 9, -8)]);
  s.game.gameMode = 'play'; let top = 0;
  s.run(7, () => { top = Math.max(top, s.system.getBody('steps').position.y); });
  const at = (id) => s.system.getBody(id).position;
  assert.ok(top > 0.78 && top < 0.85, `top=${top}`); assert.ok(at('steps').x > 8.9 && Math.abs(at('steps').y) < 0.02);
  assert.ok(at('ramp').x > 2.9 && at('ramp').y > 1.2, `ramp ${at('ramp').x} ${at('ramp').y}`); assert.ok(at('cliff').x < 2 && at('cliff').y < 0.02);
  s.system.dispose();
});

const talkActor = (reactions = [], extraRoutines = []) => ({
  conversations: [{ id: 'c1', name: 'Hola', style: 'dialogue', startNodeId: 'n1', nodes: [{ id: 'n1', text: 'Hola', choices: [] }] }],
  reactions, routines: [createDefaultActor().routines[0], ...extraRoutines],
});
const near = (id, effect, more = {}) => ({ id, trigger: 'near', radius: 4, cooldown: 1, effect, ...more });

test('a conversation holds the actor for one person, faces them and then the route goes on', () => {
  const s = stage(); const player = new THREE.Vector3(2, 0, 2); s.game.character = { getPosition: () => player };
  s.add('a', [0, 0, 0], [point('p', 6, 0)], talkActor([{ id: 'r', trigger: 'interact', radius: 3, cooldown: 1, effect: { type: 'talk', conversationId: 'c1' } }]));
  s.game.gameMode = 'play'; s.run(1);
  assert.equal(s.system.talkTarget(player).conversationId, 'c1');
  assert.equal(s.system.beginTalk('a', 'c1'), true); assert.equal(s.system.beginTalk('a', 'c1'), false);
  const x = s.system.getBody('a').position.x; s.run(1);
  assert.ok(Math.abs(s.system.getBody('a').position.x - x) < 0.05); assert.equal(s.system.talkTarget(player).busy, true);
  s.system.endTalk('a'); s.run(4); assert.ok(s.system.getBody('a').position.x > 5.9);
  s.system.dispose();
});

test('a wall between them hides the actor from F and from near reactions', () => {
  const s = stage(); const player = new THREE.Vector3(0, 0, 2); s.game.character = { getPosition: () => player };
  const wall = s.world.createCollider(RAPIER.ColliderDesc.cuboid(3, 2, 0.1).setTranslation(0, 2, 1));
  const said = []; s.system.onSay((_, text) => said.push(text));
  s.add('a', [0, 0, 0], [], talkActor([near('r1', { type: 'say', text: 'hola' }), { id: 'r2', trigger: 'interact', radius: 3, cooldown: 1, effect: { type: 'talk', conversationId: 'c1' } }]));
  s.game.gameMode = 'play'; s.run(2); assert.deepEqual(said, []); assert.equal(s.system.talkTarget(player), null);
  s.world.removeCollider(wall, false); s.run(5); assert.deepEqual(said, ['hola']); assert.ok(s.system.talkTarget(player));
  s.system.dispose();
});

test('an answer can send the actor on another route and it comes back to its own', () => {
  const s = stage(); s.add('a', [0, 0, 0], [point('p', 6, 0)], talkActor([], [{ id: 'guia', name: 'Guía', mode: 'once', busy: 'wait', busyWaitSeconds: 5, points: [point('g', 0, 3)] }]));
  s.game.gameMode = 'play'; s.run(1); s.system.beginTalk('a', 'c1'); s.system.endTalk('a');
  s.system.applyChoice('a', { type: 'routine', routineId: 'guia' }); let far = 0;
  s.run(8, () => { far = Math.max(far, s.system.getBody('a').position.z); }); assert.ok(far > 2.8, `z=${far}`);
  const at = s.system.getBody('a').position; assert.ok(at.x > 5.9 && Math.abs(at.z) < 0.1); s.system.dispose();
});

test('signals start reactions once and an actor answering its own signal cannot loop', () => {
  const s = stage(); s.game.emitSignal = (id) => { s.signals.push(id); s.system.onSignal(id); };
  s.add('a', [0, 0, 0], [], talkActor([{ id: 'r', trigger: 'signal', signal: 'eco', radius: 3, cooldown: 1, effect: { type: 'signal', signal: 'eco' } }]));
  s.game.gameMode = 'play'; s.run(0.5); s.game.emitSignal('eco');
  assert.deepEqual(s.signals, ['eco', 'eco']); s.run(1); s.system.dispose();
});
