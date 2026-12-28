// What vehicles cost: parked in numbers, and one being driven. The same page for the version before and after.
// node scripts/perf/vehicles.mjs <web> <api> <out.json> [scene ...]
import { writeFileSync } from "node:fs";
import { account, api, launch, machine, open } from "./lab.mjs";
const [, , web, server, out, ...only] = process.argv, ROUNDS = Number(process.env.ROUNDS ?? 3);
const SCENES = { vacio: [null, 0], moto1: ["historica", 1], moto10: ["historica", 10], moto30: ["historica", 30], cafe30: ["cafe", 30], buggy10: ["buggy", 10], buggy30: ["buggy", 30], conducirMoto: ["historica", 1, true], conducirCafe: ["cafe", 1, true], conducirBuggy: ["buggy", 1, true] };

const auth = await account(server), token = auth.session.token, name = "lab-vehiculos", data = { gameVersion: "1.0", objects: [], hierarchy: [] };
let map = (await api(server, "/maps?scope=mine", { token })).maps.find((m) => m.name === name) ?? await api(server, "/maps", { method: "POST", token, body: { name, isPublished: false, data } }); map = map.map ?? map;
const browser = await launch(), results = { maquina: machine(), web, escenas: {} };
try {
	const page = await open(browser, web, `/editor/${map.slug ?? map.id}`, { auth, width: 1280, height: 720 }); await page.waitForTimeout(3000);
	const known = await page.evaluate(() => window.__viperGame.constructionMenu.libraryItems.filter((i) => i.type === "motorbike").map((i) => i.id));
	for (let round = 0; round < ROUNDS; round++) for (const [scene, [kind, count, drive]] of Object.entries(SCENES)) {
		if (only.length && !only.includes(scene)) continue;
		if (kind && kind !== "historica" && !known.includes(`vehicle_${kind}`)) continue;
		await page.evaluate(([kind, count]) => {
			const g = window.__viperGame, all = () => g.sceneManager.scene.children.filter((o) => o.userData.mapObjectType === "motorbike");
			g.vehicleSystem.dismount(true); const item = g.constructionMenu.libraryItems.find((i) => i.id === (kind === "historica" ? "motorbike" : `vehicle_${kind}`));
			for (const o of all()) g.deleteObjectByUuid(o.userData.uuid);
			window.__left = all().length;
			for (let i = 0; i < count; i++) { const s = item.scale; g._loadSingleMapObject({ type: "motorbike", uuid: `lab-${kind}-${i}`, color: 0xffffff, originalScale: { x: s.x, y: s.y, z: s.z }, pos: { x: (i % 6) * 3 - (count > 1 ? 7.5 : 0), y: s.y / 2 + 0.02, z: -8 - Math.floor(i / 6) * 4 }, rot: { x: 0, y: 0, z: 0 }, logicProperties: structuredClone(item.logicProperties) }); }
			g.character.rigidBody.setTranslation({ x: 1.6, y: 1.2, z: count === 1 ? -8 : 0 }, true); g.cameraController.theta = Math.PI; g.cameraController.phi = 0.15;
		}, [kind, count]);
		await page.waitForTimeout(1800);
		if (drive) { await page.evaluate(() => window.__viperGame.vehicleSystem.interact()); await page.waitForTimeout(300); await page.keyboard.down("w"); await page.waitForTimeout(1500); }
		const r = await page.evaluate((ms) => new Promise((resolve) => {
			const g = window.__viperGame, sm = g.sceneManager, renderer = sm.renderer, animate = g.animate, update = g.vehicleSystem.update, step = g.world.step, adaptive = sm.updateAdaptiveRenderScale;
			sm.updateAdaptiveRenderScale = () => {}; renderer.setPixelRatio(1); sm.cameraShaders.resize(innerWidth, innerHeight); const auto = renderer.info.autoReset; renderer.info.autoReset = false;
			const frames = [], cpu = []; let vehicles = 0, physics = 0, calls = 0, triangles = 0, last = 0; const start = performance.now();
			g.vehicleSystem.update = function (...a) { const t = performance.now(); try { return update.apply(this, a); } finally { vehicles += performance.now() - t; } };
			g.world.step = function (...a) { const t = performance.now(); try { return step.apply(this, a); } finally { physics += performance.now() - t; } };
			g.animate = function (...a) { const now = performance.now(); if (last) frames.push(now - last); last = now; renderer.info.reset(); try { animate.apply(this, a); } finally { cpu.push(performance.now() - now); calls = renderer.info.render.calls; triangles = renderer.info.render.triangles; }
				if (now - start < ms) return; g.animate = animate; delete g.vehicleSystem.update; delete g.world.step; sm.updateAdaptiveRenderScale = adaptive; renderer.info.autoReset = auto;
				const p = (l, q) => +[...l].sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * q))].toFixed(2), n = cpu.length;
				resolve({ cuadro: [p(frames, .5), p(frames, .95), p(frames, .99)], cpu: [p(cpu, .5), p(cpu, .95)], vehiculosMs: +(vehicles / n).toFixed(3), fisicaMs: +(physics / n).toFixed(3), dibujos: calls, triangulos: triangles, geometrias: renderer.info.memory.geometries, texturas: renderer.info.memory.textures, colisionadores: g.world.colliders.len(), kmh: Math.round(g.vehicleSystem.speed * 3.6), montado: !!g.vehicleSystem.mounted, sobran: window.__left }); };
		}), Number(process.env.MS ?? 2500));
		if (drive) await page.keyboard.up("w");
		(results.escenas[scene] ??= []).push(r);
	}
	results.errores = [...new Set(page.errors)].slice(0, 6);
} finally { await browser.close(); }
writeFileSync(out, JSON.stringify(results, null, 1));
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const [scene, runs] of Object.entries(results.escenas)) console.log(scene.padEnd(14), "cuadro p50/p95", middle(runs.map((r) => r.cuadro[0])), middle(runs.map((r) => r.cuadro[1])), "| cpu", middle(runs.map((r) => r.cpu[0])), "| vehículos", middle(runs.map((r) => r.vehiculosMs)), "| dibujos", runs[0].dibujos, "tri", runs[0].triangulos, "km/h", runs[0].kmh, runs[0].sobran ? `SOBRAN ${runs[0].sobran}` : "");
console.log("errores", results.errores);
