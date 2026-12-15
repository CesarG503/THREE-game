import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import * as THREE from "three";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const km = await server.ssrLoadModule("/src/client/dev/death-lab/studio/KillerModules.ts");
const { ALL_BUILTIN_MODULES } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/BuiltinModules.ts");
const { createDeathScreenTemplate } = await server.ssrLoadModule("/src/client/ui/deathScreen/DeathScreenTemplates.ts");

function fakeTimeline() {
	const adds = [];
	return { adds, add(target, params, at) { adds.push({ target, params, at }); return this; } };
}

/** Body at (10, 2, -5); the shooter, when present, is a live vector the test can move. */
function fakeStage({ killer = null } = {}) {
	const root = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
	camera.position.set(10, 4, 0);
	camera.updateMatrixWorld();
	const stage = {
		root,
		camera,
		cameraTarget: new THREE.Vector3(10, 3, -5),
		anchor: new THREE.Vector3(10, 2, -5),
		victimRig: { root: new THREE.Group(), pelvis: new THREE.Group(), materials: {}, setPose: () => {} },
		fx: {},
		killer,
		spawnTemp(obj) {
			root.add(obj);
			return () => root.remove(obj);
		},
		killerPosition() {
			return stage.killer;
		},
	};
	return stage;
}

const ctxFor = (stage, container = null) => ({ timeline: fakeTimeline(), scene: stage, audio: {}, adapter: { animateCamera: () => {} }, container, scenario: { killerName: "Fantasma_99", weaponName: "Rifle de plasma" } });

function drive(add, t) {
	if (t === 0) add.params.onBegin?.();
	add.target.t = t;
	add.params.onUpdate?.();
	if (t === 1) add.params.onComplete?.();
}
const proxies = (ctx) => ctx.timeline.adds.filter((a) => a.params.t === 1 && "t" in a.target);

test("the three shooter modules are registered, with Spanish schemas matching their defaults", () => {
	const byId = new Map(ALL_BUILTIN_MODULES.map((m) => [m.id, m]));
	assert.equal(byId.get("cam_face_killer").category, "camera");
	assert.equal(byId.get("fx_shot_trace").category, "effect");
	assert.equal(byId.get("hud_killer_marker").category, "hud");
	for (const mod of km.KILLER_MODULES) {
		assert.deepEqual(new Set(mod.paramSchema.map((s) => s.name)), new Set(Object.keys(mod.defaultParams)), mod.id);
		for (const s of mod.paramSchema) {
			assert.ok(s.label.length > 2, `${mod.id}.${s.name}`);
			assert.deepEqual(s.default, mod.defaultParams[s.name], `${mod.id}.${s.name}`);
			if (s.type === "number") assert.ok(s.default >= s.min && s.default <= s.max, `${mod.id}.${s.name} in range`);
		}
	}
});

test("readKiller ignores missing, broken or absurdly far shooters", () => {
	const out = new THREE.Vector3();
	assert.equal(km.readKiller(fakeStage(), out), null);
	assert.equal(km.readKiller(fakeStage({ killer: new THREE.Vector3(NaN, 0, 0) }), out), null);
	assert.equal(km.readKiller(fakeStage({ killer: new THREE.Vector3(5000, 0, 0) }), out), null);
	const live = new THREE.Vector3(10, 2, 15);
	assert.deepEqual(km.readKiller(fakeStage({ killer: live }), out).toArray(), [10, 2, 15]);
	assert.notEqual(out, live, "copies, never hands out the live vector");
});

test("the camera turns from behind the body to the shooter, pushes in and zooms", () => {
	const killer = new THREE.Vector3(10, 2, 25); // 30 m straight ahead (+z)
	const stage = fakeStage({ killer });
	const ctx = ctxFor(stage);
	const params = { ...km.CamFaceKillerModule.defaultParams, side: 0, turnMs: 1000, pushMs: 1000, push: 0.5, stopShort: 6 };
	km.CamFaceKillerModule.apply(ctx, params, [], 0, 4000);
	const [win] = proxies(ctx);
	drive(win, 0);
	assert.ok(stage.camera.position.distanceTo(new THREE.Vector3(10, 4, 0)) < 1e-6, "starts where the game camera was");
	drive(win, 0.25); // turn done
	assert.ok(Math.abs(stage.camera.position.z - (-5 - 2.6)) < 1e-6, "behind the body, opposite the shooter");
	assert.ok(Math.abs(stage.camera.position.y - (2 + 1.7)) < 1e-6);
	const forward = stage.camera.getWorldDirection(new THREE.Vector3());
	assert.ok(forward.z > 0.95, "looking at the shooter");
	assert.equal(stage.camera.fov, params.fovStart);
	drive(win, 0.5); // push done
	assert.ok(Math.abs(stage.camera.position.z - (-5 - 2.6 + 15)) < 1e-6, "moved half the distance toward the shooter");
	assert.equal(stage.camera.fov, params.fovEnd);
	killer.set(30, 2, -5); // the shooter runs to the side
	drive(win, 0.75);
	assert.ok(stage.camera.getWorldDirection(new THREE.Vector3()).x > 0.5, "keeps following the moving shooter");
});

test("without a shooter the camera orbits the body; when one shows up it turns to them", () => {
	const stage = fakeStage();
	const ctx = ctxFor(stage);
	km.CamFaceKillerModule.apply(ctx, { ...km.CamFaceKillerModule.defaultParams, turnMs: 500 }, [], 0, 4000);
	const [win] = proxies(ctx);
	drive(win, 0);
	drive(win, 0.2);
	const body = new THREE.Vector3(10, 3, -5);
	const flat = (v) => Math.hypot(v.x - body.x, v.z - body.z);
	assert.ok(Math.abs(flat(stage.camera.position) - 2.6 * 1.4) < 1e-6, "on the orbit around the body");
	stage.killer = new THREE.Vector3(-20, 2, -5);
	drive(win, 0.3);
	drive(win, 0.6);
	assert.ok(stage.camera.getWorldDirection(new THREE.Vector3()).x < -0.9, "turned toward the late shooter");
});

test("the tracer is drawn from the shooter's weapon to the body, and stays hidden without a shooter", () => {
	const none = fakeStage();
	const ctxNone = ctxFor(none);
	km.FxShotTraceModule.apply(ctxNone, { ...km.FxShotTraceModule.defaultParams }, [], 0, 2000);
	const group = none.root.children.at(-1);
	drive(proxies(ctxNone)[0], 0.5);
	assert.equal(group.visible, false);

	const stage = fakeStage({ killer: new THREE.Vector3(10, 2, 15) });
	const ctx = ctxFor(stage);
	const cleanup = km.FxShotTraceModule.apply(ctx, { ...km.FxShotTraceModule.defaultParams, drawMs: 400 }, [], 0, 2000);
	const trace = stage.root.children.at(-1);
	const [win] = proxies(ctx);
	drive(win, 0);
	assert.equal(trace.visible, true);
	const beam = trace.children[0];
	assert.deepEqual(beam.position.toArray(), [10, 2 + 1.4, 15], "starts at the weapon");
	const along = new THREE.Vector3(0, 1, 0).applyQuaternion(beam.quaternion);
	assert.ok(along.z < -0.99, "points at the body");
	drive(win, 0.5);
	const core = beam.children[1];
	const length = new THREE.Vector3(10, 3.4, 15).distanceTo(new THREE.Vector3(10, 3, -5));
	assert.ok(Math.abs(core.scale.y - length) < 1e-6, "fully drawn");
	drive(win, 1);
	assert.equal(trace.visible, false, "fades away at the end");
	let freed = 0;
	trace.traverse((o) => o.geometry?.addEventListener("dispose", () => freed++));
	cleanup();
	assert.equal(stage.root.children.includes(trace), false);
	assert.ok(freed > 0);
});

function fakeDom() {
	const node = () => {
		const n = { style: { cssText: "" }, children: [], textContent: "", className: "", appendChild(c) { n.children.push(c); return c; }, remove() { n.removed = true; } };
		return n;
	};
	globalThis.document = { createElement: node };
	const container = node();
	container.getBoundingClientRect = () => ({ width: 1280, height: 720 });
	return container;
}

test("the marker floats over the shooter with live distance, and pins to the edge when off-screen", () => {
	const prev = globalThis.document;
	try {
		const container = fakeDom();
		const killer = new THREE.Vector3(10, 2, -25); // 20 m in front of the camera
		const stage = fakeStage({ killer });
		stage.camera.position.set(10, 4, 0);
		stage.camera.lookAt(10, 3, -25);
		stage.camera.updateMatrixWorld();
		const ctx = ctxFor(stage, container);
		const cleanup = km.HudKillerMarkerModule.apply(ctx, { ...km.HudKillerMarkerModule.defaultParams }, [], 0, 3000);
		const root = container.children.at(-1);
		assert.match(root.style.cssText, /visibility:hidden/, "hidden before the track");
		// No onFrame on this stage: the first 3000 ms window is the tick fallback, the second shows/hides.
		const [ticks, win] = proxies(ctx).filter((a) => a.params.duration === 3000);
		drive(win, 0);
		assert.equal(root.style.visibility, "visible");
		const [card] = root.children[0].children;
		const [, name, sub] = card.children;
		assert.equal(name.textContent, "FANTASMA_99");
		assert.equal(sub.textContent, "Rifle de plasma · 20 m");
		const x = Number(/translate\(([-\d.]+)px/.exec(root.style.transform)[1]);
		assert.ok(Math.abs(x - 640) < 2, "centred over the shooter");
		assert.equal(root.children[1].style.display, "none", "no edge arrow on screen");

		killer.set(10, 2, 30); // behind the camera
		drive(ticks, 0.5);
		assert.equal(root.children[1].style.display, "block", "edge arrow when behind");
		assert.equal(sub.textContent, "Rifle de plasma · 35 m", "distance is live");

		stage.killer = null;
		drive(ticks, 0.6);
		assert.equal(root.style.visibility, "hidden", "no shooter, no marker");
		cleanup();
		assert.equal(root.removed, true);
	} finally {
		globalThis.document = prev;
	}
});

test("the real-map recipe points everything at the shooter, with no set dressing", () => {
	const screen = createDeathScreenTemplate("killer_trace");
	const exp = screen.experience;
	const modules = exp.phases.flatMap((p) => p.tracks.map((t) => t.moduleId));
	for (const id of ["cam_face_killer", "fx_shot_trace", "hud_killer_marker"]) assert.ok(modules.includes(id), id);
	for (const id of ["fx_landscape_3d", "fx_prop_scatter", "hud_3d_emblem"]) assert.ok(!modules.includes(id), `no ${id}`);
	assert.equal(exp.world.sky, "map", "keeps the map's own sky");
	assert.deepEqual(exp.phases[0].advance, { kind: "data", field: "verified_kill", timeoutMs: 1000 });
	const actions = screen.elements.filter((e) => e.type === "action_button").map((e) => e.action);
	for (const a of ["respawn", "spectate_killer", "report", "lobby"]) assert.ok(actions.includes(a), a);
});
