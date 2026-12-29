import assert from "node:assert/strict";
import { after, test } from "node:test";
import { performance } from "node:perf_hooks";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { EditorHierarchyModel } = await server.ssrLoadModule("/src/client/editor/hierarchy/EditorHierarchyModel.ts");
const { sceneTreeRows } = await server.ssrLoadModule("/src/client/editor/explorer/SceneTreeRows.ts");

test("indexed children match a scan after seeded mutations", () => {
  const model = new EditorHierarchyModel();
  let seed = 57231, serial = 0;
  const rand = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n);
  for (let step = 0; step < 2000; step++) {
    const nodes = model.getAllNodes(), node = nodes.length ? nodes[rand(nodes.length)] : null;
    const groups = nodes.filter(n => n.isGroup), parent = groups.length && rand(2) ? groups[rand(groups.length)].id : null;
    switch (rand(7)) {
      case 0: case 1: model.addNode({ id: `n${serial++}`, name: `Node ${step}`, type: "object", parentId: parent, order: rand(20), isGroup: rand(4) === 0 }); break;
      case 2: if (node) model.reparent(node.id, parent); break;
      case 3: if (node) model.reorderChild(node.id, rand(10)); break;
      case 4: if (node) model.removeNode(node.id, false); break;
      case 5: if (node) node.order = rand(20); break;
      case 6: if (node && parent !== node.id && !model.getDescendants(node.id).some(n => n.id === parent)) node.parentId = parent; break;
    }
    const all = model.getAllNodes();
    for (const id of [null, ...all.filter(n => n.isGroup).map(n => n.id)]) {
      assert.deepEqual(model.getChildren(id).map(n => n.id), all.filter(n => n.parentId === id).sort((a, b) => a.order - b.order).map(n => n.id));
    }
  }
});

test("flat rows preserve order, folding and search", () => {
  const model = new EditorHierarchyModel();
  for (const [id, parentId, isGroup, name] of [["a", null, true, "House"], ["b", "a", true, "Room"], ["c", "b", false, "Window"], ["d", null, false, "Door"]]) model.addNode({ id, parentId, isGroup, name, type: "object", order: 0 });
  const ids = (collapsed, q) => sceneTreeRows(model, new Set(collapsed), q).map(r => [r.node.id, r.depth]);
  assert.deepEqual(ids([], ""), [["a", 0], ["b", 1], ["c", 2], ["d", 0]]);
  assert.deepEqual(ids(["a"], ""), [["a", 0], ["d", 0]]);
  assert.deepEqual(ids(["a", "b"], "window"), [["a", 0], ["b", 1], ["c", 2]]);
});

test("flattens ten thousand nodes promptly", () => {
  const model = new EditorHierarchyModel();
  for (let i = 0; i < 10000; i++) model.addNode({ id: `${i}`, name: `Node ${i}`, type: "object", parentId: null, order: i, isGroup: false });
  const start = performance.now();
  assert.equal(sceneTreeRows(model, new Set(), "node").length, 10000);
  assert.ok(performance.now() - start < 500);
});
