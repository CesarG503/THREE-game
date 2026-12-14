import { test, expect } from "@playwright/test";

test("Auto-Key del Inspector anima la escala uniforme sin cambiar la escala base", async ({ page }) => {
	await page.route("**/spatial-scale-auto-key", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = { schemaVersion: 2, name: "Scale QA", compatibleTypes: ["death"], durationMs: 1600,
			layers: [{ id: "cube", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial: { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "cool" } }], timeline: [] };
		mode.deathScreen.elements = [{ id: "cube", type: "spatial", name: "Cube", x: 50, y: 50, width: 30, height: 30, style: {} }];
		const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/spatial-scale-auto-key");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const editor = page.locator('section[aria-label="Spatial Motion · parámetros de geometría"]');
	await page.evaluate(() => {
		const editor = (window as any).editor;
		editor.selectElement("cube"); editor.timelineCurrentTime = 1000;
		editor.updatePropertiesPanel(); editor.updateTimelineDock();
	});
	await page.getByRole("button", { name: /Auto-Key OFF/ }).click();
	await editor.getByRole("spinbutton", { name: "Escala X" }).fill("2");
	await editor.getByRole("spinbutton", { name: "Escala X" }).press("Tab");
	await expect.poll(() => page.evaluate(() => {
		const motion = (window as any).editor.getV2Motion(), layer = motion.layers[0], track = motion.timeline.find((candidate: any) => candidate.target === "cube");
		return { base: layer.spatial.scale, scale: track?.properties.spatialScale, times: track?.keyframeTimes.spatialScale };
	})).toEqual({ base: [1, 1, 1], scale: [1, 2], times: [0, 1000] });
	await page.evaluate(() => {
		const editor = (window as any).editor;
		editor.getV2Motion().layers[0].spatial.scale = [1.5, 1, 1];
		editor.timelineCurrentTime = 1200; editor.updatePropertiesPanel(); editor.updateTimelineDock();
	});
	await editor.getByRole("spinbutton", { name: "Escala Y" }).fill("2");
	await editor.getByRole("spinbutton", { name: "Escala Y" }).press("Tab");
	await expect.poll(() => page.evaluate(() => {
		const motion = (window as any).editor.getV2Motion();
		return { base: motion.layers[0].spatial.scale, scale: motion.timeline[0].properties.spatialScale };
	})).toEqual({ base: [1.5, 1, 1], scale: [1, 2] });
});
