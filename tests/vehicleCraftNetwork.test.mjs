import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTrack } from './support/vehicleTrack.mjs';

let kit, contract;
before(async () => { kit = await vehicleTrack(); contract = await kit.load('/server/shared/vehicleContract.ts'); });
after(() => kit.server.close());

function definition(kind) {
  const base = kit.freshVehicle('buggy'), profile = contract.familyProfiles(kind)[0];
  return { d: contract.normalizeVehicle({ ...base.definition, controller: kind, handling: { ...base.definition.handling, ...profile.handling }, craft: { kind: kind === 'hover' ? 'hover' : 'legs', ...profile.craft } }), logic: profile.drive };
}

test('craft power and position travel in the existing network state', () => {
  for (const kind of ['hover', 'creature']) {
    const { d, logic } = definition(kind), a = kit.track(), v = a.add({ definition: d, logic, uuid: kind });
    assert.ok(a.ride(v)); a.run(3, { forward: true });
    const packet = JSON.parse(JSON.stringify(a.system.getNetworkState()));
    assert.ok(packet.power > 0 && packet.power <= 1 && a.system.validNetworkState(packet), JSON.stringify(packet));
    const remote = { state: { motorbike: packet } }, network = { playerId: 'viewer', remotePlayers: new Map([['driver', remote]]) };
    const b = kit.track({ network }), copy = b.add({ definition: d, logic, uuid: kind });
    for (let n = 0; n < 30; n++) b.system.syncRemote(0.05);
    assert.equal(copy.userData.vehicleMotion.power, packet.power);
    assert.ok(copy.position.distanceTo(new kit.THREE.Vector3(packet.position.x, packet.position.y, packet.position.z)) < 3);
  }
});

test('half a gamepad trigger is preserved for both families', () => {
  for (const kind of ['hover', 'creature']) {
    const { d, logic } = definition(kind), t = kit.track(), v = t.add({ definition: d, logic });
    assert.ok(t.ride(v));
    const pad = { throttle: 0.5, steer: 0, a: false, b: false, x: false, lookX: 0, lookY: 0, pressed: {} };
    t.game.inputManager.pollPad = () => pad;
    const seen = [], step = t.system.wheeled.step.bind(t.system.wheeled);
    t.system.wheeled.step = (...args) => { seen.push(args[5]); return step(...args); };
    t.run(0.3);
    assert.equal(seen.at(-1).throttle, 0.5, kind);
  }
});
