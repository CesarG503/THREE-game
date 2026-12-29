// Do repeated edits give their resources back? node scripts/perf/memory.mjs <url> <slug of an empty map> [rounds]
import { account, launch, open } from "./lab.mjs";
import { insert } from "./scenes.mjs";
const [url, slug, rounds = "6"] = process.argv.slice(2), auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130"), browser = await launch();
try {
	const page = await open(browser, url, `/editor/${slug}`, { auth }), cdp = await page.context().newCDPSession(page);
	await page.waitForTimeout(3000);
	const read = async (label) => {
		await page.waitForTimeout(2500); await cdp.send("HeapProfiler.collectGarbage"); await cdp.send("HeapProfiler.collectGarbage");
		const { metrics } = await cdp.send("Performance.getMetrics"), of = (name) => metrics.find((m) => m.name === name)?.value ?? 0;
		const game = await page.evaluate(() => { const g = window.__viperGame, s = g.sceneManager, m = s.renderer.info.memory, w = g.physicsWorld?.world ?? g.world ?? g.physicsWorld; return { geometrias: m.geometries, texturas: m.textures, programas: s.renderer.info.programs?.length, objetos: s.scene.children.length, cuerpos: w?.bodies?.len?.() }; });
		console.log(label.padEnd(22), JSON.stringify({ memoriaMB: +(of("JSHeapUsedSize") / 1048576).toFixed(1), nodos: of("Nodes"), escuchas: of("JSEventListeners"), ...game }));
	};
	await cdp.send("Performance.enable"); await read("al abrir");
	const remove = () => page.evaluate(async () => { const g = window.__viperGame, ex = g.editorExplorer, ids = ex.hierarchy.getChildren(null).map((n) => n.id); g.editorSelection.setSelection(ids, ids[0], "explorer"); ex.deleteNodes(ids); await new Promise((r) => setTimeout(r, 500)); return ex.hierarchy.getChildren(null).length; });
	for (let i = 1; i <= Number(rounds); i++) { await insert(page, "mirador_house", { x: 0, y: 0, z: 0 }); await page.waitForTimeout(1500); const left = await remove(); await read(`casa ${i} (quedan ${left})`); }
	await page.evaluate(() => window.__viperGame.editorHistory.clear?.()); await read("historial vacío");
	const studio = page.locator("#viper-editor-quick button", { hasText: "Actors Studio" });
	for (let i = 1; i <= Number(rounds); i++) { await studio.click(); await page.waitForTimeout(700); await page.locator("#viper-actor-studio").getByRole("button", { name: "Salir", exact: true }).click(); await page.waitForTimeout(500); if (i === 1 || i === Number(rounds)) await read(`Actors Studio ${i}`); }
	console.log("errores", page.errors.slice(0, 4));
} finally { await browser.close(); }
