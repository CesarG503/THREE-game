import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.style = {}; this.dataset = {}; this.children = []; this.parentElement = null; this.isConnected = false; this.width = 0; this.height = 0; this.textContent = ''; }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  appendChild(node) { node.parentElement = this; node.isConnected = this.isConnected; this.children.push(node); return node; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((x) => x !== this); this.parentElement = null; this.isConnected = false; }
  getBoundingClientRect() { return { width: 360, height: 200 }; }
  getContext() { return { drawImage() {} }; }
  querySelector(selector) { const key = selector.includes('play') ? 'play' : 'restart'; return this.children.find((x) => x.dataset.previewControl === key) ?? this.children.map((x) => x.querySelector?.(selector)).find(Boolean) ?? null; }
  addEventListener() {}
}
globalThis.document ??= { ...target(), createElement: (tag) => new Element(tag) };
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('camera preview controls, bounded animation, shared scene and cleanup', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraPreviewStage } = await server.ssrLoadModule('/src/client/camera/CameraPreviewStage.ts');
    const { CAMERA_PRESETS, createProfileFromPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    const renderer = {
      domElement: { height: 600 },
      getSize(v) { return v.set(800, 600); }, getScissorTest() { return false; },
      getScissor(v) { return v.set(0, 0, 800, 600); }, getViewport(v) { return v.set(0, 0, 800, 600); },
      shadowMap: { enabled: false, autoUpdate: false },
      getClearColor() { return new THREE.Color(0); }, getClearAlpha() { return 1; }, getPixelRatio() { return 1; },
      setScissorTest() {}, setScissor() {}, setViewport() {}, setClearColor() {}, clear() {}, render() {},
    };
    const stage = new CameraPreviewStage(renderer);
    const expectedDemos = {
      standard: 'walk',
      'open-world-explore': 'roam', 'open-world-drive': 'drive',
      'classic-third': 'turn', 'over-shoulder': 'strafe', 'first-person': 'first-look', chase: 'drive', 'fixed-chase': 'drive',
      isometric: 'roam', strategy: 'roam', 'side-platformer': 'jump-run', 'fight-side': 'duel', fixed: 'fixed-cross', cinematic: 'cinematic',
    };
    for (const preset of CAMERA_PRESETS) assert.equal(preset.demo, expectedDemos[preset.id], `${preset.id} selects its preview demo`);
    assert.equal(new Set(CAMERA_PRESETS.map((preset) => preset.demo)).size, CAMERA_PRESETS.length - 4, 'only roam (open-world-explore, isometric, strategy) and drive (open-world-drive, chase, fixed-chase) share demos');
    const host = new Element(); host.isConnected = true;
    const profile = createProfileFromPreset('classic-third', [], {}, 'test-camera');
    stage.start(host, profile, 'walk');
    const count = stage.geometryCount;
    stage.setProfile({ ...profile, distance: 7 });
    assert.equal(stage.geometryCount, count, 'profile edits reuse scene geometry');
    stage.render(1 / 60);
    assert.equal(stage.frames, 1);
    stage.pause(); assert.equal(stage.playing, false);
    stage.render(1 / 60); assert.equal(stage.frames, 2);
    const frozen = stage['time'];
    stage.render(0.8); assert.equal(stage['time'], frozen, 'paused preview stays frozen despite tab-sized dt');
    stage.play(); assert.equal(stage.playing, true);
    stage.render(0.8); assert.ok(Math.abs(stage['time'] - frozen - 1 / 60) < 1e-8, 'large dt advances by one 60Hz step');
    assert.equal(stage.stats.samples, 4);
    assert.ok(stage.stats.renderP95Ms >= stage.stats.renderMedianMs);
    for (let i = 0; i < 120; i++) stage.render(1 / 60);
    console.log(`CameraPreviewStage stats: ${JSON.stringify(stage.stats)}`);
    stage.restart(); assert.equal(stage['time'], 0); assert.equal(stage.frames, 0);
    const tracked = stage['disposables'];
    const disposed = new Set();
    tracked.forEach((resource) => resource.addEventListener?.('dispose', () => disposed.add(resource)));
    stage.dispose(); assert.equal(host.children.length, 0, 'dispose removes canvas and controls');
    assert.equal(stage.active, false, 'dispose deactivates the preview');
    assert.equal(stage['scene'].children.length, 0, 'dispose removes scene objects');
    assert.equal(disposed.size, tracked.length, 'dispose releases scene geometries and materials');
  } finally { await server.close(); }
});
