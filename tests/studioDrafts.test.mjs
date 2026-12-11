import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const D = await server.ssrLoadModule("/src/client/ui/studio/StudioDraftStore.ts");

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const base = { elements: [{ id: "a" }], motion: { schemaVersion: 2 }, customCss: "" };
const draft = (over = {}) => ({ version: 1, savedAt: 1, baseVersion: 3, baseSignature: D.screenSignature(base), screen: { ...base, elements: [{ id: "a" }, { id: "b" }] }, codeDrafts: { a: "{ invalido" }, ...over });

test("la clave separa cuenta, mapa y composición y no es la de preferencias", () => {
	const k = D.draftKey("u1", "swing", "death:modo-1");
	assert.ok(k.startsWith("viper_studio_draft_v1:"));
	assert.notEqual(k, D.draftKey("u2", "swing", "death:modo-1"));
	assert.notEqual(k, D.draftKey("u1", "otro", "death:modo-1"));
	assert.notEqual(k, D.draftKey("u1", "swing", "loading:p1"));
});

test("guarda y recupera cambios pendientes y código todavía inválido", () => {
	const k = D.draftKey("u1", "swing", "death:m");
	assert.equal(D.writeDraft(k, draft()), true);
	const r = D.readDraft(k);
	assert.equal(r.screen.elements.length, 2);
	assert.equal(r.codeDrafts.a, "{ invalido");
	D.clearDraft(k);
	assert.equal(D.readDraft(k), null);
});

test("datos corruptos no rompen nada", () => {
	assert.equal(D.parseDraft("{no json"), null);
	assert.equal(D.parseDraft(JSON.stringify({ version: 1, savedAt: 1, baseSignature: "x", screen: { elements: "x" } })), null);
});

test("conflicto con una versión más reciente del mapa", () => {
	assert.equal(D.draftConflict(draft(), base, 3), "none");
	assert.equal(D.draftConflict(draft(), base, 4), "newer-version");
	assert.equal(D.draftConflict(draft({ baseVersion: null }), { ...base, customCss: ".x{}" }, 5), "newer-version");
});

test("un borrador igual a lo abierto no se ofrece", () => {
	assert.equal(D.draftDiffers(draft({ screen: base, codeDrafts: {} }), base), false);
	assert.equal(D.draftDiffers(draft(), base), true);
});
