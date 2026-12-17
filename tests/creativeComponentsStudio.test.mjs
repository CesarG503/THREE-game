import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { createCreativeComponentFromLayers, instantiateComponentInComposition, propagateComponentMasterUpdate, detachPrecompInstance } = await server.ssrLoadModule("/src/client/ui/studio/CreativeComponents.ts");
const { validateMotionComposition } = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");

const base = () => ({ schemaVersion: 2, name: "Test", compatibleTypes: ["death"], durationMs: 1000, layers: [
	{ id: "label", type: "title", content: "HOLA", x: 30, y: 40, width: 20, height: 10, style: { color: "#ABCDEF" } },
	{ id: "box", type: "panel", x: 50, y: 50, width: 20, height: 20, style: { backgroundColor: "#abcdef", borderColor: "#112233" } },
	{ id: "other", type: "panel", x: 90, y: 90, width: 5, height: 5 },
], timeline: [{ target: "box", phase: "enter", at: 0, duration: 300, properties: { opacity: [0, 1] } }] });

test("selection becomes a component whose children live in instance-box space and colors become params", () => {
	const composition = base();
	const { master, bounds } = createCreativeComponentFromLayers(composition, ["label", "box"], "Etiqueta");
	assert.deepEqual(bounds, { x: 40, y: 47.5, width: 40, height: 25 });
	assert.deepEqual(master.layers.map((l) => [l.id, l.x, l.y, l.width, l.height]), [["label", 25, 20, 50, 40], ["box", 75, 60, 50, 80]]);
	assert.deepEqual(Object.keys(master.exposedParams), ["color1", "color2"]);
	assert.equal(master.layers[0].style.color, "var(--vm-color1)");
	assert.equal(master.layers[1].style.backgroundColor, "var(--vm-color1)");
	assert.equal(master.layers[1].style.borderColor, "var(--vm-color2)");
	assert.equal(master.timeline.length, 1);
	assert.equal(composition.layers[0].style.color, "#ABCDEF", "source layers are not mutated");
});

test("create -> instance -> detach restores the original geometry", () => {
	const composition = base();
	const { master, bounds } = createCreativeComponentFromLayers(composition, ["label", "box"], "Etiqueta");
	composition.layers = composition.layers.filter((l) => l.id === "other");
	composition.timeline = [];
	instantiateComponentInComposition(composition, master, { instanceId: "one", ...bounds, paramOverrides: { color1: "#ff0000" } });
	assert.deepEqual(validateMotionComposition(composition).errors, []);
	const detached = detachPrecompInstance(composition, "one");
	assert.deepEqual(detached.map((l) => [l.x, l.y, l.width, l.height]), [[30, 40, 20, 10], [50, 50, 20, 20]]);
});

test("a new instance never rewrites the composition's master; propagation keeps valid overrides", () => {
	const composition = base();
	const { master } = createCreativeComponentFromLayers(composition, ["label"], "Etiqueta");
	instantiateComponentInComposition(composition, master, { instanceId: "one", paramOverrides: { color1: "#ff0000" } });
	composition.precomps[master.id].name = "Editado";
	instantiateComponentInComposition(composition, master, { instanceId: "two" });
	assert.equal(composition.precomps[master.id].name, "Editado");
	const result = propagateComponentMasterUpdate(composition, { ...master, version: 2, name: "Etiqueta v2" });
	assert.equal(result.updatedInstances, 2);
	assert.equal(composition.layers.find((l) => l.id === "one").paramOverrides.color1, "#ff0000");
	assert.equal(composition.precomps[master.id].version, 2);
});

test("short hex and rgba colors also become component params; transparent does not", () => {
	const composition = { schemaVersion: 2, name: "T", compatibleTypes: ["death"], durationMs: 1000, timeline: [], layers: [
		{ id: "a", type: "title", content: "A", x: 50, y: 50, width: 10, height: 10, style: { color: "#fff", backgroundColor: "transparent" } },
		{ id: "b", type: "panel", x: 60, y: 60, width: 10, height: 10, style: { borderColor: "rgba(0, 210, 255, 0.5)" } },
	] };
	const { master } = createCreativeComponentFromLayers(composition, ["a", "b"], "C");
	assert.deepEqual(Object.values(master.exposedParams).map((p) => p.value), ["#fff", "rgba(0,210,255,0.5)"]);
	assert.equal(master.layers[0].style.backgroundColor, "transparent");
	const next = structuredClone(composition);
	assert.ok(instantiateComponentInComposition(next, master, { x: 50, y: 50, width: 20, height: 20 }));
	assert.ok(validateMotionComposition(next, { context: "death" }).composition, "the composition with the instance stays valid");
});

test("text styled by id in the composition CSS keeps its look inside the component", () => {
	const composition = { schemaVersion: 2, name: "W", compatibleTypes: ["death"], durationMs: 1000, timeline: [],
		css: '[data-element-id="titulo"] { letter-spacing: 3px; color: #ffffff; } [data-element-id="datos"] { color: #e7b84c; }',
		layers: [
			{ id: "titulo", type: "title", content: "IMPACTO", x: 50, y: 40, width: 30, height: 10 },
			{ id: "datos", type: "text", content: "x", x: 50, y: 60, width: 30, height: 10 },
		] };
	const { master } = createCreativeComponentFromLayers(composition, ["titulo", "datos"], "C");
	assert.equal(master.layers[0].style.letterSpacing, 3);
	assert.deepEqual(Object.values(master.exposedParams).map((p) => p.value), ["#ffffff", "#e7b84c"]);
	const next = structuredClone(composition);
	assert.ok(instantiateComponentInComposition(next, master, { x: 50, y: 50, width: 30, height: 30 }));
	assert.ok(validateMotionComposition(next, { context: "death" }).composition);
});
