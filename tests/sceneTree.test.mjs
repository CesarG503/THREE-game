import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("EditorExplorer updates virtualized window on scroll and keeps tree rows non-shrinking", () => {
  const explorerSrc = readFileSync(new URL("../src/client/editor/explorer/EditorExplorer.ts", import.meta.url), "utf8");
  const systemCss = readFileSync(new URL("../packages/ui-theme-vanilla/src/styles/systemCss.ts", import.meta.url), "utf8");
  assert.match(explorerSrc, /treeContainer\.addEventListener\?\.\("scroll",\s*\(\)\s*=>\s*this\.scheduleWindow\(\)/);
  assert.ok(explorerSrc.includes("treeResizeObserver"));
  assert.ok(explorerSrc.includes("measuredPitch"));
  assert.ok(explorerSrc.includes("rowHeightMeasured"));
  assert.ok(explorerSrc.includes("this.moveInList(node, -1)"));
  assert.ok(explorerSrc.includes("this.moveInList(node, 1)"));
  assert.ok(explorerSrc.includes("btnUp.onmousedown = (e) => e.stopPropagation()"));
  assert.ok(explorerSrc.includes("const fromIndex = siblings.findIndex"));
  assert.match(systemCss, /\.vp-tree-row\s*\{[^}]*flex-shrink:\s*0/s);
});

test("reorderChild moves siblings cleanly even with duplicate or sparse orders", () => {
  const dup = new EditorHierarchyModel();
  for (const id of ["a", "b", "c"]) {
    dup.addNode({ id, name: id, type: "object", parentId: null, order: 0, isGroup: false });
  }
  const moveByIndex = (model, id, by) => {
    const node = model.getNode(id);
    const siblings = model.getChildren(node.parentId);
    const from = siblings.findIndex((s) => s.id === id);
    const to = Math.max(0, Math.min(siblings.length - 1, from + by));
    model.reorderChild(id, to);
  };
  moveByIndex(dup, "c", -1);
  assert.deepEqual(dup.getChildren(null).map((n) => n.id), ["a", "c", "b"]);
  moveByIndex(dup, "a", 1);
  assert.deepEqual(dup.getChildren(null).map((n) => n.id), ["c", "a", "b"]);

  const sparse = new EditorHierarchyModel();
  for (const [id, order] of [["x", 10], ["y", 20], ["z", 30]]) {
    sparse.addNode({ id, name: id, type: "object", parentId: null, order, isGroup: false });
  }
  moveByIndex(sparse, "z", -1);
  assert.deepEqual(sparse.getChildren(null).map((n) => n.id), ["x", "z", "y"]);
});
