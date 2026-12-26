import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('a character takes the lift wherever it is placed: calls it, waits for the doors, rides and walks out, also if somebody sends it away', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { startRelativeSequence, stepRelativeSequence } = await server.ssrLoadModule('/src/client/utils/RelativeMotion.ts');
    const { liftOf, liftLandings, nearestLanding, rideLift } = await server.ssrLoadModule('/src/client/utils/Lifts.ts');
    const { collectionEntry } = await server.ssrLoadModule('/src/client/procedural/collection/Collection.ts');
    const place = new THREE.Matrix4().compose(new THREE.Vector3(20, 1, 7), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.1), new THREE.Vector3(1, 1, 1));
    const body = { setNextKinematicTranslation() {}, setNextKinematicRotation() {} };
    const parts = collectionEntry('lift_4').data.objects.map((o) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(o.pos.x, o.pos.y, o.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), new THREE.Vector3(1, 1, 1)).premultiply(place);
      const obj = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), userData: { uuid: o.uuid, originalScale: o.originalScale, rigidBody: body, logicProperties: structuredClone(o.logicProperties ?? {}) } };
      m.decompose(obj.position, obj.quaternion, new THREE.Vector3()); return obj;
    });
    const byId = new Map(parts.map((p) => [p.userData.uuid, p])), cabin = parts.find(liftOf), landings = liftLandings(cabin), pressed = [];
    const emit = (id) => { for (const p of parts) for (const s of p.userData.logicProperties.sequences ?? []) if (s.triggerSignals.includes(id)) startRelativeSequence(p, s); };
    const press = (id) => { pressed.push(id); emit(id); };
    assert.equal(landings.length, 4); assert.ok(landings.every(({ stop }) => byId.has(stop.call) && byId.has(stop.go) && byId.has(stop.door)));
    const open = (i) => Math.abs(byId.get(landings[i].stop.door).userData.logicProperties.motionOffset?.x ?? 0) > 0.6;
    const front = new THREE.Vector3().subVectors(landings[0].landing, landings[0].inside).normalize();
    const take = (from, to, meddle = () => {}) => {
      const position = landings[from].landing.clone().addScaledVector(front, 2), ride = { key: 'a', from: nearestLanding(landings, position.y), step: 'call', time: 0, asked: 0, still: 2, height: 0 };
      assert.equal(ride.from, from); pressed.length = 0;
      let state = 'going', seconds = 0, last = position.clone();
      while (state === 'going' && seconds < 120) {
        seconds += 0.05; meddle(seconds, ride);
        for (const p of parts) for (const s of p.userData.logicProperties.sequences ?? []) if (s.active) stepRelativeSequence(p, s, 0.05, emit);
        state = rideLift(ride, cabin, (id) => byId.get(id), to, { position, press, hold: (at) => position.copy(at), walk: (target) => { const way = target.clone().sub(position).setY(0), left = way.length(); position.add(way.multiplyScalar(Math.min(1, 0.09 / (left || 1)))); return left < 0.05; } }, 0.05);
        const depth = position.clone().sub(landings[0].inside).dot(front);
        if (depth < 1.45 && depth > 1.1) assert.ok(open(from) || open(to), 'nobody goes through closed doors');
        assert.ok(Math.abs(position.y - last.y) < 0.14, 'it goes up with the floor, whose easing peaks at 2.7 m/s'); last.copy(position);
      }
      assert.equal(state, 'done'); assert.ok(position.distanceTo(landings[to].landing) < 0.06, `${position.toArray()}`); return seconds;
    };
    assert.ok(take(0, 3) < 30); assert.deepEqual(pressed, [landings[0].stop.call, landings[3].stop.go]);
    take(3, 1); take(2, 0);
    let sent = false; take(0, 2, (_s, ride) => { if (!sent && ride.step === 'travel' && ride.height > 1) { sent = true; emit(landings[3].stop.call); } }); assert.ok(sent);
    assert.equal(rideLift({ key: 'x', from: 1, step: 'call', time: 0, asked: 0, still: 0, height: 0 }, cabin, () => null, 9, {}, 0.1), 'failed');
  } finally { await server.close(); }
});
