import { MOTION_OVERLAY_KINDS, type SpatialMotionLayer } from "../../../../server/shared/viperMotionContract";

export const MOTION_OVERLAY_LABELS = {
	scanlines: "Scanlines",
	vignette: "Viñeta",
	light_streaks: "Haces de luz",
	grid: "Rejilla",
	flash: "Destello",
	heartbeat: "Latido",
} as const satisfies Record<(typeof MOTION_OVERLAY_KINDS)[number], string>;

/** Updates the serializable layer config when an inspector selects or removes a GLB. */
export function applySpatialModel(layer: SpatialMotionLayer, model: SpatialMotionLayer["model"] | null): SpatialMotionLayer {
	const next = structuredClone(layer);
	if (model) {
		next.model = { ...model };
		next.instances.count = 1;
	} else {
		delete next.model;
	}
	return next;
}
