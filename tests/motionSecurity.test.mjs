// Adversarial checks of the Viper Motion trust boundary: what a request made straight to the API can carry.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
after(() => vite.close());
const contract = await vite.ssrLoadModule('/server/shared/viperMotionContract.ts');
const { validateMapMotion } = await vite.ssrLoadModule('/server/services/ViperMotionValidation.ts');
const { createDefaultDeathScreenElements, sanitizeImageUrl } = await vite.ssrLoadModule('/src/client/types/experienceMode.types.ts');

const base = () => ({ schemaVersion: 2, name: 't', compatibleTypes: ['death'], durationMs: 2000, layers: [{ id: 'a', type: 'title', content: 'hola' }], timeline: [] });
const rejects = (mutate) => { const c = base(); mutate(c); return contract.validateMotionComposition(c, { context: 'death' }).errors.length > 0; };

test('el contrato rechaza CSS que sale de su capa, carga recursos externos o tapa la interfaz', () => {
  for (const css of [
    '@import url("https://evil.test/x.css");',
    '[data-element-id="a"]{background:url(https://evil.test/p.png)}',
    'body{display:none}', ':root{--x:1}', '#viper-death-screen ~ *{display:none}',
    '[data-element-id="a"]{position:fixed;inset:0;z-index:2147483647}',
    '[data-element-id="a"]{width:expression(alert(1))}', '[data-element-id="a"]{-moz-binding:url(x)}',
    '@font-face{font-family:x;src:url(https://evil.test/f.woff)}',
  ]) assert.ok(rejects((c) => { c.css = css; }), css);
});

test('el contrato rechaza estructuras que agotan recursos: profundidad, tamaño, no finitos y expansión de precomposiciones', () => {
  assert.ok(rejects((c) => { c.durationMs = NaN; }));
  assert.ok(rejects((c) => { c.layers[0].x = Infinity; }));
  assert.ok(rejects((c) => { c.layers = Array.from({ length: 5000 }, (_, i) => ({ id: 'l' + i, type: 'panel' })); }));
  assert.ok(rejects((c) => { let o = {}; c.params = o; for (let i = 0; i < 5000; i++) { o.x = {}; o = o.x; } }));
  assert.ok(rejects((c) => { c.timeline = [{ target: 'a', phase: 'enter', duration: 1000, properties: { opacity: Array.from({ length: 100000 }, (_, i) => i % 2) } }]; }));
  assert.ok(rejects((c) => { c.layers[0] = JSON.parse('{"id":"a","type":"title","__proto__":{"polluted":1}}'); }));
  assert.ok(rejects((c) => { c.layers.push({ id: 'i', type: 'image', assetId: 'javascript:alert(1)' }); }));
  const L = contract.MOTION_LIMITS;
  assert.ok(rejects((c) => {
    c.precomps = { leaf: { name: 'leaf', layers: Array.from({ length: L.precompLayers }, (_, i) => ({ id: 'c' + i, type: 'panel' })) },
      mid: { name: 'mid', layers: Array.from({ length: L.precompLayers }, (_, i) => ({ id: 'm' + i, type: 'precomp', precompId: 'leaf' })) } };
    c.layers = Array.from({ length: L.layers }, (_, i) => ({ id: 'top' + i, type: 'precomp', precompId: 'mid' }));
  }), 'nesting precomps cannot multiply past the expanded budget');
  assert.ok(rejects((c) => { c.precomps = { a: { name: 'a', layers: [{ id: 'x', type: 'precomp', precompId: 'b' }] }, b: { name: 'b', layers: [{ id: 'y', type: 'precomp', precompId: 'a' }] } }; c.layers.push({ id: 'p', type: 'precomp', precompId: 'a' }); }), 'cycles');
});

test('el servidor rechaza estilos inseguros en los elementos de la pantalla de muerte y acepta los de las plantillas', () => {
  const save = (elements) => validateMapMotion({ gameConfig: { experienceModes: [{ deathScreen: { elements } }] } });
  for (const style of [{ gradient: 'url(https://evil.test/track.png)' }, { filter: 'url(#x)' }, { clipPath: 'url(https://evil.test/m.svg)' }, { boxShadow: '0 0 1px red</style><script>' }, { fontFamily: 'a\\62 ody' }]) {
    assert.throws(() => save([{ id: 'e', type: 'title', style }]), /valor no permitido/, JSON.stringify(style));
  }
  assert.throws(() => save(Array.from({ length: 500 }, (_, i) => ({ id: 'e' + i, type: 'title' }))), /hasta 128/);
  for (const template of ['classic', 'tactical', 'racing', 'minimal', 'arcade', 'cinematic', 'speed']) {
    assert.doesNotThrow(() => save(createDefaultDeathScreenElements(template)), template);
  }
  assert.doesNotThrow(() => save([{ id: 'e', type: 'title', style: { gradient: 'linear-gradient(90deg, #f00, #00f)', fontSize: 48, fontFamily: 'var(--viper-font-display)' } }]), 'engine font tokens stay valid');
  assert.throws(() => save([{ id: 'e', type: 'title', style: { color: 'var(--secret-ui)' } }]), /valor no permitido/);
});

test('el HUD recibe eventos repetidos como mucho unas pocas veces por segundo, sin perder los datos', async () => {
  const { MotionGameFeed, MOTION_EVENT_MIN_INTERVAL_MS } = await vite.ssrLoadModule('/src/client/managers/screens/MotionGameFeed.ts');
  let t = 0; const events = []; let lastData = null;
  const feed = new MotionGameFeed({ setVariables() {}, setAuthorizedData: (d) => { lastData = d; }, dispatchEvent: (e) => events.push(e.signalName ? `${e.type}:${e.signalName}` : e.type) }, () => t);
  feed.onHealthChanged(100, 100);
  for (let i = 0; i < 600; i++) { t += 1000 / 60; feed.onHealthChanged(99 - i * 0.1, 100); feed.onLogicSignal('tick'); }
  const seconds = t / 1000;
  const damage = events.filter((e) => e === 'damage_taken').length;
  assert.ok(damage <= Math.ceil(seconds * 1000 / MOTION_EVENT_MIN_INTERVAL_MS) + 1 && damage >= 10, `damage events ${damage}`);
  assert.ok(events.filter((e) => e === 'logic_signal:tick').length <= damage + 1);
  assert.ok(events.includes('health_critical') === false && Math.abs(lastData.health - 39.1) < 0.01, 'data still follows every change');
  feed.onLogicSignal('abrir'); assert.equal(events.at(-1), 'logic_signal:abrir', 'a different signal is never held back by another');
});

test('pantallas de muerte solo aceptan imágenes de la plataforma y bloquean URLs externas o SVG', () => {
  const save = (deathScreen) => validateMapMotion({ gameConfig: { experienceModes: [{ deathScreen }] } });
  const rejected = ['https://evil.test/track.png', 'http://evil.test/track.png', '//evil.test/track.png', 'data:image/svg+xml;base64,PHN2Zz4='];
  const accepted = ['/api/assets/abc/file', 'data:image/png;base64,AAAA', '/assets/x.png'];
  for (const url of rejected) {
    assert.equal(contract.isPlatformImageUrl(url), false, url);
    assert.equal(sanitizeImageUrl(url), undefined, url);
    assert.throws(() => save({ elements: [{ id: 'img', type: 'image', imageUrl: url }] }), /solo imágenes de la biblioteca de VIPER/, url);
    assert.throws(() => save({ background: { type: 'image', imageUrl: url } }), /solo imágenes de la biblioteca de VIPER/, url);
    assert.throws(() => save({ backgroundImage: url }), /solo imágenes de la biblioteca de VIPER/, url);
    assert.throws(() => save({ layers: [{ id: 'l', imageUrl: url }] }), /solo imágenes de la biblioteca de VIPER/, url);
    assert.throws(() => save({ background: { cubeEnvironment: { layers: [{ id: 'c', layout: 'image', imageUrl: url }] } } }), /solo imágenes de la biblioteca de VIPER/, url);
  }
  for (const url of accepted) {
    assert.equal(contract.isPlatformImageUrl(url), true, url);
    assert.equal(sanitizeImageUrl(url), url, url);
    assert.doesNotThrow(() => save({
      backgroundImage: url,
      background: { type: 'image', imageUrl: url, cubeEnvironment: { layers: [{ id: 'c', layout: 'image', imageUrl: url }] } },
      elements: [{ id: 'img', type: 'image', imageUrl: url }],
      layers: [{ id: 'l', imageUrl: url }],
    }), url);
  }
});
