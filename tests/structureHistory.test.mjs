import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import * as THREE from "three";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { EditorHierarchyModel } = await server.ssrLoadModule("/src/client/editor/hierarchy/EditorHierarchyModel.ts");
const { EditorGroupManager } = await server.ssrLoadModule("/src/client/editor/hierarchy/EditorGroupManager.ts");
const { EditorCommandHistory, UngroupCommand, RenameNodeCommand, DecoupleCommand } = await server.ssrLoadModule("/src/client/editor/history/EditorCommandHistory.ts");

function setup() {
  const model = new EditorHierarchyModel();
  const add = (id, parentId, order, isGroup = false) => model.addNode({ id, name: id, type: isGroup ? "group" : "object", parentId, order, isGroup, ...(isGroup ? { pivot: { pos: { x: 3, y: 4, z: 5 }, rot: { x: 0, y: 0.6, z: 0, w: 0.8 } }, metadata: { test: { value: 1 } } } : {}) });
  add("outer", null, 2, true); add("before", "outer", 4); add("group", "outer", 7, true);
  add("nested", "group", 3, true); add("leaf", "nested", 0); add("item", "group", 8); add("after", "outer", 10); add("root", null, 9);
  const scene = new THREE.Scene();
  const manager = new EditorGroupManager(model, scene);
  const history = new EditorCommandHistory();
  return { model, manager, history };
}

test("ungroup restores nested hierarchy, ordering and rotated proxy repeatedly", () => {
  const { model, manager, history } = setup();
  const original = structuredClone(model.serialize());
  const selected = [];
  history.execute(new UngroupCommand(model, manager, "group", restored => selected.push(restored)));
  assert.equal(model.getNode("nested").parentId, "outer");
  history.undo();
  assert.deepEqual(model.serialize(), original);
  let proxy = manager.getOrCreatePivotProxy("group");
  assert.deepEqual(proxy.position.toArray(), [3, 4, 5]);
  assert.deepEqual(proxy.quaternion.toArray(), [0, 0.6, 0, 0.8]);
  history.redo(); history.undo();
  assert.deepEqual(model.serialize(), original);
  proxy = manager.getOrCreatePivotProxy("group");
  assert.deepEqual(proxy.quaternion.toArray(), [0, 0.6, 0, 0.8]);
  assert.deepEqual(selected, [false, true, false, true]);
  manager.dispose();
});

test("rename restores both names and broadcasts on every transition; no-op is skipped", () => {
  const { model, manager, history } = setup();
  const node = model.getNode("item"), object = { userData: {} }, broadcasts = [];
  const make = name => new RenameNodeCommand(node, name, object, obj => broadcasts.push(obj.userData.customName));
  const same = make("item");
  if (same.changed) history.execute(same);
  assert.equal(history.canUndo(), false);
  const command = make("Nuevo");
  if (command.changed) history.execute(command);
  assert.equal(node.customName, "Nuevo");
  history.undo();
  assert.equal(node.name, "item"); assert.equal(node.customName, undefined);
  assert.equal(Object.hasOwn(object.userData, "customName"), false);
  history.redo();
  assert.equal(object.userData.customName, "Nuevo");
  assert.deepEqual(broadcasts, ["Nuevo", undefined, "Nuevo"]);
  manager.dispose();
});

test("decouple restores hierarchy and parent pivot without moving objects", () => {
  const { model, manager, history } = setup();
  const object = new THREE.Object3D(); object.position.set(11, 12, 13);
  const resolver = id => id === "item" ? object : null;
  const before = structuredClone(model.serialize());
  const proxy = manager.getOrCreatePivotProxy("group");
  history.execute(new DecoupleCommand(model, manager, "item", resolver));
  assert.equal(model.getNode("item").parentId, null);
  history.undo();
  assert.deepEqual(model.serialize(), before);
  assert.deepEqual(proxy.position.toArray(), [3, 4, 5]);
  assert.deepEqual(proxy.quaternion.toArray(), [0, 0.6, 0, 0.8]);
  assert.deepEqual(object.position.toArray(), [11, 12, 13]);
  history.redo(); history.undo();
  assert.deepEqual(model.serialize(), before);
  manager.dispose();
});
