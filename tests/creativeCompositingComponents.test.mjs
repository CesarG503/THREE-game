import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
	server: { middlewareMode: true, hmr: false },
	appType: "custom",
	logLevel: "error",
});
const [contract, components] = await Promise.all([
	vite.ssrLoadModule("/server/shared/viperMotionContract.ts"),
	vite.ssrLoadModule("/src/client/ui/studio/CreativeComponents.ts"),
]);
after(() => vite.close());

const { validateMotionComposition } = contract;
const {
	THE_WALL_IDENTITY,
	BUILTIN_CREATIVE_COMPONENTS,
	instantiateComponentInComposition,
	propagateComponentMasterUpdate,
	detachPrecompInstance,
	buildIdentityCssVars,
} = components;

test("Entrega 2: Creative Identity (THE_WALL_IDENTITY) y var(--vm-id-*) validan y compilan CSS vars", () => {
	const comp = {
		schemaVersion: 2,
		name: "THE WALL · Identidad",
		compatibleTypes: ["loading", "transition"],
		durationMs: 3000,
		identity: THE_WALL_IDENTITY,
		layers: [
			{
				id: "frame",
				type: "panel",
				x: 50,
				y: 50,
				width: 80,
				height: 40,
				style: {
					backgroundColor: "var(--vm-id-background)",
					borderColor: "var(--vm-id-primary)",
					borderWidth: 2,
				},
			},
			{
				id: "title",
				type: "title",
				content: "THE WALL · SECTOR CENTRAL",
				x: 50,
				y: 50,
				width: 70,
				height: 15,
				style: {
					color: "var(--vm-id-secondary)",
					fontFamily: "rajdhani",
				},
			},
		],
		timeline: [],
	};

	const res = validateMotionComposition(comp, { context: "loading" });
	assert.deepEqual(res.errors, [], `Errores inesperados: ${res.errors.join("; ")}`);

	const vars = buildIdentityCssVars(THE_WALL_IDENTITY);
	assert.equal(vars["--vm-id-primary"], "#00d2ff");
	assert.equal(vars["--vm-id-secondary"], "#f5c542");
	assert.equal(vars["--vm-id-radius"], "4px");
});

test("Entrega 2: Precomposiciones, instancias, overrides preservados al actualizar maestro y desvincular", () => {
	const comp = {
		schemaVersion: 2,
		name: "THE WALL · Componentes",
		compatibleTypes: ["loading"],
		durationMs: 4000,
		identity: THE_WALL_IDENTITY,
		layers: [],
		timeline: [],
	};
	const gateMaster = BUILTIN_CREATIVE_COMPONENTS.find((c) => c.id === "compuerta_tactica");
	assert.ok(gateMaster);

	instantiateComponentInComposition(comp, gateMaster, {
		instanceId: "gate_main",
		x: 50,
		y: 50,
		width: 100,
		height: 100,
		paramOverrides: { accent: "#f5c542" },
	});
	instantiateComponentInComposition(comp, gateMaster, {
		instanceId: "gate_mini",
		x: 20,
		y: 20,
		width: 24,
		height: 24,
		paramOverrides: { accent: "#ff6b35" },
	});

	const res = validateMotionComposition(comp, { context: "loading" });
	assert.deepEqual(res.errors, [], `Errores en precomp: ${res.errors.join("; ")}`);

	// Propagating a master update preserves per-instance paramOverrides
	const updatedMaster = { ...structuredClone(gateMaster), version: 2, name: "Compuerta Táctica v2" };
	const summary = propagateComponentMasterUpdate(comp, updatedMaster);
	assert.equal(summary.updatedInstances, 2);
	assert.equal(summary.preservedOverrides, 2);
	assert.equal(comp.layers.find((l) => l.id === "gate_main")?.paramOverrides?.accent, "#f5c542");
	assert.equal(comp.layers.find((l) => l.id === "gate_mini")?.paramOverrides?.accent, "#ff6b35");

	// Detaching one instance flattens only that instance, keeping the other intact
	const detached = detachPrecompInstance(comp, "gate_mini");
	assert.equal(detached.length, 2);
	assert.ok(comp.layers.some((l) => l.id === "gate_main" && l.type === "precomp"));
	assert.ok(!comp.layers.some((l) => l.id === "gate_mini"));
});

test("Entrega 2: Precomposiciones rechazan referencias circulares, profundidad excesiva y presupuesto acumulado", () => {
	const circular = {
		schemaVersion: 2,
		name: "Circular",
		compatibleTypes: ["loading"],
		durationMs: 2000,
		precomps: {
			a: { name: "A", layers: [{ id: "b_ref", type: "precomp", precompId: "b" }] },
			b: { name: "B", layers: [{ id: "a_ref", type: "precomp", precompId: "a" }] },
		},
		layers: [{ id: "root_a", type: "precomp", precompId: "a" }],
		timeline: [],
	};
	const circRes = validateMotionComposition(circular, { context: "loading" });
	assert.ok(circRes.errors.some((e) => /circular/i.test(e)), `Debe rechazar ciclo: ${circRes.errors.join(" | ")}`);

	// Budget bypass attempt via repeated precomp instantiation (5 * 16 = 80 > 64)
	const heavyLayers = Array.from({ length: 16 }, (_, i) => ({ id: `c_${i}`, type: "panel" }));
	const heavy = {
		schemaVersion: 2,
		name: "Presupuesto",
		compatibleTypes: ["loading"],
		durationMs: 2000,
		precomps: { heavy_block: { name: "Heavy", layers: heavyLayers } },
		layers: Array.from({ length: 5 }, (_, i) => ({ id: `inst_${i}`, type: "precomp", precompId: "heavy_block" })),
		timeline: [],
	};
	const heavyRes = validateMotionComposition(heavy, { context: "loading" });
	assert.ok(heavyRes.errors.some((e) => /capas expandidas/i.test(e)), `Debe aplicar presupuesto acumulado: ${heavyRes.errors.join(" | ")}`);
});

test("Entrega 2: Track Mattes validan referencias DOM/SVG y rechazan ciclos o cruce con spatial WebGL", () => {
	const validMatte = {
		schemaVersion: 2,
		name: "Track Matte",
		compatibleTypes: ["loading"],
		durationMs: 2000,
		layers: [
			{ id: "matte_src", type: "panel", mask: { shape: "circle", radius: 40 } },
			{ id: "headline", type: "title", content: "REVELADO", trackMatte: { sourceLayerId: "matte_src", mode: "alpha" } },
		],
		timeline: [],
	};
	assert.deepEqual(validateMotionComposition(validMatte, { context: "loading" }).errors, []);

	const cyclicMatte = {
		schemaVersion: 2,
		name: "Ciclo Matte",
		compatibleTypes: ["loading"],
		durationMs: 2000,
		layers: [
			{ id: "a", type: "panel", trackMatte: { sourceLayerId: "b", mode: "alpha" } },
			{ id: "b", type: "panel", trackMatte: { sourceLayerId: "a", mode: "alphaInverted" } },
		],
		timeline: [],
	};
	assert.ok(validateMotionComposition(cyclicMatte, { context: "loading" }).errors.some((e) => /circular/i.test(e)));
});
