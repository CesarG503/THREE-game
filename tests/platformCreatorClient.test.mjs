import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const input = readFileSync("src/client/platform/creator.ts", "utf8").replace(/^import .*;\s*$/gm, "");
const source = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { identityPatch, coverCrop, privateMetric, funnelPercent } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("identity patch omits map data and clears empty description", () => {
	const identity = { genre: null, tags: [" uno ", " "], languages: [], playMode: null, maxPlayers: null, difficulty: null, durationMinutes: null, contentRating: null };
	assert.deepEqual(identityPatch(" Juego ", "  ", false, identity), { name: "Juego", description: null, isPublished: false, identity: { ...identity, tags: ["uno"] } });
	assert.equal("data" in identityPatch("Juego", "", false, identity), false);
});
test("cover crop is centered, 16:9 and limited", () => {
	assert.deepEqual(coverCrop(1920, 1080), { x: 0, y: 0, width: 1920, height: 1080, outputWidth: 1280, outputHeight: 720 });
	assert.deepEqual(coverCrop(800, 800), { x: 0, y: 175, width: 800, height: 450, outputWidth: 800, outputHeight: 450 });
	assert.throws(() => coverCrop(0, 100));
});
test("privacy and zero denominators have honest labels", () => {
	assert.equal(privateMetric(null), "Todavía no hay suficientes personas (mínimo 5)");
	assert.equal(privateMetric(0, " min"), "0 min");
	assert.equal(funnelPercent(0, 0), "Sin datos");
	assert.equal(funnelPercent(3, 4), "75%");
});
