import { test, expect } from "@playwright/test";

test("Spatial Motion anima color y acabado del material en la escena Three.js", async ({ page }) => {
	await page.route("**/spatial-material-animation", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><div id='host' style='width:900px;height:560px;background:#050a10'></div></body></html>" }));
	await page.goto("/spatial-material-animation");
	const result = await page.evaluate(async () => {
		const { createSpatialCompositionScene } = await import("/src/client/ui/studio/SpatialCompositionScene.ts");
		const { createTimeline } = await import("/node_modules/animejs/dist/modules/timeline/index.js");
		const spatial = {
			primitive: "torus", dimensions: [1.3, 0.35, 1.3], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
			instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "cool",
		};
		const composition: any = {
			schemaVersion: 2, name: "Acabado", compatibleTypes: ["death"], durationMs: 900,
			spatialScene: { camera: { position: [0, 2.5, 8], target: [0, 0, 0], fov: 42 }, lighting: "cool", lightingRig: { keyIntensity: 2.8, keyPosition: [4, 7, 5], keyColor: "#71e9ff" } },
			layers: [{ id: "core", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial }],
			timeline: [{ target: "core", phase: "enter", at: 0, duration: 900, ease: "linear", properties: {
				spatialMaterialColor: ["#00d2ff", "#ff8b4a"], spatialMetalness: [0.1, 0.95], spatialRoughness: [0.9, 0.12],
				spatialEmissiveIntensity: [0.1, 2.4], spatialMaterialOpacity: [1, 0.45],
			} }, { target: "scene_lighting", phase: "enter", at: 0, duration: 900, ease: "linear", properties: {
				sceneKeyIntensity: [2.8, 6], sceneKeyPositionX: [4, -3], sceneKeyColor: ["#71e9ff", "#ff7040"],
			} }],
		};
		const host = document.querySelector("#host") as HTMLElement;
		const scene = createSpatialCompositionScene(host, composition);
		const timeline = createTimeline({ autoplay: false, onUpdate: () => scene.onUpdate() });
		scene.installTimeline(timeline, { enter: { start: 0, end: 900 }, ambient: { start: 900, end: 900 }, exit: { start: 900, end: 900 } });
		timeline.seek(0); const start = scene.captureFrame();
		timeline.seek(450); const middle = scene.captureFrame();
		timeline.seek(900); const end = scene.captureFrame();
		scene.dispose();
		const resources = scene.resourceStats();
		return { changedAtMiddle: start !== middle, changedAtEnd: middle !== end, resources, hostClean: host.childElementCount === 0 };
	});
	expect(result.changedAtMiddle).toBe(true);
	expect(result.changedAtEnd).toBe(true);
	expect(result.resources.renderersDisposed).toBe(result.resources.renderersCreated);
	expect(result.resources.meshesDisposed).toBe(result.resources.meshesCreated);
	expect(result.resources.materialsDisposed).toBe(result.resources.materialsCreated);
	expect(result.hostClean).toBe(true);
});

test("Spatial Motion coreografía la iluminación aislada dentro de Three.js", async ({ page }) => {
	await page.route("**/spatial-lighting-animation", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><div id='host' style='width:900px;height:560px;background:#050a10'></div></body></html>" }));
	await page.goto("/spatial-lighting-animation");
	const result = await page.evaluate(async () => {
		const { createSpatialCompositionScene } = await import("/src/client/ui/studio/SpatialCompositionScene.ts");
		const { createTimeline } = await import("/node_modules/animejs/dist/modules/timeline/index.js");
		const spatial = { primitive: "torus", dimensions: [1.3, 0.35, 1.3], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 3 }, material: "cyan", lighting: "studio" };
		const composition: any = { schemaVersion: 2, name: "Luz", compatibleTypes: ["death"], durationMs: 900, spatialScene: { camera: { position: [0, 2.5, 8], target: [0, 0, 0], fov: 42 }, lighting: "studio", lightingRig: { keyIntensity: 2.8, keyPosition: [4, 5, 4] } }, layers: [{ id: "core", type: "spatial", spatial }], timeline: [{ target: "scene_lighting", phase: "enter", at: 0, duration: 900, ease: "linear", properties: { sceneKeyIntensity: [2.8, 7], sceneKeyPositionX: [4, -5], sceneKeyColor: ["#e0efff", "#ff7040"], sceneFillIntensity: [14, 2] } }] };
		const host = document.querySelector("#host") as HTMLElement, scene = createSpatialCompositionScene(host, composition);
		const timeline = createTimeline({ autoplay: false, onUpdate: () => scene.onUpdate() });
		scene.installTimeline(timeline, { enter: { start: 0, end: 900 }, ambient: { start: 900, end: 900 }, exit: { start: 900, end: 900 } });
		timeline.seek(0); const start = scene.captureFrame(); timeline.seek(450); const middle = scene.captureFrame(); timeline.seek(900); const end = scene.captureFrame();
		scene.dispose(); return { startMiddleChanged: start !== middle, middleEndChanged: middle !== end, resources: scene.resourceStats(), hostClean: host.childElementCount === 0 };
	});
	expect(result.startMiddleChanged).toBe(true);
	expect(result.middleEndChanged).toBe(true);
	expect(result.resources.renderersDisposed).toBe(result.resources.renderersCreated);
	expect(result.hostClean).toBe(true);
});

test("MotionTimeline escalona un grupo espacial en orden determinista", async ({ page }) => {
	await page.route("**/spatial-group-choreography", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body><div id='host' style='width:900px;height:560px'></div></body></html>" }));
	await page.goto("/spatial-group-choreography");
	const result = await page.evaluate(async () => {
		const { createSpatialCompositionScene } = await import("/src/client/ui/studio/SpatialCompositionScene.ts");
		const { createTimeline } = await import("/node_modules/animejs/dist/modules/timeline/index.js");
		const spatial = { primitive: "box", dimensions: [0.8, 0.8, 0.8], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 8 }, material: "cyan", lighting: "cool" };
		const composition: any = { schemaVersion: 2, name: "Secuencia grupal", compatibleTypes: ["death"], durationMs: 1000, layers: ["one", "two", "three"].map(id => ({ id, type: "spatial", group: "formation", spatial })), timeline: [{ group: "formation", phase: "enter", at: 0, duration: 600, ease: "linear", stagger: { each: 200, from: "first", seed: 2 }, properties: { spatialX: [0, 3] } }] };
		const host = document.querySelector("#host") as HTMLElement, scene = createSpatialCompositionScene(host, composition);
		const timeline = createTimeline({ autoplay: false, onUpdate: () => scene.onUpdate() });
		scene.installTimeline(timeline, { enter: { start: 0, end: 1000 }, ambient: { start: 1000, end: 1000 }, exit: { start: 1000, end: 1000 } });
		const centers = (time: number) => { timeline.seek(time); return ["one", "two", "three"].map(id => scene.projectLayerCenter(id)!.x); };
		const start = centers(0), at250 = centers(250), at500 = centers(500);
		scene.dispose(); return { start, at250, at500, resources: scene.resourceStats() };
	});
	expect(result.at250[0]).toBeGreaterThan(result.at250[1]);
	expect(result.at250[1]).toBeGreaterThan(result.at250[2]);
	expect(result.at500[0]).toBeGreaterThan(result.at500[1]);
	expect(result.at500[1]).toBeGreaterThan(result.at500[2]);
	expect(result.start[0]).toBeCloseTo(result.start[2], 1);
	expect(result.resources.renderersDisposed).toBe(result.resources.renderersCreated);
});

test("Studio permite ajustar el escalonado de una composición espacial colectiva", async ({ page }) => {
	await page.route("**/spatial-group-studio", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0], spatial = { primitive: "box", dimensions: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "cyan", lighting: "cool" };
		mode.deathScreen.motion = { schemaVersion: 2, name: "Grupo", compatibleTypes: ["death"], durationMs: 1200, layers: ["one", "two", "three"].map(id => ({ id, type: "spatial", group: "formation", spatial })), timeline: [{ group: "formation", at: 0, duration: 600, stagger: { each: 150, from: "first" }, properties: { spatialX: [0, 3] } }] };
		mode.deathScreen.elements = ["one", "two", "three"].map(id => ({ id, type: "spatial", name: id, x: 50, y: 50, width: 20, height: 20, style: {} }));
		const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/spatial-group-studio");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	await page.evaluate(() => { const editor = (window as any).editor; editor.selectMotionTrack(0); editor.updatePropertiesPanel(); });
	const stagger = page.getByRole("spinbutton", { name: "Escalonado cada (ms)" });
	await expect(stagger).toHaveValue("150");
	await stagger.fill("240"); await stagger.press("Tab");
	await page.getByRole("combobox", { name: "Escalonado desde" }).selectOption("center");
	const authored = await page.evaluate(() => (window as any).editor.getV2Motion().timeline[0]);
	expect(authored.group).toBe("formation");
	expect(authored.stagger.each).toBe(240);
	expect(authored.stagger.from).toBe("center");
	expect(authored.properties.spatialX).toEqual([0, 3]);
	await page.evaluate(() => (window as any).editor.dispose());
});
