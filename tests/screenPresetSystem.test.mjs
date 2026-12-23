import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());

const {
	SCREEN_EXPERIENCE_VERSION,
	createDefaultScreenExperience,
	extractScreenAssetIds,
	normalizeMapScreensConfig,
	normalizeScreenExperience,
} = await server.ssrLoadModule("/src/client/types/screenExperience.types.ts");

const {
	createScreenPresetService,
	normalizeScreenPresetData,
	normalizeScreenPresetKind,
} = await server.ssrLoadModule("/server/services/ScreenPresetService.ts");

function createMockScreenPresetDb() {
	let seq = 1;
	const presets = new Map();
	const versions = new Map(); // presetId -> version[]

	function hydrate(preset) {
		const list = [...(versions.get(preset.id) ?? [])].sort((a, b) => b.version - a.version);
		return {
			...preset,
			owner: preset.ownerId
				? { id: preset.ownerId, username: `user_${preset.ownerId}`, displayName: `User ${preset.ownerId}` }
				: null,
			versions: list,
		};
	}

	function matchesWhere(preset, where = {}) {
		if (where.kind && (where.kind.in ? !where.kind.in.includes(preset.kind) : preset.kind !== where.kind)) return false;
		if (where.ownerId && preset.ownerId !== where.ownerId) return false;
		if (typeof where.isPublished === "boolean" && preset.isPublished !== where.isPublished) return false;
		if (Array.isArray(where.OR)) {
			const matched = where.OR.some((clause) => {
				if (clause.id !== undefined && preset.id === clause.id) return true;
				if (clause.slug !== undefined && preset.slug === clause.slug) return true;
				if (typeof clause.isPublished === "boolean" && preset.isPublished === clause.isPublished) return true;
				if (clause.ownerId !== undefined && preset.ownerId === clause.ownerId) return true;
				return false;
			});
			if (!matched) return false;
		}
		return true;
	}

	const tx = {
		screenPreset: {
			async create({ data }) {
				const now = new Date();
				const record = {
					id: `sp_${seq++}`,
					slug: data.slug,
					name: data.name,
					description: data.description ?? null,
					kind: data.kind,
					ownerId: data.ownerId ?? null,
					currentVersionId: null,
					isPublished: Boolean(data.isPublished),
					createdAt: now,
					updatedAt: now,
				};
				presets.set(record.id, record);
				versions.set(record.id, []);
				return { id: record.id };
			},
			async update({ where, data }) {
				const record = presets.get(where.id);
				if (!record) throw new Error("Not found");
				Object.assign(record, data, { updatedAt: new Date() });
				return hydrate(record);
			},
		},
		screenPresetVersion: {
			async create({ data }) {
				const versionRecord = {
					id: `spv_${seq++}`,
					presetId: data.presetId,
					version: data.version,
					data: structuredClone(data.data),
					notes: data.notes ?? null,
					createdAt: new Date(),
				};
				const list = versions.get(data.presetId) ?? [];
				list.push(versionRecord);
				versions.set(data.presetId, list);
				return { id: versionRecord.id };
			},
		},
	};

	return {
		screenPreset: {
			async findMany({ where, take = 100 }) {
				return Array.from(presets.values())
					.filter((p) => matchesWhere(p, where))
					.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
					.slice(0, take)
					.map(hydrate);
			},
			async findFirst({ where }) {
				const found = Array.from(presets.values()).find((p) => matchesWhere(p, where));
				return found ? hydrate(found) : null;
			},
			async findUnique({ where }) {
				const found = Array.from(presets.values()).find((p) => p.slug === where.slug);
				return found ? { id: found.id } : null;
			},
			async delete({ where }) {
				presets.delete(where.id);
				versions.delete(where.id);
				return { id: where.id };
			},
		},
		async $transaction(fn) {
			return fn(tx);
		},
	};
}

test("ScreenExperience (client) - normaliza fases/tracks reutilizando deathExperience y campos propios", () => {
	const loadingDefault = createDefaultScreenExperience("LOADING");
	assert.equal(loadingDefault.version, SCREEN_EXPERIENCE_VERSION);
	assert.equal(loadingDefault.kind, "LOADING");
	assert.equal(loadingDefault.progressBinding.enabled, true);
	assert.equal(loadingDefault.phases.length, 1);

	const raw = {
		version: 1,
		kind: "transition",
		minDurationMs: 999_999,
		progressBinding: {
			enabled: true,
			mode: "timeline",
			targetId: "track_bar",
			labelTemplate: "  Cargando\u0000 {percent}%  ",
			showPercent: true,
			showStage: false,
		},
		assets: {
			backgroundVideoAssetId: "asset_vid_01",
			musicAssetId: "asset_bgm_02",
			logoAssetId: "invalid id with spaces!",
			extraAssetIds: ["asset_extra_1", "asset_extra_1", "bad/url", "asset_extra_2"],
		},
		basic: {
			tone: "dramatic",
			palette: { accent: "#ff00aa", background: "not-a-color" },
			title: "  ENTRANDO AL MAPA\u0000 ",
			subtitle: "Prepárate",
		},
		phases: [
			{
				id: "intro",
				name: "  Entrada\u0000 ",
				advance: { kind: "time", durationMs: 90_000 },
				tracks: [
					{
						id: "t1",
						name: "Fade",
						moduleId: "hud_fade",
						lane: "hud",
						enabled: true,
						startTime: -10,
						duration: 50_000,
						params: { opacity: 0.8, label: "x".repeat(200) },
						keyframes: [
							{ time: 0, property: "opacity", value: 0, easing: "easeOutQuad" },
							{ time: 500, property: "__proto__.evil", value: 1, easing: "linear" },
						],
					},
				],
			},
			{
				id: "intro", // duplicate id should be deduped
				name: "Salida",
				advance: { kind: "time", durationMs: 400 },
				tracks: [],
			},
		],
		world: { timeScale: 0.5, desaturate: 2, freezeMs: 8000, sky: "11" },
	};

	const normalized = normalizeScreenExperience(raw);
	assert.equal(normalized.kind, "TRANSITION");
	assert.equal(normalized.minDurationMs, 60_000);
	assert.equal(normalized.progressBinding.mode, "timeline");
	assert.equal(normalized.progressBinding.targetId, "track_bar");
	assert.equal(normalized.progressBinding.labelTemplate, "Cargando {percent}%");
	assert.equal(normalized.assets.backgroundVideoAssetId, "asset_vid_01");
	assert.equal(normalized.assets.logoAssetId, undefined);
	assert.deepEqual(normalized.assets.extraAssetIds, ["asset_extra_1", "asset_extra_2"]);
	assert.deepEqual(extractScreenAssetIds(normalized), ["asset_vid_01", "asset_bgm_02", "asset_extra_1", "asset_extra_2"]);
	assert.equal(normalized.basic.palette.accent, "#ff00aa");
	assert.equal(normalized.basic.palette.background, "#090b0e");
	assert.equal(normalized.basic.title, "ENTRANDO AL MAPA");
	assert.equal(normalized.phases.length, 2);
	assert.equal(normalized.phases[0].id, "intro");
	assert.equal(normalized.phases[1].id, "intro_1");
	assert.equal(normalized.phases[0].advance.durationMs, 60_000);
	assert.equal(normalized.phases[0].tracks[0].startTime, 0);
	assert.equal(normalized.phases[0].tracks[0].duration, 30_000);
	assert.equal(normalized.phases[0].tracks[0].params.label.length, 120);
	assert.equal(normalized.phases[0].tracks[0].keyframes.length, 1);
	assert.deepEqual(normalized.world, { timeScale: 0.5, desaturate: 1, freezeMs: 5000, sky: "11" });
});

test("MapScreensConfig - normaliza referencias opcionales y mantiene compatibilidad con mapas existentes", () => {
	assert.deepEqual(normalizeMapScreensConfig(undefined), {});
	assert.deepEqual(normalizeMapScreensConfig(null), {});
	assert.deepEqual(normalizeMapScreensConfig("invalid"), {});

	const normalized = normalizeMapScreensConfig({
		loadingPresetId: "  preset_load_1  ",
		transitionInPresetId: "preset-in-2",
		transitionOutPresetId: "bad id with spaces",
		extraField: "ignored",
	});

	assert.deepEqual(normalized, {
		loadingPresetId: "preset_load_1",
		transitionInPresetId: "preset-in-2",
	});
});

test("ScreenPresetService normalizer (server) - valida estructura, inyecciones y limite de tamaño", () => {
	assert.equal(normalizeScreenPresetKind("loading"), "LOADING");
	assert.equal(normalizeScreenPresetKind("TRANSITION"), "TRANSITION");
	assert.throws(() => normalizeScreenPresetKind("CREDITS"), { status: 400 });

	// Payload no objeto
	assert.throws(() => normalizeScreenPresetData("nope", "LOADING"), { status: 400 });
	assert.throws(() => normalizeScreenPresetData([], "LOADING"), { status: 400 });

	// Inyección de __proto__ (incluso anidada)
	const evilPayload = JSON.parse(
		'{"version":1,"kind":"LOADING","phases":[{"id":"p1","tracks":[{"id":"t1","moduleId":"hud_bar","params":{"__proto__":{"polluted":true}}}]}]}',
	);
	assert.throws(() => normalizeScreenPresetData(evilPayload, "LOADING"), { status: 400 });

	// Versión incompatible
	assert.throws(() => normalizeScreenPresetData({ version: 99, kind: "LOADING" }, "LOADING"), { status: 400 });

	// Kind inconsistente
	assert.throws(() => normalizeScreenPresetData({ version: 1, kind: "TRANSITION" }, "LOADING"), { status: 400 });

	// Asset inválido
	assert.throws(
		() => normalizeScreenPresetData({ version: 1, kind: "LOADING", assets: { backgroundVideoAssetId: "http://evil.com/x.mp4" } }, "LOADING"),
		{ status: 400 },
	);

	// Modo progressBinding inválido
	assert.throws(
		() => normalizeScreenPresetData({ version: 1, kind: "LOADING", progressBinding: { enabled: true, mode: "invalid" } }, "LOADING"),
		{ status: 400 },
	);

	// Excede límite de cuerpo (2MB)
	assert.throws(
		() => normalizeScreenPresetData({ version: 1, kind: "LOADING", basic: { title: "a".repeat(2 * 1024 * 1024 + 64) } }, "LOADING"),
		{ status: 413 },
	);

	// Payload válido
	const valid = normalizeScreenPresetData(
		{
			version: 1,
			kind: "LOADING",
			minDurationMs: 1200,
			progressBinding: { enabled: true, mode: "bar", showPercent: true },
			assets: { backgroundVideoAssetId: "vid_123", musicAssetId: "snd_456" },
			phases: [
				{
					id: "load_main",
					name: "Principal",
					advance: { kind: "time", durationMs: 2000 },
					tracks: [
						{
							id: "tr_1",
							name: "Barra",
							moduleId: "hud_progress",
							lane: "hud",
							enabled: true,
							startTime: 0,
							duration: 2000,
							params: { height: 8 },
							keyframes: [{ time: 0, property: "opacity", value: 1, easing: "linear" }],
						},
					],
				},
			],
		},
		"LOADING",
	);

	assert.equal(valid.version, 1);
	assert.equal(valid.kind, "LOADING");
	assert.equal(valid.minDurationMs, 1200);
	assert.equal(valid.assets.backgroundVideoAssetId, "vid_123");
	assert.equal(valid.phases.length, 1);
	assert.equal(valid.phases[0].tracks.length, 1);
});

test("ScreenPresetService - CRUD completo, versionado incremental, slugs únicos y permisos", async () => {
	const db = createMockScreenPresetDb();
	const service = createScreenPresetService(db);

	const v1Data = {
		version: 1,
		kind: "LOADING",
		minDurationMs: 800,
		progressBinding: { enabled: true, mode: "bar", showPercent: true },
		assets: { backgroundVideoAssetId: "asset_vid_1" },
		phases: [{ id: "p1", name: "Carga", advance: { kind: "time", durationMs: 1500 }, tracks: [] }],
	};

	// Crear preset privado (v1)
	const created = await service.createScreenPreset(
		{
			name: "Carga Neon",
			description: "Pantalla futurista",
			kind: "LOADING",
			isPublished: false,
			data: v1Data,
			notes: "Primera versión",
		},
		"owner_1",
	);

	assert.equal(created.slug, "carga-neon");
	assert.equal(created.kind, "LOADING");
	assert.equal(created.version, 1);
	assert.equal(created.versionCount, 1);
	assert.equal(created.phaseCount, 1);
	assert.equal(created.data.minDurationMs, 800);

	// Slug duplicado genera sufijo incremental
	const second = await service.createScreenPreset(
		{
			name: "Carga Neon",
			kind: "TRANSITION",
			isPublished: true,
			data: { version: 1, kind: "TRANSITION", minDurationMs: 300, phases: [] },
		},
		"owner_2",
	);
	assert.equal(second.slug, "carga-neon-2");
	assert.equal(second.kind, "TRANSITION");

	// Permisos de lectura en preset privado
	await assert.rejects(() => service.getScreenPreset(created.id, null), { status: 403 });
	await assert.rejects(() => service.getScreenPreset(created.id, "owner_2"), { status: 403 });
	const ownerRead = await service.getScreenPreset(created.slug, "owner_1");
	assert.equal(ownerRead.id, created.id);

	// Listado por scope y kind
	const publicList = await service.listScreenPresets("public", null);
	assert.equal(publicList.length, 1);
	assert.equal(publicList[0].id, second.id);
	assert.equal(publicList[0].data, undefined);

	const mineList = await service.listScreenPresets("mine", "owner_1", "LOADING", true);
	assert.equal(mineList.length, 1);
	assert.equal(mineList[0].id, created.id);
	assert.ok(mineList[0].data);

	const allForOwner1 = await service.listScreenPresets("all", "owner_1");
	assert.equal(allForOwner1.length, 2);

	// Actualización de solo metadata NO crea nueva versión
	const metaUpdated = await service.updateScreenPreset(
		created.id,
		{ isPublished: true, description: "Ahora pública" },
		"owner_1",
	);
	assert.equal(metaUpdated.version, 1);
	assert.equal(metaUpdated.versionCount, 1);
	assert.equal(metaUpdated.isPublished, true);

	// Nueva versión via createScreenPresetVersion crea v2
	const v2 = await service.createScreenPresetVersion(
		created.id,
		{
			data: { ...v1Data, minDurationMs: 1500 },
			notes: "Sube duración mínima",
		},
		"owner_1",
	);
	assert.equal(v2.version, 2);
	assert.equal(v2.versionCount, 2);
	assert.equal(v2.data.minDurationMs, 1500);

	// Obtener versión histórica específica v1
	const historicV1 = await service.getScreenPreset(created.id, "owner_1", 1);
	assert.equal(historicV1.version, 1);
	assert.equal(historicV1.data.minDurationMs, 800);

	// Solo el dueño puede modificar o borrar
	await assert.rejects(() => service.updateScreenPreset(created.id, { name: "Hack" }, "owner_2"), { status: 403 });
	await assert.rejects(() => service.createScreenPresetVersion(created.id, { data: v1Data }, "owner_2"), { status: 403 });
	await assert.rejects(() => service.deleteScreenPreset(created.id, "owner_2"), { status: 403 });

	// createScreenPresetVersion sin data rechaza con 400
	await assert.rejects(() => service.createScreenPresetVersion(created.id, {}, "owner_1"), { status: 400 });

	// Borrado por el dueño y 404 posterior
	const deleted = await service.deleteScreenPreset(created.id, "owner_1");
	assert.deepEqual(deleted, { ok: true, id: created.id });
	await assert.rejects(() => service.getScreenPreset(created.id, "owner_1"), { status: 404 });
});

test("ScreenPresetService - un preset publicado no puede depender de recursos privados", async () => {
	const db = createMockScreenPresetDb();
	const assets = { a_priv: { id: "a_priv", name: "tono privado", visibility: "PRIVATE" }, a_open: { id: "a_open", name: "tono", visibility: "UNLISTED" } };
	db.asset = { async findMany({ where }) { return where.id.in.map((id) => assets[id]).filter(Boolean); } };
	const service = createScreenPresetService(db);
	const data = (assetId) => ({ version: 1, kind: "LOADING", minDurationMs: 800, progressBinding: { enabled: false, mode: "none" }, assets: { musicAssetId: assetId }, phases: [] });
	await assert.rejects(service.createScreenPreset({ name: "Pública", kind: "LOADING", isPublished: true, data: data("a_priv") }, "u1"), /recursos privados.*tono privado/);
	const priv = await service.createScreenPreset({ name: "Privada", kind: "LOADING", isPublished: false, data: data("a_priv") }, "u1");
	await assert.rejects(service.updateScreenPreset(priv.id, { isPublished: true }, "u1"), /recursos privados/);
	await service.updateScreenPreset(priv.id, { data: data("a_open") }, "u1");
	const published = await service.updateScreenPreset(priv.id, { isPublished: true }, "u1");
	assert.equal(published.isPublished, true);
	await assert.rejects(service.createScreenPresetVersion(priv.id, { data: data("a_priv") }, "u1"), /recursos privados/, "a new version of a public preset is checked too");
	const svc = await server.ssrLoadModule("/server/services/ScreenPresetService.ts");
	assert.deepEqual(svc.collectAssetIds({ motion: { audio: [{ assetId: "x" }], layers: [{ assetId: "y" }] }, assets: { extraAssetIds: ["z"] } }).sort(), ["x", "y", "z"]);
});

test("ScreenPresetService - presets de muerte: composición obligatoria, validada como muerte y fuera de las listas de carga", async () => {
	const db = createMockScreenPresetDb();
	const service = createScreenPresetService(db);
	const fs = await import("node:fs");
	const requiem = JSON.parse(fs.readFileSync(new URL("./fixtures/requiem-death.json", import.meta.url), "utf8"));
	assert.equal(normalizeScreenPresetKind("death"), "DEATH");
	assert.throws(() => normalizeScreenPresetData({ version: 1, kind: "DEATH" }), /composición Viper Motion/);
	const loadingOnly = { ...requiem, layers: [...requiem.layers, { id: "zz", type: "action_button", content: "x", action: "respawn" }] };
	assert.doesNotThrow(() => normalizeScreenPresetData({ version: 1, kind: "DEATH", motion: requiem }), "RÉQUIEM is a valid death composition");
	assert.ok(normalizeScreenPresetData({ version: 1, kind: "DEATH", motion: loadingOnly }).motion, "death layers are allowed in a death preset");
	const death = await service.createScreenPreset({ name: "Réquiem", kind: "DEATH", isPublished: true, data: { version: 1, kind: "DEATH", motion: requiem } }, "u1");
	await service.createScreenPreset({ name: "Carga", kind: "LOADING", isPublished: true, data: { version: 1, kind: "LOADING", phases: [] } }, "u1");
	const byDefault = await service.listScreenPresets(null, null);
	assert.deepEqual(byDefault.map((p) => p.kind), ["LOADING"], "a list that names no kind keeps offering only screen-slot kinds");
	const deaths = await service.listScreenPresets(null, null, "DEATH", true);
	assert.deepEqual(deaths.map((p) => p.id), [death.id]);
	assert.equal(deaths[0].data.motion.name, requiem.name);
});
