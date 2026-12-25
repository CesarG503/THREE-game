import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
after(() => vite.close());
const motionApi = await vite.ssrLoadModule('/src/client/ui/studio/ViperMotion.ts');
const { validateMotionJson, validateMotionCss } = motionApi;

test('Viper Motion: every preset and example imports with a valid composition', () => {
  let checked = 0;
  for (const dir of ['../src/client/ui/studio/presets/', '../examples/viper-motion/']) {
    const url = new URL(dir, import.meta.url);
    for (const file of readdirSync(url).filter(name => name.endsWith('.json'))) {
      assert.deepEqual(validateMotionJson(readFileSync(new URL(file, url), 'utf8')).errors, [], file); checked++;
    }
  }
  assert.ok(checked >= 13, `expected broad preset coverage, got ${checked}`);
});

test('Viper Motion: hostile CSS/JSON rejected, valid title composition accepted', () => {
  const base = { schemaVersion:1, name:'QA', compatibleTypes:['death'], durationMs:1000,
    layers:[{id:'title', type:'title', content:'ELIMINADO'}],
    timeline:[{target:'title', at:0, duration:500, properties:{opacity:[0,1]}}] };
  assert.deepEqual(validateMotionJson(base).errors, []);
  for (const source of ['body { display:none }', '@import url(https://invalid.test/a.css);', '[data-element-id="title"] { background:url(https://invalid.test/x) }'])
    assert.ok(validateMotionCss(source).errors.length, source);
  assert.ok(validateMotionJson({...base, timeline:[{...base.timeline[0], target:'window'}]}).errors.length);
  assert.ok(validateMotionJson({...base, layers:[{...base.layers[0], content:'{unknown_token}'}]}).errors.length);
});

test('Viper Motion: client/server validators agree and editor persists changed title/frame', async () => {
  const [{ validateMapMotion }, { DeathScreenEditor }, { createDefaultExperienceModes }] = await Promise.all([
    vite.ssrLoadModule('/server/services/ViperMotionValidation.ts'),
    vite.ssrLoadModule('/src/client/ui/DeathScreenEditor.ts'),
    vite.ssrLoadModule('/src/client/types/experienceMode.types.ts'),
  ]);
  const composition = JSON.parse(readFileSync(new URL('../examples/viper-motion/viper-core.json', import.meta.url), 'utf8'));
  const cases = [composition, {...composition, css:false}, {...composition, layers:[{...composition.layers[0], content:'{invalid}'}]}];
  for (const motion of cases) {
    const clientAccepts = validateMotionJson(motion).errors.length === 0;
    let serverAccepts = true;
    try { validateMapMotion({ gameConfig: { experienceModes: [{ deathScreen: { motion } }] } }); } catch { serverAccepts = false; }
    assert.equal(serverAccepts, clientAccepts);
  }
  const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.motion = composition; mode.deathScreen.customCss = composition.css;
  mode.deathScreen.elements = composition.layers.map(layer => ({...layer, name:layer.id, visible:true, keyframes:[]}));
  for (const track of composition.timeline) for (const [time, index] of [[track.at,0],[track.at+track.duration,1]]) {
    const layer = mode.deathScreen.elements.find(el => el.id === track.target);
    if (layer) layer.keyframes.push({time, ...Object.fromEntries(Object.entries(track.properties).map(([key,pair])=>[key,pair[index]]))});
  }
  const editor = new DeathScreenEditor({ mode, onSync: () => {} });
  mode.deathScreen.elements[0].content = 'QA MOTION';
  mode.deathScreen.elements[0].keyframes[1].time = 800;
  editor.onSync();
  assert.equal(composition.layers[0].content, 'QA MOTION');
  assert.equal(composition.timeline[0].duration, 800);
  assert.deepEqual(validateMotionJson(composition).errors, []);
});

test('Geometry Lab radial: distribución determinista, instancia no destructiva y límites del contrato', async () => {
  const { getRadialInstances } = await vite.ssrLoadModule('/src/client/ui/studio/MotionVector.ts');
  const layer = { id:'reactor-ring', type:'vector', x:50, y:50, width:60, height:60, viewBox:[0,0,100,100],
    shapes:[{id:'tooth', kind:'rect', x:45, y:5, width:10, height:12, fill:'#38e8ff'}],
    geometry:{kind:'radial', count:12, radius:32, startAngle:-90, angleSpan:360, orientation:'radial', scaleStart:1, scaleEnd:.7, rotationStart:0, rotationEnd:45} };
  const composition = { schemaVersion:2, name:'Geometry Lab QA', compatibleTypes:['death'], durationMs:2000, layers:[layer], timeline:[] };
  assert.deepEqual(validateMotionJson(composition).errors, []);
  const first = getRadialInstances(layer.geometry, layer.viewBox);
  const second = getRadialInstances(layer.geometry, layer.viewBox);
  assert.deepEqual(first, second);
  assert.equal(first.length, 12);
  assert.ok(Math.abs(first[0].x - 50) < 1e-8 && Math.abs(first[0].y - 18) < 1e-8);
  assert.ok(Math.abs(first.at(-1).scale - layer.geometry.scaleEnd) < 1e-9, 'progressive scale reaches its final value');
  assert.ok(first.at(-1).scale < first[0].scale);
  assert.ok(first.at(-1).rotation !== first[0].rotation);
  assert.equal(layer.shapes.length, 1, 'generator retains one editable master shape');
  const overBudget = structuredClone(composition); overBudget.layers[0].geometry.count = 64; overBudget.layers[0].shapes = Array.from({length:5}, (_,i) => ({id:`tooth-${i}`, kind:'circle', cx:50, cy:50, r:2}));
  assert.ok(validateMotionJson(overBudget).errors.some(e => e.includes('instancias vectoriales generadas')));
  const nonVector = structuredClone(composition); nonVector.layers[0].type = 'shape';
  assert.ok(validateMotionJson(nonVector).errors.length);
  const partial = getRadialInstances({...layer.geometry, count:3, startAngle:-90, angleSpan:180}, layer.viewBox);
  assert.deepEqual(partial.map(instance=>instance.angle), [-90,0,90]);
});
