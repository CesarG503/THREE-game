import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as THREE from "three";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { moveMovementRoutes } = await server.ssrLoadModule("/src/client/utils/MovementRoutes.ts");
const { moveRoutes } = await server.ssrLoadModule("/src/client/editor/clipboard/EditorClipboard.ts");

const door = () => ({
	sequences: [
		{ name: "Abrir", active: true, waypoints: [{ type: "move", x: 1, y: 0, z: 0, rotation: { x: 0, y: 0, z: 0 } }, { type: "wait_signal", signalId: "b" }, { type: "move", x: 3, y: 0, z: 0, rotation: { x: 0, y: 0, z: 0 } }], currentState: { wpIndex: 0, segmentStart: { x: 1, y: 0, z: 0 } } },
		{ name: "Cabina", relative: true, waypoints: [{ x: 0, y: 3, z: 0 }] },
	],
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test("a copied door opens at its own place and the original is untouched", () => {
	const original = door(), copy = moveRoutes(original, { x: 10, y: 2, z: -5 });
	const [first, signal, last] = copy.sequences[0].waypoints;
	assert.deepEqual([first.x, first.y, first.z, last.x], [11, 2, -5, 13]);
	assert.deepEqual(signal, { type: "wait_signal", signalId: "b" });
	assert.equal(copy.sequences[0].currentState.segmentStart.x, 11);
	assert.deepEqual(copy.sequences[1], original.sequences[1]);
	assert.deepEqual(original, door());
});

test("turning the house turns the route and its stops, and undoing it brings them back", () => {
	const delta = new THREE.Matrix4().makeRotationY(Math.PI / 2);
	const turned = moveMovementRoutes(door(), delta), stop = turned.sequences[0].waypoints[2];
	near(stop.x, 0); near(stop.z, -3); near(stop.rotation.y, Math.PI / 2); near(stop.rotY, Math.PI / 2);
	const back = moveMovementRoutes(turned, delta.clone().invert()).sequences[0].waypoints[2];
	near(back.x, 3); near(back.z, 0); near(back.rotation.y, 0);
});

test("old maps with loose waypoints move too, and objects without movement stay the same", () => {
	assert.equal(moveMovementRoutes({ waypoints: [{ x: 1, y: 1, z: 1 }] }, new THREE.Matrix4().makeTranslation(1, 0, 0)).waypoints[0].x, 2);
	const plain = { targetUuid: "x" };
	assert.equal(moveMovementRoutes(plain, new THREE.Matrix4()), plain);
});
