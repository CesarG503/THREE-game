// Viper Motion v2 — the shared contract (server/shared/viperMotionContract.ts).
// Adversarial cases come from the independent security review (.viper-ai/LOGS/2026-12-09-codex-auditoria-contrato-v2.md):
// these tests check the validator; the browser-level checks (requests, visibility, cleanup) run in block 8.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const [contract, motion, validation] = await Promise.all([
  vite.ssrLoadModule('/server/shared/viperMotionContract.ts'),
  vite.ssrLoadModule('/src/client/ui/studio/ViperMotion.ts'),
  vite.ssrLoadModule('/server/services/ViperMotionValidation.ts'),
]);
const keyframeOps = await vite.ssrLoadModule('/src/client/ui/studio/MotionKeyframeOps.ts');
const { validateMotionJson, validateMotionCss } = motion;
const { assertValidMotionComposition } = validation;
after(() => vite.close());

const { validateMotionComposition, computeStaggerDelays, staggerUpperBound, resolveSpreadValue, parseMotionPath, expandMotionTrack, MOTION_EFFECTS, MOTION_PROPERTIES, isMotionStyleKey, buildMotionSchema } = contract;
const { setMotionKeyframe } = keyframeOps;

const v2 = (extra = {}) => ({
  schemaVersion: 2, name: 'Prueba', compatibleTypes: ['death'], durationMs: 4000,
  layers: [
    { id: 'respawn', type: 'action_button', action: 'respawn', content: 'Reaparecer' },
    { id: 'title', type: 'title', content: 'ELIMINADO POR {killer_name}', split: { by: 'chars' } },
    { id: 'panel', type: 'panel', group: 'marco' },
    { id: 'rule', type: 'divider', group: 'marco' },
  ],
  timeline: [{ target: 'panel', at: 0, duration: 400, properties: { opacity: [0, 1] } }],
  ...extra,
});
const errorsOf = (c, options) => validateMotionComposition(c, options).errors;
const rejects = (c, pattern, options) => {
  const errors = errorsOf(c, options);
  assert.ok(errors.length, `debía rechazarse: ${JSON.stringify(c).slice(0, 160)}`);
  if (pattern) assert.ok(errors.some((e) => pattern.test(e)), `sin error ${pattern}: ${errors.join(' | ')}`);
};

test('contrato v2: una composición completa con grupos, etiquetas, efectos y parámetros es válida', () => {
  const c = v2({
    speed: 1.2, intensity: 0.8,
    params: { accent: { type: 'color', label: 'Acento', value: '#ff2d6f' }, font: { type: 'font', label: 'Tipografía', value: 'rajdhani' } },
    labels: { golpe: 600 },
    css: '[data-element-id="title"] { color: var(--vm-accent); letter-spacing: 2px !important; }',
    timeline: [
      { target: 'title', segments: 'chars', at: 0, duration: 700, effect: 'reconstruir', options: { scatter: 180 } },
      { group: 'marco', at: { label: 'golpe' }, duration: 500, properties: { scaleX: [0, 1], opacity: [0, 0.6, 1] }, ease: { name: 'spring', bounce: 0.3 }, stagger: { each: 80, from: 'center' } },
      { target: 'respawn', at: 1200, duration: 400, properties: { opacity: [0, 1], translateY: [24, 0] }, ease: 'outBack' },
      { target: 'panel', at: 1700, duration: 2000, phase: 'ambient', properties: { translateY: [0, -6] }, ease: 'inOutSine' },
    ],
  });
  const result = validateMotionComposition(c);
  assert.deepEqual(result.errors, []);
  assert.notEqual(result.composition, c, 'devuelve una copia, nunca la entrada');
  assert.equal(result.budget.expandedTracks, 4);
});

test('Spatial Studio: admite parámetros declarativos y pistas animables sobre capas vectoriales', () => {
  const spatial = {
    primitive: 'box', dimensions: [0.5, 0.25, 0.3], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 24, radius: 2, distribution: 'helix', staggerMs: 24, seed: 31 }, material: 'titanium', lighting: 'cool',
  };
  const composition = v2({
    layers: [{ id: 'mesh', type: 'vector', viewBox: [0, 0, 100, 100], shapes: [{ id: 'master', kind: 'circle', cx: 50, cy: 50, r: 20, fill: '#00d2ff' }], spatial }],
    timeline: [{ target: 'mesh', at: 0, duration: 900, properties: { spatialZ: [0, -3], spatialRadius: [2, 4], spatialInstanceRotation: [0, 360] }, stagger: { each: 24, from: 'center', seed: 31 } }],
  });
  assert.deepEqual(validateMotionComposition(composition).errors, []);
  assert.deepEqual(validateMotionJson(composition).errors, []);
});

test('capas espaciales independientes: comparten contrato y requieren geometría', () => {
  const spatial = {
    primitive: 'torus', dimensions: [0.5, 0.25, 0.3], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 12, radius: 1, distribution: 'ring', staggerMs: 20, seed: 1 }, material: 'cyan', lighting: 'studio',
  };
  const layers = [
    { id: 'mesh1', type: 'spatial', spatial },
    { id: 'mesh2', type: 'spatial', spatial: { ...spatial, material: 'amber' } },
  ];
  const composition = v2({ layers, timeline: [{ target: 'mesh2', at: 0, duration: 700, properties: { spatialRotationY: [0, 180] } }] });
  assert.deepEqual(validateMotionComposition(composition).errors, []);
  assert.deepEqual(validateMotionJson(composition).errors, []);
  rejects(v2({ layers: [{ id: 'mesh', type: 'spatial' }], timeline: [] }), /necesita geometría/);
  rejects(v2({ layers: [{ ...layers[0], shapes: [] }], timeline: [] }), /shapes/);
});

test('jerarquía espacial: permite padres locales acotados y rechaza referencias, ciclos y profundidad excesiva', () => {
  const spatial = {
    primitive: 'box', dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 1, radius: 0, distribution: 'ring', staggerMs: 0, seed: 1 }, material: 'cyan', lighting: 'cool',
  };
  const layers = Array.from({ length: 10 }, (_, i) => ({ id: `node${i}`, type: 'spatial', spatial: { ...spatial, ...(i ? { parent: `node${i - 1}` } : {}), ...(i === 1 ? { pivot: [0.5, -0.25, 0] } : {}) } }));
  assert.deepEqual(validateMotionComposition(v2({ layers: layers.slice(0, 8), timeline: [] })).errors, []);
  assert.deepEqual(validateMotionJson(v2({ layers: layers.slice(0, 8), timeline: [] })).errors, []);
  rejects(v2({ layers: [{ ...layers[0], spatial: { ...spatial, parent: 'missing' } }], timeline: [] }), /no identifica una capa espacial/);
  rejects(v2({ layers: [{ ...layers[0], spatial: { ...spatial, parent: 'plain' } }, { id: 'plain', type: 'panel' }], timeline: [] }), /no identifica una capa espacial/);
  rejects(v2({ layers: [{ ...layers[0], spatial: { ...spatial, parent: 'node1' } }, { ...layers[1], spatial: { ...spatial, parent: 'node0' } }], timeline: [] }), /referencia circular/);
  rejects(v2({ layers, timeline: [] }), /supera 8 niveles/);
  rejects(v2({ layers: [{ ...layers[0], spatial: { ...spatial, pivot: [0, 21, 0] } }], timeline: [] }), /pivot/);
});

test('material 3D: color, acabado, emisión y opacidad animables con rangos acotados', () => {
  const spatial = {
    primitive: 'box', dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 1, radius: 0, distribution: 'ring', staggerMs: 0, seed: 1 }, material: 'cyan', lighting: 'cool',
  };
  const layer = { id: 'metal', type: 'spatial', spatial };
  const track = {
    target: 'metal', at: 0, duration: 1000,
    properties: { spatialMaterialColor: ['#00d2ff', '#ff8b4a'], spatialMetalness: [0.2, 0.9], spatialRoughness: [0.8, 0.15], spatialEmissiveIntensity: [0, 2.5], spatialMaterialOpacity: [1, 0.4] },
  };
  assert.deepEqual(validateMotionComposition(v2({ layers: [layer], timeline: [track] })).errors, []);
  assert.deepEqual(validateMotionJson(v2({ layers: [layer], timeline: [track] })).errors, []);
  rejects(v2({ layers: [layer], timeline: [{ ...track, properties: { spatialMetalness: [0.2, 1.1] } }] }), /spatialMetalness/);
  rejects(v2({ layers: [layer], timeline: [{ ...track, properties: { spatialMaterialColor: ['#00d2ff', 'var(--vm-accent)'] } }] }), /colores literales/);
  rejects(v2({ layers: [{ id: 'plain', type: 'panel' }], timeline: [{ ...track, target: 'plain' }] }), /Spatial Motion/);
});

test('iluminación 3D: rig persistente y pistas de color, intensidad y posición con contrato idéntico cliente/servidor', () => {
  const spatial = { primitive: 'box', dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: 'ring', staggerMs: 0, seed: 1 }, material: 'cyan', lighting: 'cool' };
  const layers = [{ id: 'core', type: 'spatial', spatial }];
  const composition = v2({ spatialScene: { lighting: 'cool', lightingRig: { ambientIntensity: 1.3, keyIntensity: 4, fillIntensity: 12, keyPosition: [3, 6, 2], fillPosition: [-2, 1, -3], ambientColor: '#8299bb', keyColor: '#61eaff', fillColor: '#ff7040' } }, layers, timeline: [{ target: 'scene_lighting', at: 0, duration: 800, properties: { sceneKeyIntensity: [2.8, 6], sceneFillPositionY: [1, 4], sceneKeyColor: ['#71e9ff', '#ff7040'] } }] });
  assert.deepEqual(validateMotionComposition(composition).errors, []);
  assert.deepEqual(validateMotionJson(composition).errors, []);
  rejects(v2({ layers, timeline: [{ target: 'scene_lighting', at: 0, duration: 800, properties: { sceneFillIntensity: [0, 41] } }] }), /sceneFillIntensity/);
  rejects(v2({ layers, timeline: [{ target: 'scene_lighting', at: 0, duration: 800, properties: { sceneAmbientColor: ['#00d2ff', 'var(--vm-accent)'] } }] }), /colores literales/);
  rejects(v2({ layers: [{ id: 'plain', type: 'panel' }], timeline: [{ target: 'scene_lighting', at: 0, duration: 800, properties: { sceneKeyIntensity: [1, 2] } }] }), /no es el id/);
  rejects(v2({ spatialScene: { lightingRig: { keyPosition: [0, 21, 0] } }, layers, timeline: [] }), /keyPosition/);
});

test('Eclipse · Reconstrucción: preset de galería conserva capas previas y añade motion v2 espacial acotado', () => {
  const preset = JSON.parse(readFileSync(new URL('../src/client/ui/studio/presets/reconstruccion.json', import.meta.url), 'utf8'));
  const result = validateMotionComposition(preset, { context: 'death' });
  assert.deepEqual(result.errors, []);
  assert.equal(result.composition.schemaVersion, 2);
  assert.ok(result.composition.layers.some((layer) => layer.id === 'eclipse-fragments' && layer.spatial.instances.count === 36));
  assert.ok(result.composition.timeline.some((track) => track.effect === 'reconstruir' && track.segments === 'chars'));
  assert.ok(result.composition.timeline.some((track) => track.target === 'eclipse-fragments' && track.phase === 'exit'));
});

test('Bauhaus: segunda dirección artística conserva vector, morph, órbita y parámetros editables', () => {
  const preset = JSON.parse(readFileSync(new URL('../src/client/ui/studio/presets/bauhaus.json', import.meta.url), 'utf8'));
  const result = validateMotionComposition(preset, { context: 'death' });
  assert.deepEqual(result.errors, []);
  assert.ok(result.composition.layers.some((layer) => layer.id === 'composicion-bauhaus' && layer.shapes.length >= 9));
  assert.ok(result.composition.timeline.some((track) => track.properties?.motionPath));
  assert.ok(result.composition.timeline.some((track) => track.properties?.morph));
  assert.ok(result.composition.params.accent);
});

test('Auto-Key de color conserva los tiempos y valores numéricos de las demás propiedades', () => {
  const track = { target: 'metal', at: 0, duration: 600, properties: { spatialMetalness: [0.1, 0.5, 0.8] }, keyframeTimes: { spatialMetalness: [0, 200, 600] } };
  const result = setMotionKeyframe(track, 'spatialMaterialColor', 400, '#00d2ff', '#ff8b4a');
  assert.equal(result.error, undefined);
  assert.deepEqual(track.properties.spatialMaterialColor, ['#00d2ff', '#ff8b4a', '#ff8b4a']);
  assert.deepEqual(track.keyframeTimes.spatialMaterialColor, [0, 400, 600]);
  assert.deepEqual(track.keyframeTimes.spatialMetalness, [0, 200, 600]);
  assert.deepEqual(track.properties.spatialMetalness, [0.1, 0.5, 0.8]);
});

test('tiempos exactos por propiedad: acepta offsets crecientes y rechaza desajustes', () => {
  const track = { target: 'title', phase: 'enter', at: 0, duration: 1600, properties: { opacity: [0, 1, 0.5] }, keyframeTimes: { opacity: [0, 350, 1600] }, ease: 'linear' };
  assert.deepEqual(validateMotionComposition(v2({ timeline: [track] })).errors, []);
  assert.deepEqual(validateMotionJson(v2({ timeline: [track] })).errors, []);
  rejects(v2({ timeline: [{ ...track, keyframeTimes: { opacity: [0, 1600] } }] }), /keyframeTimes/);
  rejects(v2({ timeline: [{ ...track, keyframeTimes: { opacity: [0, 900, 800] } }] }), /keyframeTimes/);
  rejects(v2({ timeline: [{ ...track, keyframeTimes: { opacity: [0, 350, 1600], color: [0, 1600] } }] }), /keyframeTimes.color/);
});

test('curvas por segmento validan longitud, propiedad y overshoot seguro', () => {
  const track = { target: 'title', at: 0, duration: 1000, properties: { opacity: [0, .5, 1] }, keyframeTimes: { opacity: [0, 300, 1000] }, segmentEases: { opacity: [{ name: 'cubicBezier', points: [.4, 0, .6, 1] }, null] } };
  assert.deepEqual(validateMotionComposition(v2({ timeline: [track] })).errors, []);
  assert.deepEqual(validateMotionJson(v2({ timeline: [track] })).errors, []);
  rejects(v2({ timeline: [{ ...track, segmentEases: { opacity: ['linear'] } }] }), /segmentEases.opacity/);
  // A rebound that stays inside 0–1 is fine (0 → 0.5 peaks near 0.55); one that passes 1 is not.
  assert.deepEqual(validateMotionComposition(v2({ timeline: [{ ...track, segmentEases: { opacity: ['outBack', null] } }] })).errors, []);
  rejects(v2({ timeline: [{ ...track, properties: { opacity: [0, 1, 1] }, segmentEases: { opacity: ['outBack', null] } }] }), /rebasa el rango/);
  rejects(v2({ timeline: [{ ...track, keyframeTimes: undefined }] }), /segmentEases.opacity/);
  const position = { ...track, properties: { translateX: ['0%', '10%', '20%'] }, keyframeTimes: { translateX: [0, 300, 1000] }, segmentEases: { translateX: ['outBack', null] } };
  assert.deepEqual(validateMotionComposition(v2({ timeline: [position] })).errors, []);
});

test('Spatial Studio: rechaza presupuesto excedido, propiedades inválidas y referencias cruzadas', () => {
  const spatial = {
    primitive: 'box', dimensions: [0.5, 0.25, 0.3], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
    instances: { count: 64, radius: 2, distribution: 'ring', staggerMs: 24, seed: 31 }, material: 'titanium', lighting: 'cool',
  };
  const layers = Array.from({ length: 5 }, (_, i) => ({ id: `mesh${i}`, type: 'vector', viewBox: [0, 0, 100, 100], shapes: [{ id: 'master', kind: 'circle', cx: 50, cy: 50, r: 20, fill: '#00d2ff' }], spatial }));
  rejects(v2({ layers, timeline: [] }), /instancias 3D/);
  const vectorLayer = { id: 'mesh', type: 'vector', viewBox: [0, 0, 100, 100], shapes: [{ id: 'master', kind: 'circle', cx: 50, cy: 50, r: 20, fill: '#00d2ff' }], spatial };
  rejects(v2({ layers: [{ ...vectorLayer, spatial: { ...spatial, material: 'url(https://evil.test)' } }], timeline: [] }), /material/);
  rejects(v2({ layers: [vectorLayer], timeline: [{ target: 'mesh', at: 0, duration: 500, properties: { spatialX: [0, Infinity] } }] }), /spatialX/);
  rejects(v2({ layers: [vectorLayer], timeline: [{ target: 'missing', at: 0, duration: 500, properties: { spatialX: [0, 2] } }] }), /target|capa|layers/i);
});

test('CSS: escapes, comentarios, image-set, variables indirectas y !important de visibilidad se rechazan', () => {
  const corpus = [
    String.raw`[data-element-id="x"] { background-image: u\72l("https://a.example/p") }`,
    '[data-element-id="x"] { background-image: image-set("https://a.example/p" 1x) }',
    '[data-element-id="x"] { background-image: -webkit-image-set("https://a.example/p" 1x) }',
    '[data-element-id="x"] { --vm-img: image-set("https://a.example/p" 1x) }',
    '[data-element-id="x"] { background: cross-fade(url(a), url(b)) }',
    '[data-element-id="x"] { content: attr(data-secret) }',
    '[data-element-id="x"] { width: env(safe-area-inset-left) }',
    '[data-element-id="x"] { color: red /* comentario */ }',
    String.raw`[data-element-id="x"] { animation: vm-a 1s \69nfinite }`,
    '[data-element-id="x"] { opacity: 0 !important }',
    '[data-element-id="x"] { clip-path: inset(100%) !important }',
    '[data-element-id="x"] { & body { color: red } }',
    '[data-element-id="x"] > div { color: red }',
    '@media (min-width: 1px) { [data-element-id="x"] { color: red } }',
    '@font-face { font-family: x; src: url(https://a.example/f.woff) }',
    '[data-element-id="x"] { width: 100000000px }',
    '[data-element-id="x"] { filter: blur(100000px) }',
    '[data-element-id="x"] { box-shadow: 0 0 900px red }',
    '[data-element-id="x"] { transform: matrix(1, 0, 0, 1, 0, 0) }',
    '[data-element-id="x"] { transform: scale(50) }',
    '[data-element-id="x"] { animation: vm-a 1s 999999999 }',
    '@keyframes vm-f { from { opacity: 0 } to { opacity: 1 } } [data-element-id="x"] { animation: vm-f 80ms 5 alternate }',
  ];
  for (const css of corpus) assert.ok(validateMotionCss(css).errors.length, css);
  // What creators legitimately wrote before still passes.
  for (const css of [
    '[data-element-id="title"] { letter-spacing: 4px !important; text-shadow: 0 0 34px #08d9ff73, 0 2px 0 rgba(0,0,0,.6); transform-origin: left center !important; }',
    '@keyframes vm-in { from { opacity: 0 } to { opacity: 1 } } [data-element-id="title"] { animation: vm-in 200ms ease-out both; }',
    '[data-element-id="title"] .vm-char { color: #fff; } [data-shape-id="arc"] { opacity: .8; }',
  ]) assert.deepEqual(validateMotionCss(css).errors, [], css);
});

test('estilos JSON: las mismas reglas que el CSS y solo claves del contrato', () => {
  const withStyle = (style) => v2({ layers: [{ id: 'panel', type: 'panel', style }], timeline: [] });
  rejects(withStyle({ gradient: 'image-set("https://a.example/p" 1x)' }), /style\.gradient/);
  rejects(withStyle({ cssText: 'background:url(https://a.example/p)' }), /style\.cssText/);
  rejects(withStyle({ filter: 'blur(100000px)' }), /style\.filter/);
  rejects(withStyle({ fontSize: 100000000 }), /style\.fontSize/);
  rejects(withStyle({ scaleX: 100000000 }), /style\.scaleX/);
  rejects(withStyle({ boxShadow: '0 0 4000px red' }), /style\.boxShadow/);
  assert.equal(isMotionStyleKey('cssText'), false);
  assert.equal(isMotionStyleKey('fontSize'), true);
});

test('paridad: cliente y servidor dan el mismo veredicto y no se contaminan prototipos', async () => {
    const scene = { layout: 'orbital', count: 21, colors: ['#ffffff'], size: 20, spread: 1, depth: 100, perspective: 800, speed: 1, intensity: 0.5, orbit: 1, cameraX: 0, cameraY: 0, rotation: 0, glow: 0 };
    const corpus = [
      { schemaVersion: 1, name: 'Sin id', compatibleTypes: ['death'], durationMs: 1000, layers: [{ type: 'text' }], timeline: [{ at: 0, duration: 1, properties: { opacity: [0, 1] } }] },
      { schemaVersion: 1, name: 'Cubos antiguos', compatibleTypes: ['death'], durationMs: 1000, backgroundPreset: 'bg_voxel_cubes', backgroundScene: scene, layers: [], timeline: [] },
      ...['__proto__', 'constructor', 'toString', 'hasOwnProperty'].map((property) => ({ schemaVersion: 1, name: 'Fondo', compatibleTypes: ['death'], durationMs: 1000, backgroundPreset: 'bg_voxel_cubes', backgroundScene: { ...scene, count: 5 }, layers: [], timeline: [], backgroundTimeline: [{ property, at: 0, duration: 1, from: 0, to: 1 }] })),
      JSON.parse('{"schemaVersion":2,"name":"Clave","compatibleTypes":["death"],"durationMs":1000,"layers":[],"timeline":[],"__proto__":{"polluted":1}}'),
      v2({ timeline: [{ target: 'panel', at: 0, duration: 100, properties: { constructor: [0, 1] } }] }),
      v2({ timeline: [{ target: 'panel', at: 0, duration: 100, effect: 'toString' }] }),
      v2(),
    ];
    for (const c of corpus) {
      const client = validateMotionJson(c).errors.length === 0;
      let server = true;
      try { assertValidMotionComposition(c); } catch { server = false; }
      assert.equal(client, server, JSON.stringify(c).slice(0, 120));
    }
    assert.equal(validateMotionJson(corpus[0]).errors.length > 0, true, 'una capa sin id ya no se acepta en el cliente');
    assert.equal(validateMotionJson(corpus[1]).errors.length, 0, 'las escenas antiguas de 21 cubos se adaptan en ambos lados');
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
});

test('acciones protegidas: no se pueden ocultar, alejar ni animar en ambiente', () => {
  rejects(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { opacity: [1, 0] } }] }), /opacidad 0\.6/);
  rejects(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { opacity: [0, 0] } }] }), /opacidad 0\.6/);
  rejects(v2({ timeline: [{ target: 'respawn', at: 500, duration: 2000, phase: 'ambient', properties: { opacity: [1, 0.3] } }] }), /no admiten movimiento de ambiente/);
  rejects(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { translateX: [0, 900] } }] }), /en su sitio/);
  rejects(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { clipPath: ['inset(0% 0% 0% 0%)', 'inset(0% 100% 0% 0%)'] } }] }), /recortada/);
  rejects(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { scale: [1, 0.1] } }] }), /diminuta/);
  rejects(v2({ css: '[data-element-id="respawn"] { opacity: .1 }' }), /solo admite estilos de apariencia/);
  rejects(v2({ css: '[data-element-id="respawn"] { color: #fff !important; transform: scale(0) }' }), /solo admite estilos de apariencia/);
  // Entering legibly is fine, and so is a full turn that ends upright.
  assert.deepEqual(errorsOf(v2({ timeline: [{ target: 'respawn', at: 0, duration: 400, properties: { opacity: [0, 1], rotate: [0, 360], translateY: [30, 0] } }] })), []);
  assert.deepEqual(errorsOf(v2({ css: '[data-element-id="respawn"] { color: #fff !important; box-shadow: 0 0 20px #0ff }' })), []);
});

test('texto dividido: plantillas literales, variables volátiles fuera y presupuesto con variables largas', () => {
  const layer = (content, split = { by: 'chars' }) => v2({ layers: [{ id: 'title', type: 'title', content, split }], timeline: [] });
  assert.deepEqual(errorsOf(layer('<img src=x onerror=alert(1)> &amp; 😀👩‍👩‍👧')), [], 'el contenido es texto, no HTML');
  // Live values split by chars or words update in place; lines and clones would re-split on every change.
  assert.deepEqual(errorsOf(layer('{countdown}')), []);
  assert.deepEqual(errorsOf(layer('Quedan {countdown} s', { by: 'words' })), []);
  rejects(layer('{countdown}', { by: 'chars', clone: 'top' }), /cambia varias veces por segundo/);
  rejects(layer('Cargando {percent}%', { by: 'lines' }), /cambia varias veces por segundo/, { context: undefined });
  rejects(layer('{killer_name} {killer_weapon} {cause} {details} {victim_name} {killer_clan}'), /segmentos/);
  rejects(layer('texto', { by: 'lines', clone: 'right' }), /no se admite con by "lines"/);
  rejects(layer('texto', { by: 'letters' }), /split/);
  rejects(v2({ layers: [{ id: 'panel', type: 'panel', split: { by: 'chars' } }], timeline: [] }), /solo en capas de texto/);
  // Death data layers are plain text filled by the game: they split too; buttons stay whole.
  assert.deepEqual(errorsOf(v2({ layers: [{ id: 'killer', type: 'killer_info', content: '{killer_name}', split: { by: 'chars' } }], timeline: [] })), []);
  rejects(v2({ layers: [{ id: 'btn', type: 'action_button', content: 'Volver', action: 'respawn', split: { by: 'chars' } }], timeline: [] }), /solo en capas de texto/);
});

test('expansión máxima: escalonado, velocidad, geometría y morph quedan acotados antes de animar', () => {
  // The reviewer's case: 200 targets, each 1000 ms, start 10000, speed 0.25 → 848 s.
  rejects(v2({ speed: 0.25, durationMs: 30000, timeline: [{ target: 'title', segments: 'chars', at: 0, duration: 3000, properties: { opacity: [0, 1] }, stagger: { each: 1000, start: 10000 } }] }), /velocidad 0\.25/);
  rejects(v2({ timeline: [{ target: 'title', segments: 'chars', at: 0, duration: 300, properties: { opacity: [0, 1] }, stagger: { each: 400 } }] }), /escalonado/);
  rejects(v2({ timeline: [{ group: 'marco', at: 0, duration: 300, properties: { opacity: [0, 1] }, stagger: { each: 10, grid: [0, 0] } }] }), /grid/);
  rejects(v2({ timeline: [{ group: 'marco', at: 0, duration: 300, properties: { opacity: [0, 1] }, ease: { name: 'spring', bounce: 5, duration: 60000 } }] }), /bounce|duration/);
  const vector = (shapes, extra = {}) => v2({ layers: [{ id: 'art', type: 'vector', viewBox: [0, 0, 100, 100], shapes, ...extra }], timeline: [] });
  rejects(vector([{ id: 'p', kind: 'path', d: 'M0 0 L1000000 0' }]), /números entre/);
  rejects(vector([{ id: 'p', kind: 'path', d: 'M0 0 L10 10' }], { viewBox: [0, 0, 0, 0] }), /viewBox/);
  rejects(vector([{ id: 'p', kind: 'path', d: 'M0 0 <script>' }]), /carácter no permitido/);
  rejects(vector([{ id: 'p', kind: 'path', d: `M0 0 ${'L1 1 '.repeat(400)}` }]), /comandos|caracteres/);
  const shapes = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, kind: 'polygon', points: [[0, 0], [10, 0], [5, 9]] }));
  rejects(v2({ layers: [{ id: 'art', type: 'vector', shapes: [...shapes, { id: 'goal', kind: 'polygon', points: [[0, 0], [9, 9], [0, 9]] }] }], timeline: [{ target: 'art', shapes: '*', at: 0, duration: 400, properties: { morph: { to: 'goal' } } }] }), /figuras con morph/);
});

test('accesibilidad: sin destellos de más de 3 por segundo ni giros o zoom intensos en ambiente', () => {
  rejects(v2({ timeline: [{ target: 'panel', at: 0, duration: 100, phase: 'ambient', alternate: true, properties: { opacity: [0, 1] } }] }), /parpadea/);
  rejects(v2({ speed: 2, timeline: [{ target: 'panel', at: 0, duration: 300, phase: 'ambient', alternate: true, properties: { brightness: [1, 2] } }] }), /parpadea/);
  rejects(v2({ timeline: [{ target: 'panel', at: 0, duration: 1000, phase: 'ambient', properties: { rotate: [0, 360] } }] }), /180°\/s/);
  rejects(v2({ timeline: [{ target: 'panel', at: 0, duration: 2000, phase: 'ambient', properties: { scale: [1, 1.8] } }] }), /escala/);
  assert.deepEqual(errorsOf(v2({ timeline: [{ target: 'panel', at: 0, duration: 2400, phase: 'ambient', properties: { rotate: [0, 360] }, ease: 'linear' }] })), []);
});

test('escalonado determinista: mismo resultado en todas partes y nunca por encima de su cota', () => {
  assert.deepEqual(computeStaggerDelays({ each: 50, from: 'center' }, 5), [100, 50, 0, 50, 100]);
  assert.deepEqual(computeStaggerDelays({ each: 50, from: 'random', seed: 3 }, 6), computeStaggerDelays({ each: 50, from: 'random', seed: 3 }, 6));
  assert.notDeepEqual(computeStaggerDelays({ each: 50, from: 'random', seed: 3 }, 6), computeStaggerDelays({ each: 50, from: 'random', seed: 4 }, 6));
  assert.deepEqual(computeStaggerDelays({ each: 10, pattern: 'alternate' }, 6), [0, 30, 10, 40, 20, 50]);
  for (const stagger of [{ each: 30, from: 'edges' }, { each: 30, grid: 'auto', from: 'center' }, { each: 30, from: 'random', seed: 9, ease: 'inOutQuad' }, { each: 20, pattern: 'wave', wave: { amplitude: 300, frequency: 2 } }]) {
    for (const grid of [undefined, [40, 1], [8, 5], [1, 40]]) {
      const delays = computeStaggerDelays(stagger, 40, grid);
      assert.ok(Math.max(...delays) <= staggerUpperBound(stagger, 40), JSON.stringify({ stagger, grid }));
    }
  }
  assert.equal(resolveSpreadValue({ spread: [-100, 100], from: 'first' }, 0, 5), -100);
  assert.equal(resolveSpreadValue({ spread: [-100, 100], from: 'first' }, 4, 5), 100);
  assert.equal(resolveSpreadValue({ spread: [-100, 100], from: 'random', seed: 7 }, 2, 5), resolveSpreadValue({ spread: [-100, 100], from: 'random', seed: 7 }, 2, 5));
});

test('trazados SVG: gramática fija de comandos y números', () => {
  assert.equal(parseMotionPath('M0 0 L10 10 C1 2 3 4 5 6 Q1 1 2 2 A5 5 0 0 1 10 10 Z').ok, true);
  for (const d of ['L0 0', 'M0 0 L1', 'M0 0 X1 1', 'M0 0 L1 1 url(#x)', '', 'M 1e400 0']) assert.equal(parseMotionPath(d).ok, false, d);
});

test('familias de efectos: solo generan propiedades, curvas y escalonados del contrato', () => {
  for (const [name, spec] of Object.entries(MOTION_EFFECTS)) {
    const phase = spec.phases[0];
    const options = name === 'transformar' ? { to: 'goal' } : {};
    const { tracks, errors } = expandMotionTrack({ target: 'x', at: 0, duration: 2400, phase, effect: name, options });
    assert.deepEqual(errors, [], name);
    for (const track of tracks) for (const key of Object.keys(track.properties)) assert.ok(Object.hasOwn(MOTION_PROPERTIES, key), `${name}: ${key}`);
  }
  rejects(v2({ timeline: [{ target: 'title', segments: 'chars', at: 0, duration: 500, effect: 'reconstruir', options: { scatter: 9999 } }] }), /options\.scatter/);
  rejects(v2({ timeline: [{ target: 'title', segments: 'chars', at: 0, duration: 500, effect: 'reconstruir', options: { onload: 'x' } }] }), /opción desconocida/);
  rejects(v2({ timeline: [{ target: 'panel', at: 0, duration: 500, effect: 'ola' }] }), /funciona en ambient/);
});

test('v2 es estricta con claves desconocidas; v1 las conserva y no recibe significados nuevos', () => {
  rejects(v2({ onload: 'alert(1)' }), /clave desconocida/);
  rejects(v2({ layers: [{ id: 'panel', type: 'panel', onclick: 'x' }], timeline: [] }), /clave desconocida/);
  const legacy = { schemaVersion: 1, name: 'Antigua', compatibleTypes: ['death'], durationMs: 1000, speed: 0.25, layers: [{ id: 'a', type: 'panel', group: 'g' }], timeline: [] };
  const result = validateMotionComposition(legacy);
  assert.deepEqual(result.errors, []);
  assert.equal(result.composition.speed, undefined);
  assert.equal(result.composition.layers[0].group, undefined);
  assert.equal(legacy.speed, 0.25, 'el original no cambia');
});

test('esquema JSON: está generado desde el contrato y al día', () => {
  const onDisk = JSON.parse(readFileSync(new URL('../docs/viper-motion/motion.schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(onDisk, JSON.parse(JSON.stringify(buildMotionSchema())), 'ejecuta: node scripts/generate-motion-schema.mjs');
  assert.deepEqual(Object.keys(onDisk.properties.timeline.items.properties.properties.properties).sort(), Object.keys(MOTION_PROPERTIES).sort());
});
