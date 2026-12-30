import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server, g, driving, templates, TestDrive, THREE;
before(async () => {
	server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
	g = await server.ssrLoadModule('/server/shared/vehicleGearbox.ts');
	driving = await server.ssrLoadModule('/server/shared/vehicleDriving.ts');
	templates = await server.ssrLoadModule('/src/client/vehicles/vehicleTemplates.ts');
});
after(() => server.close());

const run = (box, { top = 30, power = 12, seconds = 8, throttle = 1, from = 0, state = g.newGearState(), shift, dt = 1 / 60 } = {}) => {
	let v = from; const seen = [];
	for (let t = 0; t < seconds; t += dt) {
		const d = g.stepGearbox(box, state, dt, { speed: v, maxSpeed: top, reverseSpeed: 6, throttle, grounded: true, shift: shift?.(t, state, v) ?? 0 });
		v = throttle ? Math.max(v, Math.min(top, d.limit, v + power * d.pull * throttle * dt)) : Math.max(0, v - 5 * dt);
		seen.push({ t, v, gear: state.gear, revs: state.revs, cut: state.cut });
	}
	return seen;
};

test('nothing without asking, and hostile values stay inside their limits', () => {
	for (const raw of [undefined, null, 4, 'x', []]) assert.equal(g.normalizeGearbox(raw), null);
	const box = g.normalizeGearbox({ mode: '<b>', gears: 1e9, shift: -4, punch: NaN, redline: '9000', extra: 1 });
	assert.deepEqual(box, { mode: 'auto', engine: 'street', brake: 0.5, pops: true, perfect: true, gears: 8, shift: 0.05, punch: 0.6, redline: 6800 });
});
test('floored, it goes through every gear once, revs fall at each change and it still reaches its top speed', () => {
	for (const gears of [2, 3, 5, 8]) {
		const seen = run(g.normalizeGearbox({ gears }), { seconds: 12 }), order = seen.map((s) => s.gear).filter((x, i, all) => x !== all[i - 1]);
		assert.deepEqual(order, Array.from({ length: gears }, (_, i) => i + 1));
		assert.ok(seen.at(-1).v > 29.9, `${gears}: ${seen.at(-1).v}`);
		for (let i = 1; i < seen.length; i++) if (seen[i].gear > seen[i - 1].gear) { const lowest = Math.min(...seen.slice(i, i + 20).map((s) => s.revs)); assert.ok(lowest < seen[i - 1].revs - 0.03, `${gears} g${seen[i].gear}: ${seen[i - 1].revs} → ${lowest}`); }
		assert.ok(seen.every((s) => s.revs >= 0 && s.revs <= 1));
	}
});
test('the first gears push harder than the long ones, and with nothing between them it pushes as set', () => {
	const box = g.normalizeGearbox({}), pull = [1, 2, 3, 4, 5].map((n) => g.gearPull(box, n, 0.7));
	for (let i = 1; i < 5; i++) assert.ok(pull[i] < pull[i - 1]);
	assert.ok(pull[0] > 1.2 && pull[4] > 0.25);
	for (const n of [1, 3, 5]) assert.equal(g.gearPull(g.normalizeGearbox({ punch: 0 }), n, 0.4), 1);
});
test('the time to half speed stays close to what it was without gears', () => {
	const seen = run(g.normalizeGearbox({}), { top: 22, power: 9 }), half = seen.find((s) => s.v >= 11).t;
	assert.ok(half < 1.35 * (11 / 9), `${half}`);
});
test('it does not hunt between two gears at any steady gas', () => {
	for (const throttle of [0.2, 0.4, 0.6, 0.8, 1]) for (let v = 2; v < 30; v += 0.7) {
		const state = { ...g.newGearState(), gear: 3 }; let changes = 0, last = 0;
		for (let i = 0; i < 600; i++) { g.stepGearbox(g.normalizeGearbox({}), state, 1 / 60, { speed: v, maxSpeed: 30, reverseSpeed: 6, throttle, grounded: true }); if (i > 120 && state.gear !== last) changes++; last = state.gear; }
		assert.ok(changes <= 1, `${throttle} ${v}: ${changes}`);
	}
});
test('by hand it waits, holds at the red line and refuses the gear that would break it', () => {
	const box = g.normalizeGearbox({ mode: 'manual' }), alone = run(box);
	assert.ok(alone.every((s) => s.gear === 1) && alone.at(-1).v < 30 * g.gearReach(box, 1) + 0.1 && Math.max(...alone.slice(-30).map((s) => s.revs)) > 0.97);
	const state = { ...g.newGearState(), gear: 5 }, input = { speed: 29, maxSpeed: 30, reverseSpeed: 6, throttle: 0, grounded: true, shift: -1 };
	g.stepGearbox(box, state, 1 / 60, input); assert.equal(state.gear, 5);
	g.stepGearbox(box, state, 1 / 60, { ...input, speed: 15 }); assert.equal(state.gear, 4);
	const all = run(box, { seconds: 12, shift: (_, s) => (s.revs > 0.95 ? 1 : 0) }); assert.ok(all.at(-1).v > 29.9);
});
test('backwards, at rest, in the air and with the engine off', () => {
	const box = g.normalizeGearbox({}), state = g.newGearState(), step = (input, n = 90) => { for (let i = 0; i < n; i++) g.stepGearbox(box, state, 1 / 60, { speed: 0, maxSpeed: 30, reverseSpeed: 6, throttle: 0, grounded: true, ...input }); return state; };
	assert.equal(g.gearName(step({}).gear), 'N'); assert.equal(g.gearName(step({ speed: -3, throttle: -1 }).gear), 'R');
	assert.equal(step({ speed: 10, throttle: 0.5 }).gear > 1, true); const gear = state.gear;
	assert.ok(step({ speed: 10, throttle: 1, grounded: false }).revs > 0.95); assert.equal(state.gear, gear);
	assert.ok(step({ on: false }).revs < 0.02);
});
test('the same drive at 30 and at 144 frames a second', () => {
	const box = g.normalizeGearbox({}), a = run(box, { dt: 1 / 30, seconds: 3 }).at(-1).v, b = run(box, { dt: 1 / 144, seconds: 3 }).at(-1).v;
	assert.ok(Math.abs(a - b) < 1.2, `${a} ${b}`);
});
test('it comes with new vehicles that have an engine and travels in a driving profile', () => {
	for (const t of templates.VEHICLE_TEMPLATES) assert.equal(!!t.logic.gearbox, g.GEARED.includes(t.definition.controller), t.id);
	const a = templates.freshVehicle('buggy'), b = templates.freshVehicle('buggy'); a.logic.gearbox = g.normalizeGearbox({ gears: 7, mode: 'manual' });
	const kept = driving.readDriving(JSON.parse(JSON.stringify(driving.takeDriving(a.definition, a.logic))));
	driving.applyDriving(b.definition, b.logic, kept); assert.deepEqual(b.logic.gearbox, a.logic.gearbox); assert.ok(driving.sameDriving(driving.takeDriving(b.definition, b.logic), kept));
	delete a.logic.gearbox; driving.applyDriving(b.definition, b.logic, driving.takeDriving(a.definition, a.logic)); assert.equal(b.logic.gearbox, undefined);
	// Kept before there were gears: it says nothing about them, so nothing changes.
	const { gearbox, ...old } = kept; void gearbox; b.logic.gearbox = g.normalizeGearbox({ gears: 3 }); driving.applyDriving(b.definition, b.logic, driving.readDriving(old)); assert.equal(b.logic.gearbox.gears, 3);
});

test('every engine has its own character and none makes the vehicle much faster or slower', () => {
	const half = {}, best = {};
	for (const engine of Object.keys(g.ENGINES)) {
		const seen = run(g.normalizeGearbox({ engine }), { top: 40, power: 12, seconds: 16 }); assert.ok(seen.at(-1).v > 39.8, `${engine} ${seen.at(-1).v}`);
		half[engine] = seen.find((s) => s.v >= 20).t; best[engine] = Array.from({ length: 81 }, (_, i) => 0.2 + i / 100).reduce((a, b) => (g.torque(engine, b) > g.torque(engine, a) ? b : a));
	}
	const times = Object.values(half); assert.ok(Math.max(...times) / Math.min(...times) < 1.25, JSON.stringify(half));
	assert.ok(best.sport > 0.8 && best.diesel < 0.5 && best.v8 < best.race);
	assert.equal(g.normalizeGearbox({ engine: 'constructor' }).engine, 'street');
});
test('letting go holds it back, more in the low gears, and not at all when it is set to roll free', () => {
	const hold = (gear, brake) => { const box = g.normalizeGearbox({ mode: 'manual', brake }), state = { ...g.newGearState(), gear }; let d; for (let i = 0; i < 30; i++) d = g.stepGearbox(box, state, 1 / 60, { speed: 7, maxSpeed: 30, reverseSpeed: 6, throttle: 0, grounded: true }); return d.hold; };
	assert.ok(hold(1, 0.5) > hold(3, 0.5) && hold(3, 0.5) > hold(5, 0.5)); assert.equal(hold(1, 0), 0);
});
test('by hand, a change in its moment shoves, an early or late one does not, and it can be taken out', () => {
	const at = (revs, more) => { const box = g.normalizeGearbox({ mode: 'manual', ...more }); let good = false; run(box, { seconds: 4, shift: (_, s) => { if (s.shove > 0) good = true; return s.gear === 1 && s.revs >= revs ? 1 : 0; } }); return good; };
	const [from, to] = g.perfectRevs('street'); assert.ok(at(from + 0.02)); assert.ok(!at(from - 0.15)); assert.ok(!at(from + 0.02, { perfect: false })); assert.ok(to < 0.99);
});
test('left on the limiter it says it is late, and a change from there is an ordinary one', () => {
	const box = g.normalizeGearbox({ mode: 'manual' }), state = g.newGearState(); run(box, { seconds: 4, state }); assert.equal(g.gearMoment(box, state), 'late');
	run(box, { seconds: 0.1, from: 30 * g.gearReach(box, 1), state, shift: (t) => (t === 0 ? 1 : 0) }); assert.equal(state.gear, 2); assert.equal(state.shove, 0);
});
