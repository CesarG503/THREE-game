import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const { shiftMotionKeyframes, insertMotionKeyframe, deleteMotionKeyframe } = await vite.ssrLoadModule('/src/client/ui/studio/MotionKeyframeOps.ts');
after(() => vite.close());

test('el desplazamiento de varios fotogramas es atómico ante una colisión', () => {
  const track = { duration: 1000, properties: { opacity: [0, .5, .75, 1] }, keyframeTimes: { opacity: [0, 200, 500, 1000] } };
  const original = structuredClone(track);
  assert.match(shiftMotionKeyframes(track, 'opacity', [1, 2], 600).error, /colisiona/);
  assert.deepEqual(track, original);
  assert.deepEqual(shiftMotionKeyframes(track, 'opacity', [1, 2], 100), { index: 1 });
  assert.deepEqual(track.keyframeTimes.opacity, [0, 300, 600, 1000]);
});

test('insertar y eliminar conservan tiempos y valores alineados', () => {
  const track = { duration: 1000, properties: { opacity: [0, 1] }, keyframeTimes: { opacity: [0, 1000] }, segmentEases: { opacity: ['inQuad'] } };
  assert.deepEqual(insertMotionKeyframe(track, 'opacity', 300, .4), { index: 1 });
  assert.deepEqual(track.keyframeTimes.opacity, [0, 300, 1000]);
  assert.deepEqual(track.properties.opacity, [0, .4, 1]);
  assert.deepEqual(track.segmentEases.opacity, ['inQuad', 'inQuad']);
  assert.deepEqual(deleteMotionKeyframe(track, 'opacity', 1), { index: 1 });
  assert.deepEqual(track.keyframeTimes.opacity, [0, 1000]);
  assert.deepEqual(track.properties.opacity, [0, 1]);
  assert.deepEqual(track.segmentEases.opacity, ['inQuad']);
});
