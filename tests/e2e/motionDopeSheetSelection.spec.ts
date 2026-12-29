import { test, expect } from "@playwright/test";

test("Dope Sheet selecciona por área entre pistas y desplaza en grupo con snap y colisión atómica", async ({ page }) => {
	await page.route("**/motion-dope-area", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = { schemaVersion: 2, name: "Area QA", compatibleTypes: ["death"], durationMs: 1200,
			layers: [{ id: "a", type: "title", content: "A", x: 30, y: 40, width: 20, height: 10 }, { id: "b", type: "title", content: "B", x: 70, y: 40, width: 20, height: 10 }],
			timeline: [
				{ target: "a", phase: "enter", at: 0, duration: 1000, properties: { opacity: [0, .5, 1] }, keyframeTimes: { opacity: [0, 400, 1000] } },
				{ target: "b", phase: "enter", at: 0, duration: 1000, properties: { scale: [1, 1.5, 2] }, keyframeTimes: { scale: [0, 600, 1000] } }
			] };
		mode.deathScreen.elements = mode.deathScreen.motion.layers.map((layer, index) => ({ id: layer.id, type: "title", name: layer.id, content: layer.content, x: layer.x, y: layer.y, width: layer.width, height: layer.height, style: {} }));
		const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/motion-dope-area");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const first = page.getByRole("button", { name: "Fotograma opacity 400 ms de pista" });
	const second = page.getByRole("button", { name: "Fotograma scale 600 ms de pista" });
	const firstBox = await first.boundingBox(), secondBox = await second.boundingBox();
	expect(firstBox).not.toBeNull(); expect(secondBox).not.toBeNull();
	const trackLane = await first.evaluate(element => element.parentElement!.getBoundingClientRect().toJSON());
	const start = { x: trackLane.x + trackLane.width * .9, y: firstBox!.y + firstBox!.height / 2 - 10 };
	const end = { x: firstBox!.x + firstBox!.width / 2 - 8, y: secondBox!.y + secondBox!.height / 2 };
	await page.keyboard.down("Shift"); await page.mouse.move(start.x, start.y); await page.mouse.down();
	await page.mouse.move(end.x, end.y, { steps: 6 }); await page.mouse.up(); await page.keyboard.up("Shift");
	await expect.poll(() => page.evaluate(() => [...(window as any).editor.selectedV2Keyframes.values()].some((frame: any) => frame.trackIndex === 0 && frame.property === "opacity" && frame.index === 1))).toBe(true);
	await expect.poll(() => page.evaluate(() => [...(window as any).editor.selectedV2Keyframes.values()].some((frame: any) => frame.trackIndex === 1 && frame.property === "scale" && frame.index === 1))).toBe(true);
	await page.getByRole("button", { name: "Snap 10 ms OFF" }).click();
	const currentFirst = page.getByRole("button", { name: "Fotograma opacity 400 ms de pista" });
	const currentBox = await currentFirst.boundingBox();
	const width = await currentFirst.evaluate(element => element.parentElement!.getBoundingClientRect().width);
	await page.mouse.move(currentBox!.x + currentBox!.width / 2, currentBox!.y + currentBox!.height / 2);
	await page.mouse.down(); await page.mouse.move(currentBox!.x + currentBox!.width / 2 + width * (80 / 1200), currentBox!.y + currentBox!.height / 2, { steps: 4 }); await page.mouse.up();
	const shifted = await page.evaluate(() => {
		const timeline = (window as any).editor.getV2Motion().timeline;
		return { opacity: timeline[0].keyframeTimes.opacity, scale: timeline[1].keyframeTimes.scale };
	});
	expect(shifted.opacity[1]).toBeGreaterThan(400);
	expect(shifted.scale[1] - shifted.opacity[1]).toBe(200);
	expect(shifted.opacity[1] % 10).toBe(0);
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline.map((track: any) => Object.values(track.keyframeTimes)[0]))).toEqual([[0, 400, 1000], [0, 600, 1000]]);
	const rejected = await page.evaluate(async () => {
		const { shiftMotionKeyframesAcrossTracks } = await import("/src/client/ui/studio/MotionKeyframeOps.ts");
		const composition = structuredClone((window as any).editor.getV2Motion());
		const result = shiftMotionKeyframesAcrossTracks(composition, [{ trackIndex: 0, property: "opacity", indices: [1] }, { trackIndex: 1, property: "scale", indices: [1] }], 400);
		return { error: result.error, opacity: composition.timeline[0].keyframeTimes.opacity, scale: composition.timeline[1].keyframeTimes.scale };
	});
	expect(rejected.error).toContain("colisiona");
	expect(rejected.opacity).toEqual([0, 400, 1000]);
	expect(rejected.scale).toEqual([0, 600, 1000]);
	const timesBeforeZoom = await page.evaluate(() => (window as any).editor.getV2Motion().timeline.map((track: any) => Object.values(track.keyframeTimes)[0]));
	await page.getByRole("button", { name: "Acercar timeline" }).click();
	await expect(page.getByLabel("Zoom temporal")).toHaveText("150%");
	await page.getByRole("button", { name: "Encuadrar selección temporal" }).click();
	await expect(page.getByLabel("Zoom temporal")).toHaveText("800%");
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline.map((track: any) => Object.values(track.keyframeTimes)[0]))).toEqual(timesBeforeZoom);
	await page.evaluate(() => { const editor = (window as any).editor; editor.selectMotionTrack(1); editor.updateTimelineDock(); });
	await page.getByRole("button", { name: "Graph Editor", exact: true }).click();
	const valueGraph = page.locator('section[aria-label^="Value Graph"] svg');
	await expect(valueGraph).toBeVisible();
	const graphTimes = await valueGraph.locator("text").allTextContents();
	const graphRange = graphTimes.filter(text => /^\d+ ms$/.test(text));
	expect(graphRange).toHaveLength(2);
	expect(graphRange).not.toEqual(["0 ms", "1000 ms"]);
	await page.getByRole("button", { name: "Dope Sheet" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline.map((track: any) => Object.values(track.keyframeTimes)[0]))).toEqual(timesBeforeZoom);
	await page.getByRole("button", { name: "Ajustar timeline completo" }).click();
	await expect(page.getByLabel("Zoom temporal")).toHaveText("100%");
});
