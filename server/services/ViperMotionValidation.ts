import { vehicleErrors } from "../shared/vehicleContract.js"
import { validateMapActors } from "../shared/actorContract.js"
import { AuthError } from "./AuthService.js"
import { validateCameraTimeSequence } from "../shared/cameraTimeSequence.js"
import { validateCameraZones, validateRaceNodes } from "../shared/raceValidation.js"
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
  const actorErrors = validateMapActors(data.objects)
  if (actorErrors.length) reject(actorErrors)
  const wrongVehicles = vehicleErrors(data.objects)
  if (wrongVehicles.length) reject(wrongVehicles)
  const raceErrors = validateRaceNodes(data.objects)
  if (raceErrors.length) reject(raceErrors)
  const cameraZoneErrors = validateCameraZones(data.objects)
  if (cameraZoneErrors.length) reject(cameraZoneErrors)
  validateCameraProfiles((data.gameConfig as any)?.cameraProfiles)
  const cameraSequenceErrors = validateCameraTimeSequence((data.gameConfig as any)?.cameraTimeSequence, (data.gameConfig as any)?.cameraProfiles)
  if (cameraSequenceErrors.length) reject(cameraSequenceErrors)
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

export function validateCameraProfiles(raw: unknown): void {
  if (raw === undefined) return
  if (!Array.isArray(raw) || raw.length > 32) reject(["gameConfig.cameraProfiles: usa una lista de hasta 32 perfiles."])
  const ids = new Set<string>()
  const styles = new Set(["third-person", "first-person", "fixed", "top-down"])
  const ranges: Record<string, [number, number]> = {
    distance: [1.5, 20], height: [0.5, 10], shoulder: [-10, 10], fov: [30, 120], smoothing: [0, 1],
    pitchMin: [-Math.PI / 2, Math.PI / 2], pitchMax: [-Math.PI / 2, Math.PI / 2],
    yawLock: [-180, 180], speedFov: [0, 30],
    recenterDelaySeconds: [0, 10], recenterSpeed: [0.2, 12], recenterDeadZoneDeg: [0, 30], maxAngularLagDeg: [0, 45], anticipationSeconds: [0, 1],
    collisionMinDistance: [0.3, 6], collisionMaxRise: [0, 8], collisionRecoverSpeed: [0.5, 20],
  }
  const optional = new Set(["pitchMin", "pitchMax", "yawLock", "speedFov", "recenterDelaySeconds", "recenterSpeed", "recenterDeadZoneDeg", "maxAngularLagDeg", "anticipationSeconds", "collisionMinDistance", "collisionMaxRise", "collisionRecoverSpeed"])
  const errors: string[] = []
  raw.forEach((profile: any, index: number) => {
    const path = `gameConfig.cameraProfiles[${index}]`
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) { errors.push(`${path}: usa un objeto.`); return }
    if (typeof profile.id !== "string" || !profile.id.trim() || profile.id.length > 64 || ids.has(profile.id)) errors.push(`${path}.id: debe ser texto único de hasta 64 caracteres.`)
    else ids.add(profile.id)
    if (typeof profile.name !== "string") errors.push(`${path}.name: usa un texto.`)
    if (!styles.has(profile.style)) errors.push(`${path}.style: estilo desconocido.`)
    if (profile.behavior !== undefined && profile.behavior !== "modern" && profile.behavior !== "standard") errors.push(`${path}.behavior: valor desconocido.`)
    if (profile.transition !== undefined && profile.transition !== "cut" && profile.transition !== "smooth") errors.push(`${path}.transition: valor desconocido.`)
    if (profile.framing !== undefined && profile.framing !== "single" && profile.framing !== "pair") errors.push(`${path}.framing: valor desconocido.`)
    if (profile.orientationMode !== undefined && !["free", "auto", "locked"].includes(profile.orientationMode)) errors.push(`${path}.orientationMode: valor desconocido.`)
    if (profile.collisionResponse !== undefined && !["rise", "pull-in", "none"].includes(profile.collisionResponse)) errors.push(`${path}.collisionResponse: valor desconocido.`)
    if (profile.orientationReference !== undefined && !["target-heading", "movement", "world"].includes(profile.orientationReference)) errors.push(`${path}.orientationReference: valor desconocido.`)
    if (profile.recenterPitch !== undefined && typeof profile.recenterPitch !== "boolean") errors.push(`${path}.recenterPitch: debe ser booleano.`)
    if (profile.transitionSeconds !== undefined && (typeof profile.transitionSeconds !== "number" || !Number.isFinite(profile.transitionSeconds) || profile.transitionSeconds < 0 || profile.transitionSeconds > 5)) errors.push(`${path}.transitionSeconds: número fuera de rango.`)
    if (profile.style === "fixed" && (typeof profile.anchorCameraId !== "string" || profile.anchorCameraId.length > 64)) errors.push(`${path}.anchorCameraId: debe ser texto de hasta 64 caracteres.`)
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const value = profile[key]
      if (value === undefined && optional.has(key)) continue
      if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) errors.push(`${path}.${key}: número fuera de rango.`)
    }
    if (typeof profile.pitchMin === "number" && typeof profile.pitchMax === "number" && profile.pitchMin > profile.pitchMax) errors.push(`${path}.pitchMin: no puede ser mayor que pitchMax.`)
  })
  if (errors.length) reject(errors)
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
