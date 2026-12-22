// Shared silhouette for scoring, the ground texture and the decal atlas.
// Bake the lobes and satellite beads once, never use random numbers on a hit.
const divisions = 256;
export function paintShape(strength: number) {
  const a = Math.max(0, Math.min(1, strength));
  const radius: number[] = [];
  const drops: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < divisions; i++) {
    const t = (i * Math.PI * 2) / divisions;
    const lobe = 0.057 * Math.sin(5 * t) + 0.042 * Math.cos(8 * t + 0.9) + 0.018 * Math.sin(13 * t);
    const finger = Math.max(0, Math.sin(11 * t + 0.8 * Math.sin(3 * t))) ** 8;
    radius.push(0.955 + a * (-0.22 + lobe + finger * (0.11 + 0.065 * Math.cos(4 * t))));
  }
  for (let i = 0; i < Math.round(a * 28); i++) {
    const angle = i * 2.39996 + 0.1,
      r = (0.026 + 0.045 * (0.5 + 0.5 * Math.sin(47 * i)) ** 2) * Math.sqrt(a);
    const d = Math.min(1 - r, 0.95 - a * (0.05 + 0.08 * Math.cos(i * 5.32)));
    drops.push({ x: Math.cos(angle) * d, y: Math.sin(angle) * d, r });
  }
  function contains(x: number, y: number) {
    const q = x * x + y * y;
    if (q < 0.36) return true;
    if (q > 1) return false;
    const index = Math.round((Math.atan2(y, x) * divisions) / (2 * Math.PI)) & (divisions - 1);
    if (q <= radius[index]! ** 2) return true;
    for (const drop of drops) if ((x - drop.x) ** 2 + (y - drop.y) ** 2 <= drop.r ** 2) return true;
    return false;
  }
  return { radius, drops, contains };
}
const masks = Array.from({ length: 21 }, (_, i) => paintShape(i / 20));
export function paintMask(amount: number) {
  return masks[Math.max(0, Math.min(20, Math.round(amount * 20)))]!;
}
