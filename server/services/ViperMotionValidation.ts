import postcss from "postcss"
import { AuthError } from "./AuthService.js"

const selector = /^(?:\[data-element-id="[a-z][a-z0-9_-]{0,63}"\]|\.viper-death-bg(?:-image|-overlay)?)(?:::(?:before|after))?$/
const property = /^(?:--vm-[a-z0-9_-]+|color|background|background-color|background-image|font-family|font-size|font-weight|letter-spacing|line-height|text-align|text-transform|width|height|left|right|top|bottom|border|border-top|border-left|border-right|border-bottom|border-color|border-radius|border-width|box-shadow|text-shadow|opacity|transform|transform-origin|clip-path|mask-image|filter|animation|animation-name|animation-duration|animation-delay|animation-timing-function|content)$/
const forbidden = /(?:url\s*\(|expression\s*\(|@import|javascript:|data:|position\s*:|var\s*\(\s*--(?!vm-))/i
const motionProperties = new Set(["opacity", "translateX", "translateY", "scale", "rotate", "color", "backgroundColor"])
const screenTypes = new Set(["death", "loading", "transition", "victory", "defeat", "spectator", "intro", "countdown"])
const layerTypes = new Set(["title", "subtitle", "panel", "divider", "image", "respawn_countdown", "remaining_lives", "killer_info", "stats", "action_button", "text", "shape", "badge", "container", "progress_bar", "killfeed", "effect_overlay"])
const eases = new Set(["linear", "inQuad", "outQuad", "inOutQuad", "inCubic", "outCubic", "inOutCubic", "outExpo", "outBack"])
const deathVariables = new Set(["killer_name", "killer_weapon", "cause", "details", "remaining_lives", "countdown", "title", "message", "accentColor", "damage_dealt", "damage_taken", "distance", "placement", "time_alive", "role", "game_mode", "score", "victim_name", "killer_clan", "headshot", "kill_count", "match_time", "xp_gained"])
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

export function validateMapMotion(data: Record<string, unknown>): void {
  const modes = (data.gameConfig as any)?.experienceModes
  if (!Array.isArray(modes)) return
  for (const mode of modes) {
    const screen = mode?.deathScreen
    if (!screen) continue
    const cssValues = [screen.customCss, screen.motion?.css].filter((v) => v !== undefined)
    for (const css of cssValues) {
      if (typeof css !== "string" || Buffer.byteLength(css) > 8192) throw new AuthError(400, "Viper Motion: CSS demasiado grande o invalido")
      let root: postcss.Root
      try { root = postcss.parse(css) } catch { throw new AuthError(400, "Viper Motion: CSS invalido") }
      let declarations = 0
      let keyframes = 0
      root.walk((node) => {
        if (node.type === "atrule") {
          keyframes++
          if (node.name !== "keyframes" || !/^vm-[a-z0-9_-]{1,48}$/.test(node.params)) throw new AuthError(400, "Viper Motion: regla CSS no permitida")
        }
        if (node.type === "rule") {
          if (node.parent?.type === "atrule" ? !/^(?:from|to|(?:100|[1-9]?\d)%)$/.test(node.selector) : !node.selectors.every((s) => selector.test(s.trim()))) throw new AuthError(400, "Viper Motion: selector CSS no permitido")
        }
        if (node.type === "decl") {
          declarations++
          if (!property.test(node.prop) || node.value.length > 500 || forbidden.test(node.value) || /\binfinite\b/i.test(node.value)) throw new AuthError(400, "Viper Motion: propiedad CSS no permitida")
        }
      })
      if (declarations > 128 || keyframes > 16) throw new AuthError(400, "Viper Motion: demasiadas declaraciones CSS")
    }
    const motion = screen.motion
    if (!motion) continue
    if (Buffer.byteLength(JSON.stringify(motion)) > 32768 || motion.schemaVersion !== 1 || typeof motion.name !== "string" || !motion.name.trim() || motion.name.length > 80 || !Array.isArray(motion.compatibleTypes) || !motion.compatibleTypes.length || motion.compatibleTypes.some((v: unknown) => !screenTypes.has(String(v))) || !motion.compatibleTypes.includes("death")) throw new AuthError(400, "Viper Motion: composicion incompatible")
    if (motion.backgroundPreset !== undefined && !["bg_3d_vignette", "bg_proc_competitivo", "bg_voxel_cubes"].includes(motion.backgroundPreset)) throw new AuthError(400, "Viper Motion: fondo no permitido")
    if (motion.backgroundScene !== undefined) {
      const scene = motion.backgroundScene
      if (!scene || typeof scene !== "object" || Array.isArray(scene) || motion.backgroundPreset !== "bg_voxel_cubes" || !["orbital","tunnel","scatter"].includes(scene.layout) || !Array.isArray(scene.colors) || scene.colors.length < 1 || scene.colors.length > 6 || scene.colors.some((color: unknown) => typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) || Object.entries(backgroundRanges).some(([key,[min,max]]) => (scene[key] === undefined && (key === "positionZ" || key === "formation")) ? false : !Number.isFinite(scene[key]) || scene[key] < min || scene[key] > max) || !Number.isInteger(scene.count)) throw new AuthError(400, "Viper Motion: escena de fondo invalida")
    }
    if (motion.backgroundTimeline !== undefined) {
      if (!motion.backgroundScene || !Array.isArray(motion.backgroundTimeline) || motion.backgroundTimeline.length > 16 || motion.backgroundTimeline.some((track: any) => { const range = backgroundRanges[track?.property]; return !range || track.property === "count" || !Number.isFinite(track.at) || track.at < 0 || !Number.isFinite(track.duration) || track.duration < 0 || track.at + track.duration > motion.durationMs || !Number.isFinite(track.from) || !Number.isFinite(track.to) || track.from < range[0] || track.from > range[1] || track.to < range[0] || track.to > range[1] || (track.ease !== undefined && !eases.has(track.ease)) })) throw new AuthError(400, "Viper Motion: pistas de fondo invalidas")
    }
    if (!Number.isFinite(motion.durationMs) || motion.durationMs < 0 || motion.durationMs > 30000 || !Array.isArray(motion.layers) || motion.layers.length > 32 || !Array.isArray(motion.timeline) || motion.timeline.length > 64) throw new AuthError(400, "Viper Motion: limites excedidos")
    const ids = new Set<string>()
    for (const layer of motion.layers) {
      if (!/^[a-z][a-z0-9_-]{0,63}$/.test(layer?.id) || ids.has(layer.id) || !layerTypes.has(layer.type)) throw new AuthError(400, "Viper Motion: capa invalida")
      ids.add(layer.id)
      if (layer.content !== undefined && (typeof layer.content !== "string" || layer.content.length > 500)) throw new AuthError(400, "Viper Motion: texto de capa invalido")
      if (typeof layer.content === "string" && [...layer.content.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].some((match: RegExpMatchArray) => !deathVariables.has(match[1]!))) throw new AuthError(400, "Viper Motion: variable de muerte invalida")
      for (const key of ["x", "y", "width", "height"]) if (layer[key] !== undefined && (!Number.isFinite(layer[key]) || layer[key] < 0 || layer[key] > 100)) throw new AuthError(400, "Viper Motion: geometria invalida")
      if (layer.action !== undefined && !["respawn", "spectate", "restart", "lobby"].includes(layer.action)) throw new AuthError(400, "Viper Motion: accion invalida")
      if (layer.style !== undefined && (!layer.style || typeof layer.style !== "object" || Array.isArray(layer.style) || Object.entries(layer.style).some(([key, value]) => !/^(?:fontSize|fontWeight|fontFamily|color|textAlign|textTransform|letterSpacing|lineHeight|backgroundColor|borderColor|borderWidth|borderRadius|opacity|padding|boxShadow|textShadow|rotation|scaleX|scaleY|gradient|filter|clipPath)$/.test(key) || (typeof value !== "string" && typeof value !== "number") || String(value).length > 200 || forbidden.test(String(value))))) throw new AuthError(400, "Viper Motion: estilo invalido")
    }
    for (const track of motion.timeline) {
      if (!ids.has(track?.target) || !Number.isFinite(track.at) || track.at < 0 || !Number.isFinite(track.duration) || track.duration < 0 || track.at + track.duration > motion.durationMs) throw new AuthError(400, "Viper Motion: pista invalida")
      if (!track.properties || typeof track.properties !== "object" || Array.isArray(track.properties) || !Object.keys(track.properties).length || Object.entries(track.properties).some(([key, value]) => !motionProperties.has(key) || !Array.isArray(value) || value.length !== 2 || value.some((v) => !validValue(key, v)))) throw new AuthError(400, "Viper Motion: propiedad animada invalida")
      if (track.ease !== undefined && !eases.has(track.ease)) throw new AuthError(400, "Viper Motion: easing invalido")
    }
  }
}
