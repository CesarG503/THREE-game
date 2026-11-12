import { changeCityMarking, cityMarkings, cityOuterRadius, distance, markingPieces,
    type CityPoint, type CityStreet, type CityStreetNetwork } from './CityStreetNetwork';

export function curveStreet(street: CityStreet, controls: CityPoint[]): CityStreet[] {
    const points = [street.a, ...controls, street.b];
    const samples = [street.a];
    const interpolate = (a: CityPoint, b: CityPoint, t: number): CityPoint =>
        ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    for (let i = 1; i < points.length - 1; i++) {
        const previous = points[i - 1]!, corner = points[i]!, next = points[i + 1]!;
        const before = distance(previous, corner), after = distance(corner, next);
        if (Math.min(before, after) < 0.5) throw new Error('Separa los puntos del desvío al menos medio metro.');
        const radius = Math.min(before, after) * 0.45;
        const entry = interpolate(corner, previous, radius / before);
        const exit = interpolate(corner, next, radius / after);
        samples.push(entry);
        const steps = Math.min(24, Math.max(8, Math.ceil(radius)));
        for (let k = 1; k <= steps; k++) {
            const t = k / steps;
            samples.push(interpolate(interpolate(entry, corner, t), interpolate(corner, exit, t), t));
        }
    }
    samples.push(street.b);
    return samples.slice(1).map((b, i) => ({ ...street, a: samples[i]!, b }));
}

export function eraseCityArea(city: CityStreetNetwork, a: CityPoint, b: CityPoint) {
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    const minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z);
    const corners = [{ x: minX, z: minZ }, { x: minX, z: maxZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }];
    function crossesBox(a: CityPoint, b: CityPoint) {
        let enter = 0, exit = 1;
        for (const [start, end, low, high] of [[a.x, b.x, minX, maxX], [a.z, b.z, minZ, maxZ]]) {
            const delta = end - start;
            if (delta === 0) {
                if (start < low || start > high) return false;
                continue;
            }
            const first = (low - start) / delta, last = (high - start) / delta;
            enter = Math.max(enter, Math.min(first, last));
            exit = Math.min(exit, Math.max(first, last));
        }
        return enter <= exit;
    }
    const closestInBox = (point: CityPoint) => ({
        x: Math.max(minX, Math.min(maxX, point.x)), z: Math.max(minZ, Math.min(maxZ, point.z))
    });
    function intersects(a: CityPoint, b: CityPoint, radius: number) {
        if (crossesBox(a, b) || distance(a, closestInBox(a)) <= radius || distance(b, closestInBox(b)) <= radius) return true;
        const dx = b.x - a.x, dz = b.z - a.z;
        return corners.some(p => {
            const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
            return distance(p, { x: a.x + t * dx, z: a.z + t * dz }) <= radius;
        });
    }
    const streets = city.streets.filter(s => !intersects(s.a, s.b, cityOuterRadius(city, s)));
    const roundabouts = city.roundabouts.filter(r => {
        const center = r.center, margin = cityOuterRadius(city, r);
        const closest = closestInBox(center);
        return distance(center, closest) > r.radius + margin ||
            Math.max(...corners.map(point => distance(center, point))) < r.radius - margin;
    });
    let next = { ...city, streets, roundabouts };
    for (const mark of cityMarkings(city)) {
        if (markingPieces(mark).some(piece => {
            const x = Math.cos(piece.angle) * piece.length / 2, z = Math.sin(piece.angle) * piece.length / 2;
            return intersects({ x: piece.x - x, z: piece.z - z }, { x: piece.x + x, z: piece.z + z }, piece.width / 2);
        })) next = changeCityMarking(next, mark.id);
    }
    return next;
}

// Blend the narrower approach into a nearly straight connection. At intersections
// the union of the intersecting carriageways still defines the junction.
const transitionCache = new WeakMap<CityStreetNetwork, { road: CityPoint[][]; walk: CityPoint[][] }>();
export function cityTransitions(city: CityStreetNetwork, sidewalk: boolean) {
    const cached = transitionCache.get(city);
    if (cached) return sidewalk ? cached.walk : cached.road;
    const ends = new Map<string, { joint: CityPoint; end: CityPoint; street: CityStreet }[]>();
    for (const street of city.streets) for (const [joint, end] of [[street.a, street.b], [street.b, street.a]]) {
        const key = [joint.x, joint.z].map(n => Math.round(n * 1e5)).join(',');
        const adjacent = ends.get(key) ?? [];
        adjacent.push({ joint, end, street });
        ends.set(key, adjacent);
    }
    const result = { road: [], walk: [] } as { road: CityPoint[][]; walk: CityPoint[][] };
    for (const adjacent of ends.values()) {
        if (adjacent.length !== 2) continue;
        const [a, b] = adjacent;
        const ax = a.end.x - a.joint.x, az = a.end.z - a.joint.z;
        const bx = b.end.x - b.joint.x, bz = b.end.z - b.joint.z;
        if ((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) > -0.85) continue;
        for (const layer of ['road', 'walk'] as const) {
            const half = (s: CityStreet) => layer === 'walk' ? cityOuterRadius(city, s) : (s.width ?? city.width) / 2;
            const narrow = half(a.street) <= half(b.street) ? a : b;
            const base = half(narrow.street), tip = Math.max(half(a.street), half(b.street));
            if (tip - base < 0.01) continue;
            const length = distance(narrow.joint, narrow.end);
            const run = Math.min(length * 0.49, Math.max(tip * 2, (tip - base) * 6));
            const dx = (narrow.end.x - narrow.joint.x) / length, dz = (narrow.end.z - narrow.joint.z) / length;
            const side = (direction: number) => Array.from({ length: 9 }, (_, index) => {
                const t = index / 8, width = tip + (base - tip) * t * t * (3 - 2 * t);
                return { x: narrow.joint.x + dx * t * run - dz * width * direction,
                    z: narrow.joint.z + dz * t * run + dx * width * direction };
            });
            result[layer].push([...side(1), ...side(-1).reverse()]);
        }
    }
    transitionCache.set(city, result);
    return sidewalk ? result.walk : result.road;
}
