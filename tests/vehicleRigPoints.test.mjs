import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';
let server, P, X, contract, templates, roles, VehicleDraft;
before(async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.cache/vite-rigpoints', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const load = (p) => server.ssrLoadModule(p); P = await load('/src/client/ui/vehicles/rigPoints.ts'); X = await load('/src/client/ui/vehicles/vehicleExpression.ts'); contract = await load('/server/shared/vehicleContract.ts'); templates = await load('/src/client/vehicles/vehicleTemplates.ts'); roles = await load('/src/client/ui/vehicles/pieceRoles.ts'); ({ VehicleDraft } = await load('/src/client/ui/vehicles/vehicleDraft.ts'));
});
after(async () => { await server?.close(); });
const near = (a, b, e = 1e-3) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < e, `${a} ≠ ${b}`)), of = (id) => structuredClone(templates.freshVehicle(id).definition);
const bare = () => { const d = of('caballo'); delete d.joints; delete d.motions; for (const p of d.look.parts) delete p.follows; return d; }, piece = (d, id) => { const p = d.look.parts.find((x) => x.id === id); return { ...roles.partPiece(p), name: p.name }; }, pieces = (d, j) => d.look.parts.filter((p) => p.follows === j.id).map(roles.partPiece);

test('a point on a leg takes the whole leg, a second one makes its knee, and the other side does the same', () => {
  const d = bare(), hip = d.look.parts.find((p) => p.id === 'muslo-dd').position, at = [hip[0], 0.02, hip[2]], first = P.placePoint(d, piece(d, 'muslo-dd'), at, true); assert.ok(first.joint && !first.why);
  assert.equal(d.joints.length, 2); const leg = d.joints.find((j) => j.id === first.joint); near(leg.pivot, at); assert.deepEqual(pieces(d, leg).map((p) => p.id).sort(), ['cana-parte-dd', 'casco-dd', 'muslo-dd']);
  const knee = P.placePoint(d, piece(d, 'cana-parte-dd'), [hip[0], -0.46, hip[2]], true); assert.ok(knee.joint && !knee.why); assert.equal(d.joints.length, 4); const shin = d.joints.find((j) => j.id === knee.joint); assert.equal(shin.parent, leg.id);
  assert.deepEqual(pieces(d, shin).map((p) => p.id).sort(), ['cana-parte-dd', 'casco-dd']); assert.deepEqual(pieces(d, leg).map((p) => p.id), ['muslo-dd']); near(P.tipOf(d, leg, pieces(d, leg)), shin.pivot);
  const clean = contract.normalizeVehicle(d); assert.deepEqual(clean.joints, d.joints); assert.equal(clean.look.parts.filter((p) => p.follows).length, 6);
  X.dropJoint(d, shin.id); assert.deepEqual(pieces(d, leg).length, 3, 'without its knee the leg is whole again');
});
test('where nothing is left beyond the point it says so, and a piece can be added or taken out', () => {
  const d = bare(), tail = d.look.parts.find((p) => p.id === 'cola'), one = P.placePoint(d, piece(d, 'cola'), tail.position, false); assert.ok(one.joint); const again = P.placePoint(d, piece(d, 'cola'), [tail.position[0], tail.position[1] - 0.2, tail.position[2] + 0.2], false); assert.ok(again.why); assert.equal(d.joints.length, 1);
  P.togglePiece(d, one.joint, 'cuerpo'); assert.equal(d.look.parts.find((p) => p.id === 'cuerpo').follows, one.joint); P.togglePiece(d, one.joint, 'cuerpo'); assert.equal(d.look.parts.find((p) => p.id === 'cuerpo').follows, undefined);
});
test('the chosen point is kept, moves on both sides and is not trusted from outside', () => {
  const d = of('caballo'), id = 'cana-dd'; P.movePoint(d, structuredClone(d), id, 'tip', [0.2, -1, -0.5], true); const twin = X.jointAcross(d, id); near(twin.tip, [-0.2, -1, -0.5]); assert.deepEqual(contract.normalizeVehicle(d).joints, d.joints);
  const bad = contract.normalizeVehicle({ ...d, joints: d.joints.map((j) => ({ ...j, tip: ['x', 1e9, null] })) }); assert.ok(bad.joints.every((j) => j.tip.every((n) => Number.isFinite(n) && Math.abs(n) <= 20)));
});
test('everything that turns grows with the vehicle', () => {
  const draft = new VehicleDraft(templates.freshVehicle('caballo'), () => {}), was = structuredClone(draft.definition); draft.edit((x) => { x.definition.joints[0].tip = [0, 1, -1]; x.definition.motions[0].play.keys[0].joints.cola = { p: [0, 0.1, 0] }; }); draft.resize(was.size[2] * 2); const now = draft.definition;
  now.joints.forEach((j, i) => near(j.pivot, was.joints[i].pivot.map((n) => n * 2))); near(now.joints[0].tip, [0, 2, -2]); near(now.motions[0].play.keys[0].joints.cola.p, [0, 0.2, 0]);
  const hoof = (d) => { const p = d.look.parts.find((x) => x.id === 'casco-dd'), j = d.joints.find((x) => x.id === 'cana-dd'); return p.position.map((n, i) => n - j.pivot[i]); }; near(hoof(now), hoof(was).map((n) => n * 2));
  const worm = new VehicleDraft(templates.freshVehicle('gusano'), () => {}), seg = worm.definition.chain.segments.map((s) => s.at); worm.resize(worm.definition.size[2] / 2); near(worm.definition.chain.segments.map((s) => s.at), seg.map((n) => n / 2), 2e-3);
});
test('dragging the end of a leg takes it there, bending the knee, and the poses hold what was seen', () => {
  const bones = [{ id: 'a', pivot: new THREE.Vector3(0, 1, 0), quaternion: new THREE.Quaternion() }, { id: 'b', pivot: new THREE.Vector3(0, 0.5, 0.02), quaternion: new THREE.Quaternion() }], tip = new THREE.Vector3(0, 0, 0), goal = new THREE.Vector3(0, 0.3, -0.4), r = P.reach(bones, tip, goal);
  const q = (v) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...v.map(THREE.MathUtils.degToRad))), qa = q(r.a), knee = bones[1].pivot.clone().sub(bones[0].pivot).applyQuaternion(qa).add(bones[0].pivot), end = tip.clone().sub(bones[1].pivot).applyQuaternion(q(r.b)).applyQuaternion(qa).add(knee); near(end.toArray(), goal.toArray(), 0.01);
  const alone = P.reach(bones.slice(1), tip, goal); assert.deepEqual(Object.keys(alone), ['b']);
  near(P.nearestTurn(q([170, 0, 0]), [190, 0, 0]), [170, 0, 0], 0.01); near(P.nearestTurn(q([-170, 0, 0]), [175, 0, 0]), [190, 0, 0], 0.01);
});
test('a piece drawn on both sides is split, and with one side at a time only the touched one turns', () => {
  const make = () => { const d = of('buggy'), p = d.look.parts.find((x) => x.mirror && !x.follows && Math.abs(x.position[0]) > 0.2); return [d, p.id, p.position]; };
  const [a, id, at] = make(), one = P.placePoint(a, piece(a, id), at, false); assert.ok(one.joint); assert.equal(a.joints.length, 1); assert.equal(a.look.parts.filter((p) => p.follows === one.joint).length, 1); assert.ok(a.look.parts.some((p) => !p.follows && !p.mirror && Math.abs(p.position[0] + at[0]) < 1e-6 && p.position[2] === at[2]), 'the other half is still there');
  const [b, id2, at2] = make(); P.placePoint(b, piece(b, id2), at2, true); assert.equal(b.joints.length, 2);
});
test('a joint called like the inside of an object keeps its poses', () => {
  const d = of('caballo'), raw = JSON.parse(JSON.stringify(d).replaceAll('"cuello"', '"__proto__"')), clean = contract.normalizeVehicle(raw); assert.ok(clean.joints.every((j) => j.id !== '__proto__')); for (const m of clean.motions) if (m.play.kind === 'poses') for (const k of m.play.keys) assert.equal(Object.getPrototypeOf(k.joints), Object.prototype); assert.deepEqual(contract.normalizeVehicle(JSON.parse(JSON.stringify(clean))), clean);
});
test('a motion that plays once stays at its end, also where a pose is added', () => {
  const play = { kind: 'poses', duration: 1, style: 'smooth', keys: [{ t: 0, joints: {} }, { t: 0.5, joints: { a: { r: [40, 0, 0] } } }] }; near(P.poseAtTime(play, 0.75, true).a.r, [40, 0, 0]); assert.ok(P.poseAtTime(play, 0.75).a.r[0] < 39);
});
test('the line of time: a pose where it is touched looks as it looked, and none jumps over another', () => {
  const play = { kind: 'poses', duration: 1, style: 'smooth', keys: [{ t: 0, joints: { a: { r: [0, 0, 0] } } }, { t: 0.5, joints: { a: { r: [40, 0, 0] } } }] }, seen = P.poseAtTime(play, 0.25), at = P.poseHere(play, 0.25); assert.equal(at, 1); assert.deepEqual(play.keys[1].joints, seen); near(seen.a.r, [20, 0, 0], 0.2); assert.equal(P.poseHere(play, 0.251), 1, 'touching beside one takes it');
  P.timePose(play, 1, 0.9); assert.ok(play.keys[1].t < play.keys[2].t); P.timePose(play, 1, -3); assert.ok(play.keys[1].t > 0); const times = play.keys.map((k) => k.t); X.addPose(play, 2); assert.deepEqual(play.keys.slice(0, 3).map((k) => k.t), times, 'times chosen by hand stay');
  while (play.keys.length < contract.VEHICLE_LIMITS.keys) X.addPose(play, 0); assert.equal(P.poseHere(play, 0.97), -1);
});
test('walking starts from the legs that reach the ground, and not without them', () => {
  const d = of('caballo'), tip = (j) => P.tipOf(d, j, pieces(d, j)), legs = P.legsOf(d, tip).map((j) => j.id).sort(); assert.deepEqual(legs, ['pata-dd', 'pata-di', 'pata-td', 'pata-ti']);
  const play = P.startMotion(d, 'walk', tip), of0 = (id) => play.keys[0].joints[id]?.r[0] ?? 0; assert.equal(of0('pata-dd'), of0('pata-ti')); assert.equal(of0('pata-dd'), -of0('pata-di')); d.motions = [{ id: 'm', when: 'walk', speed: 1, play }]; assert.deepEqual(contract.normalizeVehicle(d).motions[0].play, play);
  d.joints = d.joints.filter((j) => j.id === 'cola'); assert.equal(P.startMotion(d, 'walk', tip), null); assert.ok(P.startMotion(d, 'swing', tip, 'cola'));
});
