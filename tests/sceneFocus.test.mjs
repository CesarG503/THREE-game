import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { EditorHierarchyModel } = await server.ssrLoadModule("/src/client/editor/hierarchy/EditorHierarchyModel.ts");
const { SceneFocus } = await server.ssrLoadModule("/src/client/editor/scene/SceneFocus.ts");

function house() {
  const model = new EditorHierarchyModel(), objects = [], game = { editing: true };
  const add = (id, parentId, isGroup = false) => { model.addNode({ id, name: id, type: isGroup ? "group" : "wall", parentId, order: 0, isGroup }); if (!isGroup) objects.push({ visible: true, userData: { uuid: id, isEditableMapObject: true } }); };
  add("casa", null, true); add("techo", "casa", true); add("teja", "techo"); add("cocina", "casa", true); add("mesa", "cocina"); add("silla", "cocina"); add("arbol", null);
  const focus = new SceneFocus(model, () => objects, () => game.editing);
  const drawn = () => { focus.beforeRender(); const seen = objects.filter((o) => o.visible).map((o) => o.userData.uuid); focus.afterRender(); return seen; };
  return { model, objects, focus, drawn, game, add };
}

test("hides only while drawing and gives back exactly what was there", () => {
  const { focus, drawn, objects } = house();
  objects[1].visible = false; // the table was already hidden by something else
  const before = JSON.stringify(objects);
  focus.setHidden(["techo"], true);
  assert.deepEqual(drawn(), ["silla", "arbol"]);
  assert.equal(JSON.stringify(objects), before, "nothing is written on the objects");
  focus.beforeRender(); focus.beforeRender(); focus.afterRender();
  assert.equal(JSON.stringify(objects), before, "two starts in a row do not lose the state");
});
test("isolates a room, and playing shows everything", () => {
  const { focus, drawn, game } = house();
  focus.isolate(["cocina"]);
  assert.deepEqual(drawn(), ["mesa", "silla"]);
  assert.equal(focus.isHidden("casa"), false, "what contains the room is not hidden itself");
  assert.equal(focus.isHidden("techo"), true);
  game.editing = false; assert.equal(drawn().length, 4); game.editing = true;
  focus.showAll(); assert.equal(drawn().length, 4);
});
test("follows the tree: new pieces and changes of parent", () => {
  const { focus, drawn, model, add } = house();
  focus.setHidden(["techo"], true); drawn();
  add("viga", "techo"); assert.ok(!drawn().includes("viga"));
  model.reparent("mesa", "techo"); assert.ok(!drawn().includes("mesa"));
  model.reparent("teja", null); assert.ok(drawn().includes("teja"));
});
test("showing something inside a hidden group opens the group", () => {
  const { focus, drawn } = house();
  focus.setHidden(["casa"], true); focus.setHidden(["mesa"], false);
  assert.ok(drawn().includes("mesa"));
});
test("a lock covers what is inside and protects what contains it", () => {
  const { focus, objects } = house();
  focus.setLocked(["cocina"], true);
  assert.deepEqual(["mesa", "cocina", "casa", "techo", "arbol"].map((id) => focus.isProtected(id)), [true, true, true, false, false]);
  assert.deepEqual(objects.map((o) => focus.canPick(o)), [true, false, false, true]);
  focus.setLocked(["mesa"], false); assert.equal(focus.isLocked("silla"), false);
});
test("forgets nodes that no longer exist", () => {
  const { focus, model } = house();
  focus.isolate(["arbol"]); focus.setHidden(["mesa"], true); model.removeNode("arbol"); model.removeNode("mesa"); focus.prune();
  assert.equal(focus.active, false);
});
