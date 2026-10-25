import * as THREE from "three";
import { type MapTextureSettings, normalizeTextureSettings } from "../utils/TextureMapping";

export interface RoadPoint {
    x: number;
    y: number;
    z: number;
    banking?: number;
    width?: number;
}

export interface HeightKeypoint {
    distanceNorm: number; // 0.0 to 1.0 along the track
    height: number;       // meters
}

export interface RoadTrackSettings {
    name: string;
    width: number;           // total road width in meters (default 12)
    closed: boolean;         // closed loop circuit or open street
    resolution: number;      // distance between spline sample points (default 1.5)
    tension: number;         // CatmullRom tension (0.0 to 1.0, default 0.5)
    elevation: number;       // base elevation Y above terrain (default 0.18)
    banking: number;         // global banking angle in degrees (default 0)
    asphaltColor?: string | null;    // default "#1c1d22", null/empty for no base color (raw textures)
    whiteLineColor: string;  // default "#f2f4f8"
    whiteLineWidth: number;  // relative width (default 0.035)
    whiteLineInset: number;  // inset from road edge (default 0.07)
    hasCenterLine: boolean;  // center dashed lane divider (default false)
    centerLineDashLength?: number; // length of each dash (default 60)
    centerLineGapLength?: number;  // gap between dashes (default 45)
    centerLineWidth?: number;      // relative dash width (default 0.55)
    centerLineColor?: string;      // color of dashed line (default "#f4f6fa")
    hasFinishLine?: boolean;       // checkered racing finish line (default false)
    finishLineWidth?: number;      // width along track in meters (default 1.4)
    finishLineDistanceNorm?: number; // position along circuit: 0.0 to 1.0 (default 0.0)
    worldPosition?: { x: number; y: number; z: number }; // persistent 3D world coordinates
    worldRotation?: { x: number; y: number; z: number }; // persistent 3D world rotation in radians
    curbHeight: number;      // 3D edge thickness (default 0.22)
    texturePath?: string | null;
    textureAssetId?: string | null;
    textureSettings?: MapTextureSettings;
    points: RoadPoint[];
    heightPoints: HeightKeypoint[];
}

export function getDefaultRoadSettings(): RoadTrackSettings {
    return {
        name: "Pista 1",
        width: 12,
        closed: true,
        resolution: 1.5,
        tension: 0.5,
        elevation: 0.18,
        banking: 0,
        asphaltColor: "#1c1d22",
        whiteLineColor: "#f2f4f8",
        whiteLineWidth: 0.035,
        whiteLineInset: 0.07,
        hasCenterLine: false,
        centerLineDashLength: 60,
        centerLineGapLength: 45,
        centerLineWidth: 0.55,
        centerLineColor: "#f4f6fa",
        hasFinishLine: false,
        finishLineWidth: 1.4,
        finishLineDistanceNorm: 0.0,
        worldPosition: undefined,
        worldRotation: undefined,
        curbHeight: 0.22,
        texturePath: null,
        textureAssetId: null,
        textureSettings: normalizeTextureSettings(null),
        points: createDefaultGPPoints(),
        heightPoints: [
            { distanceNorm: 0.0, height: 0 },
            { distanceNorm: 0.25, height: 0 },
            { distanceNorm: 0.5, height: 0 },
            { distanceNorm: 0.75, height: 0 },
            { distanceNorm: 1.0, height: 0 }
        ]
    };
}

/**
 * Creates default circuit centered around (0,0)
 */
export function createDefaultGPPoints(): RoadPoint[] {
    return [
        { x: -50, y: 0, z: -10 },
        { x: -40, y: 0, z: -55 },
        { x: -10, y: 0, z: -70 },
        { x: 30, y: 0, z: -60 },
        { x: 75, y: 0, z: -35 },
        { x: 80, y: 0, z: -10 },
        { x: 45, y: 0, z: 15 },
        { x: 10, y: 0, z: 50 },
        { x: -20, y: 0, z: 35 },
        { x: -55, y: 0, z: 15 }
    ];
}

/**
 * Generates preset track geometries centered around (0,0)
 */
export function createPresetShape(shape: string): RoadPoint[] {
    switch (shape) {
        case "oval": {
            const points: RoadPoint[] = [];
            const r = 40;
            const straight = 50;
            for (let i = 0; i <= 6; i++) {
                const angle = Math.PI / 2 + (i / 6) * Math.PI;
                points.push({ x: -straight + Math.cos(angle) * r, y: 0, z: Math.sin(angle) * r });
            }
            for (let i = 0; i <= 6; i++) {
                const angle = -Math.PI / 2 + (i / 6) * Math.PI;
                points.push({ x: straight + Math.cos(angle) * r, y: 0, z: Math.sin(angle) * r });
            }
            return points;
        }

        case "figure8": {
            const points: RoadPoint[] = [];
            const count = 16;
            const a = 65;
            for (let i = 0; i < count; i++) {
                const t = (i / count) * Math.PI * 2;
                const scale = a * Math.cos(t) / (1 + Math.sin(t) * Math.sin(t));
                const x = scale;
                const z = scale * Math.sin(t);
                const y = Math.sin(t * 2) > 0.5 ? 4.0 : 0.0;
                points.push({ x, y, z });
            }
            return points;
        }

        case "rounded_rect": {
            return [
                { x: -50, y: 0, z: -40 },
                { x: 50, y: 0, z: -40 },
                { x: 60, y: 0, z: -30 },
                { x: 60, y: 0, z: 30 },
                { x: 50, y: 0, z: 40 },
                { x: -50, y: 0, z: 40 },
                { x: -60, y: 0, z: 30 },
                { x: -60, y: 0, z: -30 }
            ];
        }

        case "circle": {
            const points: RoadPoint[] = [];
            const count = 12;
            const r = 55;
            for (let i = 0; i < count; i++) {
                const angle = (i / count) * Math.PI * 2;
                points.push({ x: Math.cos(angle) * r, y: 0, z: Math.sin(angle) * r });
            }
            return points;
        }

        case "s_curve": {
            return [
                { x: -70, y: 0, z: -30 },
                { x: -40, y: 0, z: 25 },
                { x: -10, y: 0, z: -25 },
                { x: 25, y: 0, z: 30 },
                { x: 65, y: 0, z: -20 },
                { x: 90, y: 0, z: 0 }
            ];
        }

        case "straight": {
            return [
                { x: -80, y: 0, z: 0 },
                { x: -30, y: 0, z: 0 },
                { x: 20, y: 0, z: 0 },
                { x: 80, y: 0, z: 0 }
            ];
        }

        case "gp":
        default:
            return createDefaultGPPoints();
    }
}

/**
 * Calculates bounding center of points
 */
export function calculatePointsCenter(points: RoadPoint[]): { x: number; y: number; z: number } {
    if (!points || points.length === 0) return { x: 0, y: 0, z: 0 };
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if ((p.y || 0) < minY) minY = (p.y || 0);
        if ((p.y || 0) > maxY) maxY = (p.y || 0);
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
    }

    return {
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        z: (minZ + maxZ) / 2
    };
}

/**
 * Calculates total 3D length of track points
 */
export function calculateTrackLength(points: RoadPoint[], closed: boolean): number {
    if (!points || points.length < 2) return 0;
    let length = 0;
    for (let i = 0; i < points.length - 1; i++) {
        const dx = points[i + 1].x - points[i].x;
        const dy = points[i + 1].y - points[i].y;
        const dz = points[i + 1].z - points[i].z;
        length += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    if (closed && points.length > 2) {
        const last = points[points.length - 1];
        const first = points[0];
        const dx = first.x - last.x;
        const dy = first.y - last.y;
        const dz = first.z - last.z;
        length += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    return length;
}

/**
 * Ramer-Douglas-Peucker 2D path simplification to clean freehand drawn points
 */
export function simplifyPath(points: RoadPoint[], tolerance: number = 2.0): RoadPoint[] {
    if (points.length <= 2) return points;

    let dmax = 0;
    let index = 0;
    const end = points.length - 1;

    for (let i = 1; i < end; i++) {
        const d = perpendicularDistance(points[i], points[0], points[end]);
        if (d > dmax) {
            index = i;
            dmax = d;
        }
    }

    if (dmax > tolerance) {
        const recResults1 = simplifyPath(points.slice(0, index + 1), tolerance);
        const recResults2 = simplifyPath(points.slice(index), tolerance);
        return recResults1.slice(0, recResults1.length - 1).concat(recResults2);
    } else {
        return [points[0], points[end]];
    }
}

function perpendicularDistance(p: RoadPoint, p1: RoadPoint, p2: RoadPoint): number {
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq === 0) {
        const px = p.x - p1.x;
        const pz = p.z - p1.z;
        return Math.sqrt(px * px + pz * pz);
    }
    const t = Math.max(0, Math.min(1, ((p.x - p1.x) * dx + (p.z - p1.z) * dz) / lenSq));
    const projX = p1.x + t * dx;
    const projZ = p1.z + t * dz;
    const distSq = (p.x - projX) * (p.x - projX) + (p.z - projZ) * (p.z - projZ);
    return Math.sqrt(distSq);
}

/**
 * Evaluates smooth C1 continuous cubic Hermite elevation profile and slope.
 * If closed is true, wraps boundary distance 0.0 and 1.0 seamlessly.
 */
export function evaluateHeightProfile(
    normDist: any,
    keypoints: any,
    closed: boolean = true
): { height: number; slope: number } {
    // Defensive check: swap if arguments were accidentally inverted
    if (Array.isArray(normDist) && typeof keypoints === "number") {
        const temp = normDist;
        normDist = keypoints;
        keypoints = temp;
    }

    if (!keypoints || !Array.isArray(keypoints) || keypoints.length === 0) {
        return { height: 0, slope: 0 };
    }
    if (keypoints.length === 1) {
        return { height: Number(keypoints[0]?.height) || 0, slope: 0 };
    }

    let u = typeof normDist === "number" ? normDist : (parseFloat(normDist) || 0);

    // Wrap normDist into [0, 1] if closed
    if (closed) {
        u = ((u % 1.0) + 1.0) % 1.0;
    } else {
        u = Math.max(0, Math.min(1, u));
    }

    // Ensure sorted copy
    const sorted = [...keypoints]
        .filter(kp => kp && typeof kp.distanceNorm === "number")
        .sort((a, b) => a.distanceNorm - b.distanceNorm);

    if (sorted.length === 0) {
        return { height: 0, slope: 0 };
    }
    if (sorted.length === 1) {
        return { height: sorted[0].height || 0, slope: 0 };
    }

    // If closed, ensure start and end heights match seamlessly
    if (closed) {
        sorted[sorted.length - 1] = {
            distanceNorm: 1.0,
            height: sorted[0].height
        };
    }

    // Find segment
    let idx = 0;
    while (idx < sorted.length - 2 && sorted[idx + 1].distanceNorm < u) {
        idx++;
    }

    const pA = sorted[idx];
    const pB = sorted[idx + 1];
    const deltaU = pB.distanceNorm - pA.distanceNorm;
    if (deltaU <= 0.0001) {
        return { height: pA.height, slope: 0 };
    }

    const t = Math.max(0, Math.min(1, (u - pA.distanceNorm) / deltaU));

    // Catmull-Rom / Hermite tangent estimation at endpoints
    const n = sorted.length;
    const pPrev = closed ? sorted[(idx - 1 + n) % n] : sorted[Math.max(0, idx - 1)];
    const pNext = closed ? sorted[(idx + 2) % n] : sorted[Math.min(n - 1, idx + 2)];

    // Tangents m0 and m1
    const m0 = (pB.height - pPrev.height) * 0.5;
    const m1 = (pNext.height - pA.height) * 0.5;

    // Cubic Hermite basis functions
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    const height = h00 * pA.height + h10 * m0 + h01 * pB.height + h11 * m1;

    // Derivative dh/du
    const dh00 = 6 * t2 - 6 * t;
    const dh10 = 3 * t2 - 4 * t + 1;
    const dh01 = -6 * t2 + 6 * t;
    const dh11 = 3 * t2 - 2 * t;

    const slope = (dh00 * pA.height + dh10 * m0 + dh01 * pB.height + dh11 * m1) / deltaU;

    return { height, slope };
}

/**
 * Intelligently smooths and refines freehand drawn stroke points:
 * 1. Handles closed loops without redundant duplicate endpoints.
 * 2. Resamples polyline by uniform arc-length (optimal spacing ~16-24m).
 * 3. Applies iterative Laplacian smoothing to eliminate jitter while preserving circuit shape.
 * 4. Ensures minimum turning radius to prevent inner-curb overlaps / self-intersections.
 */
export function smoothAndRefineTrackPoints(
    rawPoints: RoadPoint[],
    closed: boolean = true,
    roadWidth: number = 12
): RoadPoint[] {
    if (!rawPoints || rawPoints.length < 3) return rawPoints || [];

    // 1. Remove jittery micro-steps (< 1.5m)
    let filtered: RoadPoint[] = [rawPoints[0]];
    for (let i = 1; i < rawPoints.length; i++) {
        const last = filtered[filtered.length - 1];
        const dist = Math.hypot(rawPoints[i].x - last.x, rawPoints[i].z - last.z);
        if (dist >= 1.5) {
            filtered.push(rawPoints[i]);
        }
    }
    if (filtered.length < 3) return filtered;

    // 2. Loop closure deduplication
    if (closed) {
        const first = filtered[0];
        const last = filtered[filtered.length - 1];
        const endDist = Math.hypot(first.x - last.x, first.z - last.z);
        // If the stroke ends near the start point, remove the redundant end point
        if (endDist < 25.0 && filtered.length > 3) {
            filtered.pop();
        }
    }

    // 3. Compute cumulative arc-length
    const arcLengths: number[] = [0];
    for (let i = 0; i < filtered.length - 1; i++) {
        const d = Math.hypot(filtered[i + 1].x - filtered[i].x, filtered[i + 1].z - filtered[i].z);
        arcLengths.push(arcLengths[i] + d);
    }
    if (closed && filtered.length > 2) {
        const d = Math.hypot(filtered[0].x - filtered[filtered.length - 1].x, filtered[0].z - filtered[filtered.length - 1].z);
        arcLengths.push(arcLengths[arcLengths.length - 1] + d);
    }
    const totalLength = arcLengths[arcLengths.length - 1];
    if (totalLength < 10) return filtered;

    // 4. Determine optimal number of control points (ideal spacing 16-26m)
    const targetSpacing = Math.max(14, Math.min(26, totalLength / 18));
    const pointCount = Math.max(closed ? 8 : 4, Math.round(totalLength / targetSpacing));

    // Sample along polyline at uniform distances
    const resampled: RoadPoint[] = [];
    for (let i = 0; i < pointCount; i++) {
        const targetDist = (i / (closed ? pointCount : pointCount - 1)) * totalLength;
        // Interpolate along polyline
        let segIdx = 0;
        while (segIdx < arcLengths.length - 2 && arcLengths[segIdx + 1] < targetDist) {
            segIdx++;
        }
        const segStartDist = arcLengths[segIdx];
        const segEndDist = arcLengths[segIdx + 1];
        const segLen = segEndDist - segStartDist;
        const t = segLen > 0.0001 ? (targetDist - segStartDist) / segLen : 0;

        const pA = filtered[segIdx % filtered.length];
        const pB = filtered[(segIdx + 1) % filtered.length];
        resampled.push({
            x: pA.x + (pB.x - pA.x) * t,
            y: (pA.y || 0) + ((pB.y || 0) - (pA.y || 0)) * t,
            z: pA.z + (pB.z - pA.z) * t
        });
    }

    // 5. Laplacian smoothing iterations (preserves circuit shape, eliminates noise)
    let smoothed = resampled;
    const passes = 3;
    const weight = 0.32;
    for (let p = 0; p < passes; p++) {
        const next: RoadPoint[] = [];
        const n = smoothed.length;
        for (let i = 0; i < n; i++) {
            if (!closed && (i === 0 || i === n - 1)) {
                next.push(smoothed[i]);
                continue;
            }
            const prev = smoothed[(i - 1 + n) % n];
            const curr = smoothed[i];
            const nxt = smoothed[(i + 1) % n];

            const avgX = (prev.x + nxt.x) * 0.5;
            const avgZ = (prev.z + nxt.z) * 0.5;

            next.push({
                x: curr.x * (1 - weight) + avgX * weight,
                y: curr.y || 0,
                z: curr.z * (1 - weight) + avgZ * weight
            });
        }
        smoothed = next;
    }

    // 6. Fillet tight corners to respect minimum turning radius (preventing inner-edge fold)
    const minTurnRadius = (roadWidth / 2) * 1.25;
    const n = smoothed.length;
    for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) continue;
        const prev = smoothed[(i - 1 + n) % n];
        const curr = smoothed[i];
        const nxt = smoothed[(i + 1) % n];

        const v1x = curr.x - prev.x;
        const v1z = curr.z - prev.z;
        const v2x = nxt.x - curr.x;
        const v2z = nxt.z - curr.z;
        const l1 = Math.hypot(v1x, v1z);
        const l2 = Math.hypot(v2x, v2z);
        if (l1 < 0.1 || l2 < 0.1) continue;

        // Angle between incoming and outgoing direction
        const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
        // If angle is sharp (dot < 0.25, i.e. turn > ~75 degrees)
        if (dot < 0.25) {
            // Push apex outward along angle bisector
            const bX = (v1x / l1 - v2x / l2);
            const bZ = (v1z / l1 - v2z / l2);
            const bLen = Math.hypot(bX, bZ);
            if (bLen > 0.01) {
                const pushDist = Math.min(minTurnRadius * 0.4, (1 - dot) * 3.5);
                curr.x -= (bX / bLen) * pushDist;
                curr.z -= (bZ / bLen) * pushDist;
            }
        }
    }

    return smoothed;
}
