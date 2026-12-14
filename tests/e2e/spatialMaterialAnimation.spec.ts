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
