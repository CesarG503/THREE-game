import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";

const files = ["src/client/platform/auth.ts", "src/client/platform/api.ts", "src/client/platform/social.ts"];
const joined = files.map((file) => readFileSync(file, "utf8").replace(/^import .*;\s*$/gm, "")).join("\n");
const source = ts.transpileModule(joined, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const load = () => import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}#${Math.random()}`);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const snapshot = () => ({ friends: [{ id: "a", username: "a", displayName: "Ana", presence: { status: "offline", game: null, joinable: false } }, { id: "b", username: "b", displayName: "Beto", presence: { status: "offline", game: null, joinable: false } }], incoming: [], outgoing: [], blocked: [], settings: { presence: "ONLINE", showGame: true, allowRequests: true, allowInvites: true, personalization: false, likedGenres: [] }, isModerator: false });

test("conexión, presencia, reconexión, ajustes, invitaciones y búsquedas", async () => {
	const realTimeout = globalThis.setTimeout, realClear = globalThis.clearTimeout, realRandom = Math.random;
	const timers = new Map(); let timerId = 0;
	globalThis.setTimeout = (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id; };
	globalThis.clearTimeout = (id) => timers.delete(id);
	Math.random = () => 0.5;
	globalThis.window = { addEventListener() {}, dispatchEvent() {}, location: { protocol: "https:", host: "example.test" } };
	globalThis.localStorage = { getItem: () => JSON.stringify({ session: { token: "secret", expiresAt: "2099-01-01" } }), removeItem() {} };
	const sockets = [];
	globalThis.WebSocket = class {
		constructor(url) { this.url = url; sockets.push(this); }
		send(value) { this.sent = JSON.parse(value); }
		close(code = 1000) { this.onclose?.({ code }); }
		message(message) { this.onmessage({ data: JSON.stringify(message) }); }
	};
	let settingsFail = false; const searches = new Map();
	globalThis.fetch = async (url, options = {}) => {
		if (url.includes("/users?")) return new Promise((resolve) => searches.set(new URL(url, "https://example.test").searchParams.get("q"), resolve));
		if (url.endsWith("/settings") && settingsFail) return { ok: false, json: async () => ({ error: "No guardado" }) };
		return { ok: true, json: async () => snapshot() };
	};
	try {
		const { social, createUserSearch } = await load();
		social.start(); social.start(); assert.equal(sockets.length, 1);
		assert.equal(sockets[0].url, "wss://example.test/ws/social");
		sockets[0].onopen(); assert.deepEqual(sockets[0].sent, { type: "auth", token: "secret" });
		sockets[0].message({ type: "ready", snapshot: snapshot() });
		const other = social.state.snapshot.friends[1];
		sockets[0].message({ type: "presence", userId: "a", presence: { status: "online", game: null, joinable: false } });
		assert.equal(social.state.snapshot.friends[0].presence.status, "online"); assert.equal(social.state.snapshot.friends[1], other);
		settingsFail = true; const save = social.updateSettings({ showGame: false }); assert.equal(social.state.snapshot.settings.showGame, false); await assert.rejects(save); assert.equal(social.state.snapshot.settings.showGame, true);
		sockets[0].message({ type: "invite", invite: { id: "i", from: { id: "a", username: "a", displayName: "Ana" }, game: { slug: "wall", name: "The Wall" }, expiresAt: new Date(Date.now() + 1000).toISOString() } });
		assert.equal(social.state.invites.length, 1); const expiry = [...timers.values()].find((item) => item.delay <= 1000); const originalNow = Date.now; Date.now = () => originalNow() + 2000; expiry.fn(); Date.now = originalNow; assert.equal(social.state.invites.length, 0);
		let found = []; const search = createUserSearch((items) => { found = items; });
		search.search("ana"); [...timers.values()].find((item) => item.delay === 300).fn(); await tick();
		search.search("beto"); [...timers.values()].filter((item) => item.delay === 300).at(-1).fn(); await tick();
		searches.get("beto")({ ok: true, json: async () => [{ id: "b" }] }); await tick();
		searches.get("ana")({ ok: true, json: async () => [{ id: "a" }] }); await tick(); assert.equal(found[0].id, "b"); search.stop();
		sockets[0].close(1006); assert.equal(social.state.status, "offline"); const reconnect = [...timers.values()].find((item) => item.delay === 1000); assert.ok(reconnect); reconnect.fn(); assert.equal(sockets.length, 2);
		sockets[1].close(4401); assert.match(social.state.error, /Sesi/); assert.equal(social.state.status, "offline");
		const before = sockets.length; for (const item of [...timers.values()]) if (item.delay === 1000) item.fn(); assert.equal(sockets.length, before);
		social.stop();
	} finally { globalThis.setTimeout = realTimeout; globalThis.clearTimeout = realClear; Math.random = realRandom; }
});
