import { expect, test } from "@playwright/test";

test("volver de Studio sin editar no marca la composición como modificada", async ({ page }) => {
	await page.route("**/studio-clean-return-check", (route) => route.fulfill({
		contentType: "text/html",
		body: `<!doctype html><html><body style="margin:0"><script type="module">
			import "/packages/ui-theme-vanilla/src/install.ts";
			import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
			import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
			const mode = createDefaultExperienceModes().modes[0];
			window.syncCount = 0;
			window.returnCount = 0;
			window.editor = new DeathScreenEditor({ mode,
				onSync: () => { window.syncCount++; },
				onReturnToQuickEditor: () => { window.returnCount++; },
			});
			window.editor.expandStudio();
		</script></body></html>`,
	}));
	await page.goto("/studio-clean-return-check");
	const back = page.getByRole("button", { name: /Volver a Personalizar/ });
	await expect(back).toBeVisible();
	const before = await page.evaluate(() => (window as any).syncCount);
	await back.click();
	await expect.poll(() => page.evaluate(() => (window as any).returnCount)).toBe(1);
	expect(await page.evaluate(() => (window as any).syncCount)).toBe(before);
	await page.evaluate(() => (window as any).editor.dispose());
});

test("editar texto en Studio conserva las pistas de una composición Motion v1 importada", async ({ page }) => {
	await page.route("**/studio-v1-tracks-check", (route) => route.fulfill({
		contentType: "text/html",
		body: `<!doctype html><html><body style="margin:0"><script type="module">
			import "/packages/ui-theme-vanilla/src/install.ts";
			import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
			import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
			import motion from "/src/client/ui/studio/presets/punto-final.json";
			const mode = createDefaultExperienceModes().modes[0];
			mode.deathScreen.version = 2;
			mode.deathScreen.motion = structuredClone(motion);
			mode.deathScreen.elements = motion.layers.map(layer => ({...layer, name:layer.id, visible:true, style:{...layer.style}}));
			window.editor = new DeathScreenEditor({ mode, onSync: () => {}, onReturnToQuickEditor: () => {} });
			window.editor.expandStudio();
			window.editor.setAdvancedMode(true);
		</script></body></html>`,
	}));
	await page.goto("/studio-v1-tracks-check");
	await expect(page.getByRole("button", { name: /Volver a Personalizar/ })).toBeVisible();
	expect(await page.evaluate(() => (window as any).editor.mode.deathScreen.motion.timeline.length)).toBe(11);
	await page.locator('#viper-studio-fullscreen-overlay [data-element-id="editorial-title"]').click();
	await page.getByRole("textbox", { name: "Ajustes Esenciales" }).fill("PUNTO FINAL · QA");
	expect(await page.evaluate(() => (window as any).editor.mode.deathScreen.motion.timeline.length)).toBe(11);
	await page.evaluate(() => (window as any).editor.dispose());
});
