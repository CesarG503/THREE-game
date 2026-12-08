import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const hud = await server.ssrLoadModule("/src/client/ui/deathScreen/DeathHudRuntime.ts");
const { entryAnimationToKeyframes, normalizeDeathScreenElements } = await server.ssrLoadModule("/src/client/types/experienceMode.types.ts");

const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test("keyframes: holds before the first key, interpolates, holds after the last", () => {
	const keys = [
		{ time: 100, opacity: 0, x: -10 },
		{ time: 300, opacity: 1, easing: "linear" },
		{ time: 500, x: 0, easing: "linear" },
	];
	assert.deepEqual(hud.sampleHudKeyframes(keys, 0), { opacity: 0, x: -10 });
	assert.ok(close(hud.sampleHudKeyframes(keys, 200).opacity, 0.5));
	assert.ok(close(hud.sampleHudKeyframes(keys, 300).x, -10 + 10 * (200 / 400)), "x has its own keys: 100 → 500");
	assert.deepEqual(hud.sampleHudKeyframes(keys, 9999), { opacity: 1, x: 0 });
	assert.equal(hud.hudKeyframesDuration(keys), 500);
});

test("keyframes: property/value form and easings", () => {
	const keys = [
		{ time: 0, property: "scale", value: 0 },
		{ time: 100, property: "scale", value: 1, easing: "easeOutCubic" },
	];
	assert.ok(hud.sampleHudKeyframes(keys, 50).scale > 0.5, "ease out is ahead of linear at half time");
	assert.ok(close(hud.hudEasing("outCubic")(0.5), hud.hudEasing("easeOutCubic")(0.5)), "anime v4 names work too");
	const bez = hud.hudEasing("cubicBezier", [0, 0, 1, 1]);
	assert.ok(close(bez(0.3), 0.3, 1e-4), "linear bezier");
	for (const name of ["linear", "easeInQuad", "easeOutQuad", "easeInOutQuad", "easeOutCubic", "easeOutBack", "easeOutElastic"]) {
		const f = hud.hudEasing(name);
		assert.ok(close(f(0), 0, 1e-9) && close(f(1), 1, 1e-9), `${name} starts at 0 and ends at 1`);
	}
});

test("entry presets become keyframes the same player understands", () => {
	const keys = entryAnimationToKeyframes({ type: "slide_up", duration: 400, delay: 100 });
	assert.deepEqual(hud.sampleHudKeyframes(keys, 0), { opacity: 0, y: 4 });
	assert.deepEqual(hud.sampleHudKeyframes(keys, 500), { opacity: 1, y: 0 });
});

function fakeNode(style = {}) {
	return { style: { transform: "translate(-50%, -50%)", opacity: "", ...style } };
}

test("player: runs on a clock, composes with the anchor transform, cancel restores", () => {
	let now = 0;
	const frames = [];
	const clock = { now: () => now, frame: (cb) => { frames.push(cb); return () => {}; } };
	const node = fakeNode({ opacity: "0.8" });
	const cancel = hud.playHudKeyframes(node, [{ time: 0, opacity: 0, x: 10 }, { time: 200, opacity: 1, x: 0, easing: "linear" }], { width: 400, height: 800 }, { clock });
	assert.equal(node.style.opacity, "0");
	assert.equal(node.style.transform, "translate(-50%, -50%) translate(40.00px, 0.00px)", "x is a % of the container width");
	now = 100;
	frames.shift()();
	assert.ok(close(Number(node.style.opacity), 0.4), "opacity is relative to the element's own opacity");
	now = 250;
	frames.shift()();
	assert.equal(frames.length, 0, "stops scheduling after the last key");
	cancel();
	assert.equal(node.style.transform, "translate(-50%, -50%)");
	assert.equal(node.style.opacity, "0.8");
});

test("player: reduced motion jumps to the final frame", () => {
	const node = fakeNode();
	hud.playHudKeyframes(node, [{ time: 0, rotation: -12 }, { time: 300, rotation: 0 }], { width: 100, height: 100 }, { reducedMotion: true });
	assert.equal(node.style.transform, "translate(-50%, -50%) rotate(0deg)");
});

test("respawn progress: 0 at death, 1 when respawn is allowed, 1 without delay", () => {
	assert.equal(hud.respawnProgress(5, 5), 0);
	assert.equal(hud.respawnProgress(5, 2.5), 0.5);
	assert.equal(hud.respawnProgress(5, 0), 1);
	assert.equal(hud.respawnProgress(0, 0), 1);
	assert.equal(hud.respawnProgress(5, 9), 0);
});

test("new widget types survive normalization", () => {
	const out = normalizeDeathScreenElements([
		{ id: "a", type: "radial_timer", x: 50, y: 50, width: 9, height: 9 },
		{ id: "b", type: "killer_card", x: 50, y: 20, width: 30, height: 10 },
		{ id: "c", type: "placement", x: 50, y: 80, width: 16, height: 14 },
		{ id: "d", type: "not_a_widget", x: 0, y: 0, width: 1, height: 1 },
	]);
	assert.deepEqual(out.map((e) => e.type), ["radial_timer", "killer_card", "placement"]);
});
