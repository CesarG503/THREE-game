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
