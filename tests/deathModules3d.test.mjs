import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import * as THREE from "three";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const m3d = await server.ssrLoadModule("/src/client/dev/death-lab/studio/Modules3D.ts");
const { ALL_BUILTIN_MODULES } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/BuiltinModules.ts");
const { DeathOverlayPass } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/DeathOverlayPass.ts");
const { LANDSCAPE_KINDS } = await server.ssrLoadModule("/src/client/procedural/landscapes/Landscape.ts");

const IDS = ["fx_landscape_3d", "fx_prop_scatter", "fx_particles_3d", "hud_3d_emblem", "cam_handheld", "cam_flyby", "cam_frame_character", "fx_character_light", "tr_light_wipe"];

function fakeTimeline() {
	const adds = [];
	return { adds, add(target, params, at) { adds.push({ target, params, at }); return this; } };
}

/** Anchor away from the origin so "relative to the death point" is really tested. */
function fakeStage({ overlay = false } = {}) {
	const root = new THREE.Scene();
	return {
		root,
		camera: new THREE.PerspectiveCamera(60, 1, 0.1, 500),
		cameraTarget: new THREE.Vector3(),
		anchor: new THREE.Vector3(10, 2, -5),
		victimRig: { root: new THREE.Group(), pelvis: new THREE.Group(), materials: {}, setPose: () => {} },
		fx: {},
		spawnTemp(obj) {
			root.add(obj);
			return () => root.remove(obj);
		},
		overlay: overlay ? new DeathOverlayPass() : undefined,
	};
}

function ctxFor(stage) {
	return { timeline: fakeTimeline(), scene: stage, audio: {}, adapter: { animateCamera: () => {} }, container: null, scenario: {} };
}

/** Drives a module's timeline proxy (added with `{ t: 1 }`) to progress `t`. */
function drive(add, t) {
	if (t === 0) add.params.onBegin?.();
	add.target.t = t;
	add.params.onUpdate?.();
	if (t === 1) add.params.onComplete?.();
}
const proxies = (ctx) => ctx.timeline.adds.filter((a) => a.params.t === 1 && "t" in a.target);

test("the 3D modules are registered with the right categories", () => {
	const byId = new Map(ALL_BUILTIN_MODULES.map((m) => [m.id, m]));
	for (const id of IDS) assert.ok(byId.has(id), id);
	assert.equal(byId.get("tr_light_wipe").category, "transition");
	assert.equal(byId.get("hud_3d_emblem").category, "hud");
	assert.equal(byId.get("cam_flyby").category, "camera");
	assert.equal(byId.get("fx_particles_3d").category, "effect");
	assert.equal(new Set(ALL_BUILTIN_MODULES.map((m) => m.id)).size, ALL_BUILTIN_MODULES.length, "ids are unique");
});

test("every param has a Spanish-labelled schema entry whose default matches defaultParams", () => {
	for (const mod of m3d.MODULES_3D) {
		const names = mod.paramSchema.map((s) => s.name);
		assert.deepEqual(new Set(names), new Set(Object.keys(mod.defaultParams)), `${mod.id}: schema and defaults list the same params`);
		for (const s of mod.paramSchema) {
			assert.ok(s.label && s.label.length > 2, `${mod.id}.${s.name}: label`);
			assert.deepEqual(s.default, mod.defaultParams[s.name], `${mod.id}.${s.name}: default`);
			if (s.type === "number") assert.ok(s.default >= s.min && s.default <= s.max, `${mod.id}.${s.name}: default in range`);
			if (s.type === "select") assert.ok(s.options.includes(s.default), `${mod.id}.${s.name}: default is an option`);
		}
	}
	const kinds = m3d.FxLandscape3DModule.paramSchema.find((s) => s.name === "kind").options;
	assert.deepEqual(kinds, LANDSCAPE_KINDS.map((k) => k.id), "every landscape can be picked");
});

test("landscape rises at the death point, hidden until its track starts, and frees the GPU on cleanup", () => {
	const stage = fakeStage();
	const ctx = ctxFor(stage);
	const before = stage.root.children.length;
	const cleanup = m3d.FxLandscape3DModule.apply(ctx, { ...m3d.FxLandscape3DModule.defaultParams, kind: "neon_city", yOffset: -1 }, [], 300, 4000);
	const group = stage.root.children.at(-1);
	assert.equal(stage.root.children.length, before + 1);
	assert.deepEqual(group.position.toArray(), [10, 1, -5]);
	assert.equal(group.visible, false, "nothing shows before the track");
	const [win] = proxies(ctx);
	assert.equal(win.at, 300);
	drive(win, 0);
	assert.equal(group.visible, true);
	drive(win, 1);
	for (const part of group.children) assert.ok(Math.abs(part.scale.y - 1) < 1e-9, "fully risen");
	let disposed = 0;
	group.traverse((o) => o.geometry?.addEventListener("dispose", () => disposed++));
	cleanup();
	cleanup();
	assert.equal(stage.root.children.length, before);
	assert.ok(disposed > 0, "geometry freed");
});

test("prop scatter places every copy on the ring around the body and lands them", () => {
	const stage = fakeStage();
	const ctx = ctxFor(stage);
	const params = { ...m3d.FxPropScatterModule.defaultParams, kind: "tombstone", count: 9, radius: 6, minRadius: 2, entrance: "drop" };
	const cleanup = m3d.FxPropScatterModule.apply(ctx, params, [], 0, 2000);
	const group = stage.root.children.at(-1);
	assert.equal(group.children.length, 9);
	assert.ok(group.children.every((c) => !c.visible), "hidden before their entrance");
	drive(proxies(ctx)[0], 1);
	for (const copy of group.children) {
		const r = Math.hypot(copy.position.x, copy.position.z);
		assert.ok(r >= 2 - 1e-9 && r <= 6 + 1e-9, `radius ${r}`);
		assert.ok(copy.visible && Math.abs(copy.position.y) < 1e-6, "landed");
	}
	// Same seed, same layout.
	const again = fakeStage();
	m3d.FxPropScatterModule.apply(ctxFor(again), params, [], 0, 2000);
	assert.deepEqual(again.root.children.at(-1).children.map((c) => c.position.x), group.children.map((c) => c.position.x));
	cleanup();
	assert.equal(stage.root.children.includes(group), false);
});

const emitterOf = (root) => root.getObjectByName ? root.children.flatMap((c) => c.children).find((c) => /-emitter$/.test(c.name)) : null;

test("particles attached to the camera sit ahead of it, aimed at the viewer; cleanup is idempotent", () => {
	const stage = fakeStage();
	stage.camera.position.set(0, 5, 20);
	stage.camera.lookAt(0, 5, 0);
	stage.camera.updateMatrixWorld();
	const ctx = ctxFor(stage);
	const cleanup = m3d.FxParticles3DModule.apply(ctx, { ...m3d.FxParticles3DModule.defaultParams, kind: "speed_lines", attach: "camera", cameraDistance: 25 }, [], 0, 1500);
	const added = stage.root.children.at(-1);
	const emitter = emitterOf(stage.root);
	assert.ok(emitter, "emitter found");
	assert.equal(added.visible, false, "hidden before the track");
	assert.ok(emitter.position.distanceTo(new THREE.Vector3(0, 5, -5)) < 1e-6, "25 m ahead of the camera");
	const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(emitter.quaternion);
	assert.ok(forward.z > 0.99, "streaks fly toward the camera");
	const ticks = proxies(ctx);
	drive(ticks.find((a) => a.params.duration === 1500), 0);
	assert.equal(added.visible, true);
	cleanup();
	cleanup();
	assert.equal(stage.root.children.includes(added), false);
});

test("particles at the anchor follow the offset relative to the death point", () => {
	const stage = fakeStage();
	const cleanup = m3d.FxParticles3DModule.apply(ctxFor(stage), { ...m3d.FxParticles3DModule.defaultParams, kind: "embers", offset: [1, 3, 0] }, [], 0, 1000);
	assert.deepEqual(emitterOf(stage.root).position.toArray(), [11, 5, -5]);
	cleanup();
});

test("emblem lives in the overlay scene (over the world, under the HUD) and skips without one", () => {
	const plain = fakeStage();
	const ctxPlain = ctxFor(plain);
	assert.equal(m3d.Hud3DEmblemModule.apply(ctxPlain, { ...m3d.Hud3DEmblemModule.defaultParams }, [], 0, 2000), undefined);
	assert.equal(ctxPlain.timeline.adds.length, 0);

	const stage = fakeStage({ overlay: true });
	const ctx = ctxFor(stage);
	const cleanup = m3d.Hud3DEmblemModule.apply(ctx, { ...m3d.Hud3DEmblemModule.defaultParams, x: 50, y: 50, persist: false }, [], 0, 2000);
	const holder = stage.overlay.scene.children.at(-1);
	assert.equal(holder.visible, false);
	assert.equal(stage.root.children.length, 0, "nothing added to the world scene");
	const byDuration = (d) => proxies(ctx).find((a) => a.params.duration === d);
	const intro = byDuration(650); // entranceMs
	const outro = byDuration(350); // exit before the track ends
	drive(intro, 0);
	drive(intro, 1);
	assert.equal(holder.visible, true);
	assert.ok(Math.abs(holder.position.x) < 1e-6 && Math.abs(holder.position.y) < 1e-6, "centre of the screen");
	assert.ok(holder.position.z < 0, "in front of the overlay camera");
	assert.ok(holder.scale.x > 0.01);
	drive(outro, 1);
	assert.equal(holder.visible, false, "shrinks away when not persisting");
	cleanup();
	assert.equal(stage.overlay.scene.children.includes(holder), false);
});

test("handheld camera stays near its framing, pushes in and is deterministic per seed", () => {
	const run = (seed) => {
		const stage = fakeStage();
		const ctx = ctxFor(stage);
		m3d.CamHandheldModule.apply(ctx, { ...m3d.CamHandheldModule.defaultParams, seed }, [], 0, 3000);
		const [win] = proxies(ctx);
		const at = (t) => (drive(win, t), stage.camera.position.clone());
		return { start: at(0.001), end: at(1), stage };
	};
	const a = run(4);
	const b = run(4);
	const c = run(5);
	assert.deepEqual(a.end.toArray(), b.end.toArray());
	assert.notDeepEqual(a.end.toArray(), c.end.toArray());
	const framing = new THREE.Vector3(10 + 1.8, 2 + 1.5, -5 + 2.6);
	assert.ok(a.start.distanceTo(framing) < 0.5, "starts at the framing");
	const target = new THREE.Vector3(10, 2.7, -5);
	assert.ok(a.end.distanceTo(target) < a.start.distanceTo(target) - 0.3, "pushed in");
	assert.equal(a.stage.camera.fov, 55);
});

test("fly-by rushes in from behind and brakes into the final shot", () => {
	const stage = fakeStage();
	const ctx = ctxFor(stage);
	const params = { ...m3d.CamFlybyModule.defaultParams, yaw: 0, startDistance: 20, lateral: 0, height: 1 };
	m3d.CamFlybyModule.apply(ctx, params, [], 0, 2000);
	const [win] = proxies(ctx);
	drive(win, 0);
	assert.ok(stage.camera.position.distanceTo(new THREE.Vector3(10, 3, -25)) < 1e-6, "starts 20 m behind");
	assert.equal(stage.camera.fov, params.fovStart);
	drive(win, 1);
	assert.ok(stage.camera.position.distanceTo(new THREE.Vector3(10 + 2.6, 2 + 1.4, -5 + 3.2)) < 1e-6, "ends on the hero shot");
	assert.equal(stage.camera.fov, params.fovEnd);
});

test("character framing: bigger characters stand further, close shots aim higher, the shot orbits", () => {
	const run = (height, shot) => {
		const stage = fakeStage();
		const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, height, 0.4));
		body.position.set(0, height / 2, 0);
		stage.victimRig.root.position.copy(stage.anchor); // the rig's root is the character at the anchor, as in the game
		stage.victimRig.root.add(body);
		stage.victimRig.root.updateMatrixWorld(true);
		const ctx = ctxFor(stage);
		m3d.CamFrameCharacterModule.apply(ctx, { ...m3d.CamFrameCharacterModule.defaultParams, shot }, [], 0, 3000);
		const [win] = proxies(ctx);
		drive(win, 0);
		const start = stage.camera.position.clone();
		const startTarget = stage.cameraTarget.clone();
		drive(win, 1);
		return { start, startTarget, end: stage.camera.position.clone(), stage };
	};
	const small = run(1, "full");
	const big = run(4, "full");
	const anchor = new THREE.Vector3(10, 2, -5);
	assert.ok(big.start.distanceTo(anchor) > small.start.distanceTo(anchor) * 2, "a four times taller character is framed from further away");
	const close = run(1.8, "close");
	const full = run(1.8, "full");
	assert.ok(close.startTarget.y > full.startTarget.y, "a close shot aims at the head");
	assert.ok(close.start.distanceTo(anchor) < full.start.distanceTo(anchor), "a close shot stands closer");
	assert.ok(full.start.distanceTo(full.end) > 0.2, "the shot moves (orbit and push-in)");
	assert.equal(full.stage.camera.fov, 40);
});

test("presentation light: three lights follow the camera around the character, fade in and leave nothing behind", async () => {
	const { FxCharacterLightModule } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/Modules3D.ts");
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
	camera.position.set(0, 1.5, 5);
	const anchor = new THREE.Vector3(2, 0, 0);
	const spawned = [];
	const windows = [];
	const stage = { root: scene, camera, cameraTarget: new THREE.Vector3(), anchor, victimRig: { root: new THREE.Group() }, fx: {}, spawnTemp: (o) => { scene.add(o); spawned.push(o); return () => scene.remove(o); } };
	const ctx = { scene: stage, timeline: { add: (target, opts, at) => windows.push({ target, opts, at }) } };
	FxCharacterLightModule.apply(ctx, { look: "neon", intensity: 1 }, [], 0, 2000);
	assert.ok(windows.length > 0, "the light runs inside a track window");
	const w = windows[0].opts;
	w.onBegin();
	const lights = () => { const l = []; scene.traverse((o) => o.isLight && l.push(o)); return l; };
	assert.equal(lights().length, 4, "key, fill, rim and a soft ambient");
	windows[0].target.t = 0.5;
	w.onUpdate();
	const keyLight = lights().find((l) => l.isDirectionalLight);
	assert.ok(keyLight.intensity > 0, "lit in the middle of the track");
	assert.ok(keyLight.position.z > anchor.z, "the key light stands on the camera's side");
	w.onComplete();
	assert.equal(lights().length, 0, "removed at the end");
});
