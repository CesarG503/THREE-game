/**
 * Per-composition and per-layer presentation that both runtimes apply the same way: the Motion renderer
 * (loading, transition, HUD, World Motion) and the death screen, which builds its own functional elements
 * (conditions, causes, live data) but must not lose the composition's identity, masks or track mattes.
 */
import { applyAlphaMatte } from "./MotionAlphaMatte";
import { MOTION_FONTS, compileLayerMaskCss, type MotionComposition, type MotionLayer } from "./ViperMotion";

/** Shared Creative Identity tokens (--vm-id-*) on a composition root. Returns the properties it set. */
export function applyMotionIdentity(root: HTMLElement, identity: MotionComposition["identity"]): string[] {
	const set: string[] = [];
	if (!identity || typeof root.style?.setProperty !== "function") return set;
	const put = (prop: string, value: string | undefined) => { if (value) { root.style.setProperty(prop, value); set.push(prop); } };
	put("--vm-id-primary", identity.primary);
	put("--vm-id-secondary", identity.secondary);
	put("--vm-id-background", identity.background);
	put("--vm-id-warning", identity.warning);
	put("--vm-id-success", identity.success);
	if (identity.fontDisplay) put("--vm-id-font-display", MOTION_FONTS[identity.fontDisplay]);
	if (identity.fontBody) put("--vm-id-font-body", MOTION_FONTS[identity.fontBody]);
	if (typeof identity.radius === "number") put("--vm-id-radius", `${identity.radius}px`);
	return set;
}

/** Layers that only shape another layer (track matte sources): not drawn themselves. */
export function motionMatteSourceIds(composition: MotionComposition): Set<string> {
	return new Set((composition.layers || []).filter((l) => Boolean(l.trackMatte?.sourceLayerId)).map((l) => l.trackMatte!.sourceLayerId));
}

/**
 * The layer's own mask, or its track matte's geometric fallback (the source's mask or clip path), as a
 * clip path. The alpha version replaces it once the page has laid out (applyMotionAlphaMattes).
 */
export function applyMotionLayerClip(node: HTMLElement, layer: MotionLayer, layersById: ReadonlyMap<string, MotionLayer>): void {
	if (layer.mask && !layer.style?.clipPath) node.style.clipPath = compileLayerMaskCss(layer.mask);
	if (!layer.trackMatte) return;
	const source = layersById.get(layer.trackMatte.sourceLayerId);
	if (source?.mask) {
		node.style.clipPath = compileLayerMaskCss({ ...source.mask, invert: layer.trackMatte.mode === "alphaInverted" ? !source.mask.invert : Boolean(source.mask.invert) });
	} else if (source?.style?.clipPath) {
		node.style.clipPath = String(source.style.clipPath);
	}
}

/**
 * Alpha track mattes, once fonts are ready and the nodes are laid out. `boxOf` gives the untransformed box
 * of a layer node (animations may already have scaled or moved the node itself).
 */
export function applyMotionAlphaMattes(
	composition: MotionComposition,
	nodeOf: (layerId: string) => HTMLElement | undefined,
	boxOf: (node: HTMLElement) => HTMLElement | null,
	isDisposed: () => boolean,
	releaseBox?: (box: HTMLElement) => void,
	/** Lets a host whose nodes grow with their content make the target cover its source before measuring. */
	fitTarget?: (target: HTMLElement, source: HTMLElement) => void,
): void {
	const layers = composition.layers || [];
	if (!layers.some((layer) => layer.trackMatte) || typeof requestAnimationFrame !== "function") return;
	const byId = new Map(layers.map((l) => [l.id, l]));
	const run = () => {
		if (isDisposed()) return;
		for (const layer of layers) {
			if (!layer.trackMatte) continue;
			const target = nodeOf(layer.id);
			const source = nodeOf(layer.trackMatte.sourceLayerId);
			const sourceLayer = byId.get(layer.trackMatte.sourceLayerId);
			if (!target || !source || !sourceLayer) continue;
			const apply = () => {
				if (isDisposed()) return true;
				fitTarget?.(target, source);
				const targetBox = boxOf(target);
				const sourceBox = boxOf(source);
				try {
					return Boolean(targetBox && sourceBox) && applyAlphaMatte(target, targetBox!, source, sourceBox!, sourceLayer, layer.trackMatte!.mode === "alphaInverted");
				} finally {
					if (targetBox) releaseBox?.(targetBox);
					if (sourceBox) releaseBox?.(sourceBox);
				}
			};
			if (!apply() && sourceLayer.type === "image") source.querySelector("img")?.addEventListener("load", () => requestAnimationFrame(() => apply()), { once: true });
		}
	};
	const fonts = typeof document !== "undefined" ? document.fonts?.ready : undefined;
	(fonts ?? Promise.resolve()).then(() => requestAnimationFrame(run), () => requestAnimationFrame(run));
}
