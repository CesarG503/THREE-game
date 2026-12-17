import { AuthError } from "./AuthService.js"
import { isPlatformImageUrl, isSafeMotionStyleValue, validateMotionComposition, validateMotionCss, type MotionRuntimeContext } from "../shared/viperMotionContract.js"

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
  // Map-level HUD composition (`gameConfig.screens.hudMotion`), same contract as every screen.
  const hud = (data.gameConfig as any)?.screens?.hudMotion
  if (hud !== undefined && hud !== null) assertValidMotionComposition(hud, "hud")
  const modes = (data.gameConfig as any)?.experienceModes
  if (!Array.isArray(modes)) return
  for (const mode of modes) {
    const screen = mode?.deathScreen
    if (!screen) continue
    if (screen.customCss !== undefined) assertValidMotionCss(screen.customCss)
    assertSafeDeathElements(screen.elements)
    assertSafeDeathImages(screen)
    if (screen.motion) assertValidMotionComposition(screen.motion, "death")
  }
}


/**
 * Death screen elements (the editable layers the Studio keeps beside `motion`) carry inline styles that the client
 * applies as written. Each value passes the same rule as composition styles, so a request made straight to the API
 * can't load external images through `gradient`, `filter` or `clipPath`, or inject markup.
 */
function assertSafeDeathElements(elements: unknown): void {
  if (elements === undefined || elements === null) return
  if (!Array.isArray(elements) || elements.length > 128) reject(["deathScreen.elements: usa una lista de hasta 128 elementos."])
  const errors: string[] = []
  elements.forEach((element: any, index: number) => {
    const style = element?.style
    if (style === undefined || style === null) return
    if (typeof style !== "object" || Array.isArray(style)) { errors.push(`deathScreen.elements[${index}].style: usa un objeto.`); return }
    for (const [key, value] of Object.entries(style)) {
      if (!isSafeMotionStyleValue(value)) errors.push(`deathScreen.elements[${index}].style.${key}: valor no permitido (sin url(), imágenes externas ni marcado).`)
    }
  })
  if (errors.length) reject(errors)
}

/**
 * Blocks external image URLs on death screens (IP leak / tracking): only platform-managed or relative engine images.
 */
function assertSafeDeathImages(screen: Record<string, any>): void {
  const errors: string[] = []
  const check = (value: unknown, path: string) => {
    if (typeof value === "string" && value.trim() !== "" && !isPlatformImageUrl(value)) {
      errors.push(`${path}: solo imágenes de la biblioteca de VIPER.`)
    }
  }
  check(screen.backgroundImage, "deathScreen.backgroundImage")
  check(screen.background?.imageUrl, "deathScreen.background.imageUrl")
  if (Array.isArray(screen.elements)) {
    screen.elements.forEach((element: any, index: number) => check(element?.imageUrl, `deathScreen.elements[${index}].imageUrl`))
  }
  if (Array.isArray(screen.background?.cubeEnvironment?.layers)) {
    screen.background.cubeEnvironment.layers.forEach((layer: any, index: number) => check(layer?.imageUrl, `deathScreen.background.cubeEnvironment.layers[${index}].imageUrl`))
  }
  if (Array.isArray(screen.layers)) {
    screen.layers.forEach((layer: any, index: number) => check(layer?.imageUrl, `deathScreen.layers[${index}].imageUrl`))
  }
  if (errors.length) reject(errors)
}
