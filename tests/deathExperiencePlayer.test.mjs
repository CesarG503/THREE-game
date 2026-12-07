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

const { DeathExperiencePlayer, experienceNeedsPlayer } = await server.ssrLoadModule("/src/client/managers/death/DeathExperiencePlayer.ts");
const { createCharacterRig, DeathCameraTakeover, GameDeathStage } = await server.ssrLoadModule("/src/client/managers/death/GameDeathStage.ts");

/** Manual clock: schedule() queues callbacks, tick(ms) runs the due ones. */
function fakeHost() {
	let now = 0;
	let timers = [];
	const host = {
		phases: [],
		worlds: [],
		cleaned: [],
		runPhase(phase) {
			host.phases.push(phase.id);
			return () => host.cleaned.push(phase.id);
		},
		applyWorld(world) {
			host.worlds.push({ ...world });
		},
		schedule(fn, ms) {
			const t = { at: now + ms, fn, live: true };
			timers.push(t);
			return () => { t.live = false; };
		},
		tick(ms) {
			now += ms;
			for (;;) {
				const due = timers.filter((t) => t.live && t.at <= now).sort((a, b) => a.at - b.at)[0];
				if (!due) break;
				due.live = false;
				due.fn();
			}
			timers = timers.filter((t) => t.live);
		},
	};
	return host;
}

const world = { timeScale: 1, desaturate: 0, freezeMs: 0 };
const phase = (id, advance, extra = {}) => ({ id, name: id, advance, tracks: [], ...extra });
const exp = (phases, w = world) => ({ version: 3, basic: {}, phases, world: w, actions: [] });

test("time phases advance on their own; respawn_delay uses the mode delay", () => {
	const host = fakeHost();
	const p = new DeathExperiencePlayer(exp([
		phase("impact", { kind: "time", durationMs: 300 }),
		phase("recap", { kind: "time", durationMs: "respawn_delay" }),
	]), host, { respawnDelayMs: 2000 });
	p.start();
	assert.deepEqual(host.phases, ["impact"]);
	host.tick(299);
	assert.equal(p.currentPhase.id, "impact");
	host.tick(1);
	assert.equal(p.currentPhase.id, "recap");
	host.tick(1999);
	assert.equal(p.isFinished, false);
	host.tick(1);
	assert.equal(p.isFinished, true, "finished holds until stop()");
});

test("input, signal and data rules wait for their event; timeouts still advance", () => {
	const host = fakeHost();
	const p = new DeathExperiencePlayer(exp([
		phase("wait_kill", { kind: "data", field: "verified_kill", timeoutMs: 1000 }),
		phase("wait_signal", { kind: "signal", signal: "boss_laugh" }),
		phase("wait_button", { kind: "input", action: "spectate_killer", timeoutMs: 5000 }),
		phase("end", { kind: "time", durationMs: 100 }),
	]), host, { respawnDelayMs: 0 });
	p.start();
	p.notify({ kind: "data", field: "verified_kill" });
	assert.equal(p.currentPhase.id, "wait_signal");
	p.notify({ kind: "signal", signal: "other" });
	host.tick(60_000);
	assert.equal(p.currentPhase.id, "wait_signal", "a signal phase without timeout waits");
	p.notify({ kind: "signal", signal: "boss_laugh" });
	p.notify({ kind: "input", action: "respawn" });
	assert.equal(p.currentPhase.id, "wait_button", "wrong action is ignored");
	host.tick(5000);
	assert.equal(p.currentPhase.id, "end", "input timeout advances");
});

test("data that arrives before its phase starts is not lost", () => {
	const host = fakeHost();
	const p = new DeathExperiencePlayer(exp([
		phase("intro", { kind: "time", durationMs: 500 }),
		phase("card", { kind: "data", field: "verified_kill", timeoutMs: 3000 }),
		phase("end", { kind: "time", durationMs: 100 }),
	]), host, { respawnDelayMs: 0 });
	p.start();
	p.notify({ kind: "data", field: "verified_kill" }); // server answered during the intro
	host.tick(500);
	assert.equal(p.currentPhase.id, "end");
});

test("world: freeze first, then slow motion; phase overrides; stop restores", () => {
	const host = fakeHost();
	const p = new DeathExperiencePlayer(exp([
		phase("impact", { kind: "time", durationMs: 1000 }),
		phase("calm", { kind: "time", durationMs: 1000 }, { world: { timeScale: 1, desaturate: 0.2 } }),
	], { timeScale: 0.3, desaturate: 0.9, freezeMs: 200 }), host, { respawnDelayMs: 0 });
	p.start();
	assert.deepEqual(host.worlds.at(-1), { timeScale: 0, desaturate: 0.9, freezeMs: 200 });
	host.tick(200);
	assert.equal(host.worlds.at(-1).timeScale, 0.3);
	host.tick(800);
	assert.deepEqual(host.worlds.at(-1), { timeScale: 1, desaturate: 0.2, freezeMs: 200 });
	p.stop();
	assert.deepEqual(host.worlds.at(-1), { timeScale: 1, desaturate: 0, freezeMs: 0 });
	assert.deepEqual(host.cleaned, ["calm", "impact"], "phases are cleaned up in reverse order");
	host.tick(10_000);
	assert.equal(host.phases.length, 2, "nothing runs after stop()");
});

test("reduce motion keeps desaturation but drops slow motion and freeze", () => {
	const host = fakeHost();
	const p = new DeathExperiencePlayer(exp([phase("a", { kind: "time", durationMs: 100 })], { timeScale: 0.2, desaturate: 1, freezeMs: 500 }), host, { respawnDelayMs: 0, reduceMotion: true });
	p.start();
	assert.deepEqual(host.worlds, [{ timeScale: 1, desaturate: 1, freezeMs: 0 }]);
});

test("a failing phase does not block the experience", () => {
	const host = fakeHost();
	host.runPhase = (ph) => { host.phases.push(ph.id); if (ph.id === "bad") throw new Error("boom"); };
	const original = console.error;
	console.error = () => {};
	const p = new DeathExperiencePlayer(exp([phase("bad", { kind: "time", durationMs: 10 }), phase("ok", { kind: "time", durationMs: 10 })]), host, { respawnDelayMs: 0 });
	p.start();
	host.tick(10);
	console.error = original;
	assert.deepEqual(host.phases, ["bad", "ok"]);
});

test("experienceNeedsPlayer: only when something besides the HUD happens", () => {
	assert.equal(experienceNeedsPlayer(undefined), false);
	assert.equal(experienceNeedsPlayer(exp([phase("recap", { kind: "input", action: "respawn" })])), false, "plain migrated configs keep the old path");
	assert.equal(experienceNeedsPlayer(exp([phase("recap", { kind: "time", durationMs: 1 })], { ...world, desaturate: 0.5 })), true);
	assert.equal(experienceNeedsPlayer(exp([phase("p", { kind: "time", durationMs: 1 }, { tracks: [{ enabled: true }] })])), true);
});

test("game stage: anchored at the death point; rig falls and stands back up", () => {
	const model = new THREE.Group();
	const body = new THREE.Group();
	body.rotation.set(0.1, 0.2, 0);
	model.add(body);
	const rig = createCharacterRig(model);
	rig.setPose(1);
	assert.ok(body.rotation.x < -1.4, "lying on the ground");
	rig.setPose(0);
	assert.deepEqual([body.rotation.x, body.rotation.y], [0.1, 0.2]);

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const stage = new GameDeathStage({ scene, camera, anchor: new THREE.Vector3(5, 2, 7), model });
	assert.deepEqual(stage.cameraTarget.toArray(), [5, 3, 7]);
	assert.ok(stage.fx.shockwave);
	const before = scene.children.length;
	const despawn = stage.spawnTemp(new THREE.Object3D());
	assert.equal(scene.children.length, before + 1);
	despawn();
	stage.dispose();
	assert.equal(scene.children.length, 0, "everything the stage added is gone");
});

test("camera takeover gives the exact camera back", () => {
	const camera = new THREE.PerspectiveCamera(70);
	camera.position.set(1, 2, 3);
	camera.lookAt(0, 0, 0);
	const q = camera.quaternion.clone();
	const takeover = new DeathCameraTakeover(camera);
	takeover.activate();
	camera.position.set(9, 9, 9);
	camera.fov = 30;
	camera.rotation.z = 0.5;
	takeover.release();
	assert.deepEqual(camera.position.toArray(), [1, 2, 3]);
	assert.equal(camera.fov, 70);
	assert.ok(camera.quaternion.equals(q));
	assert.equal(takeover.active, false);
});

test("game stage camera collision: stops in front of walls, free when nothing is hit", () => {
	const hits = [];
	const stage = new GameDeathStage({
		scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), anchor: new THREE.Vector3(),
		raycast: (origin, dir, max) => { hits.push(max); return dir.x > 0 ? 1.5 : null; },
	});
	const from = new THREE.Vector3(0, 1, 0);
	assert.equal(stage.clipCamera(from, new THREE.Vector3(4, 1, 0)), 1.5, "wall at 1.5 m on +x");
	assert.equal(stage.clipCamera(from, new THREE.Vector3(-4, 1, 0)), 4, "open space");
	stage.dispose();
});

test("GameDeathStage.clipCamera se detiene ante un objeto visual del mapa sin colisión", () => {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), new THREE.MeshBasicMaterial());
	wall.position.set(0, 1, 2);
	wall.userData.isMapObject = true;
	scene.add(wall);
	wall.updateMatrixWorld(true);
	const stage = new GameDeathStage({ scene, camera, anchor: new THREE.Vector3(0, 0, 0) });
	const from = new THREE.Vector3(0, 1, 0);
	const free = stage.clipCamera(from, new THREE.Vector3(0, 1, 5));
	assert.ok(free > 1.7 && free < 2, `esperaba ~1.9, obtuve ${free}`);
	const clear = stage.clipCamera(from, new THREE.Vector3(0, 1, -5));
	assert.equal(clear, 5);
	stage.dispose();
});
