import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server, THREE, R, ActorAutoRoute, contract, routes, createActorEditor, EditorCommandHistory;
before(async () => {
	server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
	THREE = await server.ssrLoadModule('three');
	R = (await server.ssrLoadModule('@dimforge/rapier3d-compat')).default; await R.init();
	({ ActorAutoRoute } = await server.ssrLoadModule('/src/client/ui/actors/ActorAutoRoute.ts'));
	contract = await server.ssrLoadModule('/server/shared/actorContract.ts');
	routes = await server.ssrLoadModule('/src/client/ui/actors/actorRouteEdit.ts');
	({ createActorEditor } = await server.ssrLoadModule('/src/client/ui/actors/actorEditing.ts'));
	({ EditorCommandHistory } = await server.ssrLoadModule('/src/client/editor/history/EditorCommandHistory.ts'));
});
after(() => server.close());

const V = (x, z = 0) => new THREE.Vector3(x, 0, z);
/** A character of the editor with its real history. `slow` is how many frames a way takes; `blocked` says which ones do not exist. */
function setup({ slow = 0, blocked = () => false, world = null, mode = 'once', automatic = true } = {}) {
	const object = { position: V(0), userData: { uuid: 'ana', logicProperties: { actor: contract.createDefaultActor() } } };
	object.userData.logicProperties.actor.routines[0].mode = mode;
	const history = new EditorCommandHistory();
	const editor = createActorEditor({ sceneManager: { scene: { traverse: (call) => call(object) } }, actorSystem: { notifyEdited() {} }, broadcastObjectUpdate() {}, editorHistory: history });
	const s = { object, history, editor, clock: 0, status: null, preview: null, asked: 0, automatic, slow, routineId: 'main', get actor() { return object.userData.logicProperties.actor; }, get route() { return s.actor.routines.find((r) => r.id === s.routineId); } };
	const planner = (from, to) => {
		s.asked++; let left = s.slow;
		return { run: (ms) => {
			if (left-- > 0) { s.clock += ms; return null; }
			return blocked(from, to) ? { ok: false, reason: 'No hay un camino hasta ahí', via: [], path: [], length: 0 } : { ok: true, reason: '', via: [from.clone().lerp(to, 0.5)], path: [from, to], length: from.distanceTo(to) };
		} };
	};
	s.auto = new ActorAutoRoute({
		world, automatic: () => s.automatic, definition: () => s.actor, routine: () => s.route, home: () => object.position, spot: (p) => (p.pos ? new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z) : null),
		edit: (label, next) => editor.applyActorEdit(object, label, next), extendLastEdit: () => editor.extendActorEdit(object),
		status: (status) => { s.status = status; }, preview: (at, plan) => { s.preview = plan; }, now: () => s.clock, planner: world ? undefined : planner,
	});
	s.frames = (n = 40) => { while (n--) { s.clock += 16; s.auto.update(); } };
	s.shape = () => s.route.points.map((p) => (p.auto ? '·' : p.pos.x)).join(' ');
	s.drag = (id, to) => {
		s.auto.cancel(); const session = editor.beginActorEdit(object, 'Mover punto');
		session.preview(routes.dropCorners(routes.movePoint(s.actor, s.routineId, id, to), s.routineId, id)); session.commit(); s.auto.repair([id]);
	};
	return s;
}

test('clicks keep their order and each one is a step to undo', () => {
	const s = setup({ slow: 3 });
	for (const x of [4, 8, 12]) s.auto.enqueue(V(x));
	s.frames();
	assert.equal(s.shape(), '· 4 · 8 · 12'); assert.equal(s.status, null);
	s.history.undo(); assert.equal(s.shape(), '· 4 · 8');
	s.history.undo(); s.history.undo(); assert.equal(s.shape(), ''); assert.equal(s.history.canUndo(), false);
});

test('the way under the pointer waits for it to rest and is not worked out twice', () => {
	const s = setup();
	s.auto.hover(V(4)); s.frames(5); assert.equal(s.asked, 0); assert.equal(s.preview, null);
	s.frames(5); assert.equal(s.asked, 1); assert.ok(s.preview.ok);
	s.auto.enqueue(V(4.2)); assert.equal(s.asked, 1); assert.equal(s.shape(), '· 4'); assert.equal(s.preview, null);
	s.auto.hover(V(8)); s.frames(10); s.auto.hover(V(9)); assert.equal(s.preview, null); s.frames(10); assert.ok(s.preview);
	s.auto.hover(null); assert.equal(s.preview, null);
	s.automatic = false; s.auto.hover(V(8)); s.frames(10); assert.equal(s.preview, null);
	s.auto.enqueue(V(8)); assert.equal(s.shape(), '· 4 8');
});

test('without a way nothing is added and it says why', () => {
	const s = setup({ blocked: (from, to) => to.x === 8 });
	s.auto.enqueue(V(8)); s.auto.enqueue(V(4)); s.frames(1);
	assert.equal(s.shape(), '· 4');
	s.auto.enqueue(V(8)); assert.match(s.status.text, /No hay un camino.*Directo/); assert.equal(s.status.tone, 'error');
	s.history.undo(); assert.equal(s.history.canUndo(), false);
});

test('a loop comes back around things too, always with one closing', () => {
	const s = setup({ mode: 'loop' });
	s.auto.enqueue(V(4)); assert.equal(s.shape(), '· 4');
	s.auto.enqueue(V(8)); assert.equal(s.shape(), '· 4 · 8 ·');
	s.auto.enqueue(V(12)); assert.equal(s.shape(), '· 4 · 8 · 12 ·');
	s.history.undo(); assert.equal(s.shape(), '· 4 · 8 ·');
	const once = setup(); once.auto.enqueue(V(4)); once.auto.enqueue(V(8)); once.auto.loop();
	assert.equal(once.shape(), '· 4 · 8 ·'); assert.equal(once.route.mode, 'loop');
	once.history.undo(); assert.equal(once.route.mode, 'once'); assert.equal(once.shape(), '· 4 · 8');
});

test('one undo goes back to before a drag, also when the way arrives later', () => {
	for (const slow of [0, 30]) {
		const s = setup({ mode: 'loop' });
		for (const x of [4, 8, 12]) s.auto.enqueue(V(x));
		const before = JSON.stringify(s.actor), first = s.route.points.find((p) => !p.auto).id;
		s.slow = slow; s.drag(first, { x: 5, y: 0, z: 3 });
		if (slow) { assert.equal(s.shape(), '5 8 · 12'); s.frames(12); assert.equal(s.status.tone, 'busy'); s.frames(200); }
		assert.equal(s.shape(), '· 5 · 8 · 12 ·'); assert.equal(s.status, null);
		const done = JSON.stringify(s.actor);
		s.history.undo(); assert.equal(JSON.stringify(s.actor), before);
		s.history.redo(); assert.equal(JSON.stringify(s.actor), done);
	}
});

test('a late way never lands on a route that has changed', () => {
	const s = setup(); s.auto.enqueue(V(4)); s.slow = 30;
	s.drag(s.route.points.at(-1).id, { x: 6, y: 0, z: 0 });
	s.history.undo(); const back = JSON.stringify(s.actor);
	s.frames(100); assert.equal(JSON.stringify(s.actor), back); assert.equal(s.auto.busy, false);
	s.auto.enqueue(V(8)); s.editor.applyActorEdit(s.object, 'Cambiar nombre', { ...s.actor, name: 'Otra' });
	s.frames(100); assert.equal(s.shape(), '· 4'); assert.equal(s.auto.busy, false);
});

test('working everything out again changes what it can and names what it cannot', () => {
	let wall = false;
	const s = setup({ blocked: (from, to) => wall && to.x === 8 });
	for (const x of [4, 8, 12]) s.auto.enqueue(V(x));
	wall = true; s.auto.reroute();
	assert.equal(s.shape(), '· 4 8 · 12'); assert.equal(s.status.text, 'Hasta el punto 2: no hay un camino hasta ahí');
	s.history.undo(); assert.equal(s.shape(), '· 4 · 8 · 12');
});

test('another routine starts wherever the character is, without a way from its home', () => {
	const s = setup(); s.object.userData.logicProperties.actor = routes.addRoutine(s.actor, 'Saludo'); s.routineId = s.actor.routines[1].id; s.route.mode = 'once';
	s.auto.enqueue(V(4)); s.auto.enqueue(V(8)); assert.equal(s.shape(), '4 · 8');
});

test('reordering keeps the corners between points that are still together', () => {
	const s = setup({ mode: 'loop' });
	for (const x of [4, 8, 12, 16]) s.auto.enqueue(V(x));
	const ids = routes.neighbours(s.route, s.route.points[3].id); assert.equal(ids.length, 3);
	const moved = routes.reorderPoint(s.actor, 'main', contract.ownPoints(s.route)[3].id, 2).routines[0];
	assert.equal(moved.points.map((p) => (p.auto ? '·' : p.pos.x)).join(' '), '· 4 · 8 16 12');
	assert.deepEqual([0, 1, 2, 7, 8].map((i) => contract.ownPointAt(s.route, i).number), [1, 1, 2, 4, 1]);
});

test('strolls around a place of a real map, avoids its wall and is one step to undo', () => {
	const world = new R.World({ x: 0, y: -9.81, z: 0 });
	for (const [x, y, z, w, h, d] of [[0, -0.1, 0, 60, 0.2, 60], [10, 1.5, 1, 0.2, 3, 12]]) world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z));
	world.step();
	const s = setup({ world }); s.auto.strollAround(V(10, 1));
	const start = performance.now();
	for (let i = 0; s.auto.busy && i < 20000; i++) { s.clock = performance.now() - start; s.auto.update(); }
	const own = contract.ownPoints(s.route);
	assert.equal(s.status, null); assert.equal(own.length, 5); assert.equal(s.route.mode, 'loop'); assert.equal(s.actor.gait, 'walk');
	assert.ok(s.route.points.some((p) => p.auto)); assert.equal(own.filter((p) => p.actions[0]?.type === 'wait').length, 2);
	assert.ok(own.every((p) => { const d = Math.hypot(p.pos.x - 10, p.pos.z - 1); return d >= 1.9 && d <= 9.5; }));
	s.history.undo(); assert.equal(s.shape(), ''); assert.equal(s.history.canUndo(), false);
	const island = new R.World({ x: 0, y: -9.81, z: 0 }); island.createCollider(R.ColliderDesc.cuboid(1, 0.1, 1).setTranslation(0, -0.1, 0)); island.step();
	const alone = setup({ world: island }); alone.auto.strollAround(V(0)); alone.frames(); assert.equal(alone.status.text, 'Acá no hay lugar para pasear');
});

test('a destination asked for from a button also gets its way, and says which point it became once it is there', () => {
	const s = setup({ slow: 3 }), added = [];
	s.auto.enqueue(V(4)); s.auto.enqueue(V(8), undefined, undefined, (id) => added.push(id));
	assert.deepEqual(added, []);
	s.frames();
	assert.equal(s.shape(), '· 4 · 8'); assert.deepEqual(added, [s.route.points.at(-1).id]);
	const none = setup({ blocked: () => true }); none.auto.enqueue(V(4), undefined, undefined, (id) => added.push(id)); none.frames();
	assert.equal(added.length, 1);
});
