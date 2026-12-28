export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };

/** Seeded gradient Perlin with analytic derivatives, without a repeating permutation table. */
const directions = Array.from({length:8},(_,i):[number,number] => [Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
export function perlin(x: number, z: number, seed: number): [number, number, number] {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const derivative = (t: number) => 30 * t * t * (t - 1) * (t - 1);
  const u = fade(fx), v = fade(fz), du = derivative(fx), dv = derivative(fz);
  const gradient = (a: number, b: number): [number, number] => {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return directions[h & 7]!;
  };
  const g00 = gradient(ix, iz), g10 = gradient(ix + 1, iz), g01 = gradient(ix, iz + 1), g11 = gradient(ix + 1, iz + 1);
  const a = g00[0] * fx + g00[1] * fz, b = g10[0] * (fx - 1) + g10[1] * fz;
  const c = g01[0] * fx + g01[1] * (fz - 1), d = g11[0] * (fx - 1) + g11[1] * (fz - 1);
  return [lerp(lerp(a, b, u), lerp(c, d, u), v),
    lerp(lerp(g00[0], g10[0], u) + (b - a) * du, lerp(g01[0], g11[0], u) + (d - c) * du, v),
    lerp(lerp(g00[1], g10[1], u), lerp(g01[1], g11[1], u), v) + (lerp(c, d, u) - lerp(a, b, u)) * dv];
}
