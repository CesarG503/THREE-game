import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { simulator, closeSimulator } from './support/vehicleCraftB1.mjs';
after(closeSimulator);

test('hover and creature travel consistently at 15, 30, 60 and 144 FPS', async () => {
  for (const kind of ['hover', 'creature']) {
    const rows = [];
    for (const fps of [15, 30, 60, 144]) {
      const s = await simulator(kind);
      try { s.run(2, {}, fps); s.run(4, { throttle: 1 }, fps); rows.push({ fps, z: s.object.position.z, y: s.object.position.y }); }
      finally { await s.server.close(); }
    }
    const reference = rows.find(row => row.fps === 60);
    for (const row of rows) assert.ok(Math.abs(row.z - reference.z) / Math.max(1, Math.abs(reference.z)) < 0.05 && Math.abs(row.y - reference.y) < 0.1, JSON.stringify({ kind, rows }));
  }
});

test('all profiles remain finite over a minute', async () => {
  for (const kind of ['hover', 'creature']) for (const profile of ['arcade', 'race', 'heavy']) {
    const s = await simulator(kind, { profile });
    try {
      let finite = true;
      s.run(60, t => ({ throttle: t % 8 < 2 ? 1 : t % 8 < 4 ? 0 : -1, steering: t % 12 < 3 ? 0.3 : 0 }), 60, () => {
        finite &&= [...s.object.position.toArray(), ...s.object.quaternion.toArray(), ...s.physics.velocity(s.object).toArray(), s.physics.craft(s.object).power].every(Number.isFinite);
      });
      assert.ok(finite && s.physics.craft(s.object).power >= 0 && s.physics.craft(s.object).power <= 1, `${kind} ${profile}`);
    } finally { await s.server.close(); }
  }
});

test('an unpowered hover descends and rests', async () => {
  const s = await simulator('hover', { at: [0, 8, 0] });
  try {
    let fastest = 0; s.run(12, { engine: false }, 60, result => { fastest = Math.min(fastest, result.verticalSpeed); });
    assert.ok(fastest > -5 && s.object.position.y < 1 && s.physics.resting(s.object), JSON.stringify({ fastest, position: s.object.position }));
  } finally { await s.server.close(); }
});
