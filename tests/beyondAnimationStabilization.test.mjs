import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
	server: { middlewareMode: true, hmr: false },
	appType: "custom",
	logLevel: "error",
});
const [contract, quickEditor, screenCards] = await Promise.all([
	vite.ssrLoadModule("/server/shared/viperMotionContract.ts"),
	vite.ssrLoadModule("/src/client/ui/screens/MotionQuickEditor.ts"),
	vite.ssrLoadModule("/src/client/ui/screens/ScreenCards.ts"),
]);
after(() => vite.close());

const { validateMotionComposition } = contract;
const { syncMotionLayersFromElements } = quickEditor;
const { buildDeathThumbnailComposition } = screenCards;

function sampleRichV2Composition() {
	return {
		schemaVersion: 2,
		name: "Estabilización RC1",
		compatibleTypes: ["death"],
		durationMs: 3000,
		spatialScene: {
			camera: { position: [0, 3, 12], target: [0, 0, 0], fov: 45 },
			lighting: "cool",
		},
		layers: [
			{
				id: "ring",
				type: "vector",
				x: 50,
				y: 50,
				width: 30,
				height: 30,
				viewBox: [0, 0, 100, 100],
				shapes: [{ id: "dot", kind: "circle", cx: 50, cy: 15, r: 4, fill: "#00d2ff" }],
				geometry: { kind: "radial", count: 8, radius: 36, orientation: "radial" },
			},
			{
				id: "core",
				type: "spatial",
				x: 50,
				y: 50,
				width: 24,
				height: 24,
				spatial: {
					primitive: "torus",
					dimensions: [0.8, 0.2, 0.8],
					position: [0, 0, 0],
					rotation: [0, 0, 0],
					scale: [1, 1, 1],
					instances: { count: 4, radius: 2, distribution: "ring", staggerMs: 20, seed: 1 },
					material: "cyan",
					lighting: "cool",
					pivot: [0, 0.25, 0],
				},
			},
			{
				id: "title",
				type: "title",
				content: "CAÍDO",
				x: 50,
				y: 25,
				width: 60,
				height: 12,
				group: "header",
				split: { by: "chars" },
				style: { color: "#ffffff", fontFamily: "rajdhani", mixBlendMode: "screen" },
			},
			{
				id: "respawn",
				type: "action_button",
				action: "respawn",
				content: "Reaparecer",
				x: 50,
				y: 80,
				width: 25,
				height: 8,
				style: {},
			},
		],
		timeline: [
			{
				target: "title",
				phase: "enter",
				at: 0,
				duration: 900,
				properties: { opacity: [0, 1], rotate: [-12, 0] },
				keyframeTimes: { opacity: [0, 900], rotate: [0, 900] },
				ease: "outCubic",
			},
			{
				target: "core",
				phase: "enter",
				at: 0,
				duration: 1200,
				properties: { spatialRotationY: [0, 180] },
				keyframeTimes: { spatialRotationY: [0, 1200] },
				ease: "inOutSine",
			},
		],
	};
}

test("Entrega 0: syncMotionLayersFromElements conserva geometry, spatial, split, group y normaliza blendMode -> mixBlendMode", () => {
	const motion = sampleRichV2Composition();
	const elements = [
		{ id: "ring", type: "vector", content: "", x: 50, y: 50, width: 30, height: 30, style: {} },
		{ id: "core", type: "spatial", content: "", x: 50, y: 50, width: 24, height: 24, style: {} },
		{
			id: "title",
			type: "title",
			content: "ACTUALIZADO",
			x: 50,
			y: 25,
			width: 60,
			height: 12,
			style: { color: "#00d2ff", fontFamily: "rajdhani", blendMode: "overlay" },
		},
		{ id: "respawn", type: "action_button", action: "respawn", content: "Reaparecer", x: 50, y: 80, width: 25, height: 8, style: {} },
	];

	syncMotionLayersFromElements(motion, elements);
	const validation = validateMotionComposition(motion, { context: "death" });
	assert.deepEqual(validation.errors, [], `Errores inesperados: ${validation.errors.join("; ")}`);

	const ring = motion.layers.find((l) => l.id === "ring");
	const core = motion.layers.find((l) => l.id === "core");
	const title = motion.layers.find((l) => l.id === "title");

	assert.equal(ring?.geometry?.kind, "radial");
	assert.equal(ring?.geometry?.count, 8);
	assert.equal(core?.spatial?.primitive, "torus");
	assert.deepEqual(core?.spatial?.pivot, [0, 0.25, 0]);
	assert.equal(title?.content, "ACTUALIZADO");
	assert.equal(title?.group, "header");
	assert.equal(title?.split?.by, "chars");
	assert.equal(title?.style?.mixBlendMode, "overlay");
	assert.equal(motion.timeline.length, 2);
});

test("Entrega 0: buildDeathThumbnailComposition conserva geometry y spatial en composiciones v2", () => {
	const motion = sampleRichV2Composition();
	const screen = {
		id: "test-screen",
		name: "Test",
		elements: [
			{ id: "ring", type: "vector", content: "", x: 50, y: 50, width: 30, height: 30, style: {} },
			{ id: "core", type: "spatial", content: "", x: 50, y: 50, width: 24, height: 24, style: {} },
			{ id: "title", type: "title", content: "CAÍDO", x: 50, y: 25, width: 60, height: 12, style: { color: "#ffffff", blendMode: "screen" } },
			{ id: "respawn", type: "action_button", action: "respawn", content: "Reaparecer", x: 50, y: 80, width: 25, height: 8, style: {} },
		],
		motion,
	};

	const thumb = buildDeathThumbnailComposition(screen);
	assert.ok(thumb, "buildDeathThumbnailComposition no debe devolver null para composiciones espaciales/radiales válidas");
	const ring = thumb.layers.find((l) => l.id === "ring");
	const core = thumb.layers.find((l) => l.id === "core");
	const title = thumb.layers.find((l) => l.id === "title");
	assert.equal(ring?.geometry?.kind, "radial");
	assert.equal(core?.spatial?.primitive, "torus");
	assert.equal(title?.style?.mixBlendMode, "screen");
});

test("P0: stale legacy elements never rebuild a directly authored composition (THE WALL death screen)", () => {
	const motion = {
		schemaVersion: 2, name: "Impacto", compatibleTypes: ["death"], durationMs: 2000,
		layers: [
			{ id: "reticula", type: "vector", x: 50, y: 50, width: 40, height: 40, viewBox: [0, 0, 100, 100], shapes: [{ id: "c", kind: "circle", cx: 50, cy: 50, r: 40, fill: "none", stroke: "#00d2ff", strokeWidth: 2 }] },
			{ id: "titulo", type: "title", content: "CAÍSTE", x: 50, y: 30, width: 60, height: 10, style: {} },
		],
		timeline: [{ target: "reticula", phase: "enter", at: 0, duration: 400, properties: { opacity: [0, 1] } }, { target: "titulo", phase: "enter", at: 0, duration: 400, properties: { opacity: [0, 1] } }],
	};
	const before = JSON.stringify(motion);
	const staleElements = [
		{ id: "elem_title", type: "title", content: "HAS MUERTO", x: 50, y: 40, width: 60, height: 10, style: {} },
		{ id: "elem_panel_bg", type: "panel", x: 50, y: 50, width: 100, height: 100, style: {} },
	];
	syncMotionLayersFromElements(motion, staleElements);
	assert.equal(JSON.stringify(motion), before);
	assert.deepEqual(validateMotionComposition(motion, { context: "death" }).errors, []);
	const thumb = buildDeathThumbnailComposition({ elements: staleElements, motion });
	assert.deepEqual(thumb.layers.map((l) => l.id), ["reticula", "titulo"]);
});

test("P0: elements that are a view of the composition still sync (rename and delete reach the layers)", () => {
	const motion = { schemaVersion: 2, name: "Q", compatibleTypes: ["death"], durationMs: 1000, layers: [
		{ id: "a", type: "title", content: "A", x: 50, y: 50, width: 40, height: 10, style: {} },
		{ id: "b", type: "subtitle", content: "B", x: 50, y: 60, width: 40, height: 10, style: {} },
	], timeline: [] };
	syncMotionLayersFromElements(motion, [{ id: "a", type: "title", content: "A2", x: 50, y: 50, width: 40, height: 10, style: {} }]);
	assert.deepEqual(motion.layers.map((l) => [l.id, l.content]), [["a", "A2"]]);
});
