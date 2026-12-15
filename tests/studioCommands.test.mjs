import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const {
	createStudioCommands,
	searchStudioCommands,
	describeStudioCommands,
} = await server.ssrLoadModule("/src/client/ui/studio/StudioCommands.ts");

function makeFakeHost(overrides = {}) {
	const calls = [];
	const host = {
		context: "death",
		isAdvanced: () => true,
		hasV2Motion: () => true,
		selectedLayerId: () => "layer-1",
		addLayer: (...args) => calls.push(["addLayer", ...args]),
		undo: () => calls.push(["undo"]),
		redo: () => calls.push(["redo"]),
		canUndo: () => true,
		canRedo: () => true,
		duplicateSelected: () => calls.push(["duplicateSelected"]),
		deleteSelected: () => calls.push(["deleteSelected"]),
		setWorkspace: (mode) => calls.push(["setWorkspace", mode]),
		openLayerCode: () => calls.push(["openLayerCode"]),
		openEffects: () => calls.push(["openEffects"]),
		openRepeat: () => calls.push(["openRepeat"]),
		play: () => calls.push(["play"]),
		pause: () => calls.push(["pause"]),
		preview: () => calls.push(["preview"]),
		save: () => calls.push(["save"]),
		setLayoutPreset: (preset) => calls.push(["setLayoutPreset", preset]),
		togglePanel: (which) => calls.push(["togglePanel", which]),
		setLeftTab: (tab) => calls.push(["setLeftTab", tab]),
		copyCompositionJson: () => calls.push(["copyCompositionJson"]),
		...overrides,
	};
	return { host, calls };
}

test("todos los comandos tienen ids únicos", () => {
	const commands = createStudioCommands();
	assert.ok(commands.length > 0, "debe haber comandos registrados");
	const ids = commands.map((c) => c.id);
	const uniqueIds = new Set(ids);
	assert.equal(uniqueIds.size, ids.length, "no puede haber ids duplicados");
});

test("buscar 'anadir titulo' sin acentos encuentra layer.addTitle", () => {
	const commands = createStudioCommands();
	const { host } = makeFakeHost();
	const results = searchStudioCommands(commands, host, "anadir titulo");
	assert.ok(results.length > 0, "debe devolver resultados");
	assert.equal(results[0].command.id, "layer.addTitle");
	assert.equal(results[0].reason, null);
});

test("sin capa seleccionada code.layer devuelve un motivo de indisponibilidad", () => {
	const commands = createStudioCommands();
	const { host } = makeFakeHost({ selectedLayerId: () => null });
	const codeLayer = commands.find((c) => c.id === "code.layer");
	assert.ok(codeLayer, "debe existir code.layer");
	const reason = codeLayer.unavailableReason(host);
	assert.equal(typeof reason, "string");
	assert.ok(reason.length > 0, "el motivo no debe estar vacío");
});

test("en contexto loading file.save devuelve un motivo de indisponibilidad", () => {
	const commands = createStudioCommands();
	const { host } = makeFakeHost({ context: "loading" });
	const saveCmd = commands.find((c) => c.id === "file.save");
	assert.ok(saveCmd, "debe existir file.save");
	const reason = saveCmd.unavailableReason(host);
	assert.equal(typeof reason, "string");
	assert.ok(reason.includes("Guardar y aplicar"));
});

test("describeStudioCommands es serializable con JSON.stringify y no contiene funciones", () => {
	const commands = createStudioCommands();
	const { host } = makeFakeHost();
	const described = describeStudioCommands(commands, host);
	assert.equal(described.length, commands.length);
	for (const entry of described) {
		for (const [key, value] of Object.entries(entry)) {
			assert.notEqual(typeof value, "function", `el campo ${key} no debe ser función`);
		}
	}
	const json = JSON.stringify(described);
	assert.equal(typeof json, "string");
	const parsed = JSON.parse(json);
	assert.equal(parsed.length, commands.length);
	assert.ok(parsed.every((item) => typeof item.id === "string" && typeof item.available === "boolean"));
});
