import { animate } from "animejs/animation";
import { createTimeline, type Timeline } from "animejs/timeline";
import { createSpring, cubicBezier, eases, steps } from "animejs/easings";
import {
	MOTION_EASE_NAMES,
	computeStaggerDelays,
	getMotionPhaseDuration,
	motionGroups,
	resolveTrackStart,
	resolveTrackValues,
	splitMotionTimeline,
	staggerUpperBound,
	trackLayerIds,
	validateMotionCss,
	type MotionComposition,
	type MotionEase,
	type MotionSegmentIndex,
	type MotionSegmentKind,
	type MotionTrack,
} from "./ViperMotion";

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
	const duration = getMotionPhaseDuration(tracks, composition.labels) / (composition.speed ?? 1);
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
	const resolveNode: MotionNodeResolver = id => snapshot.querySelector<HTMLElement>(`[data-element-id="${id}"]`) ?? undefined;
	const snapshotSegments: MotionSegmentIndex = {
		segments(layerIds: string[], kind: MotionSegmentKind): HTMLElement[] {
			const selector = kind === "chars" ? ".vm-char" : kind === "words" ? ".vm-word" : ".vm-line";
			const out: HTMLElement[] = [];
			for (const id of layerIds) {
				const node = resolveNode(id);
				if (!node) continue;
				const found = Array.from(node.querySelectorAll<HTMLElement>(selector));
				if (found.length) out.push(...found);
				else out.push(node);
			}
			return out;
		},
		count: 0,
		revertLayer() {},
		resplit() {},
		revert() {},
	};
	const animations = playMotionTracks(resolveNode, tracks, { composition, segments: snapshotSegments });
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

/** Composition-wide settings the track runner needs (groups, labels, speed, intensity). */
export type MotionPlaybackContext = Pick<MotionComposition, "layers" | "labels" | "speed" | "intensity">;

const EASE_NAMES = new Set(MOTION_EASE_NAMES);

/** Builds the Anime.js easing from a validated ease. A spring keeps the track's duration (its curve, not its own length). */
function toAnimeEase(ease: MotionEase | undefined): string | ((t: number) => number) {
	if (ease === undefined) return "linear";
	// Names come from the closed list and resolve to functions here: no creator string reaches the Anime.js parser.
	if (typeof ease === "string") {
		const fn = EASE_NAMES.has(ease) ? (eases as Record<string, any>)[ease] : undefined;
		if (typeof fn !== "function") return "linear";
		return /Back$|Elastic$/.test(ease) ? fn() : fn;
	}
	if (ease.name === "spring") return createSpring({ bounce: (ease as any).bounce ?? 0.3, duration: (ease as any).duration ?? 600 }).ease;
	if (ease.name === "cubicBezier") { const [a, b, c, d] = (ease as any).points as number[]; return cubicBezier(a!, b!, c!, d!); }
	if (ease.name === "steps") return steps((ease as any).count);
	const factory = EASE_NAMES.has(ease.name) ? (eases as Record<string, any>)[ease.name] : undefined;
	if (typeof factory !== "function") return "linear";
	if (/Back$/.test(ease.name)) return factory((ease as any).overshoot ?? 1.7);
	if (/Elastic$/.test(ease.name)) return factory((ease as any).amplitude ?? 1, (ease as any).period ?? 0.3);
	return factory;
}

const PX = (v: number | string) => (typeof v === "number" ? `${v}px` : v);
const DEG = (v: number | string) => (typeof v === "number" ? `${v}deg` : v);

const SCRAMBLE_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=?/<>";
const scrambleOriginals = new WeakMap<HTMLElement, string>();

function firstTextNode(node: Node): Text | null {
	for (let child = node.firstChild; child; child = child.nextSibling) {
		if (child.nodeType === 3) return child as Text;
		if (child.nodeType === 1) {
			const found = firstTextNode(child);
			if (found) return found;
		}
	}
	return null;
}

function ensureScrambleOriginal(node: HTMLElement): { textNode: Text; original: string } | null {
	const textNode = firstTextNode(node);
	if (!textNode) return null;
	let original = scrambleOriginals.get(node);
	if (original === undefined) {
		original = textNode.nodeValue ?? "";
		scrambleOriginals.set(node, original);
	}
	return { textNode, original };
}

function applyScrambleValue(node: HTMLElement, segmentIndex: number, s: number): void {
	const entry = ensureScrambleOriginal(node);
	if (!entry || !entry.original || /^\s+$/.test(entry.original)) return;
	const next = s > 0.02
		? SCRAMBLE_GLYPHS[Math.abs(segmentIndex * 7 + Math.floor(s * 24) * 13) % SCRAMBLE_GLYPHS.length]!
		: entry.original;
	if (entry.textNode.nodeValue !== next) entry.textNode.nodeValue = next;
}

function resolveTrackTargets(
	resolveNode: MotionNodeResolver,
	track: MotionTrack,
	groups: Map<string, string[]> | undefined,
	segments: MotionSegmentIndex | undefined,
): Array<HTMLElement | undefined> | null {
	if (track.shapes) return null;
	const ids = trackLayerIds(track, groups);
	if (track.segments) {
		return segments ? segments.segments(ids, track.segments) : null;
	}
	return ids.map(resolveNode);
}

/**
 * Turns validated keyframe values into Anime.js properties. Every key is chosen here: nothing from the
 * composition is spread into the Anime.js options.
 */
function toAnimeProperties(values: Record<string, Array<number | string>>): Record<string, Array<number | string>> {
	const out: Record<string, Array<number | string>> = {};
	for (const key of ["opacity", "translateX", "translateY", "translateZ", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "rotateZ", "skewX", "skewY", "color", "backgroundColor", "borderColor", "clipPath"]) {
		if (values[key]) out[key] = values[key]!;
	}
	if (values.letterSpacing) out.letterSpacing = values.letterSpacing.map(PX);
	const blur = values.blur, brightness = values.brightness;
	if (blur || brightness) {
		const length = Math.max(blur?.length ?? 0, brightness?.length ?? 0);
		out.filter = Array.from({ length }, (_, i) => [
			blur ? `blur(${blur[Math.min(i, blur.length - 1)]}px)` : "",
			brightness ? `brightness(${brightness[Math.min(i, brightness.length - 1)]})` : "",
		].filter(Boolean).join(" "));
	}
	return out;
}

/** Applies motion values (opacity, colors, filters, clipping and transforms) to a node without animating. */
export function applyMotionValues(
	node: HTMLElement,
	values: Record<string, number | string>,
	options: { appendTransform?: boolean } = {},
): void {
	if (values.opacity !== undefined) node.style.opacity = String(values.opacity);
	if (values.color !== undefined) node.style.color = String(values.color);
	if (values.backgroundColor !== undefined) node.style.backgroundColor = String(values.backgroundColor);
	if (values.borderColor !== undefined) node.style.borderColor = String(values.borderColor);
	if (values.letterSpacing !== undefined) node.style.letterSpacing = PX(values.letterSpacing);
	if (values.clipPath !== undefined) node.style.clipPath = String(values.clipPath);
	if (values.blur !== undefined || values.brightness !== undefined) {
		node.style.filter = [values.blur !== undefined ? `blur(${values.blur}px)` : "", values.brightness !== undefined ? `brightness(${values.brightness})` : ""].filter(Boolean).join(" ");
	}
	// Same order as the v1 runtime (translate, scale, rotate), then the v2 transforms.
	const transforms = [
		values.translateX !== undefined ? `translateX(${PX(values.translateX)})` : "",
		values.translateY !== undefined ? `translateY(${PX(values.translateY)})` : "",
		values.translateZ !== undefined ? `translateZ(${PX(values.translateZ)})` : "",
		values.scale !== undefined ? `scale(${values.scale})` : "",
		values.scaleX !== undefined ? `scaleX(${values.scaleX})` : "",
		values.scaleY !== undefined ? `scaleY(${values.scaleY})` : "",
		values.rotate !== undefined ? `rotate(${DEG(values.rotate)})` : "",
		values.rotateX !== undefined ? `rotateX(${DEG(values.rotateX)})` : "",
		values.rotateY !== undefined ? `rotateY(${DEG(values.rotateY)})` : "",
		values.rotateZ !== undefined ? `rotateZ(${DEG(values.rotateZ)})` : "",
		values.skewX !== undefined ? `skewX(${DEG(values.skewX)})` : "",
		values.skewY !== undefined ? `skewY(${DEG(values.skewY)})` : "",
	].filter(Boolean);
	if (!transforms.length) return;
	// Death screen elements keep their anchor transform, so the motion transform is appended there.
	node.style.transform = options.appendTransform ? `${node.style.transform} ${transforms.join(" ")}`.trim() : transforms.join(" ");
}

/** Puts every track target in the first value of its tracks, before any animation starts. */
export function applyMotionInitialStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): void {
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const initialValues = new Map<HTMLElement, Record<string, number | string>>();
	const scrambleIndices = new Map<HTMLElement, number>();
	const ordered = [...tracks].sort((a, b) => resolveTrackStart(a, composition?.labels) - resolveTrackStart(b, composition?.labels));
	for (const track of ordered) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets) continue;
		targets.forEach((node, index) => {
			if (!node) return;
			const values = initialValues.get(node) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (!(key in values) && list.length) {
					values[key] = list[0]!;
					if (key === "scramble" && track.segments) scrambleIndices.set(node, index);
				}
			}
			initialValues.set(node, values);
		});
	}
	for (const [node, values] of initialValues) {
		applyMotionValues(node, values, options);
		if (typeof values.scramble === "number") {
			applyScrambleValue(node, scrambleIndices.get(node) ?? 0, values.scramble);
		}
	}
}

/** Puts every track target in the last value of its tracks (reduced motion, already-covered screens). */
export function applyMotionFinalStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): void {
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const end = (t: MotionTrack) => resolveTrackStart(t, composition?.labels) + t.duration;
	const finalValues = new Map<HTMLElement, Record<string, number | string>>();
	const scrambleIndices = new Map<HTMLElement, number>();
	for (const track of [...tracks].sort((a, b) => end(a) - end(b))) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets) continue;
		targets.forEach((node, index) => {
			if (!node) return;
			const values = finalValues.get(node) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (list.length) {
					values[key] = list[list.length - 1]!;
					if (key === "scramble" && track.segments) scrambleIndices.set(node, index);
				}
			}
			finalValues.set(node, values);
		});
	}
	for (const [node, values] of finalValues) {
		applyMotionValues(node, values, options);
		if (typeof values.scramble === "number") {
			applyScrambleValue(node, scrambleIndices.get(node) ?? 0, values.scramble);
		}
	}
}

/** One Anime.js animation of one track on one layer or segment: what the game plays and what the preview seeks. */
interface MotionTrackInstance {
	node: HTMLElement;
	properties: Record<string, Array<number | string>>;
	scramble?: { values: number[]; segmentIndex: number };
	/** Start and length in real milliseconds (already divided by the composition speed). */
	start: number;
	duration: number;
	ease: string | ((t: number) => number);
	loop?: number | true;
	alternate?: boolean;
}

/** Turns validated tracks into per-node animations: the game and the preview use this same list. */
function resolveTrackInstances(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { loop?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex },
): MotionTrackInstance[] {
	const instances: MotionTrackInstance[] = [];
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const speed = composition?.speed ?? 1;
	const intensity = composition?.intensity ?? 1;
	for (const track of tracks) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets || !targets.length) continue;
		const delays = computeStaggerDelays(track.stagger, targets.length);
		const bound = staggerUpperBound(track.stagger, targets.length);
		const start = resolveTrackStart(track, composition?.labels);
		const ease = toAnimeEase(track.ease);
		targets.forEach((node, index) => {
			if (!node) return;
			const resolved = resolveTrackValues(track, index, targets.length, intensity);
			const properties = toAnimeProperties(resolved);
			const scrambleValues = track.segments && Array.isArray(resolved.scramble)
				? resolved.scramble.filter((v): v is number => typeof v === "number")
				: undefined;
			const scramble = scrambleValues && scrambleValues.length >= 2
				? { values: scrambleValues, segmentIndex: index }
				: undefined;
			if (!Object.keys(properties).length && !scramble) return;
			const delay = start + Math.min(delays[index] ?? 0, bound);
			instances.push({
				node, properties, ...(scramble ? { scramble } : {}), start: delay / speed, duration: track.duration / speed, ease,
				...(options.loop
					? { loop: true as const, alternate: track.alternate ?? true }
					: track.loop ? { loop: track.loop, alternate: track.alternate ?? false } : {}),
			});
		});
	}
	return instances;
}

/**
 * Plays tracks with Anime.js. `loop` marks the ambient phase: its tracks repeat until they are cancelled.
 * Text segments play when `segments` is supplied; vector shapes are played by their own runner (block 5).
 */
export function playMotionTracks(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { loop?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): MotionAnimation[] {
	const animations: MotionAnimation[] = [];
	for (const item of resolveTrackInstances(resolveNode, tracks, options)) {
		if (Object.keys(item.properties).length) {
			animations.push(animate(item.node, {
				...item.properties,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
			}));
		}
		if (item.scramble) {
			ensureScrambleOriginal(item.node);
			const { values, segmentIndex } = item.scramble;
			const proxy = { s: values[0]! };
			const update = () => applyScrambleValue(item.node, segmentIndex, proxy.s);
			animations.push(animate(proxy, {
				s: values,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onUpdate: update,
				onRender: update,
				onComplete: update,
			}));
		}
	}
	return animations;
}

export type MotionPhaseName = "enter" | "ambient" | "exit";

/** Seekable playback of a whole composition, for editor previews (the game keeps playing phases live). */
export interface MotionPreviewController {
	/** Total preview length: entrance, then the ambient phase for a while, then the exit. */
	readonly duration: number;
	readonly phases: Record<MotionPhaseName, { start: number; end: number }>;
	readonly time: number;
	readonly playing: boolean;
	play(): void;
	pause(): void;
	/** Shows the frame at `ms` (clamped), keeping the current play state. */
	seek(ms: number): void;
	restart(): void;
	/** Plays from the start of a phase. */
	playPhase(phase: MotionPhaseName): void;
	onUpdate(listener: (time: number, playing: boolean) => void): () => void;
	dispose(): void;
}

export interface MotionPreviewOptions {
	appendTransform?: boolean;
	/** How long the ambient phase plays before the exit (at least one cycle of its longest track). */
	ambientMs?: number;
	/** CSS animations of the composition (its own @keyframes) follow the same clock. */
	cssRoot?: HTMLElement;
	/** Background scenes with their own clock (voxel cubes). */
	background?: { seek(time: number, paused?: boolean): void };
	/** Split text segments index for tracks targeting chars, words or lines. */
	segments?: MotionSegmentIndex;
	/** Called once the exit reached its end (the preview stays on the last frame). */
	onComplete?: () => void;
}

/**
 * One Anime.js timeline for the three phases, so the editor can play, pause, restart and scrub a composition.
 * It is built from the same track list as the game (resolveTrackInstances), so every frame matches the game.
 */
export function createMotionPreviewTimeline(
	resolveNode: MotionNodeResolver,
	composition: MotionComposition,
	options: MotionPreviewOptions = {},
): MotionPreviewController {
	const phases = splitMotionTimeline(composition.timeline || []);
	const speed = composition.speed ?? 1;
	const enterItems = resolveTrackInstances(resolveNode, phases.enter, { composition, segments: options.segments });
	const ambientItems = resolveTrackInstances(resolveNode, phases.ambient, { loop: true, composition, segments: options.segments });
	const exitItems = resolveTrackInstances(resolveNode, phases.exit, { composition, segments: options.segments });
	const itemsSpan = (items: MotionTrackInstance[]) =>
		Math.max(0, ...items.map((i) => i.start + i.duration * (typeof i.loop === "number" ? i.loop + 1 : 1)));
	const enterEnd = Math.max(getMotionPhaseDuration(phases.enter, composition.labels) / speed, itemsSpan(enterItems));
	const ambientLongest = Math.max(
		0,
		...phases.ambient.map((t) => (resolveTrackStart(t, composition.labels) + t.duration) / speed),
		...ambientItems.map((i) => i.start + i.duration),
	);
	const ambientMs = phases.ambient.length ? Math.max(options.ambientMs ?? 4000, ambientLongest) : Math.min(options.ambientMs ?? 1500, 1500);
	const exitStart = enterEnd + ambientMs;
	const exitEnd = exitStart + Math.max(getMotionPhaseDuration(phases.exit, composition.labels) / speed, itemsSpan(exitItems));
	const duration = Math.max(exitEnd, 1);
	const phaseRanges = { enter: { start: 0, end: enterEnd }, ambient: { start: enterEnd, end: exitStart }, exit: { start: exitStart, end: duration } };

	const listeners = new Set<(time: number, playing: boolean) => void>();
	let disposed = false;
	const notify = () => { if (!disposed) for (const l of listeners) l(timeline.currentTime, !timeline.paused); };
	const timeline: Timeline = createTimeline({
		autoplay: false,
		onUpdate: notify,
		onPause: notify,
		onComplete: () => { notify(); options.onComplete?.(); },
	});

	applyMotionInitialStates(resolveNode, phases.enter, { appendTransform: options.appendTransform, composition, segments: options.segments });
	const add = (items: MotionTrackInstance[], offset: number, window?: number) => {
		for (const item of items) {
			const loop = item.loop === true ? Math.max(0, Math.ceil((window ?? item.duration) / Math.max(1, item.duration)) - 1) : item.loop;
			if (Object.keys(item.properties).length) {
				timeline.add(item.node, {
					...item.properties,
					duration: item.duration,
					ease: item.ease,
					...(loop !== undefined ? { loop, alternate: item.alternate } : {}),
				}, offset + item.start);
			}
			if (item.scramble) {
				ensureScrambleOriginal(item.node);
				const { values, segmentIndex } = item.scramble;
				const proxy = { s: values[0]! };
				const update = () => applyScrambleValue(item.node, segmentIndex, proxy.s);
				timeline.add(proxy, {
					s: values,
					duration: item.duration,
					ease: item.ease,
					...(loop !== undefined ? { loop, alternate: item.alternate } : {}),
					onUpdate: update,
					onRender: update,
				}, offset + item.start);
			}
		}
	};
	add(enterItems, 0);
	add(ambientItems, enterEnd, ambientMs);
	add(exitItems, exitStart);
	// Keeps the timeline as long as the three phases even when a phase has no tracks.
	timeline.add({ duration: 1 }, duration - 1);

	// The composition's own CSS animations and the background scene follow the preview clock.
	const cssAnimations = () => (options.cssRoot?.getAnimations?.({ subtree: true }) ?? []).filter((a) => a instanceof CSSAnimation);
	const syncExternal = () => {
		const t = timeline.currentTime;
		for (const anim of cssAnimations()) {
			try { anim.currentTime = t; if (timeline.paused) anim.pause(); else anim.play(); } catch { /* finished or detached */ }
		}
		options.background?.seek(t, timeline.paused);
	};

	const controller: MotionPreviewController = {
		duration,
		phases: phaseRanges,
		get time() { return timeline.currentTime; },
		get playing() { return !timeline.paused && !timeline.completed; },
		play() {
			if (disposed) return;
			if (timeline.completed || timeline.currentTime >= duration) timeline.seek(0);
			timeline.play(); syncExternal(); notify();
		},
		pause() { if (disposed) return; timeline.pause(); syncExternal(); notify(); },
		seek(ms) {
			if (disposed) return;
			timeline.seek(Math.max(0, Math.min(duration, ms))); syncExternal(); notify();
		},
		restart() { if (disposed) return; timeline.seek(0); timeline.play(); syncExternal(); notify(); },
		playPhase(phase) { if (disposed) return; timeline.seek(phaseRanges[phase].start); timeline.play(); syncExternal(); notify(); },
		onUpdate(listener) { listeners.add(listener); return () => listeners.delete(listener); },
		dispose() {
			if (disposed) return;
			disposed = true; listeners.clear(); timeline.cancel();
		},
	};
	return controller;
}
