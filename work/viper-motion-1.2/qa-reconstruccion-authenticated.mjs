import { chromium } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const api = "http://127.0.0.1:8085/api";
const base = "http://127.0.0.1:4178";
const suffix = randomBytes(4).toString("hex");
const reg = await fetch(`${api}/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `codex-recon-${suffix}@viper.local`, username: `codexrecon_${suffix}`, password: randomBytes(24).toString("hex") }) });
if (!reg.ok) throw new Error(`QA registration ${reg.status}`);
const auth = await reg.json();
const motion = JSON.parse(readFileSync("src/client/ui/studio/presets/reconstruccion.json", "utf8"));
const videoDir = "work/viper-motion-1.2/videos";
const videoFile = `${videoDir}/reconstruccion-muerte-respawn-3x.webm`;
mkdirSync(videoDir, { recursive: true });
const browser = await chromium.launch({ executablePath: "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } } });
const mode = await context.newPage();
const errors = [];
mode.on("pageerror", e => errors.push(e.message));
const sampleFrames = (durationMs = 1200) => mode.evaluate(async duration => {
  const times = [];
  const start = performance.now();
  let previous = 0;
  await new Promise(resolve => {
    const frame = now => {
      if (previous) times.push(now - previous);
      previous = now;
      if (now - start < duration) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  const sorted = [...times].sort((a,b) => a-b);
  const mean = times.length ? times.reduce((a,b) => a+b,0) / times.length : 0;
  return { frames: times.length, fps: Math.round(times.length * 1000 / duration), meanFrameMs: Number(mean.toFixed(2)), p95FrameMs: Number((sorted[Math.min(sorted.length-1, Math.floor(sorted.length*.95))] || 0).toFixed(2)), jsHeapBytes: (performance).memory?.usedJSHeapSize ?? null };
}, durationMs);
try {
  await mode.goto(base);
  const defaultMode = await mode.evaluate(async () => (await import("/src/client/types/experienceMode.types.ts")).createDefaultExperienceModes().modes[0]);
  defaultMode.respawnDelay = 24;
  defaultMode.respawnDelayBehavior = "button";
  defaultMode.deathScreen.version = 2;
  defaultMode.deathScreen.motion = motion;
  defaultMode.deathScreen.elements = motion.layers.map(layer => ({ ...layer, name: layer.id, visible: true, content: layer.content || "", style: layer.style || {} }));
  const data = { gameVersion: "1.0", timestamp: Date.now(), objects: [], gameConfig: { sequences: [], experienceModes: [defaultMode], activeExperienceModeId: defaultMode.id }, environmentConfig: { mapSizeX: 100, mapSizeZ: 100, invisibleWalls: false, fallDeath: true, fallDeathY: -20 }, playerConfig: { roles: [], assignments: {} } };
  const created = await fetch(`${api}/maps`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${auth.session.token}` }, body: JSON.stringify({ name: `Codex Recon QA ${suffix}`, isPublished: false, data }) });
  if (!created.ok) throw new Error(`QA map creation ${created.status}: ${await created.text()}`);
  const map = await created.json();
  await mode.evaluate(session => localStorage.setItem("veta.auth", JSON.stringify(session)), auth);
  await mode.goto(`${base}/editor/${map.slug}`);
  await mode.waitForFunction(id => window.__viperGame?.activePlatformMap?.id === id && window.__viperGame?.character, map.id, { timeout: 60000 });
  await mode.getByText("Construyendo mapa...", { exact: true }).waitFor({ state: "hidden", timeout: 60000 });
  await mode.evaluate(() => window.__viperGame.constructionMenu.toggle());
  await mode.getByText("Config Partida", { exact: true }).click();
  await mode.getByRole("button", { name: "Modos y Muerte" }).click();
  await mode.getByRole("button", { name: "Personalizar pantalla de Muerte" }).click();
  await mode.getByRole("button", { name: /Abrir el editor profesional/ }).click();
  await mode.getByRole("button", { name: "Guardar en el mapa" }).click();
  await mode.waitForFunction(() => window.__viperGame?.activePlatformMap?.version >= 2, null, { timeout: 30000 });
  const savedVersion = await mode.evaluate(() => window.__viperGame.activePlatformMap.version);
  await mode.reload();
  await mode.waitForFunction(id => window.__viperGame?.activePlatformMap?.id === id && window.__viperGame?.gameConfig?.experienceModes?.[0]?.deathScreen?.motion, map.id, { timeout: 60000 });
  await mode.getByText("Construyendo mapa...", { exact: true }).waitFor({ state: "hidden", timeout: 60000 });
  const persisted = await mode.evaluate(() => {
    const motion = window.__viperGame.gameConfig.experienceModes[0].deathScreen.motion;
    const layer = motion.layers.find(entry => entry.id === "eclipse-fragments");
    return { version: window.__viperGame.activePlatformMap.version, layerId: layer.id, count: layer.spatial.instances.count, rig: motion.spatialScene.lightingRig, rebuild: motion.timeline.find(track => track.effect === "reconstruir")?.segments, timeline: motion.timeline.length };
  });
  if (persisted.count !== 36 || persisted.timeline !== motion.timeline.length || persisted.rebuild !== "chars" || persisted.rig.keyColor !== "#ffd4a3") throw new Error(`Composition did not persist: ${JSON.stringify(persisted)}`);
  const skyBefore = await mode.evaluate(() => window.__viperGame.environmentConfig.skyType);
  const before = await sampleFrames();
  await mode.evaluate(() => window.__viperGame.character.takeDamage(9999));
  await mode.locator("#viper-death-screen [data-element-id='eclipse-title']").waitFor({ state: "visible", timeout: 20000 });
  await mode.waitForTimeout(6000);
  const duringPerf = await sampleFrames();
  const duringDeath = await mode.evaluate(() => ({ title: document.querySelector("#viper-death-screen [data-element-id='eclipse-title']")?.textContent, canvas: Boolean(document.querySelector("#viper-death-screen canvas")), alive: !window.__viperGame.character.isDead, sky: window.__viperGame.environmentConfig.skyType }));
  await mode.screenshot({ path: "work/viper-motion-1.2/qa-reconstruccion-auth-death.png" });
  const action = mode.locator("#viper-death-screen [data-element-id='eclipse-action']");
  let exit = { elapsedMs: 0, frameSamples: 0, distinctCanvasFrames: 0, opacitySamples: [], aliveAtStart: false, snapshotMounted: false };
  let exitVisibleAt120ms = false;
  if (await action.isVisible()) {
    await mode.evaluate(() => {
      const start = performance.now(), samples = [], frames = [];
      let seen = false, lastCanvas = start;
      const sample = () => {
        const snapshot = document.querySelector('[data-motion-exit="death"]');
        if (snapshot) {
          seen = true;
          samples.push({ ms: Math.round(performance.now() - start), opacity: Number(getComputedStyle(snapshot).opacity), alive: !window.__viperGame.character.isDead });
          const canvas = snapshot.querySelector("canvas");
          if (canvas && performance.now() - lastCanvas > 100) { frames.push(canvas.toDataURL("image/webp", 0.25)); lastCanvas = performance.now(); }
        } else if (seen) {
          samples.push({ ms: Math.round(performance.now() - start), opacity: 0, alive: !window.__viperGame.character.isDead, removed: true });
          return;
        }
        if (performance.now() - start < 1000) requestAnimationFrame(sample);
      };
      (window).__qaMotionExitCapture = { samples, frames };
      requestAnimationFrame(sample);
      document.querySelector("#viper-death-screen [data-element-id='eclipse-action']")?.click();
    });
    await mode.waitForTimeout(1050);
    exit = await mode.evaluate(() => {
      const capture = (window).__qaMotionExitCapture;
      return { elapsedMs: capture.samples.at(-1)?.ms ?? 0, frameSamples: capture.frames.length, distinctCanvasFrames: new Set(capture.frames).size, opacitySamples: capture.samples, aliveAtStart: capture.samples[0]?.alive ?? false, snapshotVisibleAtEnd: Boolean(document.querySelector('[data-motion-exit="death"]')) };
    });
    exitVisibleAt120ms = exit.opacitySamples.some(sample => sample.ms >= 80 && sample.ms <= 160 && !sample.removed);
    if (exitVisibleAt120ms) await mode.screenshot({ path: "work/viper-motion-1.2/qa-reconstruccion-exit.png" });
  } else await mode.waitForFunction(() => !window.__viperGame.character.isDead, null, { timeout: 30000 });
  await mode.waitForFunction(() => !window.__viperGame.character.isDead && getComputedStyle(document.querySelector("#viper-death-screen")).display === "none", null, { timeout: 20000 });
  const after = await mode.evaluate(() => ({ alive: !window.__viperGame.character.isDead, hud: getComputedStyle(document.querySelector("#game-hud-layer")).visibility, cameraPaused: window.__viperGame.cameraController.isPaused, sky: window.__viperGame.environmentConfig.skyType }));
  const afterPerf = await sampleFrames();
  const consecutiveDeaths = [];
  for (let deathIndex = 2; deathIndex <= 3; deathIndex++) {
    await mode.evaluate(() => window.__viperGame.character.takeDamage(9999));
    await mode.locator("#viper-death-screen [data-element-id='eclipse-title']").waitFor({ state: "visible", timeout: 20000 });
    const canvasPresent = Boolean(await mode.locator("#viper-death-screen canvas").count());
    const respawnButton = mode.locator("#viper-death-screen [data-element-id='eclipse-action']");
    if (await respawnButton.isVisible()) await respawnButton.click();
    await mode.waitForFunction(() => !window.__viperGame.character.isDead && getComputedStyle(document.querySelector("#viper-death-screen")).display === "none", null, { timeout: 20000 });
    consecutiveDeaths.push({ deathIndex, canvasPresent, alive: await mode.evaluate(() => !window.__viperGame.character.isDead), hud: await mode.evaluate(() => getComputedStyle(document.querySelector("#game-hud-layer")).visibility), errors: errors.length });
  }
  const result = { ok: true, mapId: map.id, savedVersion, persisted, performance: { before, during: duringPerf, after: afterPerf, environment: "Brave headless + SwiftShader, 1440×900; 1.2 s RAF samples. Compare phase values directionally; software GPU is not representative of physical hardware." }, exit: { ...exit, visibleAt120ms: exitVisibleAt120ms }, duringDeath, after, skyIntact: skyBefore === duringDeath.sky && duringDeath.sky === after.sky, consecutiveDeaths, video: videoFile, errors, auth: "temporary local QA account (credentials not recorded)" };
  if (errors.length || !duringDeath.canvas || !after.alive || after.cameraPaused || !result.skyIntact || consecutiveDeaths.length !== 2 || consecutiveDeaths.some(death => !death.alive || death.hud !== "visible" || death.errors)) throw new Error(JSON.stringify(result));
  writeFileSync("work/viper-motion-1.2/qa-reconstruccion-auth-results.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  const video = mode.video();
  await browser.close();
  if (video) {
    const source = await video.path();
    copyFileSync(source, videoFile);
    const resultPath = "work/viper-motion-1.2/qa-reconstruccion-auth-results.json";
    if (existsSync(resultPath)) {
      const result = JSON.parse(readFileSync(resultPath, "utf8"));
      result.video = videoFile;
      writeFileSync(resultPath, JSON.stringify(result, null, 2));
    }
  }
}
