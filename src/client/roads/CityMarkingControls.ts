import type { CityMarking, CityPoint } from './CityStreetNetwork';

export type MarkHandle = 'length' | 'width' | 'curve';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function markHandles(mark: CityMarking, zoom: number): Record<MarkHandle, CityPoint> {
    const c = Math.cos(mark.angle), s = Math.sin(mark.angle);
    const point = (u: number, v: number) => ({ x: mark.x + c * u - s * v, z: mark.z + s * u + c * v });
    const padding = 16 / zoom;
    const radius = mark.arcRadius ?? 0;
    return {
        length: point((radius || mark.length / 2) + padding, 0),
        width: point(0, radius + mark.width / 2 + padding),
        curve: point(0, -radius - mark.width / 2 - padding)
    };
}

export function changeMarkRadius(mark: CityMarking, value: number): CityMarking {
    if (mark.arcRadius) {
        const arcRadius = clamp(value, 0.5, 200);
        return { ...mark, arcRadius, length: mark.length * arcRadius / mark.arcRadius };
    }
    const bendRadius = value ? Math.sign(value) * Math.max(Math.abs(value), mark.width, mark.length / Math.PI) : 0;
    return { ...mark, bendRadius };
}

export function transformMark(mark: CityMarking, mode: MarkHandle, along: number, across: number): CityMarking {
    if (mode === 'length') return { ...mark, length: clamp(mark.length + 2 * along, 0.1, 500) };
    if (mode === 'width') return { ...mark, width: clamp(mark.width + 2 * across, 0.05, 40) };
    if (mark.arcRadius) return changeMarkRadius(mark, mark.arcRadius - across);
    const curvature = (mark.bendRadius ? 1 / mark.bendRadius : 0) - across / Math.max(0.5, mark.length) ** 2 * 8;
    return changeMarkRadius(mark, Math.abs(curvature) < 0.001 ? 0 : 1 / curvature);
}
