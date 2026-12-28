import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const contract = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");
const { MOTION_PROPERTIES, expandMotionTimeline, validateMotionComposition } = contract;

const effectCases = [
	["brillo", "ambient"],
	["interferencia", "enter"],
	["disolver", "exit"],
	["correccion_color", "enter"],
];

function composition(effect, phase, options = {}) {
	return {
		schemaVersion: 2,
		name: "Prueba VFX",
		compatibleTypes: ["death"],
		durationMs: 1200,
		layers: [{ id: "titulo", type: "title", content: "VFX", x: 10, y: 10, width: 80, height: 20 }],
		timeline: [{ target: "titulo", at: 0, duration: 600, phase, effect, options }],
	};
}

test("las familias VFX validan opciones y solo expanden propiedades del contrato", () => {
	for (const [effect, phase] of effectCases) {
		const result = validateMotionComposition(composition(effect, phase));
		assert.deepEqual(result.errors, [], `${effect}: ${result.errors.join("; ")}`);
		const expanded = expandMotionTimeline(result.composition.timeline);
		assert.ok(expanded.length > 0, effect);
		for (const track of expanded) for (const property of Object.keys(track.properties)) assert.ok(MOTION_PROPERTIES[property], `${effect} generó ${property}`);
		assert.deepEqual(expanded, expandMotionTimeline(result.composition.timeline), `${effect} debe expandirse determinísticamente`);
	}
});

test("las opciones fuera de rango se rechazan", () => {
	assert.ok(validateMotionComposition(composition("brillo", "ambient", { intensidad: 0.51 })).errors.some((e) => e.includes("options.intensidad")));
	assert.ok(validateMotionComposition(composition("interferencia", "enter", { semilla: 10000 })).errors.some((e) => e.includes("options.semilla")));
	assert.ok(validateMotionComposition(composition("disolver", "exit", { desenfoque: 17 })).errors.some((e) => e.includes("options.desenfoque")));
	assert.ok(validateMotionComposition(composition("correccion_color", "enter", { brillo: 2.6 })).errors.some((e) => e.includes("options.brillo")));
});

test("el contrato no ofrece barrido de luz: clipPath solo puede revelar el elemento completo", () => {
	assert.equal(contract.MOTION_EFFECTS.destello, undefined);
	const revealed = expandMotionTimeline([{ target: "titulo", at: 0, duration: 500, phase: "enter", effect: "barrido" }]);
	assert.match(revealed[0].properties.clipPath[0], /^inset\(/);
	assert.match(revealed[0].properties.clipPath[1], /^inset\(/);
});
