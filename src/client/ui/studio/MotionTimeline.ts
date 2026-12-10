import { animate } from "animejs/animation";
import { createTimeline, type Timeline } from "animejs/timeline";
import { createSpring, cubicBezier, eases, steps } from "animejs/easings";
import { createDrawable, createMotionPath, morphTo } from "animejs/svg";
import {
	findMotionShape,
	getMotionShapeDash,
	getMotionShapeOriginalGeometry,
	motionShapeNodes,
	rescopeMotionVectorIds,
	restoreMotionShapeGeometry,
} from "./MotionVector";
import {
	MOTION_EASE_NAMES,
	MOTION_LIMITS,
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
	type MotionTargetNode,
	type MotionTrack,
} from "./ViperMotion";

export type { MotionTargetNode };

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
	if (!tracks.length) return;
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
	const duration = getMotionPhaseSpan(resolveNode, tracks, { composition, segments: snapshotSegments });
	if (duration <= 0) return;
	snapshot.dataset.motionExit = "death";
	snapshot.inert = true;
	snapshot.setAttribute("aria-hidden", "true");
	snapshot.removeAttribute("aria-live");
	snapshot.style.pointerEvents = "none";
	rescopeMotionVectorIds(snapshot);
	snapshot.querySelectorAll("[id]:not([data-vm-paint])").forEach(n => n.removeAttribute("id"));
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
	readonly targetNode?: MotionTargetNode;
}

export type MotionNodeResolver = (targetId: string) => HTMLElement | undefined;

/** Composition-wide settings the track runner needs (groups, labels, speed, intensity). */
export type MotionPlaybackContext = Pick<MotionComposition, "layers" | "labels" | "speed" | "intensity"> & {
	durationMs?: number;
};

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

type DrawableTarget = ReturnType<typeof createDrawable>[number];
type MotionPathFn = ReturnType<typeof createMotionPath>["translateX"];
type MotionAnimePropValue = Array<number | string> | MotionPathFn;

const MORPHABLE_TAGS = new Set(["path", "polygon", "polyline"]);
const MORPH_SAMPLES = 240;
const drawableCache = new WeakMap<SVGGeometryElement, DrawableTarget>();
const morphCache = new WeakMap<SVGGeometryElement, Map<string, [string, string]>>();

function isSvgGeometry(node: MotionTargetNode): node is SVGGeometryElement {
	return typeof (node as SVGGeometryElement).getTotalLength === "function";
}

function safeTotalLength(el: SVGGeometryElement): number | null {
	try {
		if (typeof el.getTotalLength !== "function") return null;
		const length = el.getTotalLength();
		return Number.isFinite(length) && length > 0 ? length : null;
	} catch {
		return null;
	}
}

function parseDrawPair(value?: string): [number, number] {
	if (typeof value !== "string") return [0, 0];
	const parts = value.trim().split(/\s+/);
	const start = Number(parts[0]);
	const end = Number(parts[1]);
	return [Number.isFinite(start) ? start : 0, Number.isFinite(end) ? end : 0];
}

/** Draw replaces stroke-dasharray while it runs: once a dashed stroke is fully drawn, its own dash comes back. */
function settleDrawnDash(el: SVGGeometryElement, value: string | undefined): void {
	const dash = getMotionShapeDash(el);
	if (!dash) return;
	const [start, end] = parseDrawPair(value);
	if (start !== 0 || end !== 1) return;
	el.setAttribute("stroke-dasharray", dash);
	el.setAttribute("stroke-dashoffset", "0");
}

function getDrawable(el: SVGGeometryElement, initialValue?: string): DrawableTarget | null {
	const cached = drawableCache.get(el);
	if (cached) return cached;
	try {
		const [start, end] = parseDrawPair(initialValue);
		const drawable = createDrawable(el, start, end)[0];
		if (!drawable) return null;
		settleDrawnDash(el, initialValue);
		drawableCache.set(el, drawable);
		return drawable;
	} catch (err) {
		console.warn("[Motion] createDrawable falló:", err);
		return null;
	}
}

function resolveMorphValues(
	origin: SVGGeometryElement,
	layerNode: HTMLElement | undefined,
	to: string,
): { attr: "d" | "points"; values: [string, string] } | null {
	const originTag = origin.tagName.toLowerCase();
	if (!MORPHABLE_TAGS.has(originTag)) {
		console.warn(`[Motion] morph omitido: la figura origen <${originTag}> no admite morph.`);
		return null;
	}
	const attr: "d" | "points" = originTag === "path" ? "d" : "points";
	const cached = morphCache.get(origin)?.get(to);
	if (cached) return { attr, values: cached };

	const target = layerNode ? findMotionShape(layerNode, to) : undefined;
	if (!target) {
		console.warn(`[Motion] morph omitido: no se encontró la figura destino "${to}".`);
		return null;
	}
	const targetTag = target.tagName.toLowerCase();
	if (!MORPHABLE_TAGS.has(targetTag)) {
		console.warn(`[Motion] morph omitido: la figura destino <${targetTag}> no admite morph.`);
		return null;
	}
	const originLength = safeTotalLength(origin);
	const targetLength = safeTotalLength(target);
	if (originLength === null || targetLength === null) {
		console.warn(`[Motion] morph omitido hacia "${to}": geometría inválida o de longitud cero.`);
		return null;
	}
	// About 240 samples whatever the viewBox: corners stay sharp and the cost stays bounded.
	const precision = MORPH_SAMPLES / Math.max(originLength, targetLength);

	const savedOriginal = getMotionShapeOriginalGeometry(origin);
	const fallbackValue = savedOriginal ? savedOriginal.value : (origin.getAttribute(attr) ?? "");
	const restoreOrigin = () => {
		if (!restoreMotionShapeGeometry(origin)) {
			origin.setAttribute(attr, fallbackValue);
		}
	};

	try {
		const computed = morphTo(target, precision)(origin, 0, 1);
		restoreOrigin();
		if (!Array.isArray(computed) || typeof computed[0] !== "string" || typeof computed[1] !== "string") {
			console.warn(`[Motion] morph omitido hacia "${to}": morphTo no devolvió un par válido.`);
			return null;
		}
		const pair: [string, string] = [computed[0], computed[1]];
		let byTarget = morphCache.get(origin);
		if (!byTarget) {
			byTarget = new Map();
			morphCache.set(origin, byTarget);
		}
		byTarget.set(to, pair);
		return { attr, values: pair };
	} catch (err) {
		restoreOrigin();
		console.warn(`[Motion] morph falló hacia "${to}":`, err);
		return null;
	}
}

function sampleMotionPathPose(
	pathEl: SVGGeometryElement,
	atEnd: boolean,
): { translateX: number; translateY: number; rotate: number } | null {
	const totalLength = safeTotalLength(pathEl);
	if (totalLength === null) return null;
	try {
		const progress = atEnd ? totalLength : 0;
		const point = pathEl.getPointAtLength(progress);
		const p0 = pathEl.getPointAtLength(Math.max(0, Math.min(progress - 1, totalLength)));
		const p1 = pathEl.getPointAtLength(Math.max(0, Math.min(progress + 1, totalLength)));
		if (
			!Number.isFinite(point.x) || !Number.isFinite(point.y) ||
			!Number.isFinite(p0.x) || !Number.isFinite(p0.y) ||
			!Number.isFinite(p1.x) || !Number.isFinite(p1.y)
		) {
			return null;
		}
		const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
		return {
			translateX: point.x,
			translateY: point.y,
			rotate: Number.isFinite(angle) ? angle : 0,
		};
	} catch {
		return null;
	}
}

function resolveShapeLayerMap(
	resolveNode: MotionNodeResolver,
	track: MotionTrack,
	groups: Map<string, string[]> | undefined,
): Map<SVGGeometryElement, HTMLElement> | undefined {
	if (!track.shapes) return undefined;
	const map = new Map<SVGGeometryElement, HTMLElement>();
	for (const id of trackLayerIds(track, groups)) {
		const layerNode = resolveNode(id);
		if (!layerNode) continue;
		for (const shape of motionShapeNodes(layerNode, track.shapes)) {
			map.set(shape, layerNode);
		}
	}
	return map;
}

function resolveTrackTargets(
	resolveNode: MotionNodeResolver,
	track: MotionTrack,
	groups: Map<string, string[]> | undefined,
	segments: MotionSegmentIndex | undefined,
): Array<MotionTargetNode | undefined> | null {
	const ids = trackLayerIds(track, groups);
	if (track.shapes) {
		return ids.flatMap((id) => {
			const n = resolveNode(id);
			return n ? motionShapeNodes(n, track.shapes!) : [];
		});
	}
	if (track.segments) {
		return segments ? segments.segments(ids, track.segments) : null;
	}
	return ids.map(resolveNode);
}

/**
 * Turns validated keyframe values into Anime.js properties. Every key is chosen here: nothing from the
 * composition is spread into the Anime.js options.
 */
function toAnimeProperties(values: Record<string, Array<number | string>>): Record<string, MotionAnimePropValue> {
	const out: Record<string, MotionAnimePropValue> = {};
	for (const key of ["opacity", "translateX", "translateY", "translateZ", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "rotateZ", "skewX", "skewY", "color", "backgroundColor", "borderColor", "clipPath", "fill", "stroke", "strokeWidth", "strokeDashoffset"]) {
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

/** Applies motion values (opacity, colors, filters, clipping, SVG paint and transforms) to a node without animating. */
export function applyMotionValues(
	node: MotionTargetNode,
	values: Record<string, number | string>,
	options: { appendTransform?: boolean } = {},
): void {
	if (values.opacity !== undefined) node.style.opacity = String(values.opacity);
	if (values.color !== undefined) node.style.color = String(values.color);
	if (values.backgroundColor !== undefined) node.style.backgroundColor = String(values.backgroundColor);
	if (values.borderColor !== undefined) node.style.borderColor = String(values.borderColor);
	if (values.fill !== undefined) node.style.setProperty("fill", String(values.fill));
	if (values.stroke !== undefined) node.style.setProperty("stroke", String(values.stroke));
	if (values.strokeWidth !== undefined) node.style.setProperty("stroke-width", String(values.strokeWidth));
	if (values.strokeDashoffset !== undefined) node.style.setProperty("stroke-dashoffset", String(values.strokeDashoffset));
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
	const isSvg = typeof SVGElement !== "undefined" && node instanceof SVGElement;
	node.style.transform = options.appendTransform && !isSvg ? `${node.style.transform} ${transforms.join(" ")}`.trim() : transforms.join(" ");
}

/** Puts every track target in the first value of its tracks, before any animation starts. */
export function applyMotionInitialStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): void {
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const initialValues = new Map<MotionTargetNode, Record<string, number | string>>();
	const initialDraw = new Map<SVGGeometryElement, string>();
	const scrambleIndices = new Map<HTMLElement, number>();
	const ordered = [...tracks].sort((a, b) => resolveTrackStart(a, composition?.labels) - resolveTrackStart(b, composition?.labels));
	for (const track of ordered) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets) continue;
		const layerByShape = resolveShapeLayerMap(resolveNode, track, groups);
		targets.forEach((node, index) => {
			if (!node) return;
			const values = initialValues.get(node) || {};
			const trackFirst: Record<string, number | string> = {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (!list.length) continue;
				if (key === "draw") {
					if (track.shapes && isSvgGeometry(node) && typeof list[0] === "string" && !initialDraw.has(node)) {
						initialDraw.set(node, list[0]);
					}
					continue;
				}
				trackFirst[key] = list[0]!;
			}
			const mpRaw = track.shapes ? (track.properties?.motionPath as { shape?: unknown } | undefined) : undefined;
			if (mpRaw && typeof mpRaw === "object" && typeof mpRaw.shape === "string" && isSvgGeometry(node)) {
				const layerNode = layerByShape?.get(node);
				const pathEl = layerNode ? findMotionShape(layerNode, mpRaw.shape) : undefined;
				const pose = pathEl ? sampleMotionPathPose(pathEl, false) : null;
				if (pose) {
					trackFirst.translateX = pose.translateX;
					trackFirst.translateY = pose.translateY;
					trackFirst.rotate = pose.rotate;
				} else {
					console.warn(`[Motion] motionPath omitido en estado inicial: trazado "${mpRaw.shape}" inválido o de longitud cero.`);
				}
			}
			for (const [key, val] of Object.entries(trackFirst)) {
				if (!(key in values)) {
					values[key] = val;
					if (key === "scramble" && track.segments && node instanceof HTMLElement) scrambleIndices.set(node, index);
				}
			}
			initialValues.set(node, values);
		});
	}
	for (const [node, values] of initialValues) {
		applyMotionValues(node, values, options);
		if (typeof values.scramble === "number" && node instanceof HTMLElement) {
			applyScrambleValue(node, scrambleIndices.get(node) ?? 0, values.scramble);
		}
	}
	for (const [shape, value] of initialDraw) {
		const drawable = getDrawable(shape, value);
		drawable?.setAttribute("draw", value);
		settleDrawnDash(shape, value);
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
	const finalValues = new Map<MotionTargetNode, Record<string, number | string>>();
	const finalDraw = new Map<SVGGeometryElement, string>();
	const finalMorph = new Map<SVGGeometryElement, { attr: "d" | "points"; value: string }>();
	const scrambleIndices = new Map<HTMLElement, number>();
	for (const track of [...tracks].sort((a, b) => end(a) - end(b))) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets) continue;
		const layerByShape = resolveShapeLayerMap(resolveNode, track, groups);
		targets.forEach((node, index) => {
			if (!node) return;
			const values = finalValues.get(node) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (!list.length) continue;
				if (key === "draw") {
					const last = list[list.length - 1];
					if (track.shapes && isSvgGeometry(node) && typeof last === "string") {
						finalDraw.set(node, last);
					}
					continue;
				}
				values[key] = list[list.length - 1]!;
				if (key === "scramble" && track.segments && node instanceof HTMLElement) scrambleIndices.set(node, index);
			}
			if (track.shapes && isSvgGeometry(node)) {
				const layerNode = layerByShape?.get(node);
				const mpRaw = track.properties?.motionPath as { shape?: unknown } | undefined;
				if (mpRaw && typeof mpRaw === "object" && typeof mpRaw.shape === "string") {
					const pathEl = layerNode ? findMotionShape(layerNode, mpRaw.shape) : undefined;
					const pose = pathEl ? sampleMotionPathPose(pathEl, true) : null;
					if (pose) {
						values.translateX = pose.translateX;
						values.translateY = pose.translateY;
						values.rotate = pose.rotate;
					} else {
						console.warn(`[Motion] motionPath omitido en estado final: trazado "${mpRaw.shape}" inválido o de longitud cero.`);
					}
				}
				const morphRaw = track.properties?.morph as { to?: unknown } | undefined;
				if (morphRaw && typeof morphRaw === "object" && typeof morphRaw.to === "string") {
					const morphed = resolveMorphValues(node, layerNode, morphRaw.to);
					if (morphed) {
						finalMorph.set(node, { attr: morphed.attr, value: morphed.values[1] });
					}
				}
			}
			finalValues.set(node, values);
		});
	}
	for (const [node, values] of finalValues) {
		applyMotionValues(node, values, options);
		if (typeof values.scramble === "number" && node instanceof HTMLElement) {
			applyScrambleValue(node, scrambleIndices.get(node) ?? 0, values.scramble);
		}
	}
	for (const [shape, value] of finalDraw) {
		const drawable = getDrawable(shape, value);
		drawable?.setAttribute("draw", value);
		settleDrawnDash(shape, value);
	}
	for (const [shape, morph] of finalMorph) {
		shape.setAttribute(morph.attr, morph.value);
	}
}

/** One Anime.js animation of one track on one layer, segment or shape: what the game plays and what the preview seeks. */
interface MotionTrackInstance {
	node: MotionTargetNode;
	properties: Record<string, MotionAnimePropValue>;
	draw?: string[];
	drawTarget?: DrawableTarget;
	scramble?: { values: number[]; segmentIndex: number };
	/** Start and length in real milliseconds (already divided by the composition speed). */
	start: number;
	duration: number;
	ease: string | ((t: number) => number);
	loop?: number | true;
	alternate?: boolean;
}

function contractSegmentCount(content: string | undefined, kind: MotionSegmentKind): number {
	const text = content ?? "";
	if (kind === "chars") {
		const filled = text.replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "x".repeat(MOTION_LIMITS.variableLength));
		return Array.from(filled.replace(/\s+/g, "")).length;
	}
	if (kind === "words") {
		return Math.max(1, text.trim().split(/\s+/).length + (text.match(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)?.length ?? 0) * 2);
	}
	return 12;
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
	const layerById = composition?.layers ? new Map(composition.layers.map((l) => [l.id, l])) : undefined;
	const speed = composition?.speed ?? 1;
	const intensity = composition?.intensity ?? 1;
	const maxEnd = Math.min(composition?.durationMs ?? MOTION_LIMITS.durationMs, MOTION_LIMITS.durationMs, MOTION_LIMITS.durationMs * speed);
	for (const track of tracks) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets || !targets.length) continue;
		const layerByShape = resolveShapeLayerMap(resolveNode, track, groups);
		const delays = computeStaggerDelays(track.stagger, targets.length);
		let boundCount = targets.length;
		if (track.segments) {
			const cap = Math.min(targets.length, MOTION_LIMITS.segmentsPerLayer);
			if (layerById) {
				const layerIds = trackLayerIds(track, groups);
				const validatedCount = layerIds.reduce((n, id) => n + contractSegmentCount(layerById.get(id)?.content, track.segments!), 0);
				boundCount = Math.min(cap, validatedCount);
			} else {
				boundCount = cap;
			}
		}
		const start = resolveTrackStart(track, composition?.labels);
		const cycles = options.loop ? 1 : (track.loop ?? 0) + 1;
		const maxDelayByEnd = Math.max(0, maxEnd - start - track.duration * cycles);
		const bound = Math.min(staggerUpperBound(track.stagger, boundCount), maxDelayByEnd);
		const ease = toAnimeEase(track.ease);
		targets.forEach((node, index) => {
			if (!node) return;
			const resolved = resolveTrackValues(track, index, targets.length, intensity);
			const properties = toAnimeProperties(resolved);
			let draw: string[] | undefined;
			let drawTarget: DrawableTarget | undefined;
			if (track.shapes && isSvgGeometry(node)) {
				const layerNode = layerByShape?.get(node);
				const drawValues = Array.isArray(resolved.draw)
					? resolved.draw.filter((v): v is string => typeof v === "string")
					: undefined;
				if (drawValues && drawValues.length >= 2) {
					const drawable = getDrawable(node, drawValues[0]);
					if (drawable) {
						draw = drawValues;
						drawTarget = drawable;
					}
				}
				const morphRaw = track.properties?.morph as { to?: unknown } | undefined;
				if (morphRaw && typeof morphRaw === "object" && typeof morphRaw.to === "string") {
					const morphed = resolveMorphValues(node, layerNode, morphRaw.to);
					if (morphed) {
						properties[morphed.attr] = morphed.values;
					}
				}
				const mpRaw = track.properties?.motionPath as { shape?: unknown } | undefined;
				if (mpRaw && typeof mpRaw === "object" && typeof mpRaw.shape === "string") {
					const pathEl = layerNode ? findMotionShape(layerNode, mpRaw.shape) : undefined;
					if (!pathEl || safeTotalLength(pathEl) === null) {
						console.warn(`[Motion] motionPath omitido: trazado "${mpRaw.shape}" inválido o de longitud cero.`);
					} else {
						try {
							const mp = createMotionPath(pathEl);
							if (mp) {
								properties.translateX = mp.translateX;
								properties.translateY = mp.translateY;
								properties.rotate = mp.rotate;
							}
						} catch (err) {
							console.warn(`[Motion] motionPath falló sobre "${mpRaw.shape}":`, err);
						}
					}
				}
			}
			const scrambleValues = track.segments && Array.isArray(resolved.scramble)
				? resolved.scramble.filter((v): v is number => typeof v === "number")
				: undefined;
			const scramble = scrambleValues && scrambleValues.length >= 2
				? { values: scrambleValues, segmentIndex: index }
				: undefined;
			if (!Object.keys(properties).length && !scramble && !drawTarget) return;
			const delay = start + Math.min(delays[index] ?? 0, bound);
			instances.push({
				node,
				properties,
				...(draw && drawTarget ? { draw, drawTarget } : {}),
				...(scramble ? { scramble } : {}),
				start: delay / speed,
				duration: track.duration / speed,
				ease,
				...(options.loop
					? { loop: true as const, alternate: track.alternate ?? true }
					: track.loop ? { loop: track.loop, alternate: track.alternate ?? false } : {}),
			});
		});
	}
	return instances;
}

/** Real end time (ms, after composition speed) of a phase, including stagger and numeric repetitions. */
export function getMotionPhaseSpan(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): number {
	if (!tracks.length) return 0;
	const speed = options.composition?.speed ?? 1;
	const items = resolveTrackInstances(resolveNode, tracks, options);
	const itemsSpan = Math.max(
		0,
		...items.map((i) => i.start + i.duration * (typeof i.loop === "number" ? i.loop + 1 : 1)),
	);
	return Math.max(getMotionPhaseDuration(tracks, options.composition?.labels) / speed, itemsSpan);
}

/**
 * Plays tracks with Anime.js. `loop` marks the ambient phase: its tracks repeat until they are cancelled.
 * `offset` (ms) delays the start of the phase so it does not overwrite active entrance tweens on the same property.
 * Text segments play when `segments` is supplied; vector shapes play when `track.shapes` is present.
 */
export function playMotionTracks(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { loop?: boolean; offset?: number; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): MotionAnimation[] {
	const items = resolveTrackInstances(resolveNode, tracks, options);
	if (!items.length) return [];
	const startItem = (item: MotionTrackInstance): MotionAnimation[] => {
		const started: MotionAnimation[] = [];
		if (Object.keys(item.properties).length) {
			const anim = animate(item.node, {
				...item.properties,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
			});
			started.push({ cancel: () => anim.cancel(), targetNode: item.node });
		}
		if (item.draw && item.drawTarget) {
			const shape = item.node as SVGGeometryElement;
			const last = item.draw[item.draw.length - 1];
			const anim = animate(item.drawTarget, {
				draw: item.draw,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onComplete: () => settleDrawnDash(shape, last),
			});
			started.push({ cancel: () => anim.cancel(), targetNode: item.node });
		}
		if (item.scramble && item.node instanceof HTMLElement) {
			const scrambleNode = item.node;
			ensureScrambleOriginal(scrambleNode);
			const { values, segmentIndex } = item.scramble;
			const proxy = { s: values[0]! };
			const update = () => applyScrambleValue(scrambleNode, segmentIndex, proxy.s);
			const anim = animate(proxy, {
				s: values,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onUpdate: update,
				onRender: update,
				onComplete: update,
			});
			started.push({ cancel: () => anim.cancel(), targetNode: item.node });
		}
		return started;
	};
	const offset = Math.max(0, options.offset ?? 0);
	if (offset <= 0) {
		return items.flatMap(startItem);
	}
	// Defer creation until `offset` elapses: Anime.js v4 replace-composition subtracts `delay` from
	// start time and would immediately override active entrance tweens on the same property.
	const entries = items.map((item) => ({
		item,
		wasConnected: item.node.isConnected === true,
		cancelled: false,
		active: [] as MotionAnimation[],
	}));
	let pending = entries.length;
	const timer = setTimeout(() => {
		for (const entry of entries) {
			if (entry.cancelled) continue;
			if (entry.wasConnected && !entry.item.node.isConnected) continue;
			entry.active = startItem(entry.item);
		}
	}, offset);
	return entries.map((entry) => ({
		targetNode: entry.item.node,
		cancel() {
			if (entry.cancelled) return;
			entry.cancelled = true;
			if (--pending <= 0) clearTimeout(timer);
			for (const a of entry.active) a.cancel();
			entry.active = [];
		},
	}));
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
	const enterEnd = getMotionPhaseSpan(resolveNode, phases.enter, { composition, segments: options.segments });
	const ambientLongest = Math.max(
		0,
		...phases.ambient.map((t) => (resolveTrackStart(t, composition.labels) + t.duration) / speed),
		...ambientItems.map((i) => i.start + i.duration),
	);
	const ambientMs = phases.ambient.length ? Math.max(options.ambientMs ?? 4000, ambientLongest) : Math.min(options.ambientMs ?? 1500, 1500);
	const exitStart = enterEnd + ambientMs;
	const exitEnd = exitStart + getMotionPhaseSpan(resolveNode, phases.exit, { composition, segments: options.segments });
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

	for (const item of [...enterItems, ...ambientItems, ...exitItems]) {
		if (isSvgGeometry(item.node) && ("d" in item.properties || "points" in item.properties)) {
			restoreMotionShapeGeometry(item.node);
		}
	}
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
			if (item.draw && item.drawTarget) {
				const shape = item.node as SVGGeometryElement;
				const last = item.draw[item.draw.length - 1];
				const settle = (self: { progress: number }) => { if (self.progress >= 1) settleDrawnDash(shape, last); };
				timeline.add(item.drawTarget, {
					draw: item.draw,
					duration: item.duration,
					ease: item.ease,
					...(loop !== undefined ? { loop, alternate: item.alternate } : {}),
					onUpdate: settle,
					onRender: settle,
				}, offset + item.start);
			}
			if (item.scramble && item.node instanceof HTMLElement) {
				const scrambleNode = item.node;
				ensureScrambleOriginal(scrambleNode);
				const { values, segmentIndex } = item.scramble;
				const proxy = { s: values[0]! };
				const update = () => applyScrambleValue(scrambleNode, segmentIndex, proxy.s);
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
