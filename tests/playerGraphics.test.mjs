import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { normalizePlayerGraphics, shadowsFor } = await server.ssrLoadModule("/src/client/core/playerGraphics.ts");

test("the player can only lower the shadows a map asks for", () => {
	for (const map of ["off", "low", "medium", "high"]) assert.equal(shadowsFor(map, "map"), map);
	assert.equal(shadowsFor("high", "low"), "low");
	assert.equal(shadowsFor("high", "off"), "off");
	assert.equal(shadowsFor("off", "low"), "off");
	assert.equal(shadowsFor(undefined, "map"), "medium");
});

test("damaged or missing preferences show the map as its creator left it", () => {
	for (const bad of [null, undefined, 3, "x", {}, { shadows: "ultra", effects: "no" }]) assert.deepEqual(normalizePlayerGraphics(bad), { shadows: "map", effects: true });
	assert.deepEqual(normalizePlayerGraphics({ shadows: "off", effects: false }), { shadows: "off", effects: false });
});
