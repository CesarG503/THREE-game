import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { simulator, closeSimulator } from './support/vehicleCraftB1.mjs';
after(closeSimulator);

test('hover settles at its configured height', async () => {
  const s = await simulator('hover');
  try { s.run(8); assert.ok(Math.abs(s.physics.craft(s.object).height - s.definition.craft.height) < 0.03, JSON.stringify({ state: s.physics.craft(s.object), craft: s.definition.craft, position: s.object.position, velocity: s.physics.velocity(s.object) })); }
  finally { await s.server.close(); }
});

test('floats over water and holds altitude after climbing', async () => {
  const s = await simulator('hover', { floor: false, water: (_x, y) => y >= -0.2 && y <= 3 ? 0 : null });
  try {
    s.run(6); assert.ok(Math.abs(s.physics.craft(s.object).height - 0.6) < 0.03, JSON.stringify(s.physics.craft(s.object)));
    s.run(2, { lift: 1 }); const y = s.object.position.y;
    s.run(4); assert.ok(Math.abs(s.object.position.y - y) < 0.3, `${y} ${s.object.position.y}`);
  } finally { await s.server.close(); }
});

test('terrain follower falls over an edge and settles on lower ground', async () => {
  const s = await simulator('hover', { profile: 'heavy', floor: false, scene: (world, R) => {
    world.createCollider(R.ColliderDesc.cuboid(50, 0.5, 10).setTranslation(0, -0.5, 5));
    world.createCollider(R.ColliderDesc.cuboid(50, 0.5, 100).setTranslation(0, -6.5, -105));
  } });
  try {
    s.run(3); const start = s.object.position.y; let lowest = start;
    s.run(5, { throttle: 1 }, 60, () => { lowest = Math.min(lowest, s.object.position.y); });
    assert.ok(s.object.position.z < -8 && lowest < start - 4, JSON.stringify({ start, lowest, position: s.object.position }));
  } finally { await s.server.close(); }
});

test('the chassis cannot pass through a wall', async () => {
  const s = await simulator('hover', { scene: (world, R) => world.createCollider(R.ColliderDesc.cuboid(8, 4, 0.2).setTranslation(0, 4, -8)) });
  try { s.run(7, { throttle: 1 }); assert.ok(s.object.position.z > -8, JSON.stringify(s.object.position)); }
  finally { await s.server.close(); }
});

test('anticipates a ramp and clears it without a crash', async () => {
  const angle = 15 * Math.PI / 180, s = await simulator('hover', { profile: 'heavy', scene: (world, R) => {
    const q = { x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
    world.createCollider(R.ColliderDesc.cuboid(5, 0.1, 6).setRotation(q).setTranslation(0, Math.sin(angle) * 6 - Math.cos(angle) * 0.1, -10));
  } });
  try {
    s.object.userData.logicProperties.maxSpeed = 5; let crash = false, peak = -Infinity;
    s.run(2); const initial = s.object.position.y;
    s.run(4, { throttle: 1 }, 60, result => { crash ||= result.crashed; peak = Math.max(peak, s.object.position.y); });
    assert.ok(s.object.position.z < -8 && peak > initial + 1 && !crash, JSON.stringify({ initial, peak, crash, position: s.object.position }));
  } finally { await s.server.close(); }
});
