import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('geometry lab validates distributions and deterministic instance transforms', async () => {
  const server = await createServer({ configLoader: 'runner', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const contract = await server.ssrLoadModule('/server/shared/viperMotionContract.ts');
    const scene = await server.ssrLoadModule('/src/client/ui/studio/SpatialCompositionScene.ts');
    const base = () => ({ schemaVersion: 2, name: 'Geometry', compatibleTypes: ['death'], durationMs: 1000, layers: [{ id: 'shape', type: 'spatial', spatial: { primitive: 'box', dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 8, radius: 3, distribution: 'ring', staggerMs: 0, seed: 71 }, material: 'titanium', lighting: 'studio' } }], timeline: [] });
    for (const distribution of ['ring', 'helix', 'line', 'grid', 'spiral', 'sphere', 'scatter']) {
      const composition = base(); composition.layers[0].spatial.instances.distribution = distribution;
      assert.deepEqual(contract.validateMotionComposition(composition).errors, [], distribution);
    }
    for (const [field, value] of [['columns', 33], ['spacing', 21], ['variation', { scale: 1.1 }], ['variation', { rotation: 181 }], ['variation', { offset: 5.1 }]]) {
      const composition = base(); composition.layers[0].spatial.instances[field] = value;
      assert.ok(contract.validateMotionComposition(composition).errors.length > 0, `${field}=${JSON.stringify(value)}`);
    }
    const settings = { count: 20, radius: 4, distribution: 'scatter', staggerMs: 0, seed: 123, variation: { scale: .5, rotation: 45, offset: 1 } };
    assert.deepEqual(scene.spatialInstanceTransforms(settings), scene.spatialInstanceTransforms(settings));
    assert.notDeepEqual(scene.spatialInstanceTransforms(settings), scene.spatialInstanceTransforms({ ...settings, seed: 124 }));
    for (const distribution of ['ring', 'helix', 'line', 'grid', 'spiral', 'sphere', 'scatter']) {
      const positions = scene.spatialInstanceTransforms({ ...settings, distribution });
      assert.equal(positions.length, settings.count);
      assert.ok(positions.every(item => item.position.every(Number.isFinite)));
    }
    // Older compositions keep their look: ring instances face outward and a spacing grid does not need a radius.
    const ring = scene.spatialInstanceTransforms({ count: 4, radius: 2, distribution: 'ring', staggerMs: 0, seed: 1 });
    assert.ok(Math.abs(ring[1].rotation[1] + Math.PI / 2) < 1e-9);
    const grid = scene.spatialInstanceTransforms({ count: 4, radius: 0, distribution: 'grid', staggerMs: 0, seed: 1, columns: 2, spacing: 1 });
    assert.deepEqual(grid.map(item => item.position.slice(0, 2)), [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]);
  } finally { await server.close(); }
});
