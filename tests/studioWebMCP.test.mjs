import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { StudioWebMCP, createStudioTools, runStudioTool, toolsForMode, describeStudioTools } = await server.ssrLoadModule("/src/client/ui/studio/webmcp/StudioWebMCP.ts");

function fakeBridge({ approve = true } = {}) {
	let rev = 1;
	const calls = [];
	const layers = { t1: { capa: { type: "title", content: "Hola", x: 10, y: 10, width: 40, height: 10, style: {} }, animaciones: [] } };
	return {
		calls,
		activity: [],
		bump() { rev++; },
		revision: () => `r${rev}`,
		context: () => ({ revision: `r${rev}`, layers: Object.keys(layers) }),
		composition: () => ({ schemaVersion: 2 }),
		validate: () => ({ valid: true, errors: [], notes: [] }),
		listEffects: () => [{ id: "fadeIn", label: "Aparecer", on: ["layer"], phases: ["enter"], options: [] }, { id: "typewriter", label: "Máquina", on: ["segment"], phases: ["enter"], options: [] }],
		addLayer: (kind, o) => { calls.push(["add", kind, o]); rev++; return { ok: true, layerId: "n1" }; },
		getLayerFragment: (id) => (layers[id] ? structuredClone(layers[id]) : null),
		applyLayerFragment: (id, f) => { calls.push(["apply", id, f]); layers[id] = f; rev++; return { ok: true, errors: [] }; },
		deleteLayer: (id) => { calls.push(["delete", id]); rev++; return true; },
		select: () => true, play() {}, pause() {}, seek: (ms) => calls.push(["seek", ms]),
		undo: () => { calls.push(["undo"]); rev++; }, redo() {},
		openWindow: () => true, useWorkspace: () => true,
		exportComposition: () => ({ composition: {}, css: "" }),
		confirm: async (req) => { calls.push(["confirm", req.tool]); return approve; },
		onActivity(e) { this.activity.push(e); },
	};
}
const tool = (name) => createStudioTools().find((t) => t.name === name);
const R = (b, input) => ({ ...input, expectedRevision: b.revision() });

test("los modos publican lo que prometen", () => {
	const tools = createStudioTools();
	assert.equal(toolsForMode(tools, "off").length, 0);
	const consulta = toolsForMode(tools, "consulta");
	assert.ok(consulta.length >= 5);
	assert.ok(consulta.every((t) => t.readOnly && !t.mutates));
	assert.equal(toolsForMode(tools, "edicion").length, tools.length);
	assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
	for (const t of tools) assert.match(t.name, /^viper_[a-z_]+$/);
});

test("Consulta no puede editar aunque llamen a la herramienta", async () => {
	const b = fakeBridge();
	const r = await runStudioTool(tool("viper_add_text"), b, "consulta", R(b, { text: "x" }));
	assert.equal(r.ok, false);
	assert.equal(b.calls.length, 0);
});

test("revisión obsoleta o ausente: se rechaza sin tocar nada", async () => {
	const b = fakeBridge();
	const sin = await runStudioTool(tool("viper_update_layer"), b, "edicion", { layerId: "t1", x: 50 });
	assert.equal(sin.ok, false);
	assert.match(sin.error, /missing_revision/);
	assert.ok(tool("viper_update_layer").inputSchema.required.includes("expectedRevision"));
	assert.ok(!tool("viper_get_context").inputSchema.required);
	const r = await runStudioTool(tool("viper_update_layer"), b, "edicion", { layerId: "t1", x: 50, expectedRevision: "r0" });
	assert.equal(r.ok, false);
	assert.equal(r.stale, true);
	assert.equal(b.calls.length, 0);
	const ok = await runStudioTool(tool("viper_update_layer"), b, "edicion", { layerId: "t1", x: 50, expectedRevision: b.revision() });
	assert.equal(ok.ok, true);
	assert.equal(b.calls[0][2].capa.x, 50);
	assert.notEqual(ok.revision, "r1");
});

test("Confirmación pide aprobación en cada cambio; rechazar no cambia nada", async () => {
	const b = fakeBridge({ approve: false });
	const r = await runStudioTool(tool("viper_add_shape"), b, "confirmacion", R(b, { shape: "star" }));
	assert.equal(r.ok, false);
	assert.equal(r.declined, true);
	assert.deepEqual(b.calls, [["confirm", "viper_add_shape"]]);
	const read = await runStudioTool(tool("viper_get_context"), b, "confirmacion", {});
	assert.equal(read.ok, true);
	assert.equal(b.calls.length, 1, "leer no pide aprobación");
	await runStudioTool(tool("viper_use_workspace"), b, "confirmacion", { workspace: "motion" });
	assert.deepEqual(b.calls.at(-1), ["confirm", "viper_use_workspace"], "en Confirmación también se aprueban cambios de espacio y reproducción");
});

test("aprobar después de revocar no ejecuta nada", async () => {
	const b = fakeBridge({ approve: true });
	let active = true;
	b.confirm = async (req) => { b.calls.push(["confirm", req.tool]); active = false; return true; };
	const r = await runStudioTool(tool("viper_delete_layer"), b, "edicion", R(b, { layerId: "t1" }), undefined, () => active);
	assert.equal(r.ok, false);
	assert.deepEqual(b.calls.map((c) => c[0]), ["confirm"]);
});

test("si el Studio cambia mientras espera la aprobación, se rechaza", async () => {
	const b = fakeBridge();
	b.confirm = async () => { b.bump(); return true; };
	const r = await runStudioTool(tool("viper_delete_layer"), b, "edicion", R(b, { layerId: "t1" }));
	assert.equal(r.ok, false);
	assert.equal(r.stale, true);
});

test("Edición asistida: borrar siempre pregunta; añadir no", async () => {
	const b = fakeBridge({ approve: true });
	await runStudioTool(tool("viper_add_text"), b, "edicion", R(b, { text: "Hola" }));
	await runStudioTool(tool("viper_delete_layer"), b, "edicion", R(b, { layerId: "t1" }));
	assert.deepEqual(b.calls.map((c) => c[0]), ["add", "confirm", "delete"]);
});

test("las entradas se validan: tipos, rangos, ids y efectos", async () => {
	const b = fakeBridge();
	for (const [name, input] of [
		["viper_update_layer", { layerId: "t1", x: "50" }],
		["viper_update_layer", { layerId: "t1", opacity: 4 }],
		["viper_update_layer", { layerId: "../../x" }],
		["viper_add_shape", { shape: "script" }],
		["viper_apply_effect", { layerId: "t1", effect: "eval" }],
		["viper_apply_effect", { layerId: "t1", effect: "fadeIn", phase: "exit" }],
		["viper_set_layer_code", { layerId: "t1", fragment: "alert(1)" }],
		["viper_add_text", { text: "x".repeat(301) }],
	]) {
		const r = await runStudioTool(tool(name), b, "edicion", R(b, input));
		assert.equal(r.ok, false, `${name} ${JSON.stringify(input)}`);
	}
	assert.equal(b.calls.length, 0);
});

test("aplicar un efecto por letras divide la capa y apunta a los segmentos", async () => {
	const b = fakeBridge();
	const r = await runStudioTool(tool("viper_apply_effect"), b, "edicion", R(b, { layerId: "t1", effect: "typewriter", at: 100, duration: 800 }));
	assert.equal(r.ok, true);
	const f = b.calls[0][2];
	assert.deepEqual(f.capa.split, { by: "chars" });
	assert.equal(f.animaciones[0].segments, "chars");
	assert.equal(f.animaciones[0].target, "t1");
	assert.equal(f.animaciones[0].at, 100);
});

test("registro real: abortar el AbortSignal retira las herramientas y revocar rechaza llamadas en curso", async () => {
	const registered = new Map();
	const mc = {
		registerTool(desc, opts) {
			registered.set(desc.name, desc);
			opts.signal.addEventListener("abort", () => registered.delete(desc.name));
			return Promise.resolve();
		},
	};
	const store = new Map();
	const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
	const b = fakeBridge();
	const w = new StudioWebMCP(b, { modelContext: mc, storage });
	assert.equal(w.mode, "off", "desactivado por defecto");
	await w.start();
	assert.equal(registered.size, 0);
	await w.setMode("consulta");
	assert.ok(registered.size >= 5 && !registered.has("viper_add_text"));
	const getCtx = registered.get("viper_get_context");
	await w.setMode("edicion");
	assert.ok(registered.has("viper_add_text"));
	assert.equal(store.get("viper_studio_webmcp_v1"), "off", "el permiso de edición no se recuerda para la próxima apertura");
	assert.equal(new StudioWebMCP(b, { modelContext: mc, storage: { getItem: () => "edicion", setItem() {} } }).mode, "off", "un modo de edición guardado antes no se restaura");
	assert.equal((await getCtx.execute({})).ok, false, "una herramienta de un registro revocado no responde");
	const exec = registered.get("viper_add_text");
	w.stop();
	assert.equal(registered.size, 0);
	assert.equal((await exec.execute({ text: "tarde" })).ok, false);
	assert.equal(b.calls.length, 0);
	const sinApi = new StudioWebMCP(b, { modelContext: null, storage });
	assert.equal(sinApi.supported, false);
	await sinApi.start();
	assert.deepEqual(sinApi.registered, []);
});

test("el catálogo se genera de las definiciones", () => {
	const md = describeStudioTools();
	for (const t of createStudioTools()) assert.ok(md.includes(`\`${t.name}\``));
});

test("el catálogo de docs/viper-motion/WEBMCP.md está generado desde las definiciones", async () => {
	const fs = await import("node:fs");
	const doc = fs.readFileSync("docs/viper-motion/WEBMCP.md", "utf8").replace(/\r\n/g, "\n");
	const m = doc.match(/<!-- catalogo:inicio -->\n([\s\S]*?)\n<!-- catalogo:fin -->/);
	assert.ok(m, "faltan los marcadores del catálogo");
	assert.equal(m[1].trim(), describeStudioTools().trim());
});
