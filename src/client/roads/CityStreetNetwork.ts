import { markingPathPieces } from "./CityMarkingPath";
// Coordinates are metres on the local XZ plane. A street ends at each junction.
// Roundabout circumference connects its entries in angular order.
export interface CityPoint { x: number; z: number }
export interface CityDimensions { width?: number; sidewalk?: number }
export interface CityStreet extends CityDimensions { a: CityPoint; b: CityPoint; detourId?: string }
export interface CityRoundabout extends CityDimensions { center: CityPoint; radius: number }
export interface CityCurvePoint extends CityPoint { radius?: number }
export interface CityDetour { id: string; a: CityPoint; b: CityPoint; controls: CityCurvePoint[] }
export interface CityStreetNetwork {
    detours?: CityDetour[];
    markings?: CityMarking[];
    hiddenMarkings?: string[];
    automaticMarkings?: boolean;
    cellSize: number;
    width: number;
    sidewalk: number;
    streets: CityStreet[];
    roundabouts: CityRoundabout[];
}

export function emptyCity(): CityStreetNetwork {
    return { cellSize: 32, width: 8, sidewalk: 1.5, streets: [], roundabouts: [] };
}

export function cityDimensions(city: CityStreetNetwork, part: CityDimensions) {
    return { width: part.width ?? city.width, sidewalk: part.sidewalk ?? city.sidewalk };
}

export function cityOuterRadius(city: CityStreetNetwork, part: CityDimensions) {
    const { width, sidewalk } = cityDimensions(city, part);
    return width / 2 + sidewalk;
}

export function setCityDefaults(city: CityStreetNetwork, dimensions: CityDimensions): CityStreetNetwork {
    return {
        ...city, ...dimensions,
        streets: city.streets.map(street => ({ ...street, ...cityDimensions(city, street) })),
        roundabouts: city.roundabouts.map(ring => ({ ...ring, ...cityDimensions(city, ring) }))
    };
}

export function removeCityStreets(city: CityStreetNetwork, removed: CityStreet[]) {
    const selected = new Set(removed);
    const detours = new Set(removed.flatMap(street => street.detourId ? [street.detourId] : []));
    return { ...city, streets: city.streets.filter(street => !selected.has(street) && !detours.has(street.detourId ?? '')),
        detours: city.detours?.filter(detour => !detours.has(detour.id)) };
}

export function resizeCityPart(city: CityStreetNetwork, hit: CityHit, dimensions: CityDimensions) {
    if (hit.kind === 'street') {
        const id = city.streets[hit.index]?.detourId;
        return { ...city, streets: city.streets.map((street, index) =>
            index === hit.index || (id && street.detourId === id) ? { ...street, ...dimensions } : street) };
    }
    const ring = { ...city.roundabouts[hit.index]!, ...dimensions };
    validateRoundabout(city, ring, hit.index);
    return { ...city, roundabouts: city.roundabouts.map((part, index) => index === hit.index ? ring : part) };
}

const epsilon = 1e-6;
export const distance = (a: CityPoint, b: CityPoint) => Math.hypot(b.x - a.x, b.z - a.z);
const cross = (x: number, z: number, u: number, v: number) => x * v - z * u;
const key = (p: CityPoint) => [Math.round(p.x * 1e5), Math.round(p.z * 1e5)].join(',');
function fraction(s: CityStreet, p: CityPoint) {
    const x = s.b.x - s.a.x, z = s.b.z - s.a.z;
    return ((p.x - s.a.x) * x + (p.z - s.a.z) * z) / (x * x + z * z);
}
function at(s: CityStreet, t: number): CityPoint {
    return { x: s.a.x + (s.b.x - s.a.x) * t, z: s.a.z + (s.b.z - s.a.z) * t };
}
function split(cuts: number[], t: number) {
    if (t > epsilon && t < 1 - epsilon) cuts.push(t);
}

function intersect(a: CityStreet, b: CityStreet, ac: number[], bc: number[]) {
    const dx = a.b.x - a.a.x, dz = a.b.z - a.a.z;
    const ex = b.b.x - b.a.x, ez = b.b.z - b.a.z;
    const x = b.a.x - a.a.x, z = b.a.z - a.a.z;
    const denominator = cross(dx, dz, ex, ez);
    if (Math.abs(denominator) < epsilon) {
        if (Math.abs(cross(x, z, dx, dz)) < epsilon) {
            for (const p of [b.a, b.b]) split(ac, fraction(a, p));
            for (const p of [a.a, a.b]) split(bc, fraction(b, p));
        }
        return;
    }
    const t = cross(x, z, ex, ez) / denominator, u = cross(x, z, dx, dz) / denominator;
    if (t >= -epsilon && t <= 1 + epsilon && u >= -epsilon && u <= 1 + epsilon) {
        split(ac, t);
        split(bc, u);
    }
}

function cutAtCircle(street: CityStreet, ring: CityRoundabout, cuts: number[]) {
    const dx = street.b.x - street.a.x, dz = street.b.z - street.a.z;
    const fx = street.a.x - ring.center.x, fz = street.a.z - ring.center.z;
    const squared = dx * dx + dz * dz;
    const dot = fx * dx + fz * dz;
    const discriminant = dot * dot - squared * (fx * fx + fz * fz - ring.radius ** 2);
    if (discriminant < 0) return;
    const root = Math.sqrt(discriminant);
    split(cuts, (-dot - root) / squared);
    split(cuts, (-dot + root) / squared);
}

export function addCityStreets(city: CityStreetNetwork, additions: CityStreet[]): CityStreetNetwork {
    const existing = city.streets.filter(s => distance(s.a, s.b) > 0.01);
    const streets = [...existing, ...additions.filter(s => distance(s.a, s.b) > 0.01)];
    const cuts = streets.map(() => [0, 1]);
    for (let i = 0; i < streets.length; i++) {
        const s = streets[i]!;
        for (let j = Math.max(i + 1, existing.length); j < streets.length; j++) {
            intersect(s, streets[j]!, cuts[i]!, cuts[j]!);
        }
        for (const ring of city.roundabouts) cutAtCircle(s, ring, cuts[i]!);
    }
    const unique = new Map<string, CityStreet>();
    streets.forEach((s, i) => {
        const ts = cuts[i]!.sort((a, b) => a - b);
        for (let j = 1; j < ts.length; j++) {
            const start = ts[j - 1]!, end = ts[j]!;
            const a = at(s, start), b = at(s, end);
            if (distance(a, b) < 0.01) continue;
            const mid = at(s, (start + end) / 2);
            if (city.roundabouts.some(r => distance(mid, r.center) < r.radius - epsilon)) continue;
            const id = [key(a), key(b)].sort().join('/');
            if (!unique.has(id)) unique.set(id, { ...s, ...cityDimensions(city, s), a, b });
        }
    });
    return { ...city, streets: [...unique.values()] };
}

export function cityGrid(origin: CityPoint, cell: number, columns: number, rows: number): CityStreet[] {
    const lines: CityStreet[] = [];
    const p = (x: number, z: number) => ({ x: origin.x + cell * x, z: origin.z + cell * z });
    for (let x = 0; x <= columns; x++) lines.push({ a: p(x, 0), b: p(x, rows) });
    for (let z = 0; z <= rows; z++) lines.push({ a: p(0, z), b: p(columns, z) });
    return lines;
}

function validateRoundabout(city: CityStreetNetwork, ring: CityRoundabout, excluded = -1) {
    const border = cityOuterRadius(city, ring);
    if (ring.radius <= border + 1) throw new Error('La rotonda necesita espacio para la isla central.');
    if (city.roundabouts.some((other, index) => index !== excluded &&
        distance(ring.center, other.center) < ring.radius + other.radius + border + cityOuterRadius(city, other))) {
        throw new Error('Separa las rotondas para que sus calzadas y aceras tengan espacio.');
    }
}

export function addRoundabout(city: CityStreetNetwork, center: CityPoint, radius: number) {
    const ring = { center, radius, ...cityDimensions(city, {}) };
    validateRoundabout(city, ring);
    return addCityStreets({ ...city, roundabouts: [...city.roundabouts, ring] }, []);
}

export type CityHit = { kind: 'street' | 'ring'; index: number; point: CityPoint };

export function nearestCityStreet(city: CityStreetNetwork, p: CityPoint, tolerance: number, includeWidth = false) {
    let hit: CityHit | null = null;
    let best = Infinity;
    function consider(kind: 'street' | 'ring', index: number, point: CityPoint, part: CityDimensions) {
        const d = distance(p, point);
        if (d < best && d <= tolerance + (includeWidth ? cityOuterRadius(city, part) : 0)) {
            hit = { kind, index, point };
            best = d;
        }
    }
    city.streets.forEach((s, i) => {
        const t = Math.max(0, Math.min(1, fraction(s, p)));
        consider('street', i, at(s, t), s);
    });
    city.roundabouts.forEach((r, i) => {
        const angle = Math.atan2(p.z - r.center.z, p.x - r.center.x);
        consider('ring', i, { x: r.center.x + r.radius * Math.cos(angle), z: r.center.z + r.radius * Math.sin(angle) }, r);
    });
    return hit;
}

export function streetReplacement(city: CityStreetNetwork, index: number, waypoint?: CityPoint): CityStreet[] {
    const street = city.streets[index]!;
    const dimensions = cityDimensions(city, street);
    const length = distance(street.a, street.b);
    const path = (points: CityPoint[], style: CityDimensions) => points.slice(1).map((b, i) =>
        ({ a: points[i]!, b, ...style }));
    if (waypoint) {
        const offset = distance(waypoint, at(street, Math.max(0, Math.min(1, fraction(street, waypoint)))));
        if (offset < Math.max(0.5, dimensions.width / 4) ||
            Math.min(distance(waypoint, street.a), distance(waypoint, street.b)) < cityOuterRadius(city, street)) {
            throw new Error('Marca un punto más alejado del tramo y de sus extremos.');
        }
        return path([street.a, waypoint, street.b], dimensions);
    }
    const width = dimensions.width / 2;
    if (width < 2) throw new Error('El tramo necesita al menos 4 m de calzada para dividirse.');
    const sidewalk = dimensions.sidewalk / 2;
    const offset = width / 2 + sidewalk + 0.75;
    const transition = offset * 2;
    if (length < transition * 2 + width * 2) throw new Error('Este tramo es demasiado corto para separar las calzadas.');
    const branch = (side: number) => {
        const shifted = (t: number) => {
            const p = at(street, t);
            return { x: p.x - (street.b.z - street.a.z) / length * side * offset,
                z: p.z + (street.b.x - street.a.x) / length * side * offset };
        };
        return path([street.a, shifted(transition / length), shifted(1 - transition / length), street.b], { width, sidewalk });
    };
    return [...branch(-1), ...branch(1)];
}

// Store painted rectangles separately from the driveable surface. The same plan
// is drawn on the map and in 3D, without adding collision edges to the asphalt.
export type CityMarkingKind = 'solid' | 'dashed' | 'crossing' | 'stop' | 'arrow' | 'double' | 'yield';
export interface CityMarking {
    id: string; kind: CityMarkingKind; color: string;
    x: number; z: number; angle: number; length: number; width: number;
    arcRadius?: number; dashSpacing?: number;
    bendRadius?: number;
    path?: CityCurvePoint[];
}

interface CityMarkingPiece extends CityMarking {
    outline?: CityPoint[];
}

export function pointInMarkOutline(point: CityPoint, outline: CityPoint[], tolerance = 0) {
    let inside = false;
    for (let i = 0; i < outline.length; i++) {
        const a = outline[i]!, b = outline[(i + 1) % outline.length]!;
        const dx = b.x - a.x, dz = b.z - a.z;
        const lengthSquared = dx * dx + dz * dz;
        if (lengthSquared > 0) {
            const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
            if (distance(point, { x: a.x + t * dx, z: a.z + t * dz }) <= tolerance) return true;
        }
        if ((a.z > point.z) !== (b.z > point.z) && point.x < a.x + (point.z - a.z) * dx / dz) inside = !inside;
    }
    return inside;
}

function arrowOutline(mark: CityMarking): CityPoint[] {
    const tip = mark.length / 2;
    const headLength = Math.min(mark.length * 0.55, Math.max(mark.length * 0.32, mark.width * 0.8));
    const shoulder = tip - headLength, edge = mark.width / 2, stem = mark.width * 0.18;
    const corners = [
        [-tip, -stem], [-tip, stem], [shoulder, stem], [shoulder, edge],
        [tip, 0], [shoulder, -edge], [shoulder, -stem]
    ] as const;
    const c = Math.cos(mark.angle), s = Math.sin(mark.angle);
    const radius = mark.bendRadius
        ? Math.sign(mark.bendRadius) * Math.max(Math.abs(mark.bendRadius), mark.width, mark.length / Math.PI) : 0;
    return corners.flatMap(([x, z], i) => {
        const [nextX, nextZ] = corners[(i + 1) % corners.length]!;
        const steps = radius ? Math.max(1, Math.ceil(Math.abs(nextX - x) / Math.abs(radius) / 0.08)) : 1;
        return Array.from({ length: steps }, (_, step) => {
            const t = step / steps;
            const u = x + (nextX - x) * t, v = z + (nextZ - z) * t;
            const along = radius ? (radius - v) * Math.sin(u / radius) : u;
            const across = radius ? radius - (radius - v) * Math.cos(u / radius) : v;
            return { x: mark.x + c * along - s * across, z: mark.z + s * along + c * across };
        });
    });
}

export function markingPieces(mark: CityMarking): CityMarkingPiece[] {
    if (mark.kind === 'arrow') return [{ ...mark, outline: arrowOutline(mark) }];
    if (mark.path && mark.path.length >= 2) return markingPathPieces(mark);
    const pieces = flatMarkingPieces(mark);
    if (!mark.bendRadius || mark.arcRadius) return pieces;
    const radius = Math.sign(mark.bendRadius) * Math.max(Math.abs(mark.bendRadius), mark.width, mark.length / Math.PI);
    const c = Math.cos(mark.angle), s = Math.sin(mark.angle);
    return pieces.flatMap(piece => {
        const steps = Math.min(128, Math.max(1, Math.ceil(piece.length / Math.min(1, Math.abs(radius) * 0.1))));
        const step = piece.length / steps;
        const pc = Math.cos(piece.angle), ps = Math.sin(piece.angle);
        return Array.from({ length: steps }, (_, index) => {
            const offset = (index + 0.5) * step - piece.length / 2;
            const x = piece.x - mark.x + pc * offset, z = piece.z - mark.z + ps * offset;
            const u = x * c + z * s, v = z * c - x * s;
            const turn = u / radius;
            const along = (radius - v) * Math.sin(turn);
            const across = radius - (radius - v) * Math.cos(turn);
            return { ...piece, x: mark.x + c * along - s * across, z: mark.z + s * along + c * across,
                angle: piece.angle + turn, length: step, bendRadius: undefined };
        });
    });
}

function flatMarkingPieces(mark: CityMarking): CityMarking[] {
    if (mark.arcRadius && (mark.kind === 'dashed' || mark.kind === 'solid')) {
        const radius = mark.arcRadius;
        const span = Math.min(2 * Math.PI, mark.length / radius);
        const count = mark.kind === 'solid' ? 1 : Math.max(1, Math.round(span * radius / (mark.dashSpacing ?? 5)));
        const period = span / count;
        const dash = period * (mark.kind === 'solid' ? 1 : 0.6);
        const steps = Math.max(1, Math.ceil(dash / 0.1), Math.ceil(dash * radius / 0.75));
        const halfStep = dash / steps / 2;
        return Array.from({ length: count * steps }, (_, index) => {
            const angle = mark.angle - span / 2 + (Math.floor(index / steps) + 0.5) * period
                - dash / 2 + (index % steps + 0.5) * halfStep * 2;
            const center = radius * Math.cos(halfStep);
            return { ...mark, x: mark.x + center * Math.cos(angle), z: mark.z + center * Math.sin(angle),
                angle: angle + Math.PI / 2, length: 2 * radius * Math.sin(halfStep), arcRadius: undefined };
        });
    }
    const dx = Math.cos(mark.angle), dz = Math.sin(mark.angle);
    const piece = (along: number, across: number, length: number, width: number, turn = 0) => ({
        ...mark, x: mark.x + dx * along - dz * across, z: mark.z + dz * along + dx * across,
        length, width, angle: mark.angle + turn
    });
    if (mark.kind === 'crossing') {
        const stripes = Math.max(1, Math.floor(mark.width / 0.9));
        const spacing = mark.width / stripes;
        return Array.from({ length: stripes }, (_, i) =>
            piece(0, (i + 0.5) * spacing - mark.width / 2, mark.length, spacing / 2));
    }
    if (mark.kind === 'dashed') {
        const dashes = Math.max(1, Math.round(mark.length / 5));
        const spacing = mark.length / dashes;
        return Array.from({ length: dashes }, (_, i) =>
            piece((i + 0.5) * spacing - mark.length / 2, 0, spacing * 0.6, mark.width));
    }
    if (mark.kind === 'double') return [
        piece(0, -mark.width / 3, mark.length, mark.width / 3),
        piece(0, mark.width / 3, mark.length, mark.width / 3)
    ];
    if (mark.kind === 'yield') {
        const teeth = Math.max(1, Math.floor(mark.width / 0.85));
        const spacing = mark.width / teeth;
        const turn = Math.atan2(spacing * 0.3, mark.length);
        return Array.from({ length: teeth }, (_, i) => {
            const across = (i + 0.5) * spacing - mark.width / 2;
            return [piece(-mark.length / 2, across, spacing * 0.6, 0.1, Math.PI / 2),
                piece(0, across - spacing * 0.15, mark.length, 0.1, turn),
                piece(0, across + spacing * 0.15, mark.length, 0.1, -turn)];
        }).flat();
    }
    return [mark];
}

export function changeCityMarking(city: CityStreetNetwork, id: string, marking?: CityMarking): CityStreetNetwork {
    const existing = city.markings ?? [];
    return { ...city, markings: [...existing.filter(mark => mark.id !== id), ...(marking ? [marking] : [])],
        hiddenMarkings: id.startsWith('auto:') ? [...new Set([...(city.hiddenMarkings ?? []), id])] : city.hiddenMarkings };
}
const paintCache = new WeakMap<CityStreetNetwork, CityMarking[]>();
export function cityMarkings(city: CityStreetNetwork): CityMarking[] {
    const cached = paintCache.get(city);
    if (cached) return cached;
    const marks: CityMarking[] = [];
    const arms = new Map<string, { angle: number; radius: number }[]>();
    const record = (p: CityPoint, angle: number, radius: number) => {
        const id = key(p), entries = arms.get(id) ?? [];
        entries.push({ angle, radius });
        arms.set(id, entries);
    };
    for (const street of city.streets) {
        const { a, b } = street, radius = cityOuterRadius(city, street);
        record(a, Math.atan2(b.z - a.z, b.x - a.x), radius);
        record(b, Math.atan2(a.z - b.z, a.x - b.x), radius);
    }
    function approach(p: CityPoint, heading: number, width: number) {
        const headings = [...arms.get(key(p))!];
        for (const ring of city.roundabouts) {
            if (Math.abs(distance(p, ring.center) - ring.radius) > 0.01) continue;
            const radiusAngle = Math.atan2(p.z - ring.center.z, p.x - ring.center.x);
            const radius = cityOuterRadius(city, ring);
            headings.push({ angle: radiusAngle + Math.PI / 2, radius }, { angle: radiusAngle - Math.PI / 2, radius });
        }
        // Move the crossing past the corner of the sidewalk at oblique junctions.
        let setback = width / 2 + 2;
        for (const other of headings) {
            const angle = Math.acos(Math.max(-1, Math.min(1, Math.cos(other.angle - heading))));
            if (angle < 0.001) continue;
            setback = Math.max(setback, other.radius / Math.tan(angle / 2) + 1.5);
        }
        return { setback, junction: headings.length >= 3 };
    }
    for (const street of city.streets) {
        const { a, b } = street;
        const { width, sidewalk } = cityDimensions(city, street);
        const length = distance(a, b);
        const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
        const angle = Math.atan2(dz, dx);
        const mark = (along: number, length: number, width: number, kind: CityMarkingKind, anchor?: CityPoint) => {
            const p = { x: a.x + dx * along, z: a.z + dz * along };
            const id = 'auto:' + kind + ':' + (anchor ? key(anchor) : 'center') + ':' + [key(a), key(b)].sort().join('/');
            marks.push({ ...p, id, kind, color: '#dbdcd5', angle, length, width });
        };
        const first = approach(a, angle, width), last = approach(b, angle + Math.PI, width);
        const room = length > first.setback + last.setback + 4;
        const crossings = [];
        if (sidewalk && room && first.junction) crossings.push(first.setback);
        if (sidewalk && room && last.junction) crossings.push(length - last.setback);
        for (const along of crossings) mark(along, 1.8, Math.max(0.5, width - 1), 'crossing', along === first.setback ? a : b);
        if (width < 5) continue;
        const start = first.setback + (crossings.length ? 2 : 0);
        const end = length - last.setback - (crossings.length ? 2 : 0);
        if (end - start >= 2.5) mark((start + end) / 2, end - start, 0.14, 'dashed');
    }
    for (const ring of city.roundabouts) {
        marks.push({ ...ring.center, id: 'auto:roundabout:' + key(ring.center), kind: 'dashed',
            color: '#dbdcd5', angle: 0, length: ring.radius * Math.PI * 2, width: 0.16, arcRadius: ring.radius });
    }
    const suppressed = new Set(city.hiddenMarkings);
    const visible = [...(city.automaticMarkings === false ? [] : marks.filter(mark => !suppressed.has(mark.id))),
        ...(city.markings ?? [])];
    paintCache.set(city, visible);
    return visible;
}
