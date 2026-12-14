import { test, expect } from "@playwright/test";

test("la pantalla Motion ajusta el texto en móvil cuando termina la entrada", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.setViewportSize({ width: 510, height: 540 });
	const composition = {
		schemaVersion: 2,
		name: "Mobile layout QA",
		compatibleTypes: ["death"],
		durationMs: 180,
		layers: [
			{ id: "title", type: "title", content: "PULSO CERO · EDD", x: 4, y: 28, width: 42, height: 12, style: { fontSize: 42, fontWeight: 800 } },
			{ id: "cause", type: "text", content: "CAUSA / Daño de combate", x: 7, y: 70, width: 56, height: 8, style: { fontSize: 28 } },
		],
		timeline: [
			{ target: "title", phase: "enter", at: 0, duration: 100, properties: { translateX: [0, -220], opacity: [1, 1] } },
		],
	};
	await page.route("**/mobile-death-motion-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><script type="module">import { DeathScreen } from "/src/client/ui/DeathScreen.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; window.showDeath = (composition) => { const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.version=2; mode.deathScreen.motion=composition; mode.deathScreen.elements=composition.layers.map((layer) => ({...layer, name:layer.id, type:layer.type, visible:true, style:{...layer.style}})); const screen = new DeathScreen(); screen.showPreview(mode); window.deathScreen=screen; };</script></body></html>` }));
	await page.goto("/mobile-death-motion-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).showDeath)).toBe("function");
	await page.evaluate((data) => (window as any).showDeath(data), composition);
	const title = page.locator("#viper-death-screen [data-element-id='title']");
	const cause = page.locator("#viper-death-screen [data-element-id='cause']");
	await expect(title).toBeVisible();
	await expect(cause).toBeVisible();
	await page.waitForTimeout(350);
	const result = await page.evaluate(() => {
		const title = document.querySelector<HTMLElement>("#viper-death-screen [data-element-id='title']")!;
		const cause = document.querySelector<HTMLElement>("#viper-death-screen [data-element-id='cause']")!;
		const titleRect = title.getBoundingClientRect();
		const causeStyle = getComputedStyle(cause);
		return { titleLeft: titleRect.left, titleRight: titleRect.right, causeFontSize: causeStyle.fontSize, causeLineHeight: causeStyle.lineHeight };
	});
	expect(result.titleLeft).toBeGreaterThanOrEqual(0);
	expect(result.titleRight).toBeLessThanOrEqual(510);
	expect(result.causeFontSize).toBe("12.75px");
	expect(result.causeLineHeight).toBe("15.9375px");
	await page.screenshot({ path: "work/viper-motion-1.2/mobile-death-preview-after.png" });
	await page.evaluate(() => (window as any).deathScreen.destroy());
	expect(errors).toEqual([]);
});

test("no duplica la acción cuando la composición mantiene visible su botón principal", async ({ page }) => {
	page.setDefaultTimeout(10000);
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.route("**/death-action-guard-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><script type="module">import { DeathScreen } from "/src/client/ui/DeathScreen.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; import composition from "/src/client/ui/studio/presets/punto-final.json"; window.showDeath = () => { const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.version=2; mode.deathScreen.motion=composition; mode.deathScreen.elements=composition.layers.map((layer) => ({...layer, name:layer.id, visible:true, style:{...layer.style}})); const screen = new DeathScreen(); screen.showPreview(mode); const blocker=document.createElement("div"); blocker.id="qa-world-overlay"; blocker.style.cssText="position:absolute;left:60%;top:82%;width:39%;height:17%;z-index:999999;pointer-events:auto"; document.querySelector("#viper-death-visual-viewport").appendChild(blocker); window.deathScreen=screen; };</script></body></html>` }));
	await page.goto("/death-action-guard-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).showDeath)).toBe("function");
	await page.evaluate(() => (window as any).showDeath());
	const action = page.locator("#viper-death-screen [data-element-id='editorial-action']");
	await expect(action).toBeVisible();
	await page.waitForTimeout(4300);
	await expect(page.locator("#viper-death-screen .viper-death-action-fallback")).toHaveCount(0);
	await expect(action).toBeVisible();
	const reachable = await page.evaluate(() => { const button=document.querySelector<HTMLElement>("[data-element-id='editorial-action']")!; const rect=button.getBoundingClientRect(); return document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2) === button; });
	expect(reachable).toBe(true);
	await page.screenshot({ path: "work/viper-motion-1.2/punto-final-action-after.png" });
	await page.evaluate(() => (window as any).deathScreen.destroy());
	expect(errors).toEqual([]);
});

test("coloca la acción de respaldo junto al botón visible cuando una capa lo cubre", async ({ page }) => {
	page.setDefaultTimeout(10000);
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.route("**/death-action-overlap-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><script type="module">import { DeathScreen } from "/src/client/ui/DeathScreen.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; import composition from "/src/client/ui/studio/presets/punto-final.json"; window.showDeath = () => { const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.version=2; mode.deathScreen.motion=composition; mode.deathScreen.elements=composition.layers.map((layer) => ({...layer, name:layer.id, visible:true, style:{...layer.style}})); const screen = new DeathScreen(); screen.showPreview(mode); const blocker=document.createElement("div"); blocker.id="qa-world-overlay"; blocker.style.cssText="position:absolute;left:60%;top:82%;width:39%;height:17%;z-index:2147482001;pointer-events:auto"; document.querySelector("#viper-death-visual-viewport").appendChild(blocker); window.deathScreen=screen; };</script></body></html>` }));
	await page.goto("/death-action-overlap-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).showDeath)).toBe("function");
	await page.evaluate(() => (window as any).showDeath());
	await page.waitForTimeout(4300);
	const action = page.locator("#viper-death-screen [data-element-id='editorial-action']");
	const fallback = page.locator("#viper-death-screen .viper-death-action-fallback");
	await expect(action).toBeVisible();
	await expect(fallback).toBeVisible();
	const overlap = await page.evaluate(() => {
		const actionRect=document.querySelector<HTMLElement>("[data-element-id='editorial-action']")!.getBoundingClientRect();
		const fallbackRect=document.querySelector<HTMLElement>(".viper-death-action-fallback")!.getBoundingClientRect();
		return !(actionRect.right <= fallbackRect.left || fallbackRect.right <= actionRect.left || actionRect.bottom <= fallbackRect.top || fallbackRect.bottom <= actionRect.top);
	});
	expect(overlap).toBe(false);
	const fallbackReachable = await page.evaluate(() => { const button=document.querySelector<HTMLElement>(".viper-death-action-fallback")!; const rect=button.getBoundingClientRect(); return document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2) === button; });
	expect(fallbackReachable).toBe(true);
	await page.evaluate(() => (window as any).deathScreen.destroy());
});
