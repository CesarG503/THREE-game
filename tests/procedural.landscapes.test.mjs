import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const L = await server.ssrLoadModule("/src/client/procedural/landscapes/Landscape.ts");
const E = await server.ssrLoadModule("/src/client/procedural/hud3d/Emblems.ts");

const BUDGET = { low: 12000, medium: 30000, high: 60000 };

function checksum(group) {
	let sum = 0;
	group.traverse((o) => {
		const pos = o.geometry?.getAttribute("position");
		if (!pos) return;
		for (let i = 0; i < pos.count; i += 7) sum += pos.getX(i) * 0.13 + pos.getY(i) * 0.17 + pos.getZ(i) * 0.19;
		sum += pos.count;
	});
	return sum.toFixed(4);
}

test("six landscape kinds, honest budgets, at most 8 draw calls", () => {
	assert.equal(L.LANDSCAPE_KINDS.length, 6);
	for (const { id } of L.LANDSCAPE_KINDS) for (const detail of ["low", "medium", "high"]) for (const density of [0.1, 1, 2]) {
		const r = L.buildLandscape({ kind: id, detail, density, seed: 11 });
		let tris = 0;
		r.group.traverse((o) => { if (o.isMesh) tris += o.geometry.getAttribute("position").count / 3; });
		assert.equal(r.triangles, Math.round(tris), `${id} reported triangles`);
		assert.ok(r.triangles <= BUDGET[detail], `${id} ${detail} ×${density}: ${r.triangles}`);
		assert.ok(r.drawCalls <= 8 && r.drawCalls >= 1, `${id} draw calls ${r.drawCalls}`);
		assert.ok(r.parts.length >= 1 && r.parts.length <= 12);
		assert.equal(r.group.userData.procedural.kind, id);
		r.dispose();
	}
});

test("landscapes are deterministic per seed and differ across seeds", () => {
	for (const { id } of L.LANDSCAPE_KINDS) {
		const a = L.buildLandscape({ kind: id, seed: 5 });
		const b = L.buildLandscape({ kind: id, seed: 5 });
		const c = L.buildLandscape({ kind: id, seed: 6 });
		assert.equal(checksum(a.group), checksum(b.group), id);
		assert.notEqual(checksum(a.group), checksum(c.group), id);
		for (const r of [a, b, c]) r.dispose();
	}
});

test("the centre stays clear, nothing sinks, fog never applies, never a map object", () => {
	for (const { id } of L.LANDSCAPE_KINDS) {
		const inner = 30;
		const r = L.buildLandscape({ kind: id, seed: 3, radius: 100, innerRadius: inner, density: 2, detail: "high" });
		const v = new THREE.Vector3();
		r.group.traverse((o) => {
			if (!o.isMesh) return;
			assert.equal(o.material.fog, false);
			assert.ok(!o.userData.isEditableMapObject);
			const pos = o.geometry.getAttribute("position");
			for (let i = 0; i < pos.count; i++) {
				v.fromBufferAttribute(pos, i);
				assert.ok(Math.hypot(v.x, v.z) >= inner - 0.5, `${id} vertex inside the clear centre: ${Math.hypot(v.x, v.z).toFixed(2)}`);
				assert.ok(v.y >= -2, `${id} vertex below ground: ${v.y}`);
			}
		});
		r.dispose();
	}
});

test("garbage options still build with defaults", () => {
	const r = L.buildLandscape({ kind: "nope", radius: -5, height: "x", density: {}, color: "javascript:alert(1)", detail: 9 });
	assert.equal(r.group.userData.procedural.kind, "mountains");
	assert.ok(r.triangles > 0);
	r.dispose();
	const n = L.normalizeLandscapeOptions(null);
	assert.equal(n.radius, 120);
	assert.equal(n.detail, "medium");
});

test("dispose frees every geometry and material once", () => {
	for (const { id } of L.LANDSCAPE_KINDS) {
		const r = L.buildLandscape({ kind: id, seed: 2 });
		const counts = new Map();
		r.group.traverse((o) => {
			if (!o.isMesh) return;
			for (const res of [o.geometry, o.material]) {
				if (counts.has(res)) continue;
				counts.set(res, 0);
				const orig = res.dispose.bind(res);
				res.dispose = () => { counts.set(res, counts.get(res) + 1); orig(); };
			}
		});
		r.dispose();
		r.dispose();
		for (const n of counts.values()) assert.equal(n, 1, id);
	}
});

test("emblems: seven kinds, centred, exactly 1 tall, within budget, disposable", () => {
	assert.equal(E.EMBLEM_KINDS.length, 7);
	for (const { id } of E.EMBLEM_KINDS) {
		const r = E.buildEmblem({ kind: id, glow: 1.5 });
		const box = new THREE.Box3().setFromObject(r.group);
		const size = box.getSize(new THREE.Vector3());
		const centre = box.getCenter(new THREE.Vector3());
		assert.ok(Math.abs(size.y - 1) < 0.01, `${id} height ${size.y}`);
		assert.ok(centre.length() < 0.01, `${id} centre ${centre.toArray()}`);
		assert.ok(r.triangles > 0 && r.triangles <= 6000, `${id} triangles ${r.triangles}`);
		let disposed = 0;
		const seen = new Set();
		r.group.traverse((o) => {
			if (!o.isMesh) return;
			for (const res of [o.geometry, o.material]) {
				if (seen.has(res)) continue;
				seen.add(res);
				const orig = res.dispose.bind(res);
				res.dispose = () => { disposed++; orig(); };
			}
		});
		r.dispose();
		assert.equal(disposed, seen.size, id);
	}
	assert.equal(E.buildEmblem({ kind: "???" }).group.name, "emblem-trophy");
});
