import { animate } from "animejs/animation";
import { getMotionInitialValues, type MotionTrack } from "./ViperMotion";

/**
 * The single Viper Motion track runner. The death screen (DeathScreen.applyCustomMotion) and the
 * loading / transition screens (MotionCompositionRenderer) both play Motion JSON tracks through
 * these functions, so a composition animates the same way on every screen.
 */

export interface MotionAnimation {
	cancel(): void;
}

export type MotionNodeResolver = (targetId: string) => HTMLElement | undefined;

/** Applies motion values (opacity, colors and transforms) to a node without animating. */
export function applyMotionValues(
	node: HTMLElement,
	values: Record<string, number | string>,
	options: { appendTransform?: boolean } = {},
): void {
	if (values.opacity !== undefined) node.style.opacity = String(values.opacity);
	if (values.color !== undefined) node.style.color = String(values.color);
	if (values.backgroundColor !== undefined) node.style.backgroundColor = String(values.backgroundColor);
	const transforms = [
		values.translateX !== undefined ? `translateX(${values.translateX}px)` : "",
		values.translateY !== undefined ? `translateY(${values.translateY}px)` : "",
		values.scale !== undefined ? `scale(${values.scale})` : "",
		values.rotate !== undefined ? `rotate(${values.rotate}deg)` : "",
	].filter(Boolean);
	if (!transforms.length) return;
	// Death screen elements keep their anchor transform, so the motion transform is appended there.
	node.style.transform = options.appendTransform ? `${node.style.transform} ${transforms.join(" ")}`.trim() : transforms.join(" ");
}

/** Puts every track target in the first `from` value of its tracks, before any animation starts. */
export function applyMotionInitialStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean } = {},
): void {
	for (const [targetId, values] of getMotionInitialValues(tracks)) {
		const node = resolveNode(targetId);
		if (node) applyMotionValues(node, values, options);
	}
}

/** Puts every track target in the last `to` value of its tracks (reduced motion, already-covered screens). */
export function applyMotionFinalStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean } = {},
): void {
	const finalValues = new Map<string, Record<string, number | string>>();
	for (const track of [...tracks].sort((a, b) => a.at + a.duration - (b.at + b.duration))) {
		const values = finalValues.get(track.target) || {};
		for (const [key, pair] of Object.entries(track.properties)) values[key] = pair[1];
		finalValues.set(track.target, values);
	}
	for (const [targetId, values] of finalValues) {
		const node = resolveNode(targetId);
		if (node) applyMotionValues(node, values, options);
	}
}

/** Plays tracks with Anime.js. `loop` repeats them (ambient phase) until they are cancelled. */
export function playMotionTracks(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { loop?: boolean } = {},
): MotionAnimation[] {
	const animations: MotionAnimation[] = [];
	for (const track of tracks) {
		const node = resolveNode(track.target);
		if (!node) continue;
		animations.push(
			animate(node, {
				...track.properties,
				duration: track.duration,
				delay: track.at,
				ease: track.ease || "linear",
				...(options.loop ? { loop: true, alternate: track.alternate ?? true } : {}),
			}),
		);
	}
	return animations;
}
