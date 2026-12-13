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
	await expect(page.getByRole("button", { name: "Fotograma 350 ms: translateX" })).toBeVisible();
	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(read).toEqual({ times: [0, 350, 1600], values: ["0%", "10%", "40%"] });
	await page.evaluate(() => (window as any).editor.dispose());
});
