// Why each piece of a scene is or is not drawn in a batch. node scripts/perf/batches.mjs <url> <slug>
import { account, launch, open } from "./lab.mjs";
const [, , url, slug] = process.argv;
const auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130");
const browser = await launch();
try {
	const page = await open(browser, url, `/play/${slug}`, { auth });
	await page.waitForTimeout(25000);
	console.log(JSON.stringify(await page.evaluate(() => {
		const scene = window.__viperGame.sceneManager.scene, count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
		const batches = scene.children.filter((c) => c.name === "still-batch"), types = new Map(), blockers = new Map(), outside = new Map();
		for (const o of scene.children) {
			if (!o.userData.isEditableMapObject) continue;
			count(types, o.userData.mapObjectType);
			const why = new Set();
			o.traverse((m) => { if (!m.isMesh) return; const a = m.material;
				if (Array.isArray(a)) { why.add("varios materiales"); return; }
				if (a.type !== "MeshStandardMaterial") why.add(a.type);
				if (a.transparent) why.add("transparente");
				if (Object.hasOwn(a, "onBeforeCompile")) why.add("shader propio");
				for (const k in a) if (k !== "map" && a[k]?.isTexture) why.add("textura " + k);
				if (a.map?.isCanvasTexture) why.add("canvas"); if (Object.hasOwn(m, "onBeforeRender")) why.add("onBeforeRender"); });
			if (o.children.length) why.add("con hijos: " + o.children.slice(0, 3).map((c) => c.type + ":" + (c.name || Object.keys(c.userData)[0] || "")).join(","));
			if (o.userData.logicProperties?.sequences?.length) why.add("con movimiento");
			count(blockers, [...why].join(" + ") || "apta"); if (o.renderOrder) count(outside, "renderOrder");
		}
		const sort = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 25);
		return { piezas: [...types.values()].reduce((a, b) => a + b, 0), lotes: batches.length, enLotes: batches.reduce((n, b) => n + b.instanceCount, 0), tamanos: batches.map((b) => b.instanceCount).sort((a, b) => b - a).slice(0, 20), tipos: sort(types), motivos: sort(blockers), sombras: window.__viperGame.sceneManager.renderer.shadowMap.enabled };
	}), null, 1));
	console.log("errores", page.errors.slice(0, 5));
} finally { await browser.close(); }
