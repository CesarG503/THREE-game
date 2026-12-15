import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const {
	buildLayerFragment,
	mergeLayerFragment,
	animeEquivalent,
	animeEquivalentForLayer,
} = await server.ssrLoadModule("/src/client/ui/studio/MotionFragment.ts");

function makeSampleComposition() {
	return {
		schemaVersion: 2,
		name: "Prueba C5a",
		compatibleTypes: ["death"],
		durationMs: 4000,
		layers: [
			{
				id: "fondo_badge",
				type: "shape",
				content: "",
				x: 50,
				y: 30,
				width: 40,
				height: 12,
				style: { backgroundColor: "#18232d", borderWidth: 1 },
			},
			{
				id: "titulo",
				type: "title",
				content: "HAS MUERTO",
				x: 50,
				y: 45,
				width: 70,
				height: 16,
				style: { color: "#ffffff", fontSize: 48 },
				split: { by: "chars" },
			},
			{
				id: "boton_respawn",
				type: "action_button",
				content: "Reaparecer",
				action: "respawn",
				x: 50,
				y: 78,
				width: 28,
				height: 9,
				style: { backgroundColor: "#00d2ff", color: "#090b0e" },
			},
		],
		timeline: [
			{
				target: "fondo_badge",
				phase: "enter",
				at: 0,
				duration: 400,
				properties: { opacity: [0, 1] },
				ease: "outCubic",
			},
			{
				target: "titulo",
				phase: "enter",
				at: 100,
				duration: 1400,
				properties: { opacity: [0, 1], rotate: [-12, 0] },
				ease: "outCubic",
			},
			{
				target: "boton_respawn",
				phase: "enter",
				at: 350,
				duration: 500,
				properties: { translateY: [24, 0], opacity: [0, 1] },
				ease: "outCubic",
			},
			{
				target: "titulo",
				phase: "ambient",
				at: 0,
				duration: 2000,
				properties: { scale: [1, 1.04] },
				ease: "inOutSine",
				alternate: true,
			},
		],
	};
}

test("buildLayerFragment + mergeLayerFragment round-trip without changes preserves deep equality", () => {
	const comp = makeSampleComposition();
	const snapshot = structuredClone(comp);

	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);
	assert.equal("id" in fragment.capa, false);
	assert.equal(fragment.capa.type, "title");
	assert.equal(fragment.animaciones.length, 2);

	const result = mergeLayerFragment(comp, "titulo", fragment, { context: "death" });
	assert.deepEqual(result.errors, []);
	assert.ok(result.composition);
	// Both tracks of "titulo" are grouped at the first removed index (index 1), so compare against expected order:
	assert.deepEqual(comp, snapshot, "original composition must not be mutated");
	assert.deepEqual(result.composition.layers, comp.layers);
	assert.equal(result.composition.timeline.length, comp.timeline.length);

	// Round-trip on a layer with contiguous tracks yields exact deep equality with the full composition
	const singleLayerFrag = buildLayerFragment(comp, "fondo_badge");
	const roundTrip = mergeLayerFragment(comp, "fondo_badge", singleLayerFrag, { context: "death" });
	assert.deepEqual(roundTrip.errors, []);
	assert.deepEqual(roundTrip.composition, comp);
});

test("code fragment preserves explicit per-property keyframe times", () => {
	const comp = makeSampleComposition();
	comp.timeline[0].properties.opacity = [0, 0.9, 1];
	comp.timeline[0].keyframeTimes = { opacity: [0, 125, 400] };
	comp.timeline[0].segmentEases = { opacity: ["inQuad", null] };
	const fragment = buildLayerFragment(comp, "fondo_badge");
	assert.deepEqual(fragment.animaciones[0].keyframeTimes.opacity, [0, 125, 400]);
	assert.deepEqual(fragment.animaciones[0].segmentEases.opacity, ["inQuad", null]);
	fragment.animaciones[0].keyframeTimes.opacity[1] = 275;
	fragment.animaciones[0].segmentEases.opacity[1] = "outQuad";
	const merged = mergeLayerFragment(comp, "fondo_badge", fragment, { context: "death" });
	assert.deepEqual(merged.errors, []);
	assert.deepEqual(merged.composition.timeline[0].keyframeTimes.opacity, [0, 275, 400]);
	assert.deepEqual(merged.composition.timeline[0].segmentEases.opacity, ["inQuad", "outQuad"]);
	assert.deepEqual(comp.timeline[0].keyframeTimes.opacity, [0, 125, 400]);
	assert.deepEqual(comp.timeline[0].segmentEases.opacity, ["inQuad", null]);
});

test("editing duration and properties.rotate updates the cloned composition", () => {
	const comp = makeSampleComposition();
	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);

	fragment.animaciones[0].duration = 900;
	fragment.animaciones[0].properties.rotate = [0, 360];
	delete fragment.animaciones[0].target; // omitted target must be forced back to layerId

	const result = mergeLayerFragment(comp, "titulo", fragment, { context: "death" });
	assert.deepEqual(result.errors, []);
	assert.ok(result.composition);

	const mergedTrack = result.composition.timeline[1];
	assert.equal(mergedTrack.target, "titulo");
	assert.equal(mergedTrack.duration, 900);
	assert.deepEqual(mergedTrack.properties.rotate, [0, 360]);
	assert.equal(comp.timeline[1].duration, 1400, "original composition remains unchanged");
});

test("validation errors translate timeline[n] to animaciones[k] and layers.<id> to capa", () => {
	const comp = makeSampleComposition();
	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);

	fragment.animaciones[0].duration = -100;
	const result = mergeLayerFragment(comp, "titulo", fragment, { context: "death" });
	assert.equal(result.composition, undefined);
	assert.ok(result.errors.length > 0);
	assert.ok(
		result.errors.some((err) => err.startsWith("animaciones[0].duration")),
		`Expected error starting with animaciones[0].duration, got: ${result.errors.join(" | ")}`,
	);
});

test("changing capa.type returns a clear error", () => {
	const comp = makeSampleComposition();
	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);

	fragment.capa.type = "shape";
	const result = mergeLayerFragment(comp, "titulo", fragment, { context: "death" });
	assert.equal(result.composition, undefined);
	assert.ok(result.errors.some((err) => err.includes("capa.type")));
});

test("unknown root keys return an error", () => {
	const comp = makeSampleComposition();
	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);

	const badFragment = { ...fragment, extra: 123 };
	const result = mergeLayerFragment(comp, "titulo", badFragment, { context: "death" });
	assert.equal(result.composition, undefined);
	assert.ok(result.errors.some((err) => err.startsWith("extra:")));
});

test("tracks belonging to other layers are never lost when editing or clearing a layer's animations", () => {
	const comp = makeSampleComposition();
	const fragment = buildLayerFragment(comp, "titulo");
	assert.ok(fragment);

	fragment.animaciones = [];
	const result = mergeLayerFragment(comp, "titulo", fragment, { context: "death" });
	assert.deepEqual(result.errors, []);
	assert.ok(result.composition);
	assert.deepEqual(
		result.composition.timeline.map((t) => t.target),
		["fondo_badge", "boton_respawn"],
	);
});

test("animeEquivalent renders read-only header, delay/stagger and expanded effects", () => {
	const comp = makeSampleComposition();

	const plainText = animeEquivalent(comp, {
		target: "titulo",
		phase: "ambient",
		at: 300,
		duration: 2000,
		properties: { rotate: [0, 360] },
		ease: "inOutSine",
		alternate: true,
		stagger: { each: 80 },
	});
	assert.ok(plainText.startsWith("// Equivalente en Anime.js · solo lectura, no se ejecuta"));
	assert.ok(plainText.includes("rotate: [0, 360]"));
	assert.ok(plainText.includes("duration: 2000"));
	assert.ok(plainText.includes("stagger(80, { start: 300 })"));
	assert.ok(plainText.includes("ease: 'inOutSine'"));
	assert.ok(plainText.includes("loop: true"));
	assert.ok(plainText.includes("alternate: true"));

	const effectText = animeEquivalent(comp, {
		target: "titulo",
		segments: "chars",
		phase: "enter",
		at: 0,
		duration: 1400,
		properties: {},
		effect: "reconstruir",
		options: { scatter: 480, spin: 540 },
	});
	assert.ok(effectText.startsWith("// Equivalente en Anime.js · solo lectura, no se ejecuta"));
	assert.ok(effectText.includes("// efecto «Reconstruir»"));
	assert.ok(effectText.includes("dispersión 480"));
	assert.ok(effectText.includes("giro 540"));
	assert.ok(effectText.includes("animate("));

	const allForLayer = animeEquivalentForLayer(comp, "titulo");
	assert.ok(allForLayer.startsWith("// Equivalente en Anime.js · solo lectura, no se ejecuta"));
	assert.ok(allForLayer.includes("rotate: [-12, 0]"));
	assert.ok(allForLayer.includes("scale: [1, 1.04]"));
});

test("layer code cannot reach other layers and keeps shared tracks", async () => {
	const comp = {
		schemaVersion: 2, name: "x", compatibleTypes: ["death"], durationMs: 3000,
		layers: [
			{ id: "a", type: "title", content: "A", x: 50, y: 40, width: 40, height: 10 },
			{ id: "b", type: "title", content: "B", x: 50, y: 60, width: 40, height: 10 },
		],
		timeline: [
			{ target: "a", phase: "enter", at: 0, duration: 400, properties: { opacity: [0, 1] } },
			{ targets: ["a", "b"], phase: "enter", at: 0, duration: 400, properties: { scale: [0.8, 1] } },
		],
	};
	const frag = buildLayerFragment(comp, "a");
	assert.equal(frag.animaciones.length, 1);
	const cleared = mergeLayerFragment(comp, "a", { ...frag, animaciones: [] }, { context: "death" });
	assert.deepEqual(cleared.errors, []);
	assert.equal(cleared.composition.timeline.length, 1);
	assert.deepEqual(cleared.composition.timeline[0].targets, ["a", "b"]);
	const hijack = mergeLayerFragment(comp, "a", { ...frag, animaciones: [{ target: "b", phase: "enter", at: 0, duration: 300, properties: { opacity: [0, 1] } }] }, { context: "death" });
	assert.ok(hijack.errors.length > 0);
	const viaGroup = mergeLayerFragment(comp, "a", { ...frag, animaciones: [{ group: "g", phase: "enter", at: 0, duration: 300, properties: { opacity: [0, 1] } }] }, { context: "death" });
	assert.ok(viaGroup.errors.length > 0);
});
