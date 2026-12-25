import type { CityCurvePoint, CityPoint, CityStreet } from "./CityStreetNetwork";

const distance = (a: CityPoint, b: CityPoint) => Math.hypot(b.x - a.x, b.z - a.z);

export function cityCurveRadius(previous: CityPoint, corner: CityCurvePoint, next: CityPoint) {
    const before = distance(previous, corner), after = distance(corner, next);
    if (Math.min(before, after) < 0.5) return null;
    const incoming = { x: (corner.x - previous.x) / before, z: (corner.z - previous.z) / before };
    const outgoing = { x: (next.x - corner.x) / after, z: (next.z - corner.z) / after };
    const turn = Math.atan2(incoming.x * outgoing.z - incoming.z * outgoing.x,
        incoming.x * outgoing.x + incoming.z * outgoing.z);
    if (Math.abs(turn) < 0.005 || Math.abs(turn) > Math.PI - 0.005) return null;
    const factor = Math.tan(Math.abs(turn) / 2);
    const limit = Math.min(before, after) * 0.48 / factor;
    const radius = Math.min(corner.radius ?? limit * 0.8, limit);
    const entry = { x: corner.x - incoming.x * radius * factor, z: corner.z - incoming.z * radius * factor };
    const direction = Math.sign(turn);
    const center = { x: entry.x - incoming.z * radius * direction, z: entry.z + incoming.x * radius * direction };
    return { radius, limit, factor, entry, center, turn, incoming };
}

export function curveStreet(street: CityStreet, controls: CityCurvePoint[]): CityStreet[] {
    const points = [street.a, ...controls, street.b];
    const samples = [street.a];
    for (let i = 1; i < points.length - 1; i++) {
        const previous = points[i - 1]!, corner = points[i]!, next = points[i + 1]!;
        if (Math.min(distance(previous, corner), distance(corner, next)) < 0.5) {
            throw new Error('Separa los puntos del desvío al menos medio metro.');
        }
        const curve = cityCurveRadius(previous, corner, next);
        if (!curve) { samples.push(corner); continue; }
        const { entry, center, turn, radius } = curve;
        samples.push(entry);
        const start = Math.atan2(entry.z - center.z, entry.x - center.x);
        const steps = Math.min(64, Math.max(8, Math.ceil(Math.abs(turn) * radius / 0.75)));
        for (let k = 1; k <= steps; k++) {
            const angle = start + turn * k / steps;
            samples.push({ x: center.x + radius * Math.cos(angle), z: center.z + radius * Math.sin(angle) });
        }
    }
    samples.push(street.b);
    return samples.slice(1).map((b, i) => ({ ...street, a: samples[i]!, b }));
}

