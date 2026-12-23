import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { screenBasicLayerLabel, screenBasicMotionColorLabel } = await server.ssrLoadModule("/src/client/ui/screens/ScreenBasicPanel.ts");

test("layer labels use human names or derive them from ids", () => {
	assert.equal(screenBasicLayerLabel({ id: "titulo-carga" }), "Titulo carga");
	assert.equal(screenBasicLayerLabel({ id: "nombre_mapa" }), "Nombre mapa");
	assert.equal(screenBasicLayerLabel({ id: "title", editable: { label: "Título principal" } }), "Título principal");
	assert.equal(screenBasicLayerLabel({ id: "title", name: "Nombre visible" }), "Nombre visible");
});

test("composition colors are labeled by their actual parameter or property use", () => {
	assert.equal(screenBasicMotionColorLabel({ params: { brand: { type: "color", label: "Color corporativo", value: "#00aaff" } }, layers: [], timeline: [] }, "#00aaff"), "Color corporativo");
	assert.equal(screenBasicMotionColorLabel({ layers: [{ id: "fondo", type: "shape", style: { backgroundColor: "#101010" } }], timeline: [] }, "#101010"), "Fondo");
	assert.equal(screenBasicMotionColorLabel({ layers: [{ id: "titulo-carga", type: "text", style: { color: "#ffffff" } }], timeline: [] }, "#ffffff"), "Texto");
	assert.equal(screenBasicMotionColorLabel({ layers: [{ id: "logo", type: "shape", style: { fill: "#ff00aa" } }], timeline: [] }, "#ff00aa"), "Acento");
	assert.equal(screenBasicMotionColorLabel({ layers: [{ id: "marco", type: "panel", style: { borderColor: "#123456" } }], timeline: [] }, "#123456"), "Borde");
});
