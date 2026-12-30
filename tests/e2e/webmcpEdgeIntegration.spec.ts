import { chromium, expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

test("Edge WebMCP descubre, edita por revisión y revoca herramientas del Studio", async ({ baseURL }) => {
	let browser: Browser | undefined;
	let page: Page | undefined;
	try {
		browser = await chromium.launch({ executablePath: EDGE, args: ["--enable-features=WebMCP", "--enable-unsafe-swiftshader"] });
		page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
		await page.route("**/webmcp-edge-check", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><script type="module">
			import "/packages/ui-theme-vanilla/src/install.ts";
			import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
			import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
			import preset from "/src/client/ui/studio/presets/reconstruccion.json";
			const mode = createDefaultExperienceModes().modes[0]; mode.deathScreen.version = 2; mode.deathScreen.motion = preset;
			mode.deathScreen.elements = preset.layers.map(layer => ({ ...layer, name: layer.id, visible: true, style: layer.style || {} }));
			const editor = new DeathScreenEditor({ mode, onSync: () => {} }); editor.render(document.querySelector("#studio")); window.editor = editor;
		</script></body></html>` }));
		await page.goto(new URL("/webmcp-edge-check", baseURL).toString());
		await expect.poll(() => page!.evaluate(() => Boolean((window as any).editor))).toBe(true);
		await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
		await page.getByRole("button", { name: "Expandir Studio" }).click();
		await page.getByRole("button", { name: /Permisos de agentes \(WebMCP\)/ }).click();
		await expect.poll(() => page!.evaluate(() => typeof document.modelContext?.getTools === "function")).toBe(true);
		await page.locator('input[name="viper-agent-mode"][value="consulta"]').check();
		await expect.poll(() => page!.evaluate(async () => (await document.modelContext.getTools()).length)).toBeGreaterThan(0);
		const readOnly = await page.evaluate(async () => {
			const tools = await document.modelContext.getTools();
			const contextTool = tools.find(tool => tool.name === "viper_get_context");
			return { names: tools.map(tool => tool.name), context: contextTool ? JSON.parse(await document.modelContext.executeTool(contextTool, {})) : null };
		});
		expect(readOnly.names).toContain("viper_get_context");
		expect(readOnly.names).not.toContain("viper_add_text");
		expect(readOnly.context.viperMotion).toBe(true);
		await page.locator('input[name="viper-agent-mode"][value="edicion"]').check();
		const edit = await page.evaluate(async () => {
			const tools = await document.modelContext.getTools();
			const contextTool = tools.find(tool => tool.name === "viper_get_context")!;
			const addText = tools.find(tool => tool.name === "viper_add_text")!;
			const context = JSON.parse(await document.modelContext.executeTool(contextTool, {}));
			const result = JSON.parse(await document.modelContext.executeTool(addText, { text: "WebMCP QA", kind: "text", expectedRevision: context.revision }));
			const stale = JSON.parse(await document.modelContext.executeTool(addText, { text: "No aplicar", kind: "text", expectedRevision: context.revision }));
			return { result, stale, layer: (window as any).editor.getV2Motion().layers.find((entry: any) => entry.id === result.layerId)?.content };
		});
		expect(edit.result.ok).toBe(true);
		expect(edit.layer).toBe("WebMCP QA");
		expect(edit.stale.stale).toBe(true);
		expect(edit.stale.error).toContain("stale_revision");
		await page.locator('input[name="viper-agent-mode"][value="off"]').check();
		await expect.poll(() => page!.evaluate(async () => (await document.modelContext.getTools()).length)).toBe(0);
		await page.screenshot({ path: "work/viper-motion-1.2/qa-webmcp-edge.png" });
	} finally {
		await page?.evaluate(() => (window as any).editor?.dispose());
		await browser?.close();
	}
});
