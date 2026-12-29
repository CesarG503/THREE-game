import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('nameplate layout filters, fades, scales, limits and resolves collisions within the viewport', async () => {
 const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
 try {
  const { layoutPlates } = await server.ssrLoadModule('/src/client/ui/actors/ActorNameplates.ts');
  const viewport = { left: 100, top: 50, width: 400, height: 300 };
  const plate = (id, overrides = {}) => ({ id, name: id, title: '', mode: 'always', x: 300, y: 300, distance: 1, visible: true, muted: false, ...overrides });
  const one = (p) => layoutPlates([p], viewport)[0];
  assert.equal(one(plate('a', { distance: 6 })).scale, 1);
  assert.equal(one(plate('a', { distance: 20 })).scale, .75);
  assert.equal(one(plate('a', { distance: 27 })).opacity, .5);
  assert.ok(Math.abs(one(plate('a', { mode: 'near', distance: 7.2 })).opacity - .5) < 1e-9);
  for (const changes of [{ distance: 30 }, { distance: 8, mode: 'near' }, { muted: true }, { visible: false }, { x: 99 }, { y: 351 }]) assert.equal(one(plate('a', changes)), undefined);
  const stacked = layoutPlates([plate('far', { distance: 4 }), plate('near', { distance: 1 })], viewport);
  assert.equal(stacked[0].plate.id, 'near'); assert.ok(stacked[1].top + stacked[1].height <= stacked[0].top);
  assert.equal(layoutPlates([plate('a', { y: 60 })], viewport).length, 0);
  const many = Array.from({ length: 20 }, (_, i) => plate(String(i), { x: 110 + (i % 4) * 100, y: 340, distance: i / 2 }));
  const sizes = new Map(many.map(p => [p.id, { width: 20, height: 10 }]));
  const result = layoutPlates(many, viewport, sizes); assert.equal(result.length, 12);
  assert.ok(result.every(p => p.left >= 100 && p.top >= 50 && p.left + p.width <= 500 && p.top + p.height <= 350));
 } finally { await server.close(); }
});
