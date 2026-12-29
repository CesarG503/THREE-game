/**
 * Creative Export: a still frame of a Viper Motion composition as PNG (transparent background), or the whole
 * animation as WebM video, drawn by the same renderer the game uses. No new renderer and no dependency: the
 * rendered DOM is wrapped in an SVG foreignObject and rasterized by the browser; video uses MediaRecorder.
 *
 * Limits (documented, not hidden): fonts are embedded only from same-origin @font-face rules (the game's own
 * /fonts), and 3D/canvas layers are captured only when their canvas can be read.
 */
import type { MotionComposition, MotionRuntimeContext } from "../../../../server/shared/viperMotionContract.ts";
import { createMotionRenderer, type MotionRenderer } from "./MotionCompositionRenderer";
import { buildWebm, encodeOpusTrack, motionVideoBitrate, pickWebCodecsConfig, validateMotionExportFps, type MotionExportQuality, type WebmAudioTrack, type WebmChunk } from "./MotionWebm";
import { buildStoredZip } from "./MotionZip";
import { renderMotionAudioMix } from "./MotionAudioCues";

export interface MotionFrameExportOptions {
	context: MotionRuntimeContext;
	width?: number;
	height?: number;
	variables?: Record<string, string>;
}

export function motionFrameCount(durationMs: number, fps: number): number {
	const count = Math.max(1, Math.ceil(durationMs / 1000 * validateMotionExportFps(fps)));
	if (count > 600) throw new Error(`La secuencia supera el límite de 600 fotogramas (${count}).`);
	return count;
}
const MOTION_SEQUENCE_MAX_BYTES = 400 * 1024 * 1024;
const checkCancelled = (signal?: AbortSignal) => { if (signal?.aborted) throw new Error("Exportación cancelada"); };
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function renderMotionFrameSequenceZip(composition: MotionComposition, options: MotionFrameExportOptions & { fps?: number; signal?: AbortSignal; onProgress?: (ratio: number) => void }): Promise<Blob> {
	const fps = validateMotionExportFps(options.fps ?? 24);
	const view = mountExportRenderer(composition, options, "preview", 3840, 2160);
	try {
		view.renderer.start(); const preview = view.renderer.preview;
		if (!preview) throw new Error("La composición no tiene animación que exportar.");
		preview.pause(); await nextFrame(); if (document.fonts?.ready) await document.fonts.ready;
		const count = motionFrameCount(preview.duration, fps), entries: { name: string; data: Uint8Array }[] = [], cache = new Map<string, string>();
		let bytes = 0;
		for (let i = 0; i < count; i++) {
			checkCancelled(options.signal); preview.seek(Math.min(preview.duration, i * 1000 / fps)); await nextFrame();
			await rasterizeFrame(view.renderer.element, view.canvas, cache);
			const blob = await new Promise<Blob>((resolve, reject) => view.canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Fotograma PNG vacío.")), "image/png"));
			entries.push({ name: `frame-${String(i + 1).padStart(4, "0")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
			// The ZIP is assembled in memory: stop before it can exhaust the tab.
			bytes += entries[entries.length - 1]!.data.length;
			if (bytes > MOTION_SEQUENCE_MAX_BYTES) throw new Error("La secuencia supera 400 MB; baja los fps, la duración o la resolución.");
			options.onProgress?.((i + 1) / count); if (i % 3 === 2) await yieldToUi();
		}
		checkCancelled(options.signal);
		const zip = buildStoredZip(entries); return new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" });
	} finally { view.dispose(); }
}

/** Saves a blob as a download (shared by the JSON and image exports). */
export function downloadBlob(blob: Blob, fileName: string): void {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = fileName;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** File-system friendly name from a composition name. */
export function motionExportFileName(name: string | undefined, extension: string): string {
	const base = (name || "viper-motion").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
	return `${base || "viper-motion"}.${extension}`;
}

/** SVG document that draws serialized XHTML at a fixed pixel size. Pure, so it is unit-tested. */
export function buildFrameSvg(xhtml: string, width: number, height: number): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
		+ `<foreignObject x="0" y="0" width="${width}" height="${height}">`
		+ `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${width}px;height:${height}px;overflow:hidden;">${xhtml}</div>`
		+ `</foreignObject></svg>`;
}

/**
 * Text defaults of the in-game host of each context (ScreenExperiencePlayer overlay, DeathScreen, HUD layer):
 * the renderer root inherits them, so the image matches what the player sees.
 */
const HOST_TEXT_DEFAULTS: Record<string, string> = {
	loading: "color:#f1f5f9;font-family:'Rajdhani', system-ui, -apple-system, 'Segoe UI', sans-serif;",
	transition: "color:#f1f5f9;font-family:'Rajdhani', system-ui, -apple-system, 'Segoe UI', sans-serif;",
	death: "color:#ffffff;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;",
	hud: "color:#ffffff;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;",
};

/** @font-face rules of the page for the families the frame uses, with their files inlined as data. */
async function embeddedFontCss(families: Set<string>): Promise<string> {
	const rules: CSSFontFaceRule[] = [];
	for (const sheet of Array.from(document.styleSheets)) {
		let cssRules: CSSRuleList;
		try { cssRules = sheet.cssRules; } catch { continue; } // cross-origin sheet
		for (const rule of Array.from(cssRules)) {
			if (rule instanceof CSSFontFaceRule && families.has(rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim().toLowerCase())) rules.push(rule);
		}
	}
	const out: string[] = [];
	for (const rule of rules) {
		let css = rule.cssText;
		for (const match of Array.from(css.matchAll(/url\((["']?)([^"')]+)\1\)/g))) {
			const data = await toDataUrl(new URL(match[2], document.baseURI).href);
			if (data) css = css.replace(match[0], `url("${data}")`);
		}
		out.push(css);
	}
	return out.join("\n");
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function toDataUrl(url: string): Promise<string | null> {
	try {
		const blob = await (await fetch(url)).blob();
		return await new Promise((resolve) => {
			const reader = new FileReader();
			reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
			reader.onerror = () => resolve(null);
			reader.readAsDataURL(blob);
		});
	} catch {
		return null;
	}
}

/** CSS properties that inherit: always written, since the SVG image does not have the page's ancestors. */
const INHERITED = new Set(["color", "font-family", "font-size", "font-style", "font-variant", "font-weight", "font-stretch", "font-kerning", "font-feature-settings", "font-variation-settings", "letter-spacing", "word-spacing", "line-height", "text-align", "text-indent", "text-transform", "text-shadow", "text-rendering", "white-space", "word-break", "overflow-wrap", "direction", "visibility", "cursor", "list-style-type", "list-style-position", "-webkit-text-stroke-width", "-webkit-text-stroke-color", "-webkit-text-fill-color", "paint-order", "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "stroke-linecap", "stroke-linejoin", "fill-opacity", "stroke-opacity", "font-optical-sizing", "tab-size", "hyphens", "text-decoration-skip-ink", "-webkit-font-smoothing"]);

/** Computed style of a plain element per tag, measured once per frame next to the rendered root. */
function baselineStyles(root: HTMLElement): (tag: string) => Map<string, string> {
	const cache = new Map<string, Map<string, string>>();
	return (tag) => {
		let styles = cache.get(tag);
		if (styles) return styles;
		const probe = document.createElement(tag);
		(root.parentElement ?? document.body).appendChild(probe);
		const computed = getComputedStyle(probe);
		styles = new Map();
		for (let i = 0; i < computed.length; i++) styles.set(computed[i], computed.getPropertyValue(computed[i]));
		probe.remove();
		cache.set(tag, styles);
		return styles;
	};
}

/**
 * Rasterizes the renderer's current DOM frame onto `target` (cleared first). Font rules are cached per export.
 * The SVG image sees no page stylesheet and no container: every computed style is frozen onto a clone.
 */
async function rasterizeFrame(root: HTMLElement, target: HTMLCanvasElement, fontCache: Map<string, string>): Promise<void> {
	const { width, height } = target;
	const clone = root.cloneNode(true) as HTMLElement;
	const families = new Set<string>();
	const baseline = baselineStyles(root);
	const sources = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
	const targets = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))];
	sources.forEach((source, index) => {
		const node = targets[index];
		if (!(source instanceof HTMLElement) || !(node instanceof HTMLElement)) return;
		const computed = getComputedStyle(source);
		for (const family of computed.fontFamily.split(",")) families.add(family.replace(/["']/g, "").trim().toLowerCase());
		const plain = baseline(source.tagName);
		for (let i = 0; i < computed.length; i++) {
			const name = computed[i];
			if (name === "container-type" || name === "contain" || name.startsWith("transition") || name.startsWith("animation")) continue;
			const value = computed.getPropertyValue(name);
			// Non-inherited values a plain element already has need not be written (most of the ~350): faster frames.
			if (!INHERITED.has(name) && plain.get(name) === value && !source.style.getPropertyValue(name)) continue;
			node.style.setProperty(name, value);
		}
	});
	clone.style.position = "absolute";
	clone.style.inset = "0";
	// Canvas pixels are not cloned: replace each canvas by an image of its current frame when readable.
	const sourceCanvases = Array.from(root.querySelectorAll("canvas"));
	const cloneCanvases = Array.from(clone.querySelectorAll("canvas"));
	sourceCanvases.forEach((canvas, index) => {
		const node = cloneCanvases[index];
		if (!node) return;
		const img = document.createElement("img");
		try { img.src = canvas.toDataURL("image/png"); } catch { node.remove(); return; }
		img.style.cssText = node.style.cssText;
		img.width = canvas.width;
		img.height = canvas.height;
		node.replaceWith(img);
	});
	// An SVG image cannot load other URLs: inline every image as data.
	for (const img of Array.from(clone.querySelectorAll("img"))) {
		const src = img.getAttribute("src") || "";
		if (!src || src.startsWith("data:")) continue;
		const data = await toDataUrl(src);
		if (data) img.setAttribute("src", data); else img.remove();
	}
	const familyKey = [...families].sort().join("|");
	if (!fontCache.has(familyKey)) fontCache.set(familyKey, await embeddedFontCss(families));
	const fontCss = fontCache.get(familyKey);
	if (fontCss) {
		const style = document.createElement("style");
		style.textContent = fontCss;
		clone.prepend(style);
	}
	const svg = buildFrameSvg(new XMLSerializer().serializeToString(clone), width, height);
	const image = new Image();
	image.decoding = "sync";
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	await image.decode();
	const ctx = target.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D no disponible.");
	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(image, 0, 0, width, height);
}

/** Offscreen host at the export size with the in-game text defaults of the context. */
function mountExportRenderer(composition: MotionComposition, options: MotionFrameExportOptions, mode: "poster" | "preview", maxWidth = 3840, maxHeight = 2160) {
	const width = Math.round(Math.min(maxWidth, Math.max(64, options.width ?? 1920)));
	const height = Math.round(Math.min(maxHeight, Math.max(64, options.height ?? 1080)));
	const host = document.createElement("div");
	host.setAttribute("aria-hidden", "true");
	host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;pointer-events:none;${HOST_TEXT_DEFAULTS[options.context] ?? HOST_TEXT_DEFAULTS.death}`;
	document.body.appendChild(host);
	const renderer = createMotionRenderer(composition, { context: options.context, mode, variables: options.variables, reducedMotion: false });
	host.appendChild(renderer.element);
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return { renderer, canvas, width, height, dispose: () => { renderer.dispose(); host.remove(); } };
}

/** Embedded font CSS by font-family set, shared by posters (World Motion renders many): fonts do not change in a session. */
const posterFontCache = new Map<string, string>();

export async function renderMotionFramePng(composition: MotionComposition, options: MotionFrameExportOptions): Promise<Blob> {
	const view = mountExportRenderer(composition, options, "poster");
	try {
		view.renderer.start();
		await nextFrame();
		await nextFrame();
		if (document.fonts?.ready) await document.fonts.ready;
		await rasterizeFrame(view.renderer.element, view.canvas, posterFontCache);
		return await new Promise<Blob>((resolve, reject) => view.canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("No se pudo generar el PNG.")), "image/png"));
	} finally {
		view.dispose();
	}
}

/** A composition kept mounted offscreen whose current frame is redrawn on demand (World Motion with live data). */
export interface MotionLiveFrame {
	readonly renderer: MotionRenderer;
	readonly canvas: HTMLCanvasElement;
	/** Rasterizes the composition as it is now into `canvas`. */
	redraw(): Promise<void>;
	dispose(): void;
}

export async function createMotionLiveFrame(composition: MotionComposition, options: MotionFrameExportOptions): Promise<MotionLiveFrame> {
	const view = mountExportRenderer(composition, options, "poster");
	view.renderer.start();
	await nextFrame();
	if (document.fonts?.ready) await document.fonts.ready;
	return {
		renderer: view.renderer,
		canvas: view.canvas,
		redraw: async () => {
			await nextFrame();
			await rasterizeFrame(view.renderer.element, view.canvas, posterFontCache);
		},
		dispose: view.dispose,
	};
}

export interface MotionLoopAtlas { canvas: HTMLCanvasElement; cols: number; rows: number; frames: number; periodMs: number }

/**
 * The composition's ambient loop as a frame atlas (World Motion): the same preview clock and rasterizer as the
 * video export, sampled a few times per second once, so a surface animates by moving its texture window and never
 * re-renders the DOM. Null when there is no ambient phase to loop.
 */
export async function renderMotionLoopAtlas(composition: MotionComposition, options: MotionFrameExportOptions & { maxFrames?: number }): Promise<MotionLoopAtlas | null> {
	const view = mountExportRenderer(composition, options, "preview", 1024, 576);
	try {
		view.renderer.start();
		const preview = view.renderer.preview;
		const ambient = preview?.phases?.ambient;
		if (!preview || !ambient || ambient.end - ambient.start < 250) return null;
		preview.pause();
		await nextFrame();
		if (document.fonts?.ready) await document.fonts.ready;
		const periodMs = Math.min(ambient.end - ambient.start, 8000);
		const frames = Math.max(4, Math.min(options.maxFrames ?? 16, Math.round(periodMs / 1000 * 8)));
		const cols = Math.min(4, frames);
		const rows = Math.ceil(frames / cols);
		const atlas = document.createElement("canvas");
		atlas.width = view.width * cols;
		atlas.height = view.height * rows;
		const ctx = atlas.getContext("2d");
		if (!ctx) return null;
		for (let i = 0; i < frames; i++) {
			preview.seek(ambient.start + i * periodMs / frames);
			await nextFrame();
			await rasterizeFrame(view.renderer.element, view.canvas, posterFontCache);
			ctx.drawImage(view.canvas, (i % cols) * view.width, Math.floor(i / cols) * view.height);
		}
		return { canvas: atlas, cols, rows, frames, periodMs };
	} finally {
		view.dispose();
	}
}

/** Video container the browser can record, or null (MediaRecorder missing or without WebM). */
export function pickWebmMimeType(isSupported: (type: string) => boolean = (type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)): string | null {
	return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(isSupported) ?? null;
}

/**
 * Creative Export as WebM video (with the composition's sound when WebCodecs can encode Opus): the composition's full preview (entrance, ambient, exit) is stepped
 * frame by frame with the same preview clock the Studio scrubs and each frame rasterized like the PNG. With
 * WebCodecs the frames are encoded as they come (MotionWebm writes the file); without it they are played back
 * at real speed into MediaRecorder, kept as PNG blobs to bound memory.
 */
export async function renderMotionVideoWebm(
	composition: MotionComposition,
	options: MotionFrameExportOptions & { fps?: number; quality?: MotionExportQuality; signal?: AbortSignal; maxDurationMs?: number; onProgress?: (ratio: number) => void; loadAudio?: (assetId: string) => Promise<ArrayBuffer>; onAudio?: (included: boolean) => void },
): Promise<Blob> {
	const fps = validateMotionExportFps(options.fps ?? 24);
	const view = mountExportRenderer(composition, options, "preview", 3840, 2160);
	try {
		checkCancelled(options.signal);
		view.renderer.start();
		const preview = view.renderer.preview;
		if (!preview) throw new Error("La composición no tiene animación que grabar.");
		preview.pause();
		await nextFrame();
		if (document.fonts?.ready) await document.fonts.ready;
		const duration = Math.min(preview.duration, options.maxDurationMs ?? 15000);
		const count = Math.max(1, Math.ceil(duration / 1000 * fps));
		const fontCache = new Map<string, string>();
		const webCodecs = await pickWebCodecsConfig(view.width, view.height, fps, options.quality);
		if (webCodecs) {
			// Encoded as it renders, each frame with its own timestamp: right speed however slow the machine.
			const chunks: WebmChunk[] = [];
			let failure: unknown = null;
			const encoder = new VideoEncoder({
				output: (chunk) => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); chunks.push({ timestampMs: chunk.timestamp / 1000, keyFrame: chunk.type === "key", data }); },
				error: (error) => { failure = error; },
			});
			encoder.configure(webCodecs.config);
			const opaque = document.createElement("canvas");
			opaque.width = view.width;
			opaque.height = view.height;
			const octx = opaque.getContext("2d");
			if (!octx) throw new Error("Canvas 2D no disponible.");
			try { for (let i = 0; i < count && !failure; i++) {
				checkCancelled(options.signal);
				const time = Math.min(duration, i * 1000 / fps);
				preview.seek(time);
				await nextFrame();
				await rasterizeFrame(view.renderer.element, view.canvas, fontCache);
				// Video has no transparency: the frame goes over black, as the game shows it over the scene.
				octx.fillStyle = "#000";
				octx.fillRect(0, 0, opaque.width, opaque.height);
				octx.drawImage(view.canvas, 0, 0);
				const frame = new VideoFrame(opaque, { timestamp: Math.round(i * 1_000_000 / fps), duration: Math.round(1_000_000 / fps) });
				encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
				frame.close();
				if (encoder.encodeQueueSize > 4 || i % 3 === 2) await yieldToUi();
				options.onProgress?.((i + 1) / count);
			} } catch (error) { if (encoder.state !== "closed") encoder.close(); throw error; }
			checkCancelled(options.signal);
			await encoder.flush();
			encoder.close();
			if (failure) throw failure;
			// Sound: the cues mixed with the same rules as playback, then Opus. Without Opus support: silent video.
			let audio: WebmAudioTrack | undefined;
			if (composition.audio?.length && options.loadAudio) {
				const mix = await renderMotionAudioMix(composition.audio, preview.phases, count * 1000 / fps, options.loadAudio).catch(() => null);
				const opus = mix ? await encodeOpusTrack(mix) : null;
				if (opus) { audio = opus.track; chunks.push(...opus.chunks); }
			}
			options.onAudio?.(Boolean(audio));
			const file = buildWebm({ codec: webCodecs.codec, width: view.width, height: view.height, durationMs: count * 1000 / fps, chunks, audio });
			return new Blob([file.buffer as ArrayBuffer], { type: "video/webm" });
		}
		// Fallback without WebCodecs: frames first, then a real-time playback into MediaRecorder.
		const mimeType = pickWebmMimeType();
		if (!mimeType) throw new Error("Este navegador no puede grabar vídeo WebM.");
		const frames: Blob[] = [];
		for (let i = 0; i < count; i++) {
			checkCancelled(options.signal);
			preview.seek(Math.min(duration, i * 1000 / fps));
			await nextFrame();
			await rasterizeFrame(view.renderer.element, view.canvas, fontCache);
			frames.push(await new Promise<Blob>((resolve, reject) => view.canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Fotograma vacío.")), "image/png")));
			options.onProgress?.((i + 1) / count * 0.8); if (i % 3 === 2) await yieldToUi();
		}
		// Real-time playback into the recorder (its timestamps are wall-clock).
		const stage = document.createElement("canvas");
		stage.width = view.width;
		stage.height = view.height;
		const ctx = stage.getContext("2d");
		if (!ctx) throw new Error("Canvas 2D no disponible.");
		const stream = stage.captureStream(fps);
		const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: motionVideoBitrate(view.width, view.height, options.quality) });
		const stopOnAbort = () => { if (recorder.state !== "inactive") recorder.stop(); for (const track of stream.getTracks()) track.stop(); };
		options.signal?.addEventListener("abort", stopOnAbort, { once: true });
		const chunks: Blob[] = [];
		recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
		const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
		let next = createImageBitmap(frames[0]!);
		recorder.start();
		const start = performance.now();
		for (let i = 0; i < count; i++) {
			checkCancelled(options.signal);
			const bitmap = await next;
			if (i + 1 < count) next = createImageBitmap(frames[i + 1]!);
			const due = start + i * 1000 / fps;
			const wait = due - performance.now();
			if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
			ctx.clearRect(0, 0, stage.width, stage.height);
			ctx.drawImage(bitmap, 0, 0);
			bitmap.close();
			options.onProgress?.(0.8 + (i + 1) / count * 0.2);
		}
		checkCancelled(options.signal);
		await new Promise((resolve) => setTimeout(resolve, 1000 / fps));
		recorder.stop();
		await stopped;
		options.signal?.removeEventListener("abort", stopOnAbort);
		checkCancelled(options.signal);
		for (const track of stream.getTracks()) track.stop();
		return new Blob(chunks, { type: "video/webm" });
	} finally {
		view.dispose();
	}
}
