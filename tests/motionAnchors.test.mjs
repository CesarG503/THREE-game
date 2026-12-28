import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { motionLayerBox } = await server.ssrLoadModule("/src/client/ui/studio/MotionLayout.ts");
const { validateMotionComposition, buildMotionSchema } = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");

test("layers without anchor keep plain screen percentages", () => {
	assert.deepEqual(motionLayerBox({ x: 20, y: 30, width: 40, height: 10 }), { left: "20%", top: "30%", width: "40%", height: "10%" });
});

test("anchored layers are measured horizontally from their side in safe-stage units", () => {
	const tl = motionLayerBox({ x: 12, y: 8, width: 18, height: 2, anchor: "top-left" });
	assert.equal(tl.left, "calc(min(100cqw, 177.778cqh) * 0.12)");
	assert.equal(tl.top, "8%", "vertical offsets stay screen percentages (portrait)");
	assert.equal(tl.width, "calc(min(100cqw, 177.778cqh) * 0.18)", "anchored layers keep their design width");
	const br = motionLayerBox({ x: 90, y: 95, anchor: "bottom-right" });
	assert.equal(br.left, "calc(100cqw - min(100cqw, 177.778cqh) * 0.1)");
	assert.equal(br.top, "95%");
	const c = motionLayerBox({ x: 50, y: 50, anchor: "center" });
	assert.equal(c.left, "calc(100cqw / 2 + min(100cqw, 177.778cqh) * 0)");
});

test("keepAspect sizes the box against the 16:9 safe stage", () => {
	const box = motionLayerBox({ x: 50, y: 50, width: 40, height: 71.1, keepAspect: true });
	assert.equal(box.width, "calc(min(100cqw, 177.778cqh) * 0.4)");
	assert.equal(box.height, "calc(min(56.25cqw, 100cqh) * 0.711)");
});

test("the contract validates anchor and keepAspect and publishes them in the schema", () => {
	const base = (layer) => ({ schemaVersion: 2, name: "A", compatibleTypes: ["hud"], durationMs: 1000, timeline: [], layers: [{ id: "a", type: "panel", x: 10, y: 10, width: 10, height: 10, ...layer }] });
	assert.deepEqual(validateMotionComposition(base({ anchor: "top-left", keepAspect: true }), { context: "hud" }).errors, []);
	assert.ok(validateMotionComposition(base({ anchor: "middle" }), { context: "hud" }).errors.length > 0);
	assert.ok(validateMotionComposition(base({ keepAspect: "yes" }), { context: "hud" }).errors.length > 0);
	const layerSchema = buildMotionSchema().properties.layers.items.properties;
	assert.ok(layerSchema.anchor.enum.includes("bottom-right"));
});
