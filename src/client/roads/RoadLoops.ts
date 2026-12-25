import { bankAt } from "./RoadBanking";
import * as THREE from "three";
import { createRoadCurve, evaluateRoadHeight } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

export interface RoadLoop {
    id: string;
    u: number;             // anchor on the original plan, independent of other loops
    radius: number;
    entry: number;
    exit: number;
    rise: number;          // exit height relative to loop foot
    side: 1 | -1;
    gap: number;
    assist?: boolean;
}

export type LoopSpan = { base: number; start: number; end: number; loop: RoadLoop };

export function newRoadLoop(width: number, u: number): RoadLoop {
    const run = Math.ceil(Math.max(10, width * 2.05));
    return { id: THREE.MathUtils.generateUUID(), u, radius: Math.ceil(Math.max(9, width * 1.1)),
        entry: run, exit: run, rise: 0, side: 1, gap: 1.5, assist: true };
}

// Road tools remain in plan distance. The mesh and checkpoint system use distance
// travelled, including each turn. Only the loop itself consumes extra stations.
export function loopLayout(settings: RoadTrackSettings, baseLength: number) {
    const spans: LoopSpan[] = [];
    let extra = 0;
    for (const loop of [...(settings.loops ?? [])].sort((a, b) => a.u - b.u)) {
        const base = loop.u * baseLength;
        const start = base + extra;
        extra += 2 * Math.PI * loop.radius;
        spans.push({ loop, base, start, end: base + extra });
    }
    const length = baseLength + extra;
    const travelU = (u: number) => {
        let s = u * baseLength;
        for (const span of spans) if (u > span.loop.u) s += span.end - span.start;
        return s / length;
    };
    return { spans, length, travelU };
}

export function checkLoops(settings: RoadTrackSettings): string {
    if (!settings.loops?.length) return "";
    if (settings.points.length < 2) return "Dibuja una pista antes de añadir un loop.";
    if (settings.loops.length > 32) return "Esta pista admite hasta 32 loops.";
    const curve = createRoadCurve(settings), length = curve.getLength();
    const width = settings.width;
    let limit = 0;
    for (const [i, { loop, base }] of loopLayout(settings, length).spans.entries()) {
        const { radius, rise, gap, entry, exit, side } = loop;
        const name = "Loop " + (i + 1) + " · ";
        if (![base, radius, rise, gap, entry, exit].every(Number.isFinite) || gap < 0.5 || gap > 12 ||
            Math.abs(side) !== 1 || entry > 300 || exit > 300) return name + "Revisa las dimensiones.";
        const minRadius = Math.max(6, Math.ceil((width + gap) * 0.7), Math.ceil(Math.abs(rise) * 1.5));
        if (radius < minRadius || radius > 80) return name + "El radio debe estar entre " + minRadius + " y 80 m para este ancho y desnivel.";
        const minRun = Math.ceil(Math.max(8, 1.55 * Math.sqrt(width * (width + gap))));
        if (entry < minRun || exit < minRun || exit < Math.abs(rise) * 2.5)
            return name + "Usa al menos " + minRun + " m de entrada y " + Math.max(minRun, Math.ceil(Math.abs(rise) * 2.5)) + " m de salida.";
        if (base - entry < limit || base + exit > length)
            return name + "Falta espacio. Deja " + entry + " m antes y " + exit + " m después, sin otros loops.";
        limit = base + exit;
        if (settings.hasFinishLine && Math.abs((settings.finishLineDistanceNorm || 0) * length - base) < 2)
            return name + "Separa la meta del pie del loop.";
        for (const bridge of settings.autoBridges ?? []) {
            if ([bridge.upper, bridge.lower].some(u => u * length > base - entry - width && u * length < limit + width))
                return name + "Elige una recta alejada del cruce.";
        }
        const tangent = curve.getTangentAt(loop.u);
        const h = evaluateRoadHeight(loop.u, settings, length).height;
        for (let k = -12; k <= 12; k++) {
            const s = k / 12 * (k < 0 ? entry : exit);
            const u = (base + s) / length;
            if (curve.getTangentAt(u).dot(tangent) < 0.87 ||
                Math.abs(evaluateRoadHeight(u, settings, length).height - h) > 0.3 * Math.abs(s) + 0.05)
                return name + "Busca una zona más recta y con menos pendiente.";
        }
    }
    return "";
}

const ease = (v: number) => THREE.MathUtils.smootherstep(v, 0, 1);
const vertical = new THREE.Vector3(0, 1, 0);

/** A full vertical revolution, with lateral separation at the two feet.
 * The normal rotates with the circle, including through the vertical tangents.
 * Projecting onto the horizontal plane here would flip the road upside down. */
export function loopPath(settings: RoadTrackSettings, offset = { x: 0, y: 0, z: 0 }) {
    const curve = createRoadCurve(settings, offset);
    const baseLength = curve.getLength();
    const layout = loopLayout(settings, baseLength);
    const feet = layout.spans.map(span => {
        const center = curve.getPointAt(span.loop.u);
        center.y = evaluateRoadHeight(span.loop.u, settings, baseLength).height - offset.y;
        const along = curve.getTangentAt(span.loop.u);
        const across = new THREE.Vector3(-along.z, 0, along.x);
        return { ...span, center, along, across, shift: span.loop.side * (settings.width + span.loop.gap) / 2 };
    });
    const station = (s: number) => {
        let extra = 0, blend = 0, shift = 0, y = 0;
        for (const f of feet) {
            const { start, end, loop } = f;
            if (s < start - loop.entry) break;
            if (s > end + loop.exit) { extra += end - start; continue; }
            if (s >= start && s <= end) {
                const t = (s - start) / (end - start), a = 2 * Math.PI * t;
                const center = f.center.clone().addScaledVector(f.along, loop.radius * Math.sin(a))
                    .addScaledVector(f.across, f.shift * (2 * ease(t) - 1));
                center.y += loop.radius * (1 - Math.cos(a)) + loop.rise * ease(t);
                const normal = vertical.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.along, -Math.sin(a));
                return { center, normal, bank: 0 };
            }
            const outgoing = s > end;
            if (outgoing) extra += end - start;
            blend = ease(1 - (outgoing ? (s - end) / loop.exit : (start - s) / loop.entry));
            shift = (outgoing ? 1 : -1) * f.shift * blend;
            y = f.center.y + (outgoing ? loop.rise : 0);
            break;
        }
        const u = THREE.MathUtils.clamp((s - extra) / baseLength, 0, 1);
        const center = curve.getPointAt(u);
        const forward = curve.getTangentAt(u);
        center.x -= forward.z * shift;
        center.z += forward.x * shift;
        center.y = THREE.MathUtils.lerp(evaluateRoadHeight(u, settings, baseLength).height - offset.y, y, blend);
        return { center, normal: vertical, bank: (1 - blend) * THREE.MathUtils.degToRad(bankAt(u, settings).degrees) };
    };
    const frame = (u: number) => {
        const s = u * layout.length;
        const { center, normal, bank } = station(s);
        const T = station(Math.min(layout.length, s + 0.04)).center.sub(station(Math.max(0, s - 0.04)).center).normalize();
        const B = T.clone().cross(normal).normalize().applyAxisAngle(T, -bank);
        return { center3D: center, B, T, N: B.clone().cross(T).normalize() };
    };
    return { ...layout, frame, baseLength };
}
