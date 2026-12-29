import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ configLoader: "runner", server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
after(() => vite.close());
const inspector = await vite.ssrLoadModule("/src/client/ui/studio/MotionModelInspector.ts");
const contract = await vite.ssrLoadModule("/server/shared/viperMotionContract.ts");

const config = () => ({ primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 12, radius: 2, distribution: "ring", staggerMs: 0, seed: 1 }, material: "titanium", lighting: "studio" });

test("applySpatialModel enforces a single instance and removes the model cleanly", () => {
	const base = config();
	const modeled = inspector.applySpatialModel(base, { assetId: "model-1", height: 3, animation: "Walk" });
	assert.equal(modeled.instances.count, 1);
	assert.deepEqual(modeled.model, { assetId: "model-1", height: 3, animation: "Walk" });
	assert.equal(base.instances.count, 12, "does not mutate the input config");
	const primitive = inspector.applySpatialModel(modeled, null);
	assert.equal(primitive.model, undefined);
	assert.equal(primitive.instances.count, 1);
});

test("overlay labels cover the contract overlay kinds exactly", () => {
	assert.deepEqual(Object.keys(inspector.MOTION_OVERLAY_LABELS), contract.MOTION_OVERLAY_KINDS);
	assert.deepEqual(Object.values(inspector.MOTION_OVERLAY_LABELS), ["Scanlines", "Viñeta", "Haces de luz", "Rejilla", "Destello", "Latido"]);
});
