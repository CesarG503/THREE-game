// Only bounded, declarative visual parameters travel with a shot. No shader code or URLs.
export const shotResources = {
  quarks: "Quarks · Fuego y chispas",
  burst: "Supernova",
  plasma: "Plasma azul",
  solar: "Llama solar",
  arcane: "Fuego fatuo",
  comet: "Cometa",
  pulse: "Pulso de energía",
  none: "Sin efecto",
} as const
export type ShotResource = keyof typeof shotResources

function resource(value: unknown, hidden: boolean) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(shotResources, value)
    ? value as ShotResource : hidden ? "none" : "quarks"
}

export const styleRanges = {
  impactScale: [0.1, 10, 0.1, 1],
  collisionScale: [0.1, 10, 0.1, 1],
  tracerScale: [0.1, 10, 0.1, 1],
  flashScale: [0.2, 3, 0.05, 1],
  flightScale: [0.2, 3, 0.05, 1],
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
  flashVfx: ShotResource
  flightVfx: ShotResource
}

function color(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

export function shotStyle(raw?: (Partial<ShotStyle> & { flash?: boolean; bulletVisible?: boolean }) | null): ShotStyle {
  const style = {
    lineColor: color(raw?.lineColor, "#ff3038"),
    smokeColor: color(raw?.smokeColor, "#b4bdca"),
    flashVfx: resource(raw?.flashVfx, raw?.flash === false),
    flightVfx: resource(raw?.flightVfx, raw?.bulletVisible === false),
  } as ShotStyle
  for (const key of Object.keys(styleRanges) as (keyof typeof styleRanges)[]) {
    const [min, max, , fallback] = styleRanges[key]
    const value = raw?.[key]
    style[key] = typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
  }
  return style
}
