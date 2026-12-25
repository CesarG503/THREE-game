import { EFFECT_TYPES } from "../vendor/shaderbrew/src/defaults.js";
import { CUSTOM_EFFECT_TYPES } from "../vendor/shaderbrew/src/custom-shader-registry.js";

export const galleryTextures = ["Voronoi", "Lava", "Mármol", "Madera", "Plasma", "Arcos eléctricos"];
export const brewTextures: string[] = [...EFFECT_TYPES, ...CUSTOM_EFFECT_TYPES];
export const animatedPrefix = "animated:";
export interface AnimatedTextureRecipe {
  effect: string;
  speed: number;
  scale: number;
  spin: number;
  project?: any;
}
export function readAnimatedTexture(path: string): AnimatedTextureRecipe | null {
  if (!path?.startsWith(animatedPrefix)) return null;
  try {
    const value = JSON.parse(decodeURIComponent(path.slice(animatedPrefix.length)));
    if (![...galleryTextures, ...brewTextures, "Composición"].includes(value.effect)) return null;
    const bounded = (v: unknown, fallback: number, min: number, max: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
    if (value.project) {
      if (!Array.isArray(value.project.layers) || !value.project.layers.length ||
          value.project.layers.some(layer => !brewTextures.includes(layer?.effectController?.type))) return null;
    }
    if (value.effect === "Composición" && !value.project) return null;
    return { effect: value.effect, speed: bounded(value.speed, 1, -8, 8),
      scale: bounded(value.scale, 1, 0.05, 30), spin: bounded(value.spin, 0, -6, 6), project: value.project };
  } catch { return null; }
}
export function animatedTexturePath(recipe: AnimatedTextureRecipe) {
  return animatedPrefix + encodeURIComponent(JSON.stringify(recipe));
}
