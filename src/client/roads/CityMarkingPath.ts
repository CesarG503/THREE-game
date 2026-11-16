import { cityCurveRadius, curveStreet } from './CityCurve';
import type { CityCurvePoint, CityMarking, CityPoint } from './CityStreetNetwork';

export function canEditMarkPath(mark: CityMarking) {
    return !mark.arcRadius && ['solid', 'dashed', 'double'].includes(mark.kind);
}

export function markPointToWorld(mark: CityMarking, point: CityPoint): CityPoint {
    const c = Math.cos(mark.angle), s = Math.sin(mark.angle);
    return { x: mark.x + c * point.x - s * point.z, z: mark.z + s * point.x + c * point.z };
}

export function markPointToLocal(mark: CityMarking, point: CityPoint): CityPoint {
    const c = Math.cos(mark.angle), s = Math.sin(mark.angle);
    const x = point.x - mark.x, z = point.z - mark.z;
    return { x: c * x + s * z, z: c * z - s * x };
}

const gap = (a: CityPoint, b: CityPoint) => Math.hypot(a.x - b.x, a.z - b.z);

export function initialMarkPath(mark: CityMarking): CityCurvePoint[] {
    if (mark.path) return mark.path;
    const half = mark.length / 2;
    if (!mark.bendRadius) return [{ x: -half, z: 0 }, { x: half, z: 0 }];
    const radius = Math.sign(mark.bendRadius) * Math.max(Math.abs(mark.bendRadius), mark.width, mark.length / Math.PI);
    const turn = half / radius;
    if (Math.abs(turn) > 1.2) {
        return Array.from({ length: 5 }, (_, index) => {
            const angle = turn * (index / 2 - 1);
            return { x: radius * Math.sin(angle), z: radius * (1 - Math.cos(angle)), radius: Math.abs(radius) };
        });
    }
    return [
        { x: -radius * Math.sin(turn), z: radius * (1 - Math.cos(turn)) },
        { x: 0, z: radius * (1 - 1 / Math.cos(turn)), radius: Math.abs(radius) },
        { x: radius * Math.sin(turn), z: radius * (1 - Math.cos(turn)) }
    ];
}

export function insertMarkPoint(path: CityCurvePoint[], point: CityPoint) {
    if (path.some(existing => gap(existing, point) < 0.5)) return -1;
    let closest = Infinity, index = 1;
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]!, b = path[i]!;
        const x = b.x - a.x, z = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * x + (point.z - a.z) * z) / (x * x + z * z)));
        const distance = gap(point, { x: a.x + x * t, z: a.z + z * t });
        if (distance < closest) { closest = distance; index = i; }
    }
    return index;
}

export function markPointRadius(path: CityCurvePoint[], index: number) {
    if (index <= 0 || index >= path.length - 1) return null;
    return cityCurveRadius(path[index - 1]!, path[index]!, path[index + 1]!);
}

export function markingPathPieces(mark: CityMarking): CityMarking[] {
    const path = mark.path!;
    if (!canEditMarkPath(mark)) return [];
    const pieces: CityMarking[] = [];
    let traveled = 0;
    const segments = curveStreet({ a: path[0]!, b: path.at(-1)! }, path.slice(1, -1));
    const spacing = mark.dashSpacing ?? 5;
    const tracks = mark.kind === 'double' ? [-mark.width / 3, mark.width / 3] : [0];
    for (const { a, b } of segments) {
        const length = gap(a, b);
        if (length < 1e-6) continue;
        const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
        const position = (start: number, end: number, offset: number) => {
            const mid = (start + end) / 2;
            return { ...mark, ...markPointToWorld(mark, { x: a.x + dx * mid - dz * offset, z: a.z + dz * mid + dx * offset }),
                angle: mark.angle + Math.atan2(dz, dx), length: end - start,
                width: mark.width / (tracks.length === 2 ? 3 : 1), path: undefined };
        };
        if (mark.kind !== 'dashed') pieces.push(...tracks.map(offset => position(0, length, offset)));
        else for (let dash = Math.floor(traveled / spacing) * spacing; dash < traveled + length; dash += spacing) {
            const start = Math.max(0, dash - traveled), end = Math.min(length, dash + spacing * 0.6 - traveled);
            if (end > start + 1e-6) pieces.push(position(start, end, 0));
        }
        traveled += length;
    }
    return pieces;
}

export function validMarkPath(path: CityCurvePoint[]) {
    return path.every((point, index) => index === 0 || gap(point, path[index - 1]!) >= 0.5);
}
