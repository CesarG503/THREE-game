import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createServer } from "vite";

let vite, history, EditorCommandHistory;
before(async () => {
	vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
	history = await vite.ssrLoadModule("/src/client/editor/history/objectHistory.ts");
	({ EditorCommandHistory } = await vite.ssrLoadModule("/src/client/editor/history/EditorCommandHistory.ts"));
});
after(() => vite.close());

function setup() {
	const scene = new THREE.Scene(), sent = [];
	const add = (data) => {
		const object = new THREE.Object3D();
		object.position.set(data.pos.x, data.pos.y, data.pos.z);
		object.userData = { isEditableMapObject: true, mapObjectType: data.type, uuid: data.uuid, logicProperties: data.logicProperties, parentId: data.parentId };
		scene.add(object);
		return object;
	};
	const game = {
		sceneManager: { scene }, editorHistory: new EditorCommandHistory(), networkManager: { sendEditorRemove: (id) => sent.push(`-${id}`) },
		_loadSingleMapObject: add, broadcastObjectUpdate: (object) => sent.push(`+${object.userData.uuid}`),
		deleteObjectByUuid: (id) => scene.remove(scene.children.find((child) => child.userData.uuid === id)),
	};
	const get = (id) => scene.children.find((child) => child.userData.uuid === id);
	return { game, add, get, sent };
}
const actor = (uuid, name) => ({ type: "viper_actor", uuid, pos: { x: 1, y: 0, z: 2 }, logicProperties: { actor: { name } }, parentId: "g1" });

test("deleting several characters is one step and brings back each one whole", () => {
	const { game, add, get, sent } = setup();
	history.removeRecoverable(game, [add(actor("a", "Ana")), add(actor("b", "Beto"))]);
	assert.equal(get("a") ?? get("b"), undefined);
	assert.equal(game.editorHistory.undo(), true);
	assert.equal(get("a").userData.logicProperties.actor.name, "Ana");
	assert.equal(get("b").userData.parentId, "g1");
	assert.equal(game.editorHistory.canUndo(), false);
	game.editorHistory.redo();
	assert.equal(get("a"), undefined);
	assert.deepEqual(sent, ["-a", "-b", "+a", "+b", "-a", "-b"]);
});

test("redoing a creation keeps what changed after placing it", () => {
	const { game, add, get } = setup(), placed = add(actor("a", "Ana"));
	history.recordCreated(game, placed);
	assert.ok(get("a"));
	placed.userData.logicProperties.actor.name = "Otra";
	game.editorHistory.undo();
	assert.equal(get("a"), undefined);
	game.editorHistory.redo();
	assert.equal(get("a").userData.logicProperties.actor.name, "Otra");
});

test("a drag is one step; a click that moves nothing is none", () => {
	const { game, add, get } = setup(), object = add(actor("a", "Ana")), start = history.poseOf(object);
	history.recordMoved(game, object, start);
	assert.equal(game.editorHistory.canUndo(), false);
	object.position.x = 5;
	history.recordMoved(game, object, start);
	game.editorHistory.undo();
	assert.equal(get("a").position.x, 1);
	game.editorHistory.redo();
	assert.equal(get("a").position.x, 5);
});

test("placing any piece can be undone; roads keep their own history", () => {
	const { game, add } = setup();
	history.recordCreated(game, add({ type: "wall", uuid: "w", pos: { x: 0, y: 0, z: 0 }, logicProperties: null }));
	assert.equal(game.editorHistory.canUndo(), true);
	game.editorHistory.clear();
	const road = add({ type: "road_track", uuid: "r", pos: { x: 0, y: 0, z: 0 }, logicProperties: null });
	road.userData.isRoadTrack = true;
	history.recordCreated(game, road);
	assert.equal(game.editorHistory.canUndo(), false);
	const pivot = add({ type: "group_pivot", uuid: "g", pos: { x: 0, y: 0, z: 0 }, logicProperties: null }), before = history.poseOf(pivot);
	pivot.userData.isEditorGroupPivot = true;
	pivot.position.x += 1;
	history.recordMoved(game, pivot, before);
	assert.equal(game.editorHistory.canUndo(), false);
});
