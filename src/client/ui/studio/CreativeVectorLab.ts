import {
	MOTION_LIMITS,
	type MotionShape,
} from "../../../../server/shared/viperMotionContract.ts";

export type VectorPrimitiveKind = "rect" | "ellipse" | "polygon" | "star" | "line" | "curve" | "cubic" | "arc";

export interface VectorPathNode {
	cmd: "M" | "L" | "Q" | "C";
	x: number;
	y: number;
	/** Optional first control point (for Q or C). */
	c1x?: number;
	c1y?: number;
	/** Optional second control point (for C). */
	c2x?: number;
	c2y?: number;
}

export interface ParsedVectorPath {
	nodes: VectorPathNode[];
	closed: boolean;
}

export interface MorphCompatibilityReport {
	compatible: boolean;
	sourceKind: string;
	targetKind: string;
	sourceVertexCount: number;
	targetVertexCount: number;
	warnings: string[];
	normalizedSourceD?: string;
	normalizedTargetD?: string;
}

const MAX_MORPH_SAMPLES = 48;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

/** Generates a safe, bounded parametric MotionShape for Creative Vector Lab. */
export function createVectorPrimitiveShape(
	kind: VectorPrimitiveKind,
	id: string,
	options: {
		cx?: number;
		cy?: number;
		width?: number;
		height?: number;
		sides?: number;
		points?: number;
		innerRatio?: number;
		startAngle?: number;
		endAngle?: number;
		fill?: string;
		stroke?: string;
		strokeWidth?: number;
		rx?: number;
	} = {},
): MotionShape {
	const cx = clamp(Number.isFinite(options.cx) ? options.cx! : 50, -500, 1500);
	const cy = clamp(Number.isFinite(options.cy) ? options.cy! : 50, -500, 1500);
	const w = clamp(Number.isFinite(options.width) ? options.width! : 64, 2, 1000);
	const h = clamp(Number.isFinite(options.height) ? options.height! : 64, 2, 1000);
	const fill = options.fill ?? "rgba(0, 210, 255, 0.25)";
	const stroke = options.stroke ?? "#00d2ff";
	const strokeWidth = clamp(Number.isFinite(options.strokeWidth) ? options.strokeWidth! : 2, 0, 50);

	if (kind === "rect") {
		return {
			id,
			kind: "rect",
			x: round2(cx - w / 2),
			y: round2(cy - h / 2),
			width: round2(w),
			height: round2(h),
			rx: round2(clamp(options.rx ?? 4, 0, Math.min(w, h) / 2)),
			fill,
			stroke,
			strokeWidth,
		};
	}

	if (kind === "ellipse") {
		return {
			id,
			kind: "ellipse",
			cx: round2(cx),
			cy: round2(cy),
			rx: round2(w / 2),
			ry: round2(h / 2),
			fill,
			stroke,
			strokeWidth,
		};
	}

	if (kind === "line") {
		return {
			id,
			kind: "line",
			x1: round2(cx - w / 2),
			y1: round2(cy),
			x2: round2(cx + w / 2),
			y2: round2(cy),
			fill: "none",
			stroke,
			strokeWidth: Math.max(1, strokeWidth),
			strokeLinecap: "round",
		};
	}

	if (kind === "polygon") {
		const sides = Math.round(clamp(options.sides ?? 6, 3, Math.min(24, MOTION_LIMITS.polygonPoints)));
		const rx = w / 2;
		const ry = h / 2;
		const pts: Array<[number, number]> = [];
		for (let i = 0; i < sides; i++) {
			const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
			pts.push([round2(cx + Math.cos(angle) * rx), round2(cy + Math.sin(angle) * ry)]);
		}
		return { id, kind: "polygon", points: pts, fill, stroke, strokeWidth };
	}

	if (kind === "star") {
		const spikes = Math.round(clamp(options.points ?? 5, 3, 16));
		const innerRatio = clamp(options.innerRatio ?? 0.45, 0.15, 0.9);
		const rx = w / 2;
		const ry = h / 2;
		const pts: Array<[number, number]> = [];
		for (let i = 0; i < spikes * 2; i++) {
			const r = i % 2 === 0 ? 1 : innerRatio;
			const angle = -Math.PI / 2 + (i * Math.PI) / spikes;
			pts.push([round2(cx + Math.cos(angle) * rx * r), round2(cy + Math.sin(angle) * ry * r)]);
		}
		return { id, kind: "polygon", points: pts, fill, stroke, strokeWidth };
	}

	if (kind === "curve") {
		const x1 = round2(cx - w / 2);
		const y1 = round2(cy + h * 0.25);
		const x2 = round2(cx + w / 2);
		const y2 = round2(cy + h * 0.25);
		const cpx = round2(cx);
		const cpy = round2(cy - h * 0.5);
		return {
			id,
			kind: "path",
			d: `M ${x1} ${y1} Q ${cpx} ${cpy} ${x2} ${y2}`,
			fill: "none",
			stroke,
			strokeWidth: Math.max(1, strokeWidth),
			strokeLinecap: "round",
		};
	}

	if (kind === "cubic") {
		const x1 = round2(cx - w / 2);
		const y1 = round2(cy);
		const x2 = round2(cx + w / 2);
		const y2 = round2(cy);
		return {
			id,
			kind: "path",
			d: `M ${x1} ${y1} C ${round2(cx - w * 0.25)} ${round2(cy - h * 0.5)} ${round2(cx + w * 0.25)} ${round2(cy + h * 0.5)} ${x2} ${y2}`,
			fill: "none",
			stroke,
			strokeWidth: Math.max(1, strokeWidth),
			strokeLinecap: "round",
		};
	}

	// Arc: bounded polyline/cubic approximation using standard SVG M/A command
	const startDeg = clamp(options.startAngle ?? -120, -360, 360);
	const endDeg = clamp(options.endAngle ?? 120, -360, 360);
	const rx = round2(w / 2);
	const ry = round2(h / 2);
	const sRad = (startDeg * Math.PI) / 180;
	const eRad = (endDeg * Math.PI) / 180;
	const sx = round2(cx + Math.cos(sRad) * rx);
	const sy = round2(cy + Math.sin(sRad) * ry);
	const ex = round2(cx + Math.cos(eRad) * rx);
	const ey = round2(cy + Math.sin(eRad) * ry);
	const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
	const sweep = endDeg >= startDeg ? 1 : 0;
	return {
		id,
		kind: "path",
		d: `M ${sx} ${sy} A ${rx} ${ry} 0 ${largeArc} ${sweep} ${ex} ${ey}`,
		fill: "none",
		stroke,
		strokeWidth: Math.max(1, strokeWidth),
		strokeLinecap: "round",
	};
}

/** Parses simple absolute SVG path commands (M, L, Q, C, Z) into editable anchor & handle nodes. */
export function parseVectorPathNodes(d: string): ParsedVectorPath {
	const nodes: VectorPathNode[] = [];
	let closed = false;
	const tokens = d.match(/[MLQCZmlqcz]|-?(?:\d+(?:\.\d+)?|\.\d+)/g);
	if (!tokens) return { nodes, closed };

	let i = 0;
	let cmd = "";
	let curX = 0;
	let curY = 0;
	const nextNum = (): number => {
		const n = Number(tokens[i++]);
		return Number.isFinite(n) ? n : 0;
	};

	while (i < tokens.length && nodes.length < MOTION_LIMITS.pathCommands) {
		const tok = tokens[i]!;
		if (/^[MLQCZmlqcz]$/.test(tok)) {
			cmd = tok;
			i++;
			if (cmd === "Z" || cmd === "z") {
				closed = true;
				continue;
			}
		}
		if (cmd === "M" || cmd === "m") {
			const dx = nextNum();
			const dy = nextNum();
			curX = cmd === "m" ? curX + dx : dx;
			curY = cmd === "m" ? curY + dy : dy;
			nodes.push({ cmd: "M", x: round2(curX), y: round2(curY) });
			cmd = cmd === "m" ? "l" : "L";
		} else if (cmd === "L" || cmd === "l") {
			const dx = nextNum();
			const dy = nextNum();
			curX = cmd === "l" ? curX + dx : dx;
			curY = cmd === "l" ? curY + dy : dy;
			nodes.push({ cmd: "L", x: round2(curX), y: round2(curY) });
		} else if (cmd === "Q" || cmd === "q") {
			const c1dx = nextNum(), c1dy = nextNum(), dx = nextNum(), dy = nextNum();
			const c1x = cmd === "q" ? curX + c1dx : c1dx;
			const c1y = cmd === "q" ? curY + c1dy : c1dy;
			curX = cmd === "q" ? curX + dx : dx;
			curY = cmd === "q" ? curY + dy : dy;
			nodes.push({ cmd: "Q", c1x: round2(c1x), c1y: round2(c1y), x: round2(curX), y: round2(curY) });
		} else if (cmd === "C" || cmd === "c") {
			const c1dx = nextNum(), c1dy = nextNum(), c2dx = nextNum(), c2dy = nextNum(), dx = nextNum(), dy = nextNum();
			const c1x = cmd === "c" ? curX + c1dx : c1dx;
			const c1y = cmd === "c" ? curY + c1dy : c1dy;
			const c2x = cmd === "c" ? curX + c2dx : c2dx;
			const c2y = cmd === "c" ? curY + c2dy : c2dy;
			curX = cmd === "c" ? curX + dx : dx;
			curY = cmd === "c" ? curY + dy : dy;
			nodes.push({ cmd: "C", c1x: round2(c1x), c1y: round2(c1y), c2x: round2(c2x), c2y: round2(c2y), x: round2(curX), y: round2(curY) });
		} else {
			i++;
		}
	}
	return { nodes, closed };
}

/** Serializes editable nodes back to a contract-bounded SVG `d` string. */
export function serializeVectorPathNodes(parsed: ParsedVectorPath): string {
	const parts: string[] = [];
	const capped = parsed.nodes.slice(0, MOTION_LIMITS.pathCommands);
	for (let idx = 0; idx < capped.length; idx++) {
		const n = capped[idx]!;
		const c = idx === 0 ? "M" : n.cmd;
		if (c === "M" || c === "L") {
			parts.push(`${c} ${round2(n.x)} ${round2(n.y)}`);
		} else if (c === "Q") {
			parts.push(`Q ${round2(n.c1x ?? n.x)} ${round2(n.c1y ?? n.y)} ${round2(n.x)} ${round2(n.y)}`);
		} else if (c === "C") {
			parts.push(`C ${round2(n.c1x ?? n.x)} ${round2(n.c1y ?? n.y)} ${round2(n.c2x ?? n.x)} ${round2(n.c2y ?? n.y)} ${round2(n.x)} ${round2(n.y)}`);
		}
	}
	if (parsed.closed && parts.length > 0) parts.push("Z");
	const out = parts.join(" ");
	return out.length <= MOTION_LIMITS.pathChars ? out : out.slice(0, MOTION_LIMITS.pathChars);
}

/** Toggles whether a vector path is open or closed. */
export function toggleVectorPathClosed(d: string): string {
	const parsed = parseVectorPathNodes(d);
	if (parsed.nodes.length === 0) return d;
	return serializeVectorPathNodes({ nodes: parsed.nodes, closed: !parsed.closed });
}

/** Converts a straight line segment (L) at `nodeIndex` into a smooth cubic Bézier (C) with 1/3 and 2/3 control points. */
export function convertPathSegmentToCurve(d: string, nodeIndex: number): string {
	const parsed = parseVectorPathNodes(d);
	if (nodeIndex <= 0 || nodeIndex >= parsed.nodes.length) return d;
	const prev = parsed.nodes[nodeIndex - 1]!;
	const curr = parsed.nodes[nodeIndex]!;
	if (curr.cmd !== "L") return d;
	parsed.nodes[nodeIndex] = {
		cmd: "C",
		c1x: round2(prev.x + (curr.x - prev.x) / 3),
		c1y: round2(prev.y + (curr.y - prev.y) / 3),
		c2x: round2(prev.x + ((curr.x - prev.x) * 2) / 3),
		c2y: round2(prev.y + ((curr.y - prev.y) * 2) / 3),
		x: curr.x,
		y: curr.y,
	};
	return serializeVectorPathNodes(parsed);
}

/** Converts any supported MotionShape into a sampled closed/open polyline of `count` points for morph compatibility. */
export function sampleShapePoints(shape: MotionShape, sampleCount = 16): Array<[number, number]> {
	const count = Math.round(clamp(sampleCount, 3, MAX_MORPH_SAMPLES));
	if (shape.kind === "rect") {
		const x = Number(shape.x ?? 0), y = Number(shape.y ?? 0), w = Number(shape.width ?? 40), h = Number(shape.height ?? 40);
		return resamplePolyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], count, true);
	}
	if (shape.kind === "circle") {
		const cx = Number(shape.cx ?? 50), cy = Number(shape.cy ?? 50), r = Number(shape.r ?? 25);
		return Array.from({ length: count }, (_, i) => {
			const a = -Math.PI / 2 + (i * Math.PI * 2) / count;
			return [round2(cx + Math.cos(a) * r), round2(cy + Math.sin(a) * r)] as [number, number];
		});
	}
	if (shape.kind === "ellipse") {
		const cx = Number(shape.cx ?? 50), cy = Number(shape.cy ?? 50), rx = Number(shape.rx ?? 30), ry = Number(shape.ry ?? 20);
		return Array.from({ length: count }, (_, i) => {
			const a = -Math.PI / 2 + (i * Math.PI * 2) / count;
			return [round2(cx + Math.cos(a) * rx), round2(cy + Math.sin(a) * ry)] as [number, number];
		});
	}
	if (shape.kind === "polygon" || shape.kind === "polyline") {
		const pts = Array.isArray(shape.points) ? (shape.points as Array<[number, number]>) : [];
		if (pts.length < 2) return [];
		return resamplePolyline(pts, count, shape.kind === "polygon");
	}
	if (shape.kind === "line") {
		const x1 = Number(shape.x1 ?? 0), y1 = Number(shape.y1 ?? 50), x2 = Number(shape.x2 ?? 100), y2 = Number(shape.y2 ?? 50);
		return resamplePolyline([[x1, y1], [x2, y2]], count, false);
	}
	if (shape.kind === "path" && typeof shape.d === "string") {
		const parsed = parseVectorPathNodes(shape.d);
		const anchors = parsed.nodes.map((n): [number, number] => [n.x, n.y]);
		if (anchors.length < 2) return anchors;
		return resamplePolyline(anchors, count, parsed.closed);
	}
	return [];
}

function resamplePolyline(points: Array<[number, number]>, targetCount: number, closed: boolean): Array<[number, number]> {
	if (points.length === 0) return [];
	if (points.length === 1) return Array.from({ length: targetCount }, () => [...points[0]!] as [number, number]);
	const ring = closed ? [...points, points[0]!] : points;
	const segLens: number[] = [];
	let total = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const len = Math.hypot(ring[i + 1]![0] - ring[i]![0], ring[i + 1]![1] - ring[i]![1]);
		segLens.push(len);
		total += len;
	}
	if (total <= 1e-6) return Array.from({ length: targetCount }, () => [round2(points[0]![0]), round2(points[0]![1])] as [number, number]);
	const out: Array<[number, number]> = [];
	const divisor = closed ? targetCount : Math.max(1, targetCount - 1);
	for (let k = 0; k < targetCount; k++) {
		const targetDist = (k / divisor) * total;
		let acc = 0;
		let placed = false;
		for (let s = 0; s < segLens.length; s++) {
			const len = segLens[s]!;
			if (acc + len >= targetDist || s === segLens.length - 1) {
				const t = len > 1e-6 ? clamp((targetDist - acc) / len, 0, 1) : 0;
				const a = ring[s]!, b = ring[s + 1]!;
				out.push([round2(a[0] + (b[0] - a[0]) * t), round2(a[1] + (b[1] - a[1]) * t)]);
				placed = true;
				break;
			}
			acc += len;
		}
		if (!placed) out.push([round2(ring[ring.length - 1]![0]), round2(ring[ring.length - 1]![1])]);
	}
	return out;
}

function pointsToPathD(points: Array<[number, number]>, closed: boolean): string {
	if (points.length === 0) return "";
	const cmds = points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${round2(x)} ${round2(y)}`);
	if (closed) cmds.push("Z");
	return cmds.join(" ");
}

/** Analyzes morph compatibility between two shapes and provides bounded normalized `d` strings when helpful. */
export function analyzeMorphCompatibility(source: MotionShape, target: MotionShape): MorphCompatibilityReport {
	const warnings: string[] = [];
	const sourceVerts = source.kind === "path" && typeof source.d === "string"
		? parseVectorPathNodes(source.d).nodes.length
		: Array.isArray(source.points) ? source.points.length : 4;
	const targetVerts = target.kind === "path" && typeof target.d === "string"
		? parseVectorPathNodes(target.d).nodes.length
		: Array.isArray(target.points) ? target.points.length : 4;

	if (source.kind !== target.kind) {
		warnings.push(`Tipos distintos (${source.kind} → ${target.kind}): se recomienda normalizar a trazados con igual cantidad de vértices.`);
	}
	if (sourceVerts !== targetVerts) {
		warnings.push(`Cantidad de vértices distinta (${sourceVerts} → ${targetVerts}): la correspondencia puede deformarse sin normalización.`);
	}
	const sampleCount = Math.round(clamp(Math.max(sourceVerts, targetVerts, 12), 8, MAX_MORPH_SAMPLES));
	const closed = source.kind !== "line" && source.kind !== "polyline" && target.kind !== "line" && target.kind !== "polyline";
	const normSource = sampleShapePoints(source, sampleCount);
	const normTarget = sampleShapePoints(target, sampleCount);

	return {
		compatible: warnings.length === 0,
		sourceKind: source.kind,
		targetKind: target.kind,
		sourceVertexCount: sourceVerts,
		targetVertexCount: targetVerts,
		warnings,
		normalizedSourceD: normSource.length >= 2 ? pointsToPathD(normSource, closed) : undefined,
		normalizedTargetD: normTarget.length >= 2 ? pointsToPathD(normTarget, closed) : undefined,
	};
}
