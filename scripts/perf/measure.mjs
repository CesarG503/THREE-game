// node scripts/perf/measure.mjs <salida.json> <vueltas> <escena,escena> <etiqueta=url> [etiqueta=url]
// With two addresses the runs alternate, so that whatever else the computer is doing falls on both.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { account, around, launch, machine, open, probe } from "./lab.mjs";
const [out, rounds, scenes, ...targets] = process.argv.slice(2), sides = targets.map((t) => { const at = t.indexOf("="); return [t.slice(0, at), t.slice(at + 1)]; });
const PATHS = { "lab-alameda": around(26, 11, 6), "lab-alameda-vacia": around(26, 11, 6), "lab-tres-casas": around(30, 10, 3) };
const seconds = Number(process.env.SECONDS_PER_RUN ?? 10), auth = await account(sides[0][1]), all = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : [];
const browser = await launch();
for (const scene of scenes.split(",")) for (let round = 1; round <= Number(rounds); round++) for (const [side, base] of round % 2 ? sides : [...sides].reverse()) {
	const [slug, mode = "play"] = scene.split("@"), page = await open(browser, base, `/${mode}/${slug}`, { auth });
	// Where a map starts, a house or a tree may have been put on top of the player, and being inside a wall costs 5 to 18 ms per frame.
	await page.evaluate(() => window.__viperGame.character.rigidBody.setTranslation({ x: -14, y: 0.6, z: 14 }, true));
	const before = machine(), result = await page.evaluate(probe, { seconds, warmup: 8, path: PATHS[slug] ?? around(16, 7), scale: 1 });
	all.push({ escena: scene, version: side, vuelta: round, resolucion: "1280x720", cargaMs: page.loadMs, ...result, errores: page.errors.slice(0, 3), equipo: before });
	writeFileSync(out, JSON.stringify(all, null, 1));
	console.log(scene, side, round, `fps ${result.fps} cuadro p50 ${result.cuadroMs.p50} p95 ${result.cuadroMs.p95} cpu ${result.cpuMs.p50} gpu ${result.gpuMs?.p50} llamadas ${result.llamadas.p50} carga ${before.carga[0]} largas ${result.tareasLargas.cantidad}`, JSON.stringify(result.porCuadro));
	await page.context().close();
}
await browser.close();
