/**
 * Viper Motion on the client: the editor, Studio and runtime use the one shared contract
 * (server/shared/viperMotionContract.ts), so the client accepts exactly what the server saves.
 * This module keeps the names the client has always imported.
 */
import {
	validateMotionComposition,
	validateMotionCss as validateContractCss,
	resolveTrackValues,
	resolveTrackStart,
	motionGroups,
	trackLayerIds,
	type MotionComposition,
	type MotionRuntimeContext,
	type MotionTrack,
	type MotionValidation,
} from "../../../../server/shared/viperMotionContract.ts";

export {
	MOTION_RUNTIME_CONTEXTS,
	MOTION_TRACK_PHASES,
	MOTION_LIMITS,
	MOTION_TYPES,
	MOTION_LAYER_TYPES,
	MOTION_CONTEXT_VARIABLES,
	MOTION_PROPERTIES,
	MOTION_EASE_NAMES,
	MOTION_EFFECTS,
	MOTION_FONTS,
	closestMotionFont,
	upgradeMotionComposition,
	DEATH_ONLY_LAYER_TYPES,
	TEXT_LAYER_TYPES,
	VOLATILE_VARIABLES,
	BACKGROUND_RANGES,
	adaptLegacyMotionComposition,
	formatMotionText,
	splitMotionTimeline,
	expandMotionTimeline,
	getMotionPhaseDuration,
	computeStaggerDelays,
	staggerUpperBound,
	resolveSpreadValue,
	resolveTrackValues,
	resolveTrackStart,
	parseMotionPath,
	seededRandom,
	motionGroups,
	trackLayerIds,
	isMotionStyleKey,
	reducedMotionCss,
} from "../../../../server/shared/viperMotionContract.ts";
export type {
	MotionRuntimeContext,
	MotionTrackPhase,
	MotionComposition,
	MotionTrack,
	MotionLayer,
	MotionShape,
	MotionEase,
	MotionStagger,
	MotionValue,
	MotionParam,
	MotionBudget,
	MotionValidation,
	MotionBackgroundScene,
	MotionBackgroundTrack,
	MotionBackgroundProperty,
} from "../../../../server/shared/viperMotionContract.ts";

/** Validates and scopes composition CSS (`scope` is the `#id` of the composition root). */
export function validateMotionCss(css: string, scope?: string): { css: string; errors: string[] } {
	const checked = validateContractCss(css, scope);
	return { css: checked.css, errors: checked.errors };
}

/** Validates a composition (text or object, v1 or v2). Returns a validated copy, never the input itself. */
export function validateMotionJson(input: unknown, options?: { context?: MotionRuntimeContext }): MotionValidation {
	return validateMotionComposition(input, options ?? {});
}

/** First value of every animated property per layer, for the initial state before the tracks start. */
export function getMotionInitialValues(tracks: MotionTrack[], composition?: Pick<MotionComposition, "layers" | "labels" | "intensity">): Map<string, Record<string, number | string>> {
	const groups = composition ? motionGroups(composition) : undefined;
	const initial = new Map<string, Record<string, number | string>>();
	const ordered = [...tracks].sort((a, b) => resolveTrackStart(a, composition?.labels) - resolveTrackStart(b, composition?.labels));
	for (const track of ordered) {
		if (track.segments || track.shapes) continue;
		const ids = trackLayerIds(track, groups);
		ids.forEach((id, index) => {
			const values = initial.get(id) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, ids.length, composition?.intensity ?? 1))) {
				if (!(key in values) && list.length) values[key] = list[0]!;
			}
			initial.set(id, values);
		});
	}
	return initial;
}
