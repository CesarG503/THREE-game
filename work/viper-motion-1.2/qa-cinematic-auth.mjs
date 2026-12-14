import { chromium } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const api = "http://127.0.0.1:8085/api";
const base = "http://127.0.0.1:4178";
const suffix = randomBytes(5).toString("hex");
const canonical = value => JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const registration = await fetch(`${api}/auth/register`, {
	method: "POST", headers: { "content-type": "application/json" },
	body: JSON.stringify({ email: `codex-spatial-${suffix}@viper.local`, username: `codexspatial_${suffix}`, password: randomBytes(24).toString("hex") }),
});
if (!registration.ok) throw new Error(`Registro QA: ${registration.status}`);
const auth = await registration.json();
const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
const saves = [];
page.on("pageerror", error => errors.push(error.message));
page.on("response", async response => { if (/\/api\/maps(?:\/|$)/.test(response.url()) && response.request().method() !== "GET") saves.push({ method: response.request().method(), status: response.status(), body: (await response.text()).slice(0, 1200) }); });
try {
	await page.goto(base);
	const mode = await page.evaluate(async () => (await import("/src/client/types/experienceMode.types.ts")).createDefaultExperienceModes().modes[0]);
	const spatial = (x, material) => ({ primitive: "box", dimensions: [1.1, 1.1, 1.1], position: [x, 0, 0], rotation: [0, 20, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material, lighting: "cool" });
	const motion = {
		schemaVersion: 2, name: "Spatial autenticado", compatibleTypes: ["death"], durationMs: 3000,
		layers: [
			{ id: "left", type: "spatial", x: 50, y: 50, width: 26, height: 26, spatial: spatial(-2, "cyan") },
			{ id: "right", type: "spatial", x: 50, y: 50, width: 26, height: 26, spatial: spatial(2, "amber") },
			{ id: "title", type: "title", content: "DOBLE ÓRBITA", x: 50, y: 18, width: 68, height: 12, style: { color: "#f5f7ff", fontSize: 70, fontWeight: 800 } },
			{ id: "respawn", type: "action_button", action: "respawn", content: "CONTINUAR", x: 50, y: 78, width: 28, height: 8 },
		],
		timeline: [{ target: "left", phase: "enter", at: 0, duration: 1600, properties: { spatialRotationY: [0, 180] }, keyframeTimes: { spatialRotationY: [0, 1600] }, ease: "outCubic" }],
	};
	mode.deathScreen.version = 2;
	mode.deathScreen.motion = motion;
	mode.deathScreen.elements = motion.layers.map(layer => ({ ...layer, name: layer.id, visible: true, style: { ...layer.style } }));
	mode.respawnDelay = 2;
	mode.respawnDelayBehavior = "button";
	const data = { gameVersion: "1.0", timestamp: Date.now(), objects: [], gameConfig: { sequences: [], experienceModes: [mode], activeExperienceModeId: mode.id }, environmentConfig: { mapSizeX: 100, mapSizeZ: 100, invisibleWalls: false, fallDeath: true, fallDeathY: -20 }, playerConfig: { roles: [], assignments: {} } };
	const created = await fetch(`${api}/maps`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${auth.session.token}` }, body: JSON.stringify({ name: `Codex Spatial QA ${suffix}`, isPublished: false, data }) });
	if (!created.ok) throw new Error(`Crear mapa QA: ${created.status} ${await created.text()}`);
	const map = await created.json();
	await page.evaluate(session => localStorage.setItem("veta.auth", JSON.stringify(session)), auth);
	await page.goto(`${base}/editor/${map.slug}`);
	await page.waitForFunction(id => window.__viperGame?.activePlatformMap?.id === id && window.__viperGame?.character, map.id, { timeout: 60000 });
	await page.getByText("Construyendo mapa...", { exact: true }).waitFor({ state: "hidden", timeout: 60000 });
	await page.waitForFunction(() => Boolean(window.__viperGame?.constructionMenu?.logicSystem), null, { timeout: 30000 });
	const configTab = page.getByText("Config Partida", { exact: true });
	if (!(await configTab.isVisible())) await page.evaluate(() => window.__viperGame.constructionMenu.toggle());
	await configTab.click();
	await page.getByRole("button", { name: "Modos y Muerte" }).click();
	await page.getByRole("button", { name: "Personalizar pantalla de Muerte" }).click();
	await page.getByRole("button", { name: /Abrir el editor profesional/ }).click();
	await page.getByRole("button", { name: /Volver a Personalizar/ }).waitFor({ state: "visible" });
	const points = await page.evaluate(() => {
		const editor = window.__viperGame.constructionMenu.gameConfigPanel.experienceModeEditor?.visualEditor;
		if (!editor?.canvasSpatialScene) return null;
		const rect = editor.canvasEl.getBoundingClientRect(), found = {};
		for (let y = .25; y < .75; y += .025) for (let x = .15; x < .85; x += .025) {
			const px = rect.left + rect.width * x, py = rect.top + rect.height * y;
			const id = editor.canvasSpatialScene.pick(px, py);
			if (id && !found[id]) found[id] = { x: px, y: py };
		}
		return found;
	});
	if (!points?.left || !points?.right) throw new Error(`No se encontraron ambas mallas: ${JSON.stringify(points)}`);
	await page.mouse.click(points.left.x, points.left.y);
	await page.mouse.move(points.left.x, points.left.y);
	await page.mouse.down();
	await page.mouse.move(points.left.x + 42, points.left.y + 15, { steps: 5 });
	await page.mouse.up();
	const pointForLeft = () => page.evaluate(() => {
		const editor = window.__viperGame.constructionMenu.gameConfigPanel.experienceModeEditor.visualEditor;
		const rect = editor.canvasEl.getBoundingClientRect();
		for (let y = .2; y < .8; y += .02) for (let x = .1; x < .9; x += .02) {
			const px = rect.left + rect.width * x, py = rect.top + rect.height * y;
			if (editor.canvasSpatialScene?.pick(px, py) === "left") return { x: px, y: py };
		}
		return null;
	});
	for (const [label, dx] of [["Gizmo 3D Rotar Y", 45], ["Gizmo 3D Escalar", 40]]) {
		await page.getByRole("button", { name: label }).click();
		const point = await pointForLeft();
		if (!point) throw new Error(`No se puede seleccionar la malla para ${label}`);
		await page.mouse.move(point.x, point.y); await page.mouse.down();
		await page.mouse.move(point.x + dx, point.y, { steps: 5 }); await page.mouse.up();
	}
	const before = await page.evaluate(() => window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion.layers.filter(layer => layer.spatial).map(layer => ({ id: layer.id, position: layer.spatial.position, rotation: layer.spatial.rotation, scale: layer.spatial.scale })));
	if (before[0]?.position[0] === -2) throw new Error("El arrastre no modificó el objeto izquierdo.");
	if (before[0]?.rotation[1] === 20 || before[0]?.scale[0] === 1) throw new Error("Los gizmos de rotación o escala no modificaron el objeto.");
	const inspectorX = await page.getByRole("spinbutton", { name: "Posición X" }).inputValue();
	if (Number(inspectorX) !== before[0].position[0]) throw new Error(`Inspector espacial desactualizado: ${inspectorX} frente a ${before[0].position[0]}`);
	await page.getByRole("button", { name: "Encuadrar objeto 3D seleccionado" }).click();
	await page.getByRole("button", { name: "Gizmo 3D Mover XY" }).click();
	await page.getByRole("button", { name: /Auto-Key OFF/ }).click();
	await page.evaluate(() => { const editor = window.__viperGame.constructionMenu.gameConfigPanel.experienceModeEditor.visualEditor; editor.timelineCurrentTime = 800; editor.updateTimelineDock(); });
	const keyPoint = await pointForLeft();
	if (!keyPoint) throw new Error("No se encontró la malla para Auto-Key espacial.");
	await page.mouse.move(keyPoint.x, keyPoint.y); await page.mouse.down();
	await page.mouse.move(keyPoint.x + 28, keyPoint.y + 16, { steps: 5 }); await page.mouse.up();
	await page.evaluate(() => { const editor = window.__viperGame.constructionMenu.gameConfigPanel.experienceModeEditor.visualEditor; editor.exitCanvasAnimationView(); editor.timelineCurrentTime = 0; editor.updateCanvas(); });
	await page.getByRole("button", { name: /Auto-Key ON/ }).click();
	const inspector = page.locator('section[aria-label="Spatial Motion · parámetros de geometría"]');
	await inspector.getByRole("combobox", { name: "Iluminación global" }).selectOption("warm");
	await inspector.getByRole("spinbutton", { name: "Campo de visión" }).fill("55");
	await inspector.getByRole("spinbutton", { name: "Campo de visión" }).press("Tab");
	await inspector.getByRole("spinbutton", { name: "Cámara X" }).fill("1.5");
	await inspector.getByRole("spinbutton", { name: "Cámara X" }).press("Tab");
	await inspector.getByRole("spinbutton", { name: "Objetivo Y" }).fill("0.5");
	await inspector.getByRole("spinbutton", { name: "Objetivo Y" }).press("Tab");
	await inspector.getByRole("spinbutton", { name: "Opacidad" }).fill("0.72");
	await inspector.getByRole("spinbutton", { name: "Opacidad" }).press("Tab");
	await inspector.getByRole("spinbutton", { name: "Metal" }).fill("0.8");
	await inspector.getByRole("spinbutton", { name: "Metal" }).press("Tab");
	const cinematicBefore = await page.evaluate(() => { const motion = window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion; return { spatialScene: motion.spatialScene, materialOptions: motion.layers.find(layer => layer.id === "left").spatial.materialOptions }; });
	if (cinematicBefore.spatialScene?.lighting !== "warm" || cinematicBefore.spatialScene.camera.fov !== 55 || cinematicBefore.spatialScene.camera.position[0] !== 1.5 || cinematicBefore.spatialScene.camera.target[1] !== 0.5 || cinematicBefore.materialOptions?.opacity !== 0.72 || cinematicBefore.materialOptions.metalness !== 0.8) throw new Error(`Controles cinematográficos no aplicados: ${JSON.stringify(cinematicBefore)}`);
	await page.getByRole("button", { name: /Auto-Key OFF/ }).click();
	await page.evaluate(() => { const editor = window.__viperGame.constructionMenu.gameConfigPanel.experienceModeEditor.visualEditor; editor.timelineCurrentTime = 1500; editor.updateTimelineDock(); });
	await inspector.getByRole("spinbutton", { name: "Cámara X" }).fill("3");
	await inspector.getByRole("spinbutton", { name: "Cámara X" }).press("Tab");
	const tracksBefore = await page.evaluate(() => window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion.timeline.map(track => ({ target: track.target, duration: track.duration, properties: track.properties, times: track.keyframeTimes, eases: track.segmentEases })));
	if (!tracksBefore[0]?.times?.spatialX || !tracksBefore[0]?.times?.spatialY || tracksBefore.find(track => track.target === "scene_camera")?.times?.cameraPositionX?.[1] !== 1500) throw new Error(`Auto-Key espacial o de cámara no creó tiempos exactos: ${JSON.stringify(tracksBefore)}`);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-cinematic-auth-studio.png" });
	await page.getByRole("button", { name: "Guardar en el mapa" }).click();
	try { await page.waitForFunction(() => window.__viperGame?.activePlatformMap?.version >= 2, null, { timeout: 12000 }); }
	catch { throw new Error(`Guardar mapa espacial falló: ${JSON.stringify({ saves, errors, version: await page.evaluate(() => window.__viperGame?.activePlatformMap?.version), message: (await page.locator("body").innerText()).slice(-1600) })}`); }
	await page.reload();
	await page.waitForFunction(id => window.__viperGame?.activePlatformMap?.id === id && window.__viperGame?.gameConfig?.experienceModes?.[0]?.deathScreen?.motion, map.id, { timeout: 60000 });
	await page.getByText("Construyendo mapa...", { exact: true }).waitFor({ state: "hidden", timeout: 60000 });
	const after = await page.evaluate(() => window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion.layers.filter(layer => layer.spatial).map(layer => ({ id: layer.id, position: layer.spatial.position, rotation: layer.spatial.rotation, scale: layer.spatial.scale })));
	if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`Persistencia espacial divergente: ${JSON.stringify({ before, after })}`);
	const tracksAfter = await page.evaluate(() => window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion.timeline.map(track => ({ target: track.target, duration: track.duration, properties: track.properties, times: track.keyframeTimes, eases: track.segmentEases })));
	if (canonical(tracksBefore) !== canonical(tracksAfter)) throw new Error(`Persistencia de Auto-Key espacial divergente: ${JSON.stringify({ tracksBefore, tracksAfter })}`);
	const cinematicAfter = await page.evaluate(() => { const motion = window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion; return { spatialScene: motion.spatialScene, materialOptions: motion.layers.find(layer => layer.id === "left").spatial.materialOptions }; });
	if (canonical(cinematicBefore) !== canonical(cinematicAfter)) throw new Error(`Persistencia cinematográfica divergente: ${JSON.stringify({ cinematicBefore, cinematicAfter })}`);
	await page.evaluate(() => window.__viperGame.character.takeDamage(9999));
	await page.locator("#viper-death-screen [data-element-id='title']").waitFor({ state: "visible", timeout: 15000 });
	await page.waitForTimeout(1000);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-cinematic-auth-death.png" });
	const spatialCanvases = await page.locator("#viper-death-screen canvas[aria-label='Escena espacial de Viper Motion']").count();
	await page.locator("#viper-death-screen [data-element-id='respawn']").click();
	await page.waitForFunction(() => !window.__viperGame.character.isDead && getComputedStyle(document.querySelector("#viper-death-screen")).display === "none", null, { timeout: 15000 });
	const runtime = await page.evaluate(() => ({ alive: !window.__viperGame.character.isDead, hud: getComputedStyle(document.querySelector("#game-hud-layer")).visibility, cameraPaused: window.__viperGame.cameraController.isPaused }));
	const result = { ok: true, mapId: map.id, version: await page.evaluate(() => window.__viperGame.activePlatformMap.version), before, after, cinematicBefore, cinematicAfter, tracksBefore, tracksAfter, inspectorX, spatialCanvases, runtime, errors };
	writeFileSync("work/viper-motion-1.2/qa-cinematic-auth-results.json", JSON.stringify(result, null, 2));
	console.log(JSON.stringify(result));
} finally {
	await context.close();
	await browser.close();
}
