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
	ScreenExperienceStore,
	formatBezierEasing,
	normalizeScreenPresetSavePayload,
	parseBezierEasing,
} = await server.ssrLoadModule("/src/client/ui/screens/ScreenExperienceStore.ts");

const { inferScreenAssetKind } = await server.ssrLoadModule("/src/client/ui/screens/ScreenBasicPanel.ts");

const { createScreenTemplate } = await server.ssrLoadModule("/src/client/ui/screens/ScreenTemplates.ts");

const { DeathExperienceStore } = await server.ssrLoadModule("/src/client/ui/deathEditor/DeathExperienceStore.ts");

const {
	normalizeMapScreensConfig,
	normalizeScreenExperience,
} = await server.ssrLoadModule("/src/client/types/screenExperience.types.ts");

// ---------------------------------------------------------------------------
// 1. Composition with DeathExperienceStore & initial loading
// ---------------------------------------------------------------------------

test("ScreenExperienceStore composes DeathExperienceStore and normalizes untrusted initial input", () => {
	const store = new ScreenExperienceStore(
		{
			version: 99,
			kind: "loading",
			minDurationMs: 999_999,
			basic: {
				tone: "invalid_tone",
				palette: { accent: "javascript:alert(1)", background: "#112233" },
				title: "  BIENVENIDO\u0000  ",
				subtitle: "Cargando...",
			},
			assets: {
				backgroundImageAssetId: "asset_bg_01",
				backgroundVideoAssetId: "../evil/path",
			},
			phases: [],
		},
		{ name: "  Mi Carga  " },
	);

	assert.ok(store.deathStore instanceof DeathExperienceStore, "exposes composed DeathExperienceStore");
	assert.equal(store.kind, "LOADING");
	assert.equal(store.minDurationMs, 60_000, "minDurationMs clamped to max");
	assert.equal(store.experience.basic.tone, "neutral");
	assert.equal(store.experience.basic.palette.accent, "#00d2ff", "unsafe accent falls back");
	assert.equal(store.experience.basic.palette.background, "#112233");
	assert.equal(store.experience.basic.title, "BIENVENIDO");
	assert.equal(store.experience.assets.backgroundImageAssetId, "asset_bg_01");
	assert.equal(store.experience.assets.backgroundVideoAssetId, undefined, "invalid asset id dropped");
	assert.equal(store.dirty, false);
	assert.equal(store.saveState, "saved");
	assert.equal(store.name, "Mi Carga");
});

// ---------------------------------------------------------------------------
// 2. Basic editing, empty strings, transparent background, assets & undo/redo
// ---------------------------------------------------------------------------

test("basic edits update experience immediately and undo/redo restores all screen fields atomically", () => {
	let changes = 0;
	const store = new ScreenExperienceStore(undefined, {
		maxHistory: 3,
		onChange: () => {
			changes += 1;
		},
	});

	store.setTexts({ title: "  ARENA NEÓN\u0000  ", subtitle: "Sincronizando..." });
	assert.equal(store.experience.basic.title, "ARENA NEÓN");
	assert.equal(store.experience.basic.subtitle, "Sincronizando...");
	assert.equal(store.dirty, true);
	assert.equal(store.saveState, "modified");

	// Empty title/subtitle are allowed for transitions
	store.setTexts({ title: "", subtitle: "" });
	assert.equal(store.experience.basic.title, "");
	assert.equal(store.experience.basic.subtitle, "");

	// Palette supports transparent and ignores invalid colors
	store.setPalette({ accent: "#10b981", background: "transparent" });
	assert.equal(store.experience.basic.palette.accent, "#10b981");
	assert.equal(store.experience.basic.palette.background, "transparent");
	store.setPalette({ accent: "not-a-color" });
	assert.equal(store.experience.basic.palette.accent, "#10b981");

	// Assets, progress binding, minDurationMs, kind
	store.setAssets({
		backgroundImageAssetId: "img_01",
		backgroundVideoAssetId: "vid_02",
		musicAssetId: "snd_03",
	});
	assert.equal(store.assets.backgroundImageAssetId, "img_01");
	assert.equal(store.assets.backgroundVideoAssetId, "vid_02");
	assert.equal(store.assets.musicAssetId, "snd_03");

	store.setAssets({ backgroundVideoAssetId: null });
	assert.equal(store.assets.backgroundVideoAssetId, undefined);
	assert.equal(store.assets.backgroundImageAssetId, "img_01");

	store.setMinDurationMs(1250);
	store.setProgressBinding({ enabled: true, mode: "radial", labelTemplate: "Cargando {percent}%", showStage: false });
	assert.equal(store.minDurationMs, 1250);
	assert.equal(store.progressBinding.mode, "radial");
	assert.equal(store.progressBinding.showStage, false);

	// Undo steps (maxHistory: 3)
	assert.ok(store.undo());
	assert.equal(store.progressBinding.mode, "bar", "undo restores progressBinding");
	assert.ok(store.undo());
	assert.equal(store.minDurationMs, 600, "undo restores minDurationMs");
	assert.ok(store.undo());
	assert.equal(store.assets.backgroundVideoAssetId, "vid_02", "undo restores cleared asset");
	assert.equal(store.undo(), false, "history capped at maxHistory");

	assert.ok(store.redo());
	assert.equal(store.assets.backgroundVideoAssetId, undefined);
	assert.ok(changes > 0);
});

test("switching kind adjusts default progressBinding and is undoable", () => {
	const store = new ScreenExperienceStore(createScreenTemplate("template:loading_progress"));
	assert.equal(store.kind, "LOADING");
	assert.equal(store.progressBinding.enabled, true);

	store.setKind("TRANSITION");
	assert.equal(store.kind, "TRANSITION");
	assert.equal(store.progressBinding.enabled, false);
	assert.equal(store.progressBinding.mode, "none");
	assert.equal(store.metadataChanged, true);

	assert.ok(store.undo());
	assert.equal(store.kind, "LOADING");
	assert.equal(store.progressBinding.enabled, true);
});

// ---------------------------------------------------------------------------
// 3. Phases, tracks, transition lane mapping & Bézier easing curves
// ---------------------------------------------------------------------------

test("phases, tracks and Bézier easing reuse DeathExperienceStore and map transitions to hud lane", () => {
	const store = new ScreenExperienceStore();
	const firstPhaseId = store.phases[0].id;

	const secondPhaseId = store.addPhase(firstPhaseId);
	assert.ok(secondPhaseId);
	store.updatePhase(secondPhaseId, { name: "Salida", advance: { kind: "time", durationMs: 500 } });
	assert.equal(store.phase(secondPhaseId).name, "Salida");

	// Transition category module (like tr_light_wipe) lands on "hud" lane so it runs without active Game
	const wipeTrackId = store.addTrack(firstPhaseId, {
		id: "tr_light_wipe",
		name: "Barrido de luz",
		category: "transition",
		defaultParams: { color: "#08d9ff", duration: 650 },
	});
	assert.ok(wipeTrackId);
	const wipeTrack = store.track(firstPhaseId, wipeTrackId);
	assert.equal(wipeTrack.lane, "hud", "transition track must use hud lane");
	assert.equal(wipeTrack.duration, 650);

	// Keyframes + StudioGraphEditor bezier curve
	store.updateTrack(firstPhaseId, wipeTrackId, {
		keyframes: [
			{ time: 0, property: "opacity", value: 0, easing: "linear" },
			{ time: 650, property: "opacity", value: 1, easing: "linear" },
		],
	});

	const bezierStr = formatBezierEasing([0.34, 1.56, 0.64, 1]);
	assert.equal(bezierStr, "cubicBezier(0.34, 1.56, 0.64, 1)");
	assert.deepEqual(parseBezierEasing(bezierStr), [0.34, 1.56, 0.64, 1]);

	store.setTrackEasing(firstPhaseId, wipeTrackId, bezierStr);
	const updatedTrack = store.track(firstPhaseId, wipeTrackId);
	assert.equal(updatedTrack.params.ease, bezierStr);
	assert.equal(updatedTrack.keyframes[1].easing, bezierStr);

	// Invalid easing is ignored
	store.setTrackEasing(firstPhaseId, wipeTrackId, "javascript:alert(1)");
	assert.equal(store.track(firstPhaseId, wipeTrackId).params.ease, bezierStr);

	// Undo restores previous keyframes/ease
	assert.ok(store.undo());
	assert.equal(store.track(firstPhaseId, wipeTrackId).keyframes[1].easing, "linear");
});

// ---------------------------------------------------------------------------
// 4. Read-only templates & duplicateAsPreset
// ---------------------------------------------------------------------------

test("built-in templates are read-only until duplicated as a preset", async () => {
	let persistCalls = 0;
	const store = new ScreenExperienceStore(createScreenTemplate("template:fade_to_black"), {
		presetId: "template:fade_to_black",
		name: "Fundido a negro",
		isTemplate: true,
		persist: async () => {
			persistCalls += 1;
			return { id: "should-not-happen", version: 1 };
		},
	});

	assert.equal(store.isTemplate, true);
	assert.equal(store.readOnly, true);

	// Mutations are blocked while read-only
	store.setTexts({ title: "NO CAMBIA" });
	store.setMinDurationMs(9999);
	assert.equal(store.experience.basic.title, "");
	assert.equal(store.minDurationMs, 450);

	// Save is rejected without calling persist
	const origError = console.error;
	console.error = () => {};
	try {
		await store.save();
	} finally {
		console.error = origError;
	}
	assert.equal(persistCalls, 0);
	assert.equal(store.saveState, "error");
	assert.match(store.saveError, /solo lectura/i);
	assert.equal(store.dirty, false);

	// Duplicating as preset unlocks editing and saving
	store.duplicateAsPreset("Mi Fundido");
	assert.equal(store.isTemplate, false);
	assert.equal(store.readOnly, false);
	assert.equal(store.presetId, null);
	assert.equal(store.name, "Mi Fundido");
	assert.equal(store.dirty, true);

	store.setTexts({ title: "ENTRANDO" });
	assert.equal(store.experience.basic.title, "ENTRANDO");
	await store.save();
	assert.equal(persistCalls, 1);
	assert.equal(store.saveState, "saved");
	assert.equal(store.presetId, "should-not-happen");
	assert.equal(store.savedVersion, 1);
});

// ---------------------------------------------------------------------------
// 5. Async save lifecycle, race isolation & API failure without losing edits
// ---------------------------------------------------------------------------

test("save handles success, edits during save, preset switch isolation, and API errors without losing edits", async () => {
	let resolveSave;
	const store = new ScreenExperienceStore(undefined, {
		name: "Carga Arena",
		persist: () =>
			new Promise((r) => {
				resolveSave = r;
			}),
	});

	store.setTexts({ title: "CARGANDO v1" });
	const saving = store.save("Primera versión");
	assert.equal(store.saveState, "saving");

	// Edit while save is in flight
	store.setTexts({ title: "CARGANDO v2" });
	resolveSave({ id: "preset_123", version: 1 });
	await saving;

	assert.equal(store.presetId, "preset_123");
	assert.equal(store.savedVersion, 1);
	assert.equal(store.dirty, true, "edit made during save remains unsaved");
	assert.equal(store.saveState, "modified");

	// API failure keeps all edits intact and exposes error message
	const origError = console.error;
	console.error = () => {};
	const failingStore = new ScreenExperienceStore(undefined, {
		name: "Mi Transición",
		persist: async () => {
			throw new Error("503 Servicio no disponible");
		},
	});
	failingStore.setTexts({ title: "NO SE PIERDE", subtitle: "Texto editado" });
	failingStore.setMinDurationMs(900);
	try {
		await failingStore.save();
	} finally {
		console.error = origError;
	}
	assert.equal(failingStore.saveState, "error");
	assert.equal(failingStore.saveError, "503 Servicio no disponible");
	assert.equal(failingStore.dirty, true);
	assert.equal(failingStore.experience.basic.title, "NO SE PIERDE", "edits preserved after API failure");
	assert.equal(failingStore.experience.basic.subtitle, "Texto editado");
	assert.equal(failingStore.minDurationMs, 900);

	// Switching preset via load() resets history and drops late save results
	let resolveOld;
	const switcher = new ScreenExperienceStore(undefined, {
		name: "Preset A",
		persist: () =>
			new Promise((r) => {
				resolveOld = r;
			}),
	});
	switcher.setTexts({ title: "A" });
	const oldSave = switcher.save();
	switcher.load(createScreenTemplate("template:light_wipe"), {
		presetId: "preset_b",
		name: "Preset B",
		savedVersion: 4,
	});
	resolveOld({ id: "preset_a", version: 9 });
	await oldSave;
	assert.equal(switcher.presetId, "preset_b", "late save from Preset A is ignored");
	assert.equal(switcher.savedVersion, 4);
	assert.equal(switcher.canUndo, false);
	assert.equal(switcher.dirty, false);
});

// ---------------------------------------------------------------------------
// 6. Normalization of what the editor saves (payload + JSON round-trip)
// ---------------------------------------------------------------------------

test("normalizeScreenPresetSavePayload sanitizes metadata, aligns kind, bounds data and survives JSON round-trip", () => {
	const rawPayload = normalizeScreenPresetSavePayload({
		presetId: "  preset_abc  ",
		name: "   \u0000   ",
		description: `  Desc\u0007 ${"a".repeat(600)}`,
		kind: "LOADING",
		isPublished: true,
		notes: "  v2\u0000 notas  ",
		data: {
			version: 1,
			kind: "TRANSITION",
			minDurationMs: -500,
			progressBinding: {
				enabled: true,
				mode: "invalid_mode",
				labelTemplate: "  Cargando\u0000 {percent}%  ",
				targetId: "bad id with spaces",
			},
			assets: {
				backgroundImageAssetId: "asset_img_1",
				backgroundVideoAssetId: "bad/slash/id",
				extraAssetIds: ["asset_1", "asset_1", "bad id", "asset_2"],
			},
			basic: {
				tone: "tactical",
				palette: { accent: "#00d2ff", background: "url(evil)" },
				title: "  TITULO\u0000  ",
				subtitle: "x".repeat(300),
			},
			phases: [
				{
					id: "dup",
					name: "  Fase 1\u0000 ",
					advance: { kind: "time", durationMs: 999_999 },
					tracks: [
						{
							id: "t1",
							name: "Fade",
							moduleId: "screen_fade",
							lane: "hud",
							enabled: true,
							startTime: -10,
							duration: 999_999,
							params: { color: "#000000", __proto__: { polluted: true }, text: "y".repeat(400) },
							keyframes: [
								{ time: 0, property: "opacity", value: 0, easing: "cubicBezier(0.16, 1, 0.3, 1)" },
								{ time: 400, property: "__proto__.bad", value: 1, easing: "linear" },
								{ time: 450, property: "opacity", value: 1, easing: "bad()easing!" },
							],
						},
					],
				},
				{
					id: "dup",
					name: "Fase 2",
					advance: { kind: "time", durationMs: 300 },
					tracks: [],
				},
			],
		},
	});

	assert.equal(rawPayload.presetId, "preset_abc");
	assert.equal(rawPayload.kind, "TRANSITION", "top-level kind aligned with data.kind");
	assert.equal(rawPayload.data.kind, "TRANSITION");
	assert.equal(rawPayload.name, "Transición", "blank name falls back cleanly");
	assert.ok(rawPayload.description.length <= 500);
	assert.ok(!rawPayload.description.includes("\u0007"));
	assert.equal(rawPayload.notes, "v2 notas");
	assert.equal(rawPayload.isPublished, true);

	// Data bounds & security
	assert.equal(rawPayload.data.minDurationMs, 0);
	assert.equal(rawPayload.data.progressBinding.mode, "none");
	assert.equal(rawPayload.data.progressBinding.targetId, undefined);
	assert.equal(rawPayload.data.assets.backgroundImageAssetId, "asset_img_1");
	assert.equal(rawPayload.data.assets.backgroundVideoAssetId, undefined);
	assert.deepEqual(rawPayload.data.assets.extraAssetIds, ["asset_1", "asset_2"]);
	assert.equal(rawPayload.data.basic.palette.background, "#090b0e", "css url() rejected");
	assert.equal(rawPayload.data.basic.title, "TITULO");
	assert.equal(rawPayload.data.basic.subtitle.length, 160);

	// Phases deduped & tracks bounded
	assert.equal(rawPayload.data.phases.length, 2);
	assert.notEqual(rawPayload.data.phases[0].id, rawPayload.data.phases[1].id);
	assert.equal(rawPayload.data.phases[0].advance.durationMs, 60_000);
	const track = rawPayload.data.phases[0].tracks[0];
	assert.equal(track.startTime, 0);
	assert.equal(track.duration, 30_000);
	assert.equal(track.params.text.length, 120);
	assert.equal(({}).polluted, undefined);
	assert.equal(track.keyframes.length, 2, "prototype keyframe dropped");
	assert.equal(track.keyframes[0].easing, "cubicBezier(0.16, 1, 0.3, 1)");
	assert.equal(track.keyframes[1].easing, "linear", "invalid easing normalized to linear");

	// Clean JSON round-trip
	const roundTripped = normalizeScreenExperience(JSON.parse(JSON.stringify(rawPayload.data)));
	assert.deepEqual(roundTripped, rawPayload.data);
});

test("buildSavePayload emits normalized payload and inferScreenAssetKind maps drag-and-drop file kinds", () => {
	const store = new ScreenExperienceStore(createScreenTemplate("template:loading_progress"), {
		name: "  Carga Torneo  ",
		description: "Pantalla oficial",
	});
	store.setTexts({ title: "TORNEO VIPER" });
	store.setAssets({ backgroundImageAssetId: "asset_cover_99" });

	const payload = store.buildSavePayload("Primera subida");
	assert.equal(payload.name, "Carga Torneo");
	assert.equal(payload.kind, "LOADING");
	assert.equal(payload.data.kind, "LOADING");
	assert.equal(payload.data.basic.title, "TORNEO VIPER");
	assert.equal(payload.data.assets.backgroundImageAssetId, "asset_cover_99");
	assert.equal(payload.notes, "Primera subida");

	// Asset kind inference for drag-and-drop uploads
	assert.deepEqual(inferScreenAssetKind({ name: "bg.webp", type: "image/webp" }), {
		kind: "MAP_IMAGE",
		slot: "backgroundImageAssetId",
	});
	assert.deepEqual(inferScreenAssetKind({ name: "intro.mp4", type: "video/mp4" }), {
		kind: "VIDEO",
		slot: "backgroundVideoAssetId",
	});
	assert.deepEqual(inferScreenAssetKind({ name: "theme.ogg", type: "audio/ogg" }), {
		kind: "SOUND",
		slot: "musicAssetId",
	});
	assert.equal(inferScreenAssetKind({ name: "script.exe", type: "application/octet-stream" }), null);

	// Map screens config normalization
	const mapScreens = normalizeMapScreensConfig({
		loadingPresetId: "template:loading_progress",
		transitionInPresetId: "preset_custom_1",
		transitionOutPresetId: "invalid id!",
	});
	assert.deepEqual(mapScreens, {
		loadingPresetId: "template:loading_progress",
		transitionInPresetId: "preset_custom_1",
	});
});

// ---------------------------------------------------------------------------
// 7. Viper Motion preservation, quick mutators, validation & readOnly guards
// ---------------------------------------------------------------------------

function makeLoadingMotion() {
	return {
		schemaVersion: 1,
		name: "Carga Neón",
		compatibleTypes: ["loading"],
		durationMs: 1200,
		layers: [
			{
				id: "title",
				type: "title",
				content: "{map_name}",
				x: 50,
				y: 45,
				width: 70,
				height: 14,
				style: { color: "#08d9ff", fontSize: 36 },
			},
		],
		timeline: [
			{
				target: "title",
				at: 0,
				duration: 500,
				phase: "enter",
				properties: { opacity: [0, 1] },
				ease: "outCubic",
			},
		],
	};
}

test("ScreenExperienceStore preserves motion across load, duplicateAsPreset and persist save payload", async () => {
	const motion = makeLoadingMotion();
	let savedPayload = null;
	const store = new ScreenExperienceStore(undefined, {
		persist: async (payload) => {
			savedPayload = payload;
			return { id: "preset_motion_1", version: 1 };
		},
	});

	store.load(
		{
			...createScreenTemplate("template:loading_progress"),
			motion,
		},
		{
			presetId: "template:loading_motion",
			name: "Carga Motion",
			isTemplate: true,
		},
	);

	assert.deepEqual(store.experience.motion, motion);
	assert.deepEqual(store.motion, motion);

	store.duplicateAsPreset("Mi Carga Motion");
	assert.deepEqual(store.experience.motion, motion);

	await store.save("Con composición");
	assert.ok(savedPayload, "persist received save payload");
	assert.deepEqual(savedPayload.data.motion, motion);
});

test("ScreenExperienceStore motion mutators edit content, colors, background, kind and support undo", () => {
	const motion = makeLoadingMotion();
	const store = new ScreenExperienceStore({
		...createScreenTemplate("template:loading_progress"),
		motion,
	});

	// setMotionLayerContent updates text and undo restores it
	store.setMotionLayerContent("title", "Cargando {map_name} · {mode}");
	assert.equal(store.motion.layers[0].content, "Cargando {map_name} · {mode}");
	assert.ok(store.undo());
	assert.equal(store.motion.layers[0].content, "{map_name}");

	// Invalid variable for loading context is ignored without changing state
	store.setMotionLayerContent("title", "Eliminado por {killer_name}");
	assert.equal(store.motion.layers[0].content, "{map_name}");

	// replaceMotionColor updates style color case-insensitively and listMotionColors reflects it
	assert.deepEqual(store.listMotionColors(), ["#08d9ff"]);
	store.replaceMotionColor("#08D9FF", "#ff3366");
	assert.equal(store.motion.layers[0].style.color, "#ff3366");
	assert.deepEqual(store.listMotionColors(), ["#ff3366"]);

	// setMotionBackground sets/clears backgroundPreset and cleans voxel scene when switching away
	store.setMotionBackground("bg_3d_vignette");
	assert.equal(store.motion.backgroundPreset, "bg_3d_vignette");
	store.setMotionBackground(null);
	assert.equal(store.motion.backgroundPreset, undefined);

	// setKind removes incompatible motion atomically and undo restores both kind and motion
	store.setKind("TRANSITION");
	assert.equal(store.kind, "TRANSITION");
	assert.equal(store.motion, undefined);
	assert.ok(store.undo());
	assert.equal(store.kind, "LOADING");
	assert.equal(store.motion.layers[0].style.color, "#ff3366");

	// setMotion rejects invalid composition without changing state; setMotion(null) clears it
	const errors = store.setMotion({ schemaVersion: 1, name: "", compatibleTypes: ["death"], durationMs: -5, layers: [], timeline: [] });
	assert.ok(errors.length > 0);
	assert.equal(store.motion.name, "Carga Neón");

	const clearErrors = store.setMotion(null);
	assert.deepEqual(clearErrors, []);
	assert.equal(store.motion, undefined);
	assert.equal(store.experience.motion, undefined);
});

test("readOnly ScreenExperienceStore blocks all motion mutators", () => {
	const motion = makeLoadingMotion();
	const store = new ScreenExperienceStore(
		{
			...createScreenTemplate("template:loading_progress"),
			motion,
		},
		{
			presetId: "template:readonly_motion",
			isTemplate: true,
			readOnly: true,
		},
	);

	store.setMotionLayerContent("title", "Nuevo título");
	store.replaceMotionColor("#08d9ff", "#ff3366");
	store.setMotionBackground("bg_proc_competitivo");
	store.setMotion(null);
	store.setKind("TRANSITION");

	assert.deepEqual(store.experience.motion, motion);
	assert.equal(store.kind, "LOADING");
	assert.equal(store.dirty, false);
});

test("replaceMotionColor keeps the alpha of #rrggbbaa colors and lists them by base color", () => {
	const motion = makeLoadingMotion();
	motion.css = '[data-element-id="title"] { text-shadow: 0 0 20px #08d9ff73; border-color: #08D9FF; }';
	const store = new ScreenExperienceStore(undefined);
	store.load({ ...createScreenTemplate("template:loading_progress"), motion }, { presetId: null, name: "Alpha" });
	assert.deepEqual(store.listMotionColors(), ["#08d9ff"]);
	store.replaceMotionColor("#08d9ff", "#ff3366");
	assert.equal(store.motion.layers[0].style.color, "#ff3366");
	assert.match(store.motion.css, /#ff336673/);
	assert.doesNotMatch(store.motion.css, /08d9ff/i);
});

test("Viper Motion screen templates load into the store with their composition and stay valid after quick edits", () => {
	for (const id of ["template:motion_signal", "template:motion_shutter"]) {
		const store = new ScreenExperienceStore(undefined);
		store.load(createScreenTemplate(id), { presetId: null, name: id });
		assert.ok(store.motion, id);
		assert.ok(store.listMotionColors().includes("#08d9ff"), id);
		store.replaceMotionColor("#08d9ff", "#ff5a36");
		assert.ok(store.listMotionColors().includes("#ff5a36"), `${id} color replaced`);
		const textLayer = store.motion.layers.find((layer) => layer.type === "title");
		store.setMotionLayerContent(textLayer.id, "Sector {map_name}");
		assert.equal(store.motion.layers.find((layer) => layer.id === textLayer.id).content, "Sector {map_name}");
		assert.ok(store.experience.motion, `${id} survives normalization`);
	}
});

test("replaceMotionColor recolors rgb() and rgba() tokens, keeping their alpha and syntax", () => {
	const motion = makeLoadingMotion();
	motion.css = '[data-element-id="title"] { text-shadow: 0 0 20px rgba(8, 217, 255, 0.45); border-color: rgb(8 217 255 / 50%); background-color: rgb(8,217,255); }';
	const store = new ScreenExperienceStore(undefined);
	store.load({ ...createScreenTemplate("template:loading_progress"), motion }, { presetId: null, name: "Rgba" });
	assert.deepEqual(store.listMotionColors(), ["#08d9ff"]);
	store.replaceMotionColor("#08d9ff", "#ff3366");
	assert.match(store.motion.css, /rgba\(255, 51, 102, 0\.45\)/);
	assert.match(store.motion.css, /rgba\(255, 51, 102, 50%\)/);
	assert.match(store.motion.css, /rgb\(255, 51, 102\)/);
	assert.deepEqual(store.listMotionColors(), ["#ff3366"]);
});

test("setMotionImage adds a logo layer, replaces its asset and removes it again", () => {
	const store = new ScreenExperienceStore(undefined);
	store.load(createScreenTemplate("template:motion_signal"), { presetId: null, name: "Logo" });
	const before = store.motion.layers.length;
	assert.deepEqual(store.setMotionImage({ assetId: "asset-1", alt: "Emblema" }), []);
	const logo = store.motion.layers.find((layer) => layer.type === "image");
	assert.equal(logo.assetId, "asset-1");
	assert.equal(logo.alt, "Emblema");
	assert.equal(store.motion.layers.length, before + 1);
	assert.deepEqual(store.setMotionImage({ assetId: "asset-2", alt: "Otro" }), []);
	assert.equal(store.motion.layers.filter((layer) => layer.type === "image").length, 1);
	assert.equal(store.motion.layers.find((layer) => layer.type === "image").assetId, "asset-2");
	assert.deepEqual(store.setMotionImage(null), []);
	assert.equal(store.motion.layers.length, before);
	assert.ok(!store.motion.timeline.some((track) => track.target === "logo"));
});

test("setPalette accent also repaints tracks drawn with the previous accent, and nothing else", () => {
	const store = new ScreenExperienceStore(undefined);
	store.load(createScreenTemplate("template:light_wipe"), { presetId: null, name: "Barrido" });
	store.setPalette({ accent: "#ff2d6f" });
	const params = store.experience.phases[0].tracks[0].params;
	assert.equal(params.color, "#ff2d6f");
	assert.equal(params.accent, "#8b5cf6", "secondary colour is kept");
	assert.equal(store.experience.basic.palette.accent, "#ff2d6f");
});
