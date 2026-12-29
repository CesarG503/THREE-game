import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

let server, RiderPose, life, fit, contract, placing, templates, emote, motions, x, RemotePlayer;
before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }); const load = (p) => server.ssrLoadModule(p);
  ({ RiderPose } = await load('/src/client/vehicles/RiderPose.ts')); life = await load('/src/client/vehicles/riderLife.ts'); fit = await load('/src/client/vehicles/riderFit.ts'); contract = await load('/server/shared/vehicleContract.ts');
  placing = await load('/src/client/vehicles/vehicleDefinition.ts'); templates = (await load('/src/client/vehicles/vehicleTemplates.ts')).VEHICLE_TEMPLATES; emote = await load('/src/client/character/emotes/EmotePose.ts'); motions = await load('/src/client/vehicles/vehicleMotions.ts'); x = await load('/src/client/ui/vehicles/vehicleExpression.ts');
  ({ RemotePlayer } = await load('/src/client/network/RemotePlayer.ts'));
}, { timeout: 180000 });
after(async () => { await server.close(); });
const of = (id) => structuredClone(templates.find((t) => t.id === id).definition);
const UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
const all = (value) => Object.fromEntries(contract.SEAT_REACTIONS.map((r) => [r, value]));

/** The joints of a real character, where they are in a real character. */
function avatar() {
  const limb = (px, py) => { const g = new THREE.Group(); g.position.set(px, py, 0); g.add(new THREE.Mesh(new THREE.BoxGeometry(4, 12, 4, 1, 6, 1))); return g; };
  const skin = { model: new THREE.Group(), pivotGroup: new THREE.Group(), upperBodyGroup: new THREE.Group(), headGroup: new THREE.Group(), leftArmGroup: limb(-0.3375, 1.1875), rightArmGroup: limb(0.3375, 1.1875), leftLegGroup: limb(-0.1125, 0.625), rightLegGroup: limb(0.1125, 0.625) }, content = new THREE.Group();
  skin.model.add(skin.pivotGroup); skin.pivotGroup.position.y = 0.9; skin.pivotGroup.add(content); content.position.y = -0.9; content.add(skin.upperBodyGroup, skin.leftLegGroup, skin.rightLegGroup); skin.headGroup.position.y = 1.3; skin.upperBodyGroup.add(skin.headGroup, skin.leftArmGroup, skin.rightArmGroup);
  return { polygonModelSkin: skin, getGravityUpVector: () => UP.clone() };
}
/** Somebody on a vehicle, placed each frame as the game does. */
function ride(definition, seatId = 'driver') {
  const vehicle = new THREE.Group(), rider = avatar(), pose = new RiderPose(), folds = new Map(), skin = rider.polygonModelSkin, bend = pose.bend.bind(pose);
  vehicle.userData = { originalScale: new THREE.Vector3(...definition.size), logicProperties: { vehicle: definition, maxSpeed: 14 } };
  pose.bend = (group, angle, signed) => { folds.set(group, signed ? Math.abs(angle) : Math.max(0, angle)); bend(group, angle, signed); };
  const seat = definition.seats.find((s) => s.id === seatId);
  const at = new THREE.Vector3(), step = (dt, { speed = 0, steer = 0 } = {}) => {
    placing.seatPosition(vehicle, seatId, {}, 0.625, at).applyQuaternion(vehicle.quaternion).add(vehicle.position); skin.model.position.copy(at); skin.model.quaternion.copy(vehicle.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(UP, (seat.yaw ?? 0) * Math.PI / 180)).multiply(TURN);
    pose.apply(rider, dt, speed, steer, 20, seatId !== 'driver', 0, 0, false, seat.pose, { vehicle, definition, seat }); skin.model.updateMatrixWorld(true); vehicle.updateMatrixWorld(true);
  };
  const local = (p) => vehicle.worldToLocal(p), tip = (group, arm) => local(group.localToWorld(emote.limbTip(arm, folds.get(group) ?? 0)));
  return { vehicle, skin, pose, seat, step, tips: () => ({ handL: tip(skin.rightArmGroup, true), handR: tip(skin.leftArmGroup, true), footL: tip(skin.rightLegGroup, false), footR: tip(skin.leftLegGroup, false) }),
    corners: () => { const k = seat.body?.scale ?? 1, h = 0.2475, out = []; void k; for (const cx of [-h, h]) for (const cy of [0.225 - h, 0.225 + h]) for (const cz of [-h, h]) out.push(local(skin.headGroup.localToWorld(new THREE.Vector3(cx, cy, cz)))); return out; },
    numbers: () => { const out = []; skin.model.traverse((n) => { out.push(...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()); if (n.isMesh) out.push(...n.geometry.attributes.position.array); }); return out; } };
}
/** A rough ride: starts hard, swerves, is thrown into the air and brakes. Moves the vehicle and says what the driver does. */
function rough(vehicle, t, dt, state) {
  const speed = t < 1.5 ? 12 * t / 1.5 : t < 4 ? 12 : Math.max(0, 12 - 14 * (t - 4)), steer = t > 1.2 && t < 3.6 ? Math.sin((t - 1.2) * 4) : 0;
  state.yaw += steer * 1.1 * dt; const hop = t % 1.3; vehicle.position.y = hop > 0.8 ? 4.2 * (hop - 0.8) - 8.4 * (hop - 0.8) ** 2 : 0;
  vehicle.quaternion.setFromEuler(new THREE.Euler(Math.sin(t * 5) * 0.09, state.yaw, Math.sin(t * 3.7) * 0.13, 'YXZ')); vehicle.position.add(new THREE.Vector3(0, 0, -speed * dt).applyAxisAngle(UP, state.yaw)); return { speed, steer };
}
const play = (rider, seconds, fps, each) => { const state = { yaw: 0 }; for (let i = 1; i <= seconds * fps; i++) { const drive = rough(rider.vehicle, i / fps, 1 / fps, state); rider.step(1 / fps, drive); each?.(i / fps, drive); } };

test('without reactions, or with them off, everybody is exactly as always', { timeout: 180000 }, () => {
  for (const id of ['buggy', 'cafe', 'auto', 'caballo', 'tabla', 'gusano']) for (const seatId of ['driver', 'passenger']) {
    const plain = of(id), off = of(id); if (!plain.seats.some((s) => s.id === seatId)) continue; for (const s of plain.seats) delete s.life; for (const s of off.seats) s.life = { ...all(1.5), off: true };
    const a = ride(plain, seatId), b = ride(off, seatId); play(a, 1.6, 30); play(b, 1.6, 30); assert.deepEqual(a.numbers(), b.numbers(), id); assert.deepEqual(a.pose.living.off.toArray(), [0, 0, 0]);
    if (id !== 'cafe' || seatId === 'driver') assert.ok(a.skin.pivotGroup.position.equals(new THREE.Vector3(0, 0.9, 0)));
  }
});
test('the two references carry nothing new; everything else starts alive, with what its family can do', () => {
  for (const t of templates) for (const s of t.definition.seats) if (['historica', 'buggy'].includes(t.id)) assert.equal(s.life, undefined, t.id); else { assert.deepEqual(Object.keys(s.life).sort(), life.reactionsFor(t.definition.controller, s.pose, s.id === 'driver').sort(), t.id); assert.deepEqual(contract.normalizeVehicle(t.definition).seats.find((y) => y.id === s.id).life, s.life); }
  assert.ok(!('gait' in life.lifeFor('wheeled', 'sit'))); assert.ok('gait' in life.lifeFor('creature', 'ride')); assert.ok('balance' in life.lifeFor('hover', 'stand')); assert.ok(!('look' in life.lifeFor('wheeled', 'sit', false)));
  assert.deepEqual(life.withLife(of('auto')).seats, of('auto').seats, 'what already says how it moves keeps it');
});
test('hostile values are left out or brought into range', () => {
  const read = (value) => contract.normalizeVehicle({ controller: 'wheeled', seats: [{ id: 'driver', position: [0, 0, 0], pose: 'sit', life: value }] }).seats[0].life;
  for (const bad of [undefined, null, 3, 'x', [], {}, { off: true }, { lean: NaN }, { lean: '1' }, { push: Infinity, off: true }, { other: 1 }]) assert.equal(read(bad), undefined);
  assert.deepEqual(read({ lean: 9, push: -4, look: '1', breath: null, bumps: 0.3, other: 2, off: 'yes' }), { lean: 1.5, push: 0, bumps: 0.3 }); assert.deepEqual(read({ lean: 1, off: true }), { lean: 1, off: true });
});
test('it settles, and it is the same at 30 and at 120 frames', () => {
  const d = of('caballo'), run = (fps) => { const setup = life.lifeSetup(d, { ...d.seats[0], life: { ...d.seats[0].life, breath: 0, gait: 0 } }), body = new life.RiderLife(), out = [], ride = {}; for (let i = 1; i <= 11 * fps; i++) { const t = i / fps; if (!x.rideShow(t, ride)) { ride.speed = 0; } body.update(setup, ride, 1 / fps); if (i % (fps / 10) === 0) out.push([body.pitch, body.roll, body.lift * 4, body.headYaw]); } return out; };
  const slow = run(30), quick = run(120), most = [0, 1, 2, 3].map((k) => Math.max(...quick.map((q) => Math.abs(q[k])))); let worst = 0; slow.forEach((a, i) => a.forEach((n, k) => { worst = Math.max(worst, Math.abs(n - quick[i][k])); }));
  assert.ok(most[0] > 0.05 && most[1] > 0.1 && most[2] > 0.08 && most[3] > 0.2, `it moves: ${most}`); assert.ok(worst < 0.035, `30 against 120: ${worst}`); assert.ok(slow.at(-1).every((n) => Math.abs(n) < 0.006), `still at the end: ${slow.at(-1)}`);
});
test('each reaction goes the way a body goes', () => {
  const at = (id, only, ride, seconds = 0.5) => { const d = of(id), body = new life.RiderLife(), setup = life.lifeSetup(d, { ...d.seats[0], life: { [only]: 1 } }), quiet = { speed: ride.from ?? ride.speed ?? 0, steer: 0, vertical: 0, turn: 0, tilt: 0, nose: 0 }; body.update(setup, quiet, 1 / 60); for (let i = 0; i < seconds * 60; i++) body.update(setup, { ...quiet, ...ride, speed: (ride.from ?? ride.speed ?? 0) + (ride.gain ?? 0) * (i + 1) / 60 }, 1 / 60); return body; };
  assert.ok(at('caballo', 'lean', { speed: 9, turn: 0.9 }).roll < -0.05, 'into the curve, to the left'); assert.ok(at('auto', 'lean', { speed: 9, turn: 0.9 }).roll > 0.03, 'thrown to the right inside a car');
  assert.ok(at('auto', 'push', { gain: 8 }).pitch < -0.03, 'back when it starts'); assert.ok(at('auto', 'push', { from: 10, gain: -8 }).pitch > 0.03, 'forward when it brakes'); assert.ok(at('tabla', 'bumps', { vertical: 3 }, 0.12).lift < -0.04, 'the knees take a bump');
  assert.ok(at('auto', 'look', { speed: 8, turn: 0.8, steer: 1 }).headYaw > 0.05, 'looks to the left'); assert.ok(at('auto', 'work', { steer: 1 }).yaw > 0.1); assert.ok(at('tabla', 'balance', { speed: 8, tilt: 0.3 }).roll > 0.05, 'stays up when the board leans'); assert.ok(at('tabla', 'balance', { speed: 8 }).arms > 0.2);
  for (const r of contract.SEAT_REACTIONS) { const body = at('caballo', r, {}, 0); assert.ok(Math.abs(body.roll) < 0.03 && Math.abs(body.pitch) < 0.03); }
});
test('hands and feet stay on what holds them, and the head under the roof, with everything at its most', { timeout: 180000 }, () => {
  const said = [];
  for (const id of ['auto', 'caballo', 'tabla', 'alfombra', 'gusano', 'cafe', 'camion', 'helicoptero']) for (const { id: seatId } of of(id).seats) {
    const wild = of(id), plain = of(id); for (const s of plain.seats) delete s.life; for (const s of wild.seats) s.life = all(1.5);
    const a = ride(wild, seatId), b = ride(plain, seatId), state = { yaw: 0 }, { seat } = a, held = { handL: seat.pose === 'sit' && !seat.body?.handL || life.handHeld(wild, seat, seat.body?.handL) || seat.pose === 'ride' && seatId === 'driver', handR: seat.pose === 'sit' && !seat.body?.handR || life.handHeld(wild, seat, seat.body?.handR) || seat.pose === 'ride' && seatId === 'driver', footL: true, footR: true };
    let slip = 0, gapNow = 0, gapRest = 0, where = '', roof = -Infinity, moved = 0; b.step(1 / 60); const top = Math.max(...b.corners().map((p) => p.y));
    for (let i = 1; i <= 360; i++) {
      const drive = rough(a.vehicle, i / 60, 1 / 60, state); b.vehicle.position.copy(a.vehicle.position); b.vehicle.quaternion.copy(a.vehicle.quaternion); a.step(1 / 60, drive); b.step(1 / 60, drive);
      // Turned to the end, some wheels take the hand out of reach of anybody, still or not. Only the driver's hands on a wheel may be as far as that, never farther; the rest is measured whole.
      const now = a.tips(), rest = b.tips(); for (const k of Object.keys(now)) if (held[k]) { const hold = a.vehicle.worldToLocal(a.skin.model.localToWorld(a.pose.limbs[k].target.clone().add(emote.HIP))), here = now[k].distanceTo(hold), still = rest[k].distanceTo(hold), far = seatId === 'driver' && seat.pose === 'sit' && k.startsWith('hand') ? here - still : here; gapNow = Math.max(gapNow, here); gapRest = Math.max(gapRest, still); if (far > slip) { slip = far; where = k; } }
      roof = Math.max(roof, ...a.corners().map((p) => p.y)); moved = Math.max(moved, a.skin.headGroup.getWorldPosition(new THREE.Vector3()).distanceTo(b.skin.headGroup.getWorldPosition(new THREE.Vector3())));
    }
    said.push(`${id}/${seatId}: desliza ${(slip * 100).toFixed(2)} cm (${where}; al apoyo ${(gapNow * 100).toFixed(2)}, sin reacciones ${(gapRest * 100).toFixed(2)}), cabeza se mueve ${(moved * 100).toFixed(1)} cm, cabeza sube ${((roof - top) * 100).toFixed(1)} cm, hasta y ${roof.toFixed(3)} (quieta ${top.toFixed(3)})`);
    assert.ok(slip < 0.02, said.at(-1)); assert.ok(moved > 0.02, `it is alive: ${said.at(-1)}`);
    if (id === 'auto') { const lining = wild.look.parts.find((p) => p.id === 'forro-techo'); said.push(`  forro del techo desde y ${(lining.position[1] - lining.size[1] / 2).toFixed(3)}`); assert.ok(roof <= Math.max(top, lining.position[1] - lining.size[1] / 2) + 0.004, said.at(-2)); }
  }
  console.log(said.join('\n'));
});
test('nothing breaks with impossible rides', () => {
  const d = of('auto'); d.seats[0].life = all(1.5); const a = ride(d); for (const [dt, drive] of [[0, {}], [1 / 60, { speed: NaN, steer: Infinity }], [0.25, { speed: 9000, steer: -90 }], [1 / 60, { speed: -9000 }], [1e-9, {}], [5, {}]]) { a.vehicle.position.x += 400; a.vehicle.rotation.y += 3; a.step(dt, drive); }
  for (let i = 0; i < 60; i++) a.step(1 / 60); const b = a.pose.living; for (const n of [b.pitch, b.roll, b.yaw, b.lift, b.headYaw, ...a.numbers()]) assert.ok(Number.isFinite(n)); assert.ok(Math.abs(b.roll) < 0.35 && Math.abs(b.pitch) < 0.35);
});
test('turning it off, or getting off, leaves no trace', () => {
  const d = of('tabla'), a = ride(d), before = a.numbers(); play(a, 2, 60); const off = structuredClone(d); off.seats[0].life.off = true; const plain = ride(off); plain.vehicle.position.copy(a.vehicle.position); plain.vehicle.quaternion.copy(a.vehicle.quaternion); plain.step(1 / 60);
  const { skin } = a; skin.model.position.copy(plain.skin.model.position); a.pose.apply({ polygonModelSkin: skin, getGravityUpVector: () => UP.clone() }, 1 / 60, 0, 0, 20, false, 0, 0, false, 'stand', { vehicle: a.vehicle, definition: off, seat: off.seats[0] });
  for (const joint of ['pivotGroup', 'upperBodyGroup', 'headGroup', 'leftLegGroup', 'rightArmGroup']) { assert.ok(skin[joint].position.distanceTo(plain.skin[joint].position) < 1e-6, joint); assert.ok(skin[joint].quaternion.angleTo(plain.skin[joint].quaternion) < 1e-6, joint); }
  a.pose.reset({ polygonModelSkin: skin }); skin.model.position.set(0, 0, 0); skin.model.quaternion.identity(); a.numbers().forEach((n, i) => assert.ok(Math.abs(n - before[i]) < 1e-5));
});
test('whoever sees somebody ride sees the same body', () => {
  const d = of('caballo'), mine = ride(d), far = avatar(), blank = { applyModelTransform: RemotePlayer.prototype.applyModelTransform };
  const other = Object.assign(Object.create(RemotePlayer.prototype), blank, { state: { motorbike: { speed: 0, steering: 0, lean: 0, riderLean: 20 } }, riderPose: new RiderPose(), ridingSeat: null, currentPosition: new THREE.Vector3(), currentGravityQuaternion: new THREE.Quaternion(), currentRotation: 0, glbModel: {}, polygonModel: {}, polygonModelSkin: far.polygonModelSkin, getGravityUpVector: () => UP.clone() });
  const state = { yaw: 0 }, at = new THREE.Vector3();
  for (let i = 1; i <= 240; i++) {
    const drive = rough(mine.vehicle, i / 60, 1 / 60, state); mine.step(1 / 60, drive); Object.assign(other.state.motorbike, { speed: drive.speed, steering: drive.steer });
    placing.seatPosition(mine.vehicle, 'driver', {}, 0.625, at).applyQuaternion(mine.vehicle.quaternion).add(mine.vehicle.position); other.syncVehicleSeat(at, state.yaw, 'driver', 0, 1 / 60, mine.vehicle.quaternion.clone(), 'ride', { vehicle: mine.vehicle, definition: d, seat: d.seats[0] });
  }
  const a = mine.skin, b = far.polygonModelSkin; assert.ok(a.pivotGroup.position.distanceTo(new THREE.Vector3(0, 0.9, 0)) > 0.001); for (const joint of ['pivotGroup', 'upperBodyGroup', 'headGroup', 'leftArmGroup', 'rightLegGroup']) { assert.ok(a[joint].position.distanceTo(b[joint].position) < 1e-6, joint); assert.ok(a[joint].quaternion.angleTo(b[joint].quaternion) < 1e-4, joint); }
});
test('the rider goes up and down with the very legs of the horse', () => {
  const d = of('caballo'), legs = new motions.VehicleMotions(d.motions, new Map()), body = new life.RiderLife(), setup = life.lifeSetup(d, d.seats[0]); let clock = 0, seen = new Set();
  for (let i = 0; i < 900; i++) {
    const t = i / 60, speed = t < 2 ? 0 : t < 6 ? 3 + t * 0.2 : t < 11 ? 13 : 0, input = { speed, maxSpeed: 14, grounded: !(t > 8 && t < 8.5), rising: false, jumped: t > 8 && t < 8.1, ridden: true }; clock += 1 / 60; legs.animate(1 / 60, input); body.update(setup, { speed, steer: 0, vertical: 0, turn: 0, tilt: 0, nose: 0, motion: input, clock }, 1 / 60);
    if (i < 2) continue; const active = legs.active, share = legs.elapsed / active.play.duration % 1, gap = Math.abs(share - body.gait.phase); seen.add(active.when); if (!active.once) assert.ok(Math.min(gap, 1 - gap) < 0.15, `${active.when} ${t}: ${share} ${body.gait.phase}`);
  }
  assert.ok(seen.has('walk') && seen.has('run') && seen.has('idle'));
});
test('the figure of the Studio keeps its hands and feet, and the panel changes one thing at a time', () => {
  for (const id of ['auto', 'caballo', 'tabla', 'alfombra', 'gusano']) for (const seat of of(id).seats) {
    const d = of(id), rest = fit.riderPoints(d, seat), body = new life.RiderLife(), setup = life.lifeSetup(d, seat), ride = {}, wheel = fit.riderWheel(d)?.center; let far = 0, moved = 0;
    for (let i = 1; x.rideShow(i / 60, ride); i++) { body.update(setup, ride, 1 / 60); if (i % 6) continue; const now = life.livePoints(d, seat, rest, body, 0, wheel), gap = (k) => Math.hypot(...now[k].map((n, j) => n - rest[k][j])); assert.ok(Object.values(now).flat().every((n) => typeof n !== 'number' || Number.isFinite(n))); far = Math.max(far, gap('footL'), gap('footR'), ...['handL', 'handR'].filter((k) => !seat.body?.[k] || life.handHeld(d, seat, seat.body[k])).map(gap)); moved = Math.max(moved, gap('shoulderL')); }
    assert.ok(far < 0.02, `${id} ${seat.id}: ${far}`); assert.ok(moved > 0.01, `${id} ${seat.id} moves`);
  }
  const d = of('auto'), seat = () => d.seats[0]; assert.equal(x.lifeLevel(d, seat()), 'natural'); x.setLifeLevel(d, 'driver', 'big'); assert.equal(x.lifeLevel(d, seat()), 'big'); assert.ok(Object.values(seat().life).every((n) => n <= 1.5)); x.tuneLife(d, 'driver', 'push', 0.4); assert.equal(x.lifeLevel(d, seat()), null);
  x.setLifeLevel(d, 'driver', 'still'); assert.equal(x.lifeLevel(d, seat()), 'still'); x.switchLife(d, 'driver', true); assert.equal(seat().life.push, 0.4); x.changePose(d, 'driver', 'stand'); assert.equal(seat().life.push, 0.4); assert.ok(seat().life.balance > 0); x.plainPosture(d, 'driver'); assert.ok(seat().life);
  const old = of('buggy'); assert.equal(x.lifeLevel(old, old.seats[0]), 'still'); x.setLifeLevel(old, 'driver', 'still'); assert.equal(old.seats[0].life, undefined); x.switchLife(old, 'driver', true); assert.equal(x.lifeLevel(old, old.seats[0]), 'natural');
});
