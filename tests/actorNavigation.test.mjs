import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, R, THREE, nav, ActorBody, ActorRunner, createActor;
before(async () => {
	server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
	R = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default;
	await R.init();
	THREE = await server.ssrLoadModule('three');
	nav = await server.ssrLoadModule('/src/client/actors/actorNavigation.ts');
	({ ActorBody } = await server.ssrLoadModule('/src/client/actors/ActorBody.ts'));
});
after(() => server.close());

const V = (x, y, z) => ({ x, y, z });
/** Boxes given by centre and full size. */
function map(...boxes) {
	const world = new R.World(V(0, -9.81, 0));
	for (const [x, y, z, w, h, d] of [[0, -0.1, 0, 40, 0.2, 40], ...boxes]) world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z));
	world.step();
	return world;
}
/** Walks the plan the way the game does and fails if the body gets stuck. */
function follow(world, from, plan, to, speed) {
	const body = new ActorBody(null, world), dt = 1 / 30;
	body.placeAt(new THREE.Vector3(from.x, from.y, from.z), 0); body.settle();
	let highest = -Infinity, blocked = 0;
	const stops = [...plan.via, new THREE.Vector3(to.x, to.y, to.z)];
	for (const [i, stop] of stops.entries()) {
		for (let n = 0; ; n++) {
			assert.ok(n < 3000, `no llega al punto ${i + 1}`);
			const result = body.moveTowards(stop, speed, dt);
			body.update(dt); world.step();
			highest = Math.max(highest, body.position.y);
			blocked = result.blocked && !result.arrived ? blocked + 1 : 0;
			assert.ok(blocked * dt < 0.25, `se traba yendo al punto ${i + 1} en ${body.position.toArray().map((v) => v.toFixed(2))}`);
			if (result.arrived || (i < stops.length - 1 && Math.hypot(body.position.x - stop.x, body.position.z - stop.z) <= 0.2)) break;
		}
	}
	const end = body.position.clone(); body.dispose();
	return { end, highest };
}
function arrives(world, from, to) {
	const plan = nav.planWalk(world, from, to, 1);
	assert.ok(plan.ok, plan.reason);
	let highest = 0;
	for (const speed of [1.6, 5]) { const walk = follow(world, from, plan, to, speed); highest = Math.max(highest, walk.highest); assert.ok(Math.hypot(walk.end.x - to.x, walk.end.z - to.z) < 0.1 && Math.abs(walk.end.y - to.y) < 0.3, `termina en ${walk.end.toArray()}`); }
	return { plan, highest };
}

test('a free way has no corners', () => {
	const plan = nav.planWalk(map(), V(-3, 0, 0), V(4, 0, 2), 1);
	assert.ok(plan.ok); assert.equal(plan.via.length, 0); assert.ok(Math.abs(plan.length - Math.hypot(7, 2)) < 0.1);
});

test('goes around a wall with few corners and without a long detour', () => {
	const { plan } = arrives(map([0, 1.5, 0, 0.2, 3, 6]), V(-2, 0, 0.5), V(2, 0, 0.5));
	assert.ok(plan.via.length >= 1 && plan.via.length <= 3, `${plan.via.length} esquinas`);
	assert.ok(plan.length < 9, `${plan.length} m`);
});

test('finds a door of one metre wherever the grid falls and crosses it through the middle', () => {
	for (const shift of [0, 0.07, 0.13, 0.19]) {
		const door = 3 + shift, a = door - 0.5, b = door + 0.5;
		const world = map([(a - 20) / 2, 1.5, 0, a + 20, 3, 0.2], [(b + 20) / 2, 1.5, 0, 20 - b, 3, 0.2]);
		const { plan } = arrives(world, V(-3, 0, -3), V(-3, 0, 3)), crossing = plan.path.filter((p) => Math.abs(p.z) < 0.15);
		assert.ok(crossing.length && crossing.every((p) => Math.abs(p.x - door) < 0.2), `puerta en ${door}`);
		assert.ok(plan.via.length <= 5, `${plan.via.length} esquinas`);
	}
});

test('walks around a low table instead of over it', () => {
	const { highest } = arrives(map([0, 0.225, 0, 1.6, 0.45, 1], [0, 1.5, -2.4, 0.2, 3, 2.4], [0, 1.5, 2.9, 0.2, 3, 2.4]), V(-3, 0, 0), V(3, 0, 0));
	assert.ok(highest < 0.2, `subió a ${highest}`);
});

test('climbs the stairs to the floor above and comes down again', () => {
	const steps = Array.from({ length: 12 }, (_, i) => [-4, (i + 1) * 0.125, -3 + i * 0.4, 1.4, (i + 1) * 0.25, 0.4]);
	// The upper floor has a hole over the stairs and starts where they end.
	const upper = [[3, 2.9, 0, 12.6, 0.2, 14], [-4, 2.9, 4.4, 1.4, 0.2, 5.2], [-6, 2.9, 0, 2.6, 0.2, 14]];
	const world = map(...steps, ...upper), below = V(4, 0, 0), above = V(4, 3, 1);
	const up = arrives(world, below, above), down = arrives(world, above, below);
	assert.ok(up.plan.via.length <= 6 && down.plan.via.length <= 6, `${up.plan.via.length} y ${down.plan.via.length} esquinas`);
});

test('says why there is no way', () => {
	const room = map([8, 1.5, 5, 6, 3, 0.2], [8, 1.5, 11, 6, 3, 0.2], [5, 1.5, 8, 0.2, 3, 6], [11, 1.5, 8, 0.2, 3, 6]);
	assert.equal(nav.planWalk(room, V(-3, 0, 0), V(8, 0, 8), 1).reason, 'No hay un camino hasta ahí');
	assert.equal(nav.planWalk(room, V(-3, 0, 0), V(8, 0, 5), 1).reason, 'Ahí no puede pararse');
	assert.equal(nav.planWalk(map([8, 2.9, 8, 6, 0.2, 6]), V(-3, 0, 0), V(8, 3, 8), 1).reason, 'No encontré una escalera para llegar a esa altura');
});

test('gives the same route in slices, for any size of character', () => {
	const world = map([0, 1.5, 0, 0.2, 3, 6]), from = V(-2, 0, 0.5), to = V(2, 0, 0.5);
	for (const scale of [0.5, 1, 1.6]) {
		const whole = nav.planWalk(world, from, to, scale), planner = new nav.WalkPlanner(world, from, to, scale);
		let sliced = null, slices = 0;
		while (!(sliced = planner.run(1))) assert.ok(++slices < 100000);
		assert.ok(whole.ok, whole.reason); assert.deepEqual(sliced.via, whole.via);
	}
});

test('leaves the world as it was and answers in time', () => {
	const walls = Array.from({ length: 4 }, (_, i) => [-9 + i * 6, 1.5, i % 2 ? 6 : -6, 0.2, 3, 28]), world = map(...walls);
	const bodies = world.bodies.len(), colliders = world.colliders.len(), started = performance.now();
	const plan = nav.planWalk(world, V(-18, 0, 0), V(18, 0, 0), 1), took = performance.now() - started;
	assert.ok(plan.ok, plan.reason);
	console.log(`laberinto: ${plan.via.length} esquinas, ${plan.length.toFixed(0)} m en ${took.toFixed(0)} ms`);
	assert.equal(world.bodies.len(), bodies); assert.equal(world.colliders.len(), colliders); assert.ok(took < 15000);
});
