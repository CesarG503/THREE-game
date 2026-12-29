import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
globalThis.self ??= globalThis;
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
after(() => server.close());
const { VehicleSystem } = await server.ssrLoadModule('/src/client/vehicles/VehicleSystem.ts');

const scene = (driver) => {
	const collider = {}, let_go = [], bike = { userData: { uuid: 'v', vehicleDriver: driver, logicProperties: {} } };
	const system = Object.create(VehicleSystem.prototype);
	Object.assign(system, { game: { networkManager: { remotePlayers: new Map([['ana', { state: {}, getCollider: () => collider }]]) } }, physicsOf: () => ({ releaseRider: (...x) => let_go.push(x), reset() {} }) });
	return { system, bike, collider, let_go };
};

test('whoever gets off is let out of the vehicle on the other screens', () => {
	const { system, bike, collider, let_go } = scene('ana');
	system.letRiderOut(bike, system.game.networkManager.remotePlayers.get('ana'));
	assert.equal(let_go.length, 1); assert.equal(let_go[0][1], collider); assert.ok(let_go[0][2] >= 1);
	system.letRiderOut(bike, undefined); assert.equal(let_go.length, 1);
});

for (const freed of [false, true]) test(`it does not depend on whether the room frees the seat ${freed ? 'before' : 'after'} the vehicle is told parked`, () => {
	const { system, bike, let_go } = scene(freed ? undefined : 'ana');
	Object.defineProperty(system, 'bikes', { value: [bike] });
	Object.assign(system, { validNetworkState: () => true, receiveOperation() {}, durability: { receive() {} }, boost: { receive() {} }, remoteMotionSamples: new Map(), networkGravityFrame: () => undefined });
	// Everything after the release needs a whole world: only the release matters here.
	system.applyRemoteTransform = () => { throw new Error('enough'); };
	assert.throws(() => system.receivePark('ana', { uuid: 'v', seat: 'driver', position: [0, 0, 0], yaw: 0 }), /enough|undefined|null/);
	assert.equal(let_go.length, 1);
});
