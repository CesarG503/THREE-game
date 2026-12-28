import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { validateMotionComposition, buildMotionSchema } = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");
const { MotionAudioCues } = await server.ssrLoadModule("/src/client/ui/studio/MotionAudioCues.ts");

const base = () => ({ schemaVersion: 2, name: "Audio", compatibleTypes: ["death"], durationMs: 1000, layers: [], timeline: [] });
const cue = (overrides = {}) => ({ id: "cue_one", assetId: "sound_1", phase: "ambient", ...overrides });

test("audio contract accepts valid library cues and schema exposes the bounded audio array", () => {
	const result = validateMotionComposition({ ...base(), audio: [cue({ at: 500, volume: 0.4, fadeInMs: 250, loop: true })] });
	assert.deepEqual(result.errors, []);
	const schema = buildMotionSchema();
	assert.equal(schema.properties.audio.maxItems, 8);
	assert.equal(schema.properties.audio.items.properties.assetId.pattern, "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$");
});

test("audio contract rejects malformed assets, duplicate ids, non-ambient loops, excess cues, and out-of-range volume", () => {
	for (const invalid of [
		[cue({ assetId: "https://example.com/a.mp3" })],
		[cue({ loop: true, phase: "enter" })],
		[cue({ volume: 1.01 })],
		[cue(), cue()],
		Array.from({ length: 9 }, (_, i) => cue({ id: `cue_${i}` })),
	]) assert.ok(validateMotionComposition({ ...base(), audio: invalid }).errors.length > 0);
});

class FakeAudio {
	constructor(src) { this.src = src; this.currentTime = 0; this.volume = 1; this.loop = false; this.paused = true; this.listeners = new Map(); }
	play() { this.paused = false; return Promise.resolve(); }
	pause() { this.paused = true; }
	addEventListener(name, fn) { this.listeners.set(name, fn); }
	removeEventListener(name) { this.listeners.delete(name); }
}

test("scheduler schedules cues, ramps volume, and dispose silences and clears sources", async () => {
	const made = [];
	const scheduler = new MotionAudioCues([cue({ at: 0, volume: 0.6, fadeInMs: 60, durationMs: 500 })], (id) => `/assets/${id}`, false, (url) => { const audio = new FakeAudio(url); made.push(audio); return audio; });
	scheduler.playPhase("ambient");
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(made.length, 1);
	assert.equal(made[0].src, "/assets/sound_1");
	assert.equal(made[0].paused, false);
	await new Promise((resolve) => setTimeout(resolve, 80));
	assert.ok(made[0].volume > 0.5 && made[0].volume <= 0.6);
	scheduler.dispose();
	assert.equal(made[0].paused, true);
	assert.equal(made[0].src, "");
});

test("muted scheduler does not construct audio", () => {
	let created = 0;
	const scheduler = new MotionAudioCues([cue()], () => "/sound", true, () => { created++; return new FakeAudio("/sound"); });
	scheduler.playPhase("ambient");
	scheduler.playCue(cue());
	assert.equal(created, 0);
	scheduler.dispose();
});

test("a source still loading when the cues stop never starts playing", async () => {
	const made = [];
	let release;
	const scheduler = new MotionAudioCues([cue()], () => new Promise((resolve) => { release = resolve; }), false, (url) => { const audio = new FakeAudio(url); made.push(audio); return audio; });
	scheduler.playCue(cue());
	scheduler.stopAll();
	release("blob:late");
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.equal(made.length, 0);
	scheduler.dispose();
});
