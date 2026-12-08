import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const props = await server.ssrLoadModule("/src/client/procedural/props/Props.ts");
const visuals = await server.ssrLoadModule("/src/client/procedural/props/PrimitiveObject3D.ts");
const particles = await server.ssrLoadModule("/src/client/procedural/particles/ParticlePresets.ts");
const serializer = await server.ssrLoadModule("/src/client/editor/prefabs/PrefabSerializer.ts");

test("prop kinds produce valid deterministic editor prefabs", () => {
	for (const { id } of props.PROP_KINDS) for (const seed of [1, 22, "map-a"]) {
		const data = props.buildPropPrefab({ kind: id, seed });
		assert.equal(serializer.PrefabSerializer.validateAndParse(data).valid, true, id);
		assert.ok(data.objects.length >= 2 && data.objects.length <= 40);
		assert.ok(data.objects.every((obj) => ["wall", "sphere", "cylinder", "cone", "ramp", "stairs"].includes(obj.type) && Number.isInteger(obj.color)));
		assert.equal(data.hierarchy.length, data.objects.length + 1);
		assert.equal(data.hierarchy.filter((node) => node.isGroup).length, 1);
		assert.deepEqual(props.buildPropPrefab({ kind: id, seed }), data);
		assert.notDeepEqual(props.buildPropPrefab({ kind: id, seed }), props.buildPropPrefab({ kind: id, seed: `${seed}-other` }));
		for (const obj of data.objects) {
			const mesh = visuals.primitiveObject3D(obj);
			const bounds = new THREE.Box3().setFromObject(mesh);
			assert.ok(bounds.min.y >= -.002, `${id} part ${obj.customName}: ${bounds.min.y}`);
			mesh.userData.generatedGeometry?.dispose(); mesh.userData.generatedMaterial?.dispose();
		}
	}
});

test("catalog has all procedural entries and prefab visuals dispose", () => {
	const catalog = props.buildPropCatalog();
	assert.equal(catalog.length, 14);
	assert.equal(new Set(catalog.map((item) => item.id)).size, 14);
	assert.ok(catalog.every((item) => item.category === "procedural"));
	for (const item of catalog) {
		const result = visuals.prefabObject3D(item.data);
		assert.ok(result.group.children.length > 0);
		result.dispose();
	}
});

test("particle options clamp, and preset effects update and dispose", () => {
	assert.equal(particles.normalizeParticleOptions({ kind: "bad", count: 9000, radius: -5, speed: 99, gravity: -9, size: 0 }).count, 600);
	assert.equal(particles.normalizeParticleOptions({ radius: -5 }).radius, .1);
	for (const { id } of particles.PARTICLE_PRESETS) {
		const effect = particles.createParticleEffect({ kind: id, seed: 7 });
		assert.ok(effect.maxParticles <= 600);
		for (let i = 0; i < 60; i++) effect.update(.016);
		effect.stop(); effect.dispose();
	}
});
