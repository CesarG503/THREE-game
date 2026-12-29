import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('axis projection follows the inverse YXZ camera rotation', async () => {
	const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
	try {
		const { projectAxes } = await server.ssrLoadModule('/src/client/editor/scene/SceneGizmo.ts');
		const front = projectAxes(0, 0);
		assert.equal(front.px.x, 1); assert.equal(front.py.y, -1); assert.equal(front.pz.depth, 1);
		assert.ok(projectAxes(0, -Math.PI / 2).py.depth > 0.999);
		for (const [yaw, pitch] of [[0.7, -0.4], [-2, 1]]) {
			const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).invert();
			for (const [key, v] of Object.entries({ px: [1, 0, 0], nx: [-1, 0, 0], py: [0, 1, 0], ny: [0, -1, 0], pz: [0, 0, 1], nz: [0, 0, -1] })) {
				const expected = new THREE.Vector3(...v).applyQuaternion(q), actual = projectAxes(yaw, pitch)[key];
				assert.ok(Math.abs(actual.x - expected.x) < 1e-10 && Math.abs(actual.y + expected.y) < 1e-10 && Math.abs(actual.depth - expected.z) < 1e-10);
			}
		}
	} finally { await server.close(); }
});
