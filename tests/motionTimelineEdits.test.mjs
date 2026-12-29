import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configLoader: "runner", server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
after(() => vite.close());
const edits = await vite.ssrLoadModule('/src/client/ui/studio/MotionTimelineEdits.ts');
const composition = () => ({ schemaVersion: 2, name: 'test', compatibleTypes: ['death'], durationMs: 1000, layers: [], labels: { inicio: 100 }, timeline: [
  { target: 'a', at: 100, duration: 200, properties: { opacity: [0, 1] }, keyframeTimes: { opacity: [0, 200] } },
  { target: 'b', at: { label: 'inicio', offset: 200 }, duration: 100, properties: { opacity: [0, 1] } },
] });

test('escala inicios y duraciones manteniendo keyframeTimes relativos; rechaza desbordes', () => {
  const c = composition();
  assert.equal(edits.scaleMotionTracks(c, [0, 1], 2), null);
  assert.equal(c.timeline[0].at, 100);
  assert.equal(c.timeline[0].duration, 400);
  assert.deepEqual(c.timeline[0].keyframeTimes.opacity, [0, 200]);
  assert.equal(c.timeline[1].at.offset, 400);
  const before = structuredClone(c.timeline);
  assert.match(edits.scaleMotionTracks(c, [0, 1], 4), /durationMs/);
  assert.deepEqual(c.timeline, before);
});

test('desplaza pistas numéricas y ancladas con límites', () => {
  const c = composition();
  assert.equal(edits.shiftMotionTracks(c, [0, 1], 50), null);
  assert.equal(c.timeline[0].at, 150);
  assert.equal(c.timeline[1].at.offset, 250);
  assert.match(edits.shiftMotionTracks(c, [0, 1], -500), /límites/);
});

test('crea nombres marca_N seguros y renombra sin pisar existentes', () => {
  const labels = { marca_1: 10, existente: 30 };
  assert.equal(edits.createMotionLabel(labels, 42.4), 'marca_2');
  assert.equal(labels.marca_2, 42);
  assert.equal(edits.renameMotionLabel(labels, 'marca_2', 'golpe_1'), null);
  assert.equal(labels.golpe_1, 42);
  assert.match(edits.renameMotionLabel(labels, 'golpe_1', 'existente'), /Ya existe/);
  assert.match(edits.renameMotionLabel(labels, 'golpe_1', '__proto__'), /Usa/);
});
