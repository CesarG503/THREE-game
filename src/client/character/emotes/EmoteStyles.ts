import type { EmoteJoint, EmoteStyle } from "./emote.types";

/** How each style travels between two key poses. `u` is 0..1 inside the segment; the result may overshoot 1. */
export function styleEase(style: EmoteStyle, u: number): number {
	const x = Math.min(1, Math.max(0, u));
	switch (style) {
		case "cartoon": {
			// Anticipation before leaving the pose and overshoot on arrival (easeInOutBack).
			const c2 = 1.70158 * 1.525;
			return x < 0.5
				? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
				: (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2;
		}
		case "elastic": {
			// Rubber band: arrives fast and wobbles around the pose (easeOutElastic).
			if (x === 0 || x === 1) return x;
			const c4 = (2 * Math.PI) / 3;
			return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
		}
		case "heavy": {
			// Slow start, then a short settling bounce as the weight lands.
			if (x < 0.8) return 0.92 * Math.pow(x / 0.8, 3);
			const v = (x - 0.8) / 0.2;
			const c1 = 0.6;
			const c3 = c1 + 1;
			return 0.92 + 0.08 * (1 + c3 * Math.pow(v - 1, 3) + c1 * Math.pow(v - 1, 2));
		}
		case "stopmotion":
			// Time is quantized by the player; inside each held frame the motion is linear.
			return x;
		case "smooth":
		default:
			return -(Math.cos(Math.PI * x) - 1) / 2;
	}
}

/** Heavy style: limbs follow the body a little late (seconds of delay per joint). */
export const HEAVY_LAG: Partial<Record<EmoteJoint, number>> = { armR: 0.08, armL: 0.08, head: 0.05 };

/** Stop-motion style: poses are held for 1/STOPMOTION_FPS seconds. */
export const STOPMOTION_FPS = 8;
