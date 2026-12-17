import type { MotionLayer } from "../../../../server/shared/viperMotionContract";

/**
 * True alpha track matte: the target layer shows only where the source layer is opaque (alpha) or only
 * where it is transparent (alphaInverted). The source's real pixels become a CSS mask image:
 *  - vector: its own generated SVG (built by buildMotionVector, never user markup);
 *  - text: its words drawn on a canvas with the computed font, at the positions the browser laid them out;
 *  - image: the already loaded picture;
 *  - panel or shape with a CSS gradient: the gradient itself.
 * The mask is placed where the source sits relative to the target, in percentages, so it follows resizes.
 * It is the source's resting shape: animating the source does not move the mask (documented limit).
 * Returns false when the source has no usable alpha, so the caller keeps the geometric fallback.
 */
export function applyAlphaMatte(target: HTMLElement, targetBox: HTMLElement, source: HTMLElement, sourceBox: HTMLElement, layer: MotionLayer, inverted: boolean): boolean {
	const t = targetBox.getBoundingClientRect();
	const s = sourceBox.getBoundingClientRect();
	if (t.width < 1 || t.height < 1 || s.width < 1 || s.height < 1) return false;
	const image = maskImageOf(source, layer, s);
	if (!image) return false;
	const sizeX = (s.width / t.width) * 100;
	const sizeY = (s.height / t.height) * 100;
	const dx = s.left - t.left;
	const dy = s.top - t.top;
	// Percent positions place the image at (container - image) * p, so convert the pixel offset once.
	const posX = Math.abs(t.width - s.width) < 0.5 ? "0px" : `${(dx / (t.width - s.width)) * 100}%`;
	const posY = Math.abs(t.height - s.height) < 0.5 ? "0px" : `${(dy / (t.height - s.height)) * 100}%`;
	const style = target.style as CSSStyleDeclaration & Record<string, string>;
	const set = (prop: string, value: string) => { style.setProperty(prop, value); style.setProperty(`-webkit-${prop}`, value); };
	if (inverted) {
		set("mask-image", `${image}, linear-gradient(#000, #000)`);
		set("mask-size", `${sizeX}% ${sizeY}%, 100% 100%`);
		set("mask-position", `${posX} ${posY}, 0 0`);
		set("mask-repeat", "no-repeat, no-repeat");
		style.setProperty("mask-composite", "exclude");
		style.setProperty("-webkit-mask-composite", "xor");
	} else {
		set("mask-image", image);
		set("mask-size", `${sizeX}% ${sizeY}%`);
		set("mask-position", `${posX} ${posY}`);
		set("mask-repeat", "no-repeat");
	}
	target.style.clipPath = "";
	return true;
}

function maskImageOf(source: HTMLElement, layer: MotionLayer, box: DOMRect): string | null {
	if (layer.type === "vector") {
		const svg = source.querySelector("svg");
		if (!svg) return null;
		const copy = svg.cloneNode(true) as SVGSVGElement;
		copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
		copy.setAttribute("width", String(Math.round(box.width)));
		copy.setAttribute("height", String(Math.round(box.height)));
		return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}")`;
	}
	if (layer.type === "image") {
		const img = source.querySelector("img");
		return img?.complete && img.naturalWidth > 0 && /^(blob:|data:image\/)/.test(img.src) ? `url("${img.src}")` : null;
	}
	const background = getComputedStyle(source).backgroundImage;
	if (background && /^(linear|radial|conic|repeating-linear|repeating-radial)-gradient\(/.test(background)) return background;
	if (source.textContent?.trim()) return textMask(source, box);
	return null;
}

/** Each word drawn where the browser placed it, with the layer's computed font, in opaque white. */
function textMask(source: HTMLElement, box: DOMRect): string | null {
	const scale = Math.min(2, window.devicePixelRatio || 1);
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(box.width * scale));
	canvas.height = Math.max(1, Math.round(box.height * scale));
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.scale(scale, scale);
	ctx.fillStyle = "#fff";
	ctx.textBaseline = "alphabetic";
	const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
	const range = document.createRange();
	let drawn = 0;
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		const parent = node.parentElement;
		if (!parent) continue;
		const cs = getComputedStyle(parent);
		ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
		const metrics = ctx.measureText("Hg");
		const text = node.data;
		for (const match of text.matchAll(/\S+/g)) {
			range.setStart(node, match.index!);
			range.setEnd(node, match.index! + match[0].length);
			const rect = range.getBoundingClientRect();
			if (rect.width < 0.5) continue;
			// Centre the glyph box vertically in the line box the browser measured.
			const glyphH = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
			const baseline = rect.top - box.top + (rect.height - glyphH) / 2 + metrics.actualBoundingBoxAscent;
			const x = rect.left - box.left;
			ctx.save();
			ctx.translate(x, 0);
			ctx.scale(rect.width / Math.max(1, ctx.measureText(match[0]).width), 1);
			ctx.fillText(match[0], 0, baseline);
			ctx.restore();
			drawn++;
		}
	}
	return drawn ? `url("${canvas.toDataURL("image/png")}")` : null;
}
