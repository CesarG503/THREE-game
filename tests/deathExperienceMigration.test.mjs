import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
	server: { middlewareMode: true },
	appType: "custom",
	logLevel: "error",
});
after(() => server.close());

const types = await server.ssrLoadModule("/src/client/types/experienceMode.types.ts");
const v3 = await server.ssrLoadModule("/src/client/types/deathExperience.types.ts");
const { DeathManager } = await server.ssrLoadModule("/src/client/managers/DeathManager.ts");

const { migrateDeathScreenConfig, normalizeDeathScreenElements, evaluateDynamicTokens, entryAnimationToKeyframes } = types;

test("legacy v1 config migrates to v3 and migration is idempotent", () => {
	const legacy = { title: "WASTED", message: "x", buttons: [{ id: "b1", label: "Otra vez", action: "respawn", isPrimary: true }] };
	const once = migrateDeathScreenConfig(legacy, { id: "mode_survival" });
	assert.equal(once.version, 3);
	assert.equal(once.experience.version, 3);
	assert.equal(once.experience.basic.title, "WASTED");
	assert.deepEqual(once.experience.actions, [{ id: "b1", label: "Otra vez", action: "respawn", isPrimary: true }]);
	assert.deepEqual(once.experience.phases.map((p) => p.id), ["recap"]);
	assert.deepEqual(once.experience.phases[0].advance, { kind: "time", durationMs: "respawn_delay" });
	assert.ok(once.elements.length > 0, "legacy fields still produce elements for the current runtime");

	const json = (v) => JSON.parse(JSON.stringify(v));
	const twice = migrateDeathScreenConfig(json(once), { id: "mode_survival" });
	assert.deepEqual(json(twice), json(once), "saving and loading again changes nothing");
});

test("v2 slow motion / freeze / desaturation become world settings and an impact phase", () => {
	const screen = migrateDeathScreenConfig({
		version: 2,
		elements: [{ id: "t", type: "title", x: 50, y: 20, width: 40, height: 10 }],
		transitions: { duration: 0.55, slowMotion: true, freezeDuration: 0.3 },
		background: { type: "color", color: "#000", desaturation: 80 },
		rewards: { enabled: true, rows: [{ id: "r1", type: "stat", label: "XP", dataKey: "xpGained" }, { id: "r2", type: "stat", label: "?", dataKey: "evil" }] },
		animations: { preset: "arcade" },
	}, { id: "m", respawnDelayBehavior: "button" });
	const exp = screen.experience;
	assert.deepEqual(exp.world, { timeScale: 0.35, desaturate: 0.8, freezeMs: 300 });
	assert.deepEqual(exp.phases.map((p) => [p.id, p.advance]), [
		["impact", { kind: "time", durationMs: 550 }],
		["recap", { kind: "input", action: "respawn" }],
	]);
	assert.deepEqual(exp.basic.stats, ["xpGained"]);
	assert.equal(exp.basic.tone, "playful");
	assert.equal(exp.basic.showKiller, false, "no visible killer_info element");
});

test("a stored v3 experience is kept but bounded", () => {
	const evil = {
		version: 3,
		basic: { title: "x".repeat(500), palette: { accent: "red;background:url(x)", background: "#101010" }, stats: ["score", "nope"], tone: "nope" },
		world: { timeScale: 9, desaturate: -1, freezeMs: 1e9 },
		actions: [{ id: "a", label: "<b>Go</b>", action: "spectate_killer" }, { id: "b", action: "rm -rf" }],
		phases: [
			{ id: "p1", advance: { kind: "data", field: "verified_kill" }, tracks: [
				{ moduleId: "cam_orbit_360", params: { radius: 3, __proto__: { polluted: 1 }, fn: () => 1, nested: { a: 1 } }, keyframes: [
					{ time: 0, property: "camera.__proto__.x", value: 1 },
					{ time: 10, property: "camera.fov", value: 40, easing: "outCubic" },
				] },
				{ moduleId: "javascript:alert(1)" },
			] },
			{ id: "p1", advance: { kind: "signal", signal: "" } },
			...Array.from({ length: 20 }, (_, i) => ({ id: `x${i}` })),
		],
	};
	const exp = migrateDeathScreenConfig({ version: 3, elements: [], experience: evil }).experience;
	assert.equal(exp.basic.title.length, 48);
	assert.equal(exp.basic.palette.accent, "#ff3b47", "unsafe color falls back to the screen accent");
	assert.equal(exp.basic.palette.background, "#101010");
	assert.deepEqual(exp.basic.stats, ["score"]);
	assert.equal(exp.basic.tone, "neutral");
	assert.deepEqual(exp.world, { timeScale: 1, desaturate: 0, freezeMs: 5000 });
	assert.deepEqual(exp.actions.map((a) => [a.label, a.action]), [["<b>Go</b>", "spectate_killer"], ["Aceptar", "respawn"]], "labels are rendered with textContent; unknown actions become respawn");
	assert.equal(exp.phases.length, v3.DEATH_EXPERIENCE_LIMITS.maxPhases);
	assert.deepEqual(exp.phases[0].advance, { kind: "data", field: "verified_kill", timeoutMs: 1000 }, "data phases always time out");
	assert.deepEqual(exp.phases[1].advance, { kind: "time", durationMs: 1000 }, "empty signal falls back to time");
	assert.equal(exp.phases[1].id, "p1_1", "duplicate ids are made unique");
	const [track] = exp.phases[0].tracks;
	assert.equal(exp.phases[0].tracks.length, 1, "invalid module id dropped");
	assert.deepEqual(track.params, { radius: 3 });
	assert.deepEqual(track.keyframes, [{ time: 10, property: "camera.fov", value: 40, easing: "outCubic" }]);
	assert.equal({}.polluted, undefined);
});

test("normalizeDeathScreenElements keeps fade_out, intensity, cubicBezier and keyframes", () => {
	const [el] = normalizeDeathScreenElements([{
		id: "e", type: "text", x: 1, y: 1, width: 10, height: 10,
		animation: { type: "fade_out", intensity: 0.4, easing: "cubicBezier", duration: 200 },
		keyframes: [{ time: 100, property: "opacity", value: 0.5, bezierCurve: [0.1, 0.2, 0.3, 0.4], x: 3, onload: "alert(1)" }, { time: "x" }],
	}]);
	assert.equal(el.animation.type, "fade_out");
	assert.equal(el.animation.intensity, 0.4);
	assert.equal(el.animation.easing, "cubicBezier");
	assert.deepEqual(el.keyframes, [{ time: 100, property: "opacity", value: 0.5, bezierCurve: [0.1, 0.2, 0.3, 0.4], x: 3 }]);
});

test("tokens only read declared context fields", () => {
	const state = { cause: "damage", victimName: "FLAT", killerClan: "FLAT", context: { cause: "damage", killerClan: "APEX", isHeadshot: true } };
	assert.equal(evaluateDynamicTokens("{killer_clan} {victim_name} {headshot}", state), "APEX Jugador SÍ");
});

test("entry animation presets convert to keyframes on one timeline", () => {
	assert.deepEqual(entryAnimationToKeyframes({ type: "slide_up", delay: 100, duration: 300, intensity: 0.5 }), [
		{ time: 100, easing: "linear", opacity: 0, y: 2 },
		{ time: 400, easing: "easeOutCubic", opacity: 1, y: 0 },
	]);
	assert.deepEqual(entryAnimationToKeyframes({ type: "none" }), []);
	assert.equal(entryAnimationToKeyframes(undefined).length, 0);
	assert.equal(entryAnimationToKeyframes({ type: "pop" }, { duration: 500 })[1].time, 500);
});

test("switch_loadout and report emit logic signals and keep the screen", () => {
	const signals = [];
	const game = {
		character: { on() {}, emit() {} },
		gameConfig: { sequences: [] },
		emitSignal: (s) => signals.push(s),
	};
	const dm = new DeathManager(game);
	let hidden = false;
	dm.deathScreen.hide = () => { hidden = true; };
	dm.handleDeathAction("switch_loadout");
	dm.handleDeathAction("report");
	assert.deepEqual(signals, ["death_switch_loadout", "death_report"]);
	assert.equal(hidden, false);
	dm.destroy();
});
