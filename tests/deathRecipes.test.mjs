import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { createDeathScreenTemplate, DEATH_SCREEN_TEMPLATES } = await server.ssrLoadModule("/src/client/ui/deathScreen/DeathScreenTemplates.ts");
const { migrateDeathScreenConfig, normalizeDeathScreenElements, DEATH_AMBIENT_TYPES } = await server.ssrLoadModule("/src/client/types/experienceMode.types.ts");
const { DEATH_EXPERIENCE_ACTIONS } = await server.ssrLoadModule("/src/client/types/deathExperience.types.ts");
const { ALL_BUILTIN_MODULES } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/BuiltinModules.ts");
const { DeathExperienceStore } = await server.ssrLoadModule("/src/client/ui/deathEditor/DeathExperienceStore.ts");
const { DEATH_LANDSCAPES, DEATH_SKY_MAP, deathLandscapeUrl, deathLandscapeThumb } = await server.ssrLoadModule("/src/client/types/deathLandscapes.ts");
const { normalizeDeathExperience } = await server.ssrLoadModule("/src/client/types/deathExperience.types.ts");

const LANE_BY_CATEGORY = { camera: "camera", transition: "camera", character: "character", effect: "world", hud: "hud", audio: "audio" };
const WIDGETS = ["radial_timer", "killer_card", "placement", "killfeed", "progress_bar", "respawn_countdown", "remaining_lives", "killer_info", "stats"];
const recipes = DEATH_SCREEN_TEMPLATES.map((t) => ({ def: t, screen: createDeathScreenTemplate(t.id) }));
const modules = new Map(ALL_BUILTIN_MODULES.map((m) => [m.id, m]));

test("eighteen recipes, including the genre, 3D showcase and real-map recipes", () => {
	assert.equal(recipes.length, 18);
	for (const id of ["street_down", "fallen_champion", "last_stand"]) assert.ok(recipes.some((r) => r.def.id === id), id);
});

test("each recipe is complete v3 data that survives the map-data normalizer", () => {
	for (const { def, screen } of recipes) {
		const exp = screen.experience;
		assert.equal(screen.version, 3, def.id);
		assert.equal(exp.version, 3, def.id);
		assert.equal(exp.basic.recipeId, def.id);
		assert.ok(exp.phases.length >= 2, `${def.id}: at least two phases`);
		assert.ok(exp.phases.some((p) => p.tracks.length > 0), `${def.id}: plays something in the world`);
		const saved = migrateDeathScreenConfig(JSON.parse(JSON.stringify(screen)), { respawnDelay: 3 });
		assert.deepEqual(saved.experience.phases, exp.phases, `${def.id}: phases unchanged after save/load`);
		assert.deepEqual(saved.experience.world, exp.world, `${def.id}: world unchanged`);
		assert.deepEqual(saved.experience.actions.map((a) => a.action), exp.actions.map((a) => a.action), `${def.id}: actions unchanged`);
		assert.equal(saved.elements.length, screen.elements.length, `${def.id}: no element dropped`);
	}
});

test("recipes only use registered modules, on the lane of their category", () => {
	for (const { def, screen } of recipes) {
		for (const phase of screen.experience.phases) {
			for (const track of phase.tracks) {
				const mod = modules.get(track.moduleId);
				assert.ok(mod, `${def.id}: unknown module ${track.moduleId}`);
				assert.equal(track.lane, LANE_BY_CATEGORY[mod.category], `${def.id}/${track.moduleId}: lane`);
				for (const key of Object.keys(track.params)) {
					assert.ok(mod.paramSchema.some((s) => s.name === key), `${def.id}/${track.moduleId}: param ${key} is in the schema, so the inspector can edit it`);
				}
				const phaseMs = phase.advance.kind === "time" && typeof phase.advance.durationMs === "number" ? phase.advance.durationMs : Infinity;
				assert.ok(track.startTime < phaseMs, `${def.id}/${track.moduleId}: starts inside its phase`);
			}
		}
	}
});

test("together the recipes cover every module, advance rule, action and widget", () => {
	const usedModules = new Set();
	const advances = new Set();
	const actions = new Set();
	const types = new Set();
	for (const { screen } of recipes) {
		for (const phase of screen.experience.phases) {
			advances.add(phase.advance.kind);
			if (phase.advance.durationMs === "respawn_delay") advances.add("respawn_delay");
			for (const t of phase.tracks) usedModules.add(t.moduleId);
		}
		for (const a of screen.experience.actions) actions.add(a.action);
		for (const e of screen.elements) types.add(e.type);
	}
	assert.deepEqual([...modules.keys()].filter((id) => !usedModules.has(id)), [], "modules not shown by any recipe");
	for (const kind of ["time", "respawn_delay", "input", "signal", "data"]) assert.ok(advances.has(kind), `advance rule ${kind}`);
	assert.deepEqual(DEATH_EXPERIENCE_ACTIONS.filter((a) => !actions.has(a)), [], "actions not shown by any recipe");
	assert.deepEqual(WIDGETS.filter((w) => !types.has(w)), [], "widgets not shown by any recipe");
	assert.ok(recipes.some(({ screen }) => screen.experience.phases.some((p) => p.world)), "a phase overrides the world");
	assert.ok(recipes.some(({ screen }) => screen.experience.phases.some((p) => p.tracks.some((t) => !t.enabled))), "a track shows the on/off switch");
});

test("buttons, actions and input phases agree", () => {
	for (const { def, screen } of recipes) {
		const buttons = screen.elements.filter((e) => e.type === "action_button");
		assert.deepEqual(screen.experience.actions.map((a) => a.action), buttons.map((b) => b.action), def.id);
		assert.ok(buttons.some((b) => b.action === "respawn"), `${def.id}: can always respawn when the mode allows it`);
		for (const p of screen.experience.phases) {
			if (p.advance.kind === "input") assert.ok(buttons.some((b) => b.action === p.advance.action), `${def.id}: a button advances "${p.name}"`);
			if (p.advance.kind === "signal") assert.ok(p.advance.timeoutMs > 0, `${def.id}: signal phase has a timeout`);
		}
	}
});

test("no invented data: stats come from tokens, not literals", () => {
	const fake = /#\s?\d+\s*\/\s*\d+|\bROUND\s+\d|\bINCIDENT\s+\d|\bSECTOR\s+\d|\bZONE:\s*\d/i;
	for (const { def, screen } of recipes) {
		for (const e of screen.elements) assert.ok(!fake.test(e.content ?? ""), `${def.id}/${e.name}: "${e.content}"`);
		for (const p of screen.experience.phases) {
			for (const t of p.tracks) {
				const merged = { ...modules.get(t.moduleId).defaultParams, ...t.params };
				if (t.enabled) for (const v of Object.values(merged)) if (typeof v === "string") assert.ok(!fake.test(v), `${def.id}/${t.moduleId}: "${v}"`);
			}
		}
		for (const e of screen.elements.filter((x) => x.type === "stats")) assert.match(e.content, /\{[a-z_]+\}/, `${def.id}/${e.name}: stat uses a token`);
	}
});

test("recipes are see-through: the world stays visible behind the HUD", () => {
	for (const { def, screen } of recipes) {
		assert.equal(screen.environment?.inheritMapLandscape, true, def.id);
		assert.notEqual(screen.background?.type, "image", def.id);
		assert.ok((screen.background?.overlayOpacity ?? 1) <= 0.4, `${def.id}: overlay light enough to see the world`);
		assert.notEqual(screen.background?.cubeEnvironment?.composition, "standalone", `${def.id}: cubes combine with the map`);
	}
});

test("a picked recipe is fully editable and stays only a 'based on' label", () => {
	const store = new DeathExperienceStore({ id: "m", name: "Modo", respawnDelay: 3, deathScreen: { enabled: true, title: "X", message: "", accentColor: "#ff0000", buttons: [] } });
	store.applyTemplate("street_down");
	assert.equal(store.basic.recipeId, "street_down");
	const stamp = store.phases.find((p) => p.tracks.some((t) => t.moduleId === "hud_stamped_rank"));
	const track = stamp.tracks.find((t) => t.moduleId === "hud_stamped_rank");
	store.updateTrack(stamp.id, track.id, { params: { rankText: "K.O." } });
	assert.equal(store.track(stamp.id, track.id).params.rankText, "K.O.");
	store.updatePhase(stamp.id, { name: "Mi sello" });
	store.setTexts({ title: "MI TÍTULO" });
	assert.equal(store.experience.basic.title, "MI TÍTULO");
	assert.equal(store.phase(stamp.id).name, "Mi sello");
	store.removePhase(store.phases[0].id);
	assert.equal(store.phases.length, 1);
	store.undo();
	assert.equal(store.phases.length, 2, "edits on a recipe are undoable");
});

test("no code branches on the recipe or template id", () => {
	const files = [];
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const p = join(dir, name);
			if (statSync(p).isDirectory()) walk(p);
			else if (p.endsWith(".ts")) files.push(p);
		}
	};
	walk("src");
	const branch = /\b(templateId|recipeId)\s*[!=]==?\s*["']|case\s+["'](?:street_down|fallen_champion|last_stand|viper_overdrive|blackout_protocol|holo_reconstruction|cinematic_defeat|viper_neon|minimal_competitive|glitch_terminal|dark_soul|holographic)["']/;
	const offenders = files.filter((f) => !f.endsWith("DeathScreenTemplates.ts") && branch.test(readFileSync(f, "utf8")));
	assert.deepEqual(offenders, []);
});

test("recipes use viper light: looping effects and light layers, all of them shown somewhere", () => {
	const ambients = new Set();
	const overlays = new Set();
	for (const { def, screen } of recipes) {
		const lit = screen.elements.filter((e) => e.ambient);
		assert.ok(lit.length >= 3, `${def.id}: at least three elements with light/motion (${lit.length})`);
		assert.ok(screen.elements.some((e) => e.type === "effect_overlay"), `${def.id}: has a light layer`);
		for (const e of lit) ambients.add(e.ambient.type);
		for (const e of screen.elements) if (e.type === "effect_overlay") overlays.add(e.content);
		const saved = migrateDeathScreenConfig(JSON.parse(JSON.stringify(screen)), {});
		assert.deepEqual(saved.elements.filter((e) => e.ambient).map((e) => e.ambient), lit.map((e) => e.ambient), `${def.id}: light survives save/load`);
	}
	assert.deepEqual(DEATH_AMBIENT_TYPES.filter((t) => t !== "none" && !ambients.has(t)), [], "effects not shown by any recipe");
	for (const kind of ["light_streaks", "grid", "flash", "heartbeat"]) assert.ok(overlays.has(kind), `overlay ${kind}`);
});

test("light effects from map data are bounded", () => {
	const [a, b, c] = normalizeDeathScreenElements([
		{ id: "a", type: "title", ambient: { type: "glow_pulse", speed: 99, intensity: -3, color: "red;background:url(x)" } },
		{ id: "b", type: "title", ambient: { type: "explode" } },
		{ id: "c", type: "title", ambient: { type: "none" } },
	]);
	assert.deepEqual(a.ambient, { type: "glow_pulse", speed: 4, intensity: 0 });
	assert.equal(b.ambient, undefined);
	assert.equal(c.ambient, undefined);
});

test("recipes show viper.io landscapes (or keep the real map's sky on purpose), and a phase can change it", () => {
	const skies = new Set();
	for (const { def, screen } of recipes) {
		const sky = screen.experience.world.sky;
		assert.ok(sky === DEATH_SKY_MAP || DEATH_LANDSCAPES.some((l) => l.id === sky), `${def.id}: uses a viper.io landscape or the map's sky (${sky})`);
		skies.add(sky);
	}
	assert.ok(skies.size >= 10, "recipes use different landscapes");
	assert.ok(recipes.some(({ screen }) => screen.experience.phases.some((p) => p.world?.sky)), "a phase switches the landscape");
});

test("every landscape has its atlas and thumbnail on disk", () => {
	for (const l of DEATH_LANDSCAPES) {
		assert.ok(statSync(join("public", deathLandscapeUrl(l.id))).size > 0, l.id);
		assert.ok(statSync(join("public", deathLandscapeThumb(l.id))).size > 0, `${l.id} thumb`);
	}
});

test("landscapes from map data are whitelisted ids, never URLs", () => {
	const raw = JSON.parse(JSON.stringify(recipes[0].screen.experience));
	raw.world.sky = "https://evil.example/x.png";
	raw.phases[0].world = { sky: "../../secret" };
	raw.phases[1].world = { sky: "map" };
	const exp = normalizeDeathExperience(raw, { ...recipes[0].screen.experience, world: { timeScale: 1, desaturate: 0, freezeMs: 0 } });
	assert.equal(exp.world.sky, undefined);
	assert.equal(exp.phases[0].world, undefined);
	assert.equal(exp.phases[1].world.sky, "map");
	assert.equal(deathLandscapeUrl("map"), null);
	assert.equal(deathLandscapeUrl("../x"), null);
});

test("the landscape is editable and undoable", () => {
	const store = new DeathExperienceStore({ id: "m", name: "Modo", respawnDelay: 3, deathScreen: { enabled: true, title: "X", message: "", accentColor: "#ff0000", buttons: [] } });
	store.applyTemplate("viper_neon");
	store.setWorld({ sky: "04" });
	assert.equal(store.experience.world.sky, "04");
	store.setWorld({ sky: null });
	assert.equal(store.experience.world.sky, undefined, "back to the map's sky");
	store.undo();
	assert.equal(store.experience.world.sky, "04");
	store.setWorld({ sky: "javascript:alert(1)" });
	assert.equal(store.experience.world.sky, undefined);
});

test("the five 3D showcase recipes alone show the whole engine", async () => {
	const { MODULES_3D } = await server.ssrLoadModule("/src/client/dev/death-lab/studio/Modules3D.ts");
	const { LANDSCAPE_KINDS } = await server.ssrLoadModule("/src/client/procedural/landscapes/Landscape.ts");
	const ids = ["redline_wreck", "freefall_flow", "killcam_elite", "confetti_ko", "last_breath"];
	const five = recipes.filter((r) => ids.includes(r.def.id));
	assert.equal(five.length, 5);
	const seen = { advances: new Set(), actions: new Set(), widgets: new Set(), ambients: new Set(), overlays: new Set(), worldKeys: new Set(), modules: new Set(), landscapes: new Set(), skies: new Set() };
	for (const { def, screen } of five) {
		assert.ok(def.showcase, `${def.id}: listed with the showcase recipes`);
		const kinds3d = new Set();
		for (const phase of screen.experience.phases) {
			seen.advances.add(phase.advance.durationMs === "respawn_delay" ? "respawn_delay" : phase.advance.kind);
			for (const key of Object.keys(phase.world ?? {})) seen.worldKeys.add(key);
			for (const t of phase.tracks) {
				seen.modules.add(t.moduleId);
				if (t.moduleId === "fx_landscape_3d") seen.landscapes.add(t.params.kind);
				if (["fx_landscape_3d", "fx_prop_scatter", "fx_particles_3d", "hud_3d_emblem"].includes(t.moduleId)) kinds3d.add(t.moduleId);
			}
		}
		assert.equal(kinds3d.size, 4, `${def.id}: landscape, map props, particles and a 3D emblem`);
		for (const a of screen.experience.actions) seen.actions.add(a.action);
		for (const e of screen.elements) {
			seen.widgets.add(e.type);
			if (e.ambient) seen.ambients.add(e.ambient.type);
			if (e.type === "effect_overlay") seen.overlays.add(e.content);
		}
		seen.skies.add(screen.experience.world.sky);
	}
	const missing = (all, set) => all.filter((x) => !set.has(x));
	assert.deepEqual(missing(["time", "respawn_delay", "input", "signal", "data"], seen.advances), [], "advance rules");
	assert.deepEqual(missing(DEATH_EXPERIENCE_ACTIONS, seen.actions), [], "actions");
	assert.deepEqual(missing(WIDGETS, seen.widgets), [], "widgets");
	assert.deepEqual(missing(DEATH_AMBIENT_TYPES.filter((t) => t !== "none"), seen.ambients), [], "light effects");
	assert.deepEqual(missing(["light_streaks", "grid", "flash", "heartbeat", "scanlines", "vignette"], seen.overlays), [], "light layers");
	assert.deepEqual(missing(["timeScale", "desaturate", "freezeMs", "sky"], seen.worldKeys), [], "per-phase world overrides");
	assert.deepEqual(missing(MODULES_3D.map((m) => m.id), seen.modules), [], "3D modules");
	assert.deepEqual(missing(LANDSCAPE_KINDS.map((l) => l.id), seen.landscapes), [], "landscapes");
	assert.equal(seen.skies.size, 5, "each uses its own viper.io sky");
});
