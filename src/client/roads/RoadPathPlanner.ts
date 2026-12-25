import { checkJumps, jumpProfile } from "./RoadJumps";
import { bankAt, checkBanks } from './RoadBanking';
import * as THREE from 'three';
import { evaluateHeightProfile, type RoadPoint, type RoadTrackSettings } from './RoadTrackData';

export interface RoadBridge {
    upper: number; // normalized distance, ordered by the original stroke
    lower: number;
    plateau: number; // meters on either side of the crossing
    ramp: number;
    height: number;
}
export type RoadPlan = { ok: true; settings: RoadTrackSettings } | { ok: false; message: string };
const fail = (reason: string): RoadPlan => ({ ok: false, message: `No es posible este dibujo: ${reason}` });
const distance = (a: RoadPoint, b: RoadPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const MAX_SAMPLES = 4096;
const MAX_GRADE = 0.22;
const MAX_MANUAL_GRADE = 1.25;

/** Same curve and arc-length parameterization for preview, mesh and finish line. */
export function createRoadCurve(settings: RoadTrackSettings, offset = { x: 0, z: 0 }) {
    const points = settings.points.map(p => new THREE.Vector3(p.x - offset.x, 0, p.z - offset.z));
    // With only two knots CatmullRomCurve3 reuses the same extrapolation
    // vector at both ends, turning back before the start and shifting every gate.
    if (points.length === 2) points.splice(1, 0, points[0]!.clone().lerp(points[1]!, 0.5));
    const curve = new THREE.CatmullRomCurve3(points,
        settings.closed && settings.points.length >= 3, settings.pathVersion === 1 ? 'centripetal' : 'catmullrom', settings.tension ?? 0.5);
    curve.arcLengthDivisions = Math.min(16384, Math.max(512, settings.points.length * 32));
    return curve;
}

function arcDistance(a: number, b: number, length: number, closed: boolean) {
    const d = Math.abs(a - b);
    return closed ? Math.min(d, length - d) : d;
}
function bridgeWeight(s: number, bridge: RoadBridge, length: number, closed: boolean) {
    const signed = s - bridge.upper * length;
    const d = arcDistance(s, bridge.upper * length, length, closed);
    if (d <= bridge.plateau) return { value: 1, derivative: 0 };
    if (d >= bridge.plateau + bridge.ramp) return { value: 0, derivative: 0 };
    const t = (d - bridge.plateau) / bridge.ramp;
    const sign = closed && Math.abs(signed) > length / 2 ? -Math.sign(signed) : Math.sign(signed);
    // Quintic easing: height, grade and grade derivative join continuously.
    return { value: 1 - (6 * t ** 5 - 15 * t ** 4 + 10 * t ** 3), derivative: -30 * t * t * (t - 1) ** 2 * sign / bridge.ramp };
}
export function evaluateRoadHeight(u: number, settings: RoadTrackSettings, length: number) {
    if (settings.jumps?.length) return jumpProfile(u,length,settings.jumps,v=>originalRoadHeight(v,settings,length));
    return originalRoadHeight(u,settings,length);
}

export function originalRoadHeight(u: number, settings: RoadTrackSettings, length: number) {
    const base = evaluateHeightProfile(u, settings.heightPoints, settings.closed);
    const local = bankAt(u, settings);
    base.height += local.height;
    base.slope += local.slope;
    for (const bridge of settings.autoBridges || []) {
        const w = bridgeWeight(u * length, bridge, length, settings.closed);
        base.height += bridge.height * w.value;
        base.slope += bridge.height * w.derivative * length;
    }
    return base;
}

function strokeStats(pts: RoadPoint[]) {
    let totalLen = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
        if (i > 0) totalLen += distance(pts[i - 1], p);
    }
    const spanX = pts.length ? maxX - minX : 0;
    const spanZ = pts.length ? maxZ - minZ : 0;
    return {
        totalLen,
        minX, maxX, minZ, maxZ,
        spanX, spanZ,
        maxSpan: Math.max(spanX, spanZ),
        diag: Math.hypot(spanX, spanZ)
    };
}

/** Collapse micro-jitter duplicates and tight single-point backtracking spikes from hand tremor. */
function removeJitterSpikes(raw: RoadPoint[], width: number): RoadPoint[] {
    const minStep = Math.max(0.25, Math.min(1.5, width * 0.08));
    let pts: RoadPoint[] = [];
    for (let i = 0; i < raw.length; i++) {
        const p = { x: raw[i].x, y: 0, z: raw[i].z };
        if (!pts.length || i === raw.length - 1 || distance(p, pts[pts.length - 1]) >= minStep) {
            pts.push(p);
        }
    }
    if (pts.length >= 2 && distance(pts[pts.length - 1], pts[pts.length - 2]) < 1e-4 && pts.length > 2) {
        pts.splice(pts.length - 2, 1);
    }
    for (let pass = 0; pass < 2 && pts.length >= 3; pass++) {
        const next: RoadPoint[] = [pts[0]];
        for (let i = 1; i < pts.length - 1; i++) {
            const prev = next[next.length - 1];
            const curr = pts[i];
            const nxt = pts[i + 1];
            const l1 = distance(prev, curr), l2 = distance(curr, nxt), chord = distance(prev, nxt);
            if (l1 < 1e-4 || l2 < 1e-4) continue;
            const dot = ((curr.x - prev.x) * (nxt.x - curr.x) + (curr.z - prev.z) * (nxt.z - curr.z)) / (l1 * l2);
            const detour = l1 + l2 - chord;
            // Remove acute reversals or local jitter spikes while keeping wide deliberate turns
            if (dot < -0.15 && detour < Math.max(2.0, width * 0.8) && Math.min(l1, l2) < Math.max(3.0, width * 0.9)) {
                continue;
            }
            next.push(curr);
        }
        next.push(pts[pts.length - 1]);
        pts = next;
    }
    return pts;
}

function perpendicularDistance(p: RoadPoint, a: RoadPoint, b: RoadPoint): number {
    const dx = b.x - a.x, dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-10) return distance(p, a);
    return Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / Math.sqrt(lenSq);
}

function rdpOpen(pts: RoadPoint[], epsilon: number): RoadPoint[] {
    if (pts.length <= 2) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = 1;
    keep[pts.length - 1] = 1;
    const stack: [number, number][] = [[0, pts.length - 1]];
    while (stack.length) {
        const [start, end] = stack.pop()!;
        let maxD = -1, index = -1;
        for (let i = start + 1; i < end; i++) {
            const d = perpendicularDistance(pts[i], pts[start], pts[end]);
            if (d > maxD) { maxD = d; index = i; }
        }
        if (maxD > epsilon && index > start && index < end) {
            keep[index] = 1;
            stack.push([start, index], [index, end]);
        }
    }
    return pts.filter((_, i) => keep[i] === 1);
}

function rdpSimplify(pts: RoadPoint[], epsilon: number, closed: boolean): RoadPoint[] {
    if (!closed || pts.length < 4) return rdpOpen(pts, epsilon);
    let split = 1, bestDist = -1;
    for (let i = 1; i < pts.length; i++) {
        const d = distance(pts[0], pts[i]);
        if (d > bestDist) { bestDist = d; split = i; }
    }
    const firstHalf = rdpOpen(pts.slice(0, split + 1), epsilon);
    const secondHalf = rdpOpen([...pts.slice(split), pts[0]], epsilon);
    return [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];
}

function isDegenerateScribble(raw: RoadPoint[], settings: RoadTrackSettings, checkSpan = true): boolean {
    const stats = strokeStats(raw);
    if (raw.length < 2 || stats.totalLen < 2) return true;
    // Dense overlapping loops crammed into a tiny bounding box
    if (stats.totalLen > Math.max(stats.diag, 1) * 7 && stats.diag < settings.width * 4) return true;
    if (checkSpan && settings.closed && stats.diag < settings.width * 2.15) return true;
    return false;
}

function resample(raw: RoadPoint[], closed: boolean, width: number): RoadPoint[] {
    const clean: RoadPoint[] = [];
    for (const p of raw) if (!clean.length || distance(p, clean[clean.length - 1]) > 0.05) clean.push({ x: p.x, y: 0, z: p.z });
    if (closed && clean.length > 2 && distance(clean[0], clean[clean.length - 1]) < Math.max(0.1, width * 0.2)) clean.pop();
    if (clean.length < 2) return clean;
    const lengths = [0];
    const segments = closed ? clean.length : clean.length - 1;
    for (let i = 0; i < segments; i++) lengths.push(lengths[i] + distance(clean[i], clean[(i + 1) % clean.length]));
    const total = lengths[lengths.length - 1];
    const count = Math.max(closed ? 8 : 2, Math.ceil(total / Math.max(2, Math.min(8, width * 0.6))));
    if (count > 768) return [];
    let seg = 0;
    return Array.from({ length: closed ? count : count + 1 }, (_, i) => {
        const s = i * total / count;
        while (seg < segments - 1 && lengths[seg + 1] < s) seg++;
        const t = (s - lengths[seg]) / Math.max(1e-8, lengths[seg + 1] - lengths[seg]);
        const a = clean[seg], b = clean[(seg + 1) % clean.length];
        return { x: a.x + (b.x - a.x) * t, y: 0, z: a.z + (b.z - a.z) * t };
    });
}

function sampleCubicBezier(p0: RoadPoint, c1: RoadPoint, c2: RoadPoint, p1: RoadPoint, width: number): RoadPoint[] {
    const chord = distance(p0, p1);
    const poly = distance(p0, c1) + distance(c1, c2) + distance(c2, p1);
    const approx = (chord + poly) * 0.5;
    const count = Math.max(6, Math.min(64, Math.ceil(approx / Math.max(3, width * 0.45))));
    const out: RoadPoint[] = [];
    for (let i = 1; i <= count; i++) {
        const s = i / (count + 1);
        const u = 1 - s;
        out.push({
            x: u ** 3 * p0.x + 3 * u * u * s * c1.x + 3 * u * s * s * c2.x + s ** 3 * p1.x,
            y: 0,
            z: u ** 3 * p0.z + 3 * u * u * s * c1.z + 3 * u * s * s * c2.z + s ** 3 * p1.z
        });
    }
    return out;
}

function endpointTangents(pts: RoadPoint[], width: number) {
    const total = strokeStats(pts).totalLen;
    const look = Math.min(total * 0.28, Math.max(width * 1.25, 10));
    const p0 = pts[0], p1 = pts[pts.length - 1];

    let acc = 0, q0 = pts[1];
    for (let i = 0; i < pts.length - 1; i++) {
        const d = distance(pts[i], pts[i + 1]);
        if (acc + d >= look && d > 1e-6) {
            const f = (look - acc) / d;
            q0 = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: 0, z: pts[i].z + (pts[i + 1].z - pts[i].z) * f };
            break;
        }
        acc += d;
        q0 = pts[i + 1];
    }

    acc = 0;
    let q1 = pts[pts.length - 2];
    for (let i = pts.length - 1; i > 0; i--) {
        const d = distance(pts[i], pts[i - 1]);
        if (acc + d >= look && d > 1e-6) {
            const f = (look - acc) / d;
            q1 = { x: pts[i].x + (pts[i - 1].x - pts[i].x) * f, y: 0, z: pts[i].z + (pts[i - 1].z - pts[i].z) * f };
            break;
        }
        acc += d;
        q1 = pts[i - 1];
    }

    const norm = (dx: number, dz: number) => {
        const l = Math.hypot(dx, dz) || 1;
        return { x: dx / l, z: dz / l };
    };
    return {
        p0, p1,
        t0: norm(q0.x - p0.x, q0.z - p0.z),
        t1: norm(p1.x - q1.x, p1.z - q1.z)
    };
}

function buildClosureSegments(pts: RoadPoint[], width: number): RoadPoint[][] {
    const { p0, p1, t0, t1 } = endpointTangents(pts, width);
    const D = distance(p0, p1);
    if (D < 1e-4) return [];
    const d = { x: (p0.x - p1.x) / D, z: (p0.z - p1.z) / D }; // p1 -> p0
    const u = { x: -d.x, z: -d.z };                           // p0 -> p1
    const candidates: RoadPoint[][] = [];

    const dot1 = t1.x * d.x + t1.z * d.z;
    const dot0 = t0.x * d.x + t0.z * d.z;

    // 1 & 2: Direct smooth tangent-matched Hermite/Bezier closure when endpoints aren't collinearly opposite
    if (dot1 > -0.75 || dot0 > -0.75) {
        const turn1 = 1 - Math.max(-1, dot1);
        const turn0 = 1 - Math.max(-1, dot0);
        for (const scale of [0.38, 0.56]) {
            const h1 = Math.min(Math.max(width * 3, D * 0.9), Math.max(width * 1.1, D * scale * (0.65 + 0.5 * turn1)));
            const h0 = Math.min(Math.max(width * 3, D * 0.9), Math.max(width * 1.1, D * scale * (0.65 + 0.5 * turn0)));
            const c1 = { x: p1.x + t1.x * h1, y: 0, z: p1.z + t1.z * h1 };
            const c2 = { x: p0.x - t0.x * h0, y: 0, z: p0.z - t0.z * h0 };
            candidates.push(sampleCubicBezier(p1, c1, c2, p0, width));
        }
    }

    // 3 & 4: Outer Stadium / Rounded-Loop Return clearing the drawn side (handles straight lines, shallow arcs, or tight hooks)
    for (const side of [1, -1]) {
        const n = { x: -u.z * side, z: u.x * side };
        let maxSide = 0;
        for (const p of pts) {
            const proj = (p.x - p0.x) * n.x + (p.z - p0.z) * n.z;
            if (proj > maxSide) maxSide = proj;
        }
        const offset = maxSide + Math.max(width * 2.8, Math.min(D * 0.42, 48));
        const shift1 = Math.min(D * 0.28, offset * 0.55) * Math.max(0, 0.5 + 0.5 * dot1);
        const shift0 = Math.min(D * 0.28, offset * 0.55) * Math.max(0, 0.5 + 0.5 * dot0);
        const a1 = { x: p1.x + n.x * offset + d.x * shift1, y: 0, z: p1.z + n.z * offset + d.z * shift1 };
        const a0 = { x: p0.x + n.x * offset - d.x * shift0, y: 0, z: p0.z + n.z * offset - d.z * shift0 };
        const maxH1 = dot1 > 0.1 ? distance(p1, a1) * 0.55 : offset * 0.667;
        const maxH0 = dot0 > 0.1 ? distance(p0, a0) * 0.55 : offset * 0.667;
        const h1 = Math.max(width * 0.9, Math.min(maxH1, offset * (dot1 < -0.5 ? 0.667 : 0.52)));
        const h0 = Math.max(width * 0.9, Math.min(maxH0, offset * (dot0 < -0.5 ? 0.667 : 0.52)));

        const arc1 = sampleCubicBezier(
            p1,
            { x: p1.x + t1.x * h1, y: 0, z: p1.z + t1.z * h1 },
            { x: a1.x - d.x * h1, y: 0, z: a1.z - d.z * h1 },
            a1,
            width
        );
        const backDist = distance(a1, a0);
        const backSteps = Math.max(1, Math.min(16, Math.ceil(backDist / Math.max(6, width))));
        const backMid = Array.from({ length: backSteps }, (_, idx) => {
            const f = idx / backSteps;
            return { x: a1.x + (a0.x - a1.x) * f, y: 0, z: a1.z + (a0.z - a1.z) * f };
        });
        const arc2 = sampleCubicBezier(
            a0,
            { x: a0.x + d.x * h0, y: 0, z: a0.z + d.z * h0 },
            { x: p0.x - t0.x * h0, y: 0, z: p0.z - t0.z * h0 },
            p0,
            width
        );
        candidates.push([...arc1, ...backMid, a0, ...arc2]);
    }

    return candidates;
}

/** Fast live 2D preview of the logical auto-closing return curve while drawing. */
export function previewLogicalClosure(raw: RoadPoint[], settings: RoadTrackSettings): RoadPoint[] {
    if (!settings.closed || !settings.autoCloseLoop || raw.length < 2) return [];
    const cleaned = removeJitterSpikes(raw, settings.width);
    if (cleaned.length < 2) return [];
    const start = cleaned[0], end = cleaned[cleaned.length - 1];
    const D = distance(start, end);
    if (D <= Math.max(settings.width * 2, 8)) return [];
    const { t0, t1 } = endpointTangents(cleaned, settings.width);
    const d = { x: (start.x - end.x) / D, z: (start.z - end.z) / D };
    const dot1 = t1.x * d.x + t1.z * d.z;
    const dot0 = t0.x * d.x + t0.z * d.z;
    const segments = buildClosureSegments(cleaned, settings.width);
    if (!segments.length) return [];
    // When nearly straight / opposing tangents, prefer the outer stadium loop opposite the stroke's slight bow
    if (dot1 < -0.45 && dot0 < -0.45 && segments.length >= 2) {
        const side1 = segments[segments.length - 2];
        const side2 = segments[segments.length - 1];
        const len1 = strokeStats([end, ...side1, start]).totalLen;
        const len2 = strokeStats([end, ...side2, start]).totalLen;
        return len1 <= len2 ? side1 : side2;
    }
    return segments[0];
}

function fitSmoothedPath(rawStroke: RoadPoint[], settings: RoadTrackSettings): RoadPlan {
    const anchors = resample(rawStroke, settings.closed, settings.width);
    if (anchors.length < (settings.closed ? 4 : 2)) return fail('el trazo es muy pequeño o demasiado extenso.');

    // Tier 1: Light, shape-faithful Laplacian smoothing
    let points = anchors;
    let result: RoadPlan = fail('las curvas son demasiado cerradas para este ancho. Amplía el dibujo o reduce el ancho.');
    for (let pass = 0; pass <= 16; pass++) {
        if ([2, 4, 8, 12, 16].includes(pass)) {
            result = planRoad({ ...settings, points, crossingOrderReversed: false });
            if (result.ok) return result;
        }
        points = points.map((p, i) => {
            if (!settings.closed && (i === 0 || i === points.length - 1)) return p;
            const prev = points[(i + points.length - 1) % points.length], next = points[(i + 1) % points.length];
            const q = { x: p.x * 0.5 + (prev.x + next.x) * 0.25, y: 0, z: p.z * 0.5 + (prev.z + next.z) * 0.25 };
            const d = distance(q, anchors[i]), limit = Math.max(2, settings.width * 0.75);
            if (d > limit) { q.x = anchors[i].x + (q.x - anchors[i].x) * limit / d; q.z = anchors[i].z + (q.z - anchors[i].z) * limit / d; }
            return q;
        });
    }

    // Tier 2: Progressively straighten trembling / zigzag segments that are incompatible with this road width
    for (const epsFactor of [0.18, 0.35, 0.55, 0.85, 1.25]) {
        const eps = Math.max(1.5, settings.width * epsFactor);
        const simplified = rdpSimplify(rawStroke, eps, settings.closed);
        if (simplified.length < (settings.closed ? 3 : 2)) continue;
        const simStats = strokeStats(simplified);
        const closedPerimeter = settings.closed
            ? simStats.totalLen + distance(simplified[0], simplified[simplified.length - 1])
            : simStats.totalLen;
        if (closedPerimeter < settings.width * 1.8) continue;

        const stageAnchors = resample(simplified, settings.closed, settings.width);
        if (stageAnchors.length < (settings.closed ? 4 : 2)) continue;

        let pts = stageAnchors;
        for (let pass = 0; pass <= 28; pass++) {
            if ([2, 4, 8, 14, 20, 28].includes(pass)) {
                const candidate = planRoad({ ...settings, points: pts, crossingOrderReversed: false });
                if (candidate.ok) return candidate;
            }
            pts = pts.map((p, i) => {
                if (!settings.closed && (i === 0 || i === pts.length - 1)) return p;
                const prev = pts[(i + pts.length - 1) % pts.length], next = pts[(i + 1) % pts.length];
                const l1 = distance(prev, p), l2 = distance(p, next);
                const dot = l1 > 1e-4 && l2 > 1e-4
                    ? ((p.x - prev.x) * (next.x - p.x) + (p.z - prev.z) * (next.z - p.z)) / (l1 * l2)
                    : 1;
                const isSharpOrLate = dot < 0.78 || pass >= 8;
                const wSelf = isSharpOrLate ? 0.35 : 0.6;
                const wNbr = (1 - wSelf) * 0.5;
                const q = {
                    x: p.x * wSelf + (prev.x + next.x) * wNbr,
                    y: 0,
                    z: p.z * wSelf + (prev.z + next.z) * wNbr
                };
                const limit = isSharpOrLate ? Math.max(3, settings.width * 2.2) : Math.max(2, settings.width * 0.75);
                const d = distance(q, stageAnchors[i]);
                if (d > limit) {
                    q.x = stageAnchors[i].x + (q.x - stageAnchors[i].x) * limit / d;
                    q.z = stageAnchors[i].z + (q.z - stageAnchors[i].z) * limit / d;
                }
                return q;
            });
        }
    }

    return result;
}

/** Bounded smoothing preserves stroke order and endpoints; straightens incompatible jitter and completes auto-closure when enabled. */
export function planFreehandRoad(raw: RoadPoint[], settings: RoadTrackSettings): RoadPlan {
    if (raw.length > 8192 || raw.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return fail('el trazado es demasiado complejo o contiene coordenadas inválidas.');
    if (raw.length < 2) return fail('dibuja un recorrido más largo.');

    const cleanedRaw = removeJitterSpikes(raw, settings.width);
    if (cleanedRaw.length < 2) return fail('dibuja un recorrido más largo.');

    const gap = distance(cleanedRaw[0], cleanedRaw[cleanedRaw.length - 1]);
    const farFromOrigin = settings.closed && gap > Math.max(settings.width * 2, 8);

    if (farFromOrigin && !settings.autoCloseLoop) {
        return fail('acerca el final al inicio para cerrar el circuito, desactiva «Cerrar bucle» o activa «Auto-cerrar circuito».');
    }

    const baseSettings: RoadTrackSettings = { ...settings, bridgeCustomHeights: [] };

    if (farFromOrigin && baseSettings.autoCloseLoop) {
        if (isDegenerateScribble(cleanedRaw, baseSettings, false)) {
            return fail('el trazo es demasiado pequeño o enredado para auto-cerrarlo.');
        }
        const rawStats = strokeStats(cleanedRaw);
        if (rawStats.totalLen < Math.max(8, baseSettings.width * 0.75) || rawStats.maxSpan < Math.max(6, baseSettings.width * 0.5)) {
            return fail('dibuja un recorrido más largo para completar el circuito automáticamente.');
        }

        const returnOptions = buildClosureSegments(cleanedRaw, baseSettings.width);
        let bestPlan: RoadPlan | null = null;
        let bestScore = Infinity;
        let lastError: RoadPlan = fail('no se pudo cerrar el circuito suavemente sin solapamientos.');

        for (const ext of returnOptions) {
            const fullStroke = [...cleanedRaw, ...ext];
            const plan = fitSmoothedPath(fullStroke, baseSettings);
            if (plan.ok) {
                const bridges = plan.settings.autoBridges?.length || 0;
                const totalLength = createRoadCurve(plan.settings).getLength();
                // Strongly prefer zero extra bridges/overpasses added by closure, then shortest clean loop
                const score = bridges * 100000 + totalLength;
                if (score < bestScore) {
                    bestScore = score;
                    bestPlan = plan;
                }
            } else {
                lastError = plan;
            }
        }
        return bestPlan || lastError;
    }

    if (isDegenerateScribble(cleanedRaw, baseSettings, true)) {
        return fail('el trazo es muy pequeño o demasiado enredado para este ancho.');
    }

    return fitSmoothedPath(cleanedRaw, baseSettings);
}

/** Validate the entire finite-width ribbon, including the closing seam and bridge ramps. */
export function planRoad(input: RoadTrackSettings): RoadPlan {
    const settings: RoadTrackSettings = { ...input, pathVersion: 1, tension: 0.5, autoBridges: [], points: input.points.map(p => ({ ...p })) };
    if (!Number.isFinite(settings.width) || settings.width < 1 || settings.width > 100 || !Number.isFinite(settings.curbHeight) || settings.curbHeight < 0 || !Number.isFinite(settings.banking) || Math.abs(settings.banking) > 30) return fail('el ancho, espesor o peralte no es válido.');
    if (settings.points.length < (settings.closed ? 3 : 2) || settings.points.length > 1024 || settings.points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return fail('faltan puntos o el trazado es demasiado complejo.');
    if (settings.heightPoints?.some(p => !Number.isFinite(p.height) || !Number.isFinite(p.distanceNorm))) return fail('el perfil de alturas no es válido.');
    const curve = createRoadCurve(settings), length = curve.getLength();
    const count = Math.max(32, Math.ceil(length / Math.min(1, settings.width / 6)));
    if (!Number.isFinite(length) || length < settings.width * 2 || count > MAX_SAMPLES) return fail('el recorrido es demasiado corto para su ancho o supera el tamaño admitido.');
    const sectionError = checkBanks(settings, length) || checkJumps(settings, length);
    if (sectionError) return fail(sectionError);
    const ds = length / count, points = curve.getSpacedPoints(count);
    const tangents = points.map((_, i) => curve.getTangentAt(i / count));
    for (let i = 0; i < count; i++) {
        const angle = Math.acos(THREE.MathUtils.clamp(tangents[i].dot(tangents[i + 1]), -1, 1));
        if (!Number.isFinite(angle) || angle * settings.width / (2 * ds) > 0.72 || points[i].distanceTo(points[i + 1]) < ds * 0.5) return fail('una curva es demasiado cerrada para este ancho. Amplía esa curva o reduce el ancho.');
    }
    const overlaps: [number, number][] = [];
    const bridges = settings.autoBridges!;
    const cell = settings.width + 2 * ds;
    const grid = new Map<string, number[]>();
    const cross = (a: THREE.Vector3, b: THREE.Vector3) => a.x * b.z - a.z * b.x;
    // Spatial hash bounds the work on long roads; sample spacing is <= 1 m.
    for (let j = 0; j < count; j++) {
        const b = points[j], gx = Math.floor(b.x / cell), gz = Math.floor(b.z / cell);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            for (const i of grid.get(`${gx + dx},${gz + dz}`) || []) {
                if (arcDistance(i * ds, j * ds, length, settings.closed) < settings.width * 2.5) continue;
                if (points[i].distanceTo(b) > cell) continue;
                overlaps.push([i, j]);
                if (overlaps.length > 80000) return fail('hay demasiados tramos superpuestos. Simplifica el dibujo.');
                const r = points[i + 1].clone().sub(points[i]), s = points[j + 1].clone().sub(b), delta = b.clone().sub(points[i]);
                const denom = cross(r, s);
                if (Math.abs(denom) < 1e-8) continue;
                const t = cross(delta, s) / denom, u = cross(delta, r) / denom;
                if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
                const norm = (v: number) => settings.closed && v > 1 - 1e-6 ? 0 : THREE.MathUtils.clamp(v, 0, 1);
                const aNorm = norm((i + t) / count), bNorm = norm((j + u) / count);
                const lower = settings.crossingOrderReversed ? Math.max(aNorm, bNorm) : Math.min(aNorm, bNorm);
                const upper = settings.crossingOrderReversed ? Math.min(aNorm, bNorm) : Math.max(aNorm, bNorm);
                if (bridges.some(v => Math.abs(v.upper - upper) * length < ds * 2 && Math.abs(v.lower - lower) * length < ds * 2)) continue;
                const sin = Math.abs(denom) / (r.length() * s.length());
                if (sin < 0.3 || bridges.length >= 12) return fail('los cruces son demasiado paralelos o numerosos. Sepáralos y deja espacio para las rampas.');
                const clearance = 5 + settings.curbHeight + settings.width * Math.abs(Math.sin(settings.banking * Math.PI / 180)) + 0.5;
                const plateau = (settings.width + 2 * ds) / sin;
                const ramp = clearance * 1.875 / 0.14;
                if (plateau + ramp > length / 2 || (!settings.closed && (upper * length < plateau + ramp || (1 - upper) * length < plateau + ramp))) return fail('no hay recorrido suficiente para subir y bajar suavemente en el cruce. Alarga las aproximaciones.');
                const customH = input.bridgeCustomHeights?.[bridges.length];
                const hasCustom = typeof customH === 'number' && Number.isFinite(customH) && customH > clearance;
                const bridgeH = hasCustom ? customH : clearance;
                const maxAvailRamp = (settings.closed ? length / 2 : Math.min(upper * length, (1 - upper) * length)) - plateau - 1;
                const finalRamp = hasCustom ? Math.min(Math.max(ramp, bridgeH * 1.875 / 0.22), Math.max(ramp, maxAvailRamp)) : ramp;
                bridges.push({ lower, upper, plateau, ramp: finalRamp, height: bridgeH });
            }
        }
        const key = `${gx},${gz}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key)!.push(j);
    }
    // Solve crossing constraints in stroke order, accounting for nearby ramps, manual heights and sloped intersection footprints.
    const clearance = 5 + settings.curbHeight + settings.width * Math.abs(Math.sin(settings.banking * Math.PI / 180)) + 0.5;
    for (let pass = 0; pass < 8; pass++) {
        for (const bridge of bridges) {
            let minGap = evaluateRoadHeight(bridge.upper, settings, length).height - evaluateRoadHeight(bridge.lower, settings, length).height;
            const spanU = (bridge.plateau + settings.width) / Math.max(1, length);
            for (const [i, j] of overlaps) {
                const uI = i / count, uJ = j / count;
                const upperIsJ = arcDistance(uJ * length, bridge.upper * length, length, settings.closed) <= spanU * length &&
                    arcDistance(uI * length, bridge.lower * length, length, settings.closed) <= spanU * length;
                const upperIsI = arcDistance(uI * length, bridge.upper * length, length, settings.closed) <= spanU * length &&
                    arcDistance(uJ * length, bridge.lower * length, length, settings.closed) <= spanU * length;
                if (upperIsJ) {
                    const g = evaluateRoadHeight(uJ, settings, length).height - evaluateRoadHeight(uI, settings, length).height;
                    if (g < minGap) minGap = g;
                } else if (upperIsI) {
                    const g = evaluateRoadHeight(uI, settings, length).height - evaluateRoadHeight(uJ, settings, length).height;
                    if (g < minGap) minGap = g;
                }
            }
            const deficit = clearance - minGap;
            if (deficit > 0.001) {
                const gain = 1 - bridgeWeight(bridge.lower * length, bridge, length, settings.closed).value;
                if (gain < 0.25) return fail('los cruces están demasiado juntos para mantener libre el paso inferior.');
                bridge.height += deficit / gain;
            }
        }
    }
    for (const j of settings.jumps ?? []) {
        if (bridges.some(b => [b.upper,b.lower].some(u=>u >= j.start-b.plateau/length && u <= j.end+b.plateau/length)))
            return fail("mueve el corte fuera del cruce a desnivel.");
        for (const [edge,run] of [[j.start,-j.launch.run],[j.end,j.landing.run]]) {
            for (let k=0;k<=32;k++) {
                const h = evaluateRoadHeight(edge+run*k/(32*length),settings,length);
                if (!Number.isFinite(h.height) || Math.abs(h.slope/length)>MAX_MANUAL_GRADE)
                    return fail("la rampa es demasiado pronunciada. Alárgala o reduce la altura de la punta.");
            }
        }
    }
    const gapAt = (u: number) => settings.jumps?.some(j => u>j.start && u<j.end);
    const heights = points.map((_, i) => evaluateRoadHeight(i / count, settings, length));
    const hasManualHeights = Boolean(settings.heightPoints?.some(hp => Math.abs(hp.height || 0) > 1e-4));
    const hasCustomBridges = Boolean(settings.bridgeCustomHeights?.some(h => typeof h === 'number' && Number.isFinite(h) && h > clearance));
    const gradeLimit = (hasManualHeights || hasCustomBridges || settings.banks?.some(b => b.lift)) ? MAX_MANUAL_GRADE : MAX_GRADE;
    const tooSteep = heights.some((h, i) => {
        const u = i / count;
        if (gapAt(u)) return false;
        const ramp = settings.jumps?.some(j => u >= j.start - j.launch.run / length && u <= j.end + j.landing.run / length);
        return !Number.isFinite(h.height) || Math.abs(h.slope / length) > (ramp ? MAX_MANUAL_GRADE : gradeLimit);
    });
    if (tooSteep) return fail('las pendientes serían demasiado fuertes. Separa los puntos de altura o alarga las rampas.');
    for (const bridge of bridges) {
        if (evaluateRoadHeight(bridge.upper, settings, length).height - evaluateRoadHeight(bridge.lower, settings, length).height < clearance - 0.01) return fail('no se puede mantener el orden de los pasos superiores. Separa los cruces.');
    }
    // Check both surface triangles at the same (or finer) spacing as the mesh.
    // This also catches folds caused by combined banking and height changes.
    const edges = points.map((p, i) => {
        const bank = THREE.MathUtils.degToRad(bankAt(i / count, settings).degrees);
        const tangent = tangents[i].clone();
        tangent.y = heights[i].slope / length;
        tangent.normalize();
        const lateral = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        const normal = lateral.clone().cross(tangent).normalize();
        const offset = lateral.multiplyScalar(Math.cos(bank)).addScaledVector(normal, Math.sin(bank)).multiplyScalar(settings.width / 2);
        const center = new THREE.Vector3(p.x, heights[i].height, p.z);
        return [center.clone().sub(offset), center.clone().add(offset), offset.clone().cross(tangent).normalize()];
    });
    for (let i = 0; i < count; i++) {
        if (gapAt(i/count) || gapAt((i+1)/count)) continue;
        const [a, b, n] = edges[i], [c, d, next] = edges[i + 1];
        // A vertical or inverted surface is valid if the triangles face its local normal.
        const up = settings.banks?.length ? n.clone().add(next).normalize() : new THREE.Vector3(0, 1, 0);
        if (b.clone().sub(a).cross(c.clone().sub(a)).dot(up) <= 1e-6 || d.clone().sub(b).cross(c.clone().sub(b)).dot(up) <= 1e-6) return fail('el ancho y la inclinación doblarían los bordes. Reduce el peralte o amplía la curva.');
    }
    for (const [i, j] of overlaps) {
        const needed = settings.banks?.length ? 5.5 + settings.curbHeight +
            Math.abs(edges[i][0].y - heights[i].height) + Math.abs(edges[j][0].y - heights[j].height) : clearance;
        if (Math.abs(heights[j].height - heights[i].height) < needed - 0.1) return fail('hay tramos que se solapan sin espacio para un paso inferior. Separa las líneas o amplía el recorrido.');
    }
    return { ok: true, settings };
}
