import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { EditorHierarchyModel } = await server.ssrLoadModule("/src/client/editor/hierarchy/EditorHierarchyModel.ts");
const { contextualPick } = await server.ssrLoadModule("/src/client/editor/selection/contextualPick.ts");
const model = new EditorHierarchyModel();
const add = (id, parentId, isGroup = false) => model.addNode({ id, name: id, type: isGroup ? "group" : "wall", parentId, order: 0, isGroup });
add("instancia", null, true); add("casa", "instancia", true); add("cocina", "casa", true); add("silla", "cocina", true); add("pata", "silla"); add("asiento", "silla"); add("mesa", "cocina"); add("ventana", "casa"); add("sala", "casa", true); add("sofa", "sala"); add("arbol", null);

test("a click selects the whole building, and a near miss keeps it", () => {
  assert.equal(contextualPick(model, "ventana", null), "instancia");
  assert.equal(contextualPick(model, "ventana", "instancia"), "instancia");
  assert.equal(contextualPick(model, "pata", "arbol"), "instancia");
});
test("double clicks go in one level at a time, down to the piece", () => {
  const path = []; let now = contextualPick(model, "pata", null);
  for (let i = 0; i < 5; i++) path.push(now = contextualPick(model, "pata", now, true));
  assert.deepEqual(path, ["cocina", "silla", "pata", "pata", "pata"]);
});
test("clicks stay at the level being worked on", () => {
  assert.equal(contextualPick(model, "mesa", "silla"), "mesa");
  assert.equal(contextualPick(model, "asiento", "mesa"), "silla");
  assert.equal(contextualPick(model, "sofa", "silla"), "sala");
  assert.equal(contextualPick(model, "arbol", "silla"), "arbol");
});
test("a piece outside the tree is returned as it is", () => assert.equal(contextualPick(model, "suelta", "silla"), "suelta"));
