import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('a lift works wherever it is placed: doors close, the cabin travels, and its arrival opens only that floor', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await server.ssrLoadModule('three');
    const { startRelativeSequence, stepRelativeSequence } = await server.ssrLoadModule('/src/client/utils/RelativeMotion.ts');
    const { collectionEntry } = await server.ssrLoadModule('/src/client/procedural/collection/Collection.ts');
    const place = new THREE.Matrix4().compose(new THREE.Vector3(50, 3, -20), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7), new THREE.Vector3(1, 1, 1));
    const body = { setNextKinematicTranslation() {}, setNextKinematicRotation() {} };
    const parts = collectionEntry('lift_4').data.objects.map((o) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(o.pos.x, o.pos.y, o.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rot.x, o.rot.y, o.rot.z)), new THREE.Vector3(1, 1, 1)).premultiply(place);
      const obj = { name: o.customName, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), userData: { uuid: o.uuid, rigidBody: body, logicProperties: structuredClone(o.logicProperties ?? {}) } };
      m.decompose(obj.position, obj.quaternion, new THREE.Vector3()); obj.home = obj.position.clone(); return obj;
    });
    const movers = parts.filter((p) => p.userData.logicProperties.sequences);
    const emit = (id) => { for (const p of movers) for (const s of p.userData.logicProperties.sequences) if (s.triggerSignals.includes(id)) startRelativeSequence(p, s); };
    const run = (seconds) => { for (let t = 0; t < seconds; t += 1 / 60) for (const p of movers) for (const s of p.userData.logicProperties.sequences) if (s.active) stepRelativeSequence(p, s, 1 / 60, emit); };
    const press = (name) => emit(parts.find((p) => p.name === name).userData.uuid);
    const cabin = movers.filter((p) => p.name !== 'Hoja del ascensor'), doors = movers.filter((p) => p.name === 'Hoja del ascensor');
    const at = (y) => cabin.every((p) => p.position.distanceTo(p.home.clone().add(new THREE.Vector3(0, y, 0))) < 0.01);
    const open = () => [0, 1, 2, 3].filter((f) => doors.slice(f * 2, f * 2 + 2).every((d) => d.position.distanceTo(d.home) > 0.7));
    const shut = () => doors.every((d) => d.position.distanceTo(d.home) < 0.001);
    press('Llamar · piso 0'); run(3); assert.ok(at(0)); assert.deepEqual(open(), [0]);
    press('Ir al piso 3'); run(1.05); assert.ok(shut() && at(0)); run(8); assert.ok(at(9.6)); assert.deepEqual(open(), [3]);
    run(8); assert.ok(shut());
    // A call while travelling turns the cabin round, in one piece.
    press('Llamar · piso 0'); run(3); assert.ok(!at(9.6) && !at(0)); press('Llamar · piso 2'); run(8); assert.ok(at(6.4)); assert.deepEqual(open(), [2]);
  } finally { await server.close(); }
});
