import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('normalizes presentation and shares the same character light look table', async () => {
  const server = await createServer({ configLoader: 'runner', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeEmoteClip } = await server.ssrLoadModule('/src/client/character/emotes/emoteConfig.ts');
    const { CHARACTER_LIGHT_LOOKS } = await server.ssrLoadModule('/src/client/fx/characterLightLooks.ts');
    const { FxCharacterLightModule } = await server.ssrLoadModule('/src/client/dev/death-lab/studio/Modules3D.ts');
    const base = { id: 'presentation-test', duration: 1, keys: [{ t: 0 }], style: 'smooth' };
    assert.deepEqual(normalizeEmoteClip({ ...base, presentation: { light: 'neon', intensity: 3, background: { kind: 'gradient', colors: ['#AABBCC', '#010203', '#ffffff'] } } }).presentation,
      { light: 'neon', intensity: 2, background: { kind: 'gradient', colors: ['#aabbcc', '#010203'] } });
    assert.equal(normalizeEmoteClip({ ...base, presentation: { light: 'bogus', intensity: 'x', background: { kind: 'color', colors: ['bad'] } } }).presentation, undefined);
    assert.equal(normalizeEmoteClip(base).presentation, undefined);
    assert.deepEqual(Object.keys(CHARACTER_LIGHT_LOOKS), ['studio', 'neon', 'sunset', 'drama', 'hero']);
    assert.equal(FxCharacterLightModule.defaultParams.look, 'studio');
    assert.deepEqual(CHARACTER_LIGHT_LOOKS.neon, { key: 0xff3df0, fill: 0x2a9dff, rim: 0x00e5ff, k: 2.4, f: 1.2, r: 3.2, ambient: 0.2 });
  } finally {
    await server.close();
  }
});
