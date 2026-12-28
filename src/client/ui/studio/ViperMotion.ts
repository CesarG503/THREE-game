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
import type { MotionSegmentIndex } from "./MotionTextSplit.ts";

export { splitMotionLayers, type MotionSegmentIndex, type MotionSegmentKind } from "./MotionTextSplit.ts";
export {
	buildMotionVector,
	motionGradientVector,
	motionPointsAttr,
	resolveMotionPaint,
	type MotionTargetNode,
	type MotionVectorBuild,
} from "./MotionVector.ts";

export {
	MOTION_RUNTIME_CONTEXTS,
	resolveMotionColorRef,
	resolveMotionColorRefs,
	MOTION_TRACK_PHASES,
	MOTION_LIMITS,
	MOTION_ANCHORS,
	MOTION_PARTICLE_LAYER_TYPES,
	MOTION_PARTICLE_SHAPES,
	MOTION_PARTICLE_ORIGINS,
	type MotionParticleEmitter,
	MOTION_TYPES,
	MOTION_LAYER_TYPES,
	MOTION_LAYER_COLOR_TAGS,
	MOTION_CONTEXT_VARIABLES,
	MOTION_PROPERTIES,
	MOTION_CAMERA_TARGET,
	MOTION_LIGHTING_TARGET,
	MOTION_EASE_NAMES,
	MOTION_EFFECTS,
	MOTION_FONTS,
	compileLayerMaskCss,
	closestMotionFont,
	upgradeMotionComposition,
	DEATH_ONLY_LAYER_TYPES,
	type MotionLayerMask,
	type MotionLayerColorTag,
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
	resolveBackgroundTrack,
	parseMotionPath,
	seededRandom,
	motionGroups,
	trackLayerIds,
	contractShapeCount,
	planShapeMorphs,
	isMotionStyleKey,
	isSafeMotionStyleValue,
	reducedMotionCss,
} from "../../../../server/shared/viperMotionContract.ts";
export type {
	MotionRuntimeContext,
	MotionTrackPhase,
	MotionMorphTransition,
	MotionComposition,
	MotionTrack,
	MotionLayer,
	SpatialMotionLayer,
	MotionShape,
	MotionEase,
	MotionStagger,
	MotionValue,
	MotionParam,
	MotionBudget,
	MotionValidation,
	MotionBackgroundScene,
	MotionBackgroundTrack,
	ResolvedBackgroundTrack,
	MotionBackgroundProperty,
} from "../../../../server/shared/viperMotionContract.ts";

/** Validates and scopes composition CSS (`scope` is the `#id` of the composition root). */
/**
 * Layer fields that only exist on the composition (not on legacy Studio elements). Every place that rebuilds
 * `motion.layers` from elements must copy them from the previous layer, or masks, mattes, component instances,
 * vectors and 3D data are silently lost. Single list shared by the Studio, the quick editor and thumbnails.
 */
export const MOTION_LAYER_METADATA_KEYS = [
	"anchor", "keepAspect", "editable", "group", "split", "folder", "colorTag", "locked", "hidden", "mask", "trackMatte", "precompId", "paramOverrides", "assetId", "alt", "fit",
	"viewBox", "shapes", "gradients", "patterns", "geometry", "spatial", "particles", "life",
] as const satisfies ReadonlyArray<keyof import("../../../../server/shared/viperMotionContract").MotionLayer>;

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

/** First value of every animated property per DOM node (layers and text segments). */
export function getMotionInitialNodeValues(
	resolveNode: (id: string) => HTMLElement | undefined,
	tracks: MotionTrack[],
	options: { composition?: Pick<MotionComposition, "layers" | "labels" | "intensity">; segments?: MotionSegmentIndex } = {},
): Map<HTMLElement, Record<string, number | string>> {
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const initial = new Map<HTMLElement, Record<string, number | string>>();
	const ordered = [...tracks].sort((a, b) => resolveTrackStart(a, composition?.labels) - resolveTrackStart(b, composition?.labels));
	for (const track of ordered) {
		if (track.shapes) continue;
		if (track.segments && !options.segments) continue;
		const ids = trackLayerIds(track, groups);
		const targets: Array<HTMLElement | undefined> = track.segments
			? options.segments!.segments(ids, track.segments)
			: ids.map(resolveNode);
		targets.forEach((node, index) => {
			if (!node) return;
			const values = initial.get(node) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (!(key in values) && list.length) values[key] = list[0]!;
			}
			initial.set(node, values);
		});
	}
	return initial;
}
