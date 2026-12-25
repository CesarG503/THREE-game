import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import * as THREE from "three";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { normalizeMapLandscape, MapLandscapeLayer, DEFAULT_MAP_LANDSCAPE } = await server.ssrLoadModule("/src/client/procedural/landscapes/MapLandscape.ts");
const { propCatalogEntry, buildPropCatalog, PROP_KINDS } = await server.ssrLoadModule("/src/client/procedural/props/Props.ts");

test("maps without a valid landscape have none", () => {
	assert.equal(normalizeMapLandscape(undefined), null);
	assert.equal(normalizeMapLandscape(null), null);
	assert.equal(normalizeMapLandscape("mountains"), null);
	assert.equal(normalizeMapLandscape({ kind: "lava_planet" }), null, "unknown kinds are dropped, not guessed");
});

test("saved data is clamped and cleaned", () => {
	const n = normalizeMapLandscape({ kind: "neon_city", seed: -4, mode: "sideways", radius: 5000, innerRadius: 5000, height: 99, color: "red; x", accent: "#ABCDEF", detail: "ultra", offsetY: "1" });
	assert.equal(n.kind, "neon_city");
	assert.equal(n.seed, 1);
	assert.equal(n.mode, "horizon");
	assert.equal(n.radius, 900);
	assert.ok(n.innerRadius <= 900 * 0.9);
	assert.equal(n.height, 4);
	assert.equal(n.color, "", "invalid colours fall back to the landscape palette");
	assert.equal(n.accent, "#abcdef");
	assert.equal(n.detail, "medium");
	assert.equal(n.offsetY, DEFAULT_MAP_LANDSCAPE.offsetY);
	assert.equal(normalizeMapLandscape({ kind: "canyon", mode: "fixed" }).mode, "fixed");
	assert.deepEqual(normalizeMapLandscape(n), n, "idempotent");
});

test("the layer rebuilds only when the config changes and frees what it replaces", () => {
	const scene = new THREE.Scene();
	const layer = new MapLandscapeLayer(scene);
	layer.apply({ kind: "mountains", seed: 3 });
	const first = scene.getObjectByName("mapLandscape3d");
	assert.ok(first);
	layer.apply({ kind: "mountains", seed: 3 });
	assert.equal(scene.getObjectByName("mapLandscape3d"), first, "same config, same object");
	let freed = 0;
	first.traverse((o) => o.geometry?.addEventListener("dispose", () => freed++));
	layer.apply({ kind: "mountains", seed: 4 });
	assert.notEqual(scene.getObjectByName("mapLandscape3d"), first);
	assert.ok(freed > 0, "old geometry freed");
	assert.equal(scene.children.filter((c) => c.name === "mapLandscape3d").length, 1);
	layer.apply(null);
	assert.equal(scene.getObjectByName("mapLandscape3d"), undefined);
	layer.dispose();
});

test("never pickable, never casts shadows", () => {
	const scene = new THREE.Scene();
	const layer = new MapLandscapeLayer(scene);
	layer.apply({ kind: "arena_ring", radius: 200, innerRadius: 60 });
	const ray = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(1, 0, 0));
	assert.equal(ray.intersectObject(scene, true).length, 0);
	scene.getObjectByName("mapLandscape3d").traverse((o) => assert.equal(o.castShadow, false));
	layer.dispose();
});

test("horizon mode follows the camera; both modes fit inside the far plane", () => {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
	camera.position.set(30, 12, -40);
	const layer = new MapLandscapeLayer(scene);
	layer.apply({ kind: "canyon", radius: 400, innerRadius: 150, offsetY: -2 });
	layer.update(camera, false);
	const group = scene.getObjectByName("mapLandscape3d");
	assert.deepEqual(group.position.toArray(), [30, -2, -40]);
	assert.ok(Math.abs(group.scale.x - (200 * 0.85) / 400) < 1e-9, "scaled to 85% of the far plane");
	layer.update(camera, true);
	assert.equal(group.visible, false, "hidden (e.g. under a death sky)");

	layer.apply({ kind: "canyon", radius: 100, innerRadius: 60, mode: "fixed" });
	layer.update(camera, false);
	const fixed = scene.getObjectByName("mapLandscape3d");
	assert.deepEqual(fixed.position.toArray(), [0, DEFAULT_MAP_LANDSCAPE.offsetY, 0]);
	assert.equal(fixed.scale.x, 1, "small enough: real size");
	assert.equal(fixed.visible, true);
	layer.dispose();
});

test("generated props are library entries the editor can insert, varied by seed", () => {
	const catalog = buildPropCatalog(1);
	assert.equal(catalog.length, PROP_KINDS.length);
	for (const entry of catalog) {
		assert.ok(entry.id.startsWith("procedural:"));
		assert.equal(entry.category, "procedural");
		assert.ok(entry.data.objects.length > 0 && entry.data.hierarchy.length > 0, entry.id);
	}
	assert.deepEqual(propCatalogEntry("pine_tree", 5), propCatalogEntry("pine_tree", 5));
	assert.notDeepEqual(propCatalogEntry("pine_tree", 5).data.objects, propCatalogEntry("pine_tree", 6).data.objects);
});
