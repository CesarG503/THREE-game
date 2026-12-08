import type { EmoteJoint, EmoteStyle, EmoteStyleParams } from "./emote.types";

export const DEFAULT_STYLE_PARAMS: Required<EmoteStyleParams> = {
	overshoot: 1,
	bounces: 3,
	weight: 1,
	fps: 8,
};

export const STYLE_PARAM_RANGES: Record<keyof EmoteStyleParams, { min: number; max: number; step: number; label: string; style: EmoteStyle }> = {
	overshoot: { min: 0, max: 3, step: 0.05, label: "Exageración", style: "cartoon" },
	bounces: { min: 1, max: 8, step: 0.5, label: "Rebotes", style: "elastic" },
	weight: { min: 0, max: 3, step: 0.05, label: "Peso / retraso", style: "heavy" },
	fps: { min: 2, max: 24, step: 1, label: "Cuadros por segundo", style: "stopmotion" },
};

export function resolveStyleParams(params?: EmoteStyleParams): Required<EmoteStyleParams> {
	return { ...DEFAULT_STYLE_PARAMS, ...(params || {}) };
}

/** How each style travels between two key poses. `u` is 0..1 inside the segment; the result may overshoot 1. */
export function styleEase(style: EmoteStyle, u: number, params?: EmoteStyleParams): number {
	const x = Math.min(1, Math.max(0, u));
	const p = resolveStyleParams(params);
	switch (style) {
		case "cartoon": {
			// Anticipation before leaving the pose and overshoot on arrival (easeInOutBack, scalable).
			const c2 = 1.70158 * p.overshoot * 1.525;
			return x < 0.5
				? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
				: (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2;
		}
		case "elastic": {
			// Rubber band: arrives fast and wobbles around the pose before settling.
			if (x === 0 || x === 1) return x;
			return 1 - Math.pow(2, -10 * x) * Math.cos(x * Math.PI * (2 * p.bounces + 1));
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
			// Time is quantized by the sampler; inside each held frame the motion is linear.
			return x;
		case "smooth":
		default:
			return -(Math.cos(Math.PI * x) - 1) / 2;
	}
}

/** Heavy style: limbs follow the body a little late (seconds of delay per joint at weight 1). */
export const HEAVY_LAG: Partial<Record<EmoteJoint, number>> = { armR: 0.08, armL: 0.08, head: 0.05 };

/** Stop-motion style default: poses are held for 1/STOPMOTION_FPS seconds. */
export const STOPMOTION_FPS = DEFAULT_STYLE_PARAMS.fps;
