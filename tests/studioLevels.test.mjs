import test from "node:test";
import assert from "node:assert/strict";
import { levelFor, STUDIO_LEVELS } from "../src/client/ui/studio/studioLevels.ts";

test("studio level mapping follows advanced mode and workspace", () => {
	assert.deepEqual(STUDIO_LEVELS.map(({ id }) => id), ["rapido", "creativo", "profesional"]);
	assert.equal(levelFor(false, "profesional"), "rapido");
	assert.equal(levelFor(true, "esencial"), "creativo");
	assert.equal(levelFor(true, "profesional"), "profesional");
	assert.equal(levelFor(true, "motion"), "profesional");
});
