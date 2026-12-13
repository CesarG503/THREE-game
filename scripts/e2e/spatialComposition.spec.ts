import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("la composición híbrida usa un solo canvas para dos geometrías espaciales y permite seek", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	const composition = JSON.parse(await readFile(new URL("../../examples/viper-motion/spatial-studio-study.json", import.meta.url), "utf8"));
	const original = composition.layers.find((layer: { id: string }) => layer.id === "reactor-outer");
	const second = structuredClone(original);
	second.id = "reactor-secondary";
	second.x = 36;
	second.y = 58;
	second.spatial.position = [-2.5, -0.4, -1];
	second.spatial.material = "amber";
	second.spatial.instances.count = 12;
	composition.layers.push(second);
	composition.timeline.push({ target: second.id, phase: "enter", at: 0, duration: 1200, properties: { spatialRotationY: [-65, 35], spatialRadius: [0.2, 1.4] } });
	await page.route("**/spatial-composition-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#080d16"><div id="stage" style="position:relative;width:1280px;height:800px"></div><script type="module">import { createMotionRenderer } from "/src/client/ui/studio/MotionCompositionRenderer.ts"; window.mount = (data) => { const renderer = createMotionRenderer(data, { context: "death", mode: "preview" }); document.querySelector("#stage").append(renderer.element); renderer.start(); window.motionRenderer = renderer; return Boolean(renderer.preview); };</script></body></html>` }));
	await page.goto("/spatial-composition-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).mount)).toBe("function");
	const started = await page.evaluate((data) => (window as any).mount(data), composition);
	expect(started).toBe(true);
	await expect(page.locator(".viper-motion-spatial-scene canvas")).toHaveCount(1);
	await page.evaluate(() => (window as any).motionRenderer.preview.seek(700));
	await page.screenshot({ path: "work/viper-motion-1.2/spatial-composition-two-objects.png" });
	const canvas = page.locator(".viper-motion-spatial-scene canvas");
	expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).width)).toBeGreaterThan(0);
	await page.evaluate(() => (window as any).motionRenderer.dispose());
	await expect(page.locator(".viper-motion-spatial-scene canvas")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Studio añade dos objetos espaciales en el lienzo principal y conserva sus capas", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.route("**/spatial-studio-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0"><div id="studio" style="height:100vh"></div><script type="module">import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; const mode = createDefaultExperienceModes().modes[0]; const stored = localStorage.getItem("spatial-studio-check"); const saved = stored ? JSON.parse(stored) : null; mode.deathScreen.motion = saved?.motion ?? { schemaVersion:2, name:"Spatial Editor QA", compatibleTypes:["death"], durationMs:4000, layers:[], timeline:[] }; mode.deathScreen.elements = saved?.elements ?? []; const editor = new DeathScreenEditor({mode,onSync:()=>{},onPersist:async()=>{localStorage.setItem("spatial-studio-check",JSON.stringify({motion:mode.deathScreen.motion,elements:mode.deathScreen.elements}));return {version:2}}}); editor.render(document.querySelector("#studio")); window.editor=editor;</script></body></html>` }));
	await page.goto("/spatial-studio-check");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	const result = await page.evaluate(() => {
		const editor = (window as any).editor;
		const first = editor.insertSpatialLayer();
		const second = editor.insertSpatialLayer();
		return { ids: [first?.id, second?.id], layers: editor.getV2Motion().layers.filter((layer: any) => layer.type === "spatial").map((layer: any) => layer.id) };
	});
	expect(result.ids).toEqual(["spatial-1", "spatial-2"]);
	expect(result.layers).toEqual(result.ids);
	await expect(page.locator("#viper-motion-preview > .viper-motion-spatial-scene canvas")).toHaveCount(1);
	const sameCanvasAfterSelection = await page.evaluate(() => {
		const before = document.querySelector("#viper-motion-preview > .viper-motion-spatial-scene canvas");
		(window as any).editor.selectElement("spatial-1");
		return before === document.querySelector("#viper-motion-preview > .viper-motion-spatial-scene canvas");
	});
	expect(sameCanvasAfterSelection).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	await page.evaluate(() => { (window as any).spatialCanvasBeforeEdit = document.querySelector("#viper-motion-preview > .viper-motion-spatial-scene canvas"); });
	await page.getByRole("spinbutton", { name: "Radio", exact: true }).fill("3.4");
	await page.getByRole("spinbutton", { name: "Radio", exact: true }).press("Tab");
	await page.getByRole("combobox", { name: "Material", exact: true }).selectOption("amber");
	const incremental = await page.evaluate(() => ({
		sameCanvas: (window as any).spatialCanvasBeforeEdit === document.querySelector("#viper-motion-preview > .viper-motion-spatial-scene canvas"),
		radius: (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "spatial-1").spatial.instances.radius,
		material: (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "spatial-1").spatial.material,
	}));
	expect(incremental).toEqual({ sameCanvas: true, radius: 3.4, material: "amber" });
	await page.screenshot({ path: "work/viper-motion-1.2/spatial-incremental-editor.png", fullPage: true });
	await page.getByRole("spinbutton", { name: "Cantidad", exact: true }).fill("2");
	await page.getByRole("spinbutton", { name: "Cantidad", exact: true }).press("Tab");
	await expect(page.locator("#viper-motion-preview > .viper-motion-spatial-scene canvas")).toHaveCount(1);
	expect(await page.evaluate(() => (window as any).spatialCanvasBeforeEdit === document.querySelector("#viper-motion-preview > .viper-motion-spatial-scene canvas"))).toBe(false);
	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(() => page.evaluate(() => (window as any).editor?.getV2Motion().layers.filter((layer: any) => layer.type === "spatial").map((layer: any) => layer.id))).toEqual(result.ids);
	await expect(page.locator("#viper-motion-preview > .viper-motion-spatial-scene canvas")).toHaveCount(1);
	await page.evaluate(() => (window as any).editor.dispose());
	expect(errors).toEqual([]);
});

test("la pantalla de muerte real monta y libera la escena espacial", async ({ page }) => {
	const composition = JSON.parse(await readFile(new URL("../../examples/viper-motion/spatial-studio-study.json", import.meta.url), "utf8"));
	const source = composition.layers.find((layer: { id: string }) => layer.id === "reactor-outer");
	const second = structuredClone(source);
	second.id = "reactor-second";
	second.type = "spatial";
	delete second.viewBox;
	delete second.shapes;
	delete second.geometry;
	second.spatial.material = "amber";
	composition.layers.push(second);
	composition.timeline.push({ target: "reactor-label", phase: "exit", at: 0, duration: 700, properties: { opacity: [1, 0] } });
	await page.route("**/spatial-death-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#080d16"><script type="module">import { DeathScreen } from "/src/client/ui/DeathScreen.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; window.actions=[]; window.showDeath = (composition) => { const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.motion=composition; mode.deathScreen.version=2; const screen = new DeathScreen((action)=>window.actions.push(action)); screen.show({cause:"damage",willRespawn:true,respawnDelay:0,remainingRespawns:-1,activeMode:mode}); window.deathScreen=screen; };</script></body></html>` }));
	await page.goto("/spatial-death-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).showDeath)).toBe("function");
	await page.evaluate((data) => (window as any).showDeath(data), composition);
	await expect(page.locator("#viper-death-screen .viper-motion-spatial-scene canvas")).toHaveCount(1);
	await expect(page.locator("#viper-death-screen")).toBeVisible();
	await page.waitForTimeout(2300);
	await page.getByRole("button", { name: /Reaparecer/i }).first().click();
	const exitFrame = await page.evaluate(() => {
		const canvas = document.querySelector<HTMLCanvasElement>("[data-motion-exit='death'] .viper-motion-spatial-scene canvas");
		return { present: Boolean(canvas), width: canvas?.width ?? 0, actions: (window as any).actions };
	});
	expect(exitFrame.present).toBe(true);
	expect(exitFrame.width).toBeGreaterThan(0);
	expect(exitFrame.actions).toEqual(["respawn"]);
	const exitCanvas = page.locator("[data-motion-exit='death'] .viper-motion-spatial-scene canvas");
	const first = await exitCanvas.screenshot();
	await page.waitForTimeout(250);
	const secondFrame = await exitCanvas.screenshot();
	expect(first.equals(secondFrame)).toBe(false);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-spatial-exit.png" });
	await expect(page.locator("#viper-death-screen .viper-motion-spatial-scene canvas")).toHaveCount(0);
	await expect(exitCanvas).toHaveCount(0, { timeout: 2500 });
});
