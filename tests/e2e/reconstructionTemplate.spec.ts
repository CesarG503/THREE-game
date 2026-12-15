import { test, expect } from "@playwright/test";

test("Eclipse · Reconstrucción aparece en la galería y reproduce su secuencia cinematográfica", async ({ page }) => {
	await page.route("**/reconstruction-template", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><main id='host' style='position:relative;width:1280px;height:720px;overflow:hidden;background:#090b10'></main></body></html>" }));
	await page.goto("/reconstruction-template");
	const result = await page.evaluate(async () => {
		const [{ default: preset }, cards, rendererModule] = await Promise.all([
			import("/src/client/ui/studio/presets/reconstruccion.json"),
			import("/src/client/ui/screens/ScreenCards.ts"),
			import("/src/client/ui/studio/MotionCompositionRenderer.ts"),
		]);
		const template = cards.DEATH_TEMPLATE_CATALOG.find(item => item.id === "reconstruccion");
		const composition = template && cards.buildDeathTemplateComposition(template, { reconstruccion: preset });
		if (!composition) return { valid: false, errors: ["No se pudo construir la tarjeta de galería"] };
		const host = document.querySelector("#host") as HTMLElement;
		const renderer = rendererModule.createMotionRenderer(composition, { context: "death", mode: "preview", variables: { countdown: "4", cause: "Duelo", killer_name: "Rival" } });
		host.append(renderer.element);
		renderer.start();
		const capture = (time: number) => { renderer.preview!.seek(time); return { image: host.querySelector("canvas")?.toDataURL() ?? renderer.element.innerHTML, title: renderer.element.querySelector('[data-element-id="eclipse-title"]')?.textContent }; };
		const intro = capture(350), assembly = capture(1100), complete = capture(1900), stable = capture(4200);
		(window as any).reconstructionRenderer = renderer;
		return { valid: true, card: template.name, compositionName: composition.name, spatialInstances: composition.layers.find(layer => layer.id === "eclipse-fragments")?.spatial?.instances.count, title: complete.title, introChanged: intro.image !== assembly.image, assemblyChanged: assembly.image !== complete.image, ambientChanged: complete.image !== stable.image };
	});
	expect(result.valid).toBe(true);
	expect(result.card).toBe("Eclipse · Reconstrucción");
	expect(result.compositionName).toBe("Eclipse · Reconstrucción");
	expect(result.spatialInstances).toBe(36);
	expect(result.introChanged).toBe(true);
	expect(result.assemblyChanged).toBe(true);
	expect(result.ambientChanged).toBe(true);
	await page.evaluate(() => (window as any).reconstructionRenderer.preview.seek(350));
	await page.screenshot({ path: "work/viper-motion-1.2/qa-reconstruccion-fragmentos.png" });
	await page.evaluate(() => (window as any).reconstructionRenderer.preview.seek(1900));
	await page.screenshot({ path: "work/viper-motion-1.2/qa-reconstruccion-ensamblada.png" });
	const released = await page.evaluate(() => { const renderer = (window as any).reconstructionRenderer; renderer.dispose(); return document.querySelector("#host")!.childElementCount === 0; });
	expect(released).toBe(true);
});
