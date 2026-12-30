import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("Studio importa, edita, exporta y recarga Bauhaus conservando formas y coreografía", async ({ page }) => {
	const source = await readFile("src/client/ui/studio/presets/bauhaus.json", "utf8");
	await page.route("**/bauhaus-studio-roundtrip", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><div id="studio" style="height:100vh"></div><section id="code-panel"></section><script type="module">
		import "/packages/ui-theme-vanilla/src/install.ts";
		import { DeathScreenEditor } from "/src/client/ui/DeathScreenEditor.ts";
		import { renderMotionCodePanel } from "/src/client/ui/studio/MotionCodePanel.ts";
		import { createDefaultExperienceModes } from "/src/client/types/experienceMode.types.ts";
		import preset from "/src/client/ui/studio/presets/bauhaus.json";
		const mode = createDefaultExperienceModes().modes[0];
		mode.deathScreen.motion = JSON.parse(localStorage.getItem("bauhaus-roundtrip") || JSON.stringify(preset));
		mode.deathScreen.elements = mode.deathScreen.motion.layers.map(layer => ({ id: layer.id, type: layer.type, name: layer.id, x: layer.x ?? 50, y: layer.y ?? 50, width: layer.width ?? 20, height: layer.height ?? 8, visible: true, content: layer.content || "", action: layer.action, style: layer.style || {} }));
		const editor = new DeathScreenEditor({ mode, onSync: () => {}, onPersist: async () => { localStorage.setItem("bauhaus-roundtrip", JSON.stringify(mode.deathScreen.motion)); return { version: 2 }; } });
		editor.render(document.querySelector("#studio")); window.editor = editor;
		const codePanel = renderMotionCodePanel({ context: "death", title: "Código de composición", open: true, read: () => ({ css: mode.deathScreen.motion.css || "", composition: editor.getV2Motion() }), exportPayload: () => editor.getV2Motion(), exportFileName: "bauhaus.json", apply: composition => {
			if (!composition) return ["Falta la composición JSON"];
			if (!editor.applyMotionEdit(candidate => Object.assign(candidate, structuredClone(composition)))) return ["El contrato de Viper Motion rechazó la composición"];
			const previous = new Map(mode.deathScreen.elements.map(element => [element.id, element]));
			mode.deathScreen.elements = composition.layers.map(layer => ({ ...previous.get(layer.id), id: layer.id, type: layer.type, name: layer.id, x: layer.x ?? 50, y: layer.y ?? 50, width: layer.width ?? 20, height: layer.height ?? 8, visible: true, content: layer.content ?? previous.get(layer.id)?.content ?? "", action: layer.action, style: { ...(previous.get(layer.id)?.style || {}), ...(layer.style || {}) } }));
		} });
		document.querySelector("#code-panel").append(codePanel);
	</script></body></html>` }));
	await page.goto("/bauhaus-studio-roundtrip");
	await expect.poll(() => page.evaluate(() => Boolean((window as any).editor?.getV2Motion()))).toBe(true);
	await page.getByRole("button", { name: "Avanzado — Editor completo" }).click();
	const jsonField = page.getByRole("textbox", { name: "Motion JSON" });
	await expect(jsonField).toBeVisible();
	const importedComposition = JSON.parse(source);
	importedComposition.params.accent.value = "#d90429";
	const chooserPromise = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "Importar", exact: true }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name: "bauhaus.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(importedComposition)) });
	await expect(jsonField).toHaveValue(/d90429/);
	expect(JSON.parse(await jsonField.inputValue()).layers.find((layer: any) => layer.id === "titulo-bauhaus").content).toBe("FUERA DE JUEGO");
	await page.getByRole("button", { name: "Aplicar", exact: true }).click();
	const applied = await page.evaluate(() => {
		const motion = (window as any).editor.getV2Motion();
		const vector = motion.layers.find((layer: any) => layer.id === "composicion-bauhaus");
		return { accent: motion.params.accent.value, title: motion.layers.find((layer: any) => layer.id === "titulo-bauhaus").content, shapes: vector.shapes.map((shape: any) => ({ id: shape.id, kind: shape.kind, points: shape.points, d: shape.d })), tracks: motion.timeline.length, morph: motion.timeline.find((track: any) => track.properties?.morph), orbit: motion.timeline.find((track: any) => track.properties?.motionPath) };
	});
	expect(applied.accent).toBe("#d90429");
	expect(applied.title).toBe("FUERA DE JUEGO");
	expect(applied.shapes).toHaveLength(10);
	expect(applied.shapes.find((shape: any) => shape.id === "triangulo-amarillo").points).toEqual([[58, 52], [86, 52], [72, 27]]);
	expect(applied.tracks).toBe(16);
	expect(applied.morph.properties.morph.to).toBe("rombo-destino");
	expect(applied.orbit.properties.motionPath.shape).toBe("orbita");

	const downloadPromise = page.waitForEvent("download");
	await page.getByRole("button", { name: "Exportar", exact: true }).click();
	const download = await downloadPromise;
	const stream = await download.createReadStream();
	const chunks: Buffer[] = [];
	for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
	const exported = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	expect(download.suggestedFilename()).toBe("bauhaus.json");
	expect(exported.params.accent.value).toBe("#d90429");
	expect(exported.timeline.find((track: any) => track.properties?.motionPath).properties.motionPath.shape).toBe("orbita");
	expect(exported.layers.find((layer: any) => layer.id === "composicion-bauhaus").shapes).toHaveLength(10);

	await page.evaluate(() => (window as any).editor.saveToMap());
	await page.reload();
	await expect.poll(() => page.evaluate(() => (window as any).editor?.getV2Motion()?.params?.accent?.value)).toBe("#d90429");
	const persisted = await page.evaluate(() => {
		const motion = (window as any).editor.getV2Motion();
		return { title: motion.layers.find((layer: any) => layer.id === "titulo-bauhaus").content, shapes: motion.layers.find((layer: any) => layer.id === "composicion-bauhaus").shapes, timeline: motion.timeline };
	});
	expect(persisted.title).toBe("FUERA DE JUEGO");
	expect(persisted.shapes).toHaveLength(10);
	expect(persisted.timeline).toHaveLength(16);
	expect(persisted.timeline.find((track: any) => track.properties?.morph).properties.morph.to).toBe("rombo-destino");
	await page.evaluate(() => (window as any).editor.dispose());
});
