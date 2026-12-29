import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

let server, x, templates, fit, model, contract, roles, motions;
before(async () => { server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); const load = (p) => server.ssrLoadModule(p);
  x = await load('/src/client/ui/vehicles/vehicleExpression.ts'); templates = await load('/src/client/vehicles/vehicleTemplates.ts'); fit = await load('/src/client/vehicles/riderFit.ts'); model = await load('/src/client/vehicles/VehicleModel.ts'); contract = await load('/server/shared/vehicleContract.ts'); roles = await load('/src/client/ui/vehicles/pieceRoles.ts'); motions = await load('/src/client/vehicles/vehicleMotions.ts'); });
after(async () => { await server.close(); });
const of = (id) => structuredClone(templates.VEHICLE_TEMPLATES.find(t => t.id === id).definition);
const near = (a, b, e = 1e-3) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < e, `${a} ${b}`));

test('every posture keeps the body on what held it, and coming back leaves the seat as it was', () => {
  for (const pose of contract.SEAT_POSES) {
    const d = of('tabla'), seat = d.seats[0]; x.changePose(d, 'driver', 'stand'); delete seat.body; const p = fit.riderPoints(d, seat), floor = Math.min(p.footL[1], p.footR[1]), at = [...seat.position];
    x.changePose(d, 'driver', pose); assert.equal(seat.pose, pose);
    if (pose === 'crouch' || pose === 'hang') { const q = fit.riderPoints(d, seat); assert.ok(Math.abs(Math.min(q.footL[1], q.footR[1]) - floor) < 0.02, `${pose} stands on the same floor`); }
    x.changePose(d, 'driver', 'stand'); near(seat.position, at, 2e-3);
  }
});
test('a hand goes where it is put and the other one mirrors it', () => {
  const d = of('alfombra'), seat = d.seats[0], [cx] = seat.position; x.placeLimb(d, 'driver', 'handR', [cx + 0.3, seat.position[1] + 0.2, seat.position[2] - 0.3], true);
  near(seat.body.handL, [cx - 0.3, seat.body.handR[1], seat.body.handR[2]]); near(fit.riderPoints(d, seat).handR, seat.body.handR, 0.02);
  x.placeLimb(d, 'driver', 'handR', [cx + 0.4, seat.position[1], seat.position[2] - 0.2], false); assert.ok(Math.abs(seat.body.handL[0] - (cx - 0.3)) < 1e-3);
  assert.deepEqual(contract.normalizeVehicle(d).seats[0].body, seat.body);
});
test('moving who holds a wheel leaves the hands on it; on a carpet they come along', () => {
  const car = of('auto'), seat = car.seats[0], old = structuredClone(seat); x.moveSeat(car, seat, old, [old.position[0], old.position[1] + 0.05, old.position[2]]); assert.deepEqual(seat.body?.footL, old.body?.footL);
  const mat = of('alfombra'), s = mat.seats[0]; x.placeLimb(mat, 'driver', 'handR', [0.3, 0.3, 0], true); const was = structuredClone(s); x.moveSeat(mat, s, was, [was.position[0], was.position[1] + 0.1, was.position[2]]); assert.ok(Math.abs(s.body.handR[1] - was.body.handR[1] - 0.1) < 1e-3);
});
test('fitting brings a driver who goes through the roof back inside', () => {
  const d = of('auto'); d.seats[0].position[1] += 0.12; assert.ok(x.clippingText(x.clipping(d, d.seats[0])), 'it starts outside');
  const found = x.fitSeat(d, 'driver'); assert.ok(found); assert.equal(x.clippingText(found.left), null); assert.ok((found.seat.body?.scale ?? 1) >= 0.7);
});
test('a mirrored leg becomes two, each with its hip, and the draft survives the server', () => {
  const d = of('buggy'); const part = d.look.parts.find(p => p.mirror && Math.abs(p.position[0]) > 0.2); const count = d.look.parts.length, id = x.articulate(d, [{ ...roles.partPiece(part), name: 'Pata' }]);
  assert.equal(d.joints.length, 2); assert.equal(d.look.parts.length, count + 1); assert.ok(!part.mirror); near(d.joints[1].pivot, [-d.joints[0].pivot[0], d.joints[0].pivot[1], d.joints[0].pivot[2]]);
  assert.equal(x.jointAcross(d, id).id, d.joints[1].id); const clean = contract.normalizeVehicle(d); assert.deepEqual(clean.joints, d.joints); assert.equal(clean.look.parts.filter(p => d.joints.some(j => j.id === p.follows)).length, 2);
  x.dropJoint(d, id); x.dropJoint(d, d.joints[0].id); assert.equal(d.joints, undefined); assert.ok(d.look.parts.every(p => !String(p.follows ?? '').startsWith('parte')));
});
test('poses: adding, sharing the time, mirroring in turns', () => {
  const d = of('caballo'); d.motions = []; const id = x.addMotion(d, x.newPoses()), play = d.motions[0].play, leg = d.joints.find(j => x.jointAcross(d, j.id)).id, twin = x.jointAcross(d, leg).id; assert.equal(d.motions[0].id, id);
  x.setJoint(play, 0, leg, { r: [30, 10, 5] }); assert.equal(x.addPose(play, 0), 1); assert.deepEqual(play.keys.map(k => k.t), [0, 0.333, 0.667]); x.dropPose(play, 1); assert.deepEqual(play.keys.map(k => k.t), [0, 0.5]);
  assert.ok(x.reflectJoint(d, play, leg, true)); assert.deepEqual(play.keys[1].joints[twin].r, [30, -10, -5]); assert.equal(play.keys[0].joints[twin], undefined);
  assert.deepEqual(contract.normalizeVehicle(d).motions[0].play.keys, play.keys);
});
test('turning a joint with the gizmo adds to what it had, whatever it rests on', () => {
  const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 1, -0.2)), q = (r) => rest.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(THREE.MathUtils.degToRad))));
  near(x.jointTurn([10, 20, 0], q([10, 20, 0]), q([35, -15, 8])), [35, -15, 8], 1e-2);
});
test('the names of animations say when they play', () => {
  const made = x.motionsFromClips(['Armature|Gallop', 'Armature|Walk', 'Idle_2', 'Idle', 'Death', 'Gallop_Jump'], x.statesOf('creature')); const by = Object.fromEntries(made.map(m => [m.when, m.play.clip]));
  assert.deepEqual(by, { idle: 'Idle', walk: 'Armature|Walk', run: 'Armature|Gallop', jump: 'Gallop_Jump' }); assert.ok(made.find(m => m.when === 'walk').pace);
  assert.equal(x.motionsFromClips(['Take 001'], x.statesOf('creature'))[0].when, 'always'); assert.equal(x.motionsFromClips(['Fly'], x.statesOf('creature')).length, 1);
});
test('pieces in a row follow the first one', () => {
  const d = of('gusano'); delete d.chain; const pieces = [2, 0, 1].map(i => ({ id: d.look.parts[i].id, min: [-0.2, 0, i * 0.6], max: [0.2, 0.4, i * 0.6 + 0.5] })); for (const p of d.look.parts) delete p.follows;
  assert.ok(x.followInLine(d, pieces)); assert.deepEqual(d.chain.segments.map(s => s.at), [0.6, 1.2]); assert.equal(d.look.parts[0].follows, undefined); assert.equal(d.look.parts[1].follows, d.chain.segments[0].id); assert.ok(!x.followInLine(d, pieces.slice(1)));
  x.dropChain(d); assert.equal(d.chain, undefined); assert.equal(d.look.parts[1].follows, undefined);
});
test('a pose can be held, a motion previewed, and everything goes back to rest', () => {
  const d = of('caballo'), [a, b, c] = d.size, v = model.createVehicleModel({ x: a, y: b, z: c }, d), joint = d.joints[1].id, node = () => { let n; v.traverse(o => { if (o.userData.rig?.[0] === 'joint' && o.userData.rig[1] === joint) n = o; }); return n; }, rest = node().quaternion.toArray();
  v.holdPose({ [joint]: { r: [40, 0, 0] } }); assert.ok(node().quaternion.angleTo(new THREE.Quaternion().fromArray(rest)) > 0.6); v.animate(0.1, { speed: 9, maxSpeed: 10, grounded: true, ridden: true }); assert.ok(node().quaternion.angleTo(new THREE.Quaternion().fromArray(rest)) > 0.6, 'held while driving'); v.holdPose(null); near(node().quaternion.toArray(), rest);
  const body = v.bodyGroup.children.length, next = structuredClone(d); next.motions[0].speed = 2; const same = node(); v.setDefinition(next); assert.equal(node(), same, 'changing a motion does not build the body again'); assert.equal(v.bodyGroup.children.length, body);
  v.previewMotion(d.motions.find(m => m.when === 'run').id); v.animate(0.2, { speed: 0, maxSpeed: 10, grounded: true, ridden: true }); v.previewMotion(null); near(node().quaternion.toArray(), rest);
});
test('a landing is seen whole and then it walks away', () => {
  const j = new THREE.Object3D(), play = (r) => ({ kind: 'poses', duration: 0.5, style: 'smooth', keys: [{ t: 0, joints: { a: { r: [r, 0, 0] } } }] }), m = new motions.VehicleMotions([{ id: 'l', when: 'land', speed: 1, once: true, play: play(50) }, { id: 'i', when: 'idle', speed: 1, play: play(5) }, { id: 'f', when: 'fly', speed: 1, play: play(20) }], new Map([['a', j]])), at = () => Math.round(THREE.MathUtils.radToDeg(j.rotation.x)), s = { speed: 0, maxSpeed: 10, ridden: true };
  m.animate(0.1, { ...s, grounded: false, airborne: true, rising: true }); assert.equal(at(), 20); m.animate(0.1, { ...s, grounded: true }); assert.equal(at(), 50); m.animate(0.2, { ...s, grounded: true }); assert.equal(at(), 50); m.animate(0.4, { ...s, grounded: true }); assert.equal(at(), 5);
});
