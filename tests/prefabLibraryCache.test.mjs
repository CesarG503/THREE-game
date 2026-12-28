import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let vite, PrefabService, store, reads, writes, limit, reply;
const item = (i, more = {}) => ({ id: `p${i}`, slug: `s-${i}`, name: `P${i}`, category: "vehiculos", updatedAt: new Date(1e12 + i).toISOString(), data: { objects: [{ type: "wall", uuid: `u${i}`, pad: "x".repeat(50) }] }, ...more });
before(async () => {
	globalThis.localStorage = { getItem: (k) => { reads++; return store[k] ?? null; }, setItem: (k, v) => { if (v.length > limit) throw new Error("QuotaExceededError"); writes++; store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
	globalThis.fetch = async () => new Response(JSON.stringify({ prefabs: reply }), { status: 200, headers: { "content-type": "application/json" } });
	vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
	({ PrefabService } = await vite.ssrLoadModule("/src/client/editor/prefabs/PrefabService.ts"));
});
after(() => vite.close());
const reset = () => { store = {}; reads = writes = 0; limit = Infinity; };
const saved = () => Object.keys(JSON.parse(Object.entries(store).find(([k]) => /prefab/i.test(k))?.[1] ?? "{}"));

test("a large library is kept locally with a single write, and none when nothing changed", async () => {
	reset(); reply = Array.from({ length: 40 }, (_, i) => item(i));
	const list = await PrefabService.listPrefabs("mine", "vehiculos");
	assert.equal(list.length, 40); assert.equal(saved().length, 40); assert.equal(writes, 1); assert.ok(reads < 8, `${reads} reads`);
	await PrefabService.listPrefabs("mine", "vehiculos"); assert.equal(writes, 1);
});
test("what the server sends without contents is completed from the local copy", async () => {
	reset(); reply = [item(1)]; await PrefabService.listPrefabs("mine"); reply = [item(1, { data: undefined })];
	assert.equal((await PrefabService.listPrefabs("mine"))[0].data.objects[0].uuid, "u1");
});
test("without room for all, as many as fit are still kept", async () => {
	reset(); limit = 1200; reply = Array.from({ length: 20 }, (_, i) => item(i));
	const error = console.error; console.error = () => {}; const list = await PrefabService.listPrefabs("mine"); console.error = error;
	assert.equal(list.length, 20); assert.ok(saved().length > 1 && saved().length < 20);
});
