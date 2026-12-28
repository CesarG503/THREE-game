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
	createScreenPresetService,
	ScreenPresetValidationError,
	extractMapScreenPresetRefs,
} = await server.ssrLoadModule("/server/services/ScreenPresetService.ts");

const { getScreenPreset: clientGetScreenPreset } = await server.ssrLoadModule("/src/client/platform/api.ts");
const {
	playScreenPreset,
	resolveScreenPreset,
} = await server.ssrLoadModule("/src/client/managers/screens/ScreenExperiencePlayer.ts");

function createMockDb({ presets = [], maps = [] } = {}) {
	const presetRows = presets.map((p) => ({ ...p, versions: [...(p.versions ?? [])] }));
	const mapRows = maps.map((m) => ({ ...m, versions: [...(m.versions ?? [])] }));
	let seq = 1;

	const matchIdOrSlug = (row, where) => {
		if (!where) return true;
		if (Array.isArray(where.OR)) {
			return where.OR.some((clause) => {
				if (clause.id !== undefined && row.id === clause.id) return true;
				if (clause.slug !== undefined && row.slug === clause.slug) return true;
				return false;
			});
		}
		if (where.id !== undefined) return row.id === where.id;
		if (where.slug !== undefined) return row.slug === where.slug;
		return true;
	};

	const formatPreset = (p) => ({
		...p,
		versions: [...p.versions].sort((a, b) => b.version - a.version),
	});

	const db = {
		screenPreset: {
			async findMany({ where = {} } = {}) {
				return presetRows
					.filter((row) => {
						if (where.kind !== undefined && (where.kind?.in ? !where.kind.in.includes(row.kind) : row.kind !== where.kind)) return false;
						if (where.ownerId !== undefined && row.ownerId !== where.ownerId) return false;
						if (where.isPublished !== undefined && row.isPublished !== where.isPublished) return false;
						if (Array.isArray(where.OR)) {
							const ok = where.OR.some((clause) => {
								if (clause.isPublished !== undefined && row.isPublished === clause.isPublished) return true;
								if (clause.ownerId !== undefined && row.ownerId === clause.ownerId) return true;
								return false;
							});
							if (!ok) return false;
						}
						return true;
					})
					.map(formatPreset);
			},
			async findFirst({ where } = {}) {
				const found = presetRows.find((row) => matchIdOrSlug(row, where));
				return found ? formatPreset(found) : null;
			},
			async findUnique({ where } = {}) {
				const found = presetRows.find((row) => row.slug === where.slug);
				return found ? { id: found.id } : null;
			},
			async delete({ where } = {}) {
				const idx = presetRows.findIndex((row) => row.id === where.id);
				if (idx >= 0) presetRows.splice(idx, 1);
				return { id: where.id };
			},
		},
		gameMap: {
			async findFirst({ where, select } = {}) {
				const found = mapRows.find((row) => matchIdOrSlug(row, where));
				if (!found) return null;
				const sortedVersions = [...found.versions].sort((a, b) => b.version - a.version);
				const take = select?.versions?.take;
				return {
					...found,
					versions: typeof take === "number" ? sortedVersions.slice(0, take) : sortedVersions,
				};
			},
		},
		gameMapVersion: {
			async findUnique({ where } = {}) {
				for (const m of mapRows) {
					const found = m.versions.find((v) => v.id === where.id);
					if (found) return { ...found };
				}
				return null;
			},
		},
		async $transaction(fn) {
			return fn({
				screenPreset: {
					async create({ data }) {
						const now = new Date();
						const row = {
							id: `preset_${seq++}`,
							...data,
							owner: { id: data.ownerId, username: "owner", displayName: "Owner" },
							currentVersionId: null,
							createdAt: now,
							updatedAt: now,
							versions: [],
						};
						presetRows.push(row);
						return { id: row.id };
					},
					async update({ where, data }) {
						const row = presetRows.find((r) => r.id === where.id);
						Object.assign(row, data, { updatedAt: new Date() });
						return formatPreset(row);
					},
				},
				screenPresetVersion: {
					async create({ data }) {
						const row = presetRows.find((r) => r.id === data.presetId);
						const ver = {
							id: `ver_${seq++}`,
							...data,
							createdAt: new Date(),
						};
						row.versions.push(ver);
						return { id: ver.id };
					},
				},
			});
		},
	};

	return db;
}

function makePresetRecord({
	id,
	slug,
	name = "Private Screen",
	kind = "LOADING",
	isPublished = false,
	ownerId = "user_owner",
}) {
	const now = new Date("2026-01-01T00:00:00.000Z");
	return {
		id,
		slug,
		name,
		description: "Solo para mi mapa",
		kind,
		isPublished,
		ownerId,
		owner: { id: ownerId, username: "creator1", displayName: "Creator One" },
		currentVersionId: `${id}_v2`,
		createdAt: now,
		updatedAt: now,
		versions: [
			{
				id: `${id}_v1`,
				version: 1,
				notes: "Draft privado v1",
				createdAt: now,
				data: {
					version: 1,
					kind,
					minDurationMs: 250,
					progressBinding: { enabled: kind === "LOADING", mode: kind === "LOADING" ? "bar" : "none" },
					assets: {},
					basic: { tone: "neutral", palette: { accent: "#00d2ff", background: "#090b0e" }, title: "OLD DRAFT", subtitle: "" },
					phases: [],
				},
			},
			{
				id: `${id}_v2`,
				version: 2,
				notes: "Versión actual",
				createdAt: now,
				data: {
					version: 1,
					kind,
					minDurationMs: 400,
					progressBinding: { enabled: kind === "LOADING", mode: kind === "LOADING" ? "bar" : "none" },
					assets: {},
					basic: { tone: "neutral", palette: { accent: "#00d2ff", background: "#090b0e" }, title: "CURRENT", subtitle: "" },
					phases: [],
				},
			},
		],
	};
}

function makeMapRecord({ id, slug, isPublished, screens, currentVersionId, extraVersions = [] }) {
	const mainVerId = currentVersionId ?? `${id}_v1`;
	return {
		id,
		slug,
		isPublished,
		currentVersionId: mainVerId,
		versions: [
			...extraVersions,
			{
				id: mainVerId,
				version: extraVersions.length + 1,
				data: {
					gameConfig: {
						sequences: [],
						...(screens ? { screens } : {}),
					},
				},
			},
		],
	};
}

// ---------------------------------------------------------------------------
// 1. Private preset + published map referencing it → 200 for guest / other user
// ---------------------------------------------------------------------------

test("private preset referenced by a published map (loading, transitionIn, transitionOut) is readable by guest", async () => {
	const loadingPreset = makePresetRecord({ id: "p_load", slug: "priv-load", kind: "LOADING", isPublished: false });
	const transInPreset = makePresetRecord({ id: "p_in", slug: "priv-in", kind: "TRANSITION", isPublished: false });
	const transOutPreset = makePresetRecord({ id: "p_out", slug: "priv-out", kind: "TRANSITION", isPublished: false });

	const publishedMap = makeMapRecord({
		id: "map_pub_1",
		slug: "arena-publica",
		isPublished: true,
		screens: {
			loadingPresetId: "p_load",
			transitionInPresetId: "priv-in",
			transitionOutPresetId: "p_out",
		},
	});

	const db = createMockDb({
		presets: [loadingPreset, transInPreset, transOutPreset],
		maps: [publishedMap],
	});
	const service = createScreenPresetService(db, ScreenPresetValidationError);

	// Guest (userId = null) reading via map id & all 3 screen slots
	const loadDto = await service.getScreenPreset("p_load", null, null, "map_pub_1");
	assert.equal(loadDto.id, "p_load");
	assert.equal(loadDto.isPublished, false);
	assert.equal(loadDto.version, 2);
	assert.equal(loadDto.data.basic.title, "CURRENT");
	assert.equal(loadDto.currentVersion.version, 2);
	assert.equal("versions" in loadDto, false, "must not expose full version history");
	assert.deepEqual(Object.keys(loadDto.owner).sort(), ["displayName", "id", "username"]);

	// Guest trying to request older private ?version=1 still only receives the current/latest version
	const noOldDraft = await service.getScreenPreset("p_load", null, 1, "map_pub_1");
	assert.equal(noOldDraft.version, 2);
	assert.equal(noOldDraft.data.basic.title, "CURRENT");

	// Guest reading transitionIn referenced by slug, passing map slug
	const inDto = await service.getScreenPreset("p_in", null, null, "arena-publica");
	assert.equal(inDto.id, "p_in");
	assert.equal(inDto.kind, "TRANSITION");

	// Another authenticated user reading transitionOut
	const outDto = await service.getScreenPreset("p_out", "user_other", null, "map_pub_1");
	assert.equal(outDto.id, "p_out");
	assert.equal(outDto.kind, "TRANSITION");

	// extractMapScreenPresetRefs extracts unique trimmed refs from gameConfig.screens only
	assert.deepEqual(
		extractMapScreenPresetRefs({
			gameConfig: {
				screens: {
					loadingPresetId: " p_load ",
					transitionInPresetId: "p_in",
					transitionOutPresetId: "p_load",
					ignoredKey: "p_secret",
				},
			},
		}),
		["p_load", "p_in"],
	);
});

// ---------------------------------------------------------------------------
// 2. Private preset + unpublished map or non-referencing map → 403
// ---------------------------------------------------------------------------

test("private preset returns 403 when mapId is missing, unpublished, unknown, or does not reference it in current version", async () => {
	const privatePreset = makePresetRecord({ id: "p_priv", slug: "priv-only", kind: "LOADING", isPublished: false });
	const otherPreset = makePresetRecord({ id: "p_other", slug: "other-priv", kind: "LOADING", isPublished: false });

	const unpublishedMap = makeMapRecord({
		id: "map_draft",
		slug: "mapa-borrador",
		isPublished: false,
		screens: { loadingPresetId: "p_priv" },
	});

	const publishedOtherRefMap = makeMapRecord({
		id: "map_pub_other",
		slug: "mapa-sin-ref",
		isPublished: true,
		screens: { loadingPresetId: "p_other" },
	});

	const publishedRemovedRefMap = makeMapRecord({
		id: "map_pub_updated",
		slug: "mapa-actualizado",
		isPublished: true,
		currentVersionId: "map_pub_updated_v2",
		extraVersions: [
			{
				id: "map_pub_updated_v1",
				version: 1,
				data: { gameConfig: { screens: { loadingPresetId: "p_priv" } } },
			},
		],
		screens: {},
	});

	const db = createMockDb({
		presets: [privatePreset, otherPreset],
		maps: [unpublishedMap, publishedOtherRefMap, publishedRemovedRefMap],
	});
	const service = createScreenPresetService(db, ScreenPresetValidationError);

	const expect403 = async (fn, label) => {
		await assert.rejects(
			fn,
			(err) => err instanceof ScreenPresetValidationError && err.status === 403,
			label,
		);
	};

	await expect403(() => service.getScreenPreset("p_priv", null), "without mapId");
	await expect403(() => service.getScreenPreset("p_priv", null, null, "map_draft"), "unpublished map");
	await expect403(() => service.getScreenPreset("p_priv", "user_other", null, "map_draft"), "unpublished map (other user)");
	await expect403(() => service.getScreenPreset("p_priv", null, null, "map_pub_other"), "published map referencing another preset");
	await expect403(() => service.getScreenPreset("p_priv", null, null, "map_pub_updated"), "published map whose current version no longer references it");
	await expect403(() => service.getScreenPreset("p_priv", null, null, "nonexistent_map"), "non-existent map");

	// Owner can still read their own private preset (including older versions) without mapId
	const ownerV1 = await service.getScreenPreset("p_priv", "user_owner", 1);
	assert.equal(ownerV1.version, 1);
	assert.equal(ownerV1.data.basic.title, "OLD DRAFT");
});

// ---------------------------------------------------------------------------
// 3. Listings & mutation permissions stay strictly unchanged
// ---------------------------------------------------------------------------

test("private preset never appears in another user's or public listings and cannot be mutated by non-owners", async () => {
	const privatePreset = makePresetRecord({ id: "p_priv", slug: "priv-secret", isPublished: false, ownerId: "user_owner" });
	const publicPreset = makePresetRecord({ id: "p_pub", slug: "pub-shared", isPublished: true, ownerId: "user_owner" });
	const publishedMap = makeMapRecord({
		id: "map_pub",
		slug: "mapa-publico",
		isPublished: true,
		screens: { loadingPresetId: "p_priv" },
	});

	const db = createMockDb({ presets: [privatePreset, publicPreset], maps: [publishedMap] });
	const service = createScreenPresetService(db, ScreenPresetValidationError);

	const publicList = await service.listScreenPresets("public", null);
	assert.deepEqual(publicList.map((p) => p.id), ["p_pub"]);

	const otherAllList = await service.listScreenPresets("all", "user_other");
	assert.deepEqual(otherAllList.map((p) => p.id), ["p_pub"]);

	const otherMineList = await service.listScreenPresets("mine", "user_other");
	assert.deepEqual(otherMineList.map((p) => p.id), []);

	const ownerAllList = await service.listScreenPresets("all", "user_owner");
	assert.deepEqual(ownerAllList.map((p) => p.id).sort(), ["p_priv", "p_pub"]);

	// Non-owner cannot edit, create versions, or delete the private preset
	await assert.rejects(
		() => service.updateScreenPreset("p_priv", { name: "Hacked" }, "user_other"),
		(err) => err instanceof ScreenPresetValidationError && err.status === 403,
	);
	await assert.rejects(
		() => service.createScreenPresetVersion("p_priv", { data: { version: 1, kind: "LOADING", phases: [] } }, "user_other"),
		(err) => err instanceof ScreenPresetValidationError && err.status === 403,
	);
	await assert.rejects(
		() => service.deleteScreenPreset("p_priv", "user_other"),
		(err) => err instanceof ScreenPresetValidationError && err.status === 403,
	);
});

// ---------------------------------------------------------------------------
// 4. Client getScreenPreset / resolveScreenPreset / playScreenPreset send mapId & fall back on 403/404
// ---------------------------------------------------------------------------

test("client sends mapId query param when resolving/playing presets and falls back cleanly on 403/404", async () => {
	const originalFetch = globalThis.fetch;
	const originalWarn = console.warn;
	const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	const requestedUrls = [];
	const warnings = [];
	console.warn = (...args) => warnings.push(args.join(" "));

	try {
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			writable: true,
			enumerable: true,
			value: {
				getItem: () => null,
				setItem: () => {},
				removeItem: () => {},
				clear: () => {},
			},
		});
		globalThis.fetch = async (url) => {
			requestedUrls.push(String(url));
			const parsed = new URL(String(url), "http://viper.test");
			if (parsed.pathname.endsWith("/p_priv") && parsed.searchParams.get("mapId") === "map_pub") {
				return new Response(
					JSON.stringify({
						id: "p_priv",
						slug: "priv-load",
						name: "Priv",
						kind: "TRANSITION",
						isPublished: false,
						version: 1,
						versionCount: 1,
						phaseCount: 0,
						data: {
							version: 1,
							kind: "TRANSITION",
							minDurationMs: 0,
							progressBinding: { enabled: false, mode: "none" },
							assets: {},
							basic: { tone: "neutral", palette: { accent: "#00d2ff", background: "#090b0e" }, title: "OK", subtitle: "" },
							phases: [],
						},
					}),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}
			if (parsed.pathname.endsWith("/p_missing")) {
				return new Response(JSON.stringify({ error: "Screen preset no encontrado" }), {
					status: 404,
					headers: { "Content-Type": "application/json" },
				});
			}
			return new Response(JSON.stringify({ error: "No tienes permiso para ver este screen preset privado" }), {
				status: 403,
				headers: { "Content-Type": "application/json" },
			});
		};

		// Direct API helper sends ?mapId=
		const apiRes = await clientGetScreenPreset("p_priv", { mapId: "map_pub" });
		assert.equal(apiRes.id, "p_priv");
		assert.match(requestedUrls.at(-1), /\/api\/screen-presets\/p_priv\?mapId=map_pub$/);

		// resolveScreenPreset sends mapId and returns normalized experience
		const resolved = await resolveScreenPreset("p_priv", { mapId: "map_pub" });
		assert.ok(resolved);
		assert.equal(resolved.basic.title, "OK");
		assert.match(requestedUrls.at(-1), /\/api\/screen-presets\/p_priv\?mapId=map_pub$/);

		// playScreenPreset derives mapId from game.activePlatformMap.id when not passed directly
		const host = {
			now: () => 0,
			schedule: () => () => {},
			runPhase: () => {},
		};
		const played = await playScreenPreset("p_priv", {
			game: { activePlatformMap: { id: "map_pub" } },
			host,
		});
		assert.ok(played);
		assert.equal(played.isCompleted, true);
		assert.match(requestedUrls.at(-1), /\/api\/screen-presets\/p_priv\?mapId=map_pub$/);

		// 403 and 404 fall back to null without throwing
		const forbidden = await resolveScreenPreset("p_priv", { mapId: "map_other" });
		assert.equal(forbidden, null);
		assert.match(requestedUrls.at(-1), /\/api\/screen-presets\/p_priv\?mapId=map_other$/);

		const notFound = await playScreenPreset("p_missing", { mapId: "map_pub", host });
		assert.equal(notFound, null);
		assert.ok(warnings.length >= 2);
	} finally {
		globalThis.fetch = originalFetch;
		console.warn = originalWarn;
		if (originalLocalStorageDescriptor) {
			Object.defineProperty(globalThis, "localStorage", originalLocalStorageDescriptor);
		} else {
			delete globalThis.localStorage;
		}
	}
});
