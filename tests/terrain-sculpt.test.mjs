import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('terrain sculpt preserves plateaus, smooth edges, ramps and lakes through serialization', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeTerrain } = await server.ssrLoadModule('/src/client/terrain/TerrainSettings.ts');
    const { TerrainField } = await server.ssrLoadModule('/src/client/terrain/TerrainField.ts');
    const field = (tool, extra = {}) => new TerrainField(normalizeTerrain(JSON.parse(JSON.stringify({
      height: 0, baseHeight: 20, spawnPlateau: 0, waterMode: 'painted',
      strokes: [{ tool, x: -10, z: -10, x2: 10, z2: 10, height: 5, endHeight: 15, radius: 10, strength: 4, blend: 8, ...extra }]
    }))));
    const extreme = normalizeTerrain({strokes:[{tool:'rect_flatten',x:1e30,z:-1e30,x2:1e30,z2:-1e30,height:5,radius:1,strength:1}]}).strokes[0];
    assert.equal(extreme.x2, extreme.x);
    assert.equal(extreme.z2, extreme.z);
    const rectangle = field('rect_flatten');
    for (const [x, z] of [[0, 0], [-10, -10], [10, 10], [10, -10]]) assert.equal(rectangle.height(x, z), 5);
    assert.equal(rectangle.height(18, 0), 20);
    assert.equal(rectangle.height(14, 0), 12.5);
    assert.ok(Math.abs(rectangle.height(10.001, 0) - 5) < 0.001);
    assert.equal(field('rect_flatten', { x: 10, z: 10, x2: -10, z2: -10 }).height(0, 0), 5);
    const ramp = field('ramp');
    assert.equal(ramp.height(-10, -10), 5);
    assert.equal(ramp.height(0, 0), 10);
    assert.equal(ramp.height(10, 10), 15);
    const lake = field('lake', { x: 0, z: 0, height: 0 });
    assert.equal(lake.sample(0, 0).height, -4);
    assert.equal(lake.sample(0, 0).water, 1);
    assert.equal(lake.sample(12, 0).water, 0);
    const mountain = field('mountain', { x: 0, z: 0 });
    assert.equal(mountain.height(0, 0), 24);
    assert.equal(mountain.height(10, 0), 20);
  } finally {
    await server.close();
  }
});
