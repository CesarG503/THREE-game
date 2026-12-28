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
	setMotionRadialValues,
	setMotionRadialInstanceValues,
	type MotionRadialAnimatedProperty,
	type MotionRadialInstanceProperty,
} from "./MotionVector";
import {
	MOTION_EASE_NAMES,
	MOTION_LIMITS,
	computeStaggerDelays,
	contractShapeCount,
	getMotionPhaseDuration,
	motionGroups,
	planShapeMorphs,
	resolveTrackStart,
	resolveTrackValues,
	splitMotionTimeline,
	staggerUpperBound,
	trackLayerIds,
	validateMotionCss,
	type MotionComposition,
	type MotionEase,
	type MotionLayer,
	type MotionMorphTransition,
	type MotionSegmentIndex,
	type MotionSegmentKind,
	type MotionTargetNode,
	type MotionTrack,
	type MotionTrackPhase,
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
export function playMotionExitSnapshot(snapshot: HTMLElement, composition: MotionComposition, anchor?: HTMLElement, hooks?: { onMount?: () => void; onCleanup?: () => void }): void {
	cancelMotionExitSnapshots();
	const tracks = splitMotionTimeline(composition.timeline).exit;
	if (!tracks.length) { hooks?.onCleanup?.(); return; }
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
		updateInPlace() { return false; },
		revert() {},
	};
	const duration = getMotionPhaseSpan(resolveNode, tracks, { composition, segments: snapshotSegments });
	if (duration <= 0) { hooks?.onCleanup?.(); return; }
	snapshot.dataset.motionExit = "death";
	snapshot.inert = true;
	snapshot.setAttribute("aria-hidden", "true");
	snapshot.removeAttribute("aria-live");
	snapshot.style.pointerEvents = "none";
	const interactionStyle = document.createElement("style");
	interactionStyle.textContent = '[data-motion-exit="death"], [data-motion-exit="death"] * { pointer-events: none !important; }';
	snapshot.appendChild(interactionStyle);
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
	try { hooks?.onMount?.(); }
	catch (error) { console.warn("[Viper Motion] No se pudo iniciar la salida espacial:", error); hooks?.onCleanup?.(); }
	const animations = playMotionTracks(resolveNode, tracks, { composition, segments: snapshotSegments });
	// Every composition eventually reveals the live game, even if its own exit leaves a layer opaque.
	const reveal = snapshot.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: "forwards" });
	let done = false;
	const cleanup = () => {
		if (done) return; done = true;
		clearTimeout(timer); animations.forEach(a => a.cancel()); reveal.cancel(); hooks?.onCleanup?.(); snapshot.remove(); exitSnapshots.delete(cleanup);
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

/** Composition-wide settings the track runner needs (groups, labels, speed, intensity, timeline). */
export type MotionPlaybackContext = Pick<MotionComposition, "layers" | "labels" | "speed" | "intensity"> & {
	durationMs?: number;
	timeline?: MotionTrack[];
};

const EASE_NAMES = new Set(MOTION_EASE_NAMES);

/** Builds the Anime.js easing from a validated ease. A spring keeps the track's duration (its curve, not its own length). */
export function toAnimeEase(ease: MotionEase | undefined): string | ((t: number) => number) {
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
type MotionTimedKeyframe = { to: number | string; duration: number; ease?: string | ((t: number) => number) };
type MotionAnimePropValue = Array<number | string | MotionTimedKeyframe> | MotionPathFn;

interface ShapeMorphCacheEntry {
	signature: string;
	pairs: Map<number, [string, string] | null>;
}

interface ShapeLayerRef {
	layerId: string;
	layerNode: HTMLElement;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const MORPHABLE_TAGS = new Set(["path", "polygon", "polyline"]);
const MORPH_SAMPLES = 240;
const DRAWABLE_PATH_LENGTH = 1000;
const RADIAL_PROPERTIES: MotionRadialAnimatedProperty[] = ["radialRadius", "radialRotation", "radialOrientation", "radialScale", "radialPhase"];
const RADIAL_INSTANCE_PROPERTIES: MotionRadialInstanceProperty[] = ["radialInstanceRotation", "radialInstanceScale", "radialInstanceOffset"];
const drawableCache = new WeakMap<SVGGeometryElement, DrawableTarget>();
const morphCache = new WeakMap<SVGGeometryElement, ShapeMorphCacheEntry>();

function endsAtFirst(loop: number | true | undefined, alternate: boolean | undefined): boolean {
	return typeof loop === "number" && Boolean(alternate) && (loop + 1) % 2 === 0;
}

function effectiveFinalValue<T>(list: readonly T[], loop: number | true | undefined, alternate: boolean | undefined): T | undefined {
	if (!list.length) return undefined;
	return endsAtFirst(loop, alternate) ? list[0] : list[list.length - 1];
}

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

/** Draw replaces stroke-dasharray while it runs: once a dashed stroke is fully drawn, its own dash comes back scaled to pathLength=1000. */
function settleDrawnDash(el: SVGGeometryElement, value: string | undefined): void {
	const dash = getMotionShapeDash(el);
	if (!dash) return;
	const [start, end] = parseDrawPair(value);
	if (start !== 0 || end !== 1) return;
	const totalLength = safeTotalLength(el);
	if (totalLength === null) {
		el.removeAttribute("stroke-dasharray");
		el.setAttribute("stroke-dashoffset", "0");
		return;
	}
	const scale = DRAWABLE_PATH_LENGTH / totalLength;
	const rawNums = dash.trim().split(/\s+/).map(Number);
	if (!rawNums.length || rawNums.some((n) => !Number.isFinite(n) || n < 0)) {
		el.removeAttribute("stroke-dasharray");
		el.setAttribute("stroke-dashoffset", "0");
		return;
	}
	const normalized: string[] = [];
	for (const n of rawNums) {
		const scaled = Math.round(n * scale * 1e4) / 1e4;
		if (!Number.isFinite(scaled) || scaled < 0) {
			el.removeAttribute("stroke-dasharray");
			el.setAttribute("stroke-dashoffset", "0");
			return;
		}
		normalized.push(String(scaled));
	}
	el.setAttribute("stroke-dasharray", normalized.join(" "));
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

function countMorphPoints(geom: string, attr: "d" | "points"): number {
	const trimmed = geom.trim();
	if (!trimmed) return 0;
	if (attr === "points") {
		return trimmed.split(/\s+/).length;
	}
	const nums = trimmed.match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
	return nums ? Math.ceil(nums.length / 2) : 0;
}

function findOwnerSvg(el: SVGGeometryElement): Element | null {
	if (el.ownerSVGElement) return el.ownerSVGElement;
	if (typeof el.closest === "function") {
		const found = el.closest("svg");
		if (found) return found;
	}
	let cur: Node | null = el.parentNode;
	while (cur) {
		if (cur.nodeType === 1 && (cur as Element).tagName.toLowerCase() === "svg") return cur as Element;
		cur = cur.parentNode;
	}
	return null;
}

function sampleMorphPair(
	origin: SVGGeometryElement,
	originTag: string,
	attr: "d" | "points",
	sourceGeom: string,
	layerNode: HTMLElement | undefined,
	to: string,
): [string, string] | null {
	if (!sourceGeom) {
		console.warn(`[Motion] morph omitido hacia "${to}": geometría de origen vacía.`);
		return null;
	}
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
	const doc = origin.ownerDocument ?? (typeof document !== "undefined" ? document : null);
	if (!doc || typeof doc.createElementNS !== "function") {
		console.warn(`[Motion] morph omitido hacia "${to}": documento no disponible para crear la sonda.`);
		return null;
	}

	const svg = findOwnerSvg(origin) ?? findOwnerSvg(target);
	const probe = doc.createElementNS(SVG_NS, originTag) as SVGGeometryElement;
	probe.setAttribute(attr, sourceGeom);
	probe.setAttribute("visibility", "hidden");

	let targetProbe: SVGGeometryElement | null = null;
	const targetOrig = getMotionShapeOriginalGeometry(target);
	const targetAttr: "d" | "points" = targetTag === "path" ? "d" : "points";
	if (targetOrig && (target === origin || target.getAttribute(targetAttr) !== targetOrig.value)) {
		targetProbe = doc.createElementNS(SVG_NS, targetTag) as SVGGeometryElement;
		targetProbe.setAttribute(targetAttr, targetOrig.value);
		targetProbe.setAttribute("visibility", "hidden");
	}
	const targetForSample = targetProbe ?? target;

	if (svg) {
		svg.appendChild(probe);
		if (targetProbe) svg.appendChild(targetProbe);
	}
	try {
		const probeLength = safeTotalLength(probe);
		const targetLength = safeTotalLength(targetForSample);
		if (probeLength === null || targetLength === null) {
			console.warn(`[Motion] morph omitido hacia "${to}": geometría inválida o de longitud cero.`);
			return null;
		}
		// Bounded to ~240 samples whatever the viewBox: corners stay sharp and the cost stays bounded.
		const precision = MORPH_SAMPLES / Math.max(probeLength, targetLength);
		if (!Number.isFinite(precision) || precision <= 0) {
			console.warn(`[Motion] morph omitido hacia "${to}": precisión de muestreo inválida.`);
			return null;
		}
		const computed = morphTo(targetForSample, precision)(probe, 0, [probe]);
		if (!Array.isArray(computed) || typeof computed[0] !== "string" || typeof computed[1] !== "string") {
			console.warn(`[Motion] morph omitido hacia "${to}": morphTo no devolvió un par válido.`);
			return null;
		}
		const [v1, v2] = computed;
		const p1 = countMorphPoints(v1, attr);
		const p2 = countMorphPoints(v2, attr);
		if (
			p1 === 0 || p2 === 0 ||
			p1 > MORPH_SAMPLES + 2 || p2 > MORPH_SAMPLES + 2 ||
			/NaN|Infinity/i.test(v1) || /NaN|Infinity/i.test(v2)
		) {
			console.warn(`[Motion] morph descartado hacia "${to}": muestras fuera de límite (${p1}, ${p2}; máximo ${MORPH_SAMPLES + 2}).`);
			return null;
		}
		return [v1, v2];
	} catch (err) {
		console.warn(`[Motion] morph falló hacia "${to}":`, err);
		return null;
	} finally {
		if (probe.parentNode) probe.parentNode.removeChild(probe);
		if (targetProbe?.parentNode) targetProbe.parentNode.removeChild(targetProbe);
	}
}

function matchMorphTransitionIndex(
	plan: readonly MotionMorphTransition[],
	track: MotionTrack,
	to: string,
	labels: Record<string, number> | undefined,
	used: Set<number>,
): number {
	const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
	const start = resolveTrackStart(track, labels);
	for (const item of plan) {
		if (!used.has(item.index) && item.phase === phase && item.start === start && item.to === to) {
			used.add(item.index);
			return item.index;
		}
	}
	return -1;
}

function resolveMorphValues(
	origin: SVGGeometryElement,
	layerRef: ShapeLayerRef | undefined,
	track: MotionTrack,
	to: string,
	composition: MotionPlaybackContext | undefined,
	fallbackTracks: MotionTrack[],
	usedTransitions: Map<SVGGeometryElement, Set<number>>,
): { attr: "d" | "points"; values: [string, string] } | null {
	const originTag = origin.tagName.toLowerCase();
	if (!MORPHABLE_TAGS.has(originTag)) {
		console.warn(`[Motion] morph omitido: la figura origen <${originTag}> no admite morph.`);
		return null;
	}
	const attr: "d" | "points" = originTag === "path" ? "d" : "points";
	const shapeId = origin.getAttribute("data-vm-shape") ?? origin.dataset?.vmShape ?? "";
	const layerId = layerRef?.layerId ?? "";
	const planSource = {
		layers: composition?.layers,
		labels: composition?.labels,
		timeline: composition?.timeline ?? fallbackTracks,
	};
	let plan = layerId && shapeId ? planShapeMorphs(planSource, layerId, shapeId) : [];
	let used = usedTransitions.get(origin);
	if (!used) {
		used = new Set<number>();
		usedTransitions.set(origin, used);
	}
	let transitionIndex = matchMorphTransitionIndex(plan, track, to, composition?.labels, used);
	if (transitionIndex < 0) {
		const phase: MotionTrackPhase = track.phase === "ambient" || track.phase === "exit" ? track.phase : "enter";
		const start = resolveTrackStart(track, composition?.labels);
		plan = [{ index: 0, phase, start, from: "original", to, endsAtFrom: false }];
		transitionIndex = 0;
	}

	const signature = plan.map((t) => `${t.phase}:${t.start}:${t.to}:${t.endsAtFrom ? 1 : 0}`).join("|");
	let cacheEntry = morphCache.get(origin);
	if (!cacheEntry || cacheEntry.signature !== signature) {
		cacheEntry = { signature, pairs: new Map() };
		morphCache.set(origin, cacheEntry);
	}

	if (cacheEntry.pairs.has(transitionIndex)) {
		const cached = cacheEntry.pairs.get(transitionIndex);
		return cached ? { attr, values: cached } : null;
	}

	const savedOriginal = getMotionShapeOriginalGeometry(origin);
	let currentGeom = savedOriginal ? savedOriginal.value : (origin.getAttribute(attr) ?? "");

	for (let i = 0; i <= transitionIndex; i++) {
		if (cacheEntry.pairs.has(i)) {
			const prev = cacheEntry.pairs.get(i);
			if (prev) currentGeom = plan[i]!.endsAtFrom ? prev[0] : prev[1];
			continue;
		}
		const step = plan[i]!;
		const pair = sampleMorphPair(origin, originTag, attr, currentGeom, layerRef?.layerNode, step.to);
		cacheEntry.pairs.set(i, pair);
		// A counted alternate loop (even passes) brings the shape back: the next morph starts from there.
		if (pair) currentGeom = step.endsAtFrom ? pair[0] : pair[1];
	}

	const result = cacheEntry.pairs.get(transitionIndex) ?? null;
	return result ? { attr, values: result } : null;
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
): Map<SVGGeometryElement, ShapeLayerRef> | undefined {
	if (!track.shapes) return undefined;
	const map = new Map<SVGGeometryElement, ShapeLayerRef>();
	for (const layerId of trackLayerIds(track, groups)) {
		const layerNode = resolveNode(layerId);
		if (!layerNode) continue;
		for (const shape of motionShapeNodes(layerNode, track.shapes)) {
			map.set(shape, { layerId, layerNode });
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
/** Converts exact offsets to Anime.js per-property tweens. Untimed v2/v1 arrays keep their old semantics. */
export function timedMotionValues(values: Array<number | string>, times: number[] | undefined, speed = 1, segmentEases?: Array<MotionEase | null>): MotionAnimePropValue {
	if (!times || times.length !== values.length) return values;
	return values.map((value, index) => ({ to: value, duration: index === 0 ? 0 : (times[index]! - times[index - 1]!) / speed,
		...(index > 0 && segmentEases?.[index - 1] != null ? { ease: toAnimeEase(segmentEases[index - 1]!) } : {}) }));
}

function toAnimeProperties(values: Record<string, Array<number | string>>, track: MotionTrack, speed: number): Record<string, MotionAnimePropValue> {
	const out: Record<string, MotionAnimePropValue> = {};
	for (const key of ["opacity", "translateX", "translateY", "translateZ", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "rotateZ", "skewX", "skewY", "color", "backgroundColor", "borderColor", "clipPath", "fill", "stroke", "strokeWidth", "strokeDashoffset"]) {
		if (values[key]) out[key] = timedMotionValues(values[key]!, track.keyframeTimes?.[key], speed, track.segmentEases?.[key]);
	}
	if (values.letterSpacing) out.letterSpacing = timedMotionValues(values.letterSpacing.map(PX), track.keyframeTimes?.letterSpacing, speed, track.segmentEases?.letterSpacing);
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
				const layerNode = layerByShape?.get(node)?.layerNode;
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
		const radialValues = Object.fromEntries(RADIAL_PROPERTIES.filter(key => typeof values[key] === "number").map(key => [key, values[key] as number])) as Partial<Record<MotionRadialAnimatedProperty, number>>;
		if (Object.keys(radialValues).length) setMotionRadialValues(node, radialValues);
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

/** Puts every track target in the effective final value of its tracks (reduced motion, already-covered screens). */
export function applyMotionFinalStates(
	resolveNode: MotionNodeResolver,
	tracks: MotionTrack[],
	options: { appendTransform?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex } = {},
): void {
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const end = (t: MotionTrack) => resolveTrackStart(t, composition?.labels) + t.duration * ((t.loop ?? 0) + 1);
	const finalValues = new Map<MotionTargetNode, Record<string, number | string>>();
	const finalDraw = new Map<SVGGeometryElement, string>();
	const finalMorph = new Map<SVGGeometryElement, { attr: "d" | "points"; value: string }>();
	const scrambleIndices = new Map<HTMLElement, number>();
	const usedMorphTransitions = new Map<SVGGeometryElement, Set<number>>();
	for (const track of [...tracks].sort((a, b) => end(a) - end(b))) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets) continue;
		const layerByShape = resolveShapeLayerMap(resolveNode, track, groups);
		targets.forEach((node, index) => {
			if (!node) return;
			const values = finalValues.get(node) || {};
			for (const [key, list] of Object.entries(resolveTrackValues(track, index, targets.length, composition?.intensity ?? 1))) {
				if (!list.length) continue;
				const effective = effectiveFinalValue(list, track.loop, track.alternate);
				if (effective === undefined) continue;
				if (key === "draw") {
					if (track.shapes && isSvgGeometry(node) && typeof effective === "string") {
						finalDraw.set(node, effective);
					}
					continue;
				}
				values[key] = effective;
				if (key === "scramble" && track.segments && node instanceof HTMLElement) scrambleIndices.set(node, index);
			}
			if (track.shapes && isSvgGeometry(node)) {
				const layerRef = layerByShape?.get(node);
				const layerNode = layerRef?.layerNode;
				const mpRaw = track.properties?.motionPath as { shape?: unknown } | undefined;
				if (mpRaw && typeof mpRaw === "object" && typeof mpRaw.shape === "string") {
					const pathEl = layerNode ? findMotionShape(layerNode, mpRaw.shape) : undefined;
					const pose = pathEl ? sampleMotionPathPose(pathEl, !endsAtFirst(track.loop, track.alternate)) : null;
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
					const morphed = resolveMorphValues(node, layerRef, track, morphRaw.to, composition, tracks, usedMorphTransitions);
					if (morphed) {
						const effectiveMorph = effectiveFinalValue(morphed.values, track.loop, track.alternate);
						if (effectiveMorph !== undefined) {
							finalMorph.set(node, { attr: morphed.attr, value: effectiveMorph });
						}
					}
				}
			}
			finalValues.set(node, values);
		});
	}
	for (const [node, values] of finalValues) {
		applyMotionValues(node, values, options);
		const radialValues = Object.fromEntries(RADIAL_PROPERTIES.filter(key => typeof values[key] === "number").map(key => [key, values[key] as number])) as Partial<Record<MotionRadialAnimatedProperty, number>>;
		if (Object.keys(radialValues).length) setMotionRadialValues(node, radialValues);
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
	radial?: Partial<Record<MotionRadialAnimatedProperty, number[]>>;
	radialInstances?: Array<{ delay: number; properties: Partial<Record<MotionRadialInstanceProperty, number[]>> }>;
	keyframeTimes?: Record<string, number[]>;
	segmentEases?: Record<string, Array<MotionEase | null>>;
	speed: number;
	/** Start and length in real milliseconds (already divided by the composition speed). */
	start: number;
	duration: number;
	ease: string | ((t: number) => number);
	loop?: number | true;
	alternate?: boolean;
}

function addRadialInstanceTweens(timeline: Timeline, item: MotionTrackInstance, offset: number, loop?: number): void {
	for (let index = 0; index < (item.radialInstances?.length ?? 0); index++) {
		const instance = item.radialInstances![index]!;
		const proxy: Partial<Record<MotionRadialInstanceProperty, number>> = {};
		for (const [key, values] of Object.entries(instance.properties)) if (values?.length) proxy[key as MotionRadialInstanceProperty] = values[0]!;
		const update = () => setMotionRadialInstanceValues(item.node, index, proxy);
		timeline.add(proxy, {
			...Object.fromEntries(Object.entries(instance.properties).filter((entry): entry is [string, number[]] => Array.isArray(entry[1])).map(([key, values]) => [key, timedMotionValues(values, item.keyframeTimes?.[key], item.speed, item.segmentEases?.[key])])),
			duration: item.duration,
			ease: item.ease,
			...(loop !== undefined ? { loop, alternate: item.alternate } : {}),
			onUpdate: update,
			onRender: update,
		}, offset + item.start + instance.delay);
	}
}

function createRadialInstanceProxy(instance: NonNullable<MotionTrackInstance["radialInstances"]>[number]): Partial<Record<MotionRadialInstanceProperty, number>> {
	const proxy: Partial<Record<MotionRadialInstanceProperty, number>> = {};
	for (const [key, values] of Object.entries(instance.properties)) if (values?.length) proxy[key as MotionRadialInstanceProperty] = values[0]!;
	return proxy;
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
	options: { loop?: boolean; composition?: MotionPlaybackContext; segments?: MotionSegmentIndex; prepare?: boolean },
): MotionTrackInstance[] {
	const instances: MotionTrackInstance[] = [];
	const prepare = options.prepare ?? true;
	const composition = options.composition;
	const groups = composition ? motionGroups(composition) : undefined;
	const layerById = composition?.layers ? new Map(composition.layers.map((l) => [l.id, l])) : undefined;
	const speed = composition?.speed ?? 1;
	const intensity = composition?.intensity ?? 1;
	const maxEnd = Math.min(composition?.durationMs ?? MOTION_LIMITS.durationMs, MOTION_LIMITS.durationMs, MOTION_LIMITS.durationMs * speed);
	const usedMorphTransitions = new Map<SVGGeometryElement, Set<number>>();
	for (const track of tracks) {
		const targets = resolveTrackTargets(resolveNode, track, groups, options.segments);
		if (!targets || !targets.length) continue;
		const layerByShape = prepare ? resolveShapeLayerMap(resolveNode, track, groups) : undefined;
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
		} else if (track.shapes) {
			if (layerById) {
				const layerIds = trackLayerIds(track, groups);
				const trackLayers = layerIds.map((id) => layerById.get(id)).filter((l): l is MotionLayer => Boolean(l));
				const validatedCount = contractShapeCount(trackLayers, track.shapes);
				boundCount = Math.min(targets.length, validatedCount);
			} else {
				boundCount = Math.min(targets.length, MOTION_LIMITS.targetsPerTrack);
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
			const properties = toAnimeProperties(resolved, track, speed);
			const radial = Object.fromEntries(RADIAL_PROPERTIES.flatMap((key) => Array.isArray(resolved[key]) ? [[key, resolved[key] as number[]]] : [])) as Partial<Record<MotionRadialAnimatedProperty, number[]>>;
			const layerId = "dataset" in node ? (node as HTMLElement).dataset.elementId : undefined;
			const radialGeometry = layerById?.get(layerId ?? "")?.geometry;
			const radialCount = radialGeometry?.kind === "radial" ? Math.min(MOTION_LIMITS.radialInstancesPerLayer, Math.max(0, Math.floor(radialGeometry.count))) : 0;
			const radialInstanceDelays = computeStaggerDelays(track.stagger, radialCount).map(delay => Math.min(delay, maxDelayByEnd));
			const radialInstances = Array.from({ length: radialCount }, (_, instanceIndex) => {
				const perInstance = resolveTrackValues(track, instanceIndex, Math.max(1, radialCount), intensity);
				const instanceProperties = Object.fromEntries(RADIAL_INSTANCE_PROPERTIES.flatMap(key => Array.isArray(perInstance[key]) ? [[key, perInstance[key] as number[]]] : [])) as Partial<Record<MotionRadialInstanceProperty, number[]>>;
				return { delay: (radialInstanceDelays[instanceIndex] ?? 0) / speed, properties: instanceProperties };
			}).filter(instance => Object.keys(instance.properties).length > 0);
			let draw: string[] | undefined;
			let drawTarget: DrawableTarget | undefined;
			let hasUnpreparedShapeProp = false;
			if (track.shapes && isSvgGeometry(node)) {
				const layerRef = layerByShape?.get(node);
				const layerNode = layerRef?.layerNode;
				const drawValues = Array.isArray(resolved.draw)
					? resolved.draw.filter((v): v is string => typeof v === "string")
					: undefined;
				if (drawValues && drawValues.length >= 2) {
					if (prepare) {
						const drawable = getDrawable(node, drawValues[0]);
						if (drawable) {
							draw = drawValues;
							drawTarget = drawable;
						}
					} else {
						hasUnpreparedShapeProp = true;
					}
				}
				const morphRaw = track.properties?.morph as { to?: unknown } | undefined;
				if (morphRaw && typeof morphRaw === "object" && typeof morphRaw.to === "string") {
					if (prepare) {
						const morphed = resolveMorphValues(node, layerRef, track, morphRaw.to, composition, tracks, usedMorphTransitions);
						if (morphed) {
							properties[morphed.attr] = morphed.values;
						}
					} else {
						hasUnpreparedShapeProp = true;
					}
				}
				const mpRaw = track.properties?.motionPath as { shape?: unknown } | undefined;
				if (mpRaw && typeof mpRaw === "object" && typeof mpRaw.shape === "string") {
					if (prepare) {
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
					} else {
						hasUnpreparedShapeProp = true;
					}
				}
			}
			const scrambleValues = track.segments && Array.isArray(resolved.scramble)
				? resolved.scramble.filter((v): v is number => typeof v === "number")
				: undefined;
			const scramble = scrambleValues && scrambleValues.length >= 2
				? { values: scrambleValues, segmentIndex: index }
				: undefined;
			for (const key of RADIAL_INSTANCE_PROPERTIES) delete properties[key];
			if (!Object.keys(properties).length && !scramble && !drawTarget && !hasUnpreparedShapeProp && !Object.keys(radial).length && !radialInstances.length) return;
			const delay = start + Math.min(delays[index] ?? 0, bound);
			instances.push({
				node,
				properties,
				keyframeTimes: track.keyframeTimes,
				segmentEases: track.segmentEases,
				speed,
				...(draw && drawTarget ? { draw, drawTarget } : {}),
				...(scramble ? { scramble } : {}),
				...(Object.keys(radial).length ? { radial } : {}),
				...(radialInstances.length ? { radialInstances } : {}),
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
	const items = resolveTrackInstances(resolveNode, tracks, { ...options, prepare: false });
	const itemsSpan = Math.max(
		0,
		...items.map((i) => i.start + Math.max(0, ...(i.radialInstances ?? []).map(instance => instance.delay)) + i.duration * (typeof i.loop === "number" ? i.loop + 1 : 1)),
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
		if (item.radial && Object.keys(item.radial).length) {
			const proxy: Record<string, number> = {};
			for (const [key, values] of Object.entries(item.radial)) if (values?.length) proxy[key] = values[0]!;
			const update = () => setMotionRadialValues(item.node, proxy);
			const anim = animate(proxy, {
				...Object.fromEntries(Object.entries(item.radial).filter((entry): entry is [string, number[]] => Array.isArray(entry[1])).map(([key, values]) => [key, timedMotionValues(values, item.keyframeTimes?.[key], item.speed, item.segmentEases?.[key])])),
				duration: item.duration, delay: item.start, ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onUpdate: update, onRender: update, onComplete: update,
			});
			started.push({ cancel: () => anim.cancel(), targetNode: item.node });
		}
		for (let index = 0; index < (item.radialInstances?.length ?? 0); index++) {
			const instance = item.radialInstances![index]!;
			const proxy = createRadialInstanceProxy(instance);
			const update = () => setMotionRadialInstanceValues(item.node, index, proxy);
			const anim = animate(proxy, {
				...Object.fromEntries(Object.entries(instance.properties).filter((entry): entry is [string, number[]] => Array.isArray(entry[1])).map(([key, values]) => [key, timedMotionValues(values, item.keyframeTimes?.[key], item.speed, item.segmentEases?.[key])])),
				duration: item.duration, delay: item.start + instance.delay, ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onUpdate: update, onRender: update, onComplete: update,
			});
			started.push({ cancel: () => anim.cancel(), targetNode: item.node });
		}
		if (item.draw && item.drawTarget) {
			const shape = item.node as SVGGeometryElement;
			const finalDraw = effectiveFinalValue(item.draw, item.loop, item.alternate);
			const anim = animate(item.drawTarget, {
				draw: item.draw,
				duration: item.duration,
				delay: item.start,
				ease: item.ease,
				...(item.loop !== undefined ? { loop: item.loop, alternate: item.alternate } : {}),
				onComplete: () => settleDrawnDash(shape, finalDraw),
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
	/** The entrance lasts at least this long (ms), e.g. until the last layer `life` instant, so it can be scrubbed. */
	minEnterMs?: number;
	/** CSS animations of the composition (its own @keyframes) follow the same clock. */
	cssRoot?: HTMLElement;
	/** Background scenes with their own clock (voxel cubes). */
	background?: { seek(time: number, paused?: boolean): void };
	/** Split text segments index for tracks targeting chars, words or lines. */
	segments?: MotionSegmentIndex;
	/** Adds renderer-owned animation targets to this composition's existing timeline. */
	extendTimeline?: (timeline: Timeline, composition: MotionComposition, phases: MotionPreviewController["phases"]) => MotionTimelineExtension | void;
	/** Called once the exit reached its end (the preview stays on the last frame). */
	onComplete?: () => void;
}

export interface MotionTimelineExtension {
	onUpdate?: () => void;
	dispose?: () => void;
	/** Optional bounded config update for an already-mounted creative preview. */
	updateConfig?: (config: MotionLayer["spatial"]) => void;
	/** Editor camera only; never serialized into the creative composition. */
	updateCamera?: (azimuth: number, elevation: number) => void;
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
	const enterEnd = Math.max(options.minEnterMs ?? 0, getMotionPhaseSpan(resolveNode, phases.enter, { composition, segments: options.segments }));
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
	let timelineExtension: MotionTimelineExtension | undefined;
	const notify = () => { if (!disposed) { timelineExtension?.onUpdate?.(); for (const l of listeners) l(timeline.currentTime, !timeline.paused); } };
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
				const finalDraw = effectiveFinalValue(item.draw, item.loop, item.alternate);
				const settle = (self: { progress: number }) => { if (self.progress >= 1) settleDrawnDash(shape, finalDraw); };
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
			if (item.radial && Object.keys(item.radial).length) {
				const proxy: Record<string, number> = {};
				for (const [key, values] of Object.entries(item.radial)) if (values?.length) proxy[key] = values[0]!;
				const update = () => setMotionRadialValues(item.node, proxy);
				timeline.add(proxy, {
					...Object.fromEntries(Object.entries(item.radial).filter((entry): entry is [string, number[]] => Array.isArray(entry[1])).map(([key, values]) => [key, timedMotionValues(values, item.keyframeTimes?.[key], item.speed, item.segmentEases?.[key])])),
					duration: item.duration, ease: item.ease,
					...(loop !== undefined ? { loop, alternate: item.alternate } : {}),
					onUpdate: update, onRender: update,
				}, offset + item.start);
			}
			addRadialInstanceTweens(timeline, item, offset, loop);
		}
	};
	add(enterItems, 0);
	add(ambientItems, enterEnd, ambientMs);
	add(exitItems, exitStart);
	timelineExtension = options.extendTimeline?.(timeline, composition, phaseRanges) || undefined;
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
			disposed = true; listeners.clear(); timelineExtension?.dispose?.(); timeline.cancel();
		},
	};
	return controller;
}
