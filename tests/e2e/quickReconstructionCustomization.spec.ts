import { expect, test } from "@playwright/test";

test("la galería aplica Reconstrucción y la edición rápida guarda el título sin perder 3D ni timeline", async ({ page }) => {
	const writes: Array<{ name?: string; data?: any }> = [];
	await page.route("**/api/maps/qa-reconstruction-editor", async route => {
		writes.push(route.request().postDataJSON());
		await route.fulfill({ json: {
			id: "qa-reconstruction-editor", slug: "qa-reconstruction-editor", name: "QA Reconstrucción", isPublished: false,
			createdAt: "2026-12-14T00:00:00.000Z", updatedAt: "2026-12-14T00:00:00.000Z",
			currentVersionId: "qa-version-2", version: 2, objectCount: 0, matchCount: 0, versionCount: 2,
			currentVersion: { id: "qa-version-2", version: 2, createdAt: "2026-12-14T00:00:00.000Z" },
		} });
	});
	await page.route("**/quick-reconstruction-customization", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><main id='experience' style='height:100vh'></main><script type='module'>
		import { ExperienceModeEditor } from '/src/client/ui/ExperienceModeEditor.ts';
		import { createDefaultExperienceModes } from '/src/client/types/experienceMode.types.ts';
		const defaults=createDefaultExperienceModes();
		const config={ experienceModes:defaults.modes, activeExperienceModeId:defaults.activeModeId };
		const panel={ logicSystem:{gameConfig:config}, syncConfig(){} };
		const game={ activePlatformMap:{id:'qa-reconstruction-editor',slug:'qa-reconstruction-editor',version:1}, saveMap(){return {gameConfig:config,objects:[]}} };
		const editor=new ExperienceModeEditor(game,panel); editor.render(document.querySelector('#experience')); window.experienceEditor=editor; window.gameConfig=config;
	</script></body></html>` }));
	await page.goto("/quick-reconstruction-customization");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).experienceEditor))).toBe(true);
	await page.locator('.map-screen-slot-death button[data-action="change"]').click();
	await page.getByRole("dialog", { name: "Galería de plantillas de pantalla de muerte" }).getByRole("button", { name: /Eclipse · Reconstrucción/ }).click();
	await expect.poll(() => page.evaluate(() => {
		const screen=(window as any).gameConfig.experienceModes[0].deathScreen;
		return {name:screen.motion?.name, schemaVersion:screen.motion?.schemaVersion, fragments:screen.motion?.layers.find((layer:any)=>layer.id==='eclipse-fragments')?.spatial?.instances?.count};
	})).toEqual({name:"Eclipse · Reconstrucción",schemaVersion:2,fragments:36});
	await page.locator('.map-screen-slot-death button[data-action="customize"]').click();
	const quick = page.getByRole("dialog", { name: "Personalizar pantalla de muerte" });
	await expect(quick).toBeVisible();
	await quick.getByRole("textbox", { name: "Título" }).fill("RECOMPONER · QA");
	await quick.getByRole("button", { name: "Guardar y aplicar" }).click();
	await expect.poll(() => page.evaluate(() => {
		const screen=(window as any).gameConfig.experienceModes[0].deathScreen;
		const data=(window as any).experienceEditor.game?.saveMap?.();
		return {title:screen.motion?.layers.find((layer:any)=>layer.id==='eclipse-title')?.content, fragments:screen.motion?.layers.find((layer:any)=>layer.id==='eclipse-fragments')?.spatial?.instances?.count, tracks:screen.motion?.timeline?.length, saved: Boolean(data)};
	})).toEqual({title:"RECOMPONER · QA",fragments:36,tracks:16,saved:true});
	await expect.poll(() => writes.length).toBe(1);
	expect(writes[0]!.data.gameConfig.experienceModes[0].deathScreen.motion.layers.find((layer:any)=>layer.id==="eclipse-fragments").spatial.instances.count).toBe(36);
	expect(writes[0]!.data.gameConfig.experienceModes[0].deathScreen.motion.timeline).toHaveLength(16);
	await page.screenshot({ path: "work/viper-motion-1.2/qa-reconstruction-quick-customize.png" });
});
