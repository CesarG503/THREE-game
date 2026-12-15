import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const { DeathExperienceStore } = await server.ssrLoadModule("/src/client/ui/deathEditor/DeathExperienceStore.ts");

const legacyMode = (id = "m1") => ({
	id,
	name: "Modo",
	respawnDelay: 3,
	respawnDelayBehavior: "auto",
	deathScreen: { enabled: true, title: "HAS MUERTO", message: "Vuelve", accentColor: "#ff3b47", buttons: [{ id: "b", label: "Reaparecer", action: "respawn", isPrimary: true }] },
});

test("loading migrates to v3 and fills an experience", () => {
	const store = new DeathExperienceStore(legacyMode());
	assert.equal(store.screen.version, 3);
	assert.equal(store.experience.basic.title, "HAS MUERTO");
	assert.ok(store.screen.elements.length > 0);
	assert.equal(store.dirty, false);
});

test("texts are sanitized and kept in step on the screen, its elements and the experience", () => {
	let changes = 0;
	const store = new DeathExperienceStore(legacyMode(), { onChange: () => changes++ });
	const titleEl = store.screen.elements.find((e) => e.type === "title");
	assert.equal(titleEl.content, "HAS MUERTO", "default title element mirrors the title");
	store.setTexts({ title: "  CAÍSTE\u0000<script>  " });
	assert.ok(!store.screen.title.includes("\u0000"), "control chars removed");
	assert.equal(store.experience.basic.title, store.screen.title);
	assert.equal(titleEl.content, store.screen.title);
	assert.equal(changes, 1);
	assert.equal(store.dirty, true);
	assert.equal(store.saveState, "modified");
});

test("undo / redo restore the whole screen, history is capped", () => {
	const store = new DeathExperienceStore(legacyMode(), { maxHistory: 2 });
	store.setAccent("#00ff00");
	store.setAccent("#0000ff");
	store.setAccent("#ffffff");
	assert.ok(store.undo());
	assert.equal(store.screen.accentColor, "#0000ff");
	assert.equal(store.experience.basic.palette.accent, "#0000ff", "experience follows undo");
	assert.ok(store.undo());
	assert.equal(store.undo(), false, "only 2 steps kept");
	assert.ok(store.redo());
	assert.equal(store.screen.accentColor, "#0000ff");
	store.setAccent("not a color");
	assert.equal(store.screen.accentColor, "#0000ff", "invalid colors are ignored");
});

test("world settings are authored on the experience and mirrored for the old runtime", () => {
	const store = new DeathExperienceStore(legacyMode());
	store.setWorld({ timeScale: 0.3, desaturate: 2, freezeMs: 99999 });
	assert.deepEqual(store.experience.world, { timeScale: 0.3, desaturate: 1, freezeMs: 5000 });
	assert.equal(store.screen.transitions.slowMotion, true);
	assert.equal(store.screen.transitions.freezeDuration, 5);
});

test("actions: adding a button creates it on the HUD and in the experience; hiding removes it", () => {
	const store = new DeathExperienceStore(legacyMode());
	assert.equal(store.hasAction("spectate_killer"), false);
	store.setAction("spectate_killer", true);
	assert.equal(store.hasAction("spectate_killer"), true);
	assert.ok(store.experience.actions.some((a) => a.action === "spectate_killer"));
	store.setAction("spectate_killer", false);
	assert.equal(store.hasAction("spectate_killer"), false);
	assert.ok(!store.experience.actions.some((a) => a.action === "spectate_killer"));
	store.setAction("not_an_action", true);
	assert.ok(!store.screen.elements.some((e) => e.action === "not_an_action"));
});

test("respawn: delay is clamped and 'wait for button' switches the recap phase", () => {
	const store = new DeathExperienceStore(legacyMode());
	store.setRespawn({ delaySeconds: 999, waitForButton: true });
	assert.equal(store.mode.respawnDelay, 60);
	assert.equal(store.mode.respawnDelayBehavior, "button");
	assert.ok(store.experience.phases.some((p) => p.advance.kind === "input" && p.advance.action === "respawn"));
	store.setRespawn({ waitForButton: false });
	assert.ok(store.experience.phases.some((p) => p.advance.kind === "time" && p.advance.durationMs === "respawn_delay"));
});

test("killer toggle hides existing killer widgets or adds a killer card", () => {
	const store = new DeathExperienceStore(legacyMode());
	store.screen.elements = store.screen.elements.filter((e) => e.type !== "killer_info");
	store.setShowKiller(true);
	assert.ok(store.screen.elements.some((e) => e.type === "killer_card"));
	assert.equal(store.basic.showKiller, true);
	store.setShowKiller(false);
	assert.equal(store.basic.showKiller, false);
});

test("templates are copied in as editable data; the id is only a label", () => {
	const store = new DeathExperienceStore(legacyMode());
	store.applyTemplate("viper_neon");
	assert.equal(store.basic.recipeId, "viper_neon");
	store.setTexts({ title: "MI VERSIÓN" });
	assert.equal(store.screen.title, "MI VERSIÓN", "a template stays fully editable");
	assert.equal(store.screen.templateId, "viper_neon");
});

test("save: success clears modified, an edit during the save keeps it, errors are reported", async () => {
	let resolve;
	const store = new DeathExperienceStore(legacyMode(), { persist: () => new Promise((r) => { resolve = r; }) });
	store.setAccent("#123456");
	const saving = store.save();
	assert.equal(store.saveState, "saving");
	store.setAccent("#654321"); // edited while saving
	resolve({ version: 7 });
	await saving;
	assert.equal(store.savedVersion, 7);
	assert.equal(store.dirty, true, "the later edit is still unsaved");

	const ok = new DeathExperienceStore(legacyMode(), { persist: async () => ({ version: 8 }) });
	ok.setAccent("#111111");
	await ok.save();
	assert.equal(ok.saveState, "saved");
	assert.equal(ok.dirty, false);

	const original = console.error;
	console.error = () => {};
	const bad = new DeathExperienceStore(legacyMode(), { persist: async () => { throw new Error("sin red"); } });
	await bad.save();
	console.error = original;
	assert.equal(bad.saveState, "error");
	assert.equal(bad.saveError, "sin red");
});

test("switching to another mode drops history and late save results", async () => {
	let resolve;
	const store = new DeathExperienceStore(legacyMode("a"), { persist: () => new Promise((r) => { resolve = r; }) });
	store.setAccent("#123456");
	const saving = store.save();
	store.setMode(legacyMode("b"));
	resolve({ version: 3 });
	await saving;
	assert.equal(store.savedVersion, null, "result for mode a is ignored");
	assert.equal(store.canUndo, false);
	assert.equal(store.dirty, false);
});

test("stats and tone: stats become reward rows, tone picks the animation style", () => {
	const store = new DeathExperienceStore(legacyMode());
	store.setStat("killCount", true);
	store.setStat("timeAlive", true);
	assert.deepEqual(store.basic.stats, ["killCount", "timeAlive"]);
	assert.equal(store.screen.rewards.enabled, true);
	store.setStat("killCount", false);
	assert.deepEqual(store.basic.stats, ["timeAlive"]);
	store.setStat("not_a_stat", true);
	assert.deepEqual(store.basic.stats, ["timeAlive"]);
	store.setTone("playful");
	assert.equal(store.basic.tone, "playful");
	assert.equal(store.screen.animations.preset, "arcade");
});

const orbit = { id: "cam_orbit_360", name: "Órbita 360", category: "camera", defaultParams: { duration: 2000, radius: 5 } };

test("phases: add after, rename, reorder, remove (never the last one), limits", () => {
	const store = new DeathExperienceStore(legacyMode());
	const first = store.phases[0].id;
	const added = store.addPhase(first);
	assert.equal(store.phases[1].id, added, "inserted after the given phase");
	store.updatePhase(added, { name: "  Impacto\u0000  " });
	assert.equal(store.phase(added).name, "Impacto");
	store.movePhase(added, 0);
	assert.equal(store.phases[0].id, added);
	while (store.phases.length < 8) store.addPhase();
	assert.equal(store.addPhase(), null, "8 phases max");
	for (const p of [...store.phases]) store.removePhase(p.id);
	assert.equal(store.phases.length, 1, "one phase always stays");
	assert.ok(store.undo(), "phase edits are undoable");
});

test("phase advance rules and world overrides are validated", () => {
	const store = new DeathExperienceStore(legacyMode());
	const id = store.phases[0].id;
	store.updatePhase(id, { advance: { kind: "data", field: "verified_kill" } });
	assert.deepEqual(store.phase(id).advance, { kind: "data", field: "verified_kill", timeoutMs: 1000 }, "data always gets a timeout");
	store.updatePhase(id, { advance: { kind: "signal", signal: "boss_laugh", timeoutMs: 4000 } });
	assert.equal(store.phase(id).advance.signal, "boss_laugh");
	store.updatePhase(id, { advance: { kind: "time", durationMs: 9_999_999 } });
	assert.equal(store.phase(id).advance.durationMs, 60_000);
	store.updatePhase(id, { world: { timeScale: 0.2, desaturate: 7 } });
	assert.deepEqual(store.phase(id).world, { timeScale: 0.2, desaturate: 1 });
	store.updatePhase(id, { world: null });
	assert.equal(store.phase(id).world, undefined);
});

test("tracks: add from a module, retime, edit params safely, disable, remove", () => {
	const store = new DeathExperienceStore(legacyMode());
	const phaseId = store.phases[0].id;
	const trackId = store.addTrack(phaseId, orbit);
	const t = store.track(phaseId, trackId);
	assert.equal(t.lane, "camera");
	assert.equal(t.duration, 2000);
	assert.equal(t.params.radius, 5);
	store.updateTrack(phaseId, trackId, { startTime: -50, duration: 999_999, params: { radius: 8, __proto__: { evil: 1 }, label: "x".repeat(500) } });
	const u = store.track(phaseId, trackId);
	assert.equal(u.startTime, 0);
	assert.equal(u.duration, 30_000);
	assert.equal(u.params.radius, 8);
	assert.equal(u.params.duration, 2000, "other params are kept");
	assert.equal(u.params.label.length, 120);
	assert.equal({}.evil, undefined);
	store.updateTrack(phaseId, trackId, { enabled: false });
	assert.equal(store.track(phaseId, trackId).enabled, false);
	store.removeTrack(phaseId, trackId);
	assert.equal(store.phase(phaseId).tracks.length, 0);
	assert.equal(store.addTrack("nope", orbit), null);
});
