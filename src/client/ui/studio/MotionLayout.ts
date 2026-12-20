/**
 * Layer box rules shared by the Motion renderer and the in-game death screen (which still draws its own
 * elements): one definition of anchors and kept proportions. Kept dependency-free so the death screen does not
 * pull the renderer.
 */
import type { MotionLayer } from "../../../../server/shared/viperMotionContract.ts";

/** Centred 16:9 "safe stage" inside the screen, in container units of the renderer root (container-type:size). */
const SAFE_W = "min(100cqw, 177.778cqh)";
const SAFE_H = "min(56.25cqw, 100cqh)";

/**
 * CSS box of a layer. Without anchor/keepAspect: plain screen percentages (unchanged legacy behaviour). With an
 * anchor, the horizontal offset is measured from the anchored side in safe-stage units (corners hug corners on
 * ultrawide screens); keepAspect sizes the box against the 16:9 safe stage. On 16:9 nothing changes.
 */
export function motionLayerBox(layer: Pick<MotionLayer, "x" | "y" | "width" | "height" | "anchor" | "keepAspect">): { left: string; top: string; width?: string; height?: string } {
	const x = layer.x ?? 50, y = layer.y ?? 50;
	// Anchored layers keep their design width too (a HUD panel does not stretch to 870 px on 21:9).
	const width = layer.width === undefined ? undefined : layer.keepAspect || layer.anchor ? `calc(${SAFE_W} * ${layer.width / 100})` : `${layer.width}%`;
	const height = layer.height === undefined ? undefined : layer.keepAspect ? `calc(${SAFE_H} * ${layer.height / 100})` : `${layer.height}%`;
	if (!layer.anchor) return { left: `${x}%`, top: `${y}%`, width, height };
	const h = layer.anchor.endsWith("left") || layer.anchor === "left" ? "start" : layer.anchor.endsWith("right") || layer.anchor === "right" ? "end" : "middle";
	const along = (pos: "start" | "middle" | "end", value: number, full: string, safe: string) =>
		pos === "start" ? `calc(${safe} * ${value / 100})`
			: pos === "end" ? `calc(${full} - ${safe} * ${(100 - value) / 100})`
				: `calc(${full} / 2 + ${safe} * ${(value - 50) / 100})`;
	// Vertical offsets stay screen percentages: in portrait the safe stage is a short strip, and measuring from it
	// would pile top-anchored layers onto the game's own top HUD (NEON-03 at 390×844).
	return { left: along(h, x, "100cqw", SAFE_W), top: `${y}%`, width, height };
}

