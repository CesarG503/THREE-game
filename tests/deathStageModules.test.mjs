import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import * as THREE from "three";

const server = await createServer({
	server: { middlewareMode: true },
	appType: "custom",
	logLevel: "error",
});
after(() => server.close());

const modules = await server.ssrLoadModule("/src/client/dev/death-lab/studio/BuiltinModules.ts");
const { applyTrackKeyframes, resolveDuration } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/ModuleHelpers.ts");
const { safeHtml, escapeHtml } = await server.ssrLoadModule("/src/client/utils/sanitize.ts");

/** Timeline stub: records every add() so tests can inspect and drive tweens. */
function fakeTimeline() {
	const adds = [];
	return { adds, add(target, params, at) { adds.push({ target, params, at }); return this; } };
}

/** A stage that is NOT the death lab: anchor away from origin, no set pieces. */
function fakeStage(anchor = new THREE.Vector3(10, 2, -5)) {
	const pelvis = new THREE.Group();
	const root = new THREE.Group();
	root.add(pelvis);
	const poses = [];
	return {
		root: new THREE.Scene(),
		camera: new THREE.PerspectiveCamera(60, 1, 0.1, 100),
		cameraTarget: new THREE.Vector3(),
		anchor,
		victimRig: { root, pelvis, materials: {}, setPose: (p) => poses.push(p) },
		fx: {},
		spawnTemp: () => () => {},
		poses,
	};
}

function ctxFor(stage) {
	const adapterCalls = [];
	return {
		ctx: {
			timeline: fakeTimeline(),
			scene: stage,
			audio: {},
			adapter: { animateCamera: (...args) => adapterCalls.push(args) },
			container: null,
			scenario: {},
		},
		adapterCalls,
	};
}

test("track duration wins over the duration param", () => {
	assert.equal(resolveDuration({ duration: 900 }, 1500, 100), 1500);
	assert.equal(resolveDuration({ duration: 900 }, 0, 100), 900);
	assert.equal(resolveDuration({}, 0, 100), 100);
});

test("orbit circles the anchor, not the world origin", () => {
	const stage = fakeStage();
	const { ctx } = ctxFor(stage);
	modules.CamOrbit360Module.apply(ctx, { ...modules.CamOrbit360Module.defaultParams }, [], 0, 2000);
	const [{ params }] = ctx.timeline.adds;
	assert.equal(params.duration, 2000);
	params.onUpdate();
	assert.ok(Math.abs(stage.camera.position.x - 10) < 1e-9);
	assert.ok(Math.abs(stage.camera.position.z - (-5 + 3.2)) < 1e-9);
	assert.ok(Math.abs(stage.camera.position.y - (2 + 1.5)) < 1e-9);
	assert.deepEqual(stage.cameraTarget.toArray(), [10, 2 + 1.35, -5]);
});

test("ground dolly uses its position params relative to the anchor and stretches with the track", () => {
	const stage = fakeStage();
	const { ctx, adapterCalls } = ctxFor(stage);
	const params = { ...modules.CamGroundDollyModule.defaultParams, dollyPos: [1, 1, 1] };
	modules.CamGroundDollyModule.apply(ctx, params, [], 100, 6800);
	assert.ok(stage.camera.position.distanceTo(new THREE.Vector3(10, 3.6, -1.2)) < 1e-9);
	assert.deepEqual(adapterCalls[0][2].position, { x: 11, y: 3, z: -4 });
	assert.equal(adapterCalls[1][2].duration, 3400, "pan stretched 2x");
	assert.equal(adapterCalls[1][4], 100 + 3400, "pan delay stretched 2x");
});

test("effects skip cleanly when the stage has no set pieces", () => {
	const stage = fakeStage();
	const { ctx } = ctxFor(stage);
	for (const mod of [modules.FxShockwaveModule, modules.FxWeaponDropModule, modules.FxGlitchGhostsModule, modules.FxPowerDrainModule]) {
		assert.doesNotThrow(() => mod.apply(ctx, { ...mod.defaultParams }, [], 0, 500), mod.id);
	}
	assert.equal(ctx.timeline.adds.length, 0);
	assert.doesNotThrow(() => modules.AudioTacticalPulseModule.apply(ctx, {}, [], 0, 0));
});

test("collapse drives the rig through setPose and resets it on cleanup", () => {
	const stage = fakeStage();
	const { ctx } = ctxFor(stage);
	const cleanup = modules.CharKinematicCollapseModule.apply(ctx, { ...modules.CharKinematicCollapseModule.defaultParams }, [], 80, 1350);
	const [{ params, at }] = ctx.timeline.adds;
	assert.equal(at, 80);
	assert.equal(params.duration, 1350);
	cleanup();
	assert.equal(stage.poses.at(-1), 0);
});

test("keyframes: numeric dot paths animate, unsafe or unknown paths are ignored", () => {
	const stage = fakeStage();
	const { ctx } = ctxFor(stage);
	const kfs = [
		{ time: 500, property: "camera.position.y", value: 4, easing: "outCubic" },
		{ time: 0, property: "camera.position.y", value: 1, easing: "linear" },
		{ time: 0, property: "camera.__proto__.polluted", value: 1, easing: "linear" },
		{ time: 0, property: "camera.constructor.name", value: 1, easing: "linear" },
		{ time: 0, property: "nope.x", value: 1, easing: "linear" },
		{ time: 0, property: "camera.position", value: 1, easing: "linear" },
		{ time: 0, property: "camera.fov", value: "60; drop", easing: "linear" },
		{ time: 100, property: "camera.fov", value: 40, easing: "out Cubic; x" },
	];
	applyTrackKeyframes(ctx, { camera: stage.camera }, kfs, 1000);
	const adds = ctx.timeline.adds;
	assert.equal(adds.length, 3);
	assert.equal(adds[0].target, stage.camera.position);
	assert.deepEqual([adds[0].at, adds[0].params.y], [1000, 1], "sorted by time, first snaps");
	assert.deepEqual([adds[1].at, adds[1].params.y, adds[1].params.duration, adds[1].params.ease], [1000, 4, 500, "outCubic"]);
	assert.equal(adds[2].params.ease, "linear", "unknown easing falls back");
	assert.equal({}.polluted, undefined);
});

test("safeHtml escapes every interpolated value", () => {
	const name = `<img src=x onerror="alert(1)">`;
	assert.equal(safeHtml`<b>${name}</b>`, "<b>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</b>");
	assert.equal(escapeHtml("a & 'b'"), "a &amp; &#39;b&#39;");
	assert.equal(safeHtml`${null}|${42}`, "|42");
});

test("world-space keyframes are relative to the death point", () => {
	const stage = fakeStage(); // anchor (10, 2, -5)
	const { ctx } = ctxFor(stage);
	applyTrackKeyframes(ctx, { camera: stage.camera, target: stage.cameraTarget, pelvis: stage.victimRig.pelvis }, [
		{ time: 0, property: "camera.position.y", value: 3, easing: "linear" },
		{ time: 0, property: "target.x", value: 1, easing: "linear" },
		{ time: 0, property: "camera.fov", value: 40, easing: "linear" },
		{ time: 0, property: "pelvis.position.y", value: 0.5, easing: "linear" },
	], 0, undefined, ["camera", "target"]);
	const values = ctx.timeline.adds.map((a) => Object.entries(a.params).find(([k]) => k !== "duration" && k !== "ease")[1]);
	assert.deepEqual(values, [5, 11, 40, 0.5], "positions shift by the anchor; fov and local pelvis do not");
});

function fakeDom() {
	const win = new EventTarget();
	const prev = { window: globalThis.window, document: globalThis.document };
	globalThis.window = win;
	globalThis.document = { pointerLockElement: null, createElement: () => ({ style: {}, remove() {} }) };
	const fire = (type, props = {}) => win.dispatchEvent(Object.assign(new Event(type), props));
	return { fire, restore: () => Object.assign(globalThis, prev) };
}

test("free camera: drag turns, wheel zooms, limits hold, listeners go away", () => {
	const dom = fakeDom();
	try {
		const stage = fakeStage();
		stage.camera.position.set(10, 3, 0); // straight "behind" the anchor on +z
		const { ctx } = ctxFor(stage);
		const mod = modules.CamFreeLookModule;
		const cleanup = mod.apply(ctx, { ...mod.defaultParams, smoothing: 0, yawRange: 90, showHint: false }, [], 0, 4000);
		const { params } = ctx.timeline.adds.find((a) => a.params.onBegin);
		const tick = (t) => { ctx.timeline.adds.find((a) => a.params.onBegin).target.t = t; params.onUpdate(); };
		params.onBegin();
		tick(0.1);
		const a = stage.anchor;
		const dist = () => stage.camera.position.distanceTo(new THREE.Vector3(a.x, a.y + 1, a.z));
		assert.ok(Math.abs(dist() - 4) < 1e-6, "starts at the configured distance");
		assert.ok(Math.abs(stage.camera.position.x - a.x) < 1e-6, "keeps the previous camera's side");

		dom.fire("pointerdown");
		dom.fire("pointermove", { movementX: -10000, movementY: 0 });
		tick(0.2);
		const yaw = Math.atan2(stage.camera.position.x - a.x, stage.camera.position.z - a.z);
		assert.ok(Math.abs(yaw - Math.PI / 4) < 1e-6, "turn range clamps to ±45°");

		for (let i = 0; i < 50; i++) dom.fire("wheel", { deltaY: 100 });
		tick(0.3);
		assert.ok(Math.abs(dist() - 8) < 1e-6, "zoom stops at max distance");

		dom.fire("pointerup");
		dom.fire("pointermove", { movementX: 500, movementY: 0 });
		tick(0.4);
		assert.ok(Math.abs(Math.atan2(stage.camera.position.x - a.x, stage.camera.position.z - a.z) - Math.PI / 4) < 1e-6, "no turning without a drag");

		cleanup();
		dom.fire("pointerdown");
		dom.fire("pointermove", { movementX: 3000, movementY: 0 });
		tick(0.5);
		assert.ok(Math.abs(Math.atan2(stage.camera.position.x - a.x, stage.camera.position.z - a.z) - Math.PI / 4) < 1e-6, "no input after cleanup");
	} finally {
		dom.restore();
	}
});
