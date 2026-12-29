import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { SceneManager } = await server.ssrLoadModule("/src/client/core/SceneManager.ts");

/** Plays `seconds` of a scene that takes `cost(scale)` ms per frame and returns every change of the image size. */
function play(seconds, cost) {
	const changes = [], real = performance.now; let now = 100000;
	const it = Object.assign(Object.create(SceneManager.prototype), { renderScale: 1, frameMsAverage: 16.7, lastRenderScaleChange: 0, lastRaise: -Infinity, raiseWait: 1200, renderer: { setPixelRatio: (value) => changes.push([Math.round(now - 100000), value]) }, viewportSize: () => ({ width: 1280, height: 720 }), cameraShaders: { resize() {} } });
	performance.now = () => now;
	try { const end = now + seconds * 1000; while (now < end) { const ms = cost(it.renderScale); now += ms; it.updateAdaptiveRenderScale(ms / 1000); } } finally { performance.now = real; }
	return { changes, scale: it.renderScale };
}

test("an image size that is too heavy is not tried over and over", () => {
	// Light at 0.65 and heavy at 0.75: it used to jump between the two every couple of seconds.
	const { changes } = play(60, (scale) => (scale > 0.7 ? 34 : 17));
	assert.ok(changes.filter(([at]) => at > 10000).length <= 8, JSON.stringify(changes));
	const late = play(600, (scale) => (scale > 0.7 ? 34 : 17)).changes.filter(([at]) => at > 300000);
	assert.ok(late.length <= 12, `${late.length} changes in five minutes`);
});

test("a scene that becomes light gets its full image back", () => {
	let frames = 0;
	const { scale } = play(60, () => (frames++ < 200 ? 40 : 12));
	assert.equal(scale, 1);
});
