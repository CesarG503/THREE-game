import { MathUtils } from "three";
import type { RoadTrackSettings } from "./RoadTrackData";

/** Fractions of the original plan, like the elevation and structure tools. */
export interface BankSection {
    id: string;
    start: number;
    end: number;
    angle: number;
    hold: number;
    lift: boolean;
    assist: boolean;
}

export function edgeAssistEnabled(settings: RoadTrackSettings) {
    return settings.edgeAssist ?? Boolean(settings.loops?.some(l => l.assist !== false) ||
        settings.banks?.some(b => b.assist !== false));
}

export function bankProfile(section: BankSection, settings: RoadTrackSettings) {
    const base = settings.banking || 0;
    const turns = Math.trunc(section.angle / 360);
    const spin = turns !== 0 && section.angle % 360 === 0;
    const target = spin ? base + section.angle : section.angle;
    // Keep complete turns unwrapped. Only undo the residual tilt on the exit.
    const finish = base + turns * 360;
    const into = Math.abs(target - base), out = Math.abs(finish - target);
    const entry = spin ? 1 : (1 - section.hold) * into / (into + out || 1);
    const exit = spin ? 0 : 1 - section.hold - entry;
    const peak = Math.abs(section.angle);
    const high = Math.min(90, peak);
    const lift = section.lift ? (settings.width / 2 + settings.curbHeight) * Math.sin(MathUtils.degToRad(high))
        + 3 * MathUtils.smoothstep(peak, 60, 150) : 0;
    const ramp = MathUtils.clamp((spin ? 1 : Math.max(entry, exit)) * Math.sqrt(90 / Math.max(90, peak)), 0.14, 0.28);
    const minimum = Math.max(3, Math.ceil(Math.max(
        MathUtils.degToRad(into + out) * settings.width * 0.65 / (spin ? 1 : 1 - section.hold),
        lift * 1.875 / (ramp * 1.15)
    )));
    return { base, target, finish, entry, exit, spin, lift, ramp, minimum };
}

export function bankAt(u: number, settings: RoadTrackSettings) {
    const section = settings.banks?.find(b => u >= b.start && u <= b.end);
    if (!section || section.end <= section.start) return { degrees: settings.banking || 0, height: 0, slope: 0 };
    const { base, target, finish, entry, exit, lift, ramp } = bankProfile(section, settings);
    const span = section.end - section.start, t = (u - section.start) / span;
    const degrees = t < entry ? MathUtils.lerp(base, target, MathUtils.smootherstep(t, 0, entry))
        : t > 1 - exit ? MathUtils.lerp(target, finish, MathUtils.smootherstep(t, 1 - exit, 1)) : target;
    const v = Math.min(1, Math.min(t, 1 - t) / ramp);
    const height = lift * MathUtils.smootherstep(v, 0, 1);
    const slope = lift * 30 * v * v * (1 - v) ** 2 * (t < 0.5 ? 1 : -1) / (ramp * span);
    return { degrees, height, slope };
}

export function checkBanks(settings: RoadTrackSettings, length: number) {
    let previous = 0;
    for (const b of [...(settings.banks || [])].sort((a,b) => a.start - b.start)) {
        if (![b.start,b.end,b.angle,b.hold].every(Number.isFinite) || b.start < 0 || b.end > 1 || b.end <= b.start ||
            b.hold < 0 || b.hold > 0.8 || Math.abs(b.angle) > 3600) return "Revisa el inicio, el fin, el ángulo y la zona constante del peralte.";
        if (b.start < previous - 1e-8) return "Los peraltes se superponen. Ajusta los extremos de la selección.";
        previous = b.end;
        const min = bankProfile(b, settings).minimum;
        if ((b.end - b.start) * length < min - 1e-6)
            return "Para este ancho y ángulo necesitas al menos " + min + " m. Alarga el tramo o reduce la zona constante.";
        if (settings.loops?.some(l => b.start < l.u + l.exit / length && b.end > l.u - l.entry / length))
            return "Deja libre la entrada y la salida del loop vertical. Ajusta los extremos del peralte.";
    }
    return "";
}
