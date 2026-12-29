import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
	server: { middlewareMode: true, hmr: false },
	appType: "custom",
	logLevel: "error",
});
const [contract, vectorLab, quickEditor, screenCards] = await Promise.all([
	vite.ssrLoadModule("/server/shared/viperMotionContract.ts"),
	vite.ssrLoadModule("/src/client/ui/studio/CreativeVectorLab.ts"),
	vite.ssrLoadModule("/src/client/ui/screens/MotionQuickEditor.ts"),
	vite.ssrLoadModule("/src/client/ui/screens/ScreenCards.ts"),
]);
after(() => vite.close());

const { validateMotionComposition, compileLayerMaskCss } = contract;
const {
	createVectorPrimitiveShape,
	parseVectorPathNodes,
	serializeVectorPathNodes,
	toggleVectorPathClosed,
	convertPathSegmentToCurve,
	analyzeMorphCompatibility,
} = vectorLab;
const { syncMotionLayersFromElements } = quickEditor;
const { buildDeathThumbnailComposition } = screenCards;

function baseV2(layers, timeline = []) {
	return {
		schemaVersion: 2,
		name: "Entrega 1 Studio",
		compatibleTypes: ["loading"],
		durationMs: 3000,
		layers,
		timeline,
	};
}

test("Entrega 1: transformOrigin, mask y organización visual (folder/colorTag/locked/hidden) validan en v2", () => {
	const comp = baseV2([
		{
			id: "hero",
			type: "title",
			content: "VIPER",
			x: 50,
			y: 50,
			width: 50,
			height: 15,
			folder: "Encabezado",
			colorTag: "cyan",
			locked: true,
			hidden: false,
			style: { color: "#ffffff", transformOrigin: "left top" },
			mask: { shape: "circle", radius: 45, offsetX: 5, offsetY: -5, expand: 4, invert: false },
		},
		{
			id: "cutout",
			type: "panel",
			x: 50,
			y: 50,
			width: 80,
			height: 40,
			mask: { shape: "rect", invert: true, expand: 5 },
		},
		{
			id: "diamond",
			type: "panel",
			x: 50,
			y: 50,
			width: 30,
			height: 30,
			mask: { shape: "polygon", points: [[50, 0], [100, 50], [50, 100], [0, 50]] },
		},
	]);

	const res = validateMotionComposition(comp, { context: "loading" });
	assert.deepEqual(res.errors, [], `Errores inesperados: ${res.errors.join("; ")}`);

	assert.equal(compileLayerMaskCss(comp.layers[0].mask), "circle(49% at 55% 45%)");
	assert.match(compileLayerMaskCss(comp.layers[1].mask), /^polygon\(evenodd,/);
	assert.equal(compileLayerMaskCss(comp.layers[2].mask), "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)");
});

test("Entrega 1: validador rechaza transformOrigin inseguro, mask inválida y colorTag desconocido", () => {
	const badOrigin = baseV2([
		{ id: "a", type: "title", content: "X", style: { transformOrigin: "url(javascript:alert(1))" } },
	]);
	assert.ok(validateMotionComposition(badOrigin, { context: "loading" }).errors.length > 0);

	const badMask = baseV2([
		{ id: "a", type: "panel", mask: { shape: "polygon", points: [[0, 0], [100, 100]] } },
	]);
	assert.ok(validateMotionComposition(badMask, { context: "loading" }).errors.length > 0);

	const badTag = baseV2([
		{ id: "a", type: "panel", colorTag: "neon-invalid" },
	]);
	assert.ok(validateMotionComposition(badTag, { context: "loading" }).errors.length > 0);
});

test("Entrega 1: syncMotionLayersFromElements y buildDeathThumbnailComposition preservan mask, folder, colorTag y transformOrigin", () => {
	const motion = {
		schemaVersion: 2,
		name: "Preservación Entrega 1",
		compatibleTypes: ["death"],
		durationMs: 2500,
		layers: [
			{
				id: "banner",
				type: "title",
				content: "CAÍDO",
				x: 50,
				y: 35,
				width: 60,
				height: 15,
				folder: "Principal",
				colorTag: "amber",
				locked: true,
				mask: { shape: "ellipse", radius: 42, radiusY: 30 },
				style: { color: "#ffffff", transformOrigin: "50% 50%" },
			},
			{
				id: "respawn",
				type: "action_button",
				action: "respawn",
				content: "Reaparecer",
				x: 50,
				y: 80,
				width: 24,
				height: 8,
				style: {},
			},
		],
		timeline: [],
	};
	const elements = [
		{ id: "banner", type: "title", content: "EDITADO", x: 50, y: 35, width: 60, height: 15, style: { color: "#00d2ff", transformOrigin: "left center" } },
		{ id: "respawn", type: "action_button", action: "respawn", content: "Reaparecer", x: 50, y: 80, width: 24, height: 8, style: {} },
	];

	syncMotionLayersFromElements(motion, elements);
	const synced = motion.layers.find((l) => l.id === "banner");
	assert.equal(synced?.folder, "Principal");
	assert.equal(synced?.colorTag, "amber");
	assert.equal(synced?.locked, true);
	assert.equal(synced?.mask?.shape, "ellipse");
	assert.equal(synced?.style?.transformOrigin, "left center");

	const thumb = buildDeathThumbnailComposition({ id: "s1", name: "S1", elements, motion });
	assert.ok(thumb);
	const thumbBanner = thumb.layers.find((l) => l.id === "banner");
	assert.equal(thumbBanner?.mask?.shape, "ellipse");
	assert.equal(thumbBanner?.folder, "Principal");
});

test("Entrega 1: CreativeVectorLab genera primitivas válidas, edita nodos Bézier y analiza compatibilidad de morph", () => {
	const kinds = ["rect", "ellipse", "polygon", "star", "line", "curve", "cubic", "arc"];
	const shapes = kinds.map((kind, i) => createVectorPrimitiveShape(kind, `shape_${i}`));
	const comp = baseV2([
		{ id: "vec", type: "vector", x: 50, y: 50, width: 40, height: 40, viewBox: [0, 0, 100, 100], shapes },
	]);
	const res = validateMotionComposition(comp, { context: "loading" });
	assert.deepEqual(res.errors, [], `Primitivas vectoriales rechazadas: ${res.errors.join("; ")}`);

	// Path node roundtrip, close toggle & straight-to-curve conversion
	const rawD = "M 10 10 L 90 10 L 90 90";
	const parsed = parseVectorPathNodes(rawD);
	assert.equal(parsed.nodes.length, 3);
	assert.equal(parsed.closed, false);
	assert.equal(serializeVectorPathNodes(parsed), rawD);

	const closedD = toggleVectorPathClosed(rawD);
	assert.ok(closedD.endsWith("Z"));
	assert.equal(toggleVectorPathClosed(closedD), rawD);

	const curvedD = convertPathSegmentToCurve(rawD, 1);
	assert.ok(curvedD.includes("C "), `Debe convertir segmento L en C: ${curvedD}`);

	// Morph compatibility analyzer
	const poly = createVectorPrimitiveShape("polygon", "p1", { sides: 6 });
	const star = createVectorPrimitiveShape("star", "s1", { points: 5 });
	const report = analyzeMorphCompatibility(poly, star);
	assert.equal(report.compatible, false);
	assert.ok(report.warnings.length > 0);
	assert.ok(report.normalizedSourceD?.startsWith("M "));
	assert.ok(report.normalizedTargetD?.startsWith("M "));
});
