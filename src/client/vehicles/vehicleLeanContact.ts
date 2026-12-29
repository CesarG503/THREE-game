// Points are measured once in the rolled group's scaled coordinates.
export function leanContactFromPoints(points: readonly { x: number; y: number }[]): (lean: number) => number {
	if (!points.length) return () => 0;
	const unique = [...new Map(points.map(p => [`${p.x},${p.y}`, { x: p.x, y: p.y }])).values()].sort((a, b) => a.x - b.x || a.y - b.y);
	const cross = (a: typeof unique[number], b: typeof unique[number], c: typeof unique[number]) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
	const half = (list: typeof unique) => { const out: typeof unique = []; for (const p of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } return out; };
	const hull = unique.length < 3 ? unique : [...half(unique).slice(0, -1), ...half([...unique].reverse()).slice(0, -1)];
	const bottom = (angle: number) => { const s = Math.sin(angle), c = Math.cos(angle); let min = Infinity; for (const p of hull) min = Math.min(min, p.x * s + p.y * c); return min; };
	const level = bottom(0);
	return angle => level - bottom(angle);
}
