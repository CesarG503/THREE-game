// Coordinates are metres on the local XZ plane. A street ends at each junction.
// Roundabout circumference connects its entries in angular order.
export interface CityPoint { x: number; z: number }
export interface CityStreet { a: CityPoint; b: CityPoint }
export interface CityRoundabout { center: CityPoint; radius: number }
export interface CityStreetNetwork {
    cellSize: number;
    width: number;
    sidewalk: number;
    streets: CityStreet[];
    roundabouts: CityRoundabout[];
}

export function emptyCity(): CityStreetNetwork {
    return { cellSize: 32, width: 8, sidewalk: 1.5, streets: [], roundabouts: [] };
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
    const streets = [...city.streets, ...additions].filter(s => distance(s.a, s.b) > 0.01);
    const cuts = streets.map(() => [0, 1]);
    for (let i = 0; i < streets.length; i++) {
        const s = streets[i]!;
        for (let j = Math.max(i + 1, city.streets.length); j < streets.length; j++) {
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
            unique.set([key(a), key(b)].sort().join('/'), { a, b });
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

export function addRoundabout(city: CityStreetNetwork, center: CityPoint, radius: number) {
    const border = city.width / 2 + city.sidewalk;
    if (radius <= border + 1) throw new Error('Aumenta el radio para dejar espacio a la isla central.');
    if (city.roundabouts.some(r => distance(center, r.center) < radius + r.radius + 2 * border)) {
        throw new Error('Separa las rotondas para que sus calzadas y aceras tengan espacio.');
    }
    return addCityStreets({ ...city, roundabouts: [...city.roundabouts, { center, radius }] }, []);
}

export function nearestCityStreet(city: CityStreetNetwork, p: CityPoint, tolerance: number) {
    let hit: { kind: 'street' | 'ring'; index: number; point: CityPoint } | null = null;
    function consider(kind: 'street' | 'ring', index: number, point: CityPoint) {
        const d = distance(p, point);
        if (d <= tolerance) {
            hit = { kind, index, point };
            tolerance = d;
        }
    }
    city.streets.forEach((s, i) => consider('street', i, at(s, Math.max(0, Math.min(1, fraction(s, p))))));
    city.roundabouts.forEach((r, i) => {
        const angle = Math.atan2(p.z - r.center.z, p.x - r.center.x);
        consider('ring', i, { x: r.center.x + r.radius * Math.cos(angle), z: r.center.z + r.radius * Math.sin(angle) });
    });
    return hit;
}

// Store painted rectangles separately from the driveable surface. The same plan
// is drawn on the map and in 3D, without adding collision edges to the asphalt.
export interface CityMarking { x: number; z: number; angle: number; length: number; width: number }
const paintCache = new WeakMap<CityStreetNetwork, CityMarking[]>();
export function cityMarkings(city: CityStreetNetwork): CityMarking[] {
    const cached = paintCache.get(city);
    if (cached) return cached;
    const marks: CityMarking[] = [];
    const arms = new Map<string, number[]>();
    const record = (p: CityPoint, angle: number) => {
        const id = key(p), entries = arms.get(id) ?? [];
        entries.push(angle);
        arms.set(id, entries);
    };
    for (const { a, b } of city.streets) {
        record(a, Math.atan2(b.z - a.z, b.x - a.x));
        record(b, Math.atan2(a.z - b.z, a.x - b.x));
    }
    function approach(p: CityPoint, heading: number) {
        const headings = [...arms.get(key(p))!];
        for (const ring of city.roundabouts) {
            if (Math.abs(distance(p, ring.center) - ring.radius) > 0.01) continue;
            const radiusAngle = Math.atan2(p.z - ring.center.z, p.x - ring.center.x);
            headings.push(radiusAngle + Math.PI / 2, radiusAngle - Math.PI / 2);
        }
        // Move the crossing past the corner of the sidewalk at oblique junctions.
        let setback = city.width / 2 + 2;
        for (const other of headings) {
            const angle = Math.acos(Math.max(-1, Math.min(1, Math.cos(other - heading))));
            if (angle < 0.001) continue;
            setback = Math.max(setback, (city.width / 2 + city.sidewalk) / Math.tan(angle / 2) + 1.5);
        }
        return { setback, junction: headings.length >= 3 };
    }
    for (const { a, b } of city.streets) {
        const length = distance(a, b);
        const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
        const angle = Math.atan2(dz, dx);
        const mark = (along: number, across: number, size: number, width: number) => {
            marks.push({ x: a.x + dx * along - dz * across, z: a.z + dz * along + dx * across,
                angle, length: size, width });
        };
        const first = approach(a, angle), last = approach(b, angle + Math.PI);
        const room = length > first.setback + last.setback + 4;
        const crossings = [];
        if (city.sidewalk && room && first.junction) crossings.push(first.setback);
        if (city.sidewalk && room && last.junction) crossings.push(length - last.setback);
        for (const along of crossings) {
            for (let across = -city.width / 2 + 0.65; across <= city.width / 2 - 0.5; across += 0.95) {
                mark(along, across, 1.8, 0.45);
            }
        }
        if (city.width < 5) continue;
        const start = first.setback + (crossings.length ? 2 : 0);
        const end = length - last.setback - (crossings.length ? 2 : 0);
        for (let along = start + 1.25; along <= end - 1.25; along += 6) mark(along, 0, 2.5, 0.14);
    }
    paintCache.set(city, marks);
    return marks;
}
