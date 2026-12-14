import { test, expect } from "@playwright/test";

test("Studio selecciona objetos 3D reales y arrastra su posición con historial", async ({ page }) => {
	await page.route("**/spatial-canvas-selection", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		const spatial = x => ({ primitive: "box", dimensions: [1, 1, 1], position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "cool" });
		mode.deathScreen.motion = { schemaVersion: 2, name: "Spatial QA", compatibleTypes: ["death"], durationMs: 2000, layers: [{ id: "left", type: "spatial", x: 50, y: 50, width: 26, height: 26, spatial: spatial(-2) }, { id: "right", type: "spatial", x: 50, y: 50, width: 26, height: 26, spatial: spatial(2) }], timeline: [] };
		mode.deathScreen.elements = [{ id: "left", type: "spatial", name: "Izquierda", x: 50, y: 50, width: 26, height: 26, style: {} }, { id: "right", type: "spatial", name: "Derecha", x: 50, y: 50, width: 26, height: 26, style: {} }];
		const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/spatial-canvas-selection");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const points = await page.evaluate(() => {
		const editor = (window as any).editor;
		const rect = editor.canvasEl.getBoundingClientRect();
		const found: Record<string, { x: number; y: number }> = {};
		for (let y = .25; y < .75; y += .025) for (let x = .15; x < .85; x += .025) {
			const clientX = rect.left + rect.width * x, clientY = rect.top + rect.height * y;
			const id = editor.canvasSpatialScene?.pick(clientX, clientY);
			if (id && !found[id]) found[id] = { x: clientX, y: clientY };
		}
		return found;
	});
	expect(Object.keys(points).sort()).toEqual(["left", "right"]);
	await page.mouse.click(points.left.x, points.left.y);
	await expect.poll(() => page.evaluate(() => [...(window as any).editor.selectedElementIds])).toEqual(["left"]);
	await expect(page.locator(".studio-element-gizmo")).toHaveCount(0);
	await page.mouse.click(points.right.x, points.right.y);
	await expect.poll(() => page.evaluate(() => [...(window as any).editor.selectedElementIds])).toEqual(["right"]);
	await page.mouse.click(points.left.x, points.left.y);
	await expect.poll(() => page.evaluate(() => [...(window as any).editor.selectedElementIds])).toEqual(["left"]);
	const before = await page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.position);
	await page.mouse.move(points.left.x, points.left.y);
	await page.mouse.down();
	await page.mouse.move(points.left.x + 45, points.left.y + 20, { steps: 5 });
	await page.mouse.up();
	const after = await page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.position);
	expect(after[0]).toBeGreaterThan(before[0]);
	expect(after[1]).toBeLessThan(before[1]);
	await expect(page.getByRole("spinbutton", { name: "Posición X" })).toHaveValue(String(after[0]));
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.position)).toEqual(before);
	await page.getByRole("button", { name: "Rehacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.position)).toEqual(after);
	const pointForLeft = () => page.evaluate(() => {
		const editor = (window as any).editor, rect = editor.canvasEl.getBoundingClientRect();
		for (let y = .2; y < .8; y += .02) for (let x = .1; x < .9; x += .02) {
			const px = rect.left + rect.width * x, py = rect.top + rect.height * y;
			if (editor.canvasSpatialScene?.pick(px, py) === "left") return { x: px, y: py };
		}
		return null;
	});
	await page.getByRole("button", { name: "Gizmo 3D Rotar Y" }).click();
	let point = await pointForLeft();
	expect(point).not.toBeNull();
	await page.mouse.move(point!.x, point!.y); await page.mouse.down();
	await page.mouse.move(point!.x + 45, point!.y, { steps: 5 }); await page.mouse.up();
	const rotation = await page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.rotation[1]);
	expect(rotation).toBeGreaterThan(0);
	await expect(page.getByRole("spinbutton", { name: "Rotación Y°" })).toHaveValue(String(rotation));
	await page.getByRole("button", { name: "Gizmo 3D Escalar" }).click();
	point = await pointForLeft();
	expect(point).not.toBeNull();
	await page.mouse.move(point!.x, point!.y); await page.mouse.down();
	await page.mouse.move(point!.x + 40, point!.y, { steps: 5 }); await page.mouse.up();
	const scale = await page.evaluate(() => (window as any).editor.getV2Motion().layers.find((layer: any) => layer.id === "left").spatial.scale);
	expect(scale[0]).toBeGreaterThan(1);
	await expect(page.getByRole("spinbutton", { name: "Escala X" })).toHaveValue(String(scale[0]));
	const initialResources = await page.evaluate(() => {
		const editor = (window as any).editor;
		(window as any).spatialSceneBefore = editor.canvasSpatialScene;
		return editor.canvasSpatialScene.resourceStats();
	});
	await page.getByRole("spinbutton", { name: "Cantidad" }).fill("4");
	await page.getByRole("spinbutton", { name: "Cantidad" }).press("Tab");
	await page.getByRole("combobox", { name: "Distribución" }).selectOption("helix");
	const resources = await page.evaluate(() => {
		const editor = (window as any).editor;
		return { sameScene: editor.canvasSpatialScene === (window as any).spatialSceneBefore, stats: editor.canvasSpatialScene.resourceStats() };
	});
	expect(resources.sameScene).toBe(true);
	expect(resources.stats.renderersCreated).toBe(initialResources.renderersCreated);
	expect(resources.stats.meshesCreated - initialResources.meshesCreated).toBe(2);
	expect(resources.stats.meshesDisposed - initialResources.meshesDisposed).toBe(2);
	const quickSync = await page.evaluate(async () => {
		const { syncMotionLayersFromElements } = await import("/src/client/ui/screens/MotionQuickEditor.ts");
		const editor = (window as any).editor;
		const composition = structuredClone(editor.getV2Motion());
		syncMotionLayersFromElements(composition, editor.screen.elements);
		return composition.layers.filter((layer: any) => layer.spatial).map((layer: any) => ({ id: layer.id, position: layer.spatial.position }));
	});
	expect(quickSync).toEqual([{ id: "left", position: after }, { id: "right", position: [2, 0, 0] }]);
	const expectedPan = await page.evaluate(() => {
		const editor = (window as any).editor;
		return (50 - editor.canvasSpatialScene.projectLayerCenter("left").x) * 4;
	});
	await page.getByRole("button", { name: "Encuadrar objeto 3D seleccionado" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.canvasPanX)).toBeCloseTo(expectedPan, 1);
	const controlsVisible = await page.evaluate(() => {
		const editor = (window as any).editor;
		const controls = editor.spatialCanvasControlsEl.getBoundingClientRect(), viewport = editor.canvasViewport.getBoundingClientRect();
		return controls.left >= viewport.left && controls.right <= viewport.right;
	});
	expect(controlsVisible).toBe(true);
	await page.getByRole("button", { name: "Gizmo 3D Mover XY" }).click();
	await page.getByRole("button", { name: /Auto-Key OFF/ }).click();
	await page.evaluate(() => { (window as any).editor.timelineCurrentTime = 800; (window as any).editor.updateTimelineDock(); });
	point = await pointForLeft();
	expect(point).not.toBeNull();
	await page.mouse.move(point!.x, point!.y); await page.mouse.down();
	await page.mouse.move(point!.x + 30, point!.y + 20, { steps: 5 }); await page.mouse.up();
	const keyed = await page.evaluate(() => {
		const editor = (window as any).editor, motion = editor.getV2Motion();
		return { base: motion.layers.find((layer: any) => layer.id === "left").spatial.position, track: motion.timeline.find((track: any) => track.target === "left") };
	});
	expect(keyed.base).toEqual(after);
	expect(keyed.track?.keyframeTimes?.spatialX).toEqual([0, 800]);
	expect(keyed.track?.keyframeTimes?.spatialY).toEqual([0, 800]);
	expect(keyed.track?.properties?.spatialX?.[1]).toBeGreaterThan(after[0]);
	await page.evaluate(() => { const editor = (window as any).editor; editor.exitCanvasAnimationView(); editor.timelineCurrentTime = 1000; editor.updateCanvas(); });
	await page.getByRole("button", { name: "Gizmo 3D Rotar Y" }).click();
	point = await pointForLeft();
	expect(point).not.toBeNull();
	await page.mouse.move(point!.x, point!.y); await page.mouse.down();
	await page.mouse.move(point!.x + 25, point!.y, { steps: 4 }); await page.mouse.up();
	await page.evaluate(() => { const editor = (window as any).editor; editor.exitCanvasAnimationView(); editor.timelineCurrentTime = 1200; editor.updateCanvas(); });
	await page.getByRole("button", { name: "Gizmo 3D Escalar" }).click();
	point = await pointForLeft();
	expect(point).not.toBeNull();
	await page.mouse.move(point!.x, point!.y); await page.mouse.down();
	await page.mouse.move(point!.x + 25, point!.y, { steps: 4 }); await page.mouse.up();
	const extended = await page.evaluate(() => {
		const editor = (window as any).editor, motion = editor.getV2Motion();
		return { base: motion.layers.find((layer: any) => layer.id === "left").spatial, tracks: motion.timeline.filter((track: any) => track.target === "left") };
	});
	expect(extended.base.position).toEqual(after);
	expect(extended.base.rotation[1]).toBe(rotation);
	expect(extended.base.scale).toEqual(scale);
	expect(extended.tracks).toHaveLength(1);
	expect(extended.tracks[0].duration).toBe(1200);
	expect(extended.tracks[0].keyframeTimes.spatialX).toEqual([0, 800, 1000, 1200]);
	expect(extended.tracks[0].keyframeTimes.spatialRotationY).toEqual([0, 1000, 1200]);
	expect(extended.tracks[0].keyframeTimes.spatialScale).toEqual([0, 1200]);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-spatial-direct-selection.png", fullPage: true });
	const released = await page.evaluate(() => {
		const editor = (window as any).editor, scene = (window as any).spatialSceneBefore;
		editor.dispose();
		return scene.resourceStats();
	});
	expect(released.renderersDisposed).toBe(released.renderersCreated);
	expect(released.meshesDisposed).toBe(released.meshesCreated);
	expect(released.geometriesDisposed).toBe(released.geometriesCreated);
	expect(released.materialsDisposed).toBe(released.materialsCreated);
});
