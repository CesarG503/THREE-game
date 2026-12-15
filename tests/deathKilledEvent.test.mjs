import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
	server: { middlewareMode: true },
	appType: "custom",
	logLevel: "error",
});
after(() => server.close());

const serverSchema = await server.ssrLoadModule("/server/game/deathSchema.ts");
const clientSchema = await server.ssrLoadModule("/src/client/network/deathEventSchema.ts");
const { CombatTracker } = await server.ssrLoadModule("/server/game/CombatTracker.ts");
const { DeathManager } = await server.ssrLoadModule("/src/client/managers/DeathManager.ts");
const { sanitizeText, sanitizeColor } = await server.ssrLoadModule("/src/client/utils/sanitize.ts");

function makeClock(start = 1_000_000) {
	const clock = { t: start, now: () => clock.t };
	return clock;
}
const origin = { x: 0, y: 0, z: 0 };
const inRoom = () => true;

test("schema mirror: server and client share identical constants", () => {
	assert.equal(clientSchema.DEATH_SCHEMA_VERSION, serverSchema.DEATH_SCHEMA_VERSION);
	assert.deepEqual([...clientSchema.DEATH_CAUSES], [...serverSchema.DEATH_CAUSES]);
	assert.deepEqual({ ...clientSchema.DEATH_LIMITS }, { ...serverSchema.DEATH_LIMITS });
});

test("kill credit only goes to the player who really fired the hitting projectile", () => {
	const clock = makeClock();
	const combat = new CombatTracker(clock.now);
	const shot = combat.registerShot("r", "player_a", { damage: 40, origin, weaponId: "rifle_01", weaponLabel: "Rifle" });
	assert.ok(shot);
	assert.deepEqual(combat.recordHit("r", "player_v", { projectileId: shot.projectileId, damage: 40, headshot: true }), { ok: true });

	const event = combat.recordDeath("r", "player_v", { cause: "damage", projectileId: shot.projectileId }, { victim: { x: 30, y: 0, z: 40 } }, inRoom);
	assert.equal(event.killerId, "player_a");
	assert.equal(event.cause, "projectile");
	assert.equal(event.weaponId, "rifle_01");
	assert.equal(event.headshot, true);
	assert.equal(event.distance, 50);
	assert.equal(event.killerDamage, 40);
	assert.equal(clientSchema.parsePlayerKilledEvent(event)?.killerId, "player_a", "server output passes client validation");
});

test("forged hits are rejected: unknown id, self hit, replay, expired, inflated damage", () => {
	const clock = makeClock();
	const combat = new CombatTracker(clock.now);
	const shot = combat.registerShot("r", "player_a", { damage: 99999, origin, weaponId: null, weaponLabel: null });
	assert.equal(shot.damage, serverSchema.DEATH_LIMITS.maxDamagePerHit, "shot damage is clamped");

	assert.equal(combat.recordHit("r", "player_v", { projectileId: "player_x#1", damage: 10 }).ok, false);
	assert.equal(combat.recordHit("r", "player_a", { projectileId: shot.projectileId, damage: 10 }).ok, false, "self hit");
	assert.equal(combat.recordHit("r", "player_v", { projectileId: shot.projectileId, damage: 1e9 }).ok, true);
	assert.equal(combat.recordHit("r", "player_v", { projectileId: shot.projectileId, damage: 10 }).ok, false, "replay");

	const event = combat.recordDeath("r", "player_v", { cause: "damage" }, {}, inRoom);
	assert.equal(event.damageTaken, serverSchema.DEATH_LIMITS.maxDamagePerHit, "victim cannot report more than the shot carried");

	const late = combat.registerShot("r", "player_a", { damage: 10, origin, weaponId: null, weaponLabel: null });
	clock.t += serverSchema.DEATH_LIMITS.shotTtlMs + 1;
	combat.recordRespawn("r", "player_w");
	assert.equal(combat.recordHit("r", "player_w", { projectileId: late.projectileId, damage: 10 }).ok, false, "expired");
});

test("a victim naming a projectile that never hit them cannot frame another player", () => {
	const clock = makeClock();
	const combat = new CombatTracker(clock.now);
	const innocent = combat.registerShot("r", "player_i", { damage: 10, origin, weaponId: null, weaponLabel: null });
	const event = combat.recordDeath("r", "player_v", { cause: "damage", projectileId: innocent.projectileId }, {}, inRoom);
	assert.equal(event.killerId, null, "no credit without a verified hit");
	assert.equal(event.weaponId, null);
	assert.deepEqual(event.assistIds, []);
});

test("assists, duplicate deaths, respawn and rate limit", () => {
	const clock = makeClock();
	const combat = new CombatTracker(clock.now);
	for (const [shooter, dmg] of [["player_b", 30], ["player_c", 20], ["player_a", 60]]) {
		const s = combat.registerShot("r", shooter, { damage: dmg, origin, weaponId: null, weaponLabel: null });
		combat.recordHit("r", "player_v", { projectileId: s.projectileId, damage: dmg });
	}
	const event = combat.recordDeath("r", "player_v", { cause: "fall" }, {}, inRoom);
	assert.equal(event.killerId, "player_a", "knocked off: last damager gets the kill");
	assert.equal(event.cause, "fall");
	assert.deepEqual(event.assistIds, ["player_b", "player_c"]);
	assert.equal(combat.recordDeath("r", "player_v", { cause: "fall" }, {}, inRoom), null, "dead players cannot die twice");
	assert.equal(combat.isDead("r", "player_v"), true);
	assert.equal(combat.recordRespawn("r", "player_v"), true);
	assert.equal(combat.isDead("r", "player_v"), false);

	let accepted = 0;
	for (let i = 0; i < 100; i++) if (combat.registerShot("r", "player_spam", { damage: 1, origin, weaponId: null, weaponLabel: null })) accepted++;
	assert.equal(accepted, serverSchema.DEATH_LIMITS.maxShotsPerSecond);
});

test("labels and names are sanitized; catalog ids are pattern-checked", () => {
	assert.equal(serverSchema.sanitizePlayerName("  <b>Bad‮Name</b>\u0000 ", "x"), "bBadName/b");
	assert.equal(serverSchema.sanitizePlayerName("", "anon"), "anon");
	assert.equal(serverSchema.sanitizePlayerName("x".repeat(100), "anon").length, 24);
	assert.equal(serverSchema.sanitizeCatalogId("rifle_01"), "rifle_01");
	assert.equal(serverSchema.sanitizeCatalogId("javascript:alert(1)"), null);
	assert.equal(serverSchema.sanitizeCatalogId("../../etc"), null);
});

test("client drops malformed or tampered playerKilled events", () => {
	const base = { type: "playerKilled", v: 1, victimId: "player_v", killerId: "player_a", assistIds: [], cause: "projectile", weaponId: "rifle", weaponLabel: "Rifle", killerDamage: 10, damageTaken: 10, distance: 12, headshot: false, serverTime: 1 };
	assert.ok(clientSchema.parsePlayerKilledEvent(base));
	assert.equal(clientSchema.parsePlayerKilledEvent({ ...base, cause: "nuke" }), null);
	assert.equal(clientSchema.parsePlayerKilledEvent({ ...base, victimId: "<img src=x>" }), null);
	assert.equal(clientSchema.parsePlayerKilledEvent({ ...base, v: 2 }), null);
	assert.equal(clientSchema.parsePlayerKilledEvent({ ...base, weaponId: "url(javascript:x)" }).weaponId, null);
	assert.equal(clientSchema.parsePlayerKilledEvent({ ...base, distance: 1e12 }).distance, clientSchema.DEATH_LIMITS.maxDistance);
	assert.deepEqual(clientSchema.parsePlayerKilledEvent({ ...base, assistIds: ["player_a", "player_v", "player_b", "x y"] }).assistIds, ["player_b"]);
});

test("sanitizeText / sanitizeColor", () => {
	assert.equal(sanitizeText("  hola​   mundo  ", 64), "hola mundo");
	assert.equal(sanitizeText("abcdef", 3), "abc");
	assert.equal(sanitizeText(null, 10, "fb"), "fb");
	assert.equal(sanitizeColor("#ff00aa"), "#ff00aa");
	assert.equal(sanitizeColor("rgba(1, 2, 3, .5)"), "rgba(1, 2, 3, .5)");
	assert.equal(sanitizeColor("red; background:url(x)"), "#ffffff");
	assert.equal(sanitizeColor("url(javascript:1)", "#000"), "#000");
});

function createOnlineGame() {
	const listeners = {};
	const sent = [];
	const character = {
		isDead: false, currentHealth: 100, maxHealth: 100, respawns: -1, respawnDelay: 2, explodeOnDeath: false,
		startPosition: { x: 0, y: 5, z: 0, clone: () => ({ x: 0, y: 5, z: 0 }) },
		rigidBody: { setTranslation() {}, setLinvel() {} },
		emit(name, payload) { (listeners[name] || []).forEach((fn) => fn(payload)); },
		on(name, fn) { (listeners[name] ||= []).push(fn); },
		endRespawnProtection() {}, startRespawnProtection() {},
		respawnAt() { this.isDead = false; this.currentHealth = this.maxHealth; },
	};
	const networkManager = {
		playerId: "player_v",
		isConnected: true,
		remotePlayers: new Map([["player_a", { playerId: "player_a", playerName: "Ana​<script>" }]]),
		deadPlayerIds: new Set(),
		sendPlayerDied(cause, projectileId) { sent.push({ type: "playerDied", cause, projectileId }); return true; },
		sendPlayerRespawn() { sent.push({ type: "playerRespawn" }); },
		isPlayerDead(id) { return this.deadPlayerIds.has(id); },
	};
	return { character, networkManager, sent, gameConfig: { sequences: [] }, emitSignal() {} };
}

test("DeathManager: local callers cannot inject killer data; server event fills it", () => {
	const game = createOnlineGame();
	const dm = new DeathManager(game);
	game.deathManager = dm;
	let shown = null;
	dm.deathScreen.show = (state) => { shown = state; };

	dm.handleDeath({ cause: "damage", projectileId: "player_a#1", killerName: "FAKE", killerId: "player_z", verified: true });
	assert.deepEqual(game.sent[0], { type: "playerDied", cause: "damage", projectileId: "player_a#1" });
	assert.equal(shown, null, "waits for the verified event before showing");

	dm.handleVerifiedKill({ type: "playerKilled", v: 1, victimId: "player_v", killerId: "player_a", assistIds: [], cause: "projectile", weaponId: "rifle", weaponLabel: "Rifle", killerDamage: 100, damageTaken: 100, distance: 20, headshot: true, serverTime: 1 });
	assert.ok(shown, "shown as soon as the verified event arrives");
	assert.equal(shown.context.killerId, "player_a");
	assert.equal(shown.context.killerName, "Ana<script>", "name resolved locally by id and sanitized (rendered via textContent)");
	assert.equal(shown.context.killerWeapon, "Rifle");
	assert.equal(shown.context.isHeadshot, true);
	assert.equal(shown.context.verified, true);
	assert.equal(shown.context.projectileId, undefined);

	dm.executeRespawn({ force: true });
	assert.equal(game.sent.at(-1).type, "playerRespawn");
	dm.destroy();
});

test("DeathManager: shows without killer data if the server never answers", async () => {
	const game = createOnlineGame();
	const dm = new DeathManager(game);
	let shown = null;
	dm.deathScreen.show = (state) => { shown = state; };
	dm.handleDeath({ cause: "fall", killerName: "FAKE" });
	await new Promise((r) => setTimeout(r, 450));
	assert.ok(shown);
	assert.equal(shown.context.killerName, undefined);
	dm.destroy();
});

test("DeathManager: spectator peers use the server alive set, not client flags", () => {
	const game = createOnlineGame();
	game.networkManager.remotePlayers = new Map([
		["player_a", { playerId: "player_a", state: { isDead: true } }], // lies: claims dead, is alive
		["player_b", { playerId: "player_b", state: { isDead: false } }], // lies: claims alive, is dead
	]);
	game.networkManager.deadPlayerIds.add("player_b");
	const dm = new DeathManager(game);
	const peers = dm.getAvailableSpectatorPeers({ spectator: { allowFollow: true } });
	assert.deepEqual(peers.map((p) => p.playerId), ["player_a"]);
	dm.destroy();
});
