import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { readWorldMotionTexture, worldMotionTexturePath } = await server.ssrLoadModule("/src/client/fx/WorldMotionTexture.ts");

test("world motion texture paths name a screen preset and nothing else", () => {
	assert.equal(worldMotionTexturePath("template:motion_rocket_launch"), "motion:template:motion_rocket_launch");
	assert.equal(readWorldMotionTexture("motion:template:motion_rocket_launch"), "template:motion_rocket_launch");
	assert.equal(readWorldMotionTexture("motion:3f2a9c1e-0b7d-4a51-9a63-1f2e3d4c5b6a"), "3f2a9c1e-0b7d-4a51-9a63-1f2e3d4c5b6a");
	for (const bad of ["motion:../../api/x", "motion:https://evil", "motion:", "animated:x", "/assets/a.png", null]) assert.equal(readWorldMotionTexture(bad), null, String(bad));
	assert.throws(() => worldMotionTexturePath("a/b"));
});

test("the live HUD screen shares the HUD's game feed: countdown, phase and signals reach it once per change", async () => {
	const { MotionGameFeed } = await server.ssrLoadModule("/src/client/managers/screens/MotionGameFeed.ts");
	const calls = [];
	const feed = new MotionGameFeed({ setVariables: (v) => calls.push(["vars", v]), setAuthorizedData: (d) => calls.push(["data", d]), dispatchEvent: (e) => calls.push(["event", e.type]) });
	assert.equal(feed.onSequenceTimer(9.4, 0), true, "first tick: new phase");
	assert.equal(feed.onSequenceTimer(9.1, 0), false, "same whole second: nothing visible changed");
	assert.equal(feed.onSequenceTimer(8.9, 0), true);
	feed.onLogicSignal("pared_media");
	assert.deepEqual(calls.filter((c) => c[0] === "event").map((c) => c[1]), ["phase_change", "countdown_tick", "logic_signal"]);
	assert.deepEqual(feed.variables, { time_remaining: "9", phase: "0", last_signal: "pared_media" });
	const { readWorldMotionTexture, WORLD_MOTION_LIVE_HUD } = await server.ssrLoadModule("/src/client/fx/WorldMotionTexture.ts");
	assert.equal(readWorldMotionTexture(`motion:${WORLD_MOTION_LIVE_HUD}`), "hud");
});
