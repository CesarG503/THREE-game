import { test, expect } from "@playwright/test";

test("Auto-Key del Inspector anima la escala uniforme sin cambiar la escala base", async ({ page }) => {
	await page.route("**/spatial-scale-auto-key", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = { schemaVersion: 2, name: "Scale QA", compatibleTypes: ["death"], durationMs: 1600,
			layers: [
				{ id: "cube", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial: { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "cool" } },
				{ id: "radial", type: "vector", x: 50, y: 35, width: 30, height: 30, viewBox: [0, 0, 100, 100], shapes: [{ id: "ring", kind: "circle", cx: 50, cy: 50, r: 20, fill: "none", stroke: "#ffffff", strokeWidth: 2 }], geometry: { kind: "radial", count: 8, radius: 12, startAngle: -90, angleSpan: 360, phase: 0 } }
			], timeline: [] };
	mode.deathScreen.elements = [{ id: "cube", type: "spatial", name: "Cube", x: 50, y: 50, width: 30, height: 30, style: {} }, { id: "radial", type: "vector", name: "Radial", x: 50, y: 35, width: 30, height: 30, style: {} }];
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
	await page.evaluate(() => {
		const editor = (window as any).editor;
		editor.exitCanvasAnimationView(); editor.timelineCurrentTime = 1000; editor.selectElement("radial");
		editor.updateCanvas(); editor.updateTimelineDock();
	});
	await page.locator(".studio-repeat-layer-btn").click();
	const radialPopover = page.getByRole("dialog", { name: "Repetir capa" });
	await radialPopover.getByRole("combobox", { name: "Disposición" }).selectOption("radial-generator");
	await radialPopover.getByRole("spinbutton", { name: "Copias" }).fill("12");
	await radialPopover.getByRole("spinbutton", { name: "Radio (unidades SVG)" }).fill("25");
	await radialPopover.getByRole("spinbutton", { name: "Desfase colectivo (°)" }).fill("45");
	await radialPopover.getByRole("button", { name: "Actualizar estructura" }).click();
	await expect(radialPopover.getByText("Radio y desfase animados con Auto-Key; los demás parámetros se guardaron como base.")).toBeVisible();
	const radialKey = await page.evaluate(() => {
		const motion = (window as any).editor.getV2Motion(), layer = motion.layers.find((candidate: any) => candidate.id === "radial"), track = motion.timeline.find((candidate: any) => candidate.target === "radial");
		return { geometry: layer.geometry, properties: track?.properties, times: track?.keyframeTimes };
	});
	expect(radialKey.geometry).toMatchObject({ count: 12, radius: 12, phase: 0 });
	expect(radialKey.properties).toMatchObject({ radialRadius: [12, 25], radialPhase: [0, 45] });
	expect(radialKey.times).toMatchObject({ radialRadius: [0, 1000], radialPhase: [0, 1000] });
});
