import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { parseStoredDockState, STUDIO_WINDOWS, STUDIO_WORKSPACES } = await server.ssrLoadModule("/src/client/ui/studio/dock/StudioDock.ts");

test("ventanas y workspaces tienen ids únicos", () => {
	assert.equal(new Set(STUDIO_WINDOWS.map((w) => w.id)).size, STUDIO_WINDOWS.length);
	assert.equal(STUDIO_WORKSPACES.length, 7);
	assert.ok(STUDIO_WINDOWS.some((w) => w.id === "canvas"));
});

test("preferencias ausentes, corruptas o de otra versión vuelven a los valores seguros", () => {
	for (const raw of [null, "", "{no json", "[]", JSON.stringify({ version: 99, active: "enfoque" })]) {
		const s = parseStoredDockState(raw);
		assert.equal(s.active, "profesional");
		assert.deepEqual(s.custom, {});
		assert.deepEqual(s.layouts, {});
	}
});

test("filtra workspaces personalizados inválidos y layouts sin forma", () => {
	const s = parseStoredDockState(JSON.stringify({
		version: 1,
		active: "custom-mio",
		custom: {
			"custom-mio": { name: "  Mío  ", base: "motion" },
			"custom-x": { name: "", base: "motion" },
			"hack": { name: "Malo", base: "motion" },
			"custom-base-rara": { name: "Raro", base: "nope" },
		},
		layouts: { profesional: { grid: {}, panels: {} }, enfoque: "texto", motion: { grid: {} } },
	}));
	assert.equal(s.active, "custom-mio");
	assert.deepEqual(Object.keys(s.custom).sort(), ["custom-base-rara", "custom-mio"]);
	assert.equal(s.custom["custom-mio"].name, "Mío");
	assert.equal(s.custom["custom-base-rara"].base, "profesional");
	assert.deepEqual(Object.keys(s.layouts), ["profesional"]);
});

test("un workspace activo desconocido vuelve a Profesional", () => {
	assert.equal(parseStoredDockState(JSON.stringify({ version: 1, active: "custom-borrado" })).active, "profesional");
	assert.equal(parseStoredDockState(JSON.stringify({ version: 1, active: "motion" })).active, "motion");
});
