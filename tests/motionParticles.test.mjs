import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { particlesAt } = await server.ssrLoadModule("/src/client/ui/studio/MotionParticles.ts");
const { PARTICLE_PRESETS } = await server.ssrLoadModule("/src/client/ui/studio/MotionParticlesPanel.ts");
const { validateMotionComposition, buildMotionSchema } = await server.ssrLoadModule("/server/shared/viperMotionContract.ts");

const sparks = { seed: 7, burst: 40, lifeMs: 1000, speed: [20, 80], spread: 360, gravity: 100, size: [2, 4], colors: ["#ffd166"] };
const doc = (layer) => ({ schemaVersion: 2, name: "P", compatibleTypes: ["loading"], durationMs: 2000, timeline: [], layers: [{ id: "fx", type: "shape", x: 50, y: 50, width: 40, height: 40, ...layer }] });

test("the same seed and time give the same particles (scrubbing, game and export agree)", () => {
	const a = particlesAt(sparks, 400, 300, 200);
	const b = particlesAt(sparks, 400, 300, 200);
	assert.equal(a.length, 40);
	assert.deepEqual(a, b);
	assert.notDeepEqual(particlesAt({ ...sparks, seed: 8 }, 400, 300, 200), a, "another seed is another variation");
});

test("particles live only their life and a rate emitter stays within its peak", () => {
	assert.equal(particlesAt(sparks, -10, 300, 200).length, 0, "nothing before the start");
	assert.equal(particlesAt(sparks, 1001, 300, 200).length, 0, "a burst ends with its life");
	const stream = { ...sparks, burst: 0, rate: 20, lifeMs: 2000 };
	const alive = particlesAt(stream, 10000, 300, 200).length;
	assert.ok(alive >= 39 && alive <= 41, `about rate × life alive (${alive})`);
	assert.equal(particlesAt(stream, 10000, 300, 200, 5000).length, 0, "no new ones after the emitter stops");
});

test("gravity pulls particles down over time", () => {
	const still = { ...sparks, burst: 1, speed: [0, 0], gravity: 100 };
	const [p] = particlesAt(still, 1000, 100, 100);
	assert.ok(Math.abs(p.y - (50 + 50)) < 0.001, "½·g·t² with g = 100% of the height per s²");
});

test("the contract accepts the presets and rejects unbounded or unsafe emitters", () => {
	for (const preset of PARTICLE_PRESETS) assert.deepEqual(validateMotionComposition(doc({ particles: { ...preset.emitter, seed: 1 } }), { context: "loading" }).errors, [], preset.label);
	const bad = (particles, type = "shape") => validateMotionComposition(doc({ type, particles }), { context: "loading" }).errors.length > 0;
	assert.ok(bad({ ...sparks, burst: 200, rate: 80, lifeMs: 6000 }), "more than 300 alive");
	assert.ok(bad({ ...sparks, colors: ["url(javascript:x)"] }), "only safe colors");
	assert.ok(bad({ ...sparks, burst: 0 }), "needs burst or rate");
	assert.ok(bad({ ...sparks, extra: 1 }), "closed object");
	assert.ok(bad(sparks, "text"), "not on text layers");
	const many = doc({ particles: { ...sparks, burst: 200, lifeMs: 1000 } });
	many.layers.push(...[1, 2, 3].map((n) => ({ ...many.layers[0], id: `fx${n}` })));
	assert.ok(validateMotionComposition(many, { context: "loading" }).errors.some((e) => e.includes("partículas a la vez entre todas")), "composition budget");
	assert.equal(buildMotionSchema().properties.layers.items.properties.particles.properties.seed.type, "integer");
});
