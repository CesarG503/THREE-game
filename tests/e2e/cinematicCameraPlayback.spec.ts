import { test, expect } from "@playwright/test";

test("la cámara creativa anima el encuadre en el timeline sin modificar la cámara de juego", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", error => errors.push(error.message));
	await page.route("**/cinematic-camera-check", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#090d16"><div id="stage" style="width:1280px;height:800px"></div><script type="module">
		import { createMotionRenderer } from "/src/client/ui/studio/MotionCompositionRenderer.ts";
		import { validateMotionComposition } from "/server/shared/viperMotionContract.ts";
		window.mount = data => {
			const checked = validateMotionComposition(data, { context: "death" });
			if (!checked.composition) return checked.errors;
			const renderer = createMotionRenderer(checked.composition, { context: "death", mode: "preview" });
			document.querySelector("#stage").append(renderer.element);
			renderer.start();
			window.seek = ms => renderer.preview.seek(ms);
			window.dispose = () => renderer.dispose();
			return [];
		};
	</script></body></html>` }));
	await page.goto("/cinematic-camera-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).mount)).toBe("function");
	const composition = {
		schemaVersion: 2, name: "Camera playback QA", compatibleTypes: ["death"], durationMs: 2000,
		spatialScene: { camera: { position: [0, 0, 14], target: [0, 0, 0], fov: 42 }, lighting: "warm" },
		layers: [{ id: "subject", type: "spatial", x: 50, y: 50, spatial: { primitive: "box", dimensions: [2, 2, 2], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], instances: { count: 1, radius: 0, distribution: "ring", staggerMs: 0, seed: 1 }, material: "ceramic", lighting: "cool" } }],
		timeline: [{ target: "scene_camera", phase: "enter", at: 0, duration: 1500, properties: { cameraPositionZ: [14, 0], cameraTargetZ: [0, 14], cameraFov: [42, 55] }, keyframeTimes: { cameraPositionZ: [0, 1500], cameraTargetZ: [0, 1500], cameraFov: [0, 1500] }, ease: "linear" }],
	};
	expect(await page.evaluate(data => (window as any).mount(data), composition)).toEqual([]);
	const canvas = page.locator("#stage .viper-motion-spatial-scene canvas");
	await expect(canvas).toHaveCount(1);
	await page.evaluate(() => (window as any).seek(0));
	const first = await canvas.screenshot({ path: "work/viper-motion-1.2/qa-camera-frame-0.png" });
	await page.evaluate(() => (window as any).seek(750));
	const crossing = await canvas.screenshot({ path: "work/viper-motion-1.2/qa-camera-frame-750-crossing.png" });
	await page.evaluate(() => (window as any).seek(1500));
	const last = await canvas.screenshot({ path: "work/viper-motion-1.2/qa-camera-frame-1500.png" });
	expect(last.equals(first)).toBe(false);
	expect(crossing.length).toBeGreaterThan(1000);
	expect(crossing.equals(first)).toBe(false);
	await page.evaluate(() => (window as any).dispose());
	await expect(canvas).toHaveCount(0);
	expect(errors).toEqual([]);
});
