// Zero preserves the lifetime-only behaviour of older bouncing weapons.
export function bounceLimit(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.floor(value))) : 0;
}

export const liquidRanges = {
  flow: [2, 18, 1, 10],
  width: [0.02, 0.4, 0.01, 0.09],
  spread: [0, 1, 0.05, 0.35],
  radius: [0.15, 4, 0.05, 0.85],
  splatter: [0, 1, 0.05, 0.7],
  droplets: [0, 48, 1, 22],
  dropSize: [0.3, 2.5, 0.1, 1],
  splashPower: [0.25, 2, 0.05, 1],
  duration: [0, 300, 1, 0],
} as const;

export type ShotLiquid = Record<keyof typeof liquidRanges, number> & { color: string; continuous: boolean; useRoleColor: boolean };

export function shotLiquid(raw?: Partial<ShotLiquid> | null): ShotLiquid {
  function field(key: keyof typeof liquidRanges) {
    const [min, max, , fallback] = liquidRanges[key];
    const n = raw?.[key];
    return typeof n === "number" && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }
  return {
    color: typeof raw?.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : "#13d6ad",
    useRoleColor:raw?.useRoleColor===true,
    continuous: raw?.continuous !== false,
    flow: Math.round(field("flow")),
    width: field("width"),
    spread: field("spread"),
    radius: field("radius"),
    splatter: field("splatter"),
    droplets: Math.round(field("droplets")),
    dropSize: field("dropSize"),
    splashPower: field("splashPower"),
    duration: field("duration"),
  };
}
