import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
after(() => server.close());
const { buildFrameSvg, motionExportFileName, pickWebmMimeType } = await server.ssrLoadModule("/src/client/ui/studio/MotionFrameExport.ts");

test("export file names are file-system safe", () => {
	assert.equal(motionExportFileName("THE WALL · Muerte Táctica", "png"), "the-wall-muerte-tactica.png");
	assert.equal(motionExportFileName("", "json"), "viper-motion.json");
	assert.equal(motionExportFileName("../../etc/passwd", "png"), "etc-passwd.png");
});

test("the frame SVG draws XHTML at the requested pixel size", () => {
	const svg = buildFrameSvg("<div>hola</div>", 1920, 1080);
	assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1920" height="1080"/);
	assert.match(svg, /<foreignObject x="0" y="0" width="1920" height="1080">/);
	assert.match(svg, /xmlns="http:\/\/www.w3.org\/1999\/xhtml"/);
	assert.ok(svg.includes("<div>hola</div>"));
});

test("video export picks the best WebM the browser can record, or reports none", () => {
	assert.equal(pickWebmMimeType(() => true), "video/webm;codecs=vp9");
	assert.equal(pickWebmMimeType((t) => t === "video/webm"), "video/webm");
	assert.equal(pickWebmMimeType(() => false), null);
});

test("the WebM writer produces a Matroska file with one video track and timed blocks", async () => {
	const { buildWebm } = await server.ssrLoadModule("/src/client/ui/studio/MotionWebm.ts");
	const chunks = [0, 41.7, 83.3].map((t, i) => ({ timestampMs: t, keyFrame: i === 0, data: Uint8Array.of(1, 2, 3, i) }));
	const file = buildWebm({ codec: "V_VP9", width: 1280, height: 720, durationMs: 125, chunks });
	assert.deepEqual([...file.slice(0, 4)], [0x1a, 0x45, 0xdf, 0xa3], "EBML magic");
	const text = Buffer.from(file).toString("latin1");
	assert.ok(text.includes("webm") && text.includes("V_VP9"));
	const blocks = [...text.matchAll(/\xa3\x01\x00\x00\x00\x00\x00\x00\x08\x81/g)];
	assert.equal(blocks.length, 3, "one SimpleBlock per chunk");
	const second = file.slice(blocks[1].index + 10, blocks[1].index + 14);
	assert.equal(new DataView(second.buffer, second.byteOffset).getInt16(0), 42, "relative timecode in ms");
	assert.equal(second[2], 0x00, "delta frame");
});
