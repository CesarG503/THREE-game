import { AuthError } from "./AuthService.js"
import { validateMotionComposition, validateMotionCss, type MotionRuntimeContext } from "../shared/viperMotionContract.js"

/**
 * Server side of Viper Motion: the same shared contract the editor and the runtime use
 * (server/shared/viperMotionContract.ts), so a composition the client accepts is the one the server saves.
 * Every rejection carries the contract's messages (path, reason, fix), at most five.
 */
function reject(errors: string[]): never {
  const shown = errors.slice(0, 5).join(" · ")
  throw new AuthError(400, `${shown}${errors.length > 5 ? ` (y ${errors.length - 5} más)` : ""}`)
}

export function assertValidMotionCss(css: unknown): void {
  if (typeof css !== "string") reject(["css: usa un texto CSS."])
  const checked = validateMotionCss(css)
  if (checked.errors.length) reject(checked.errors)
}

export function assertValidMotionComposition(motion: unknown, context?: MotionRuntimeContext): void {
  if (!motion || typeof motion !== "object" || Array.isArray(motion)) reject(["La composición debe ser un objeto { … }."])
  const checked = validateMotionComposition(motion, context ? { context } : {})
  if (checked.errors.length) reject(checked.errors)
}

export function validateMapMotion(data: Record<string, unknown>): void {
  const modes = (data.gameConfig as any)?.experienceModes
  if (!Array.isArray(modes)) return
  for (const mode of modes) {
    const screen = mode?.deathScreen
    if (!screen) continue
    if (screen.customCss !== undefined) assertValidMotionCss(screen.customCss)
    if (screen.motion) assertValidMotionComposition(screen.motion, "death")
  }
}
