import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { normalizeEmoteCamera, sampleEmoteCamera } = await server.ssrLoadModule("/src/client/character/emotes/EmoteCamera.ts");
const { normalizeEmoteClip } = await server.ssrLoadModule("/src/client/character/emotes/emoteConfig.ts");

const shot = (t, z, extra = {}) => ({ t, pos: [0, 0.8, z], target: [0, 0.6, 0], fov: 40, ...extra });

test("a clip keeps its camera through the map/library normalizer, and drops a bad one", () => {
	const clip = { id: "c_cam", name: "Saludo", icon: "👋", duration: 2, loop: false, style: "smooth", keys: [{ t: 0, joints: {} }], camera: { keys: [shot(1, 2, { ease: "cut" }), shot(0, 3)], anchor: "start", orbit: 500 } };
	const out = normalizeEmoteClip(clip);
	assert.deepEqual(out.camera.keys.map((k) => k.t), [0, 1], "sorted by time");
	assert.equal(out.camera.keys[1].ease, "cut");
	assert.equal(out.camera.anchor, "start");
	assert.equal(out.camera.orbit, 90, "orbit is clamped");
	assert.equal(normalizeEmoteClip({ ...clip, camera: { keys: [{ t: 0, pos: [0, "x", 1], target: [0, 0, 0] }] } }).camera, undefined);
	assert.equal(normalizeEmoteClip({ ...clip, camera: "<script>" }).camera, undefined);
	const far = normalizeEmoteCamera({ keys: [{ t: 9, pos: [999, 0, 0], target: [0, 0, 0], fov: 1 }] }, 2);
	assert.deepEqual([far.keys[0].t, far.keys[0].pos[0], far.keys[0].fov], [2, 12, 15], "time, distance and zoom are clamped");
	assert.equal(normalizeEmoteCamera({ keys: [shot(0, 2, { ease: "custom" })] }, 2).keys[0].ease, undefined, "a custom ease needs its curve");
});

test("shots hold before the first and after the last, and blend between", () => {
	const cam = normalizeEmoteCamera({ keys: [shot(0.5, 2), shot(1.5, 4)] }, 2);
	assert.equal(sampleEmoteCamera(cam, 0).pos[2], 2);
	assert.equal(sampleEmoteCamera(cam, 2).pos[2], 4);
	const mid = sampleEmoteCamera(cam, 1).pos[2];
	assert.ok(Math.abs(mid - 3) < 1e-9, "smooth is symmetric: halfway at half time");
});

test("cut, fast, slow and custom transitions", () => {
	const at = (ease, t, curve) => sampleEmoteCamera(normalizeEmoteCamera({ keys: [shot(0, 2), shot(1, 4, { ease, curve })] }, 1), t).pos[2];
	assert.equal(at("cut", 0.01), 4, "a cut jumps at once");
	assert.equal(at("fast", 0.5), 2, "a fast move waits");
	assert.ok(at("fast", 0.9) > 3.5 && at("fast", 1) === 4, "then lands on time");
	assert.ok(at("slow", 0.25) > 2 && at("slow", 0.25) < 3);
	assert.ok(at("custom", 0.3, [0, 1, 0, 1]) > at("smooth", 0.3), "a custom curve shapes the move");
});

test("orbit turns the camera around the target, keeping its distance", () => {
	const cam = normalizeEmoteCamera({ keys: [shot(0, 3)], orbit: 90 }, 2);
	const s = sampleEmoteCamera(cam, 1);
	assert.ok(Math.abs(Math.hypot(s.pos[0], s.pos[2]) - 3) < 1e-9);
	assert.ok(Math.abs(s.pos[0]) > 2.9, "a quarter turn after one second");
});

test("pose easing stays bounded on slow frames (the body used to fly off when a frame took over 0.2 s)", async () => {
	const { easeFactor } = await server.ssrLoadModule("/src/client/character/models/animations/AnimationSystem.ts");
	for (const dt of [0.016, 0.2, 0.5, 1.5]) {
		let y = 0;
		for (let i = 0; i < 200; i++) y = y + (1 - y) * easeFactor(10, dt);
		assert.ok(Math.abs(y - 1) < 1e-6, `converges at dt=${dt}`);
		assert.ok(easeFactor(10, dt) > 0 && easeFactor(10, dt) <= 1);
	}
	assert.equal(easeFactor(10, -1), 0, "a negative frame time does not move the pose");
});
