import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

let vite, FuelZoneSystem;
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ FuelZoneSystem } = await vite.ssrLoadModule('/src/client/fuel/FuelZoneSystem.ts'));
});
after(async () => { await vite?.close(); });
function setup({ remaining = 10, allowed = true, driver = false, localId = 'a' } = {}) {
  const collider = { isValid: () => true }, body = { isValid: () => true, collider: () => collider, numColliders: () => 1 };
  const zone = new THREE.Object3D(); Object.assign(zone.userData, { uuid: 'z', mapObjectType: 'fuel_zone', rigidBody: { ...body, collider: () => ({ contactCollider: () => true }) }, logicProperties: { fuelLimited: true, fuelCapacity: 10, fuelRemaining: remaining, fuelRate: 10, refuelVehicles: allowed } });
  zone.fuelZoneVisual = { update() {} };
  const bike = new THREE.Object3D(); Object.assign(bike.userData, { uuid: 'v', mapObjectType: 'motorbike', rigidBody: body, logicProperties: { consumableUse: 0, maxConsumableUse: 10 } });
  const scene = new THREE.Scene(); scene.add(zone, bike); const sent = [];
  const networkManager = { isConnected: true, playerId: localId, remotePlayers: new Map([[localId === 'a' ? 'b' : 'a', { state: {}, collider, currentPosition: new THREE.Vector3() }]]), sendPlayerAction: (action, data) => sent.push({ action, data }) };
  const game = { networkManager, sceneManager: { scene }, vehicleSystem: { mounted: driver ? bike : null, seat: 'driver' }, character: {} };
  return { system: new FuelZoneSystem(game), bike, zone, networkManager, sent };
}
test('driver and parked vehicle refill; exhausted or forbidden station does not', () => {
  for (const driver of [false, true]) {
    const s = setup({ driver }); s.system.update(.1);
    assert.equal(s.bike.userData.logicProperties.consumableUse, 1);
    assert.equal(s.zone.userData.logicProperties.fuelRemaining, 9);
  }
  for (const options of [{ remaining: 0 }, { allowed: false }]) {
    const s = setup(options); s.system.update(.1); assert.equal(s.bike.userData.logicProperties.consumableUse, 0);
  }
});
test('interaction starts refilling the driver after pressing F', () => {
  const s = setup({ driver: true }); s.zone.userData.logicProperties.fuelActivation = 'interact';
  s.system.update(.1); assert.equal(s.bike.userData.logicProperties.consumableUse, 0);
  assert.equal(s.system.interaction.press(), true); s.system.update(.1);
  assert.equal(s.bike.userData.logicProperties.consumableUse, 1);
});
test('requests reject invalid quantities and replayed request ids', () => {
  const s = setup(); s.system.update(.1); s.networkManager.remotePlayers.get('b').state.motorbike = { uuid: 'v', seat: 'driver' };
  const demand = { key: 'vehicle:v', kind: 'vehicle', vehicleId: 'v', fuel: 0, maxFuel: 10 };
  for (const value of [NaN, -1, Infinity, -Infinity]) for (const field of ['fuel', 'maxFuel']) {
    s.system.receiveAction('b', 'fuelZoneRequest', { requestId: 'bad', targets: [{ ...demand, [field]: value }] });
    assert.equal(s.system.requests.size, 0);
  }
  const request = { requestId: 'once', targets: [demand] };
  s.system.receiveAction('b', 'fuelZoneRequest', request); s.system.update(.1);
  const count = s.sent.filter(x => x.action === 'fuelZoneSupply').length;
  s.system.receiveAction('b', 'fuelZoneRequest', request); s.system.update(.1);
  assert.equal(s.sent.filter(x => x.action === 'fuelZoneSupply').length, count);
});
test('supply rejects nonfinite or negative reserve and grant amounts', () => {
  const s = setup({ localId: 'b' }); s.system.update(.1);
  const supply = { sequence: 1, zones: [{ uuid: 'z', remaining: 5 }], grants: [{ playerId: 'a', requestId: '', key: 'vehicle:v', vehicleId: 'v', zoneId: 'z', amount: 1 }], acks: [] };
  for (const value of [NaN, -1, Infinity, -Infinity]) {
    s.system.receiveAction('a', 'fuelZoneSupply', { ...supply, zones: [{ uuid: 'z', remaining: value }] });
    s.system.receiveAction('a', 'fuelZoneSupply', { ...supply, grants: [{ ...supply.grants[0], amount: value }] });
    assert.equal(s.system.receivedSequence, -1); assert.equal(s.zone.userData.logicProperties.fuelRemaining, 10);
  }
  s.system.receiveAction('a', 'fuelZoneSupply', supply); assert.equal(s.zone.userData.logicProperties.fuelRemaining, 5);
});
