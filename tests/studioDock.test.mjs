import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { createStudioCommands } = await server.ssrLoadModule("/src/client/ui/studio/StudioCommands.ts");
const { parseStoredDockState, migrateLegacyLayout, STUDIO_WINDOWS, STUDIO_WORKSPACES } = await server.ssrLoadModule("/src/client/ui/studio/dock/StudioDock.ts");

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

test("migra las preferencias del layout fijo al espacio más parecido", () => {
	assert.equal(migrateLegacyLayout(null), "profesional");
	assert.equal(migrateLegacyLayout("{roto"), "profesional");
	assert.equal(migrateLegacyLayout(JSON.stringify({ isLeftPanelCollapsed: true, isRightPanelCollapsed: true })), "enfoque");
	assert.equal(migrateLegacyLayout(JSON.stringify({ isLeftPanelCollapsed: false, isRightPanelCollapsed: true })), "esencial");
	assert.equal(migrateLegacyLayout(JSON.stringify({ leftPanelWidth: 300 })), "profesional");
});

test("hay un comando por ventana y por espacio, generados del catálogo", () => {
	const ids = createStudioCommands().map((c) => c.id);
	for (const w of STUDIO_WINDOWS) assert.ok(ids.includes(`window.show.${w.id}`), w.id);
	for (const ws of STUDIO_WORKSPACES) assert.ok(ids.includes(`workspace.use.${ws.id}`), ws.id);
	assert.ok(ids.includes("window.recover"));
	assert.equal(new Set(ids).size, ids.length);
});

test("sin ventanas los comandos explican el motivo; con ventanas actúan sobre el dock", () => {
	const cmds = createStudioCommands();
	const get = (id) => cmds.find((c) => c.id === id);
	const noDock = { dock: null };
	assert.match(get("window.show.code").unavailableReason(noDock), /Studio avanzado/);
	const calls = [];
	const dock = {
		isWindowOpen: () => false,
		toggleWindow: (id) => calls.push(["toggle", id]),
		recoverWindows: () => { calls.push(["recover"]); return 0; },
		activeWorkspace: () => "profesional",
		useWorkspace: (id) => { calls.push(["use", id]); return true; },
		resetWorkspace: () => calls.push(["reset"]),
		openWindowsMenu: () => calls.push(["menu"]),
	};
	const host = { dock };
	assert.equal(get("window.show.code").unavailableReason(host), null);
	assert.equal(get("workspace.use.profesional").unavailableReason(host), "Ya es el espacio activo");
	get("window.show.code").run(host);
	get("workspace.use.motion").run(host);
	get("window.recover").run(host);
	assert.deepEqual(calls, [["toggle", "code"], ["use", "motion"], ["recover"]]);
});

test("recomponer ventanas existe y llama al host del dock", () => {
	const cmds = createStudioCommands();
	const command = cmds.find((c) => c.id === "window.recompose");
	assert.ok(command);
	assert.equal(command.title, "Recomponer ventanas");
	const noDock = { dock: null };
	assert.equal(command.unavailableReason(noDock), cmds.find((c) => c.id === "window.recover").unavailableReason(noDock));
	const calls = [];
	const host = { dock: { recompose: () => calls.push(["recompose"]) } };
	assert.equal(command.unavailableReason(host), null);
	command.run(host);
	assert.deepEqual(calls, [["recompose"]]);
});

test("un layout guardado con paneles nulos no rompe el parser", () => {
	const s = parseStoredDockState(JSON.stringify({ version: 1, active: "profesional", layouts: { profesional: { grid: {}, panels: { canvas: null } } } }));
	assert.equal(s.active, "profesional");
});
