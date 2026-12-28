// The scene tree with thousands of rows: opening, folding, searching, selecting, scrolling. node scripts/perf/tree.mjs <url> [sizes]
import { account, launch, open } from "./lab.mjs";
const [, , url, sizes = "100,1000,5000,10000", shot] = process.argv, auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130"), browser = await launch();
try {
	const page = await open(browser, url, "/editor/lab-vacia", { auth });
	await page.waitForTimeout(2000);
	for (const n of sizes.split(",").map(Number)) console.log(n, JSON.stringify(await page.evaluate(async (n) => {
		const game = window.__viperGame, ex = game.editorExplorer, model = ex.hierarchy, sel = game.editorSelection;
		const frame = () => new Promise((d) => requestAnimationFrame(() => setTimeout(d)));
		ex.isVisible || ex.show?.() || ex.toggle?.(); ex.switchTab?.("scene");
		model.clear();
		// Buildings of ten rooms of nineteen pieces.
		for (let i = 0, g = null, r = null; i < n; i++) { if (i % 201 === 0) g = model.createGroup(`Edificio ${i}`, null, `g${i}`); else if (i % 201 % 20 === 1) r = model.createGroup(`Cuarto ${i}`, g.id, `r${i}`); else model.addNode({ id: `n${i}`, name: `Pieza ${i}`, type: "wall", parentId: r.id, order: i, isGroup: false }); }
		const time = async (run) => { const t = performance.now(); run(); ex.treeContainer.scrollHeight; const work = performance.now() - t; await frame(); return Math.round(work); };
		const out = {}, last = `n${n - 1}`, box = ex.treeContainer;
		out.dibujar = await time(() => ex.renderTree()); out.filas = box.querySelectorAll("[data-node-id]").length; out.alto = box.clientHeight;
		out.seleccionar = await time(() => sel.selectSingle(last, "viewport")); await frame();
		const row = box.querySelector(`[data-node-id="${last}"]`), a = row?.getBoundingClientRect(), b = box.getBoundingClientRect(); out.visibleAlSeleccionar = !!a && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
		out.plegar = await time(() => { ex.collapsedGroups.add("g0"); ex.renderTree(); }); ex.collapsedGroups.clear();
		out.buscar = await time(() => { ex.searchQuery = "pieza 77"; ex.renderTree(); }); ex.searchQuery = "";
		out.mover = await time(() => { model.reparent("n3", null); ex.renderTree(); });
		box.scrollTop = box.scrollHeight / 2; const t = performance.now(); await frame(); await frame(); out.desplazar = Math.round(performance.now() - t);
		const mid = b.top + b.height / 2, under = document.elementFromPoint(b.left + 40, mid); out.filaAlDesplazar = under?.closest?.("[data-node-id]")?.dataset.nodeId ?? null; out.seQuedo = Math.abs(box.scrollTop - box.scrollHeight / 2) < 400;
		return out;
	}, n)));
	if (shot) await page.screenshot({ path: shot });
	console.log("errores", page.errors.slice(0, 4));
} finally { await browser.close(); }
