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
	SCREEN_TRACK_EXCLUDED_IDS,
	SCREEN_TRACK_LABELS_ES,
	buildScreenTrackCatalog,
	getScreenTrackLabel,
	isScreenTrackModuleAllowed,
} = await server.ssrLoadModule("/src/client/ui/screens/ScreenTrackCatalog.ts");

const { ALL_BUILTIN_MODULES } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/BuiltinModules.ts");
const { loadDeathModuleCatalog } = await server.ssrLoadModule("/src/client/ui/deathEditor/ProPanel.ts");

const SCREEN_FADE_ENTRY = {
	id: "screen_fade",
	name: "Fundido de pantalla",
	category: "hud",
	description: "Fundido de opacidad de pantalla completa.",
	defaultParams: { color: "#05070c", autoReverseOnIn: true, duration: 450 },
	paramSchema: [],
};

test("buildScreenTrackCatalog keeps only screen-compatible modules (hud, audio, screen_*, tr_*) and drops 3D/killer/death modules", async () => {
	const deathCatalog = await loadDeathModuleCatalog();
	const fullCatalog = [SCREEN_FADE_ENTRY, ...deathCatalog];
	const screenCatalog = buildScreenTrackCatalog(fullCatalog);
	const screenIds = screenCatalog.map((entry) => entry.id);

	assert.deepEqual(screenIds, [
		"screen_fade",
		"tr_light_wipe",
		"hud_stamped_rank",
		"hud_cyber_terminal",
		"hud_visor_frame",
		"audio_tactical_pulse",
		"audio_pop_celebration",
		"audio_cyber_glitch",
	]);

	// No camera, character or 3D effect modules may enter
	for (const entry of screenCatalog) {
		assert.equal(entry.id.startsWith("cam_"), false, `cam_* must be excluded: ${entry.id}`);
		assert.equal(entry.id.startsWith("char_"), false, `char_* must be excluded: ${entry.id}`);
		assert.equal(entry.id.startsWith("fx_"), false, `fx_* must be excluded: ${entry.id}`);
		assert.equal(SCREEN_TRACK_EXCLUDED_IDS.has(entry.id), false, `excluded HUD module leaked: ${entry.id}`);
	}

	// Specifically verify death/Game-dependent HUD and 3D modules stay out
	const expectedExcluded = [
		"cam_ground_dolly",
		"cam_orbit_360",
		"cam_face_killer",
		"char_kinematic_collapse",
		"char_bullet_freeze",
		"fx_shockwave",
		"fx_particles_3d",
		"fx_shot_trace",
		"hud_killer_marker",
		"hud_3d_emblem",
		"hud_sniper_reticle",
		"hud_tactical_ribbon",
		"hud_action_buttons",
	];
	for (const id of expectedExcluded) {
		assert.equal(screenIds.includes(id), false, `${id} must be excluded from screen track catalog`);
	}
});

test("every option in the screen track catalog has a Spanish label and does not mutate death catalog entries", async () => {
	const deathCatalog = await loadDeathModuleCatalog();
	const originalNames = new Map(deathCatalog.map((entry) => [entry.id, entry.name]));

	const screenCatalog = buildScreenTrackCatalog([SCREEN_FADE_ENTRY, ...deathCatalog]);

	assert.ok(screenCatalog.length > 0);
	for (const entry of screenCatalog) {
		const expectedSpanish = SCREEN_TRACK_LABELS_ES[entry.id];
		assert.equal(typeof expectedSpanish, "string", `missing Spanish label in SCREEN_TRACK_LABELS_ES for ${entry.id}`);
		assert.ok(expectedSpanish.trim().length > 0, `empty Spanish label for ${entry.id}`);
		assert.equal(entry.name, expectedSpanish);
	}

	// Ensure English registry names were translated in the screen catalog
	const byId = new Map(screenCatalog.map((entry) => [entry.id, entry.name]));
	assert.notEqual(byId.get("hud_stamped_rank"), "Elastic Stamped Placement Rank");
	assert.notEqual(byId.get("hud_cyber_terminal"), "Cyber Monospace Terminal & EKG");
	assert.notEqual(byId.get("hud_visor_frame"), "Curved Helmet OS Visor Reticle");
	assert.notEqual(byId.get("audio_tactical_pulse"), "Tactical Sub Heartbeat");
	assert.notEqual(byId.get("audio_pop_celebration"), "Pop Arcade Fanfare");
	assert.notEqual(byId.get("audio_cyber_glitch"), "Cyber Glitch Synth");

	// Death editor catalog and builtin registry stay completely untouched
	assert.equal(deathCatalog.length, ALL_BUILTIN_MODULES.length);
	for (const entry of deathCatalog) {
		assert.equal(entry.name, originalNames.get(entry.id), `death catalog entry mutated for ${entry.id}`);
	}

	// Fallback label for custom future screen_* / tr_* entries
	assert.equal(getScreenTrackLabel({ id: "screen_custom_banner", name: "Banner personalizado" }), "Banner personalizado");
});

test("isScreenTrackModuleAllowed and buildScreenTrackCatalog handle prefixes, lanes and duplicates", () => {
	assert.equal(isScreenTrackModuleAllowed({ id: "screen_custom", category: "transition" }), true);
	assert.equal(isScreenTrackModuleAllowed({ id: "tr_custom_wipe", category: "transition" }), true);
	assert.equal(isScreenTrackModuleAllowed({ id: "custom_overlay", lane: "hud" }), true);
	assert.equal(isScreenTrackModuleAllowed({ id: "custom_sfx", lane: "audio" }), true);

	// Prefixes cam_/char_/fx_ are rejected regardless of category/lane
	assert.equal(isScreenTrackModuleAllowed({ id: "cam_sneaky", category: "hud", lane: "hud" }), false);
	assert.equal(isScreenTrackModuleAllowed({ id: "char_sneaky", category: "hud", lane: "hud" }), false);
	assert.equal(isScreenTrackModuleAllowed({ id: "fx_sneaky", category: "audio", lane: "audio" }), false);

	// Non-hud/audio lanes and empty ids are rejected
	assert.equal(isScreenTrackModuleAllowed({ id: "world_effect", category: "effect", lane: "world" }), false);
	assert.equal(isScreenTrackModuleAllowed({ id: "custom_3d", category: "hud", lane: "camera" }), false);
	assert.equal(isScreenTrackModuleAllowed({ id: "", category: "hud" }), false);

	// Duplicates are collapsed keeping first occurrence
	const deduped = buildScreenTrackCatalog([
		SCREEN_FADE_ENTRY,
		{ ...SCREEN_FADE_ENTRY, name: "Duplicate" },
	]);
	assert.equal(deduped.length, 1);
	assert.equal(deduped[0].name, "Fundido de pantalla");
});
