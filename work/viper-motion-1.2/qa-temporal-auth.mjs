import { chromium } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const api = "http://127.0.0.1:8085/api";
const base = "http://127.0.0.1:4178";
const suffix = randomBytes(5).toString("hex");
const registration = await fetch(`${api}/auth/register`, {
	method: "POST", headers: { "content-type": "application/json" },
	body: JSON.stringify({ email: `codex-temporal-${suffix}@viper.local`, username: `codextemporal_${suffix}`, password: randomBytes(24).toString("hex") }),
});
if (!registration.ok) throw new Error(`Registro QA: ${registration.status}`);
const auth = await registration.json();
const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
try {
	await page.goto(base);
	const mode = await page.evaluate(async () => (await import("/src/client/types/experienceMode.types.ts")).createDefaultExperienceModes().modes[0]);
	const motion = {
		schemaVersion: 2, name: "Temporal autenticado", compatibleTypes: ["death"], durationMs: 3000,
		layers: [
			{ id: "title", type: "title", content: "TIEMPO FINAL", x: 50, y: 40, width: 68, height: 18, style: { color: "#f5f7ff", fontSize: 86, fontWeight: 800 } },
			{ id: "respawn", type: "action_button", action: "respawn", content: "CONTINUAR", x: 50, y: 75, width: 30, height: 9 },
		],
		timeline: [
			{ name: "Título temporal", target: "title", phase: "enter", at: 0, duration: 1600, properties: { opacity: [0, 1, .7], scale: [.6, 1] }, keyframeTimes: { opacity: [0, 350, 1600], scale: [0, 1600] }, segmentEases: { opacity: ["outQuad", null] }, ease: "linear" },
			{ name: "Salida temporal", target: "title", phase: "exit", at: 0, duration: 400, properties: { opacity: [1, 0] }, keyframeTimes: { opacity: [0, 400] }, ease: "linear" },
		],
	};
	mode.deathScreen.version = 2;
	mode.deathScreen.motion = motion;
	mode.deathScreen.elements = motion.layers.map(layer => ({ ...layer, name: layer.id, visible: true, style: { ...layer.style } }));
	mode.respawnDelay = 2;
	mode.respawnDelayBehavior = "button";
	const data = { gameVersion: "1.0", timestamp: Date.now(), objects: [], gameConfig: { sequences: [], experienceModes: [mode], activeExperienceModeId: mode.id }, environmentConfig: { mapSizeX: 100, mapSizeZ: 100, invisibleWalls: false, fallDeath: true, fallDeathY: -20 }, playerConfig: { roles: [], assignments: {} } };
	const created = await fetch(`${api}/maps`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${auth.session.token}` }, body: JSON.stringify({ name: `Codex Temporal QA ${suffix}`, isPublished: false, data }) });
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
	const marker = page.getByRole("button", { name: "Fotograma opacity 350 ms de pista" }).first();
	await marker.waitFor({ state: "visible", timeout: 15000 });
	await marker.click();
	await page.getByRole("spinbutton", { name: "opacity fotograma 2 tiempo en ms" }).fill("475");
	await page.getByRole("spinbutton", { name: "opacity fotograma 2 tiempo en ms" }).press("Tab");
	await page.getByRole("spinbutton", { name: "opacity valor 2" }).fill("0.8");
	await page.getByRole("spinbutton", { name: "opacity valor 2" }).press("Tab");
	await page.getByRole("button", { name: "Fotograma opacity 475 ms de pista" }).first().click();
	await page.getByRole("button", { name: "Graph Editor", exact: true }).click();
	await page.getByRole("button", { name: "Ease Out" }).click();
	await page.getByRole("spinbutton", { name: "Duración (ms)" }).fill("1800");
	await page.getByRole("spinbutton", { name: "Duración (ms)" }).press("Tab");
	const before = await page.evaluate(() => {
		const motion = window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion;
		return { durationMs: motion.durationMs, layers: motion.layers.map(layer => layer.id), tracks: motion.timeline.map(track => ({ target: track.target, phase: track.phase, duration: track.duration, values: track.properties.opacity, times: track.keyframeTimes?.opacity, eases: track.segmentEases?.opacity })) };
	});
	await page.screenshot({ path: "work/viper-motion-1.2/qa-temporal-auth-studio.png" });
	await page.getByRole("button", { name: "Guardar en el mapa" }).click();
	await page.waitForFunction(() => window.__viperGame?.activePlatformMap?.version >= 2, null, { timeout: 30000 });
	await page.reload();
	await page.waitForFunction(id => window.__viperGame?.activePlatformMap?.id === id && window.__viperGame?.gameConfig?.experienceModes?.[0]?.deathScreen?.motion, map.id, { timeout: 60000 });
	await page.getByText("Construyendo mapa...", { exact: true }).waitFor({ state: "hidden", timeout: 60000 });
	const after = await page.evaluate(() => {
		const motion = window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion;
		return { durationMs: motion.durationMs, layers: motion.layers.map(layer => layer.id), tracks: motion.timeline.map(track => ({ target: track.target, phase: track.phase, duration: track.duration, values: track.properties.opacity, times: track.keyframeTimes?.opacity, eases: track.segmentEases?.opacity })) };
	});
	if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`Persistencia temporal divergente: ${JSON.stringify({ before, after })}`);
	await page.evaluate(() => window.__viperGame.character.takeDamage(9999));
	await page.locator("#viper-death-screen [data-element-id='title']").waitFor({ state: "visible", timeout: 15000 });
	await page.waitForTimeout(1000);
	const title = await page.locator("#viper-death-screen [data-element-id='title']").textContent();
	await page.screenshot({ path: "work/viper-motion-1.2/qa-temporal-auth-death.png" });
	await page.locator("#viper-death-screen [data-element-id='respawn']").click();
	await page.waitForFunction(() => !window.__viperGame.character.isDead && getComputedStyle(document.querySelector("#viper-death-screen")).display === "none", null, { timeout: 15000 });
	const runtime = await page.evaluate(() => ({ alive: !window.__viperGame.character.isDead, hud: getComputedStyle(document.querySelector("#game-hud-layer")).visibility, cameraPaused: window.__viperGame.cameraController.isPaused }));
	const result = { ok: true, mapId: map.id, version: await page.evaluate(() => window.__viperGame.activePlatformMap.version), before, after, title, runtime, errors };
	writeFileSync("work/viper-motion-1.2/qa-temporal-auth-results.json", JSON.stringify(result, null, 2));
	console.log(JSON.stringify(result));
} finally {
	await context.close();
	await browser.close();
}
