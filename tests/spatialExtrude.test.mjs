import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
after(() => vite.close());
const contract = await vite.ssrLoadModule("/server/shared/viperMotionContract.ts");
const { spatialExtrudeKey } = await vite.ssrLoadModule("/src/client/ui/studio/SpatialExtrude.ts");

const sp = (extra = {}) => ({ primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "ceramic", lighting: "studio", ...extra });
const logo = { id: "logo", type: "vector", x: 50, y: 50, width: 30, height: 30, viewBox: [0, 0, 100, 100], shapes: [{ id: "v", kind: "path", d: "M10 10 L90 10 L50 90 Z", fill: "#ff0044" }] };
const comp = (extrude, extra = {}) => ({ schemaVersion: 2, name: "x", compatibleTypes: ["loading"], durationMs: 3000, timeline: [],
	layers: [logo, { id: "solido", type: "spatial", x: 50, y: 50, width: 100, height: 100, spatial: sp({ extrude, ...extra }) }] });
const errors = (c) => contract.validateMotionComposition(c, { context: "loading" }).errors;

test("extrude: accepts a vector layer, rejects a missing, non-vector or own reference and model together", () => {
	assert.deepEqual(errors(comp({ vectorLayerId: "logo", depth: 0.5, bevel: 0.05, size: 4 })), []);
	assert.ok(errors(comp({ vectorLayerId: "nadie", depth: 0.5 })).some((e) => e.includes("no existe")));
	assert.ok(errors(comp({ vectorLayerId: "solido", depth: 0.5 })).some((e) => e.includes("propia")));
	const withText = comp({ vectorLayerId: "titulo", depth: 0.5 }); withText.layers.push({ id: "titulo", type: "title", x: 50, y: 50, width: 20, height: 10, content: "A" });
	assert.ok(errors(withText).some((e) => e.includes("vectorial")));
	assert.ok(errors(comp({ vectorLayerId: "logo", depth: 9 })).some((e) => e.includes("depth")));
	assert.ok(errors(comp({ vectorLayerId: "logo", depth: 0.5, extra: 1 })).some((e) => e.includes("clave desconocida")));
	assert.ok(errors(comp({ vectorLayerId: "logo", depth: 0.5 }, { model: { assetId: "02303728-c6cc-46fc-a88d-0201e7db5890" } })).some((e) => e.includes("model")));
});

test("extrude key: changes with the extrusion or the source drawing, not with anything else", () => {
	const e = { vectorLayerId: "logo", depth: 0.5 };
	assert.equal(spatialExtrudeKey(undefined, logo), "");
	assert.equal(spatialExtrudeKey(e, logo), spatialExtrudeKey({ ...e }, { ...logo, x: 10 }));
	assert.notEqual(spatialExtrudeKey(e, logo), spatialExtrudeKey({ ...e, depth: 1 }, logo));
	assert.notEqual(spatialExtrudeKey(e, logo), spatialExtrudeKey(e, { ...logo, shapes: [{ ...logo.shapes[0], d: "M0 0 L100 0 L50 100 Z" }] }));
});
