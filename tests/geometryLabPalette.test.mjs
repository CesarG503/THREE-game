import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const [contract, geometry] = await Promise.all([
  vite.ssrLoadModule('/server/shared/viperMotionContract.ts'),
  vite.ssrLoadModule('/src/client/ui/studio/GeometryLab.ts'),
]);
after(() => vite.close());
const base = () => ({ schemaVersion: 2, name: 'Geo', compatibleTypes: ['death'], durationMs: 1000, layers: [{ id: 'geo', type: 'spatial', spatial: { primitive: 'box', dimensions: [1,1,1], position: [0,0,0], rotation: [0,0,0], scale: [1,1,1], instances: { count: 4, radius: 2, distribution: 'path', path: [[-4,0,0],[4,0,0]], staggerMs: 0, seed: 17 }, material: 'ceramic', lighting: 'studio' } }], timeline: [] });
test('Geometry Lab valida paleta y trayectoria, y rechaza valores inválidos y claves desconocidas', () => {
  const c = base(); c.layers[0].spatial.instances.palette = { colors: ['#112233', '#aabbcc'], mode: 'gradient' };
  assert.deepEqual(contract.validateMotionComposition(c).errors, []);
  const bad = structuredClone(c); bad.layers[0].spatial.instances.palette.colors = ['red'];
  assert.ok(contract.validateMotionComposition(bad).errors.some(e => e.includes('palette.colors')));
  const unknown = structuredClone(c); unknown.layers[0].spatial.instances.palette.extra = true;
  assert.ok(contract.validateMotionComposition(unknown).errors.some(e => e.includes('extra')));
  const noPath = structuredClone(c); delete noPath.layers[0].spatial.instances.path;
  assert.ok(contract.validateMotionComposition(noPath).errors.some(e => e.includes('path')));
});
test('colores de instancia implementan ciclo, gradiente y aleatorio reproducible', () => {
  const { spatialInstanceColors } = geometry;
  assert.deepEqual(spatialInstanceColors(4, { colors: ['#000000', '#ffffff'], mode: 'cycle' }, 2), ['#000000','#ffffff','#000000','#ffffff']);
  assert.deepEqual(spatialInstanceColors(3, { colors: ['#000000', '#ffffff'], mode: 'gradient' }, 1), ['#000000','#808080','#ffffff']);
  assert.deepEqual(spatialInstanceColors(24, { colors: ['#000000', '#ffffff'], mode: 'random' }, 9), spatialInstanceColors(24, { colors: ['#000000', '#ffffff'], mode: 'random' }, 9));
});
test('puntos sobre la curva se distribuyen por longitud y mantienen extremos', () => {
  const points = geometry.pointsOnArcPath([[-4,0,0],[0,4,0],[4,0,0]], 5);
  assert.equal(points.length, 5); assert.deepEqual(points[0], [-4,0,0]); assert.deepEqual(points[4], [4,0,0]);
  assert.ok(points.every(p => p.every(Number.isFinite)));
});
