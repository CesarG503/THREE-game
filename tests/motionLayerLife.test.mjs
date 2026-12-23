import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const contract = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");
const { MotionLayerLifecycle } = await server.ssrLoadModule("/src/client/ui/studio/MotionLayerLifecycle.ts");

const base = (layers) => ({ schemaVersion: 2, name: "vida", compatibleTypes: ["loading"], durationMs: 10000, layers, timeline: [] });
const text = (id, life) => ({ id, type: "text", content: id, x: 50, y: 50, width: 20, height: 10, ...(life ? { life } : {}) });

test("layer life validates: integers inside the composition, end after start, nothing else", () => {
	assert.deepEqual(contract.validateMotionComposition(base([text("a", { start: 1000, end: 4000 }), text("b", { end: 2000 }), text("c")]), { context: "loading" }).errors, []);
	for (const [life, hint] of [[{}, "al menos uno"], [{ start: 3000, end: 3000 }, "mayor que start"], [{ start: -1 }, "start"], [{ end: 70000 }, "end"], [{ start: 1.5 }, "start"], [{ start: 1, other: 2 }, "al menos uno"]]) {
		const errors = contract.validateMotionComposition(base([text("a", life)]), { context: "loading" }).errors;
		assert.ok(errors.some((e) => e.includes("layers.a.life") && e.includes(hint)), `${JSON.stringify(life)} → ${errors.join(" | ")}`);
	}
	// The playback clock runs past durationMs (entrance, loop, exit): a layer may appear there too.
	assert.deepEqual(contract.validateMotionComposition(base([text("late", { start: 12000, end: 15000 })]), { context: "loading" }).errors, []);
	const schema = contract.buildMotionSchema();
	if (schema) assert.ok(JSON.stringify(schema).includes("\"life\""));
});

test("the same instant always gives the same picture: seek forward, back, and live timers", async () => {
	const comp = base([text("a", { start: 1000, end: 4000 }), text("b", { end: 2000 }), text("c"), { ...text("d", { start: 500 }), hidden: true }]);
	comp.speed = 2;
	const nodes = Object.fromEntries(["a", "b", "c", "d"].map((id) => [id, { style: { visibility: "" } }]));
	const life = new MotionLayerLifecycle(comp, (id) => nodes[id]);
	const seen = () => Object.fromEntries(Object.entries(nodes).map(([id, n]) => [id, n.style.visibility === "hidden" ? 0 : 1]));
	// speed 2: start 1000 → 500 ms of playback, end 4000 → 2000, b ends at 1000.
	life.apply(0); assert.deepEqual(seen(), { a: 0, b: 1, c: 1, d: 1 }, "d is hidden by the user, life does not touch it");
	life.apply(600); assert.deepEqual(seen(), { a: 1, b: 1, c: 1, d: 1 });
	life.apply(1500); assert.deepEqual(seen(), { a: 1, b: 0, c: 1, d: 1 });
	life.apply(2500); assert.deepEqual(seen(), { a: 0, b: 0, c: 1, d: 1 });
	life.apply(600); assert.deepEqual(seen(), { a: 1, b: 1, c: 1, d: 1 }, "scrubbing back restores the earlier picture");
	life.applyFinal(1200); assert.deepEqual(seen(), { a: 1, b: 0, c: 1, d: 1 });
	life.playLive(); assert.deepEqual(seen(), { a: 0, b: 1, c: 1, d: 1 }, "live starts at 0");
	await new Promise((r) => setTimeout(r, 1300)); assert.deepEqual([seen().a, seen().b], [1, 0], "a appeared at 500 ms, b left at 1000 ms");
	life.stop(); await new Promise((r) => setTimeout(r, 1200)); assert.equal(seen().a, 1, "stopped timers do nothing (a would leave at 2000 ms)");
	let listener; const off = life.connectPreview({ onUpdate: (l) => { listener = l; return () => { listener = null; }; } });
	listener(2500, false); assert.equal(seen().a, 0); off(); assert.equal(listener, null);
	assert.equal(new MotionLayerLifecycle(base([text("x")]), () => undefined).active, false, "compositions without life cost nothing");
});

test("colour parameters reach particles, 3D materials and lights: change «Acento» once, everything bound follows", () => {
	const comp = {
		schemaVersion: 2, name: "acento", compatibleTypes: ["loading"], durationMs: 4000, timeline: [],
		params: { acento: { type: "color", label: "Acento", value: "#22d3ee" } },
		identity: { primary: "#ff0055" },
		layers: [
			{ id: "chispas", type: "panel", x: 50, y: 50, width: 40, height: 40, particles: { seed: 1, burst: 20, lifeMs: 800, speed: [40, 80], size: [2, 4], colors: ["var(--vm-acento)", "var(--vm-id-primary)", "#ffffff"] } },
			{ id: "cubo", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial: { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "studio", materialOptions: { color: "var(--vm-acento)", emissive: "var(--vm-id-primary)" } } },
		],
		spatialScene: { lightingRig: { keyColor: "var(--vm-acento)" } },
	};
	assert.deepEqual(contract.validateMotionComposition(comp, { context: "loading" }).errors, []);
	const lit = contract.resolveMotionColorRefs(comp);
	assert.deepEqual(lit.layers[0].particles.colors, ["#22d3ee", "#ff0055", "#ffffff"]);
	assert.equal(lit.layers[1].spatial.materialOptions.color, "#22d3ee");
	assert.equal(lit.layers[1].spatial.materialOptions.emissive, "#ff0055");
	assert.equal(lit.spatialScene.lightingRig.keyColor, "#22d3ee");
	assert.equal(comp.layers[0].particles.colors[0], "var(--vm-acento)", "the saved composition keeps the reference");
	comp.params.acento.value = "#a3e635";
	assert.equal(contract.resolveMotionColorRefs(comp).layers[1].spatial.materialOptions.color, "#a3e635");
	// Only colour parameters, only safe literals, no expressions.
	for (const bad of ["var(--vm-nada)", "var(--vm-acento) ", "calc(var(--vm-acento))", "var(--vm-id-name)", "url(x)"]) assert.equal(contract.resolveMotionColorRef(bad, comp), null, bad);
	const broken = structuredClone(comp); broken.layers[1].spatial.materialOptions.color = "var(--vm-nada)"; broken.layers[0].particles.colors = ["var(--vm-nada)"];
	const errors = contract.validateMotionComposition(broken, { context: "loading" }).errors;
	assert.ok(errors.some((e) => e.includes("materialOptions.color")) && errors.some((e) => e.includes("particles.colors")), errors.join(" | "));
});

test("rebounding curves on bounded properties: allowed when the rebound stays in range, segment or not", () => {
	const comp = (eases, values) => ({ schemaVersion: 2, name: "rebote", compatibleTypes: ["loading"], durationMs: 3000,
		layers: [{ id: "cubo", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial: { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "studio" } }],
		timeline: [{ target: "cubo", at: 0, duration: 1200, properties: { spatialScale: values }, keyframeTimes: { spatialScale: values.map((_, i) => Math.round(i * 1200 / (values.length - 1))) }, segmentEases: { spatialScale: eases } }] });
	const errs = (e, v) => contract.validateMotionComposition(comp(e, v), { context: "loading" }).errors.filter((x) => x.includes("segmentEases"));
	assert.deepEqual(errs(["outBack", null], [0.01, 1, 1.2]), [], "pop-in from almost nothing overshoots upwards only");
	assert.equal(errs(["inBack", null], [0.01, 1, 1.2]).length, 1, "inBack would dip below 0.01");
	assert.equal(errs(["outBack", null], [1, 8, 8]).length, 1, "past the 8 maximum");
	assert.deepEqual(errs([{ name: "outBack", overshoot: 0.5 }, null], [1, 7.5, 7.5]), [], "a gentle Back measured from its formula");
});

test("creative regression: GÉNESIS and GÉNESIS II stay valid with the same budget", async () => {
	const { readFileSync } = await import("node:fs");
	for (const [file, layers, tracks] of [["genesis.json", 32, 59], ["genesis2.json", 25, 29]]) {
		const comp = JSON.parse(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), "utf8"));
		const result = contract.validateMotionComposition(comp, { context: "loading" });
		assert.deepEqual(result.errors, [], file);
		assert.equal(result.budget.layers, layers, file);
		assert.equal(result.budget.tracks, tracks, file);
	}
	const g2 = JSON.parse(readFileSync(new URL("./fixtures/genesis2.json", import.meta.url), "utf8"));
	assert.equal(g2.spatialScene.above, "fondo");
	assert.ok(g2.layers.some((l) => l.trackMatte?.sourceLayerId === "titulo"));
	assert.equal(contract.resolveMotionColorRefs(g2).layers.find((l) => l.id === "nucleo").spatial.materialOptions.emissive, g2.params.acento.value);
});

test("2D/3D sync: a timeline draw hook must see the rendered frame, also after a long stall", async () => {
	const { createTimeline } = await import("animejs");
	const run = (hooks) => {
		const target = { v: 0 }; const seen = [];
		const tl = createTimeline({ autoplay: false, ...Object.fromEntries(hooks.map((h) => [h, () => seen.push(target.v)])) });
		tl.add(target, { v: [0, 1], duration: 100, ease: "linear" }, 0);
		tl.seek(40); tl.seek(5000); // a frame, then a main-thread stall that jumps past the end
		return seen;
	};
	// onUpdate runs before the children render: it reads the previous frame (the GÉNESIS II frozen reactor).
	assert.ok(run(["onUpdate"]).at(-1) < 1, "anime contract changed: onUpdate now sees the rendered frame");
	assert.equal(run(["onRender", "onComplete"]).at(-1), 1);
	const source = (await import("node:fs")).readFileSync(new URL("../src/client/ui/studio/SpatialCompositionScene.ts", import.meta.url), "utf8");
	assert.equal(/createTimeline\(\{[^}]*onUpdate: draw/.test(source), false, "live timelines draw from onRender/onComplete");
});

test("spatial layer life extends the entrance clock", async () => {
	const comp = { durationMs: 8000, layers: [{ id: "s", type: "spatial", life: { start: 500, end: 6000 }, spatial: {} }, { id: "t", type: "text", life: { end: 2000 } }] };
	const lc = new MotionLayerLifecycle(comp, () => undefined);
	assert.equal(lc.lastInstant, 6000);
});

test("complexity budget counts what runs at once, not what is declared", () => {
	const v = (c) => contract.validateMotionComposition(c, { context: "loading" });
	const many = (n, life) => Array.from({ length: n }, (_, i) => text(`l${i}`, life?.(i)));
	// 40 layers on screen together: over the simultaneous cap.
	assert.ok(v(base(many(40))).errors.some((e) => e.includes("visibles a la vez")));
	// 40 layers in two acts that never overlap: fine, the peak is 20.
	const acts = v(base(many(40, (i) => (i < 20 ? { end: 5000 } : { start: 5000 }))));
	assert.deepEqual(acts.errors, []);
	assert.equal(acts.budget.peakVisibleLayers, 20);
	// Absolute cap still holds.
	assert.ok(v(base(many(49, (i) => ({ start: (i % 7) * 1000, end: (i % 7) * 1000 + 1000 })))).errors.some((e) => e.includes("hasta 48 capas")));
	// Tracks: 70 at once is too many; 70 spread over time is fine.
	const track = (i, at) => ({ target: `l${i % 20}`, at, duration: 300, properties: { opacity: [0, 1] } });
	const crowded = { ...base(many(20)), timeline: Array.from({ length: 70 }, (_, i) => track(i, 0)) };
	assert.ok(v(crowded).errors.some((e) => e.includes("pistas activas a la vez")));
	const spread = { ...base(many(20)), timeline: Array.from({ length: 70 }, (_, i) => track(i, i * 120)) };
	const ok = v(spread);
	assert.deepEqual(ok.errors, []);
	assert.ok(ok.budget.peakActiveTracks <= 3);
	// Old compositions (≤ 32 layers, ≤ 64 tracks) are unaffected whatever their overlap.
	assert.deepEqual(v({ ...base(many(32)), timeline: Array.from({ length: 64 }, (_, i) => track(i, 0)) }).errors, []);
});

test("motionPath warns when the moving figure is not drawn at the origin", () => {
	const comp = (cx) => ({ ...base([{ id: "v", type: "vector", x: 50, y: 50, width: 40, height: 40, viewBox: [0, 0, 100, 100], shapes: [{ id: "ruta", kind: "path", d: "M0 0 L100 0" }, { id: "bola", kind: "circle", cx, cy: 9, r: 3 }] }]), timeline: [{ target: "v", shapes: ["bola"], at: 0, duration: 800, properties: { motionPath: { shape: "ruta" } } }] });
	const off = contract.validateMotionComposition(comp(5), { context: "loading" });
	assert.deepEqual(off.errors, []);
	assert.ok(off.notes.some((n) => n.includes("dibújala en (0, 0)")));
	const notes = contract.validateMotionComposition({ ...comp(0), layers: [{ ...comp(0).layers[0], shapes: [{ id: "ruta", kind: "path", d: "M0 0 L100 0" }, { id: "bola", kind: "circle", cx: 0, cy: 0, r: 3 }] }] }, { context: "loading" }).notes;
	assert.equal(notes.some((n) => n.includes("dibújala")), false);
});

test("slow staggers are allowed as long as the whole spread fits the composition", () => {
	const comp = (each, durationMs) => ({ ...base([text("a"), text("b"), text("c"), text("d")]), durationMs, timeline: [{ targets: ["a", "b", "c", "d"], at: 0, duration: 600, properties: { opacity: [0, 1] }, stagger: { each } }] });
	assert.deepEqual(contract.validateMotionComposition(comp(5000, 20000), { context: "loading" }).errors, []);
	assert.ok(contract.validateMotionComposition(comp(5000, 10000), { context: "loading" }).errors.some((e) => e.includes("después de durationMs")));
	assert.ok(contract.validateMotionComposition(comp(7000, 30000), { context: "loading" }).errors.some((e) => e.includes("6000")));
});

test("text on a panel outside death screens is flagged, since only text layers draw it there", () => {
	const r = contract.validateMotionComposition(base([{ id: "p", type: "panel", x: 50, y: 50, width: 30, height: 10, content: "75%" }]), { context: "loading" });
	assert.deepEqual(r.errors, []);
	assert.ok(r.notes.some((n) => n.includes("no se muestra fuera de las pantallas de muerte")));
	assert.equal(contract.validateMotionComposition(base([text("t")]), { context: "loading" }).notes.some((n) => n.includes("no se muestra")), false);
});

test("spatial GLB models: one per layer, at most four, safe asset ids, and the publish guard sees them", async () => {
	const layer = (id, model, count = 1) => ({ id, type: "spatial", x: 50, y: 50, width: 100, height: 100, spatial: { primitive: "capsule", dimensions: [1, 2, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "ceramic", lighting: "warm", model } });
	const ok = contract.validateMotionComposition(base([layer("a", { assetId: "asset_1", height: 3, animation: "walk" })]), { context: "loading" });
	assert.deepEqual(ok.errors, []);
	assert.ok(contract.validateMotionComposition(base([layer("a", { assetId: "asset_1" }, 3)]), { context: "loading" }).errors.some((e) => e.includes("instances.count 1")));
	assert.ok(contract.validateMotionComposition(base([layer("a", { assetId: "../x" })]), { context: "loading" }).errors.some((e) => e.includes("model.assetId")));
	assert.ok(contract.validateMotionComposition(base([layer("a", { assetId: "m", url: "https://x" })]), { context: "loading" }).errors.length > 0);
	assert.ok(contract.validateMotionComposition(base(["a", "b", "c", "d", "e"].map((id) => layer(id, { assetId: "m" }))), { context: "loading" }).errors.some((e) => e.includes("modelos GLB")));
	const { collectAssetIds } = await server.ssrLoadModule("/server/services/ScreenPresetService.ts");
	assert.deepEqual([...collectAssetIds({ motion: base([layer("a", { assetId: "asset_9" })]) })], ["asset_9"]);
});

test("effect overlays: the contract's kinds are exactly the overlays the shared CSS implements", async () => {
	const fx = await server.ssrLoadModule("/src/client/ui/deathScreen/DeathAmbientFx.ts");
	assert.deepEqual([...contract.MOTION_OVERLAY_KINDS].sort(), Object.keys(fx.DEATH_OVERLAY_LABELS).sort());
	const overlay = (content) => contract.validateMotionComposition(base([{ id: "fx", type: "effect_overlay", x: 50, y: 50, width: 100, height: 100, content }]), { context: "loading" });
	assert.deepEqual(overlay("vignette").notes, []);
	assert.ok(overlay("niebla").notes.some((n) => n.includes("no existe")));
});

test("the Studio sync keeps every layer field it does not derive from the canvas element (life was lost)", async () => {
	const { MOTION_LAYER_METADATA_KEYS } = await server.ssrLoadModule("/src/client/ui/studio/ViperMotion.ts");
	const schema = contract.buildMotionSchema();
	const find = (node) => { if (!node || typeof node !== "object") return null; if (node.properties?.life && node.properties?.spatial) return node; for (const v of Object.values(node)) { const hit = find(v); if (hit) return hit; } return null; };
	const layerProps = Object.keys(find(schema).properties);
	// Fields the editor rebuilds from the canvas element itself.
	const derived = new Set(["id", "type", "content", "x", "y", "width", "height", "style", "action"]);
	const lost = layerProps.filter((key) => !derived.has(key) && !MOTION_LAYER_METADATA_KEYS.includes(key));
	assert.deepEqual(lost, []);
});

test("a track aimed at 'camera' or 'lighting' points to the real scene targets", () => {
	const errs = (target) => contract.validateMotionComposition({ ...base([text("a")]), timeline: [{ target, at: 0, duration: 500, properties: { opacity: [0, 1] } }] }, { context: "loading" }).errors.join(" ");
	assert.match(errs("camera"), /scene_camera/);
	assert.match(errs("lighting"), /scene_lighting/);
	assert.match(errs("scene_camera"), /spatialScene\.camera/);
	assert.doesNotMatch(errs("nadie"), /scene_/);
});

test("a full-screen 2D background over a 3D scene gets a note naming spatialScene.above", () => {
	const sp = { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "ceramic", lighting: "studio" };
	const layers = [{ id: "bg", type: "shape", x: 50, y: 50, width: 100, height: 100, style: { backgroundColor: "#fff" } }, { id: "cubo", type: "spatial", x: 50, y: 50, width: 100, height: 100, spatial: sp }];
	const notes = (extra) => contract.validateMotionComposition({ ...base(layers), ...extra }, { context: "loading" }).notes.join(" ");
	assert.match(notes({}), /spatialScene\.above: "bg"/);
	assert.doesNotMatch(notes({ spatialScene: { above: "bg" } }), /spatialScene\.above/);
});

test("an ambient loop cycle may be longer than a short screen, under the absolute ceiling (NEON-05)", () => {
	const comp = (duration, phase) => ({ ...base([text("a")]), durationMs: 8000, timeline: [{ target: "a", at: 0, duration, phase, properties: { opacity: [0.6, 1] } }] });
	const errs = (d, p) => contract.validateMotionComposition(comp(d, p), { context: "loading" }).errors.join(" ");
	assert.equal(errs(12000, "ambient"), "");
	assert.match(errs(12000, "enter"), /después de durationMs/);
	assert.match(errs(contract.MOTION_LIMITS.durationMs + 1000, "ambient"), /ciclo ambiental|duration/);
});
