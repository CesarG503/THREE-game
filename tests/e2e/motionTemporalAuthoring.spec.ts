import { test, expect } from "@playwright/test";

test("el timeline desplaza una selección de keyframes de varias propiedades como una sola edición", async ({ page }) => {
	await page.route("**/motion-multi-property-selection", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = { schemaVersion: 2, name: "Multi QA", compatibleTypes: ["death"], durationMs: 1200,
			layers: [{ id: "title", type: "title", content: "MULTI", x: 50, y: 50, width: 40, height: 10 }],
			timeline: [{ target: "title", at: 0, duration: 1000, phase: "enter", properties: { opacity: [0, .5, 1], scale: [1, 1.5, 2] }, keyframeTimes: { opacity: [0, 400, 1000], scale: [0, 600, 1000] }, ease: "linear" }] };
		mode.deathScreen.elements = [{ id: "title", type: "title", name: "Multi", content: "MULTI", x: 50, y: 50, width: 40, height: 10, style: {} }];
		const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/motion-multi-property-selection");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const opacity = page.getByRole("button", { name: "Fotograma opacity 400 ms de pista" });
	const scale = page.getByRole("button", { name: "Fotograma scale 600 ms de pista" });
	await opacity.click();
	await scale.click({ modifiers: ["Shift"] });
	await expect(opacity).toHaveAttribute("aria-pressed", "true");
	await expect(scale).toHaveAttribute("aria-pressed", "true");
	const box = await opacity.boundingBox();
	expect(box).not.toBeNull();
	const trackWidth = await opacity.evaluate(element => element.parentElement!.getBoundingClientRect().width);
	const startX = box!.x + box!.width / 2;
	const y = box!.y + box!.height / 2;
	await page.mouse.move(startX, y);
	await page.mouse.down();
	await page.mouse.move(startX + trackWidth * (100 / 1200), y, { steps: 4 });
	await page.mouse.up();
	await expect.poll(() => page.evaluate(() => {
		const track = (window as any).editor.getV2Motion().timeline[0];
		return { opacity: track.keyframeTimes.opacity, scale: track.keyframeTimes.scale };
	})).toMatchObject({ opacity: [0, expect.any(Number), 1000], scale: [0, expect.any(Number), 1000] });
	const moved = await page.evaluate(() => {
		const track = (window as any).editor.getV2Motion().timeline[0];
		return { opacity: track.keyframeTimes.opacity[1], scale: track.keyframeTimes.scale[1] };
	});
	expect(moved.opacity).toBeGreaterThan(400);
	expect(moved.scale - moved.opacity).toBe(200);
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].keyframeTimes.scale)).toEqual([0, 600, 1000]);
	const rejected = await page.evaluate(async () => {
		const { shiftMotionKeyframeSelection } = await import("/src/client/ui/studio/MotionKeyframeOps.ts");
		const track = structuredClone((window as any).editor.getV2Motion().timeline[0]);
		const result = shiftMotionKeyframeSelection(track, [{ property: "opacity", indices: [1] }, { property: "scale", indices: [1] }], 500);
		return { error: result.error, opacity: track.keyframeTimes.opacity, scale: track.keyframeTimes.scale };
	});
	expect(rejected.error).toContain("colisiona");
	expect(rejected.opacity).toEqual([0, 400, 1000]);
	expect(rejected.scale).toEqual([0, 600, 1000]);
});

test("Studio copia un fotograma entre propiedades, muestra su valor y lo conserva al recargar", async ({ page }) => {
	await page.route("**/motion-temporal-authoring", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = JSON.parse(localStorage.getItem("motion-temporal-authoring") || JSON.stringify({
			schemaVersion: 2, name: "Temporal QA", compatibleTypes: ["death"], durationMs: 1200,
			layers: [{ id: "title", type: "title", content: "TEMPORAL", x: 50, y: 50, width: 40, height: 10 }],
			timeline: [{ target: "title", at: 0, duration: 1000, phase: "enter", properties: { opacity: [0, .5, 1], scale: [1, 2] }, keyframeTimes: { opacity: [0, 400, 1000], scale: [0, 1000] }, segmentEases: { opacity: ["inQuad", null] }, ease: "linear" }]
		}));
		mode.deathScreen.elements = [{ id: "title", type: "title", name: "Temporal", content: "TEMPORAL", x: 50, y: 50, width: 40, height: 10, style: {} }];
		const editor = new DeathScreenEditor({ mode, onSync: () => {}, onPersist: async () => { localStorage.setItem("motion-temporal-authoring", JSON.stringify(mode.deathScreen.motion)); return { version: 2 }; } });
		editor.render(document.querySelector("#studio")); window.editor = editor;
	</script></body></html>` }));
	await page.goto("/motion-temporal-authoring");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	await page.evaluate(() => (window as any).editor.selectV2Keyframe(0, "opacity", 1));
	await page.getByRole("button", { name: "opacity copiar fotograma" }).click();
	await page.evaluate(() => { (window as any).editor.timelineCurrentTime = 650; });
	await page.getByRole("button", { name: "scale pegar fotograma en cursor" }).click();
	const read = () => page.evaluate(() => {
		const track = (window as any).editor.getV2Motion().timeline[0];
		return { times: track.keyframeTimes.scale, values: track.properties.scale, eases: track.segmentEases.scale, opacity: track.properties.opacity };
	});
	await expect.poll(read).toEqual({ times: [0, 650, 1000], values: [1, .5, 2], eases: ["inQuad", null], opacity: [0, .5, 1] });
	await page.getByRole("button", { name: "scale pegar fotograma en cursor" }).click();
	await expect(page.getByText("Ya existe un fotograma a 650 ms en scale.")).toBeVisible();
	await expect.poll(read).toEqual({ times: [0, 650, 1000], values: [1, .5, 2], eases: ["inQuad", null], opacity: [0, .5, 1] });
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].properties.scale)).toEqual([1, 2]);
	await page.getByRole("button", { name: "Rehacer" }).click();
	await expect.poll(read).toEqual({ times: [0, 650, 1000], values: [1, .5, 2], eases: ["inQuad", null], opacity: [0, .5, 1] });
	await page.evaluate(() => (window as any).editor.selectV2Keyframe(0, "scale", 1));
	await page.getByRole("button", { name: "Graph Editor", exact: true }).click();
	await expect(page.getByRole("region", { name: "Value Graph scale" })).toBeVisible();
	await expect(page.locator('circle[aria-label="scale fotograma 2, 0.5, 650 ms"]')).toBeVisible();
	await page.locator('circle[aria-label="scale fotograma 1, 1, 0 ms"]').click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.selectedV2Keyframe?.index)).toBe(0);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-value-graph.png", fullPage: true });
	await page.getByRole("spinbutton", { name: "Duración (ms)" }).fill("1200");
	await page.getByRole("spinbutton", { name: "Duración (ms)" }).press("Tab");
	await expect.poll(() => page.evaluate(() => {
		const track = (window as any).editor.getV2Motion().timeline[0];
		return { duration: track.duration, opacityTimes: track.keyframeTimes.opacity, scaleTimes: track.keyframeTimes.scale, scaleValues: track.properties.scale, scaleEases: track.segmentEases.scale };
	})).toEqual({ duration: 1200, opacityTimes: [0, 480, 1200], scaleTimes: [0, 780, 1200], scaleValues: [1, .5, 2], scaleEases: ["inQuad", null] });
	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(() => page.evaluate(() => (window as any).editor?.getV2Motion()?.timeline[0]?.keyframeTimes?.scale)).toEqual([0, 780, 1200]);
});
