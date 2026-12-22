// Only bounded, declarative visual parameters travel with a shot. No shader code or URLs.
export const styleRanges = {
  lineWidth: [0.01, 0.6, 0.01, 0.07],
  lineOpacity: [0, 1, 0.01, 0.92],
  lineLife: [0.05, 3, 0.05, 0.65],
  phaseSpeed: [-15, 15, 0.25, 2],
  fresnel: [0, 4, 0.1, 1.6],
  smokeWidth: [0.02, 1, 0.01, 0.12],
  smokeOpacity: [0, 1, 0.01, 0.42],
  smokeLife: [0.1, 3, 0.05, 0.7],
  smokeRise: [0, 3, 0.05, 0.35],
} as const

export type ShotStyle = Record<keyof typeof styleRanges, number> & {
  lineColor: string
  smokeColor: string
  flash: boolean
}

function color(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

export function shotStyle(raw?: Partial<ShotStyle> | null): ShotStyle {
  const style = {
    lineColor: color(raw?.lineColor, "#ff3038"),
    smokeColor: color(raw?.smokeColor, "#b4bdca"),
    flash: raw?.flash !== false,
  } as ShotStyle
  for (const key of Object.keys(styleRanges) as (keyof typeof styleRanges)[]) {
    const [min, max, , fallback] = styleRanges[key]
    const value = raw?.[key]
    style[key] = typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
  }
  return style
}
