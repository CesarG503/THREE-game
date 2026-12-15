import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
const motionVite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const {
  contractShapeCount,
  formatMotionText,
  getMotionInitialValues,
  getMotionPhaseDuration,
  motionGradientVector,
  motionPointsAttr,
  planShapeMorphs,
  resolveBackgroundTrack,
  resolveMotionPaint,
  splitMotionTimeline,
  validateMotionCss,
  validateMotionJson,
} = await motionVite.ssrLoadModule('/src/client/ui/studio/ViperMotion.ts');
after(() => motionVite.close());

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

test('todos los presets de studio y ejemplos validan sin errores', () => {
  const dirs = [
    new URL('../src/client/ui/studio/presets/', import.meta.url),
    new URL('../examples/viper-motion/', import.meta.url),
  ];
  let total = 0;
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      total++;
      const source = readFileSync(new URL(file, dir), 'utf8');
      assert.deepEqual(validateMotionJson(source).errors, [], file);
    }
  }
  assert.ok(total >= 13);
});

test('validador aplica reglas por contexto, variables y capas solo de muerte', () => {
  const loadingBase = {
    schemaVersion: 1,
    name: 'Carga Neon',
    compatibleTypes: ['loading'],
    durationMs: 3000,
    layers: [
      { id: 'load-title', type: 'title', content: 'CARGANDO {map_name} {percent}%' },
      { id: 'load-bar', type: 'progress_bar' },
    ],
    timeline: [
      { target: 'load-title', at: 0, duration: 500, properties: { opacity: [0, 1] } },
    ],
  };
  assert.deepEqual(validateMotionJson(loadingBase).errors, []);
  assert.deepEqual(validateMotionJson(loadingBase, { context: 'loading' }).errors, []);

  // Variable de muerte rechazada en loading
  const withKiller = {
    ...loadingBase,
    layers: [{ id: 'load-title', type: 'title', content: '{killer_name}' }],
  };
  const killerRes = validateMotionJson(withKiller);
  assert.ok(killerRes.errors.some((e) => e.includes('Variable {killer_name} no disponible en loading.')));

  // Composición mixta death + loading: se guarda (compatibilidad con composiciones anteriores),
  // pero no se reproduce en carga porque usa datos y capas de muerte.
  const mixed = {
    ...loadingBase,
    compatibleTypes: ['death', 'loading'],
    layers: [
      { id: 'load-title', type: 'title', content: '{killer_name}' },
      { id: 'btn-respawn', type: 'action_button', action: 'respawn', content: 'REAPARECER' },
    ],
  };
  assert.deepEqual(validateMotionJson(mixed).errors, []);
  assert.deepEqual(validateMotionJson(mixed, { context: 'death' }).errors, []);
  const mixedInLoading = validateMotionJson(mixed, { context: 'loading' }).errors;
  assert.ok(mixedInLoading.some((e) => e.includes('Variable {killer_name} no disponible en loading.')));
  assert.ok(mixedInLoading.some((e) => e.includes('La capa btn-respawn solo funciona en pantallas de muerte.')));

  // El ejemplo histórico de Codex declaraba death + transition con capas de muerte: sigue siendo válido para muerte.
  const legacy = JSON.parse(readFileSync(new URL('../examples/viper-motion/digital-collapse.json', import.meta.url), 'utf8'));
  assert.deepEqual(legacy.compatibleTypes, ['death', 'transition']);
  assert.deepEqual(validateMotionJson(legacy).errors, []);
  assert.ok(validateMotionJson(legacy, { context: 'transition' }).errors.length > 0);

  // Capas y acciones solo de muerte rechazadas en loading
  const withActionBtn = {
    ...loadingBase,
    layers: [
      ...loadingBase.layers,
      { id: 'btn-respawn', type: 'action_button', action: 'respawn', content: 'REAPARECER' },
    ],
  };
  assert.ok(validateMotionJson(withActionBtn).errors.some((e) => e.includes('La capa btn-respawn solo funciona en pantallas de muerte.')));

  const withKillerInfo = {
    ...loadingBase,
    layers: [
      ...loadingBase.layers,
      { id: 'killer-card', type: 'killer_info', content: 'INFO' },
    ],
  };
  assert.ok(validateMotionJson(withKillerInfo).errors.some((e) => e.includes('La capa killer-card solo funciona en pantallas de muerte.')));

  // Contexto incompatible
  const deathOnly = {
    schemaVersion: 1,
    name: 'Solo Muerte',
    compatibleTypes: ['death'],
    durationMs: 1500,
    layers: [{ id: 'title', type: 'title', content: 'ELIMINADO' }],
    timeline: [{ target: 'title', at: 0, duration: 400, properties: { opacity: [0, 1] } }],
  };
  assert.ok(
    validateMotionJson(deathOnly, { context: 'transition' }).errors.some((e) => e.includes('La composición no es compatible con transition.'))
  );
});

test('fases enter, ambient y exit validan límites y helpers puros', () => {
  const base = {
    schemaVersion: 1,
    name: 'Fases',
    compatibleTypes: ['transition'],
    durationMs: 4000,
    layers: [{ id: 'title', type: 'title', content: '{from_map} -> {to_map}' }],
    timeline: [
      { target: 'title', at: 0, duration: 500, phase: 'enter', properties: { opacity: [0, 1], translateY: [20, 0] } },
      { target: 'title', at: 500, duration: 1200, phase: 'ambient', alternate: true, properties: { scale: [1, 1.05] } },
      { target: 'title', at: 600, duration: 1200, phase: 'exit', properties: { opacity: [1, 0] } },
    ],
  };
  // exit con at + duration = 1800 es válida
  assert.deepEqual(validateMotionJson(base).errors, []);

  // La duración artística de la salida es libre dentro de durationMs (el motor no la espera).
  const longExit = {
    ...base,
    durationMs: 6000,
    timeline: [
      { target: 'title', at: 1000, duration: 4500, phase: 'exit', properties: { opacity: [1, 0] } },
    ],
  };
  assert.deepEqual(validateMotionJson(longExit).errors, []);
  // Pero ninguna pista puede salirse de durationMs.
  assert.ok(validateMotionJson({ ...longExit, durationMs: 5000 }).errors.length > 0);

  // phase o alternate inválidos
  assert.ok(validateMotionJson({
    ...base,
    timeline: [{ target: 'title', at: 0, duration: 300, phase: 'outro', properties: { opacity: [0, 1] } }],
  }).errors.length > 0);
  assert.ok(validateMotionJson({
    ...base,
    timeline: [{ target: 'title', at: 0, duration: 300, phase: 'ambient', alternate: 'yes', properties: { opacity: [0, 1] } }],
  }).errors.length > 0);

  // splitMotionTimeline y getMotionPhaseDuration
  const split = splitMotionTimeline([
    { target: 'title', at: 100, duration: 400, properties: { opacity: [0, 1] } },
    { target: 'title', at: 200, duration: 1000, phase: 'ambient', properties: { scale: [1, 1.1] } },
    { target: 'title', at: 300, duration: 700, phase: 'exit', properties: { opacity: [1, 0] } },
  ]);
  assert.equal(split.enter.length, 1);
  assert.equal(split.ambient.length, 1);
  assert.equal(split.exit.length, 1);
  assert.equal(getMotionPhaseDuration(split.enter), 500);
  assert.equal(getMotionPhaseDuration(split.ambient), 1200);
  assert.equal(getMotionPhaseDuration(split.exit), 1000);
  assert.equal(getMotionPhaseDuration([]), 0);

  // getMotionInitialValues
  const initials = getMotionInitialValues([
    { target: 'title', at: 400, duration: 200, properties: { opacity: [0.5, 1], scale: [0.8, 1] } },
    { target: 'title', at: 100, duration: 300, properties: { opacity: [0, 0.5] } },
  ]);
  assert.deepEqual(initials.get('title'), { opacity: 0, scale: 0.8 });
});

test('validateMotionCss aplica scope personalizado y formatMotionText sustituye faltantes', () => {
  const css = '[data-element-id="title"] { color: #fff; }';
  assert.match(validateMotionCss(css, '#viper-motion-7').css, /^#viper-motion-7 \[data-element-id="title"\]/);
  assert.match(validateMotionCss(css).css, /^#viper-death-screen \[data-element-id="title"\]/);
  assert.match(validateMotionCss(css, 'bad scope!').css, /^#viper-death-screen \[data-element-id="title"\]/);

  assert.equal(
    formatMotionText('CARGANDO {map_name} {percent}%', { map_name: 'Neon' }),
    'CARGANDO Neon —%'
  );
  assert.equal(
    formatMotionText('<b>{map_name}</b>', { map_name: '<script>' }),
    '<b><script></b>'
  );
});

test('servidor: assertValidMotionComposition valida contextos y capas de muerte', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { assertValidMotionComposition } = await vite.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    const deathPreset = JSON.parse(readFileSync(new URL('../src/client/ui/studio/presets/colapso-orbital.json', import.meta.url), 'utf8'));
    assert.doesNotThrow(() => assertValidMotionComposition(deathPreset, 'death'));
    assert.throws(() => assertValidMotionComposition(deathPreset, 'loading'), { status: 400 });

    const invalidLoading = {
      schemaVersion: 1,
      name: 'Carga Invalida',
      compatibleTypes: ['loading'],
      durationMs: 2000,
      layers: [{ id: 'btn', type: 'action_button', action: 'respawn', content: 'GO' }],
      timeline: [{ target: 'btn', at: 0, duration: 400, properties: { opacity: [0, 1] } }],
    };
    assert.throws(() => assertValidMotionComposition(invalidLoading, 'loading'), { status: 400 });

    const validLoading = {
      schemaVersion: 1,
      name: 'Carga Valida',
      compatibleTypes: ['loading'],
      durationMs: 2500,
      layers: [{ id: 'title', type: 'title', content: 'CARGANDO {map_name} {percent}%' }],
      timeline: [
        { target: 'title', at: 0, duration: 400, phase: 'enter', properties: { opacity: [0, 1] } },
        { target: 'title', at: 0, duration: 1500, phase: 'exit', properties: { opacity: [1, 0] } },
      ],
    };
    assert.doesNotThrow(() => assertValidMotionComposition(validLoading, 'loading'));
  } finally { await vite.close(); }
});

test('plantillas de pantalla Viper Motion: carga y transición validan en su contexto', async () => {
  const screensDir = new URL('../src/client/ui/studio/presets/screens/', import.meta.url);
  const expected = { 'senal-despliegue.json': 'loading', 'obturador-tactico.json': 'transition' };
  for (const [file, context] of Object.entries(expected)) {
    const source = readFileSync(new URL(file, screensDir), 'utf8');
    assert.deepEqual(validateMotionJson(source, { context }).errors, [], `${file} en ${context}`);
    const other = context === 'loading' ? 'transition' : 'loading';
    assert.ok(validateMotionJson(source, { context: other }).errors.length > 0, `${file} no debe valer en ${other}`);
    const phases = splitMotionTimeline(JSON.parse(source).timeline);
    assert.ok(phases.enter.length > 0 && phases.ambient.length > 0 && phases.exit.length > 0, `${file} usa enter, ambient y exit`);
  }

  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { createScreenTemplate, SCREEN_TEMPLATES } = await vite.ssrLoadModule('/src/client/ui/screens/ScreenTemplates.ts');
    const signal = createScreenTemplate('template:motion_signal');
    const shutter = createScreenTemplate('template:obturador');
    assert.equal(signal.kind, 'LOADING');
    assert.equal(signal.motion?.name, 'Señal de despliegue');
    assert.equal(shutter.kind, 'TRANSITION');
    assert.equal(shutter.motion?.name, 'Obturador táctico');
    // Las plantillas anteriores siguen sin composición.
    for (const id of ['fade_to_black', 'loading_progress', 'light_wipe']) {
      assert.equal(createScreenTemplate(id).motion, undefined, id);
    }
    assert.ok(SCREEN_TEMPLATES.some((tpl) => tpl.presetId === 'template:motion_signal'));
    assert.ok(SCREEN_TEMPLATES.some((tpl) => tpl.presetId === 'template:motion_shutter'));
  } finally { await vite.close(); }
});

test('composiciones antiguas: se reproducen adaptadas sin modificar el original', () => {
  const legacy = JSON.parse(readFileSync(new URL('../src/client/ui/studio/presets/colapso-orbital.json', import.meta.url), 'utf8'));
  delete legacy.backgroundScene.positionX;
  delete legacy.backgroundScene.positionY;
  legacy.backgroundScene.count = 28;
  const original = JSON.stringify(legacy);
  const result = validateMotionJson(legacy, { context: 'death' });
  assert.deepEqual(result.errors, []);
  assert.equal(JSON.stringify(legacy), original, 'el original no cambia');
  assert.equal(result.composition.backgroundScene.count, 20);
  assert.equal(result.composition.backgroundScene.positionX, 0);
  assert.equal(result.composition.backgroundScene.positionY, 0);
  assert.equal(result.notes.length, 2);
  // Las composiciones nuevas no reciben notas ni cambios.
  const current = JSON.parse(readFileSync(new URL('../src/client/ui/studio/presets/colapso-orbital.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateMotionJson(current).notes, []);
});

test('servidor: los errores de Motion JSON dicen dónde están y cómo corregirlos', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { assertValidMotionComposition } = await vite.ssrLoadModule('/server/services/ViperMotionValidation.ts');
    const base = () => ({ schemaVersion: 1, name: 'Errores', compatibleTypes: ['loading'], durationMs: 2000, layers: [{ id: 'title', type: 'title', content: 'Hola' }], timeline: [{ target: 'title', at: 0, duration: 400, properties: { opacity: [0, 1] } }] });
    const message = (mutate) => { const c = base(); mutate(c); try { assertValidMotionComposition(c, 'loading'); return ''; } catch (e) { return e.message; } };
    assert.match(message((c) => { c.timeline[0].properties.skewX = [0, 1]; }), /^timeline\[0\]\.properties\.skewX: .*opacity/);
    assert.match(message((c) => { c.timeline[0].duration = 5000; }), /^timeline\[0\]: termina en 5000 ms.*durationMs \(2000\)/);
    assert.match(message((c) => { c.timeline[0].target = 'nada'; }), /^timeline\[0\]\.target: "nada"/);
    assert.match(message((c) => { c.layers[0].style = { zIndex: 4 }; }), /^layers\.title\.style\.zIndex: /);
    assert.match(message((c) => { c.layers.push({ id: 'title', type: 'text' }); }), /^layers\[1\]\.id: "title" está repetido/);
    assert.match(message((c) => { c.css = '[data-element-id="title"] { animation: vm-a 1s infinite; }'; }), /^css: animation usa "infinite"/);
  } finally {
    await vite.close();
  }
});

describe('MotionVector: helpers puros y fixture vectorial', () => {
  test('motionGradientVector sigue la convención CSS (90° izquierda→derecha, 0° abajo→arriba)', () => {
    const right = motionGradientVector(90);
    assert.ok(Math.abs(right.x1 - 0) < 1e-6);
    assert.ok(Math.abs(right.y1 - 0.5) < 1e-6);
    assert.ok(Math.abs(right.x2 - 1) < 1e-6);
    assert.ok(Math.abs(right.y2 - 0.5) < 1e-6);

    const up = motionGradientVector(0);
    assert.ok(Math.abs(up.x1 - 0.5) < 1e-6);
    assert.ok(Math.abs(up.y1 - 1) < 1e-6);
    assert.ok(Math.abs(up.x2 - 0.5) < 1e-6);
    assert.ok(Math.abs(up.y2 - 0) < 1e-6);
  });

  test('motionPointsAttr formatea pares numéricos como atributo SVG points', () => {
    assert.equal(motionPointsAttr([[0, 0], [10, 5]]), '0,0 10,5');
  });

  test('resolveMotionPaint reescribe url(#id) local, bloquea desconocidas/externas y conserva var(--vm-*)', () => {
    const paintIds = new Map([['sol', 'vm1-emblema-sol']]);
    assert.equal(resolveMotionPaint('url(#sol)', paintIds), 'url(#vm1-emblema-sol)');
    assert.equal(resolveMotionPaint('url(#otro)', paintIds), 'none');
    assert.equal(resolveMotionPaint('url(https://x)', paintIds), 'none');
    assert.equal(resolveMotionPaint('var(--vm-accent)', paintIds), 'var(--vm-accent)');
  });

  test('fixture motion-vector-test.json valida en el contrato con contexto death', () => {
    const source = readFileSync(new URL('./fixtures/motion-vector-test.json', import.meta.url), 'utf8');
    const result = validateMotionJson(source, { context: 'death' });
    assert.deepEqual(result.errors, []);
    assert.ok(result.composition);
  });

  test('contrato cuenta figuras reales por capa, rechaza ids repetidos y exige morph.to/motionPath.shape en cada capa', () => {
    const tri = (id, size) => ({ id, kind: 'polygon', points: [[0, 0], [size, 0], [size / 2, size]] });
    const layers32 = Array.from({ length: 32 }, (_, i) => ({
      id: `v${i}`,
      type: 'vector',
      shapes: [tri('a', 10), tri('b', 20), tri('c', 30)],
    }));
    const allIds = layers32.map((l) => l.id);
    assert.equal(contractShapeCount(layers32, ['a', 'b', 'c']), 96);

    // 32 capas × 3 figuras con shapes:["a","b","c"] y targets en todas: 20 pistas = 1920 objetivos (> 1500).
    const overBudget = {
      schemaVersion: 2,
      name: 'Presupuesto multicapa',
      compatibleTypes: ['death'],
      durationMs: 4000,
      layers: layers32,
      timeline: Array.from({ length: 20 }, () => ({
        targets: allIds,
        shapes: ['a', 'b', 'c'],
        at: 0,
        duration: 400,
        properties: { opacity: [0, 1] },
      })),
    };
    const overRes = validateMotionJson(overBudget);
    assert.ok(overRes.errors.some((e) => /objetivos animados/.test(e)), overRes.errors.join(' | '));
    assert.equal(overRes.budget.animatedTargets, 1920);

    // Una sola pista morph en 32 capas supera morphTracks (8).
    const overMorph = {
      schemaVersion: 2,
      name: 'Morph multicapa',
      compatibleTypes: ['death'],
      durationMs: 4000,
      layers: layers32,
      timeline: [
        { targets: allIds, shapes: ['a'], at: 0, duration: 400, properties: { morph: { to: 'b' } } },
      ],
    };
    const overMorphRes = validateMotionJson(overMorph);
    assert.ok(overMorphRes.errors.some((e) => /figuras con morph/.test(e)), overMorphRes.errors.join(' | '));

    // Lista shapes con ids repetidos.
    const dupShapes = {
      schemaVersion: 2,
      name: 'Ids repetidos',
      compatibleTypes: ['death'],
      durationMs: 2000,
      layers: [{ id: 'v0', type: 'vector', shapes: [tri('a', 10), tri('b', 20)] }],
      timeline: [
        { target: 'v0', shapes: ['a', 'a'], at: 0, duration: 400, properties: { opacity: [0, 1] } },
      ],
    };
    const dupRes = validateMotionJson(dupShapes);
    assert.ok(dupRes.errors.includes('timeline[0].shapes: ids repetidos.'), dupRes.errors.join(' | '));

    // morph.to existe en una capa vector pero falta en otra de la misma pista.
    const missingMorphTo = {
      schemaVersion: 2,
      name: 'Morph parcial',
      compatibleTypes: ['death'],
      durationMs: 2000,
      layers: [
        { id: 'v0', type: 'vector', shapes: [tri('a', 10), tri('b', 20)] },
        { id: 'v1', type: 'vector', shapes: [tri('a', 10)] },
      ],
      timeline: [
        { targets: ['v0', 'v1'], shapes: ['a'], at: 0, duration: 400, properties: { morph: { to: 'b' } } },
      ],
    };
    const missingMorphRes = validateMotionJson(missingMorphTo);
    assert.ok(
      missingMorphRes.errors.some((e) => e.includes('timeline[0].properties.morph') && e.includes('v1')),
      missingMorphRes.errors.join(' | '),
    );

    // motionPath.shape existe en una capa vector pero falta en otra de la misma pista.
    const missingPath = {
      schemaVersion: 2,
      name: 'MotionPath parcial',
      compatibleTypes: ['death'],
      durationMs: 2000,
      layers: [
        { id: 'v0', type: 'vector', shapes: [tri('a', 10), { id: 'ruta', kind: 'path', d: 'M0 0 L50 50' }] },
        { id: 'v1', type: 'vector', shapes: [tri('a', 10)] },
      ],
      timeline: [
        { targets: ['v0', 'v1'], shapes: ['a'], at: 0, duration: 400, properties: { motionPath: { shape: 'ruta' } } },
      ],
    };
    const missingPathRes = validateMotionJson(missingPath);
    assert.ok(
      missingPathRes.errors.some((e) => e.includes('timeline[0].properties.motionPath') && e.includes('v1')),
      missingPathRes.errors.join(' | '),
    );
  });

  test('planShapeMorphs planifica la cadena determinista A→B, B→C, C→B con orígenes original, b y c', () => {
    const tri = (id, size) => ({ id, kind: 'polygon', points: [[0, 0], [size, 0], [size / 2, size]] });
    const composition = {
      schemaVersion: 2,
      name: 'Cadena morph',
      compatibleTypes: ['death'],
      durationMs: 3000,
      layers: [
        { id: 'art', type: 'vector', shapes: [tri('a', 10), tri('b', 20), tri('c', 30)] },
      ],
      timeline: [
        // Desordenadas adrede para comprobar el orden enter < ambient < exit y por inicio.
        { target: 'art', shapes: ['a'], phase: 'exit', at: 0, duration: 400, properties: { morph: { to: 'b' } } },
        { target: 'art', shapes: ['a'], phase: 'enter', at: 600, duration: 400, properties: { morph: { to: 'c' } } },
        { target: 'art', shapes: ['a'], phase: 'enter', at: 0, duration: 400, properties: { morph: { to: 'b' } } },
      ],
    };
    assert.deepEqual(validateMotionJson(composition).errors, []);
    const plan = planShapeMorphs(composition, 'art', 'a');
    assert.equal(plan.length, 3);
    assert.deepEqual(
      plan.map((t) => ({ index: t.index, phase: t.phase, from: t.from, to: t.to })),
      [
        { index: 0, phase: 'enter', from: 'original', to: 'b' },
        { index: 1, phase: 'enter', from: 'b', to: 'c' },
        { index: 2, phase: 'exit', from: 'c', to: 'b' },
      ],
    );
  });

  test('planShapeMorphs: un morph con loop alternado par vuelve a su origen y el siguiente sale de ahí', () => {
    const tri = (id, size) => ({ id, kind: 'polygon', points: [[0, 0], [size, 0], [size / 2, size]] });
    const composition = {
      schemaVersion: 2,
      name: 'Cadena alternada',
      compatibleTypes: ['death'],
      durationMs: 3000,
      layers: [{ id: 'art', type: 'vector', shapes: [tri('a', 10), tri('b', 20), tri('c', 30)] }],
      timeline: [
        { target: 'art', shapes: ['a'], phase: 'enter', at: 0, duration: 200, loop: 1, alternate: true, properties: { morph: { to: 'b' } } },
        { target: 'art', shapes: ['a'], phase: 'enter', at: 500, duration: 200, properties: { morph: { to: 'c' } } },
      ],
    };
    assert.deepEqual(validateMotionJson(composition).errors, []);
    const plan = planShapeMorphs(composition, 'art', 'a');
    assert.deepEqual(
      plan.map((t) => ({ from: t.from, to: t.to, endsAtFrom: t.endsAtFrom })),
      [
        { from: 'original', to: 'b', endsAtFrom: true },
        { from: 'original', to: 'c', endsAtFrom: false },
      ],
    );
  });
});

describe('backgroundTimeline v2: contrato y resolveBackgroundTrack', () => {
  const cubeScene = {
    layout: 'orbital',
    count: 10,
    colors: ['#38bdf8', '#f43f5e'],
    size: 30,
    spread: 1,
    depth: 500,
    perspective: 850,
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    formation: 1,
    speed: 1,
    intensity: 0.6,
    orbit: 0.5,
    cameraX: 0,
    cameraY: 0,
    rotation: 0,
    glow: 0.5,
  };
  const makeV2 = (backgroundTimeline, extra = {}) => ({
    schemaVersion: 2,
    name: 'Fondo coreografiado',
    compatibleTypes: ['death'],
    durationMs: 4000,
    labels: { impacto: 400 },
    backgroundPreset: 'bg_voxel_cubes',
    backgroundScene: cubeScene,
    backgroundTimeline,
    layers: [{ id: 'title', type: 'title', content: 'ELIMINADO' }],
    timeline: [{ target: 'title', at: 0, duration: 500, properties: { opacity: [0, 1] } }],
    ...extra,
  });

  test('acepta values de 4 valores, at con etiqueta y ambient con alternate y curva spring', () => {
    const comp = makeV2([
      { property: 'formation', at: 0, duration: 800, values: [1, 0.2, 0.8, 1] },
      { property: 'glow', at: { label: 'impacto', offset: 50 }, duration: 600, values: [0.2, 1, 0.4] },
      {
        property: 'orbit',
        phase: 'ambient',
        alternate: true,
        at: 0,
        duration: 1500,
        values: [0.3, 1.4],
        ease: { name: 'spring', bounce: 0.3, duration: 800 },
      },
    ]);
    assert.deepEqual(validateMotionJson(comp).errors, []);
  });

  test('rechaza combinaciones inválidas de valores, fases, etiquetas, presupuesto y rangos', () => {
    const bothForms = validateMotionJson(makeV2([
      { property: 'formation', at: 0, duration: 500, from: 0, to: 1, values: [0, 1] },
    ]));
    assert.ok(bothForms.errors.some((e) => e.includes('usa from y to, o values, no las dos')), bothForms.errors.join(' | '));

    const neitherForm = validateMotionJson(makeV2([
      { property: 'formation', at: 0, duration: 500 },
    ]));
    assert.ok(neitherForm.errors.some((e) => e.includes('usa from y to, o values, no las dos')), neitherForm.errors.join(' | '));

    const exitPhase = validateMotionJson(makeV2([
      { property: 'formation', at: 0, duration: 500, from: 1, to: 0, phase: 'exit' },
    ]));
    assert.ok(
      exitPhase.errors.some((e) => e.includes('el fondo aún no tiene fase de salida: anima la salida en las capas')),
      exitPhase.errors.join(' | '),
    );

    const altInEnter = validateMotionJson(makeV2([
      { property: 'orbit', at: 0, duration: 500, from: 0.2, to: 1, phase: 'enter', alternate: true },
    ]));
    assert.ok(altInEnter.errors.length > 0, 'alternate en enter debe rechazarse');

    const missingLabel = validateMotionJson(makeV2([
      { property: 'formation', at: { label: 'inexistente' }, duration: 500, from: 1, to: 0 },
    ]));
    assert.ok(missingLabel.errors.length > 0, 'etiqueta inexistente debe rechazarse');

    const eightAmbient = validateMotionJson(makeV2(
      Array.from({ length: 8 }, () => ({ property: 'orbit', phase: 'ambient', at: 0, duration: 1000, from: 0.2, to: 1 })),
    ));
    assert.deepEqual(eightAmbient.errors, []);

    const nineAmbient = validateMotionJson(makeV2(
      Array.from({ length: 9 }, () => ({ property: 'orbit', phase: 'ambient', at: 0, duration: 1000, from: 0.2, to: 1 })),
    ));
    assert.ok(nineAmbient.errors.length > 0, '9 pistas ambient debe rechazarse');

    const outOfRangeValues = validateMotionJson(makeV2([
      { property: 'formation', at: 0, duration: 500, values: [1, 1.5, 0] },
    ]));
    assert.ok(outOfRangeValues.errors.length > 0, 'valor fuera de rango en values debe rechazarse');
  });

  test('composición antigua {property, at, duration, from, to} sigue siendo válida y resolveBackgroundTrack resuelve valores y etiquetas', () => {
    const legacy = {
      schemaVersion: 1,
      name: 'Fondo v1',
      compatibleTypes: ['death'],
      durationMs: 2500,
      backgroundPreset: 'bg_voxel_cubes',
      backgroundScene: cubeScene,
      backgroundTimeline: [
        { property: 'formation', at: 100, duration: 600, from: 0, to: 1, ease: 'outCubic' },
      ],
      layers: [{ id: 'title', type: 'title', content: 'ELIMINADO' }],
      timeline: [{ target: 'title', at: 0, duration: 500, properties: { opacity: [0, 1] } }],
    };
    const res = validateMotionJson(legacy);
    assert.deepEqual(res.errors, []);
    assert.deepEqual(resolveBackgroundTrack(legacy.backgroundTimeline[0]), {
      start: 100,
      duration: 600,
      values: [0, 1],
      phase: 'enter',
      alternate: false,
      ease: 'outCubic',
    });

    const labeled = resolveBackgroundTrack(
      {
        property: 'orbit',
        at: { label: 'impacto', offset: -50 },
        duration: 1200,
        values: [0.3, 1.2, 0.3],
        phase: 'ambient',
        alternate: true,
        ease: { name: 'spring', bounce: 0.25 },
      },
      { impacto: 400 },
    );
    assert.deepEqual(labeled, {
      start: 350,
      duration: 1200,
      values: [0.3, 1.2, 0.3],
      phase: 'ambient',
      alternate: true,
      ease: { name: 'spring', bounce: 0.25 },
    });
  });
});
