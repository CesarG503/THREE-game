import { animate } from "animejs/animation";
import { getMotionInitialValues, getMotionPhaseDuration, splitMotionTimeline, validateMotionCss, type MotionComposition, type MotionTrack } from "./ViperMotion";

const exitSnapshots = new Set<() => void>();
let snapshotId = 0;

export function cancelMotionExitSnapshots(): void {
	for (const cancel of [...exitSnapshots]) cancel();
}

/**
 * The engine has already respawned. Only a non-interactive visual snapshot remains for the exit.
 * With `anchor`, the snapshot keeps the original root id and sits right after it, so every rule scoped to
 * that id (the screen's own styles and the composition CSS) keeps applying: no layout jump at the handoff.
 * The original is already hidden, and the snapshot lives for the exit only (< durationMs).
 */
export function playMotionExitSnapshot(snapshot: HTMLElement, composition: MotionComposition, anchor?: HTMLElement): void {
	cancelMotionExitSnapshots();
	const tracks = splitMotionTimeline(composition.timeline).exit;
	const duration = getMotionPhaseDuration(tracks);
	if (!tracks.length || duration <= 0) return;
	snapshot.dataset.motionExit = "death";
	snapshot.inert = true;
	snapshot.setAttribute("aria-hidden", "true");
	snapshot.removeAttribute("aria-live");
	snapshot.style.pointerEvents = "none";
	snapshot.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
	if (anchor?.parentNode) {
		anchor.parentNode.insertBefore(snapshot, anchor.nextSibling);
	} else {
		snapshot.id = `viper-motion-exit-${++snapshotId}`;
		snapshot.querySelectorAll("style").forEach(n => n.remove());
		if (composition.css) {
			const css = validateMotionCss(composition.css, `#${snapshot.id}`);
			const style = document.createElement("style"); style.textContent = css.css; snapshot.appendChild(style);
		}
		document.body.appendChild(snapshot);
	}
	const animations = playMotionTracks(id => snapshot.querySelector<HTMLElement>(`[data-element-id="${id}"]`) ?? undefined, tracks);
	// Every composition eventually reveals the live game, even if its own exit leaves a layer opaque.
	const reveal = snapshot.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: "forwards" });
	let done = false;
	const cleanup = () => {
		if (done) return; done = true;
		clearTimeout(timer); animations.forEach(a => a.cancel()); reveal.cancel(); snapshot.remove(); exitSnapshots.delete(cleanup);
	};
	const timer = setTimeout(cleanup, duration + 50);
	exitSnapshots.add(cleanup);
	void reveal.finished.then(cleanup, cleanup);
}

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
