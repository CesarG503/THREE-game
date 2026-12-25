import { test, expect } from "@playwright/test";

test("Motion Quick mantiene vista, controles y lectura en cuatro resoluciones", async ({ page }) => {
	await page.route("**/motion-quick-responsive", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head><body style='margin:0'></body></html>" }));
	await page.goto("/motion-quick-responsive");
	await page.evaluate(async () => {
		const [{ openMotionQuickEditor }, { createDefaultExperienceModes }, { default: preset }] = await Promise.all([
			import("/src/client/ui/screens/MotionQuickEditor.ts"),
			import("/src/client/types/experienceMode.types.ts"),
			import("/src/client/ui/studio/presets/bauhaus.json"),
		]);
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = preset;
		mode.deathScreen.elements = preset.layers.map(layer => ({ ...layer, name: layer.id, visible: true, style: { ...layer.style } }));
		(window as any).quickEditor = openMotionQuickEditor({ mode, variables: { countdown: "3", cause: "QA", game_mode: "ARENA" }, onSaveAndApply: async () => ({ version: 2 }) });
	});
	const cases = [[1280, 720], [1366, 768], [1920, 1080], [510, 540]];
	for (const [width, height] of cases) {
		await page.setViewportSize({ width, height });
		const result = await page.evaluate(() => {
			const dialog = document.querySelector<HTMLElement>(".viper-mqe-dialog")!;
			const sidebar = document.querySelector<HTMLElement>(".viper-mqe-sidebar")!;
			const stage = document.querySelector<HTMLElement>(".viper-mqe-stage-box")!;
			const rect = dialog.getBoundingClientRect(), stageRect = stage.getBoundingClientRect();
			return { viewport: [innerWidth, innerHeight], modal: [rect.x, rect.y, rect.right, rect.bottom], bodyScrollWidth: document.documentElement.scrollWidth, textInputCount: dialog.querySelectorAll("input[type=text]").length, sidebarScrollable: sidebar.scrollHeight > sidebar.clientHeight, stage: [stageRect.width, stageRect.height], title: dialog.querySelector("h2")?.textContent };
		});
		expect(result.title).toBe("Personalizar pantalla de muerte");
		expect(result.textInputCount).toBeGreaterThan(0);
		expect(result.modal[0]).toBeGreaterThanOrEqual(-1);
		expect(result.modal[1]).toBeGreaterThanOrEqual(-1);
		expect(result.modal[2]).toBeLessThanOrEqual(width + 1);
		expect(result.modal[3]).toBeLessThanOrEqual(height + 1);
		expect(result.bodyScrollWidth).toBeLessThanOrEqual(width + 1);
		expect(result.stage[0]).toBeGreaterThan(0);
		if (width === 510) await page.screenshot({ path: "work/viper-motion-1.2/qa-quick-responsive-510x540.png" });
	}
	await page.evaluate(() => (window as any).quickEditor.close());
});
