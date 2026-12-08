import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
	server: { middlewareMode: true },
	appType: "custom",
	logLevel: "error",
});
after(() => server.close());

const {
	ScreenExperiencePlayer,
	computeProgressState,
	filterScreenPhaseTracks,
	formatScreenText,
	holdScreenForHandoff,
	playScreenPreset,
	releaseHeldScreen,
	resolveScreenAssetUrl,
	resolveScreenPreset,
} = await server.ssrLoadModule("/src/client/managers/screens/ScreenExperiencePlayer.ts");

const {
	SCREEN_TEMPLATES,
	createScreenTemplate,
	getScreenTemplateName,
	isScreenTemplateId,
} = await server.ssrLoadModule("/src/client/ui/screens/ScreenTemplates.ts");

const {
	normalizeMapScreensConfig,
	normalizeScreenExperience,
} = await server.ssrLoadModule("/src/client/types/screenExperience.types.ts");

const {
	ScreenPresetValidationError,
	normalizeScreenPresetData,
} = await server.ssrLoadModule("/server/services/ScreenPresetService.ts");

/** Manual deterministic clock/scheduler host — runs completely without DOM or real timers. */
function fakeHost() {
	let now = 0;
	let timers = [];
	const host = {
		phases: [],
		phaseTracks: [],
		worlds: [],
		cleaned: [],
		now: () => now,
		runPhase(phase, tracks) {
			host.phases.push(phase.id);
			host.phaseTracks.push({ phaseId: phase.id, trackIds: tracks.map((t) => t.id) });
			return () => host.cleaned.push(phase.id);
		},
		applyWorld(world) {
			host.worlds.push({ ...world });
		},
		schedule(fn, ms) {
			const entry = { at: now + ms, fn, live: true };
			timers.push(entry);
			return () => {
				entry.live = false;
			};
		},
		tick(ms) {
			now += ms;
			for (;;) {
				const due = timers
					.filter((t) => t.live && t.at <= now)
					.sort((a, b) => a.at - b.at)[0];
				if (!due) break;
				due.live = false;
				due.fn();
			}
			timers = timers.filter((t) => t.live);
		},
		pendingTimers() {
			return timers.filter((t) => t.live).length;
		},
	};
	return host;
}

const makePhase = (id, advance, tracks = [], extra = {}) => ({
	id,
	name: id,
	advance,
	tracks,
	...extra,
});

const makeTrack = (id, moduleId, lane, extra = {}) => ({
	id,
	name: id,
	moduleId,
	lane,
	enabled: true,
	startTime: 0,
	duration: 500,
	params: {},
	keyframes: [],
	...extra,
});

// ---------------------------------------------------------------------------
// 1. Built-in templates ("template:<name>")
// ---------------------------------------------------------------------------

test("built-in templates include fade_to_black, loading_progress and light_wipe and survive normalization", () => {
	const ids = SCREEN_TEMPLATES.map((t) => t.id);
	assert.ok(ids.includes("fade_to_black"));
	assert.ok(ids.includes("loading_progress"));
	assert.ok(ids.includes("light_wipe"));

	for (const def of SCREEN_TEMPLATES) {
		assert.equal(isScreenTemplateId(def.presetId), true);
		assert.equal(getScreenTemplateName(def.presetId), def.id);

		const created = createScreenTemplate(def.presetId);
		assert.ok(created, `template ${def.presetId} must resolve`);
		assert.equal(created.kind, def.kind);

		const roundTrip = normalizeScreenExperience(JSON.parse(JSON.stringify(created)));
		assert.deepEqual(roundTrip, created, `${def.id} survives JSON round-trip normalization`);

		const mapCfg = normalizeMapScreensConfig({
			loadingPresetId: "template:loading_progress",
			transitionInPresetId: "template:fade_to_black",
			transitionOutPresetId: "template:light_wipe",
		});
		assert.equal(mapCfg.loadingPresetId, "template:loading_progress");
		assert.equal(mapCfg.transitionInPresetId, "template:fade_to_black");
		assert.equal(mapCfg.transitionOutPresetId, "template:light_wipe");
	}

	assert.equal(createScreenTemplate("template:fundido_a_negro")?.kind, "TRANSITION");
	assert.equal(createScreenTemplate("template:carga_progreso")?.kind, "LOADING");
	assert.equal(createScreenTemplate("template:barrido_transicion")?.kind, "TRANSITION");
	assert.equal(createScreenTemplate("template:does_not_exist"), null);
	assert.equal(isScreenTemplateId("preset-db-123"), false);
});

// ---------------------------------------------------------------------------
// 2. Phase timings & DeathExperiencePlayer composition
// ---------------------------------------------------------------------------

test("multi-phase transition advances via DeathExperiencePlayer, supports notify and cleans up in reverse", async () => {
	const host = fakeHost();
	let completedCount = 0;

	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 200,
			progressBinding: { enabled: false, mode: "none" },
			assets: {},
			basic: { tone: "neutral", palette: { accent: "#08d9ff", background: "#05070c" }, title: "", subtitle: "" },
			phases: [
				makePhase("intro", { kind: "time", durationMs: 250 }),
				makePhase("wait_sig", { kind: "signal", signal: "ready_go", timeoutMs: 2000 }),
				makePhase("outro", { kind: "time", durationMs: 150 }),
			],
		},
		{
			host,
			onComplete: () => {
				completedCount += 1;
			},
		},
	);

	const done = player.play({ autoDispose: false });
	assert.deepEqual(host.phases, ["intro"]);
	host.tick(249);
	assert.equal(player.currentPhase?.id, "intro");
	host.tick(1);
	assert.equal(player.currentPhase?.id, "wait_sig");

	player.notify({ kind: "signal", signal: "other" });
	assert.equal(player.currentPhase?.id, "wait_sig");
	player.notify({ kind: "signal", signal: "ready_go" });
	assert.equal(player.currentPhase?.id, "outro");

	host.tick(150);
	await done;
	assert.equal(player.isCompleted, true);
	assert.equal(completedCount, 1);

	player.dispose();
	assert.deepEqual(host.cleaned, ["outro", "wait_sig", "intro"], "phases cleaned in reverse order");
	assert.equal(host.pendingTimers(), 0);
});

test("failing phase does not block subsequent phases or completion", async () => {
	const host = fakeHost();
	host.runPhase = (phase) => {
		host.phases.push(phase.id);
		if (phase.id === "broken") throw new Error("phase boom");
	};
	const originalError = console.error;
	console.error = () => {};
	try {
		const player = new ScreenExperiencePlayer(
			{
				version: 1,
				kind: "TRANSITION",
				minDurationMs: 0,
				phases: [
					makePhase("broken", { kind: "time", durationMs: 50 }),
					makePhase("ok", { kind: "time", durationMs: 50 }),
				],
			},
			{ host },
		);
		const done = player.play();
		host.tick(50);
		assert.deepEqual(host.phases, ["broken", "ok"]);
		host.tick(50);
		await done;
		assert.equal(player.isCompleted, true);
		assert.equal(player.isDisposed, true);
	} finally {
		console.error = originalError;
	}
});

// ---------------------------------------------------------------------------
// 3. minDurationMs enforcement (transitions, loading, empty phases, dispose)
// ---------------------------------------------------------------------------

test("transition waits for minDurationMs when phases finish earlier", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 600,
			phases: [makePhase("fast", { kind: "time", durationMs: 200 })],
		},
		{ host },
	);

	const done = player.play({ autoDispose: false });
	host.tick(200);
	assert.equal(player.isCompleted, false, "must hold until minDurationMs is reached");
	assert.equal(player.getRemainingMinDurationMs(), 400);

	host.tick(399);
	assert.equal(player.isCompleted, false);

	host.tick(1);
	await done;
	assert.equal(player.isCompleted, true);
	assert.equal(player.getRemainingMinDurationMs(), 0);
	player.dispose();
});

test("transition completes immediately when phases already exceed minDurationMs", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 300,
			phases: [makePhase("long", { kind: "time", durationMs: 850 })],
		},
		{ host },
	);

	const done = player.play();
	host.tick(849);
	assert.equal(player.isCompleted, false);
	host.tick(1);
	await done;
	assert.equal(player.isCompleted, true);
	assert.equal(player.isDisposed, true);
});

test("transition with empty phases still respects minDurationMs", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 400,
			phases: [],
		},
		{ host },
	);

	const done = player.play();
	host.tick(399);
	assert.equal(player.isCompleted, false);
	host.tick(1);
	await done;
	assert.equal(player.isCompleted, true);
	assert.equal(player.isDisposed, true);
});

test("loading screen stays open past phase end until finish(), then enforces remaining minDurationMs", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 700,
			progressBinding: { enabled: true, mode: "bar", labelTemplate: "Cargando {map_name}... {percent}%", showPercent: true },
			phases: [makePhase("intro", { kind: "time", durationMs: 200 })],
		},
		{ host, context: { mapName: "Arena Neon" } },
	);

	player.start();
	host.tick(300);
	assert.equal(player.isCompleted, false, "loading screen must not auto-complete when intro phase ends");

	const finishing = player.finish();
	assert.equal(player.progressState.value, 1, "finish() snaps progress to 100%");
	assert.equal(player.progressState.percent, 100);
	assert.equal(player.isCompleted, false, "400ms of minDurationMs still remain");

	host.tick(399);
	assert.equal(player.isCompleted, false);

	host.tick(1);
	await finishing;
	assert.equal(player.isCompleted, true);
	assert.equal(player.isDisposed, true);
	assert.equal(host.pendingTimers(), 0);
});

test("loading screen whose load exceeds minDurationMs completes immediately on finish()", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 500,
			phases: [makePhase("intro", { kind: "time", durationMs: 200 })],
		},
		{ host },
	);

	player.start();
	host.tick(900);
	await player.finish();
	assert.equal(player.isCompleted, true);
	assert.equal(player.isDisposed, true);
});

test("early dispose() cancels timers and resolves pending completion promises cleanly", async () => {
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 5000,
			phases: [makePhase("slow", { kind: "time", durationMs: 5000 })],
		},
		{ host },
	);

	const waiting = player.play();
	host.tick(100);
	assert.ok(host.pendingTimers() > 0);

	player.dispose();
	await waiting; // must resolve and never hang
	assert.equal(player.isDisposed, true);
	assert.equal(host.pendingTimers(), 0);

	// Idempotent second dispose
	player.dispose();
	assert.equal(player.isDisposed, true);
});

// ---------------------------------------------------------------------------
// 4. Lane filtering without active Game
// ---------------------------------------------------------------------------

test("without active Game, only hud and audio tracks run; camera/world/character and world overrides are ignored", () => {
	const allTracks = [
		makeTrack("t_hud", "hud_visor_frame", "hud"),
		makeTrack("t_audio", "audio_tactical_pulse", "audio"),
		makeTrack("t_cam", "cam_orbit_360", "camera"),
		makeTrack("t_world", "fx_shockwave", "world"),
		makeTrack("t_char", "char_bullet_freeze", "character"),
		makeTrack("t_disabled", "hud_cyber_terminal", "hud", { enabled: false }),
	];

	assert.deepEqual(
		filterScreenPhaseTracks(allTracks, false).map((t) => t.id),
		["t_hud", "t_audio"],
	);
	assert.deepEqual(
		filterScreenPhaseTracks(allTracks, true).map((t) => t.id),
		["t_hud", "t_audio", "t_cam", "t_world", "t_char"],
	);
	assert.deepEqual(
		filterScreenPhaseTracks(allTracks, true, true).map((t) => t.id),
		["t_hud", "t_audio", "t_world", "t_char"],
		"reduceMotion drops camera tracks even when Game is active",
	);

	const hostNoGame = fakeHost();
	const playerNoGame = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 100,
			world: { timeScale: 0.25, desaturate: 0.8 },
			phases: [makePhase("p0", { kind: "time", durationMs: 100 }, allTracks)],
		},
		{ host: hostNoGame },
	);
	playerNoGame.start();
	assert.deepEqual(hostNoGame.phaseTracks[0].trackIds, ["t_hud", "t_audio"]);
	assert.deepEqual(hostNoGame.worlds, [], "world overrides ignored when no Game is active");
	playerNoGame.dispose();

	const hostWithGame = fakeHost();
	const playerWithGame = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 100,
			world: { timeScale: 0.5, desaturate: 0.4 },
			phases: [makePhase("p0", { kind: "time", durationMs: 100 }, allTracks)],
		},
		{ host: hostWithGame, game: { active: true } },
	);
	playerWithGame.start();
	assert.deepEqual(hostWithGame.phaseTracks[0].trackIds, ["t_hud", "t_audio", "t_cam", "t_world", "t_char"]);
	assert.equal(hostWithGame.worlds.at(-1).timeScale, 0.5);
	playerWithGame.dispose();
	assert.equal(hostWithGame.worlds.at(-1).timeScale, 1, "world restored on dispose");
});

// ---------------------------------------------------------------------------
// 5. Progress binding (determinate, indeterminate, clamping, token formatting)
// ---------------------------------------------------------------------------

test("progress binding handles indeterminate, determinate, clamping and token formatting", () => {
	const binding = {
		enabled: true,
		mode: "bar",
		labelTemplate: "Cargando {map_name}... {percent}%",
		showPercent: true,
		showStage: true,
	};
	const ctx = { mapName: "Estación Orbital", mode: "play", roomId: "orbital-1" };

	const indet = computeProgressState(binding, { progress: null, stage: "Descargando..." }, ctx);
	assert.equal(indet.indeterminate, true);
	assert.equal(indet.value, null);
	assert.equal(indet.percent, null);
	assert.equal(indet.label, "Cargando Estación Orbital...");
	assert.equal(indet.stage, "Descargando...");

	const mid = computeProgressState(binding, { progress: 0.426, stage: "Objetos (43/100)" }, ctx);
	assert.equal(mid.indeterminate, false);
	assert.equal(mid.value, 0.426);
	assert.equal(mid.percent, 43);
	assert.equal(mid.label, "Cargando Estación Orbital... 43%");

	assert.equal(computeProgressState(binding, { progress: -5 }, ctx).value, 0);
	assert.equal(computeProgressState(binding, { progress: 4.2 }, ctx).value, 1);

	assert.equal(formatScreenText("Mapa: {map_name} ({mode})", ctx), "Mapa: Estación Orbital (play)");

	const updates = [];
	const host = fakeHost();
	const player = new ScreenExperiencePlayer(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 0,
			progressBinding: binding,
			phases: [],
		},
		{
			host,
			context: ctx,
			onProgressChange: (state) => updates.push(state),
		},
	);
	player.start();
	assert.equal(player.progressState.indeterminate, true);

	player.setProgress({ progress: 0.25, stage: "Entorno" });
	player.setProgress(0.75);
	player.setProgress({ progress: null, stage: "Sincronizando" });
	player.setProgress({ progress: 1, stage: "Listo" });

	assert.deepEqual(
		updates.map((u) => u.percent),
		[25, 75, null, 100],
	);
	assert.equal(updates[1].stage, "Entorno", "numeric shorthand preserves previous stage");
	assert.equal(updates[2].indeterminate, true);
	player.dispose();
});

// ---------------------------------------------------------------------------
// 6. Asset URL resolution (/api/assets/:id/file vs ASSET_PUBLIC_BASE_URL)
// ---------------------------------------------------------------------------

test("resolveScreenAssetUrl uses ASSET_PUBLIC_BASE_URL when configured, otherwise /api/assets/:id/file", () => {
	const fallbackUrl = resolveScreenAssetUrl("asset_bg_01", { assetPublicBaseUrl: "" });
	assert.match(fallbackUrl, /\/api\/assets\/asset_bg_01\/file$/);

	const cdnUrl = resolveScreenAssetUrl("asset_bg_01", { assetPublicBaseUrl: "https://cdn.viper.io/media/" });
	assert.equal(cdnUrl, "https://cdn.viper.io/media/asset_bg_01");
});

// ---------------------------------------------------------------------------
// 7. Preset resolution & error fallback (never blocks game)
// ---------------------------------------------------------------------------

test("resolveScreenPreset resolves templates without API, loads API presets, and falls back to null on errors", async () => {
	let fetchCalls = 0;
	const warnOriginal = console.warn;
	const warnings = [];
	console.warn = (...args) => warnings.push(args.join(" "));

	try {
		// Template resolves locally without hitting API
		const tpl = await resolveScreenPreset("template:loading_progress", {
			fetchPreset: async () => {
				fetchCalls += 1;
				return null;
			},
		});
		assert.ok(tpl);
		assert.equal(tpl.kind, "LOADING");
		assert.equal(fetchCalls, 0);

		// Unknown template logs and returns null
		const missingTpl = await resolveScreenPreset("template:unknown_xyz");
		assert.equal(missingTpl, null);

		// API preset with direct data
		const fromData = await resolveScreenPreset("db-preset-1", {
			fetchPreset: async () => ({
				id: "db-preset-1",
				slug: "custom-load",
				name: "Custom Load",
				kind: "LOADING",
				data: {
					version: 1,
					kind: "LOADING",
					minDurationMs: 500,
					basic: { title: "MI MAPA" },
					phases: [makePhase("p1", { kind: "time", durationMs: 300 })],
				},
			}),
		});
		assert.ok(fromData);
		assert.equal(fromData.basic.title, "MI MAPA");
		assert.equal(fromData.minDurationMs, 500);

		// API preset with currentVersion.data
		const fromVersion = await resolveScreenPreset("db-preset-2", {
			fetchPreset: async () => ({
				id: "db-preset-2",
				currentVersion: {
					data: {
						version: 1,
						kind: "TRANSITION",
						minDurationMs: 350,
						phases: [],
					},
				},
			}),
		});
		assert.ok(fromVersion);
		assert.equal(fromVersion.kind, "TRANSITION");
		assert.equal(fromVersion.minDurationMs, 350);

		// Network error never throws — returns null
		const failed = await resolveScreenPreset("broken-preset", {
			fetchPreset: async () => {
				throw new Error("503 service unavailable");
			},
		});
		assert.equal(failed, null);

		// playScreenPreset on broken preset resolves to null without blocking
		const played = await playScreenPreset("broken-preset", {
			fetchPreset: async () => {
				throw new Error("offline");
			},
		});
		assert.equal(played, null);
		assert.ok(warnings.length >= 3, "fallback warnings were logged");
	} finally {
		console.warn = warnOriginal;
	}
});

// ---------------------------------------------------------------------------
// 8. Viper Motion integration (normalization, server validation, minDuration, handoff)
// ---------------------------------------------------------------------------

function makeValidMotion(compatibleTypes, extra = {}) {
	return {
		schemaVersion: 1,
		name: "Pantalla Motion",
		compatibleTypes,
		durationMs: 3000,
		layers: [
			{ id: "title", type: "title", content: "{map_name}", x: 50, y: 40 },
			...(compatibleTypes.includes("loading")
				? [{ id: "bar", type: "progress_bar", x: 50, y: 60, width: 40, height: 3 }]
				: []),
		],
		timeline: [
			{ target: "title", phase: "enter", at: 0, duration: 800, properties: { opacity: [0, 1] }, ease: "outCubic" },
			{ target: "title", phase: "exit", at: 0, duration: 400, properties: { opacity: [1, 0] }, ease: "inQuad" },
		],
		...extra,
	};
}

test("normalizeScreenExperience keeps valid loading motion, drops death-only and invalid motion without throwing", () => {
	const warnOriginal = console.warn;
	const warnings = [];
	console.warn = (...args) => warnings.push(args);

	try {
		const validLoadingMotion = makeValidMotion(["loading"]);
		const normalizedValid = normalizeScreenExperience({
			version: 1,
			kind: "LOADING",
			minDurationMs: 600,
			motion: validLoadingMotion,
			phases: [],
		});
		assert.deepEqual(normalizedValid.motion, validLoadingMotion);
		assert.equal(warnings.length, 0);

		const deathOnlyMotion = makeValidMotion(["death"]);
		const normalizedDeathOnly = normalizeScreenExperience({
			version: 1,
			kind: "LOADING",
			minDurationMs: 600,
			motion: deathOnlyMotion,
			phases: [],
		});
		assert.equal("motion" in normalizedDeathOnly, false);
		assert.equal(warnings.length, 1);

		const normalizedInvalid = normalizeScreenExperience({
			version: 1,
			kind: "TRANSITION",
			minDurationMs: 400,
			motion: { schemaVersion: 99, name: "", compatibleTypes: ["transition"], layers: "bad", timeline: [] },
			phases: [],
		});
		assert.equal("motion" in normalizedInvalid, false);
		assert.equal(warnings.length, 2);
	} finally {
		console.warn = warnOriginal;
	}
});

test("preset without motion normalizes identically to existing template output", () => {
	const template = createScreenTemplate("template:loading_progress");
	assert.ok(template);
	const normalized = normalizeScreenExperience(JSON.parse(JSON.stringify(template)));
	assert.equal("motion" in normalized, false);
	assert.deepEqual(normalized, template);
});

test("server normalizeScreenPresetData validates Viper Motion by kind and rejects death-only / action_button with 400", () => {
	const validLoadingMotion = makeValidMotion(["loading"]);
	const accepted = normalizeScreenPresetData(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 600,
			motion: validLoadingMotion,
			phases: [],
		},
		"LOADING",
	);
	assert.deepEqual(accepted.motion, validLoadingMotion);

	// Without motion, result omits motion property
	const withoutMotion = normalizeScreenPresetData(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 600,
			phases: [],
		},
		"LOADING",
	);
	assert.equal("motion" in withoutMotion, false);

	// action_button rejected with 400 on LOADING
	const withActionButton = makeValidMotion(["loading"], {
		layers: [
			{ id: "title", type: "title", content: "{map_name}" },
			{ id: "btn", type: "action_button", content: "Reintentar", action: "respawn" },
		],
	});
	assert.throws(
		() =>
			normalizeScreenPresetData(
				{ version: 1, kind: "LOADING", motion: withActionButton, phases: [] },
				"LOADING",
			),
		(err) => err instanceof ScreenPresetValidationError && err.status === 400,
	);

	// death-only composition rejected with 400 on TRANSITION
	const deathOnly = makeValidMotion(["death"]);
	assert.throws(
		() =>
			normalizeScreenPresetData(
				{ version: 1, kind: "TRANSITION", motion: deathOnly, phases: [] },
				"TRANSITION",
			),
		(err) => err instanceof ScreenPresetValidationError && err.status === 400,
	);
});

test("transition_out with motion extends effective minDurationMs to enter phase duration; loading and transition_in keep minDurationMs", () => {
	const transitionMotion = makeValidMotion(["transition"], {
		timeline: [
			{ target: "title", phase: "enter", at: 100, duration: 900, properties: { opacity: [0, 1] } },
			{ target: "title", phase: "exit", at: 0, duration: 300, properties: { opacity: [1, 0] } },
		],
	});
	const loadingMotion = makeValidMotion(["loading"], {
		timeline: [
			{ target: "title", phase: "enter", at: 100, duration: 900, properties: { opacity: [0, 1] } },
		],
	});

	const outPlayer = new ScreenExperiencePlayer(
		{ version: 1, kind: "TRANSITION", minDurationMs: 400, motion: transitionMotion, phases: [] },
		{ role: "transition_out", host: fakeHost() },
	);
	assert.equal(outPlayer.getRemainingMinDurationMs(), 1000);
	outPlayer.dispose();

	const inPlayer = new ScreenExperiencePlayer(
		{ version: 1, kind: "TRANSITION", minDurationMs: 400, motion: transitionMotion, phases: [] },
		{ role: "transition_in", host: fakeHost() },
	);
	assert.equal(inPlayer.getRemainingMinDurationMs(), 400);
	inPlayer.dispose();

	const loadPlayer = new ScreenExperiencePlayer(
		{ version: 1, kind: "LOADING", minDurationMs: 500, motion: loadingMotion, phases: [] },
		{ role: "loading", host: fakeHost() },
	);
	assert.equal(loadPlayer.getRemainingMinDurationMs(), 500);
	loadPlayer.dispose();
});

test("holdScreenForHandoff and releaseHeldScreen are idempotent and dispose previous held screen on replacement", async () => {
	const events = [];
	const makeDouble = (name) => ({
		async detachForMotionExit() {
			events.push(`${name}:exit`);
		},
		dispose() {
			events.push(`${name}:dispose`);
		},
	});

	// Clean any leftover state first
	await releaseHeldScreen({ withExit: false });

	const first = makeDouble("first");
	const second = makeDouble("second");

	holdScreenForHandoff(first, 60_000);
	holdScreenForHandoff(second, 60_000);
	assert.deepEqual(events, ["first:dispose"], "holding a second player disposes the first immediately");

	await releaseHeldScreen({ withExit: true });
	assert.deepEqual(events, ["first:dispose", "second:exit", "second:dispose"]);

	// Releasing a second time is a safe no-op
	await releaseHeldScreen({ withExit: true });
	await releaseHeldScreen({ withExit: false });
	assert.deepEqual(events, ["first:dispose", "second:exit", "second:dispose"]);

	// Release without exit skips detachForMotionExit
	const third = makeDouble("third");
	holdScreenForHandoff(third, 60_000);
	await releaseHeldScreen({ withExit: false });
	assert.deepEqual(events, ["first:dispose", "second:exit", "second:dispose", "third:dispose"]);
});
