import { expect, test } from "@playwright/test";

test("volver de Studio sin editar no marca la composición como modificada", async ({ page }) => {
	await page.route("**/studio-clean-return-check", (route) => route.fulfill({
		contentType: "text/html",
		body: `<!doctype html><html><body style="margin:0"><script type="module">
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
