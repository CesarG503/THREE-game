import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const THREE = await server.ssrLoadModule("three");
const { frameSubjects, dampTowards } = await server.ssrLoadModule("/src/client/camera/CameraFraming.ts");
const body = (x, z, h = 1.8) => new THREE.Box3(new THREE.Vector3(x - 0.3, 0, z - 0.3), new THREE.Vector3(x + 0.3, h, z + 0.3));
const opts = (shot) => ({ shot, fov: 50, aspect: 16 / 9, direction: new THREE.Vector3(0, 0, -1) });

test("closer shots stand closer and aim higher", () => {
	const full = frameSubjects([body(0, 0)], opts("full"));
	const torso = frameSubjects([body(0, 0)], opts("torso"));
	const close = frameSubjects([body(0, 0)], opts("close"));
	assert.ok(full.distance > torso.distance && torso.distance > close.distance);
	assert.ok(close.target.y > torso.target.y && torso.target.y > full.target.y);
	// Full body: the whole 1.8 m fits the vertical field of view at the body's near face (0.3 m in front of its middle).
	const visible = 2 * (full.distance - 0.3) * Math.tan((50 * Math.PI) / 360);
	assert.ok(visible >= 1.8 && visible < 1.8 / 0.7);
	assert.equal(full.position.z, full.target.z + full.distance, "the camera stands behind along the view direction");
});

test("bigger characters are framed from further away", () => {
	assert.ok(frameSubjects([body(0, 0, 4)], opts("full")).distance > frameSubjects([body(0, 0, 1)], opts("full")).distance);
});

test("two fighters: the camera centers between them and backs off as they separate", () => {
	const near = frameSubjects([body(-1, 0), body(1, 0)], opts("full"));
	const far = frameSubjects([body(-5, 0), body(5, 0)], opts("full"));
	assert.ok(Math.abs(near.target.x) < 1e-6 && Math.abs(far.target.x) < 1e-6);
	assert.ok(far.distance > near.distance);
});

test("no subjects, no framing; damping approaches without overshooting", () => {
	assert.equal(frameSubjects([], opts("full")), null);
	const v = new THREE.Vector3(0, 0, 0);
	dampTowards(v, new THREE.Vector3(10, 0, 0), 6, 1 / 60);
	assert.ok(v.x > 0 && v.x < 10);
	dampTowards(v, new THREE.Vector3(10, 0, 0), 0, 1 / 60);
	assert.equal(v.x, 10);
});
