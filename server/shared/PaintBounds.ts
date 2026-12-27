import { density } from "./PaintGrid.js";
type Span = [number, number];
export type Rectangle = { x: number; z: number; w: number; d: number; yaw: number };

// Scan each horizontal row once, joining overlapping spans instead of counting
// shared cells twice. Both the denominator and each hit use this same mask.
export function paintBounds(rectangles: Rectangle[], circleRadius = 0, clip?: Map<number, number[][]>) {
  const rows = new Map<number, Span[]>();
  const cell = (v: number) => Math.ceil(v * density - 0.5);
  function append(j: number, x: number, end: number) {
    const a = cell(x),
      b = cell(end);
    if (a >= b) return;
    let row = rows.get(j);
    if (!row) rows.set(j, (row = []));
    row.push([a, b]);
  }
  if (circleRadius > 0) {
    for (let j = cell(-circleRadius); j < cell(circleRadius); j++) {
      const span = Math.sqrt(Math.max(0, circleRadius ** 2 - ((j + 0.5) / density) ** 2));
      append(j, -span, span);
    }
  }
  for (const { x, z, w, d, yaw } of rectangles) {
    if (![x, z, w, d, yaw].every(Number.isFinite) || w <= 0 || d <= 0) continue;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const corners = ([
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as Span[]).map(([a, b]): Span => [x + (w * a * c + d * b * s) / 2, z + (d * b * c - w * a * s) / 2]);
    const zs = corners.map((p) => p[1]);
    const first = cell(Math.min(...zs)),
      end = cell(Math.max(...zs));
    if (end - first > 100000) continue;
    for (let j = first; j < end; j++) {
      const v = (j + 0.5) / density;
      let left = Infinity,
        right = -Infinity;
      for (let i = 0; i < 4; i++) {
        const [ax, az] = corners[i]!,
          [bx, bz] = corners[(i + 1) % 4]!;
        if (az <= v === bz <= v) continue;
        const u = ax + ((v - az) * (bx - ax)) / (bz - az);
        left = Math.min(left, u);
        right = Math.max(right, u);
      }
      append(j, left, right);
    }
  }
  let total = 0;
  for (const [j, row] of rows) {
    row.sort((a, b) => a[0] - b[0]);
    let k = 0;
    for (const span of row) {
      if (k && span[0] <= row[k - 1]![1]) row[k - 1]![1] = Math.max(row[k - 1]![1], span[1]);
      else row[k++] = span;
    }
    row.length = k;
    if (clip) {
      const spans = row.splice(0);
      for (const [l, r] of clip.get(j) ?? [])
        for (const [a, b] of spans) {
          const start = Math.max(a, l!),
            end = Math.min(b, r!);
          if (start < end) row.push([start, end]);
        }
    }
    for (const [a, b] of row) total += b - a;
  }
  return { rows, total, contains: (i: number, j: number) => rows.get(j)?.some(([a, b]) => a <= i && i < b) ?? false };
}
