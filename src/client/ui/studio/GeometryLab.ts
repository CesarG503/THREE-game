import { seededRandom } from "../../../../server/shared/viperMotionContract";

export type PaletteConfig = { colors: string[]; mode: "cycle" | "gradient" | "random" };
export function spatialInstanceColors(count: number, palette: PaletteConfig, seed: number): string[] {
	const random = seededRandom(seed), colors = palette.colors;
	const rgb = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
	return Array.from({ length: count }, (_, index) => {
		if (palette.mode === "cycle") return colors[index % colors.length]!;
		if (palette.mode === "random") return colors[Math.floor(random() * colors.length)]!;
		const t = (count <= 1 ? 0 : index / (count - 1)) * (colors.length - 1), segment = Math.min(colors.length - 2, Math.floor(t)), f = t - segment;
		const a = rgb(colors[segment]!), b = rgb(colors[segment + 1]!);
		return `#${a.map((v, c) => Math.round(v + (b[c]! - v) * f).toString(16).padStart(2, "0")).join("")}`;
	});
}
export type PathPoint = [number, number, number];
function catmull(points: PathPoint[], t: number): PathPoint {
	const scaled = t * (points.length - 1), i = Math.min(points.length - 2, Math.floor(scaled)), u = scaled - i;
	const p0 = points[Math.max(0, i - 1)]!, p1 = points[i]!, p2 = points[i + 1]!, p3 = points[Math.min(points.length - 1, i + 2)]!;
	return [0, 1, 2].map(axis => .5 * (2*p1[axis]!+(-p0[axis]!+p2[axis]!)*u+(2*p0[axis]!-5*p1[axis]!+4*p2[axis]!-p3[axis]!)*u*u+(-p0[axis]!+3*p1[axis]!-3*p2[axis]!+p3[axis]!)*u*u*u)) as PathPoint;
}
export function pointsOnArcPath(points: PathPoint[], count: number): PathPoint[] {
	const sampled = Array.from({ length: 513 }, (_, i) => catmull(points, i / 512)), lengths = [0];
	for (let i = 1; i < sampled.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(...sampled[i]!.map((v, a) => v - sampled[i - 1]![a]!)));
	return Array.from({ length: count }, (_, n) => {
		const target = lengths[512]! * (count === 1 ? .5 : n / (count - 1)); let i = 1;
		while (i < lengths.length - 1 && lengths[i]! < target) i++;
		const f = (target - lengths[i - 1]!) / Math.max(1e-9, lengths[i]! - lengths[i - 1]!);
		return catmull(points, ((i - 1) + f) / 512);
	});
}
