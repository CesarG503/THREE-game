import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as THREE from "three";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
after(() => server.close());
const { shadowCentre } = await server.ssrLoadModule("/src/client/map/StillShadow.ts");

test("the sun's shadow stays put while walking a little and never leaves the player behind", () => {
	const sun = new THREE.Vector3(0.4, 0.7, 0.3).normalize(), at = new THREE.Vector3(), seen = new Set();
	for (let i = 0; i <= 200; i++) {
		at.set(i * 0.1, 1, -i * 0.05); const centre = shadowCentre(at, sun, 160, 1024);
		assert.ok(centre.distanceTo(at) < 3.6, `${centre.distanceTo(at)}`); seen.add(centre.toArray().map((v) => v.toFixed(4)).join());
	}
	assert.ok(seen.size > 3 && seen.size < 25, `${seen.size} places in 22 metres`);
});

test("straight overhead and low suns are as good as any", () => {
	for (const sun of [[0, 1, 0], [1, 0.001, 0], [0, -1, 0]]) assert.ok(shadowCentre(new THREE.Vector3(5, 2, 9), new THREE.Vector3(...sun), 80, 512).toArray().every(Number.isFinite));
});
