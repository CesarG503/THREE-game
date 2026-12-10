import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { buildStudioAIContext } = await server.ssrLoadModule("/src/client/ui/studio/StudioAIContext.ts");

function makeBaseInput(overrides = {}) {
	return {
		context: "death",
		advanced: true,
		workspace: "design",
		panels: { left: true, right: true, timeline: false, leftTab: "layers" },
		playback: { playing: false, timeMs: 1250, durationMs: 3000 },
		unsavedChanges: false,
		selection: ["title_1"],
		selectedTrackIndex: 0,
		composition: {
			schemaVersion: 2,
			name: "Pantalla de prueba",
			compatibleTypes: ["death"],
			durationMs: 3000,
			layers: [
				{
					id: "title_1",
					type: "title",
					content: "HAS CAÍDO",
					x: 100,
					y: 80,
					width: 400,
					height: 60,
				},
			],
			timeline: [
				{
					target: "title_1",
					phase: "enter",
					at: 0,
					duration: 600,
					properties: { opacity: [0, 1] },
				},
			],
		},
		validationErrors: [],
		commands: [
			{ id: "layer.addTitle", title: "Añadir título", available: true, reason: null },
			{ id: "ai.copyContext", title: "Copiar contexto para IA", available: true, reason: null },
			{ id: "layer.delete", title: "Eliminar capa", available: false, reason: "Selecciona una capa primero" },
		],
		...overrides,
	};
}

test("la salida empieza por '# Contexto de Viper Motion Studio'", () => {
	const output = buildStudioAIContext(makeBaseInput());
	assert.ok(
		output.startsWith("# Contexto de Viper Motion Studio"),
		"la salida debe comenzar con la cabecera fija",
	);
	assert.ok(output.includes("VIPER_MOTION_SPEC.md"));
	assert.ok(output.includes("VIPER_MOTION_AI_GUIDE.md"));
});

test("una capa con la clave authToken: 'x' no deja ni la clave ni el valor", () => {
	const input = makeBaseInput({
		composition: {
			schemaVersion: 2,
			name: "Prueba seguridad",
			compatibleTypes: ["death"],
			durationMs: 2000,
			layers: [
				{
					id: "title_1",
					type: "title",
					content: "TÍTULO",
					authToken: "x",
				},
			],
			timeline: [],
		},
	});
	const output = buildStudioAIContext(input);
	assert.equal(output.includes("authToken"), false, "no debe aparecer la clave authToken");
	assert.equal(output.includes('"x"'), false, "no debe aparecer el valor '\"x\"'");

	const jsonMatch = output.match(/```json\n([\s\S]*?)\n```/);
	assert.ok(jsonMatch, "la composición pequeña debe incluirse en bloque json");
	const parsed = JSON.parse(jsonMatch[1]);
	assert.equal("authToken" in parsed.layers[0], false, "authToken debe eliminarse del objeto de capa");
	assert.equal(
		Object.values(parsed.layers[0]).includes("x"),
		false,
		"el valor 'x' de authToken no debe quedar en la capa",
	);
});

test("con 200 capas, la salida no pasa de 12 000 caracteres y contiene '… y'", () => {
	const layers = Array.from({ length: 200 }, (_, i) => ({
		id: `layer_${i}`,
		type: "text",
		content: `Texto de capa ${i}`,
		x: i * 5,
		y: i * 3,
		width: 200,
		height: 40,
		group: i % 2 === 0 ? "par" : "impar",
	}));
	const output = buildStudioAIContext(
		makeBaseInput({
			selection: ["layer_0"],
			composition: {
				schemaVersion: 2,
				name: "Composición grande",
				compatibleTypes: ["death"],
				durationMs: 4000,
				layers,
				timeline: [],
			},
		}),
	);
	assert.ok(
		output.length <= 12_000,
		`la salida no debe superar 12 000 caracteres (actual: ${output.length})`,
	);
	assert.ok(output.includes("… y"), "debe indicar que hay capas omitidas con '… y'");
});

test("validationErrors vacío produce 'Sin errores'", () => {
	const output = buildStudioAIContext(makeBaseInput({ validationErrors: [] }));
	assert.ok(output.includes("Sin errores"), "debe mostrar 'Sin errores' cuando no hay errores de validación");
});
