import { test, expect } from "@playwright/test";

test("Motion v2 respeta tiempos exactos por propiedad al avanzar y retroceder", async ({ page }) => {
	await page.route("**/timed-motion-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="stage" style="position:relative;width:1280px;height:800px"></div><script type="module">import { createMotionRenderer } from "/src/client/ui/studio/MotionCompositionRenderer.ts"; window.mount = (data) => { const renderer = createMotionRenderer(data, {context:"death",mode:"preview"}); document.querySelector("#stage").append(renderer.element); renderer.start(); window.renderer = renderer; };</script></body></html>` }));
	await page.goto("/timed-motion-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).mount)).toBe("function");
	const composition = {
		schemaVersion: 2, name: "Timed QA", compatibleTypes: ["death"], durationMs: 2000,
		layers: [{ id: "title", type: "title", content: "TEMPORAL", x: 50, y: 50, width: 40, height: 10 }, { id: "respawn", type: "action_button", action: "respawn", content: "Reaparecer" }],
		timeline: [{ target: "title", phase: "enter", at: 0, duration: 1600, properties: { opacity: [0, 1, 0.5] }, keyframeTimes: { opacity: [0, 350, 1600] }, ease: "linear" }],
	};
	await page.evaluate((data) => (window as any).mount(data), composition);
	const opacityAt = (time: number) => page.evaluate((ms) => { (window as any).renderer.preview.seek(ms); return Number(getComputedStyle(document.querySelector('[data-element-id="title"]')!).opacity); }, time);
	expect(await opacityAt(0)).toBeCloseTo(0, 2);
	expect(await opacityAt(175)).toBeCloseTo(0.5, 1);
	expect(await opacityAt(350)).toBeCloseTo(1, 1);
	expect(await opacityAt(975)).toBeCloseTo(0.75, 1);
	expect(await opacityAt(175)).toBeCloseTo(0.5, 1);
	await page.evaluate(() => (window as any).renderer.dispose());
});

test("Anime.js aplica curvas distintas a intervalos de una misma propiedad", async ({ page }) => {
	await page.route("**/segment-ease-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="stage" style="position:relative;width:1280px;height:800px"></div><script type="module">import { createMotionRenderer } from "/src/client/ui/studio/MotionCompositionRenderer.ts"; window.mount = (data) => { const renderer = createMotionRenderer(data, {context:"death",mode:"preview"}); document.querySelector("#stage").append(renderer.element); renderer.start(); window.renderer = renderer; };</script></body></html>` }));
	await page.goto("/segment-ease-check");
	await expect.poll(() => page.evaluate(() => typeof (window as any).mount)).toBe("function");
	await page.evaluate(() => (window as any).mount({
		schemaVersion: 2, name: "Curvas por segmento", compatibleTypes: ["death"], durationMs: 1200,
		layers: [{ id: "title", type: "title", content: "CURVAS", x: 50, y: 50, width: 40, height: 10 }, { id: "respawn", type: "action_button", action: "respawn", content: "Reaparecer" }],
		timeline: [{ target: "title", at: 0, duration: 1000, properties: { opacity: [0, 1, 0] }, keyframeTimes: { opacity: [0, 500, 1000] }, segmentEases: { opacity: ["inQuad", null] }, ease: "linear" }],
	}));
	const opacity = (time: number) => page.evaluate((ms) => { (window as any).renderer.preview.seek(ms); return Number(getComputedStyle(document.querySelector('[data-element-id="title"]')!).opacity); }, time);
	expect(await opacity(250)).toBeCloseTo(0.25, 1);
	expect(await opacity(500)).toBeCloseTo(1, 1);
	expect(await opacity(750)).toBeCloseTo(0.5, 1);
	await page.evaluate(() => (window as any).renderer.dispose());
});

test("Studio Auto-Key v2 crea tiempos exactos y los conserva al guardar", async ({ page }) => {
	await page.route("**/timed-studio-check", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts"; import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts"; const mode=createDefaultExperienceModes().modes[0]; const saved=localStorage.getItem("timed-studio-check"); mode.deathScreen.motion=saved?JSON.parse(saved):{schemaVersion:2,name:"Auto-Key QA",compatibleTypes:["death"],durationMs:2000,layers:[{id:"title",type:"title",content:"TEMPORAL",x:50,y:50,width:40,height:10}],timeline:[]}; mode.deathScreen.elements=[{id:"title",type:"title",name:"Temporal",content:"TEMPORAL",x:50,y:50,width:40,height:10,style:{}}]; const editor=new DeathScreenEditor({mode,onSync:()=>{},onPersist:async()=>{localStorage.setItem("timed-studio-check",JSON.stringify(mode.deathScreen.motion));return{version:2}}}); editor.render(document.querySelector("#studio"));window.editor=editor;</script></body></html>` }));
	await page.goto("/timed-studio-check");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const autoKey = page.getByRole("button", { name: /Auto-Key OFF/ }).first();
	await expect(autoKey).toBeEnabled();
	await autoKey.click();
	const first = await page.evaluate(() => (window as any).editor.applyV2AutoKeyTranslation(["title"], 350, 100, 0, 10, 0));
	const second = await page.evaluate(() => (window as any).editor.applyV2AutoKeyTranslation(["title"], 1600, 300, 0, 30, 0));
	expect([first, second]).toEqual([true, true]);
	const read = () => page.evaluate(() => { const track = (window as any).editor.getV2Motion().timeline[0]; return { times: track.keyframeTimes?.translateX, values: track.properties.translateX }; });
	expect(await read()).toEqual({ times: [0, 350, 1600], values: ["0%", "10%", "40%"] });
	await expect(page.getByRole("button", { name: "Fotograma translateX 350 ms de pista" })).toBeVisible();
	await page.getByRole("button", { name: "Fotograma translateX 350 ms de pista" }).click();
	await page.getByRole("spinbutton", { name: "translateX fotograma 2 tiempo en ms" }).fill("475");
	await page.getByRole("spinbutton", { name: "translateX fotograma 2 tiempo en ms" }).press("Tab");
	expect(await read()).toEqual({ times: [0, 475, 1600], values: ["0%", "10%", "40%"] });
	await page.getByRole("button", { name: "Fotograma translateX 475 ms de pista" }).click();
	await page.screenshot({ path: "work/viper-motion-1.2/timed-authoring-studio.png", fullPage: true });
	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(read).toEqual({ times: [0, 475, 1600], values: ["0%", "10%", "40%"] });
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const marker = page.getByRole("button", { name: "Fotograma translateX 475 ms de pista" });
	const box = await marker.boundingBox();
	expect(box).not.toBeNull();
	await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
	await page.mouse.down();
	await page.mouse.move(box!.x + box!.width / 2 + 24, box!.y + box!.height / 2, { steps: 4 });
	await page.mouse.up();
	const dragged = await read();
	expect(dragged.times[1]).toBeGreaterThan(475);
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(read).toEqual({ times: [0, 475, 1600], values: ["0%", "10%", "40%"] });
	await page.getByRole("button", { name: "Fotograma translateX 475 ms de pista" }).click();
	await page.getByRole("button", { name: "translateX duplicar fotograma" }).click();
	await expect.poll(read).toEqual({ times: [0, 475, 1037, 1600], values: ["0%", "10%", "10%", "40%"] });
	await page.getByRole("button", { name: "Fotograma translateX 475 ms de pista" }).click({ modifiers: ["Shift"] });
	await expect(page.getByRole("button", { name: "Fotograma translateX 475 ms de pista" })).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("button", { name: "Fotograma translateX 1037 ms de pista" })).toHaveAttribute("aria-pressed", "true");
	const multiMarker = page.getByRole("button", { name: "Fotograma translateX 1037 ms de pista" });
	await expect(multiMarker).toBeVisible();
	const multiBox = await multiMarker.boundingBox();
	await page.mouse.move(multiBox!.x + multiBox!.width / 2, multiBox!.y + multiBox!.height / 2);
	await page.mouse.down();
	await page.mouse.move(multiBox!.x + multiBox!.width / 2 + 20, multiBox!.y + multiBox!.height / 2, { steps: 4 });
	await page.mouse.up();
	const shifted = await read();
	expect(shifted.times[1]).toBeGreaterThan(475);
	expect(shifted.times[2] - shifted.times[1]).toBe(562);
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(read).toEqual({ times: [0, 475, 1037, 1600], values: ["0%", "10%", "10%", "40%"] });
	await page.getByRole("button", { name: "Fotograma translateX 1037 ms de pista" }).click();
	await page.getByRole("button", { name: "Graph Editor", exact: true }).click();
	await page.getByRole("button", { name: "Ease Out" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].segmentEases?.translateX?.[1]?.name)).toBe("cubicBezier");
	const outCurve = await page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].segmentEases.translateX[1].points);
	await page.getByRole("button", { name: "Ease In", exact: true }).click();
	expect(await page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].segmentEases.translateX[1].points)).not.toEqual(outCurve);
	await page.getByRole("button", { name: "Deshacer" }).click();
	await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().timeline[0].segmentEases.translateX[1].points)).toEqual(outCurve);
	await page.screenshot({ path: "work/viper-motion-1.2/segment-graph-editor.png", fullPage: true });
	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(() => page.evaluate(() => (window as any).editor?.getV2Motion().timeline[0].segmentEases?.translateX?.[1]?.name)).toBe("cubicBezier");
	await page.evaluate(() => (window as any).editor.dispose());
});
