import { test, expect } from "@playwright/test";

test("Bauhaus contrasta con Reconstrucción, se personaliza y conserva la coreografía vectorial", async ({ page }) => {
	await page.route("**/bauhaus-template", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><main id='host' style='position:relative;width:1280px;height:720px;overflow:hidden;background:#090b10'></main></body></html>" }));
	await page.goto("/bauhaus-template");
	const result = await page.evaluate(async () => {
		const [{ default: preset }, cards, rendererModule] = await Promise.all([
			import("/src/client/ui/studio/presets/bauhaus.json"),
			import("/src/client/ui/screens/ScreenCards.ts"),
			import("/src/client/ui/studio/MotionCompositionRenderer.ts"),
		]);
		const template = cards.DEATH_TEMPLATE_CATALOG.find(item => item.id === "bauhaus");
		const composition = template && cards.buildDeathTemplateComposition(template, { bauhaus: preset });
		if (!composition) return { valid: false };
		composition.params!.accent!.value = "#d90429";
		const host = document.querySelector("#host") as HTMLElement;
		const renderer = rendererModule.createMotionRenderer(composition, { context: "death", mode: "preview", variables: { countdown: "3", cause: "Duelo", killer_name: "Rival", game_mode: "ARENA" } });
		host.append(renderer.element); renderer.start();
		const sample = (time: number) => { renderer.preview!.seek(time); return { svg: renderer.element.querySelector("svg")?.outerHTML ?? "", title: renderer.element.querySelector('[data-element-id="titulo-bauhaus"]')?.textContent }; };
		const opening = sample(250), assembled = sample(1900), orbit = sample(4000);
		(window as any).bauhausRenderer = renderer;
		return { valid: true, card: template.name, param: renderer.element.style.getPropertyValue("--vm-accent").trim(), hasSvg: Boolean(renderer.element.querySelector("svg")), title: assembled.title, opens: opening.svg !== assembled.svg, continues: assembled.svg !== orbit.svg };
	});
	expect(result.valid).toBe(true);
	expect(result.card).toBe("Bauhaus");
	expect(result.param).toBe("#d90429");
	expect(result.hasSvg).toBe(true);
	expect(result.title).toContain("FUERA DE JUEGO");
	expect(result.opens).toBe(true);
	expect(result.continues).toBe(true);
	await page.evaluate(() => (window as any).bauhausRenderer.preview.seek(1900));
	await page.screenshot({ path: "work/viper-motion-1.2/qa-bauhaus-editorial.png" });
	const released = await page.evaluate(() => { const renderer = (window as any).bauhausRenderer; renderer.dispose(); return document.querySelector("#host")!.childElementCount === 0; });
	expect(released).toBe(true);
});
