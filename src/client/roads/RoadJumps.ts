import { MathUtils } from "three";
import type { RoadTrackSettings } from "./RoadTrackData";

export interface RampTip {
    run: number; // horizontal length in metres
    rise: number; // offset from the original profile at the lip
    angle: number; // signed grade in the direction of travel, in degrees
}
export interface RoadJump {
    id: string;
    start: number;
    end: number;
    launch: RampTip;
    landing: RampTip;
}

export function newJump(start: number, end: number, settings: RoadTrackSettings, length: number): RoadJump {
    let left = 0,
        right = 1;
    const reserve = (a: number, b: number) => {
        if (b <= start) left = Math.max(left, b);
        if (a >= end) right = Math.min(right, a);
    };
    for (const j of settings.jumps ?? []) reserve(j.start - j.launch.run / length, j.end + j.landing.run / length);
    for (const b of settings.banks ?? []) reserve(b.start, b.end);
    for (const l of settings.loops ?? []) reserve(l.u - l.entry / length, l.u + l.exit / length);
    const tip = (space: number, angle: number) => {
        const run = Math.max(2, Math.min(14, Math.floor(space * length * 5) / 10));
        return { run, angle, rise: Math.round(run * Math.tan(MathUtils.degToRad(Math.abs(angle))) * 5) / 10 };
    };
    return { id: MathUtils.generateUUID(), start, end, launch: tip(start - left, 20), landing: tip(right - end, -10) };
}

export function checkJumps(settings: RoadTrackSettings, length: number) {
    let previous = 0;
    for (const j of [...(settings.jumps ?? [])].sort((a, b) => a.start - b.start)) {
        if (![j.start, j.end].every(Number.isFinite) || (j.end - j.start) * length < 1.5 - 1e-6)
            return "Arrastra al menos 1,5 m para abrir un corte.";
        for (const tip of [j.launch, j.landing]) {
            if (![tip?.run, tip?.rise, tip?.angle].every(Number.isFinite) || tip.run < 2 || Math.abs(tip.angle) > 50)
                return "Usa rampas de al menos 2 m y ángulos entre −50° y 50°.";
        }
        const a = j.start - j.launch.run / length,
            b = j.end + j.landing.run / length;
        if (a < -1e-7 || b > 1 + 1e-7) return "Acorta las rampas o aleja el corte de los extremos de la pista.";
        if (a < previous - 1e-7) return "Las rampas de dos saltos se cruzan. Acórtalas o separa los cortes.";
        previous = b;
        if (
            settings.loops?.some((l) => a < l.u + l.exit / length && b > l.u - l.entry / length) ||
            settings.banks?.some((bank) => a < bank.end && b > bank.start)
        )
            return "Separa el salto y sus rampas de los loops y peraltes por tramo.";
        if (
            settings.hasFinishLine &&
            Math.abs((j.start + j.end) / 2 - (settings.finishLineDistanceNorm ?? 0)) * length <
                ((j.end - j.start) * length) / 2 + (settings.finishLineWidth || 1.4) / 2
        )
            return "El corte coincide con la meta. Mueve el corte o la línea de meta.";
    }
    return "";
}

type Height = { height: number; slope: number };
// Cubic Hermite correction: zero displacement and derivative at the join,
// independent height and absolute road angle at the lip. Slopes are dy/du.
export function jumpProfile(u: number, length: number, jumps: RoadJump[], base: (v: number) => Height): Height {
    for (const j of jumps) {
        if (u < j.start - j.launch.run / length || u > j.end + j.landing.run / length) continue;
        if (u > j.start && u < j.end) {
            // Virtual centreline for race progress and off-track recovery only.
            const y0 = base(j.start).height + j.launch.rise,
                y1 = base(j.end).height + j.landing.rise;
            // Loop frames estimate their tangent on both sides of a station.
            // Continue each tip briefly so the virtual chord cannot tilt the deck.
            const inset = 0.05 / length;
            const from = Math.tan(MathUtils.degToRad(j.launch.angle)) * length;
            const to = Math.tan(MathUtils.degToRad(j.landing.angle)) * length;
            if (u - j.start < inset) return { height: y0 + (u - j.start) * from, slope: from };
            if (j.end - u < inset) return { height: y1 + (u - j.end) * to, slope: to };
            const slope = (y1 - y0 - inset * (from + to)) / (j.end - j.start - 2 * inset);
            return { height: y0 + inset * from + (u - j.start - inset) * slope, slope };
        }
        const before = u <= j.start;
        const tip = before ? j.launch : j.landing;
        const lip = before ? j.start : j.end;
        const span = ((before ? 1 : -1) * tip.run) / length;
        const t = 1 + (u - lip) / span;
        const tangent = (Math.tan(MathUtils.degToRad(tip.angle)) * length - base(lip).slope) * span;
        const point = base(u);
        point.height += t * t * ((3 - 2 * t) * tip.rise + (t - 1) * tangent);
        point.slope += (6 * t * (1 - t) * tip.rise + t * (3 * t - 2) * tangent) / span;
        return point;
    }
    return base(u);
}

// Keep all station numbers stable for checkpoints and loops. Only the two
// samples closest to each lip move, so authored distances are exact.
export function jumpRings(jumps: RoadJump[] | undefined, segments: number, travelU: (u: number) => number) {
    const stations = new Map<number, number>();
    const gaps = (jumps ?? []).map((j) => {
        const a = travelU(j.start),
            b = travelU(j.end);
        const first = Math.round(a * segments),
            last = Math.round(b * segments);
        stations.set(first, a);
        stations.set(last, b);
        return { first, last, a, b };
    });
    return { gaps, stations };
}

export function roadRingAt(u: number, segments: number, stations?: Map<number, number>) {
    const raw = u * segments;
    if (!stations?.size) return raw;
    const nearest = Math.round(raw);
    const left = u < (stations.get(nearest) ?? nearest / segments) ? nearest - 1 : nearest;
    const a = stations.get(left) ?? left / segments,
        b = stations.get(left + 1) ?? (left + 1) / segments;
    return left + (u - a) / (b - a);
}
