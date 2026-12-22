import { DEATH_LIMITS } from "../game/deathSchema.js"

export const blastRanges = {
  radius: [0.1, 100, 0.1, 5],
  damage: [0, DEATH_LIMITS.maxDamagePerHit, 1, 50],
  impacts: [1, 20, 1, 1],
} as const

export type ShotBlast = {
  enabled: boolean
  radius: number
  damage: number
  impacts: number
  falloff: boolean
  selfDamage: boolean
}

export function shotBlast(raw?: Partial<ShotBlast> | null): ShotBlast {
  function field(key: keyof typeof blastRanges) {
    const [min, max, , fallback] = blastRanges[key]
    const value = raw?.[key]
    return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
  }
  return {
    enabled: raw?.enabled === true,
    radius: field("radius"),
    damage: Math.round(field("damage")),
    impacts: Math.floor(field("impacts")),
    falloff: raw?.falloff === true,
    selfDamage: raw?.selfDamage !== false,
  }
}
