// Builds the lab's maps with the editor itself, so they are what a creator would get, and times each insertion.
import { account, api, launch, open } from "./lab.mjs";
export const SCENES = {
	"lab-vacia": [], "lab-basica": ["sofa", "oak_tree", "coffee_table"], "lab-mirador": ["mirador_house"], "lab-alameda-vacia": ["alameda_empty"], "lab-alameda": ["alameda_building"],
	"lab-tres-casas": ["mirador_house", "mirador_house", "mirador_house"], "lab-bosque": ["oak_tree", "cherry_tree", "maple_tree", "birch_tree", "fir_tree", "oak_tree", "cherry_tree", "bush", "flower_bed", "hedge", "palm_tree", "cypress"],
};
/** Inserts in the page like the library's button does and waits until the next frame is on screen. */
export const insert = (page, id, at) => page.evaluate(async ([id, at]) => {
	const game = window.__viperGame, explorer = game.editorExplorer;
	if (!explorer.cachedPrefabsList?.length) await explorer.loadLibraryPrefabs();
	const prefab = explorer.cachedPrefabsList.find((p) => p.id === `architecture:set_${id}`), place = explorer.calculateSpawnPlacement;
	if (at) explorer.calculateSpawnPlacement = () => at;
	explorer.selectedNodeId = null; game.editorSelection?.clear?.();
	const before = game.sceneManager.scene.children.length, t = performance.now();
	await explorer.handleInsertPrefab(prefab); const work = performance.now() - t;
	explorer.calculateSpawnPlacement = place;
	await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	return { id, piezas: prefab.objectCount, objetos: game.sceneManager.scene.children.length - before, trabajoMs: Math.round(work), visibleMs: Math.round(performance.now() - t) };
}, [id, at]);
if (process.argv[1].endsWith("scenes.mjs")) {
	const base = process.argv[2], only = process.argv.slice(3), auth = await account(base), token = auth.session.token, browser = await launch();
	const mine = (await api(base, "/maps?scope=mine", { token })).maps;
	for (const [name, ids] of Object.entries(SCENES)) {
		if (only.length && !only.includes(name)) continue;
		let map = mine.find((m) => m.name === name) ?? await api(base, "/maps", { method: "POST", token, body: { name, isPublished: false, data: { gameVersion: "1.0", objects: [], hierarchy: [] } } });
		map = map.map ?? map;
		await api(base, `/maps/${map.slug ?? map.id}`, { method: "PUT", token, body: { name, data: { gameVersion: "1.0", objects: [], hierarchy: [] } } });
		const page = await open(browser, base, `/editor/${map.slug ?? map.id}`, { auth });
		const times = [];
		for (const [i, id] of ids.entries()) times.push(await insert(page, id, ids.length > 1 ? { x: (i % 4) * (name === "lab-tres-casas" ? 16 : 5), y: 0, z: Math.floor(i / 4) * 6 } : { x: 0, y: 0, z: 0 }));
		const data = await page.evaluate(() => JSON.parse(JSON.stringify(window.__viperGame.saveMap())));
		await api(base, `/maps/${map.slug ?? map.id}`, { method: "PUT", token, body: { name, data } });
		console.log(JSON.stringify({ name, slug: map.slug, objetos: data.objects.length, bytes: JSON.stringify(data).length, cargaMs: page.loadMs, times, errores: page.errors.slice(0, 4) }));
		await page.context().close();
	}
	await browser.close();
}
