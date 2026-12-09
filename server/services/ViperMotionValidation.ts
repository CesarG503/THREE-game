import postcss from "postcss"
import { AuthError } from "./AuthService.js"

type MotionRuntimeContext = "death" | "loading" | "transition"

const selector = /^(?:\[data-element-id="[a-z][a-z0-9_-]{0,63}"\]|\.viper-death-bg(?:-image|-overlay)?)(?:::(?:before|after))?$/
const property = /^(?:--vm-[a-z0-9_-]+|color|background|background-color|background-image|font-family|font-size|font-weight|letter-spacing|line-height|text-align|text-transform|width|height|left|right|top|bottom|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow|opacity|transform|transform-origin|clip-path|mask-image|filter|animation|animation-name|animation-duration|animation-delay|animation-timing-function|content)$/
const forbidden = /(?:url\s*\(|expression\s*\(|@import|javascript:|data:|position\s*:|var\s*\(\s*--(?!vm-))/i
const motionProperties = new Set(["opacity", "translateX", "translateY", "scale", "rotate", "color", "backgroundColor"])
const screenTypes = new Set(["death", "loading", "transition", "victory", "defeat", "spectator", "intro", "countdown"])
const runtimeContexts: readonly MotionRuntimeContext[] = ["death", "loading", "transition"]
const trackPhases = new Set(["enter", "ambient", "exit"])
const layerTypes = new Set(["title", "subtitle", "panel", "divider", "image", "respawn_countdown", "remaining_lives", "killer_info", "stats", "action_button", "text", "shape", "badge", "container", "progress_bar", "killfeed", "effect_overlay"])
const deathOnlyLayerTypes = new Set(["respawn_countdown", "remaining_lives", "killer_info", "killfeed", "stats", "action_button"])
const eases = new Set(["linear", "inQuad", "outQuad", "inOutQuad", "inCubic", "outCubic", "inOutCubic", "outExpo", "outBack"])
const deathVariables = new Set(["killer_name", "killer_weapon", "cause", "details", "remaining_lives", "countdown", "title", "message", "accentColor", "damage_dealt", "damage_taken", "distance", "placement", "time_alive", "role", "game_mode", "score", "victim_name", "killer_clan", "headshot", "kill_count", "match_time", "xp_gained"])
const loadingVariables = new Set(["map_name", "mode", "percent", "stage", "progress_label"])
const transitionVariables = new Set(["map_name", "from_map", "to_map", "mode"])
const contextVariables: Record<MotionRuntimeContext, ReadonlySet<string>> = {
  death: deathVariables,
  loading: loadingVariables,
  transition: transitionVariables,
}
const safeColor = /^(?:#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/
const backgroundRanges: Record<string, [number, number]> = { count:[1,20], size:[8,100], spread:[0.1,2.5], depth:[0,1200], perspective:[350,1800], positionX:[-50,50], positionY:[-50,50], positionZ:[-900,900], formation:[0,1], speed:[0,3], intensity:[0,1], orbit:[0,2], cameraX:[-45,45], cameraY:[-45,45], rotation:[-360,360], glow:[0,1] }

function validValue(key: string, value: unknown): boolean {
  if (key === "color" || key === "backgroundColor") return typeof value === "string" && value.length <= 64 && safeColor.test(value)
  if (typeof value !== "number" || !Number.isFinite(value)) return false
  if (key === "opacity") return value >= 0 && value <= 1
  if (key === "scale") return value >= 0 && value <= 5
  if (key === "rotate") return Math.abs(value) <= 720
  return Math.abs(value) <= 1000
}

export function assertValidMotionCss(css: unknown): void {
  if (typeof css !== "string" || Buffer.byteLength(css) > 8192) throw new AuthError(400, "Viper Motion: CSS demasiado grande o invalido")
  let root: postcss.Root
  try { root = postcss.parse(css) } catch { throw new AuthError(400, "Viper Motion: CSS invalido") }
  let declarations = 0
  let keyframes = 0
  root.walk((node) => {
    if (node.type === "atrule") {
      keyframes++
      if (node.name !== "keyframes" || !/^vm-[a-z0-9_-]{1,48}$/.test(node.params)) throw new AuthError(400, `css: la regla @${node.name} ${node.params} no está permitida. Solo @keyframes con nombre vm-…`)
    }
    if (node.type === "rule") {
      if (node.parent?.type === "atrule" ? !/^(?:from|to|(?:100|[1-9]?\d)%)$/.test(node.selector) : !node.selectors.every((s) => selector.test(s.trim()))) throw new AuthError(400, `css: el selector "${String(node.selector).slice(0, 80)}" no está permitido. Usa [data-element-id="…"] o .viper-death-bg`)
    }
    if (node.type === "decl") {
      declarations++
      if (!property.test(node.prop)) throw new AuthError(400, `css: la propiedad "${node.prop}" no está permitida en composiciones`)
      if (/\binfinite\b/i.test(node.value)) throw new AuthError(400, `css: ${node.prop} usa "infinite". Las repeticiones se hacen con pistas de fase "ambient"`)
      if (node.value.length > 500 || forbidden.test(node.value)) throw new AuthError(400, `css: el valor de ${node.prop} no está permitido (url(), expresiones o más de 500 caracteres)`)
    }
  })
  if (declarations > 128 || keyframes > 16) throw new AuthError(400, `css: ${declarations} declaraciones y ${keyframes} reglas @; el máximo es 128 y 16`)
}

export function assertValidMotionComposition(motion: unknown, context?: MotionRuntimeContext): void {
  if (!motion || typeof motion !== "object" || Array.isArray(motion)) throw new AuthError(400, "Viper Motion: composicion invalida")
  const raw = motion as Record<string, any>
  if (Buffer.byteLength(JSON.stringify(raw)) > 32768 || raw.schemaVersion !== 1 || typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 80 || !Array.isArray(raw.compatibleTypes) || !raw.compatibleTypes.length || raw.compatibleTypes.some((v: unknown) => typeof v !== "string" || !screenTypes.has(v))) throw new AuthError(400, "Viper Motion: composicion incompatible")
  if (context !== undefined && !raw.compatibleTypes.includes(context)) throw new AuthError(400, `Viper Motion: la composicion no es compatible con ${context}`)
  if (raw.css !== undefined) assertValidMotionCss(raw.css)
  const declaredContexts: MotionRuntimeContext[] = Array.from(new Set(raw.compatibleTypes.filter((v: unknown): v is MotionRuntimeContext => typeof v === "string" && (runtimeContexts as readonly string[]).includes(v))))
  // Same compatibility rule as the client: playback context is strict; without it, "death" keeps its old rules.
  const variableContexts: MotionRuntimeContext[] = context ? [context] : declaredContexts
  const hasNonDeathRuntime = context ? context !== "death" : declaredContexts.length > 0 && !declaredContexts.includes("death")
  if (raw.backgroundPreset !== undefined && !["bg_3d_vignette", "bg_proc_competitivo", "bg_voxel_cubes"].includes(raw.backgroundPreset)) throw new AuthError(400, "Viper Motion: fondo no permitido")
  if (raw.backgroundScene !== undefined) {
    const scene = raw.backgroundScene
    if (!scene || typeof scene !== "object" || Array.isArray(scene) || raw.backgroundPreset !== "bg_voxel_cubes" || !["orbital","tunnel","scatter"].includes(scene.layout) || !Array.isArray(scene.colors) || scene.colors.length < 1 || scene.colors.length > 6 || scene.colors.some((color: unknown) => typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) || Object.entries(backgroundRanges).some(([key,[min,max]]) => (scene[key] === undefined && (key === "positionZ" || key === "formation")) ? false : !Number.isFinite(scene[key]) || scene[key] < min || scene[key] > max) || !Number.isInteger(scene.count)) throw new AuthError(400, "Viper Motion: escena de fondo invalida")
  }
  if (raw.backgroundTimeline !== undefined) {
    if (!raw.backgroundScene || !Array.isArray(raw.backgroundTimeline) || raw.backgroundTimeline.length > 16 || raw.backgroundTimeline.some((track: any) => { const range = backgroundRanges[track?.property]; return !range || track.property === "count" || !Number.isFinite(track.at) || track.at < 0 || !Number.isFinite(track.duration) || track.duration < 0 || track.at + track.duration > raw.durationMs || !Number.isFinite(track.from) || !Number.isFinite(track.to) || track.from < range[0] || track.from > range[1] || track.to < range[0] || track.to > range[1] || (track.ease !== undefined && !eases.has(track.ease)) })) throw new AuthError(400, "Viper Motion: pistas de fondo invalidas")
  }
  if (!Number.isFinite(raw.durationMs) || raw.durationMs < 0 || raw.durationMs > 30000) throw new AuthError(400, "durationMs: usa un número entre 0 y 30000 (milisegundos)")
  if (!Array.isArray(raw.layers) || raw.layers.length > 32) throw new AuthError(400, "layers: usa una lista de hasta 32 capas")
  if (!Array.isArray(raw.timeline) || raw.timeline.length > 64) throw new AuthError(400, "timeline: usa una lista de hasta 64 pistas")
  const ids = new Set<string>()
  for (const layer of raw.layers) {
    const where = `layers[${raw.layers.indexOf(layer)}]`
    if (!layer || typeof layer !== "object" || Array.isArray(layer)) throw new AuthError(400, `${where}: cada capa es un objeto { id, type, … }`)
    if (typeof layer.id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(layer.id)) throw new AuthError(400, `${where}.id: usa minúsculas, números, - o _, empezando por una letra`)
    if (ids.has(layer.id)) throw new AuthError(400, `${where}.id: "${layer.id}" está repetido; cada capa necesita un id distinto`)
    if (!layerTypes.has(layer.type)) throw new AuthError(400, `${where}.type: "${String(layer.type).slice(0, 40)}" no existe. Tipos: ${[...layerTypes].join(", ")}`)
    ids.add(layer.id)
    if (hasNonDeathRuntime && (deathOnlyLayerTypes.has(layer.type) || layer.action !== undefined)) throw new AuthError(400, `Viper Motion: la capa ${layer.id} solo funciona en pantallas de muerte`)
    if (layer.content !== undefined && (typeof layer.content !== "string" || layer.content.length > 500)) throw new AuthError(400, `layers.${layer.id}.content: texto de hasta 500 caracteres`)
    if (layer.assetId !== undefined && (layer.type !== "image" || typeof layer.assetId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(layer.assetId))) throw new AuthError(400, `layers.${layer.id}.assetId: usa el identificador de una imagen de la biblioteca`)
    if (layer.alt !== undefined && (typeof layer.alt !== "string" || layer.alt.length > 500)) throw new AuthError(400, `layers.${layer.id}.alt: texto alternativo de hasta 500 caracteres`)
    if (layer.fit !== undefined && !["contain", "cover"].includes(layer.fit)) throw new AuthError(400, `layers.${layer.id}.fit: usa contain o cover`)
    if (variableContexts.length && typeof layer.content === "string") {
      for (const match of layer.content.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
        const token = match[1]
        if (!token) continue
        if (!variableContexts.some((ctx) => contextVariables[ctx].has(token))) throw new AuthError(400, `Viper Motion: variable {${token}} no disponible en ${variableContexts.join(", ")}`)
      }
    }
    for (const key of ["x", "y", "width", "height"]) if (layer[key] !== undefined && (!Number.isFinite(layer[key]) || layer[key] < 0 || layer[key] > 100)) throw new AuthError(400, `layers.${layer.id}.${key}: usa un porcentaje entre 0 y 100`)
    if (layer.action !== undefined && !["respawn", "spectate", "restart", "lobby"].includes(layer.action)) throw new AuthError(400, `layers.${layer.id}.action: usa respawn, spectate, restart o lobby`)
    if (layer.style !== undefined) {
      if (!layer.style || typeof layer.style !== "object" || Array.isArray(layer.style)) throw new AuthError(400, `layers.${layer.id}.style: usa un objeto { color: "#fff", … }`)
      for (const [key, value] of Object.entries(layer.style)) {
        if (!/^(?:fontSize|fontWeight|fontFamily|color|textAlign|textTransform|letterSpacing|lineHeight|backgroundColor|borderColor|borderWidth|borderRadius|opacity|padding|boxShadow|textShadow|rotation|scaleX|scaleY|gradient|filter|clipPath)$/.test(key)) throw new AuthError(400, `layers.${layer.id}.style.${key}: propiedad de estilo no admitida; usa CSS de la composición para otras`)
        if ((typeof value !== "string" && typeof value !== "number") || String(value).length > 200 || forbidden.test(String(value))) throw new AuthError(400, `layers.${layer.id}.style.${key}: usa un texto o número de hasta 200 caracteres, sin url() ni expresiones`)
      }
    }
  }
  for (const track of raw.timeline) {
    const where = `timeline[${raw.timeline.indexOf(track)}]`
    if (!track || typeof track !== "object" || Array.isArray(track)) throw new AuthError(400, `${where}: cada pista es un objeto { target, at, duration, properties }`)
    if (!ids.has(track.target)) throw new AuthError(400, `${where}.target: "${String(track.target).slice(0, 64)}" no es el id de ninguna capa`)
    if (!Number.isFinite(track.at) || track.at < 0 || !Number.isFinite(track.duration) || track.duration < 0) throw new AuthError(400, `${where}: at y duration son milisegundos iguales o mayores que 0`)
    if (track.at + track.duration > raw.durationMs) throw new AuthError(400, `${where}: termina en ${track.at + track.duration} ms, después de durationMs (${raw.durationMs}). Acorta la pista o alarga la composición`)
    if (track.phase !== undefined && (typeof track.phase !== "string" || !trackPhases.has(track.phase))) throw new AuthError(400, `${where}.phase: usa enter, ambient o exit`)
    if (track.alternate !== undefined && typeof track.alternate !== "boolean") throw new AuthError(400, `${where}.alternate: usa true o false`)
    if (!track.properties || typeof track.properties !== "object" || Array.isArray(track.properties) || !Object.keys(track.properties).length) throw new AuthError(400, `${where}.properties: usa un objeto como { "opacity": [0, 1] }`)
    for (const [key, value] of Object.entries(track.properties)) {
      if (!motionProperties.has(key)) throw new AuthError(400, `${where}.properties.${key}: no se puede animar. Propiedades: ${[...motionProperties].join(", ")}`)
      if (!Array.isArray(value) || value.length !== 2 || value.some((v) => !validValue(key, v))) throw new AuthError(400, `${where}.properties.${key}: usa [desde, hasta] con valores válidos para ${key}`)
    }
    if (track.ease !== undefined && !eases.has(track.ease)) throw new AuthError(400, `${where}.ease: "${String(track.ease).slice(0, 40)}" no existe. Ejemplos: linear, outCubic, inOutSine, outExpo`)
  }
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
