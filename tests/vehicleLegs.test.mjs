import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { simulator, closeSimulator } from './support/vehicleCraftB1.mjs';
after(closeSimulator);

test('a creature turns in place and jumps', async () => {
  const s = await simulator('creature');
  try {
    s.run(3); s.run(1, { steering: 1 });
    assert.ok(Math.abs(s.object.rotation.y) > 0.2);
    const y = s.object.position.y; s.run(0.2, { lift: 1 });
    assert.ok(s.object.position.y > y + 0.1);
  } finally { await s.server.close(); }
});

test('climbs a step at its limit but not one above it', async () => {
  for (const [height, shouldClimb] of [[0.45, true], [0.47, false]]) {
    const s = await simulator('creature', { scene: (world, R) => world.createCollider(R.ColliderDesc.cuboid(5, height / 2, 3).setTranslation(0, height / 2, -7)) });
    try {
      let peak = -Infinity, low = Infinity; const bottom = s.definition.chassis.center[1] - s.definition.chassis.size[1] / 2;
      s.run(1); const start = s.object.position.y; s.run(4, { throttle: 1 }, 60, () => { peak = Math.max(peak, s.object.position.y); if (s.object.position.z < -5.5 && s.object.position.z > -8) low = Math.min(low, s.object.position.y + bottom - height); });
      const detail = JSON.stringify({ height, position: s.object.position, peak: peak - start, low, state: s.physics.craft(s.object) });
      assert.equal(s.object.position.z < -6, shouldClimb, detail);
      if (shouldClimb) { assert.ok(peak - start < height + 0.3, detail); assert.ok(low > -0.1, detail); }
    } finally { await s.server.close(); }
  }
});

test('stands on a ramp without floating or sinking', async () => {
  const angle = 20 * Math.PI / 180, s = await simulator('creature', { scene: (world, R) => {
    const q = { x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
    world.createCollider(R.ColliderDesc.cuboid(5, 0.1, 6).setRotation(q).setTranslation(0, Math.sin(angle) * 6 - Math.cos(angle) * 0.1, -10));
  } });
  try {
    s.object.userData.logicProperties.maxSpeed = 4;
    let seen = 0, worstGap = 0, slope = 0;
    s.run(1); s.run(5, { throttle: 1 }, 60, () => {
      if (s.object.position.z < -7 && s.object.position.z > -10) {
        seen++; worstGap = Math.max(worstGap, s.physics.craft(s.object).height);
        slope = Math.max(slope, Math.acos(Math.max(-1, Math.min(1, new (s.object.position.constructor)(0, 1, 0).applyQuaternion(s.object.quaternion).y))));
      }
    });
    assert.ok(seen && slope > 10 * Math.PI / 180 && worstGap < 0.2, JSON.stringify({ seen, slope, worstGap, position: s.object.position }));
  } finally { await s.server.close(); }
});
