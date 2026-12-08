import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateMotionCss, validateMotionJson } from '../src/client/ui/studio/ViperMotion.ts';
import { createServer } from 'vite';

test('las tres composiciones se pueden importar y exportar', () => {
  for (const name of ['tactical-override', 'digital-collapse', 'viper-core']) {
    const source = readFileSync(new URL(`../examples/viper-motion/${name}.json`, import.meta.url), 'utf8');
    const result = validateMotionJson(source);
    assert.deepEqual(result.errors, [], name);
    assert.deepEqual(validateMotionJson(JSON.stringify(result.composition)).errors, []);
  }
});

test('el ejemplo completo de la especificación es importable', () => {
  const spec = readFileSync(new URL('../VIPER_MOTION_SPEC.md', import.meta.url), 'utf8');
  const blocks = [...spec.matchAll(/```json\s*([\s\S]*?)```/g)];
  assert.ok(blocks.length >= 2);
  assert.deepEqual(validateMotionJson(blocks.at(-1)[1]).errors, []);
});

test('CSS no escapa al HUD ni carga recursos externos', () => {
  assert.match(validateMotionCss('[data-element-id="title"] { color: red !important }').css, /#viper-death-screen/);
  for (const source of ['body { display:none }', '#game-hud-layer { opacity:0 }', '@import url(https://evil.test/x.css);', '[data-element-id="title"] { background:url(https://evil.test/x) }']) {
    assert.ok(validateMotionCss(source).errors.length, source);
  }
});

test('Motion JSON rechaza código, destinos extraños y trabajo excesivo', () => {
  const base = { schemaVersion:1, name:'Seguro', compatibleTypes:['death'], durationMs:1000, layers:[{id:'title',type:'title',content:'ELIMINADO'}], timeline:[{target:'title',at:0,duration:500,properties:{opacity:[0,1]}}] };
  assert.deepEqual(validateMotionJson(base).errors, []);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],target:'window'}]}).errors.length);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],properties:{onComplete:['alert(1)','alert(2)']}}]}).errors.length);
  assert.ok(validateMotionJson({...base,layers:Array.from({length:33},(_,i)=>({id:`layer${i}`,type:'text'}))}).errors.length);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],properties:{opacity:[0,999]}}]}).errors.length);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],properties:{translateX:[0,'100000px']}}]}).errors.length);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],properties:{color:['red','url(https://evil.test)']}}]}).errors.length);
  assert.ok(validateMotionJson({...base,timeline:[{...base.timeline[0],ease:'badEase'}]}).errors.length);
  assert.ok(validateMotionJson({...base,layers:[{...base.layers[0],content:'{unknown_token}'}]}).errors.length);
  assert.ok(validateMotionCss('[data-element-id="title"] { animation: vm-flash 1s infinite }').errors.length);
});

test('cliente y servidor aplican las mismas reglas a composiciones de muerte', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { validateMapMotion } = await vite.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    const base = JSON.parse(readFileSync(new URL('../examples/viper-motion/viper-core.json', import.meta.url), 'utf8'));
    const cases = [
      base,
      { ...base, layers: [{ ...base.layers[0], style: null }] },
      { ...base, timeline: [{ ...base.timeline[0], ease: '' }] },
      { ...base, css: false },
      { ...base, layers: [{ ...base.layers[0], content: '{unexpected}' }] },
      { ...base, timeline: [{ ...base.timeline[0], properties: { opacity: [0, 999] } }] },
    ];
    for (const motion of cases) {
      const clientAccepts = validateMotionJson(motion).errors.length === 0;
      let serverAccepts = true;
      try { validateMapMotion({ gameConfig: { experienceModes: [{ deathScreen: { motion } }] } }); }
      catch { serverAccepts = false; }
      assert.equal(serverAccepts, clientAccepts, JSON.stringify(motion).slice(0, 100));
    }
  } finally { await vite.close(); }
});

test('editar capas y fotogramas visuales conserva CSS, pistas y easing del JSON', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { DeathScreenEditor } = await vite.ssrLoadModule('/src/client/ui/DeathScreenEditor.ts');
    const { createDefaultExperienceModes } = await vite.ssrLoadModule('/src/client/types/experienceMode.types.ts');
    const mode = createDefaultExperienceModes().modes[0];
    const editor = new DeathScreenEditor({ mode, onSync: () => {} });
    const motion = JSON.parse(readFileSync(new URL('../examples/viper-motion/viper-core.json', import.meta.url), 'utf8'));
    mode.deathScreen.motion = motion;
    mode.deathScreen.customCss = motion.css;
    mode.deathScreen.elements = motion.layers.map(layer => ({ ...layer, name: layer.id, visible: true, keyframes: [] }));
    for (const track of motion.timeline) {
      const element = mode.deathScreen.elements.find(item => item.id === track.target);
      for (const [time, index] of [[track.at, 0], [track.at + track.duration, 1]]) {
        element.keyframes.push({ time, ...Object.fromEntries(Object.entries(track.properties).map(([key, pair]) => [key, pair[index]])) });
      }
    }
    mode.deathScreen.elements[0].content = 'NÚCLEO APAGADO';
    mode.deathScreen.elements[0].keyframes[1].time = 800;
    editor.onSync();
    assert.equal(motion.layers[0].content, 'NÚCLEO APAGADO');
    assert.equal(motion.timeline.length, 4);
    assert.equal(motion.timeline[0].duration, 800);
    assert.equal(motion.timeline[0].ease, 'outExpo');
    assert.equal(motion.css, mode.deathScreen.customCss);
    assert.deepEqual(validateMotionJson(motion).errors, []);
  } finally { await vite.close(); }
});
