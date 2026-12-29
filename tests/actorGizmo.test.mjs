import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

test('actors do not acquire a map rigid body', async () => {
	const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
	try {
		const { regenerateObjectPhysics } = await server.ssrLoadModule('/src/client/core/GamePhysics.ts');
		const object = new THREE.Object3D(), stale = {};
		object.userData = { mapObjectType: 'viper_actor', rigidBody: stale };
		const removed = [], world = { removeRigidBody: body => removed.push(body), createRigidBody: () => { throw Error('unexpected body'); } };
		regenerateObjectPhysics.call({ world }, object);
		assert.deepEqual(removed, [stale]); assert.equal(object.userData.rigidBody, null);
		regenerateObjectPhysics.call({ world }, object); assert.equal(removed.length, 1);
	} finally { await server.close(); }
});

test('gizmo space, cancellation and actor scaling preserve history', async () => {
	const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
	try {
		const { TransformGizmo } = await server.ssrLoadModule('/src/client/editor/TransformGizmo.ts');
		const { createDefaultActor, ACTOR_LIMITS } = await server.ssrLoadModule('/server/shared/actorContract.ts');
		const scene = new THREE.Scene(), actor = new THREE.Object3D();
		actor.userData = { uuid: 'a', mapObjectType: 'viper_actor', logicProperties: { actor: createDefaultActor() }, originalScale: { x: 1, y: 1, z: 1 } }; scene.add(actor);
		const history = [], game = { sceneManager: { scene }, actorSystem: { notifyEdited() {} }, broadcastObjectUpdate() {}, editorHistory: { execute(command) { history.push(command); command.execute(); } }, interaction: { begin: () => true, end() {} } };
		const canvas = { style: {}, addEventListener() {}, removeEventListener() {} };
		globalThis.window = { addEventListener() {}, removeEventListener() {} };
		globalThis.document = { exitPointerLock() {} };
		game.sceneManager.camera = new THREE.PerspectiveCamera(); game.sceneManager.renderer = { domElement: canvas };
		const gizmo = new TransformGizmo(game, {}); gizmo.target = actor;
		gizmo.syncProxyFromTarget = () => {}; gizmo.updateSize = () => {};

		gizmo.setSpace('world'); assert.equal(gizmo.space, 'world'); assert.equal(gizmo.controls.space, 'world');
		gizmo.setMode('rotate'); assert.equal(gizmo.controls.space, 'world');
		gizmo.setMode('scale'); assert.equal(gizmo.controls.space, 'local');
		gizmo.handleMouseDown(); gizmo.proxy.scale.set(100, 1, 1); gizmo.handleObjectChange();
		assert.equal(actor.userData.logicProperties.actor.scale, ACTOR_LIMITS.scaleMax); assert.equal(history.length, 0);
		gizmo.handleMouseUp(); assert.equal(history.length, 1); history[0].undo(); assert.equal(actor.userData.logicProperties.actor.scale, 1);
		gizmo.proxy.scale.set(1, 1, 1); gizmo.handleMouseDown(); gizmo.proxy.scale.set(0.01, 1, 1); gizmo.handleObjectChange(); assert.equal(actor.userData.logicProperties.actor.scale, ACTOR_LIMITS.scaleMin);
		assert.equal(gizmo.cancelInteraction(), true); assert.equal(actor.userData.logicProperties.actor.scale, 1); assert.equal(history.length, 1); assert.equal(gizmo.cancelInteraction(), false);
		gizmo.setMode('translate'); gizmo.handleMouseDown(); gizmo.proxy.position.x += 4; gizmo.handleObjectChange(); assert.equal(actor.position.x, 4); gizmo.cancelInteraction(); assert.equal(actor.position.x, 0); assert.equal(history.length, 1);
	} finally { delete globalThis.document; delete globalThis.window; await server.close(); }
});
