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
			spatialScene: { camera: { position: [0, 2.5, 8], target: [0, 0, 0], fov: 42 }, lighting: "cool" },
			layers: [{ id: "core", type: "spatial", x: 50, y: 50, width: 30, height: 30, spatial }],
			timeline: [{ target: "core", phase: "enter", at: 0, duration: 900, ease: "linear", properties: {
				spatialMaterialColor: ["#00d2ff", "#ff8b4a"], spatialMetalness: [0.1, 0.95], spatialRoughness: [0.9, 0.12],
				spatialEmissiveIntensity: [0.1, 2.4], spatialMaterialOpacity: [1, 0.45],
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
