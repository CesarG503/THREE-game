import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { simulator, closeSimulator } from './support/vehicleCraftB1.mjs';
after(closeSimulator);

test('arcade and heavy planes take off with forward alone', async () => {
  for (const profile of ['arcade', 'heavy']) {
    const s = await simulator('plane', { profile });
    try {
      const y = s.object.position.y; s.run(15, () => ({ throttle: 1, lift: s.physics.surfaceSupported(s.object) ? 1 : 0 }));
      assert.ok(s.object.position.y > y + 2 && s.physics.craft(s.object).takeoff, JSON.stringify({ profile, y, position: s.object.position, state: s.physics.craft(s.object) }));
      s.run(0.2); assert.equal(s.physics.craft(s.object).takeoff, false);
      const nose = new (s.object.position.constructor)(0, 0, -1).applyQuaternion(s.object.quaternion).y;
      s.run(0.7, { throttle: 1 });
      assert.ok(new (s.object.position.constructor)(0, 0, -1).applyQuaternion(s.object.quaternion).y < nose, profile);
    } finally { await s.server.close(); }
  }
});

test('the wings stay above the floor in a sideways or inverted fall and recover', async () => {
  for (const bank of [95, 180]) {
    const s = await simulator('plane', { at: [0, 4, 0], rotation: [0, 0, -bank * Math.PI / 180] });
    try {
      let lowest = Infinity;
      s.run(25, { engine: false }, 60, () => {
        for (const box of s.definition.contacts) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
          const p = new (s.object.position.constructor)(box.center[0] + x * box.size[0] / 2, box.center[1] + y * box.size[1] / 2, box.center[2] + z * box.size[2] / 2).applyQuaternion(s.object.quaternion).add(s.object.position);
          lowest = Math.min(lowest, p.y);
        }
      });
      const up = new (s.object.position.constructor)(0, 1, 0).applyQuaternion(s.object.quaternion).y;
      assert.ok(lowest > -0.1 && up > 0.9, JSON.stringify({ bank, lowest, up, position: s.object.position }));
    } finally { await s.server.close(); }
  }
});
