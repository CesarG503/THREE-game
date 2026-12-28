// The "Nueva York" maps: the city prefab, a place to start in Times Square and motorbikes to go around.
// node scripts/maps/new-york.mjs --out <folder>   writes them, to import them from the editor
// VIPER_TOKEN=<session> node scripts/maps/new-york.mjs <http://server>   creates them there, or updates them, and publishes them
import { writeFileSync } from "node:fs";
import { createServer } from "vite";

const SKY = (n) => `skybox:/assets/skybox/Cubemap/Cubemap_Sky_${n}-512x512.png`;
const COMMON = { shapeType: "rect", mapSizeX: 1, mapSizeZ: 1, lightMode: "day", fallDeath: true, fallDeathY: -20, enableSunLight: true, enableAmbientLight: true, enableSkyboxFog: true };
/** The whole city late in the day, with everything the engine has to light it, and its middle for modest computers. */
const VERSIONS = [
	{
		name: "Nueva York", prefab: "new_york", description: "Manhattan de la calle 14 al Central Park a tamaño real, hecha con los registros de edificios de la ciudad.", screens: true,
		environment: {
			skyType: SKY("08"), viewDistance: 800, fogColor: "#d3cdc6", fogNear: 260, fogFar: 800, shadowQuality: "high",
			sunColor: "#ffd6a3", sunIntensity: 2.4, sunAzimuth: 235, sunElevation: 32, ambientColor: "#c3d2ea", ambientIntensity: 0.55, environmentIntensity: 1.1,
			cameraLayers: [{ effect: "ssao", enabled: true, strength: 0.5 }, { effect: "bloom", enabled: true, strength: 0.22 }, { effect: "vignette", enabled: true, strength: 0.3 }],
		},
	},
	{
		name: "Nueva York ligera", prefab: "new_york_midtown", description: "El centro de Manhattan, de la calle 22 a la 51, para equipos modestos.", screens: false,
		environment: { skyType: SKY("04"), viewDistance: 400, fogColor: "#c3d3e4", fogNear: 160, fogFar: 400, shadowQuality: "off", sunColor: "#fff1d6", sunIntensity: 1.5, sunAzimuth: 215, sunElevation: 48, ambientColor: "#dfe8f5", ambientIntensity: 0.75 },
	},
];
/** The built-in Viper Motion screen that takes the place of some printed advertisements: it moves and gives light.
 * Only one: the game draws every frame of each different screen on arrival, and four of them held a modest computer at 1 FPS for half a minute. */
const LIVE = "motion:template:motion_cortina";

export async function newYorkMaps() {
	const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
	try {
		const { collectionEntry } = await server.ssrLoadModule("/src/client/procedural/collection/Collection.ts");
		return VERSIONS.map((version) => {
			const { objects, hierarchy } = collectionEntry(version.prefab).data;
			// The prefab greets with its front, so east is -x and uptown is +z.
			const extra = (type, name, x, y, z, originalScale, color, turn = 0, more = {}) => { const uuid = `ny_${type}_${hierarchy.length}`; objects.push({ type, customName: name, color, originalScale, pos: { x, y, z }, rot: { x: 0, y: turn, z: 0 }, uuid, parentId: null, order: hierarchy.length, ...more }); hierarchy.push({ id: uuid, name, type, parentId: null, order: hierarchy.length, isGroup: false }); };
			extra("spawn_point", "Inicio en Times Square", 407, 0.08, 262, { x: 3, y: 0.05, z: 3, shapeType: "circle" }, 0xffc857);
			for (let i = 0; i < 4; i++) extra("motorbike", "Motocicleta", 414 + i * 2.5, 0.75, 252, { x: 0.85, y: 1.25, z: 2.4 }, 0xffffff, Math.PI);
			if (version.screens) objects.filter((o) => (o.customName === "Pantalla" || o.customName === "Anuncio norte") && o.originalScale.x < 1.6 * o.originalScale.y && o.originalScale.x > 0.9 * o.originalScale.y).forEach((o, i) => { if (i % 4 === 0) Object.assign(o, { texturePath: LIVE, textureSettings: { fitMode: "stretch" }, color: 0xffffff }); });
			return { name: version.name, description: version.description, data: { gameVersion: "1.0", objects, hierarchy, environmentConfig: { ...COMMON, ...version.environment } } };
		});
	} finally { await server.close(); }
}

if (process.argv[1]?.endsWith("new-york.mjs")) {
	const [target, folder] = process.argv.slice(2), maps = await newYorkMaps();
	if (target === "--out") for (const map of maps) writeFileSync(`${folder}/${map.name.toLowerCase().replaceAll(" ", "-")}.json`, JSON.stringify(map.data));
	else {
		const token = process.env.VIPER_TOKEN; if (!target || !token) throw new Error("Falta el servidor o VIPER_TOKEN");
		const call = async (route, method = "GET", body) => { const r = await fetch(`${target}/api${route}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); const json = await r.json(); if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(json).slice(0, 300)}`); return json; };
		const mine = (await call("/maps?scope=mine")).maps;
		for (const map of maps) {
			const old = mine.find((m) => m.name === map.name), body = { ...map, isPublished: true, identity: { genre: "exploration", tags: ["nueva york", "ciudad", "exploracion"], languages: ["es"] } };
			const saved = await call(old ? `/maps/${old.slug}` : "/maps", old ? "PUT" : "POST", body);
			console.log((saved.map ?? saved).slug, map.data.objects.length, "piezas");
		}
	}
}
