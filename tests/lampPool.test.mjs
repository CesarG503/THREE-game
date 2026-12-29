import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('map lamps: only what is in reach, in steps, and new shaders are ready before they are used', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { LampPool } = await server.ssrLoadModule('/src/client/map/LampPool.ts');
    const { releaseGeometry } = await server.ssrLoadModule('/src/client/map/releaseGeometry.ts');
    const scene = new THREE.Scene(), pool = new LampPool(scene), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500), objects = [];
    camera.updateMatrixWorld(); const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lamp = (x, z, extra = {}) => { const o = new THREE.Group(), l = Object.assign(new THREE.PointLight(0xffaa00, 2, 5, 1), extra); o.position.set(x, 0, z); o.add(l); o.userData = { mapObjectType: 'logic_light', physicalLight: l }; scene.add(o); objects.push(o); return l; };
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); scene.add(wall);
    const program = { ok: true, isReady() { return this.ok; } }; let compiled = [];
    const renderer = { properties: { get: () => ({ currentProgram: program }) }, compile(meshes, _c, stage) { const found = new Set(); let lights = 0; meshes.traverse((m) => found.add(m.material)); stage.traverseVisible(() => lights++); compiled.push(lights); program.ok = false; return found; } };
    // What three would light the map with: visible lights of the scene.
    const frame = (now) => { pool.prepare(objects, frustum, camera.position, now); const lit = []; scene.traverseVisible((o) => { if (o.isLight) lit.push(o); }); pool.drew(renderer, camera, now); pool.finish(); return lit; };

    const first = lamp(0, -10); lamp(0, 40); // The second is behind the camera.
    const shadowed = lamp(1, -8, { castShadow: true });
    let lit = frame(0);
    assert.equal(lit.length, 5); assert.ok(lit.includes(shadowed)); assert.ok(!lit.includes(first));
    const on = lit.filter((l) => l !== shadowed && l.intensity > 0); assert.equal(on.length, 1);
    assert.deepEqual([on[0].distance, on[0].decay, on[0].color.getHex(), ...on[0].position.toArray()], [5, 1, 0xffaa00, 0, 0, -10]);
    assert.ok(first.visible, 'the map keeps its own lamps'); assert.equal(first.intensity, 2);

    for (let i = 0; i < 5; i++) lamp(i - 2, -20); // Six in view: a second step.
    assert.equal(frame(10).length, 5, 'no new shaders in the middle of a frame'); assert.deepEqual(compiled, [9], 'eight and the one with shadow');
    assert.equal(frame(20).length, 5); assert.equal(compiled.length, 1); program.ok = true;
    assert.equal(frame(30).filter((l) => l.intensity > 0).length, 7, 'all of them, once ready');

    for (const gone of objects.splice(3)) scene.remove(gone); assert.equal(frame(40).length, 9); assert.equal(frame(5000).length, 5, 'and fewer again after a while');
    first.intensity = 0; frame(5010); assert.equal(frame(9000).length, 5, 'no pause just to save lights'); assert.equal(compiled.length, 1);
    for (let i = 0; i < 9; i++) lamp(0, 60 + i); // Behind: a map that loads with them has room from the start.
    const seen = scene.children.length; pool.mapLoaded(); assert.ok(frame(9010).length >= 12); assert.equal(compiled.length, 1); assert.equal(scene.children.length, seen);

    let freed = 0; const actor = new THREE.Mesh(new THREE.BoxGeometry()); actor.userData.mapObjectType = 'viper_actor';
    for (const mesh of [wall, actor]) { mesh.geometry.addEventListener('dispose', () => freed++); releaseGeometry(mesh); }
    assert.equal(freed, 1, 'models shared by copies stay');
    pool.dispose(); assert.ok(!scene.getObjectByName('map-lamps'));
  } finally { await server.close(); }
});
