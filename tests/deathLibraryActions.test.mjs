import test from "node:test";
import assert from "node:assert/strict";
import { isValidDeathPresetName } from "../src/client/ui/screens/deathLibraryHelpers.mjs";

test("death preset names are trimmed and limited to 1–60 characters", () => {
	assert.equal(isValidDeathPresetName("  Final  "), true);
	assert.equal(isValidDeathPresetName("   "), false);
	assert.equal(isValidDeathPresetName("x".repeat(60)), true);
	assert.equal(isValidDeathPresetName("x".repeat(61)), false);
});
