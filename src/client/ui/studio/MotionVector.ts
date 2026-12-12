import {
	MOTION_LIMITS,
	parseMotionPath,
	type MotionLayer,
	type MotionShape,
} from "../../../../server/shared/viperMotionContract.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

export type MotionTargetNode = HTMLElement | SVGElement;

export interface MotionVectorBuild {
	svg: SVGSVGElement;
	shapes: SVGGeometryElement[];
}

export interface MotionRadialInstance { index: number; angle: number; x: number; y: number; scale: number; rotation: number; }

export type MotionRadialAnimatedProperty = "radialRadius" | "radialRotation" | "radialOrientation" | "radialScale" | "radialPhase";
export type MotionRadialInstanceProperty = "radialInstanceRotation" | "radialInstanceScale" | "radialInstanceOffset";

/** Deterministic layout calculation shared by the editor preview and runtime SVG renderer. */
export function getRadialInstances(geometry: NonNullable<MotionLayer["geometry"]>, viewBox: [number, number, number, number]): MotionRadialInstance[] {
	const [x0, y0, width, height] = viewBox;
	const count = Math.max(0, Math.min(64, Math.floor(geometry.count)));
	const start = geometry.startAngle ?? -90;
	const span = geometry.angleSpan ?? 360;
	const phase = geometry.phase ?? 0;
	const angularDivisor = span >= 360 ? count : Math.max(1, count - 1);
	return Array.from({ length: count }, (_, index) => {
		const t = count <= 1 ? 0 : index / (count - 1);
		const angle = start + phase + span * (index / angularDivisor);
		const radians = angle * Math.PI / 180;
		const scaleStart = geometry.scaleStart ?? 1;
		const scaleEnd = geometry.scaleEnd ?? scaleStart;
		const rotationStart = geometry.rotationStart ?? 0;
		const rotationEnd = geometry.rotationEnd ?? rotationStart;
		const layoutRotation = geometry.orientation === "radial" ? angle : geometry.orientation === "tangent" ? angle + 90 : 0;
		return {
			index, angle,
			x: x0 + width / 2 + Math.cos(radians) * geometry.radius,
			y: y0 + height / 2 + Math.sin(radians) * geometry.radius,
			scale: scaleStart + (scaleEnd - scaleStart) * t,
			rotation: layoutRotation + rotationStart + (rotationEnd - rotationStart) * t,
		};
	});
}

interface RadialRuntimeState {
	group: SVGGElement;
	base: NonNullable<MotionLayer["geometry"]>;
	viewBox: [number, number, number, number];
	usesByIndex: SVGUseElement[][];
	animated: Partial<Record<MotionRadialAnimatedProperty, number>>;
	instanceAnimated: Array<Partial<Record<MotionRadialInstanceProperty, number>>>;
}

const radialRuntimeStates = new WeakMap<Element, RadialRuntimeState>();

function getRadialRuntimeState(layerNode: Element): RadialRuntimeState | undefined {
	const cached = radialRuntimeStates.get(layerNode);
	if (cached?.group.isConnected && layerNode.contains(cached.group)) return cached;
	const svg = layerNode.querySelector<SVGSVGElement>("svg[data-vm-vector]");
	const group = svg?.querySelector<SVGGElement>("g[data-vm-radial]");
	if (!svg || !group) return;
	let base: MotionLayer["geometry"] | undefined;
	try { base = JSON.parse(group.dataset.vmRadialSpec || "null") as MotionLayer["geometry"]; } catch { return; }
	if (!base || base.kind !== "radial") return;
	const viewBoxParts = (svg.getAttribute("viewBox") || "0 0 100 100").trim().split(/[ ,]+/).map(Number);
	const viewBox: [number, number, number, number] = viewBoxParts.length === 4 && viewBoxParts.every(Number.isFinite) ? [viewBoxParts[0]!, viewBoxParts[1]!, viewBoxParts[2]!, viewBoxParts[3]!] : [0, 0, 100, 100];
	const uses = Array.from(group.querySelectorAll<SVGUseElement>("use[data-vm-instance]"));
	const usesByIndex = Array.from({ length: Math.max(0, Math.min(64, Math.floor(base.count))) }, () => [] as SVGUseElement[]);
	for (const use of uses) {
		const index = Number(use.dataset.vmInstance);
		if (Number.isInteger(index) && usesByIndex[index]) usesByIndex[index]!.push(use);
	}
	const state = { group, base, viewBox, usesByIndex, animated: {}, instanceAnimated: usesByIndex.map(() => ({})) };
	radialRuntimeStates.set(layerNode, state);
	return state;
}

function renderRadialIndex(state: RadialRuntimeState, index: number): void {
	const uses = state.usesByIndex[index];
	if (!uses?.length) return;
	const { base, viewBox, animated } = state;
	const count = state.usesByIndex.length;
	const start = base.startAngle ?? -90, span = base.angleSpan ?? 360;
	const angularDivisor = span >= 360 ? count : Math.max(1, count - 1);
	const phase = animated.radialPhase ?? base.phase ?? 0;
	const radius = animated.radialRadius ?? base.radius;
	const scaleStart = base.scaleStart ?? 1, scaleEnd = base.scaleEnd ?? scaleStart;
	const rotationStart = base.rotationStart ?? 0, rotationEnd = base.rotationEnd ?? rotationStart;
	const centerX = viewBox[0] + viewBox[2] / 2, centerY = viewBox[1] + viewBox[3] / 2;
	const mix = animated.radialOrientation === undefined ? 0 : animated.radialOrientation / 360;
	const rotationOffset = animated.radialRotation ?? 0, scaleMultiplier = animated.radialScale ?? 1;
	const t = count <= 1 ? 0 : index / (count - 1);
	const angle = start + phase + span * (index / angularDivisor);
	const radians = angle * Math.PI / 180;
	const perInstance = state.instanceAnimated[index]!;
	const radialPosition = radius + (perInstance.radialInstanceOffset ?? 0);
	const x = centerX + Math.cos(radians) * radialPosition, y = centerY + Math.sin(radians) * radialPosition;
	const orientation = animated.radialOrientation === undefined ? base.orientation : "fixed";
	const layoutRotation = orientation === "radial" ? angle : orientation === "tangent" ? angle + 90 : 0;
	const rotation = layoutRotation + rotationStart + (rotationEnd - rotationStart) * t + (animated.radialOrientation === undefined ? 0 : angle * mix) + rotationOffset + (perInstance.radialInstanceRotation ?? 0);
	const scale = (scaleStart + (scaleEnd - scaleStart) * t) * scaleMultiplier * (perInstance.radialInstanceScale ?? 1);
	const transform = `translate(${x} ${y}) rotate(${rotation}) scale(${scale}) translate(${-centerX} ${-centerY})`;
	for (const use of uses) use.setAttribute("transform", transform);
}

/** Updates retained <use> transforms. Geometry, viewBox and instance-node lookups are cached per generated group. */
export function setMotionRadialValues(layerNode: Element, patch: Partial<Record<MotionRadialAnimatedProperty, number>>): void {
	const state = getRadialRuntimeState(layerNode);
	if (!state) return;
	let changed = false;
	for (const [property, value] of Object.entries(patch) as [MotionRadialAnimatedProperty, number][]) {
		if (Number.isFinite(value)) { state.animated[property] = value; changed = true; }
	}
	if (!changed) return;
	for (let index = 0; index < state.usesByIndex.length; index++) renderRadialIndex(state, index);
}

/** Applies individual declarative offsets/rotation/scale while preserving the linked master and collective transform. */
export function setMotionRadialInstanceValues(layerNode: Element, index: number, patch: Partial<Record<MotionRadialInstanceProperty, number>>): void {
	const state = getRadialRuntimeState(layerNode);
	if (!state || !Number.isInteger(index) || !state.usesByIndex[index]) return;
	for (const [property, value] of Object.entries(patch) as [MotionRadialInstanceProperty, number][]) {
		if (Number.isFinite(value)) state.instanceAnimated[index]![property] = value;
	}
	renderRadialIndex(state, index);
}

/** Single-property compatibility helper. Animation runners should use the batched setter once per render tick. */
export function setMotionRadialValue(layerNode: Element, property: MotionRadialAnimatedProperty, value: number): void {
	setMotionRadialValues(layerNode, { [property]: value });
}

interface OriginalShapeGeometry {
	attr: "d" | "points";
	value: string;
}

const SHAPE_TAGS: Record<MotionShape["kind"], string> = {
	rect: "rect",
	circle: "circle",
	ellipse: "ellipse",
	line: "line",
	polyline: "polyline",
	polygon: "polygon",
	path: "path",
};

const EMPTY_PAINT_IDS: ReadonlyMap<string, string> = new Map();
const originalShapeGeometry = new WeakMap<SVGGeometryElement, OriginalShapeGeometry>();
const originalShapeDash = new WeakMap<SVGGeometryElement, string>();

let vectorInstanceSeq = 0;

function isFiniteNum(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function cleanCoord(value: number): number {
	return Math.round(value * 1e6) / 1e6 + 0;
}

/** Linear gradient vector in objectBoundingBox coordinates using CSS angle convention (0° up, 90° right, 180° down). */
export function motionGradientVector(angle: number): { x1: number; y1: number; x2: number; y2: number } {
	const deg = isFiniteNum(angle) ? angle : 0;
	const rad = (deg * Math.PI) / 180;
	const s = Math.sin(rad) / 2;
	const c = Math.cos(rad) / 2;
	return {
		x1: cleanCoord(0.5 - s),
		y1: cleanCoord(0.5 + c),
		x2: cleanCoord(0.5 + s),
		y2: cleanCoord(0.5 - c),
	};
}

/** Formats numeric [x, y] pairs into an SVG `points` attribute string ("x,y x,y ..."). */
export function motionPointsAttr(points: ReadonlyArray<readonly [number, number]>): string {
	if (!Array.isArray(points) || points.length === 0) return "";
	const out: string[] = [];
	for (const pair of points) {
		if (!Array.isArray(pair) || pair.length !== 2) return "";
		const [x, y] = pair;
		if (!isFiniteNum(x) || !isFiniteNum(y)) return "";
		out.push(`${x},${y}`);
	}
	return out.join(" ");
}

/** Resolves a paint value for CSS style: rewrites local url(#id) to its instance id, turns any other url(...) into "none". */
export function resolveMotionPaint(value: string, paintIds: ReadonlyMap<string, string>): string {
	if (typeof value !== "string") return "none";
	const trimmed = value.trim();
	if (!trimmed) return "none";
	if (/url\s*\(/i.test(trimmed)) {
		const match = /^url\(\s*#([a-z][a-z0-9_-]{0,63})\s*\)$/i.exec(trimmed);
		if (match) {
			const mapped = paintIds.get(match[1]!);
			if (mapped) return `url(#${mapped})`;
		}
		return "none";
	}
	return trimmed;
}

const POINTS_PAIR_RE = /^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?),(-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?)$/;
const DASH_NUM_RE = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?$/;

function isValidPointsGeom(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed) return false;
	const pairs = trimmed.split(/\s+/);
	if (pairs.length < 2 || pairs.length > MOTION_LIMITS.polygonPoints) return false;
	for (const pair of pairs) {
		const m = POINTS_PAIR_RE.exec(pair);
		if (!m) return false;
		const x = Number(m[1]);
		const y = Number(m[2]);
		if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 10000 || Math.abs(y) > 10000) return false;
	}
	return true;
}

function parseValidDashAttr(raw: string | null): string | undefined {
	if (typeof raw !== "string") return undefined;
	const trimmed = raw.trim();
	if (!trimmed) return undefined;
	const parts = trimmed.split(/\s+/);
	if (parts.length === 0 || parts.length > 8) return undefined;
	const normalized: string[] = [];
	for (const part of parts) {
		if (!DASH_NUM_RE.test(part)) return undefined;
		const num = Number(part);
		if (!Number.isFinite(num) || num < 0) return undefined;
		normalized.push(String(num));
	}
	return normalized.join(" ");
}

/** Returns the saved original `d` or `points` geometry of a built shape (WeakMap or validated `data-vm-geom`). */
export function getMotionShapeOriginalGeometry(shape: SVGGeometryElement): OriginalShapeGeometry | undefined {
	const cached = originalShapeGeometry.get(shape);
	if (cached) return cached;
	const raw = shape.getAttribute("data-vm-geom");
	if (typeof raw !== "string" || !raw) return undefined;
	const tag = shape.tagName.toLowerCase();
	if (tag === "path") {
		if (!parseMotionPath(raw).ok) return undefined;
		const entry: OriginalShapeGeometry = { attr: "d", value: raw };
		originalShapeGeometry.set(shape, entry);
		return entry;
	}
	if (tag === "polygon" || tag === "polyline") {
		if (!isValidPointsGeom(raw)) return undefined;
		const entry: OriginalShapeGeometry = { attr: "points", value: raw };
		originalShapeGeometry.set(shape, entry);
		return entry;
	}
	return undefined;
}

/** The shape's own `dash` (stroke-dasharray), which a draw animation replaces while it runs. */
export function getMotionShapeDash(shape: SVGGeometryElement): string | undefined {
	const cached = originalShapeDash.get(shape);
	if (cached !== undefined) return cached;
	const fromAttr = parseValidDashAttr(shape.getAttribute("data-vm-dash"));
	if (fromAttr !== undefined) {
		originalShapeDash.set(shape, fromAttr);
	}
	return fromAttr;
}

/** Restores the original `d` or `points` attribute of a built shape. Returns true when restored. */
export function restoreMotionShapeGeometry(shape: SVGGeometryElement): boolean {
	const original = getMotionShapeOriginalGeometry(shape);
	if (!original) return false;
	shape.setAttribute(original.attr, original.value);
	return true;
}

function buildShapeElement(
	shape: MotionShape,
	paintIds: ReadonlyMap<string, string>,
	doc: Document,
): SVGGeometryElement | null {
	if (!shape || typeof shape !== "object" || typeof shape.id !== "string" || !shape.id) return null;
	if (typeof shape.kind !== "string" || !Object.prototype.hasOwnProperty.call(SHAPE_TAGS, shape.kind)) return null;

	const tag = SHAPE_TAGS[shape.kind];
	const el = doc.createElementNS(SVG_NS, tag) as SVGGeometryElement;

	switch (shape.kind) {
		case "rect": {
			const { x, y, width, height, rx, ry } = shape as Record<string, unknown>;
			if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(width) || !isFiniteNum(height) || width < 0 || height < 0) return null;
			el.setAttribute("x", String(x));
			el.setAttribute("y", String(y));
			el.setAttribute("width", String(width));
			el.setAttribute("height", String(height));
			if (rx !== undefined) {
				if (!isFiniteNum(rx) || rx < 0) return null;
				el.setAttribute("rx", String(rx));
			}
			if (ry !== undefined) {
				if (!isFiniteNum(ry) || ry < 0) return null;
				el.setAttribute("ry", String(ry));
			}
			break;
		}
		case "circle": {
			const { cx, cy, r } = shape as Record<string, unknown>;
			if (!isFiniteNum(cx) || !isFiniteNum(cy) || !isFiniteNum(r) || r < 0) return null;
			el.setAttribute("cx", String(cx));
			el.setAttribute("cy", String(cy));
			el.setAttribute("r", String(r));
			break;
		}
		case "ellipse": {
			const { cx, cy, rx, ry } = shape as Record<string, unknown>;
			if (!isFiniteNum(cx) || !isFiniteNum(cy) || !isFiniteNum(rx) || !isFiniteNum(ry) || rx < 0 || ry < 0) return null;
			el.setAttribute("cx", String(cx));
			el.setAttribute("cy", String(cy));
			el.setAttribute("rx", String(rx));
			el.setAttribute("ry", String(ry));
			break;
		}
		case "line": {
			const { x1, y1, x2, y2 } = shape as Record<string, unknown>;
			if (!isFiniteNum(x1) || !isFiniteNum(y1) || !isFiniteNum(x2) || !isFiniteNum(y2)) return null;
			el.setAttribute("x1", String(x1));
			el.setAttribute("y1", String(y1));
			el.setAttribute("x2", String(x2));
			el.setAttribute("y2", String(y2));
			break;
		}
		case "polyline":
		case "polygon": {
			const rawPoints = (shape as Record<string, unknown>).points;
			if (!Array.isArray(rawPoints) || rawPoints.length < 2) return null;
			const pointsAttr = motionPointsAttr(rawPoints as ReadonlyArray<readonly [number, number]>);
			if (!pointsAttr) return null;
			el.setAttribute("points", pointsAttr);
			el.setAttribute("data-vm-geom", pointsAttr);
			originalShapeGeometry.set(el, { attr: "points", value: pointsAttr });
			break;
		}
		case "path": {
			const d = (shape as Record<string, unknown>).d;
			if (typeof d !== "string" || !parseMotionPath(d).ok) return null;
			el.setAttribute("d", d);
			el.setAttribute("data-vm-geom", d);
			originalShapeGeometry.set(el, { attr: "d", value: d });
			break;
		}
	}

	el.setAttribute("data-vm-shape", shape.id);
	el.setAttribute("data-shape-id", shape.id);
	el.style.transformBox = "fill-box";
	el.style.transformOrigin = "center";

	const fill = shape.fill !== undefined ? resolveMotionPaint(String(shape.fill), paintIds) : "currentColor";
	el.style.setProperty("fill", fill);

	const stroke = shape.stroke !== undefined ? resolveMotionPaint(String(shape.stroke), paintIds) : "none";
	el.style.setProperty("stroke", stroke);

	if (isFiniteNum(shape.strokeWidth) && shape.strokeWidth >= 0) {
		el.style.setProperty("stroke-width", String(shape.strokeWidth));
	}
	if (isFiniteNum(shape.opacity)) {
		el.style.opacity = String(shape.opacity);
	}
	if (shape.strokeLinecap === "butt" || shape.strokeLinecap === "round" || shape.strokeLinecap === "square") {
		el.style.strokeLinecap = shape.strokeLinecap;
	}
	if (shape.strokeLinejoin === "miter" || shape.strokeLinejoin === "round" || shape.strokeLinejoin === "bevel") {
		el.style.strokeLinejoin = shape.strokeLinejoin;
	}
	if (Array.isArray(shape.dash) && shape.dash.length > 0 && shape.dash.length <= 8 && shape.dash.every((n) => isFiniteNum(n) && n >= 0)) {
		const dashStr = shape.dash.join(" ");
		el.setAttribute("stroke-dasharray", dashStr);
		el.setAttribute("data-vm-dash", dashStr);
		originalShapeDash.set(el, dashStr);
	}

	return el;
}

/** Construye el SVG de una capa vector ya validada. Nunca lanza: una figura inválida se omite. */
export function buildMotionVector(layer: MotionLayer, doc: Document = document): MotionVectorBuild {
	const instanceId = ++vectorInstanceSeq;
	const svg = doc.createElementNS(SVG_NS, "svg") as SVGSVGElement;

	const vb = layer.viewBox;
	const viewBox = Array.isArray(vb) && vb.length === 4 && vb.every(isFiniteNum) && vb[2]! > 0 && vb[3]! > 0
		? `${vb[0]} ${vb[1]} ${vb[2]} ${vb[3]}`
		: "0 0 100 100";

	svg.setAttribute("width", "100%");
	svg.setAttribute("height", "100%");
	svg.setAttribute("viewBox", viewBox);
	svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("focusable", "false");
	svg.setAttribute("data-vm-vector", "");
	svg.style.display = "block";
	svg.style.overflow = "visible";
	svg.style.pointerEvents = "none";

	const paintIds = new Map<string, string>();
	const gradients = Array.isArray(layer.gradients) ? layer.gradients : [];
	const patterns = Array.isArray(layer.patterns) ? layer.patterns : [];

	if (gradients.length > 0 || patterns.length > 0) {
		const defs = doc.createElementNS(SVG_NS, "defs");

		for (const g of gradients) {
			if (!g || typeof g !== "object" || typeof g.id !== "string" || !g.id || paintIds.has(g.id)) continue;
			if (g.kind !== "linear" && g.kind !== "radial") continue;
			const uniqueId = `vm${instanceId}-${layer.id}-${g.id}`;
			const gradEl = doc.createElementNS(SVG_NS, g.kind === "linear" ? "linearGradient" : "radialGradient");
			gradEl.setAttribute("id", uniqueId);
			gradEl.setAttribute("data-vm-paint", "");
			gradEl.setAttribute("gradientUnits", "objectBoundingBox");

			if (g.kind === "linear") {
				const vec = motionGradientVector(isFiniteNum(g.angle) ? g.angle : 0);
				gradEl.setAttribute("x1", String(vec.x1));
				gradEl.setAttribute("y1", String(vec.y1));
				gradEl.setAttribute("x2", String(vec.x2));
				gradEl.setAttribute("y2", String(vec.y2));
			} else {
				const cx = isFiniteNum(g.cx) ? g.cx : 0.5;
				const cy = isFiniteNum(g.cy) ? g.cy : 0.5;
				const r = isFiniteNum(g.r) ? g.r : 0.5;
				gradEl.setAttribute("cx", String(cx));
				gradEl.setAttribute("cy", String(cy));
				gradEl.setAttribute("r", String(r));
			}

			if (Array.isArray(g.stops)) {
				for (const stop of g.stops) {
					if (!Array.isArray(stop) || stop.length !== 2 || !isFiniteNum(stop[1])) continue;
					const stopEl = doc.createElementNS(SVG_NS, "stop");
					stopEl.setAttribute("offset", String(stop[1]));
					stopEl.style.setProperty("stop-color", resolveMotionPaint(String(stop[0]), EMPTY_PAINT_IDS));
					gradEl.appendChild(stopEl);
				}
			}

			defs.appendChild(gradEl);
			paintIds.set(g.id, uniqueId);
		}

		for (const p of patterns) {
			if (!p || typeof p !== "object" || typeof p.id !== "string" || !p.id || paintIds.has(p.id)) continue;
			if (p.kind !== "dots" && p.kind !== "lines" && p.kind !== "grid") continue;
			if (!isFiniteNum(p.size) || p.size <= 0) continue;

			const uniqueId = `vm${instanceId}-${layer.id}-${p.id}`;
			const patEl = doc.createElementNS(SVG_NS, "pattern");
			patEl.setAttribute("id", uniqueId);
			patEl.setAttribute("data-vm-paint", "");
			patEl.setAttribute("patternUnits", "userSpaceOnUse");
			patEl.setAttribute("width", String(p.size));
			patEl.setAttribute("height", String(p.size));
			const angle = isFiniteNum(p.angle) ? p.angle : 0;
			patEl.setAttribute("patternTransform", `rotate(${angle})`);

			const color = resolveMotionPaint(String(p.color ?? ""), EMPTY_PAINT_IDS);

			if (p.kind === "dots") {
				const circle = doc.createElementNS(SVG_NS, "circle");
				const half = p.size / 2;
				const radius = isFiniteNum(p.thickness) && p.thickness > 0 ? p.thickness : p.size / 5;
				circle.setAttribute("cx", String(half));
				circle.setAttribute("cy", String(half));
				circle.setAttribute("r", String(radius));
				circle.style.setProperty("fill", color);
				circle.style.setProperty("stroke", "none");
				patEl.appendChild(circle);
			} else {
				const thickness = isFiniteNum(p.thickness) && p.thickness > 0 ? p.thickness : 1;
				const half = p.size / 2;
				const hLine = doc.createElementNS(SVG_NS, "line");
				hLine.setAttribute("x1", "0");
				hLine.setAttribute("y1", String(half));
				hLine.setAttribute("x2", String(p.size));
				hLine.setAttribute("y2", String(half));
				hLine.style.setProperty("stroke", color);
				hLine.style.setProperty("stroke-width", String(thickness));
				patEl.appendChild(hLine);

				if (p.kind === "grid") {
					const vLine = doc.createElementNS(SVG_NS, "line");
					vLine.setAttribute("x1", String(half));
					vLine.setAttribute("y1", "0");
					vLine.setAttribute("x2", String(half));
					vLine.setAttribute("y2", String(p.size));
					vLine.style.setProperty("stroke", color);
					vLine.style.setProperty("stroke-width", String(thickness));
					patEl.appendChild(vLine);
				}
			}

			defs.appendChild(patEl);
			paintIds.set(p.id, uniqueId);
		}

		if (defs.childNodes.length > 0) {
			svg.appendChild(defs);
		}
	}

	const shapes: SVGGeometryElement[] = [];
	const masterDefs = layer.geometry?.kind === "radial" ? doc.createElementNS(SVG_NS, "defs") : null;
	if (Array.isArray(layer.shapes)) {
		for (const shape of layer.shapes) {
			try {
				const el = buildShapeElement(shape, paintIds, doc);
				if (el) {
					if (masterDefs) masterDefs.appendChild(el);
					else svg.appendChild(el);
					shapes.push(el);
				}
			} catch {
				// Invalid shape is omitted; buildMotionVector never throws.
			}
		}
	}
	if (layer.geometry?.kind === "radial" && shapes.length > 0) {
		if (masterDefs) svg.appendChild(masterDefs);
		const instanceGroup = doc.createElementNS(SVG_NS, "g");
		instanceGroup.setAttribute("data-vm-radial", "");
		instanceGroup.setAttribute("data-vm-radial-spec", JSON.stringify(layer.geometry));
		const radialViewBox: [number, number, number, number] = Array.isArray(vb) ? vb : [0, 0, 100, 100];
		const instances = getRadialInstances(layer.geometry, radialViewBox);
		const centerX = radialViewBox[0] + radialViewBox[2] / 2, centerY = radialViewBox[1] + radialViewBox[3] / 2;
		for (const shape of shapes) {
			const shapeId = `vm${instanceId}-${layer.id}-${shape.dataset.vmShape}`;
			shape.setAttribute("id", shapeId);
			for (const instance of instances) {
				const use = doc.createElementNS(SVG_NS, "use");
				use.setAttribute("href", `#${shapeId}`);
				use.setAttribute("data-vm-instance", String(instance.index));
				use.setAttribute("transform", `translate(${instance.x} ${instance.y}) rotate(${instance.rotation}) scale(${instance.scale}) translate(${-centerX} ${-centerY})`);
				instanceGroup.appendChild(use);
			}
		}
		svg.appendChild(instanceGroup);
	}

	return { svg, shapes };
}

function allLayerShapes(layerNode: Element): SVGGeometryElement[] {
	const svg = layerNode.querySelector("svg[data-vm-vector]");
	if (!svg) return [];
	return Array.from(svg.querySelectorAll<SVGGeometryElement>("[data-vm-shape]"));
}

/** Figuras de una capa (el nodo de la capa que devuelve el resolver), filtradas por ids o "*", en el orden de `layer.shapes`. */
export function motionShapeNodes(layerNode: Element, selection: string[] | "*"): SVGGeometryElement[] {
	const all = allLayerShapes(layerNode);
	if (selection === "*") return all;
	if (!Array.isArray(selection) || selection.length === 0) return [];
	const wanted = new Set(selection);
	return all.filter((el) => {
		const id = el.dataset.vmShape;
		return id !== undefined && wanted.has(id);
	});
}

/** Una figura de la capa por id, o undefined. */
export function findMotionShape(layerNode: Element, shapeId: string): SVGGeometryElement | undefined {
	if (typeof shapeId !== "string" || !shapeId) return undefined;
	for (const el of allLayerShapes(layerNode)) {
		if (el.dataset.vmShape === shapeId) return el;
	}
	return undefined;
}

/** Da ids nuevos a los degradados y tramas de las capas vector clonadas dentro de `root` y reescribe sus url(#…). */
export function rescopeMotionVectorIds(root: Element): void {
	const svgs = root.querySelectorAll("svg[data-vm-vector]");
	for (const svg of Array.from(svgs)) {
		const paints = Array.from(svg.querySelectorAll("[data-vm-paint][id]"));
		if (!paints.length) continue;
		const seq = ++vectorInstanceSeq;
		const idMap = new Map<string, string>();
		for (const paint of paints) {
			const oldId = paint.getAttribute("id");
			if (!oldId) continue;
			const suffix = oldId.replace(/^vm\d+-/, "");
			const newId = `vm${seq}-${suffix}`;
			paint.setAttribute("id", newId);
			idMap.set(oldId, newId);
		}
		if (!idMap.size) continue;
		const shapes = Array.from(svg.querySelectorAll<SVGElement>("[data-vm-shape]"));
		for (const shape of shapes) {
			for (const prop of ["fill", "stroke"] as const) {
				const val = shape.style.getPropertyValue(prop);
				if (!val) continue;
				const match = /^url\(\s*["']?#([^"')\s]+)["']?\s*\)$/i.exec(val.trim());
				if (match && idMap.has(match[1]!)) {
					shape.style.setProperty(prop, `url(#${idMap.get(match[1]!)})`);
				}
			}
		}
	}
}
