import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('gallery pure helpers build and reset editable preset drafts and convert pitch units', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { CAMERA_PRESETS } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const { cameraDraftFromPreset, cameraDraftValue, cameraDraftDisplayValue, resetCameraDraft } = await server.ssrLoadModule('/src/client/ui/camera/CameraGallery.ts');
    const fixed = CAMERA_PRESETS.find((preset) => preset.id === 'fixed');
    const iso = CAMERA_PRESETS.find((preset) => preset.id === 'isometric');
    assert.ok(fixed && iso);
    const draft = cameraDraftFromPreset(iso);
    assert.equal(draft.distance, iso.profile.distance);
    assert.ok(Math.abs(cameraDraftValue('pitchMin', 45) - Math.PI / 4) < 1e-10);
    assert.equal(Math.round(cameraDraftDisplayValue('pitchMin', Math.PI / 4)), 45);
    const edited = { ...cameraDraftFromPreset(fixed), anchorCameraId: 'anchor-1', distance: 18 };
    const reset = resetCameraDraft(fixed, edited);
    assert.equal(reset.distance, fixed.profile.distance);
    assert.equal(reset.anchorCameraId, 'anchor-1');
  } finally { await server.close(); }
});
