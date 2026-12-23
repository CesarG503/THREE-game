import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const target = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, requestPointerLock() {}, getElementById() { return null; }, exitPointerLock() {}, pointerLockElement: null });
globalThis.document ??= target();
globalThis.window ??= target();
globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

test('camera feel: smoothing is a real, bounded, fps-independent follow lag; smooth transitions ease pitch', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { CameraController } = await server.ssrLoadModule('/src/client/camera/CameraController.ts');
    const { createProfileFromPreset } = await server.ssrLoadModule('/src/client/camera/cameraPresets.ts');
    // Keep framing and orientation fixed so this test measures smoothing alone, apart from updated preset tuning.
    const make = (over = {}, id = 'classic-third') => { const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500); const c = new CameraController(cam, target()); c.applyProfile({ ...createProfileFromPreset(id, [], {}, 't'), distance: 5, height: 2, orientationMode: 'free', ...over }, { immediate: true }); return { c, cam }; };
    const moved = (smoothing) => { const { c, cam } = make({ smoothing }); const p = new THREE.Vector3(); for (let i = 0; i < 60; i++) c.update(p, 0, 1 / 60, null, null); const a = cam.position.clone(); for (let i = 0; i < 15; i++) { p.z += 8 / 60; c.update(p, 0, 1 / 60, null, null); } return cam.position.distanceTo(a); };
    const rigid = moved(0), soft = moved(0.5), softer = moved(1);
    assert.ok(rigid > 1.9 && soft < rigid - 0.5 && softer < soft - 0.1, `smoothing changes the response ${rigid} ${soft} ${softer}`);

    // Same motion at 30 and 144 fps ends in (almost) the same place.
    const at = (fps) => { const { c, cam } = make({ smoothing: 0.5 }); const p = new THREE.Vector3(); for (let t = 0; t < 2; t += 1 / fps) { p.z = 4 * Math.min(t, 1); c.update(p, 0, 1 / fps, null, null); } return cam.position.clone(); };
    const frameRateGap = at(30).distanceTo(at(144));
    assert.ok(frameRateGap < 0.05, `frame-rate independent once settled (gap ${frameRateGap})`);

    // A fast vehicle is never left behind: lag stays bounded at 30 m/s.
    { const { c, cam } = make({ smoothing: 1 }); const p = new THREE.Vector3(); let worst = 0; for (let i = 0; i < 240; i++) { p.z += 0.5; c.update(p, 0, 1 / 60, null, null); worst = Math.max(worst, cam.position.distanceTo(p)); }
      const { c: r, cam: rc } = make({ smoothing: 0 }); const q = new THREE.Vector3(); let base = 0; for (let i = 0; i < 240; i++) { q.z += 0.5; r.update(q, 0, 1 / 60, null, null); base = Math.max(base, rc.position.distanceTo(q)); }
      assert.ok(worst - base < 2.0, `bounded lag ${worst} vs ${base}`); }

    // A teleport is a cut, not a slow glide.
    { const { c, cam } = make({ smoothing: 1 }); const p = new THREE.Vector3(); for (let i = 0; i < 30; i++) c.update(p, 0, 1 / 60, null, null); p.set(50, 0, 0); c.update(p, 0, 1 / 60, null, null); assert.ok(cam.position.distanceTo(p) < 8, 'snaps on teleport'); }

    // A long frame does not overshoot or explode.
    { const { c, cam } = make({ smoothing: 0.5 }); const p = new THREE.Vector3(); for (let i = 0; i < 30; i++) c.update(p, 0, 1 / 60, null, null); p.z = 3; c.update(p, 0, 0.5, null, null); assert.ok(Number.isFinite(cam.position.z) && cam.position.z < p.z, 'no overshoot on slow frames'); }

    // Smooth transition third person -> strategy eases the pitch instead of jumping.
    { const { c } = make({}); for (let i = 0; i < 30; i++) c.update(new THREE.Vector3(), 0, 1 / 60, null, null); let prev = c.phi, jump = 0;
      c.applyProfile({ ...createProfileFromPreset('strategy', [], {}, 's'), transition: 'smooth', transitionSeconds: 0.6 });
      for (let i = 0; i < 60; i++) { c.update(new THREE.Vector3(), 0, 1 / 60, null, null); jump = Math.max(jump, Math.abs(c.phi - prev)); prev = c.phi; }
      assert.ok(jump < 0.05, `max pitch step ${jump}`); assert.ok(Math.abs(c.phi - createProfileFromPreset('strategy', [], {}, 's').pitchMin) < 1e-6, 'arrives at the updated strategy preset pitch');
      c.applyProfile({ ...createProfileFromPreset('classic-third', [], {}, 'c'), transition: 'cut' }); assert.equal(c.activeProfileId, 'c', 'controller reports the profile in control');
      assert.ok(Math.abs(c.phi - 0) < 1e-6, `leaving a locked view gives back the previous pitch (${c.phi})`); }
  } finally { await server.close(); }
});
