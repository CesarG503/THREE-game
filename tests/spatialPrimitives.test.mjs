import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const [contract, scene] = await Promise.all([
  vite.ssrLoadModule('/server/shared/viperMotionContract.ts'),
  vite.ssrLoadModule('/src/client/ui/studio/SpatialCompositionScene.ts'),
]);
after(() => vite.close());

const primitives = ['box', 'sphere', 'torus', 'cylinder', 'cone', 'icosahedron', 'octahedron', 'dodecahedron', 'capsule', 'plane', 'ring', 'torusKnot'];
const composition = (primitive) => ({
  schemaVersion: 2, name: 'Geometrías', compatibleTypes: ['death'], durationMs: 1000,
  layers: [{ id: 'shape', type: 'spatial', spatial: {
    primitive, dimensions: [1, 0.5, 0.75], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 1, radius: 0, distribution: 'ring', staggerMs: 0, seed: 1 }, material: 'titanium', lighting: 'studio',
  } }], timeline: [],
});

test('cada primitiva espacial nueva y existente valida; una desconocida se rechaza', () => {
  for (const primitive of primitives) assert.deepEqual(contract.validateMotionComposition(composition(primitive)).errors, [], primitive);
  assert.ok(contract.validateMotionComposition(composition('unknown')).errors.some((error) => error.includes('.primitive')));
});

test('geometryFor crea vértices para cada primitiva', () => {
  for (const primitive of primitives) {
    const geometry = scene.geometryFor(composition(primitive).layers[0].spatial);
    assert.ok(geometry.getAttribute('position').count > 0, primitive);
    geometry.dispose();
  }
});
